// One synth track: 4 voices, each with saw, pulse, sub, noise and a drawn wave,
// chopped, then through a 24 dB resonant low-pass and one envelope.
const VOICES = 4, CTRL = 16, DETUNE = [-.13, -.04, .05, .12];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

function blep(p, dt) {
  if (p < dt) { p /= dt; return p + p - p * p - 1 }
  if (p > 1 - dt) { p = (p - 1) / dt; return p * p + p + p + 1 }
  return 0;
}

class SynthTrack extends AudioWorkletProcessor {
  constructor() {
    super();
    this.P = { saw: .7, sqr: 0, sub: 0, noi: 0, drw: 0, pw: 0, chop: 0, chopn: .3, oct: 0, cut: .6, res: .1, fenv: .3, fkey: .3, flfo: 0,
      a: 0, d: .4, s: .6, r: .3, lfow: 0, lfor: .4, lfop: 0, lfopw: 0, mode: 'poly', porta: 0, chord: [0, 4, 7], bend: 0, mcut: 0 };
    this.wave = new Float32Array(16);
    this.v = Array.from({ length: VOICES }, () => ({ st: 0, id: null, note: 60, cur: 60, tgt: 60, p: Math.random(), sp: 0, e: 0, vel: 1, det: 0, age: 0, a: 0, b: 0, c: 0, d: 0, g: .1, dt: .01, w: .5, cutS: .6 }));
    this.q = []; this.stack = []; this.age = 0; this.last = 60;
    this.lp = 0; this.sh = 0; this.dcx = 0; this.dcy = 0; this.tick = 0;
    this.port.onmessage = e => this.recv(e.data);
  }
  recv(m) {
    if (m.k === 'stop') { this.q = this.q.filter(x => x.k === 'p' && !(x.t > currentTime)); this.stack = []; for (const v of this.v) if (v.st) v.st = 3; return }
    m.t = m.t || 0;
    let i = this.q.length; while (i > 0 && this.q[i - 1].t > m.t) i--;
    this.q.splice(i, 0, m);
  }
  exec(m) {
    if (m.k === 'p') {
      for (const n in m.v) {
        if (n === 'wave') { const w = m.v.wave; let s = 0; for (let i = 0; i < 16; i++) s += w[i]; for (let i = 0; i < 16; i++) this.wave[i] = w[i] - s / 16 }
        else {
          if (n === 'mode' && m.v.mode !== this.P.mode) { this.stack = []; for (const v of this.v) if (v.st) v.st = 3 }
          this.P[n] = m.v[n];
        }
      }
    } else if (m.k === 'on') this.on(m); else if (m.k === 'off') this.off(m.id);
  }
  start(v, id, note, vel, det, glideFrom, retrig) {
    v.id = id; v.note = note; v.tgt = note; v.det = det; v.vel = vel; v.age = ++this.age;
    if (this.P.porta > .01) { if (!v.st || v.st === 3) v.cur = glideFrom } else v.cur = note;
    if (retrig || !v.st || v.st === 3) v.st = 1;
  }
  on({ id, note, vel = .8 }) {
    const mode = this.P.mode, from = this.last; this.last = note;
    if (mode === 'mono' || mode === 'unison') {
      const legato = this.stack.length > 0; this.stack.push({ id, note, vel });
      const n = mode === 'mono' ? 1 : VOICES;
      for (let i = 0; i < n; i++) this.start(this.v[i], id, note, vel, n > 1 ? DETUNE[i] : 0, from, !legato);
      return;
    }
    for (const iv of mode === 'chord' ? this.P.chord : [0]) {
      let b = null;
      for (const v of this.v) if (!v.st) { b = v; break }
      if (!b) for (const v of this.v) if (v.st === 3 && (!b || v.e < b.e)) b = v;
      if (!b) for (const v of this.v) if (!b || v.age < b.age) b = v;
      this.start(b, id, note + iv, vel, 0, from + iv, true);
    }
  }
  off(id) {
    const mode = this.P.mode;
    if (mode === 'mono' || mode === 'unison') {
      const top = this.stack[this.stack.length - 1]; this.stack = this.stack.filter(x => x.id !== id);
      if (!top || top.id !== id) return;
      const nx = this.stack[this.stack.length - 1];
      for (const v of this.v) if (v.st) { if (nx) { v.id = nx.id; v.tgt = nx.note; this.last = nx.note; if (this.P.porta <= .01) v.cur = v.tgt } else v.st = 3 }
      return;
    }
    for (const v of this.v) if (v.id === id && v.st) v.st = 3;
  }
  lfo() {
    const p = this.lp;
    switch (this.P.lfow | 0) {
      case 1: return 1 - 4 * Math.abs(p - .5);
      case 2: return 1 - 2 * p;
      case 3: return p < .5 ? 1 : -1;
      case 4: return this.sh;
      default: return Math.sin(6.2831853 * p);
    }
  }
  control() {
    const P = this.P;
    this.lp += .08 * Math.pow(2, P.lfor * 8) * CTRL / sampleRate;
    if (this.lp >= 1) { this.lp -= 1; this.sh = Math.random() * 2 - 1 }
    const L = this.lfo(), gl = P.porta > .01 ? 1 - Math.exp(-CTRL / (sampleRate * .012 * Math.pow(2, P.porta * 5))) : 1;
    const T = (k, min) => 1 - Math.exp(-1 / (sampleRate * min * Math.pow(2, k * 11)));
    this.ca = T(P.a, .0012); this.cd = T(P.d, .004); this.cr = T(P.r, .004);
    this.kr = P.res * 3.85;
    this.cn = 2 + Math.round(P.chopn * 10);
    for (const v of this.v) {
      if (!v.st) continue;
      v.cur += (v.tgt - v.cur) * gl;
      const n = v.cur + v.det + P.oct * 12 + P.bend + L * P.lfop * P.lfop * 12;
      v.dt = clamp(440 * Math.pow(2, (n - 69) / 12) / sampleRate, 1e-5, .4);
      v.w = clamp(.5 + P.pw * .44 + L * P.lfopw * .4, .04, .96);
      v.cutS += (clamp(P.cut + P.mcut, 0, 1) - v.cutS) * .06;
      const f = 28 * Math.pow(2, v.cutS * 9.3 + v.e * P.fenv * 6 + L * P.flfo * 3 + P.fkey * (v.cur - 60) / 12);
      const g = Math.tan(3.14159265 * clamp(f, 20, sampleRate * .42) / sampleRate); v.g = g / (1 + g);
    }
  }
  render(out, i, end) {
    const P = this.P, w = this.wave;
    for (; i < end; i++) {
      if (this.tick === 0) this.control();
      this.tick = (this.tick + 1) % CTRL;
      let sum = 0;
      for (let j = 0; j < VOICES; j++) {
        const v = this.v[j]; if (!v.st) continue;
        if (v.st === 1) { v.e += (1.25 - v.e) * this.ca; if (v.e >= 1) { v.e = 1; v.st = 2 } }
        else if (v.st === 2) v.e += (P.s - v.e) * this.cd;
        else { v.e -= v.e * this.cr; if (v.e < 2e-4) { v.st = 0; v.e = 0; v.a = v.b = v.c = v.d = 0; continue } }
        const dt = v.dt; let p = v.p += dt; if (p >= 1) p = v.p -= 1;
        const saw = 2 * p - 1 - blep(p, dt); let x = saw * P.saw;
        if (P.sqr) { let q = p + v.w; if (q >= 1) q -= 1; x += (saw - (2 * q - 1 - blep(q, dt))) * P.sqr * .8 }
        if (P.drw) { const y = p * 16, k = y | 0, f = y - k; x += (w[k] + (w[(k + 1) & 15] - w[k]) * f) * P.drw }
        if (P.chop) { const s = Math.sin(6.2831853 * this.cn * p) * 5, gate = .5 + .5 * s / (1 + Math.abs(s)) * 1.2; x *= 1 - P.chop + P.chop * gate }
        if (P.sub) { let q = v.sp += dt * .5; if (q >= 1) q = v.sp -= 1; let r = q + .5; if (r >= 1) r -= 1; x += (q < .5 ? 1 : -1) * P.sub * .8 + (blep(q, dt * .5) - blep(r, dt * .5)) * P.sub * .8 }
        if (P.noi) x += (Math.random() * 2 - 1) * P.noi * .8;
        const G = v.g, h = 1 - G, S = h * (G * G * G * v.a + G * G * v.b + G * v.c + v.d), k = this.kr;
        let u = (x * .7 * (1 + k * .45) - k * S) / (1 + k * G * G * G * G);
        u = u < -3 ? -1 : u > 3 ? 1 : u * (27 + u * u) / (27 + 9 * u * u);
        let z = (u - v.a) * G; let y = z + v.a; v.a = y + z;
        z = (y - v.b) * G; y = z + v.b; v.b = y + z;
        z = (y - v.c) * G; y = z + v.c; v.c = y + z;
        z = (y - v.d) * G; y = z + v.d; v.d = y + z;
        sum += y * v.e * v.vel;
      }
      if (P.mode === 'unison') sum *= .5;
      const o = sum - this.dcx + .9985 * this.dcy; this.dcx = sum; this.dcy = Math.abs(o) < 1e-12 ? 0 : o;
      out[i] = o * .4;
    }
  }
  process(_, outs) {
    const out = outs[0][0], n = out.length; let i = 0;
    while (this.q.length) {
      const at = Math.round(this.q[0].t * sampleRate) - currentFrame;
      if (at >= n) break;
      if (at > i) { this.render(out, i, at); i = at }
      this.exec(this.q.shift());
    }
    this.render(out, i, n);
    return true;
  }
}
registerProcessor('synth-track', SynthTrack);
