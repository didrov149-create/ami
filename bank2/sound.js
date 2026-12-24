// Звук собирается на лету, готовых записей нет. Мелодии простые и свои.
const Sound = (() => {
  let ctx, master, bus, mus, room, out, noiseBuf, timer, step = 0, nextT = 0, mood = '', off = false, loops = [];
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  function init() {
    if (ctx) { ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); wire(ctx); timer = setInterval(tick, 40); nextT = ctx.currentTime + .1;
  }
  function wire(c) {
    ctx = c; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(c.destination);
    master = c.createGain(); master.gain.value = off ? 0 : .9; master.connect(comp);
    bus = c.createGain(); bus.gain.value = 1.9; bus.connect(master); out = bus; mus = c.createGain(); mus.gain.value = .34; mus.connect(master);
    const n = c.sampleRate * 2; noiseBuf = c.createBuffer(1, n, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.3, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; }
    const cv = c.createConvolver(); cv.buffer = ir; room = c.createGain(); room.gain.value = .22; room.connect(cv); cv.connect(master);
  }
  const gate = (g, t, a, peak, d) => { g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); };
  function osc(o) {
    const t = o.t, n = ctx.createOscillator(), g = ctx.createGain(); n.type = o.type || 'sine'; n.frequency.setValueAtTime(o.f, t); if (o.f2) n.frequency.exponentialRampToValueAtTime(o.f2, t + (o.gl || o.d)); if (o.det) n.detune.value = o.det;
    gate(g, t, o.a || .005, o.g, o.d); let tail = g; if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); if (o.lp2) f.frequency.exponentialRampToValueAtTime(o.lp2, t + o.d); f.Q.value = o.q || 1; n.connect(f); f.connect(g); } else n.connect(g);
    tail.connect(o.to || out); if (o.wet !== 0) tail.connect(room); n.start(t); n.stop(t + (o.a || .005) + o.d + .05);
  }
  function hiss(o) {
    const t = o.t, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = noiseBuf; n.loop = true; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.d); f.Q.value = o.q || 1;
    gate(g, t, o.a || .004, o.g, o.d); n.connect(f); f.connect(g); g.connect(o.to || out); if (o.wet) g.connect(room); n.start(t, Math.random()); n.stop(t + (o.a || .004) + o.d + .05);
  }
  const clang = (t, base, g, d) => [1, 1.51, 2.27, 2.94, 4.13].forEach((k, i) => osc({ t, type: i % 2 ? 'square' : 'sine', f: base * k, d: d / (1 + i * .5), g: g / (1 + i * 1.3) }));
  const brass = (t, notes, d, g = .09) => notes.forEach(n => [-7, 7].forEach(det => osc({ t, type: 'sawtooth', f: hz(n), det, d, g, a: .02, lp: 2600, lp2: 500, q: 2 })));

  const FXS = {
    click: t => { osc({ t, type: 'triangle', f: 900, f2: 500, d: .06, g: .18, wet: 0 }); },
    lamp: t => { hiss({ t, f: 2400, d: .04, g: .5 }); osc({ t, type: 'square', f: 180, f2: 60, d: .1, g: .22 }); osc({ t: t + .02, type: 'sawtooth', f: 100, d: .5, g: .025, lp: 500 }); },
    whoosh: t => { hiss({ t, f: 260, f2: 1700, d: .55, g: .32, a: .3, q: .8 }); hiss({ t: t + .55, f: 1700, f2: 240, d: .6, g: .26, a: .02, q: .8 }); },
    tick: t => { osc({ t, type: 'sine', f: 1250, f2: 900, d: .05, g: .22 }); },
    word: t => { osc({ t, type: 'triangle', f: 150, f2: 70, d: .16, g: .5 }); hiss({ t, f: 900, d: .06, g: .25 }); },
    wrong: t => { [0, .17].forEach(k => { osc({ t: t + k, type: 'sawtooth', f: 155 - k * 160, d: .15, g: .2, lp: 900 }); osc({ t: t + k, type: 'sawtooth', f: 164 - k * 160, d: .15, g: .2, lp: 900 }); }); osc({ t: t + .38, type: 'triangle', f: 640, f2: 1180, d: .5, g: .09, gl: .35 }); },
    drum: t => { for (let i = 0, k = 0; k < .92; i++) { hiss({ t: t + k, f: 1500, d: .05, g: .1 + k * .3, q: .6 }); osc({ t: t + k, type: 'triangle', f: 190, d: .05, g: .06 + k * .16, wet: 0 }); k += .052 - k * .018; } },
    mask: t => { osc({ t, type: 'sine', f: 280, f2: 1700, d: .3, g: .22 }); hiss({ t, f: 700, f2: 4200, d: .28, g: .22 }); },
    splat: t => { hiss({ t, type: 'lowpass', f: 3800, f2: 260, d: .34, g: .9 }); osc({ t, f: 190, f2: 42, d: .3, g: .7 }); [.12, .19, .27, .38].forEach((k, i) => osc({ t: t + k, f: 520 + i * 170, f2: 240, d: .06, g: .12 })); },
    stab: t => { brass(t, [50, 57, 62, 65, 69], .5); osc({ t, type: 'triangle', f: hz(38), d: .5, g: .4 }); hiss({ t, type: 'highpass', f: 5200, d: .7, g: .12 }); },
    bonk: t => { osc({ t, type: 'sine', f: 520, f2: 170, d: .14, g: .4 }); osc({ t: t + .03, type: 'triangle', f: 1100, f2: 700, d: .05, g: .12 }); },
    draw: t => { for (let i = 0; i < 5; i++) hiss({ t: t + i * .065, f: 3200 + (i % 2) * 900, d: .055, g: .13, q: 1.6 }); },
    pop: t => { osc({ t, f: 420, f2: 980, d: .08, g: .28 }); },
    run: t => { for (let i = 0; i < 9; i++) osc({ t: t + i * .12, type: 'triangle', f: hz([62, 65, 62, 66, 62, 67, 62, 68, 69][i]), d: .07, g: .15 }); },
    pin: t => { osc({ t, type: 'square', f: 1700, d: .03, g: .1 }); osc({ t, type: 'triangle', f: 240, f2: 120, d: .1, g: .4 }); },
    plane: t => { hiss({ t, f: 420, f2: 1300, d: 1.7, g: .2, a: .7, q: .7 }); osc({ t, type: 'sawtooth', f: 95, f2: 140, d: 1.7, g: .07, a: .6, lp: 420 }); },
    psst: t => { [0, .13, .24, .4, .5].forEach((k, i) => hiss({ t: t + k, f: 4200 + (i % 3) * 1100, d: .08, g: .17, q: 1.8, a: .02 })); },
    ping: t => { osc({ t, f: hz(88), d: .22, g: .16 }); osc({ t: t + .08, f: hz(93), d: .3, g: .16 }); },
    shutter: t => { hiss({ t, f: 3600, d: .025, g: .5 }); hiss({ t: t + .075, f: 2300, d: .04, g: .45 }); osc({ t: t + .02, type: 'square', f: 2600, d: .02, g: .05 }); },
    tiptoe: t => { [74, 70, 72, 69, 70, 67, 69, 65, 67, 64, 65, 62].forEach((n, i) => osc({ t: t + i * .24, type: 'triangle', f: hz(n), d: .12, g: .2 })); },
    hit: t => { clang(t, 118 + Math.random() * 14, .3, .55); osc({ t, f: 120, f2: 40, d: .28, g: .9 }); hiss({ t, f: 900, d: .1, g: .4 }); },
    rip: t => { for (let i = 0; i < 12; i++) osc({ t: t + i * .05, type: 'sawtooth', f: 150 + i * 14 + Math.random() * 50, f2: 90 + i * 20, d: .08, g: .16, lp: 1700, q: 5 }); osc({ t: t + .1, type: 'sawtooth', f: 60, f2: 170, d: .6, g: .2, lp: 800 }); hiss({ t: t + .35, f: 500, f2: 2600, d: .5, g: .35, a: .2 }); },
    crash: t => { clang(t, 82, .5, 1.3); clang(t + .16, 131, .3, .8); osc({ t, f: 95, f2: 28, d: .7, g: 1 }); hiss({ t, type: 'lowpass', f: 3500, f2: 180, d: .9, g: .8, wet: 1 }); },
    clink: t => { osc({ t, f: 2100, d: .25, g: .12 }); osc({ t: t + .1, f: 2500, d: .2, g: .1 }); osc({ t: t + .17, f: 2300, d: .14, g: .07 }); },
    bell: t => { for (let i = 0; i < 26; i++) osc({ t: t + i * .075, type: 'square', f: i % 2 ? 1320 : 1480, d: .06, g: .075, lp: 5200 }); },
    skid: t => { hiss({ t, f: 1500, f2: 900, d: .4, g: .2, q: 7 }); osc({ t, type: 'sawtooth', f: 980, f2: 640, d: .35, g: .05, lp: 2400 }); osc({ t: t + .3, type: 'triangle', f: 700, f2: 1250, d: .3, g: .12 }); osc({ t: t + .6, type: 'triangle', f: 1250, f2: 700, d: .3, g: .1 }); },
    rotor: t => { for (let i = 0; i < 26; i++) hiss({ t: t + i * .075, type: 'lowpass', f: 420, d: .05, g: .34 * Math.min(1, i / 9), wet: 0 }); },
    chop: t => { hiss({ t, f: 2700, d: .035, g: .5 }); hiss({ t: t + .012, f: 1100, d: .06, g: .35 }); osc({ t, type: 'triangle', f: 260, f2: 140, d: .07, g: .4 }); },
    paper: t => { hiss({ t, f: 2600, f2: 5200, d: .22, g: .22, a: .05 }); },
    stamp: t => { osc({ t, f: 130, f2: 48, d: .25, g: 1 }); hiss({ t, f: 700, d: .09, g: .7 }); osc({ t: t + .015, type: 'square', f: 90, d: .08, g: .2 }); },
    angel: t => { [65, 69, 72, 76, 77, 81, 84, 88].forEach((n, i) => osc({ t: t + i * .07, f: hz(n), d: 1, g: .1 })); [65, 69, 72].forEach(n => osc({ t: t + .1, type: 'sawtooth', f: hz(n), d: 1.6, g: .02, a: .6, lp: 1400 })); },
    bar: t => { osc({ t, type: 'triangle', f: 200, f2: 620, d: .55, g: .16, a: .04 }); },
    zero: t => { osc({ t, type: 'triangle', f: 330, f2: 140, d: .28, g: .22 }); },
    boom: t => { osc({ t, f: 150, f2: 26, d: 1.1, g: 1.2 }); hiss({ t, type: 'lowpass', f: 6000, f2: 160, d: 1.2, g: 1, wet: 1 }); [.05, .16, .26, .39, .52].forEach(k => FXS.splat(t + k)); },
    print: t => { for (let i = 0; i < 9; i++) { osc({ t: t + i * .05, type: 'square', f: i % 2 ? 146 : 122, d: .038, g: .1, lp: 1300 }); hiss({ t: t + i * .05, f: 3300, d: .03, g: .14 }); } },
    ding: t => { osc({ t, f: hz(81), d: .5, g: .16 }); osc({ t, f: hz(81) * 2, d: .2, g: .04 }); osc({ t: t + .2, f: hz(77), d: .7, g: .16 }); },
    glug: t => { [0, .09, .17].forEach((k, i) => osc({ t: t + k, f: 230 + i * 50, f2: 520 + i * 60, d: .07, g: .22 })); },
    shuffle: t => { for (let i = 0; i < 9; i++) { hiss({ t: t + i * .21, f: 1500 + (i % 2) * 400, d: .09, g: .11, a: .03 }); if (i % 2) osc({ t: t + i * .21, type: 'square', f: 420, f2: 260, d: .03, g: .1, lp: 1500 }); } },
    steps: t => { for (let i = 0; i < 9; i++) osc({ t: t + i * .135, type: 'triangle', f: 210 - (i % 2) * 40, f2: 90, d: .06, g: .3 }); },
    yawn: t => { osc({ t, type: 'sawtooth', f: 150, f2: 285, gl: .5, d: .62, a: .18, g: .16, lp: 520, lp2: 1100, q: 4 }); osc({ t: t + .52, type: 'sawtooth', f: 285, f2: 104, d: .95, a: .05, g: .16, lp: 1100, lp2: 380, q: 4 }); hiss({ t: t + .7, f: 900, f2: 420, d: .8, g: .07, a: .2 }); },
    yawn2: t => { osc({ t, type: 'sawtooth', f: 96, f2: 170, gl: .4, d: .5, a: .15, g: .18, lp: 480, lp2: 900, q: 4 }); osc({ t: t + .42, type: 'sawtooth', f: 170, f2: 70, d: .8, a: .05, g: .18, lp: 900, lp2: 320, q: 4 }); },
    snore: t => { [0, 1.15].forEach(k => { for (let i = 0; i < 9; i++) osc({ t: t + k + i * .05, type: 'sawtooth', f: 62 + (i % 3) * 5, d: .045, g: .05 + i * .012, lp: 420 }); hiss({ t: t + k + .55, f: 2600, f2: 1400, d: .4, g: .07, a: .1 }); }); },
    hum: t => { [110, 165, 221].forEach(f => osc({ t, type: 'sawtooth', f: f * .5, f2: f, gl: .25, d: .8, a: .05, g: .05, lp: 900 })); osc({ t, f: 1800, f2: 2600, d: .16, g: .05 }); },
    zap: t => { osc({ t, type: 'sawtooth', f: 1900, f2: 240, d: .13, g: .11, lp: 4200 }); hiss({ t, f: 4600, d: .06, g: .22 }); },
    party: t => { for (let i = 0; i < 7; i++) { const k = t + i * .4; osc({ t: k, f: 130, f2: 44, d: .16, g: .7 }); hiss({ t: k + .2, type: 'highpass', f: 6800, d: .05, g: .2 }); [57, 60, 64].forEach(n => osc({ t: k + .2, type: 'sawtooth', f: hz(n + (i % 4 === 3 ? 3 : 0)), d: .13, g: .05, lp: 2400 })); } },
    flip: t => { osc({ t, f: 320, f2: 1250, d: .22, g: .2 }); osc({ t: t + .2, f: 1250, f2: 380, d: .24, g: .16 }); hiss({ t, f: 700, f2: 3000, d: .4, g: .16, a: .1 }); },
    over: t => { [0, .22, .44].forEach(k => osc({ t: t + k, type: 'square', f: 740, d: .11, g: .09, lp: 2600 })); },
    doors: t => { hiss({ t, f: 420, f2: 260, d: 1.05, g: .2, a: .1, q: 1.4 }); osc({ t, type: 'sawtooth', f: 58, f2: 74, d: 1, g: .1, a: .1, lp: 320 }); osc({ t: t + 1.08, f: 120, f2: 50, d: .14, g: .4 }); },
    censor: t => { const n = ctx.createOscillator(), g = ctx.createGain(); n.frequency.value = 1000; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.1, t + .008); g.gain.setValueAtTime(.1, t + .62); g.gain.linearRampToValueAtTime(0, t + .64); n.connect(g); g.connect(out); n.start(t); n.stop(t + .7); },
    meow: t => { osc({ t, type: 'sawtooth', f: 520, f2: 880, gl: .14, d: .2, a: .03, g: .12, lp: 1500, lp2: 2600, q: 5 }); osc({ t: t + .15, type: 'sawtooth', f: 880, f2: 460, d: .42, a: .03, g: .13, lp: 2600, lp2: 900, q: 5 }); },
    swap: t => { osc({ t, f: 440, f2: 880, d: .16, g: .2 }); osc({ t: t + .1, f: 880, f2: 440, d: .18, g: .2 }); },
    fanfare: t => { [[0, [57, 62, 65]], [.16, [57, 62, 65]], [.32, [62, 65, 69]], [.62, [62, 69, 74, 77]]].forEach(([k, n], i) => brass(t + k, n, i === 3 ? 1.1 : .16, .08)); }
  };

  // громкость каждого звука отдельно, чтобы тихие не терялись за музыкой
  const TRIM = { click: 1.8, tick: 1.7, pop: 1.8, draw: 2.6, psst: 2.6, paper: 1.9, rotor: 2.4, shutter: 2.2, bell: 1.6, skid: 2, clink: 1.8, mask: 2, bar: 1.6, zero: 2, chop: 1.5, pin: 1.4, lamp: 1.5, whoosh: 1.1, bonk: 1.4, plane: 1.4, tiptoe: 1.1, wrong: .9, hit: .8, crash: .42, boom: .3, splat: .8, stab: .9, fanfare: .75, angel: .9, stamp: .9, print: 1.6, ding: 1.7, glug: 1.7, shuffle: 1.9, steps: 1.5, yawn: 1.7, yawn2: 1.6, snore: 2.2, hum: 2, zap: 2.4, party: .55, flip: 1.4, over: 1.9, doors: 1, censor: 1.1, meow: 1.7 };
  function fire(name, t) { const g = ctx.createGain(); g.gain.value = TRIM[name] || 1; g.connect(bus); out = g; FXS[name](t); out = bus; }

  /* ---- музыка, по восьмым ---- */
  const BASS = {
    sneak: [38, 0, 0, 41, 0, 43, 0, 0, 45, 0, 0, 44, 0, 43, 0, 41, 40, 0, 0, 43, 0, 46, 0, 0, 45, 0, 43, 0, 41, 0, 40, 0],
    tense: [38, 38, 0, 38, 39, 0, 38, 0, 38, 38, 0, 38, 41, 0, 40, 0],
    alarm: [38, 38, 41, 38, 43, 38, 44, 43, 38, 38, 41, 38, 46, 45, 43, 41],
    chase: [38, 50, 41, 53, 43, 55, 44, 56, 45, 57, 43, 55, 41, 53, 40, 52],
    party: [38, 0, 41, 0, 43, 0, 44, 0, 45, 0, 43, 0, 41, 0, 40, 0, 43, 0, 46, 0, 45, 0, 41, 0, 40, 0, 45, 0, 38, 0, 45, 0],
    soft: [41, 0, 0, 0, 0, 0, 48, 0, 46, 0, 0, 0, 0, 0, 41, 0],
    lobby: [41, 0, 0, 48, 48, 0, 0, 41, 38, 0, 0, 45, 45, 0, 0, 38, 43, 0, 0, 50, 50, 0, 0, 43, 36, 0, 0, 43, 43, 0, 0, 36]
  };
  const WAIT = [[57, 60, 64], [57, 60, 65], [58, 62, 65], [58, 60, 64]], WTUNE = { 0: 72, 2: 76, 3: 77, 6: 76, 8: 74, 11: 69, 14: 72, 16: 70, 18: 74, 19: 76, 22: 74, 24: 72, 27: 70, 30: 67 };
  const VIBE = { 3: [65, 69, 72, 76], 13: [64, 67, 70], 21: [61, 67, 70, 77], 28: [69] }, HARP = [65, 69, 72, 77, 76, 72, 69, 72, 62, 65, 70, 74, 77, 74, 70, 65];
  const LEAD = { chase: { 0: 74, 3: 77, 6: 74, 8: 72, 11: 69, 14: 70 }, party: { 1: 69, 3: 72, 4: 74, 11: 77, 12: 76, 17: 74, 19: 70, 20: 69, 27: 65, 28: 62 } };
  const BPM = { sneak: 104, guess: 104, tense: 112, alarm: 138, chase: 164, party: 132, soft: 96, lobby: 122 };
  const pluck = (t, m, g = .5) => { osc({ t, type: 'triangle', f: hz(m), d: .34, g, lp: 1100, lp2: 240, to: mus, wet: 0 }); osc({ t, f: hz(m), d: .3, g: g * .7, to: mus, wet: 0 }); };
  const snap = t => { hiss({ t, f: 2300, d: .07, g: .5, q: 2.2, to: mus, wet: 1 }); hiss({ t: t + .012, f: 1500, d: .05, g: .24, q: 2, to: mus }); };
  const hat = (t, g) => hiss({ t, type: 'highpass', f: 7600, d: .045, g, to: mus });
  const kick = t => osc({ t, f: 130, f2: 44, d: .16, g: .8, to: mus, wet: 0 });
  const snare = t => { hiss({ t, f: 1900, d: .13, g: .5, q: .5, to: mus }); osc({ t, type: 'triangle', f: 200, f2: 130, d: .08, g: .25, to: mus, wet: 0 }); };
  function play8(i, t) {
    const line = BASS[mood === 'guess' ? 'sneak' : mood]; if (!line) return; const n = line[i % line.length], b = i % 8;
    if (n) pluck(t, n, mood === 'guess' ? .3 : mood === 'soft' ? .26 : mood === 'lobby' ? .34 : .5);
    if (mood === 'sneak') { if (b === 2 || b === 6) snap(t); if (b % 2) hat(t, .1); const v = VIBE[i % 32]; if (v) v.forEach(m => { osc({ t, f: hz(m), d: .9, g: .055, to: mus }); osc({ t, f: hz(m) * 4, d: .2, g: .012, to: mus }); }); }
    if (mood === 'guess') { if (b % 4 === 0) osc({ t, f: 1500, d: .035, g: .13, to: mus }); if (b % 4 === 2) osc({ t, f: 1120, d: .035, g: .11, to: mus }); }
    if (mood === 'tense') { if (b === 0) kick(t); hat(t, b % 2 ? .05 : .12); }
    if (mood === 'alarm') { if (b % 4 === 0) kick(t); if (b === 2 || b === 6) snare(t); hat(t, .09); }
    if (mood === 'chase') { if (b % 2 === 0) kick(t); if (b === 2 || b === 6) snare(t); hat(t, .12); const l = LEAD.chase[i % 16]; if (l) osc({ t, type: 'sawtooth', f: hz(l), d: .16, g: .09, lp: 2400, to: mus }); }
    if (mood === 'party') { if (b === 2 || b === 6) { snap(t); } if (b % 4 === 0) kick(t); hat(t, b % 2 ? .07 : .13); const l = LEAD.party[i % 32]; if (l) [0, -5].forEach(k => osc({ t, type: 'sawtooth', f: hz(l + k), d: .2, g: .06, a: .015, lp: 2600, lp2: 700, to: mus })); }
    if (mood === 'lobby') { const bar = i % 32 >> 3; if ((bar % 2 ? [1, 4, 7] : [0, 3, 6]).includes(b)) WAIT[bar].forEach(m => osc({ t, type: 'triangle', f: hz(m), d: .16, g: .1, lp: 1500, to: mus })); hat(t, b % 2 ? .05 : .09); if (b === 2 || b === 5) hiss({ t, f: 1900, d: .03, g: .22, q: 5, to: mus }); const l = i % 64 < 32 && WTUNE[i % 32]; if (l) { osc({ t, f: hz(l), d: .5, g: .11, to: mus }); osc({ t, f: hz(l) * 3, d: .12, g: .02, to: mus }); } }
    if (mood === 'soft') { osc({ t, f: hz(HARP[i % 16]), d: .7, g: .1, to: mus }); osc({ t, f: hz(HARP[i % 16]) * 2, d: .25, g: .025, to: mus }); }
  }
  function tick() {
    if (!ctx || !mood) return; if (nextT < ctx.currentTime - .3) nextT = ctx.currentTime + .05;
    while (nextT < ctx.currentTime + .14) { play8(step, nextT); const e = 30 / (BPM[mood] || 104), sw = mood === 'alarm' || mood === 'chase' || mood === 'tense' ? 1 : 1.22; nextT += step % 2 ? e * (2 - sw) : e * sw; step++; }
  }
  function sirenLoop() {
    const n = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), f = ctx.createBiquadFilter(); n.type = 'sawtooth'; n.frequency.value = 820; l.frequency.value = .42; lg.gain.value = 300; f.type = 'lowpass'; f.frequency.value = 1500; g.gain.value = 0; g.gain.linearRampToValueAtTime(.045, ctx.currentTime + 1);
    l.connect(lg); lg.connect(n.frequency); n.connect(f); f.connect(g); g.connect(master); g.connect(room); n.start(); l.start(); loops.push(() => { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, .2); n.stop(ctx.currentTime + 1.2); l.stop(ctx.currentTime + 1.2); });
  }
  return {
    init, names: Object.keys(FXS), moods: Object.keys(BPM),
    play(name) { if (ctx && FXS[name] && ctx.state !== 'closed') fire(name, ctx.currentTime + .01); },
    mood(m, siren) { if (m !== mood) { mood = m; step = 0; if (ctx) nextT = Math.max(nextT, ctx.currentTime + .05); } if (!ctx) return; const on = loops.length > 0; if (siren && !on) sirenLoop(); if (!siren && on) { loops.forEach(f => f()); loops = []; } },
    toggle() { off = !off; if (ctx) master.gain.setTargetAtTime(off ? 0 : .9, ctx.currentTime, .03); return off; },
    get off() { return off; },
    // для проверки: собрать кусок в файл без колонок
    async render(kind, name, sec) { const keep = [ctx, master, bus, mus, room, noiseBuf, mood, step]; const o = new OfflineAudioContext(1, 44100 * sec, 44100); wire(o); if (kind === 'fx') fire(name, .02); else { mood = name; let t = .02; for (let i = 0; t < sec - .4; i++) { play8(i, t); t += 30 / BPM[name]; } } const r = await o.startRendering(); [ctx, master, bus, mus, room, noiseBuf, mood, step] = keep; return r.getChannelData(0); }
  };
})();
