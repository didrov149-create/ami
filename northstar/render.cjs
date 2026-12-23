#!/usr/bin/env node
/* Рендер ролика Northstar.
   node northstar/render.cjs beats   по одному кадру на бит и общий лист, смотреть перед экспортом
   node northstar/render.cjs final   840 кадров по 4 подкадра и сборка MP4 */
'use strict';
const { chromium } = require('playwright');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');
const fs = require('fs'), os = require('os'), path = require('path');

const FPS = 60, SECONDS = 14, SUB = 4;
const SHUTTER = 0.5;                       // 180 градусов: подкадры занимают половину кадра. 0 выключает размытие, 1 даёт 360
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'out'), RAW = path.join(OUT, '.subframes');
const PAGE = pathToFileURL(path.join(__dirname, 'index.html')).href + '?still';
const MP4 = process.env.MP4 || 'out/northstar-ui-loop.mp4';
const WORKERS = Math.max(1, Math.min(8, Number(process.env.WORKERS) || os.cpus().length));
// Подкадры складываются в линейном свете, как на матрице камеры: sRGB в линейный, среднее по 4, обратно в sRGB, BT.709 4:2:0.
// Только встроенные фильтры, подойдёт любая сборка FFmpeg от 5.0.
const curve = e => { const f = `'65535*${e.replaceAll('x', 'val/65535')}'`; return `lutrgb=r=${f}:g=${f}:b=${f}` };
const BLUR = [
  'format=gbrp16le', curve('if(lte(x,0.04045),x/12.92,pow((x+0.055)/1.055,2.4))'),
  `tmix=frames=${SUB}:weights='${Array(SUB).fill(1).join(' ')}'`, `select='eq(mod(n,${SUB}),${SUB - 1})'`, `setpts=N/${FPS}/TB`,
  curve('if(lte(x,0.0031308),x*12.92,1.055*pow(x,1/2.4)-0.055)'),
  'scale=out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int', 'format=yuv420p',
  'setparams=range=tv:color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709',
].join(',');
const pad = (n, k) => String(n).padStart(k, '0');

// Каждый процесс получает свой список [время, файл]. Порядок не важен: кадр зависит только от t.
async function shoot(jobs) {
  let done = 0; const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(WORKERS, jobs.length) }, async (_, w) => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 1440 }, deviceScaleFactor: 1 });
    page.on('pageerror', e => { throw e });
    await page.goto(PAGE);
    const shot = await page.context().newCDPSession(page);
    for (let i = w; i < jobs.length; i += WORKERS) {
      await page.evaluate(t => { northstar.seek(t) }, jobs[i][0]);
      const { data } = await shot.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      fs.writeFileSync(jobs[i][1], Buffer.from(data, 'base64'));
      if (++done % 240 === 0) process.stdout.write(`${done}/${jobs.length} подкадров, ${((Date.now() - t0) / 1000).toFixed(0)} с\n`);
    }
    await browser.close();
  }));
}

function ffmpeg(args) {
  console.log('\nffmpeg ' + args.map(a => /[\s'";()|]/.test(a) ? `"${a}"` : a).join(' ') + '\n');
  if (spawnSync('ffmpeg', args, { stdio: ['ignore', 'inherit', 'inherit'], cwd: ROOT }).status) process.exit(1);
}

async function beats() {
  const dir = path.join(OUT, 'beats'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  // 0,2 с после удара: событие уже случилось, форма ещё в движении
  await shoot(Array.from({ length: 28 }, (_, b) => [b * .5 + .2, path.join(dir, `beat-${pad(b, 2)}.png`)]));
  ffmpeg(['-y', '-v', 'error', '-framerate', '1', '-i', 'out/beats/beat-%02d.png', '-vf', 'scale=480:480:flags=lanczos,tile=7x4:padding=8:color=0xB9B5AD', '-frames:v', '1', 'out/northstar-beats.png']);
}

async function final() {
  const from = Number(process.env.FROM) || 0, to = Number(process.env.TO) || FPS * SECONDS;
  fs.rmSync(RAW, { recursive: true, force: true }); fs.mkdirSync(RAW, { recursive: true });
  const jobs = [];
  for (let f = from; f < to; f++) for (let k = 0; k < SUB; k++) jobs.push([(f + (k - (SUB - 1) / 2) / SUB * SHUTTER) / FPS, path.join(RAW, pad((f - from) * SUB + k, 5) + '.png')]);
  await shoot(jobs);
  ffmpeg(['-y', '-v', 'error', '-stats', '-framerate', String(FPS * SUB), '-i', 'out/.subframes/%05d.png', '-vf', BLUR,
    '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '10', '-profile:v', 'high', '-movflags', '+faststart', '-an', MP4]);
  if (!process.env.KEEP) fs.rmSync(RAW, { recursive: true, force: true });
  console.log(MP4);
}

const mode = process.argv[2];
if (mode === 'beats') beats(); else if (mode === 'final') final();
else { console.log('node northstar/render.cjs beats | final'); process.exit(1) }
