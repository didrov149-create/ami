#!/usr/bin/env node
/* Проверки ролика Northstar. Проходит все 3360 подкадров, занимает около 20 секунд.
   node northstar/check.cjs */
'use strict';
const { chromium } = require('playwright');
const { pathToFileURL } = require('url');
const path = require('path');
const PAGE = pathToFileURL(path.join(__dirname, 'index.html')).href + '?still', SHARDS = 4, RATE = 240, TOTAL = 14 * RATE;

async function inPage(fn, arg) {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 1440 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(PAGE);
  const out = await page.evaluate(fn, arg);
  await browser.close();
  if (errors.length) throw Error(errors[0]);
  return out;
}

// Каждый подкадр: рамки нарисованного и доля изменившейся картинки
const scan = ([from, to, rate]) => {
  const cap = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  const meet = (a, b, d) => { const c = cap(a, b); return c[2] - c[0] > d && c[3] - c[1] > d };
  const small = document.createElement('canvas'); small.width = small.height = 360;
  const x = small.getContext('2d', { willReadFrequently: true }), big = document.getElementById('stage');
  const rows = []; let last = null;
  for (let i = from - 1; i < to; i++) {
    const { marks } = northstar.seek(i / rate), form = cap(marks.find(m => m.kind === 'form').box, [0, 0, 1440, 1440]);
    x.drawImage(big, 0, 0, 360, 360);
    const d = x.getImageData(0, 0, 360, 360).data; let delta = 0;
    if (last) for (let q = 0; q < d.length; q += 4) delta += Math.abs(d[q] - last[q]) + Math.abs(d[q + 1] - last[q + 1]) + Math.abs(d[q + 2] - last[q + 2]);
    last = d;
    if (i < from) continue;
    const seen = marks.filter(m => ['text', 'icon', 'art'].includes(m.kind)).map(m => ({ ...m, box: cap(m.box, form) })).filter(m => m.box[2] - m.box[0] > 1 && m.box[3] - m.box[1] > 1);
    const clash = [], cursor = marks.find(m => m.kind === 'cursor').box;
    seen.forEach((a, k) => seen.slice(k + 1).forEach(b => {
      if (a.layer === b.layer && (a.seen ?? 1) > .12 && (b.seen ?? 1) > .12 && meet(a.box, b.box, 3)) clash.push(a.id + ' и ' + b.id);
    }));
    rows.push({
      i, clash, delta: delta / (360 * 360 * 7.65),
      covered: seen.filter(m => m.kind === 'text' && m.seen > .5 && meet(m.box, cursor, 6)).map(m => m.id),
      icons: seen.filter(m => m.kind === 'icon').map(m => m.ratio), texts: seen.filter(m => m.kind === 'text').map(m => [m.id, m.seen, m.size, m.str]),
    });
  }
  return rows;
};

// Чистота, стык петли и физика рук
const probe = () => {
  const ctx = document.getElementById('stage').getContext('2d');
  const shot = t => { northstar.seek(t); const d = new Uint32Array(ctx.getImageData(0, 0, 1440, 1440).data.buffer); let v = 0; for (const p of d) v = Math.imul(v, 31) + p | 0; return v };
  const times = Array.from({ length: 14 }, (_, k) => (k * 5.13 + .37) % 14), a = times.map(shot), b = [...times].reverse().map(shot).reverse();
  const sub = f => [0, 1, 2, 3].map(k => shot((f + (k - 1.5) / 8) / 60)), first = sub(0), final = sub(839);
  const spread = (a, b, f) => { let lo = 1e9, hi = -1e9; for (let t = a; t <= b; t += 1 / 480) { const v = f(t); lo = Math.min(lo, v); hi = Math.max(hi, v) } return hi - lo };
  const local = t => { const p = handAt(t), c = camAt(t), f = formAt(t); return { x: (p.x - 720) / c.z + c.x - f.x, y: (p.y - 720) / c.z + c.y - f.y } };
  const speed = t => Math.hypot(handAt(t + 5e-5).x - handAt(t - 5e-5).x, handAt(t + 5e-5).y - handAt(t - 5e-5).y) / 1e-4;
  const blurred = Array.from({ length: 840 }, (_, f) => f).filter(f => new Set([0, 1, 2, 3].map(k => JSON.stringify(copyAt((((f + (k - 1.5) / 8) / 60) + 14) % 14)))).size > 1);
  let hit = 5; while (volume(hit) < 1) hit += 1e-4;
  return {
    pure: a.every((v, k) => v === b[k]), loop: new Set([...first, ...final, shot(0), shot(14)]).size === 1, rest: [speed(0), speed(14 - 1e-4)],
    scrub: spread(3.5, SCRUB_UP, t => local(t).x - headX(t)), volume: spread(5, 5.49, t => local(t).y + headX(t)), tip: spread(9.12, 9.98, t => local(t).x - dotX(t)),
    release: [slope(scrubHand, SCRUB_UP - 2e-4), slope(scrubP, SCRUB_UP + 2e-4)], hit, stretch: stretch(VOL_UP), blurred,
  };
};

(async () => {
  const cut = k => Math.round(k * TOTAL / SHARDS);
  const parts = await Promise.all([...Array.from({ length: SHARDS }, (_, k) => inPage(scan, [cut(k), cut(k + 1), RATE])), inPage(probe)]);
  const P = parts.pop(), R = parts.flat();
  let failed = 0;
  const say = (ok, what, note) => { if (!ok) failed++; console.log((ok ? 'да   ' : 'НЕТ  ') + what + (note ? '. ' + note : '')) };
  const span = list => list.length ? [...new Set(list.map(([i, s]) => `${s} (${(i / RATE).toFixed(2)} с)`))].slice(0, 6).join(', ') : '';

  say(P.pure, 'Кадр зависит только от t', '14 моментов в прямом и обратном порядке совпали попиксельно');
  say(P.loop, 'Последний кадр равен первому попиксельно', `скорость курсора на стыке ${P.rest.map(v => v.toFixed(3)).join(' и ')} px/с`);
  const clash = R.flatMap(r => r.clash.map(c => [r.i, c]));
  say(!clash.length, 'Содержимое соседних состояний не пересекается', span(clash));
  const ratios = new Set(R.flatMap(r => r.icons).map(v => v.toFixed(5)));
  say(ratios.size === 1, 'Обводка иконок одна', `доля от размера ${[...ratios].join(', ')}`);
  say(Math.max(P.scrub, P.volume, P.tip) < .01, 'Объект держится за курсор', `расхождение за перетаскивание ${[P.scrub, P.volume, P.tip].map(v => v.toFixed(4)).join(', ')} ед. UI`);
  say(Math.abs(P.release[0] / P.release[1] - 1) < .03, 'Скорость при отпускании не рвётся', P.release.map(v => v.toFixed(2)).join(' и ') + ' доли дорожки в секунду');
  say(Math.abs(P.hit - 5.5) < 1 / 120 && P.stretch > 5, 'Упор громкости попадает в бит 11', `${P.hit.toFixed(3)} с, резина ${P.stretch.toFixed(1)} ед.`);

  const text = {};
  for (const r of R) for (const [id, seen, size, str] of r.texts) {
    const q = text[id] ??= { str, size: 1e9, run: 0, best: 0, last: -9 };
    if (seen < .985) continue;
    q.run = q.last === r.i - 1 ? q.run + 1 : 1; q.last = r.i; q.best = Math.max(q.best, q.run); q.size = Math.min(q.size, size);
  }
  const T = Object.values(text), px = Math.min(...T.map(q => q.size)), hold = T.sort((a, b) => a.best - b.best)[0];
  say(px >= 44 && hold.best / RATE >= .15, 'Подписи читаются', `самый мелкий кегль ${px.toFixed(0)} px, короче всех раскрыта «${hold.str}», ${(hold.best / RATE).toFixed(2)} с`);
  say(!P.blurred.length, 'Цифры и набор не меняются внутри одной выдержки', P.blurred.length ? 'кадры ' + P.blurred.slice(0, 8).join(', ') : '840 кадров по 4 подкадра');
  const covered = R.flatMap(r => r.covered.map(c => [r.i, c]));
  say(!covered.length, 'Курсор не закрывает подписи', span(covered));

  const frame = Array.from({ length: 840 }, (_, f) => R.slice(f * 4, f * 4 + 4).reduce((s, r) => s + r.delta, 0));
  const beat = Array.from({ length: 28 }, (_, b) => Math.max(...frame.slice(b * 30, b * 30 + 9)));
  say(beat.every(v => v > .15), 'Событие есть в каждом бите', `слабее всех бит ${beat.indexOf(Math.min(...beat))}, меняется ${Math.min(...beat).toFixed(2)}% яркости за кадр`);
  let run = 0, pause = 0, where = 0;
  frame.forEach((v, f) => { run = v < .004 ? run + 1 : 0; if (run > pause) { pause = run; where = f - run + 1 } });
  say(pause <= 6, 'Мёртвого времени нет', `самая длинная неподвижность ${pause} кадров на ${(where / 60).toFixed(2)} с`);
  const jumps = R.filter((r, k) => k && R[k + 1] && r.delta > .12 && r.delta > 2.2 * Math.max(R[k - 1].delta, R[k + 1].delta)
    && r.texts.map(q => q[3]).join() === R[k - 1].texts.map(q => q[3]).join()).map(r => [r.i, r.delta.toFixed(2) + '%']);
  say(!jumps.length, 'Жёстких склеек нет', span(jumps));
  console.log(failed ? `\nНе прошло: ${failed}` : '\nВсё прошло'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
