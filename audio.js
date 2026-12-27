'use strict';
// Pre-baked mono transients keep a held trigger off the JS synthesis path.
// Every shot starts immediately in the same update that produces its flash.
V.Sound = class {
  constructor() {
    this.on = true;
    this.bank = {};
    this.cool = {};
    this.live = 0;
  }
  unlock() {
    if (!this.on) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) {
      this.on = false;
      return;
    }
    if (this.ctx) {
      this.ctx.resume().catch(() => {});
      return;
    }
    const c = (this.ctx = new Audio({ latencyHint: 'interactive' }));
    c.resume().catch(() => {});
    const level = (vol, out) => {
      const g = c.createGain();
      g.gain.value = vol;
      g.connect(out);
      return g;
    };
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 8;
    comp.ratio.value = 5;
    comp.attack.value = 0.002;
    comp.release.value = 0.19;
    comp.connect(c.destination);
    this.main = level(0.75, comp);
    this.dry = level(0.92, this.main);
    const echo = c.createDelay(0.6),
      dark = c.createBiquadFilter();
    dark.frequency.value = 1450;
    echo.delayTime.value = 0.207;
    this.send = level(0.32, echo);
    echo.connect(dark);
    dark.connect(this.main);
    dark.connect(level(0.35, echo));
    const tau = 2 * Math.PI,
      rate = 24000;
    // Layer = start, length, pitch, end pitch, volume, noise filter, decay.
    const bake = (id, len, layers) => {
      const buf = (this.bank[id] = c.createBuffer(1, Math.ceil(len * rate), rate)),
        a = buf.getChannelData(0);
      for (const [at, d, f, end, amp, noise = 0, k = 5] of layers) {
        let p = 0,
          n = 0;
        for (let j = 0, i = Math.round(at * rate); j < d * rate && i < a.length; j++, i++) {
          const t = j / rate,
            u = t / d;
          p += (tau * (end + (f - end) * Math.exp(-u * 7))) / rate;
          n += (Math.random() * 2 - 1 - n) * noise;
          const tone = Math.sin(p);
          a[i] +=
            amp *
            Math.min(t * 1300, 1, (1 - u) * 40) *
            Math.exp(-u * k) *
            (noise ? n * (f ? 1 + tone * 0.67 : 1) : tone + 0.19 * Math.sin(2.01 * p));
        }
      }
      for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * 1.32);
    };
    const blast = (f, bass, air) => [
      [0, 0.045, 0, 0, 1.3, 0.96],
      [0, 0.24, f, 57, bass],
      [0.009, 0.36, 110, 34, bass * 0.57],
      [0, 0.25, 0, 0, air, 0.38],
      [0.026, 0.56, 0, 0, 2.3, 0.048],
      [0.058, 0.043, 0, 0, 0.74, 0.72],
      [0.076, 0.036, 720, 300, 0.19],
    ];
    bake('breach', 0.62, [...blast(226, 1.2, 2.1), [0.015, 0.12, 0, 0, 1.4, 0.82], [0.096, 0.075, 0, 0, 0.77, 0.45]]);
    bake('rifle', 0.5, [...blast(186, 0.98, 1.32), [0, 0.075, 1340, 209, 0.46], [0.033, 0.037, 450, 75, 0.34]]);
    bake('rocket', 0.64, [
      [0, 0.27, 147, 38, 1.3],
      [0, 0.5, 86, 270, 2, 0.32, 3],
      [0.025, 0.61, 0, 0, 1.6, 0.067, 3],
    ]);
    bake('boom', 1.35, [
      ...blast(132, 1.34, 2),
      [0, 0.85, 83, 29, 1.15],
      [0.04, 1.2, 0, 0, 4.3, 0.064],
      [0.14, 0.6, 0, 0, 1, 0.24],
    ]);
    bake('fist', 0.8, [
      [0, 0.14, 83, 680, 0.6],
      [0.025, 0.47, 206, 32, 1.5],
      [0.03, 0.38, 80, 18, 3, 0.16],
      [0.081, 0.51, 0, 0, 1.1, 0.4],
    ]);
    bake('saw', 0.23, [
      [0, 0.21, 75, 116, 0.56, 0, 1.6],
      [0, 0.2, 155, 230, 0.31, 0, 1.6],
      [0, 0.21, 97, 130, 0.86, 0.44, 1.5],
      [0.015, 0.15, 335, 379, 0.19],
    ]);
    bake('step', 0.28, [
      [0, 0.21, 128, 47, 0.66],
      [0, 0.16, 0, 0, 1.1, 0.26],
      [0.032, 0.14, 730, 593, 0.085],
      [0.048, 0.12, 0, 0, 0.5, 0.54],
    ]);
    bake('scream', 0.86, [
      [0, 0.61, 510, 1267, 0.26],
      [0.05, 0.5, 1761, 922, 0.18],
      [0.015, 0.56, 210, 85, 1.3, 0.5],
      [0.127, 0.65, 870, 170, 0.25],
    ]);
    bake('acid', 0.7, [
      [0, 0.61, 0, 0, 0.65, 0.99, 3],
      [0, 0.35, 960, 159, 0.14],
      [0.1, 0.52, 0, 0, 0.68, 0.51],
    ]);
    bake('chime', 2.5, [
      [0, 2.4, 741, 716, 0.32],
      [0.01, 2, 1150, 1075, 0.13],
      [0, 1.7, 1473, 1441, 0.1],
      [0.08, 2.1, 355, 350, 0.17],
    ]);
    bake('click', 0.16, [
      [0, 0.07, 873, 325, 0.34],
      [0.045, 0.09, 0, 0, 0.42, 0.6],
    ]);
    bake('hit', 0.31, [
      [0, 0.25, 186, 62, 0.55],
      [0, 0.23, 110, 50, 1.5, 0.24],
    ]);
    // Ship vibration, beating harmonics and a slowly breathing organ chamber.
    this.bed = level(0, this.main);
    const osc = (hz, vol, dest, type = 'sine') => {
      const o = c.createOscillator();
      o.frequency.value = hz;
      o.type = type;
      o.connect(level(vol, dest));
      o.start();
      return o;
    };
    osc(42, 0.117, this.bed);
    osc(42.34, 0.066, this.bed);
    osc(85.1, 0.038, this.bed, 'triangle');
    this.hive = level(0.04, this.bed);
    osc(0.42, 0.031, this.hive.gain);
    osc(63, 0.55, this.hive, 'triangle');
    osc(127.4, 0.28, this.hive);
    osc(188.9, 0.16, this.hive);
    const rumble = c.createBufferSource(),
      buf = c.createBuffer(1, rate * 4, rate),
      a = buf.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    rumble.buffer = buf;
    rumble.loop = true;
    const f = c.createBiquadFilter();
    f.frequency.value = 330;
    rumble.connect(f);
    f.connect(level(0.18, this.bed));
    rumble.start();
  }
  setActive(active, deck = 0) {
    this.active = active;
    this.deck = deck;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.main.gain.setTargetAtTime(this.on ? 0.75 : 0, t, 0.015);
      this.bed.gain.setTargetAtTime(active ? 0.94 : 0.07, t, 0.25);
      this.hive.gain.setTargetAtTime(0.04 + 0.025 * deck, t, 0.5);
    }
  }
  play(id, vol = 1, pitch = 1, pan = 0, limit = 0) {
    const c = this.ctx;
    if (!this.on || !c || !this.bank[id] || this.live > 42) return;
    const t = c.currentTime;
    if (limit && (this.cool[id] || 0) > t) return;
    if (limit) this.cool[id] = t + limit;
    const s = c.createBufferSource(),
      g = c.createGain();
    s.buffer = this.bank[id];
    s.playbackRate.value = pitch * V.range(0.974, 1.026);
    g.gain.value = vol;
    s.connect(g);
    let end = g;
    if (pan && c.createStereoPanner) {
      end = c.createStereoPanner();
      end.pan.value = V.clamp(pan, -1, 1);
      g.connect(end);
    }
    end.connect(this.dry);
    if (id === 'chime' || id === 'scream' || id === 'boom' || id === 'fist') end.connect(this.send);
    this.live++;
    s.onended = () => {
      this.live--;
      s.disconnect();
      g.disconnect();
      if (end !== g) end.disconnect();
    };
    s.start(t);
  }
};
