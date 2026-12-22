const $ = s => document.querySelector(s), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('synth.' + k)) ?? d } catch (_) { return d } }, set(k, v) { try { localStorage.setItem('synth.' + k, JSON.stringify(v)); return true } catch (_) { return false } } };
const copy = o => JSON.parse(JSON.stringify(o));

/* ---------- song ---------- */
const sound = (name, over) => ({ ...copy(BASE), ...copy(SOUNDS[name]), ...over });
function newSong() {
  const s = { name: '', bpm: 100, swing: 0, count: true, key: 9, mode: 'min', prog: copy(PROGS[5][2]), scale: null, delay: 3, tracks: [
    { vol: .8, mute: false, len: 16, lanes: LANES.map(() => Array(64).fill(null)), snd: copy(DRUMSND), motion: {} },
    ...['Basso rotondo', 'Tappeto caldo', 'Solista'].map((n, i) => ({ vol: [.75, .6, .7][i], mute: false, len: 16, follow: i < 2, steps: Array(64).fill(null), snd: sound(n), preset: n, motion: {} }))] };
  applyStyle(s, 'Rock'); return s;
}
function applyStyle(s, name) {
  const y = STYLES[name]; s.bpm = y.bpm; s.swing = y.sw; s.style = name;
  if (y.prog != null) { s.mode = PROGS[y.prog][1]; s.prog = copy(PROGS[y.prog][2]); s.scale = null }
  Object.assign(s.tracks[0], { len: 16, lanes: y.d.map(dr), motion: {} });
  [y.b, y.c].forEach(([p, l, o], i) => Object.assign(s.tracks[i + 1], { len: 16, follow: true, steps: mel(l), snd: sound(p, o), preset: p, motion: {} }));
}
let S = store.get('cur');
if (!S || !Array.isArray(S.tracks) || S.tracks.length !== 4) S = newSong();
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 400) }, flush = () => store.set('cur', S);
addEventListener('pagehide', flush);

/* ---------- theory ---------- */
const SH = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], FL = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const relMaj = () => mod(S.key + (S.mode === 'min' ? 3 : 0), 12);
function nn(pc) { pc = mod(pc, 12); const k = relMaj(); return ([5, 10, 3, 8, 1, 0].includes(k) || !SCALES.ion[1].includes(mod(pc - k, 12)) ? FL : SH)[pc] }
const cname = c => nn(S.key + c.d) + Q[c.q][0];
const keyOff = () => S.key > 6 ? S.key - 12 : S.key;
const wrap = d => d > 6 ? d - 12 : d;
const chordAt = pos => S.prog[Math.floor(pos / 16) % S.prog.length];
function follow(notes, c) {
  const iv = Q[c.q][2], third = iv[1], fifth = iv[2], sev = iv[3];
  return notes.map(n => {
    const pc = mod(n, 12); let o = 0;
    if (pc === 3 || pc === 4) o = third - pc; else if (pc === 7) o = fifth - 7;
    else if ((pc === 10 || pc === 11) && notes.length > 2) o = (sev || 12) - pc;
    return n + o + wrap(c.d);
  });
}
const curScale = () => S.scale && SCALES[S.scale] ? S.scale : suggest(S.mode, S.prog)[0];

/* ---------- audio ---------- */
let ctx, ready, G = [], node = [], sends = [], master, fx = {}, drumBuf, noise, openHat;
const SEND = ['cho', 'del', 'rev'];
function ensure() {
  if (ready) { if (ctx.state !== 'running') ctx.resume(); return ready }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (_) { }
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); ctx.resume();
  ready = ctx.audioWorklet.addModule('engine.js').then(build).catch(e => { ready = null; toast('Audio non disponibile in questo browser'); throw e });
  return ready;
}
const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g };
function build() {
  const sr = ctx.sampleRate;
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .15; lim.connect(ctx.destination);
  master = gain(.8, lim);
  noise = ctx.createBuffer(1, sr * 2, sr); const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  // chorus: two modulated delays, left and right
  fx.cho = gain(1); const mg = ctx.createChannelMerger(2); mg.connect(master);
  [[.013, .5, .003], [.019, .63, -.0035]].forEach(([d, r, a], i) => { const dl = ctx.createDelay(.1), o = ctx.createOscillator(); dl.delayTime.value = d; o.frequency.value = r; o.connect(gain(a, dl.delayTime)); o.start(); fx.cho.connect(dl); dl.connect(mg, 0, i) });
  // delay
  fx.del = gain(.8); fx.dl = ctx.createDelay(2); const lp = ctx.createBiquadFilter(); lp.frequency.value = 3200; const fb = gain(.42);
  fx.del.connect(fx.dl); fx.dl.connect(lp); lp.connect(fb); fb.connect(fx.dl); lp.connect(master); setDelay();
  // reverb
  fx.rev = gain(1); const cv = ctx.createConvolver(), ir = ctx.createBuffer(2, sr * 2.2 | 0, sr);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; y += ((Math.random() * 2 - 1) - y) * (.7 - .5 * t); d[i] = y * Math.pow(1 - t, 3.2) } }
  cv.buffer = ir; fx.rev.connect(cv); cv.connect(gain(.9, master));
  drumBuf = drums(sr);
  S.tracks.forEach((t, i) => {
    G[i] = gain(0, master); sends[i] = {}; for (const k of SEND) { sends[i][k] = gain(0, fx[k]); G[i].connect(sends[i][k]) }
    if (i) { node[i] = new AudioWorkletNode(ctx, 'synth-track', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] }); node[i].connect(G[i]) }
  });
  syncAll();
}
function drums(sr) {
  const mk = (len, f) => { const b = ctx.createBuffer(1, len * sr | 0, sr), d = b.getChannelData(0); let ph = 0, hp = 0, pr = 0; f(d, (hz) => Math.sin(6.2831853 * (ph += hz / sr)), () => { const n = Math.random() * 2 - 1; hp = .75 * (hp + n - pr); pr = n; return hp }); return b };
  const E = (t, d) => Math.exp(-t / d);
  const hat = (len, dec) => mk(len, (d, s, n) => { for (let i = 0; i < d.length; i++) { const t = i / sr, m = [3170, 4210, 5330, 6790].reduce((a, f) => a + (((t * f) % 1) < .5 ? 1 : -1), 0) * .1; d[i] = (n() * .8 + m * .5) * E(t, dec) * .42 } });
  return [
    mk(.6, (d, s, n) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.tanh(s(47 + 160 * E(t, .022)) * 1.5) * E(t, .14) * .95 + n() * E(t, .002) * .25 } }),
    mk(.4, (d, s, n) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = s(185 + 90 * E(t, .012)) * E(t, .06) * .5 + n() * E(t, .075) * .62 } }),
    hat(.15, .024), hat(.6, .14),
    mk(.4, (d, s, n) => { for (let i = 0; i < d.length; i++) { const t = i / sr, k = t < .03 ? E(t % .01, .004) : E(t - .03, .07); d[i] = n() * k * .6 } })
  ];
}
const paramMsg = (snd, keys) => { const v = {}; for (const k of keys) if (!SEND.includes(k)) v[k] = k === 'chord' ? CHORDS[snd.chord][1] : snd[k]; return v };
function syncTrack(i) {
  if (!node[1]) return;
  const t = S.tracks[i]; if (i) node[i].port.postMessage({ k: 'p', v: paramMsg(t.snd, Object.keys(BASE)) });
  for (const k of SEND) sends[i][k].gain.setTargetAtTime((t.snd[k] || 0) ** 1.5, ctx.currentTime, .02);
}
function syncMix() { if (node[1]) S.tracks.forEach((t, i) => G[i].gain.setTargetAtTime(t.mute ? 0 : t.vol ** 2 * (i ? 3.4 : 1), ctx.currentTime, .012)) }
function setDelay() { if (fx.dl) fx.dl.delayTime.setTargetAtTime(clamp(60 / S.bpm / 4 * S.delay, .02, 1.9), ctx.currentTime, .05) }
function syncAll() { S.tracks.forEach((_, i) => syncTrack(i)); syncMix(); setDelay() }
function setParam(i, k, v, t) {
  if (!node[1]) return;
  if (SEND.includes(k)) sends[i][k].gain.setTargetAtTime(v ** 1.5, Math.max(t || 0, ctx.currentTime), .015);
  else if (i) node[i].port.postMessage({ k: 'p', t, v: { [k]: k === 'chord' ? CHORDS[v][1] : v } });
}
function hit(l, t, vel) {
  const d = S.tracks[0].snd, b = ctx.createBufferSource(), g = gain(0, G[0]); b.buffer = drumBuf[l]; b.playbackRate.value = 2 ** ((d.tune - .5) * 1.6);
  g.gain.setValueAtTime(vel, t); if (d.dec < .5) g.gain.setTargetAtTime(0, t + .01, .01 + d.dec * .4);
  b.connect(g); b.start(t); if ((l === 2 || l === 3) && openHat) openHat.gain.setTargetAtTime(0, t, .008); if (l === 3) openHat = g;
}
function click(t, hi) { const o = ctx.createOscillator(), g = gain(0, master); o.frequency.value = hi ? 1600 : 1100; g.gain.setValueAtTime(.4, t); g.gain.exponentialRampToValueAtTime(.001, t + .06); o.connect(g); o.start(t); o.stop(t + .07) }
let nid = 0;
function note(i, n, t, dur, vel) { const id = ++nid, p = node[i].port; p.postMessage({ k: 'on', id, note: n, vel, t }); if (dur) p.postMessage({ k: 'off', id, t: t + dur }); return id }

/* ---------- sequencer ---------- */
let playing = false, rec = false, pos = 0, beatT = 0, beatD = .6, timer, vq = [], lastV = -1, lock, dragging = null, skip = {}, sess = 0;
const VEL = [0, .45, .75, 1];
function warp(f) { // swing: 1 = eighths, 2 = sixteenths
  if (S.swing === 1) { const r = 2 / 3; return f < .5 ? f * 2 * r : r + (f - .5) * 2 * (1 - r) }
  if (S.swing === 2) { const h = Math.floor(f * 2) / 2, g = (f - h) * 2, r = .6; return h + (g < .5 ? g * 2 * r : r + (g - .5) * 2 * (1 - r)) / 2 }
  return f;
}
const heard = () => ctx.currentTime - (ctx.outputLatency || 0);
async function play() {
  if (playing) return stop();
  const my = ++sess; playing = true; ui();
  try { await ensure() } catch (_) { playing = false; ui(); return }
  if (my !== sess) return;
  pos = 0; vq = []; lastV = -1; skip = {}; arp.next = 0; beatD = 60 / S.bpm; beatT = ctx.currentTime + .12;
  if (S.count) { for (let i = 0; i < 4; i++) { click(beatT + i * beatD, !i); vq.push({ t: beatT + i * beatD, c: 4 - i }) } beatT += 4 * beatD }
  try { lock = await navigator.wakeLock?.request('screen') } catch (_) { }
  if (my !== sess) { lock?.release(); lock = null }
}
function stop() {
  sess++; playing = false; rec = false; vq = []; lastV = -1; lock?.release?.(); lock = null;
  for (let i = 1; i < 4; i++) if (node[i]) node[i].port.postMessage({ k: 'stop' });
  live.clear(); S.tracks.forEach((_, i) => syncTrack(i)); ui(); drawKeys(); marks();
}
function tick() {
  if (!node[1]) return;
  const look = ctx.currentTime + (document.hidden ? 1.4 : .11);
  if (playing) for (; ;) {
    const f = pos % 4, t = beatT + warp(f / 4) * beatD; if (t > look) break;
    fire(pos, t, (warp((f + 1) / 4) - warp(f / 4)) * beatD);
    vq.push({ t, pos }); pos++;
    if (pos % 4 === 0) { beatT += beatD; beatD = 60 / S.bpm }
  }
  if (!playing && arp.on && arp.held.length) { if (arp.next < ctx.currentTime) arp.next = ctx.currentTime + .01; while (arp.next < look) { const d = 60 / S.bpm / 4 * arp.div; arpHit(arp.next, d); arp.next += d } }
}
setInterval(tick, 25);
const chance = s => s.p >= 100 || Math.random() * 100 < s.p;
function fire(p, t, d) {
  const ch = chordAt(p), k0 = keyOff();
  S.tracks.forEach((tr, i) => {
    const st = p % tr.len, m = tr.motion;
    if (rec && dragging && dragging.i === i && MOTION(i).includes(dragging.k)) (m[dragging.k] = m[dragging.k] || Array(64).fill(null))[st] = tr.snd[dragging.k];
    else for (const k in m) if (m[k][st] != null) setParam(i, k, m[k][st], t);
    if (!i) { tr.lanes.forEach((l, j) => { const s = l[st]; if (!s || skip['0' + j] === p || !chance(s)) return; for (let r = 0; r < s.r; r++) hit(j, t + d / s.r * r, VEL[s.v]) }); return }
    const s = tr.steps[st]; if (!s || !s.n.length || skip[i] === p || (rec && arp.on && arp.held.length && cur === i) || !chance(s)) return;
    const ns = (tr.follow ? follow(s.n, ch) : s.n).map(n => n + k0), len = s.r > 1 ? d / s.r * .8 : Math.max(.03, (s.l - 1) * beatD / 4 + d * .92);
    for (let r = 0; r < s.r; r++) for (const n of ns) note(i, n, t + d / s.r * r, len, VEL[s.v]);
  });
  if (arp.on && arp.held.length && cur && p % arp.div === 0) { const n = arpHit(t, d * arp.div); if (rec) write(p, n, arp.div * .8, true) }
}
const MOTION = i => i ? Object.keys(BASE).filter(k => !['wave', 'mode', 'chord'].includes(k)) : SEND;

/* arpeggiator */
const arp = { on: false, type: 0, div: 2, hold: false, held: [], i: 0, next: 0 };
function arpHit(t, d) {
  const h = arp.type === 6 ? arp.held : [...arp.held].sort((a, b) => a - b), ty = arp.type;
  let s = [3, 4, 5].includes(ty) ? [...h, ...h.map(n => n + 12)] : [...h];
  if (ty === 1 || ty === 4) s.reverse(); if (ty === 2 || ty === 5) s = [...s, ...s.slice(1, -1).reverse()];
  const n = ty === 7 ? s[Math.random() * s.length | 0] : s[arp.i % s.length]; arp.i++; note(cur, n, t, d * .8, .8); return n;
}

/* recording: write a played note on step p */
const toStored = (n, p, tr) => n - keyOff() - (tr.follow ? wrap(chordAt(p).d) : 0);
function write(p, n, l, single) {
  const tr = S.tracks[cur], st = p % tr.len, x = toStored(n, p, tr), s = tr.steps[st];
  if (s && !single) { if (!s.n.includes(x) && s.n.length < 4) s.n.push(x) } else tr.steps[st] = { n: [x], l: l || 1, v: 2, p: 100, r: 1 };
  save(); return tr.steps[st];
}
function nearest() { // step closest to what the player hears now
  const t = heard(), last = pos - 1; if (last < 0) return null;
  const f = last % 4, bt = f === 3 ? beatT - beatD : beatT, lt = bt + warp(f / 4) * beatD;
  const p = last + Math.round((t - lt) / (beatD / 4)); return p < 0 ? null : p;
}

/* ---------- live playing ---------- */
const live = new Map(); // pointer -> {n,id,step,t}
let cur = 2, tab = 'base', oct = 4, page = 0, lane = 0, sel = null, edit = null, bendOn = false;
async function down(ptr, n) {
  const slot = { n, tr: cur }; live.set(ptr, slot); keyMark();
  try { await ensure() } catch (_) { return }
  if (live.get(ptr) !== slot) return;
  const now = ctx.currentTime, tr = S.tracks[cur];
  if (!cur) { hit(n, now, 1); if (rec && playing) { const p = nearest(); if (p != null) { tr.lanes[n][p % tr.len] = { v: 3, p: 100, r: 1 }; if (p >= pos) skip['0' + n] = p; save(); marks() } } return }
  if (tab === 'passi' && sel != null && !(playing && rec)) { toggleNote(n); note(cur, n, now, .25, .8); return }
  if (arp.on) { slot.arp = true; if (!arp.held.includes(n)) arp.held.push(n); else if (arp.hold) arp.held = arp.held.filter(x => x !== n); return }
  slot.id = note(cur, n, 0, 0, .85);
  if (rec && playing) { const p = nearest(); if (p != null) { if (p >= pos) skip[cur] = p; slot.t = now; slot.step = write(p, n, 1, !p_has(p)); marks() } }
}
const recSeen = {}; // first note on a step in this pass replaces, the next ones stack
function p_has(p) { const k = cur + ':' + p; const h = recSeen.k === k; recSeen.k = k; return h }
function up(ptr) {
  const s = live.get(ptr); if (!s) return; live.delete(ptr); keyMark();
  if (s.arp && !arp.hold) { if (![...live.values()].some(x => x.n === s.n)) arp.held = arp.held.filter(x => x !== s.n); if (!arp.held.length) arp.i = 0 }
  if (s.id) { node[s.tr].port.postMessage({ k: 'off', id: s.id }); if (s.step) { s.step.l = clamp(Math.round((ctx.currentTime - s.t) / (beatD / 4)), 1, 16); save() } }
}
function toggleNote(n) {
  const tr = S.tracks[cur], x = n - keyOff(), s = tr.steps[sel];
  if (!s) tr.steps[sel] = { n: [x], l: 1, v: 2, p: 100, r: 1 };
  else if (s.n.includes(x)) { s.n = s.n.filter(y => y !== x); if (!s.n.length) tr.steps[sel] = null } else { if (s.n.length > 3) s.n.shift(); s.n.push(x) }
  save(); render();
}

/* riser */
let riser;
async function rise(bars) {
  await ensure(); if (riser) { riser.stop(); riser = null; return render() }
  const now = ctx.currentTime, bar = beatD * 4; let len = bars * 240 / S.bpm;
  if (playing) { const left = (16 - pos % 16) / 4 * beatD + Math.min(0, beatT - now); len = Math.max(.5, left + (bars - 1) * bar) }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = gain(0, master); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 2.5;
  f.frequency.setValueAtTime(250, now); f.frequency.exponentialRampToValueAtTime(9000, now + len); g.gain.setValueAtTime(.001, now); g.gain.exponentialRampToValueAtTime(.55, now + len); g.gain.setTargetAtTime(0, now + len, .015);
  s.connect(f); f.connect(g); g.connect(sendsRev()); s.start(now); s.stop(now + len + .1); riser = s; s.onended = () => { if (riser === s) { riser = null; if (tab === 'suona') render() } }; render();
}
const sendsRev = () => fx.riserSend || (fx.riserSend = gain(.4, fx.rev));

/* D-Motion */
let tilt = null;
function onTilt(e) {
  if (e.gamma == null) return; if (!tilt) tilt = { g: e.gamma, b: e.beta };
  const dead = x => Math.abs(x) < 4 ? 0 : x - Math.sign(x) * 4, bend = clamp(dead(e.gamma - tilt.g) / 35, -1, 1) * 2, m = clamp(dead(tilt.b - e.beta) / 45, -1, 1) * .45;
  if (cur && node[1]) node[cur].port.postMessage({ k: 'p', v: { bend, mcut: m } });
  const el = $('#tilt'); if (el) el.textContent = `Intonazione ${bend.toFixed(1).replace('.', ',')} · Filtro ${Math.round(m / .45 * 100)}%`;
}
async function toggleTilt() {
  if (bendOn) { tiltOff(); return render() }
  try { if (window.DeviceOrientationEvent?.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') throw 0; if (!window.DeviceOrientationEvent) throw 0 } catch (_) { return toast('Sensore di movimento non disponibile') }
  bendOn = true; tilt = null; addEventListener('deviceorientation', onTilt); ensure(); render(); setTimeout(() => { if (bendOn && !tilt) { tiltOff(); render(); toast('Questo dispositivo non ha il sensore') } }, 1500);
}
function tiltOff() { bendOn = false; removeEventListener('deviceorientation', onTilt); for (let i = 1; i < 4; i++) node[i]?.port.postMessage({ k: 'p', v: { bend: 0, mcut: 0 } }) }

/* ---------- UI ---------- */
let toastT;
function toast(msg, undo) { const el = $('#toast'); el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Annulla</button>' : ''}`; el.hidden = false; if (undo) el.querySelector('button').onclick = () => { el.hidden = true; undo() }; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, undo ? 7000 : 3000) }
function change(msg, fn) { const old = JSON.stringify(S); fn(); after(); toast(msg, () => { S = JSON.parse(old); after() }) }
function after() { sel = null; edit = null; page = 0; syncAll(); save(); ui(); render() }

const opts = (a, v) => a.map(([k, l]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const select = (id, label, a, v) => `<label class="sel">${label}<select data-s="${id}">${opts(a, v)}</select></label>`;
const press = (act, label, on, cls = 'chip') => `<button class="${cls}" data-a="${act}"${on == null ? '' : ` aria-pressed="${!!on}"`}>${esc(label)}</button>`;
function knob(k, label, v) {
  const a = (-135 + 270 * v) * Math.PI / 180, r = x => `${(28 + Math.sin(a) * x).toFixed(1)}`, q = x => `${(28 - Math.cos(a) * x).toFixed(1)}`;
  return `<div class="knob" role="slider" tabindex="0" data-k="${k}" data-l="${label}" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v * 100)}"><svg viewBox="0 0 56 56" aria-hidden="true"><path d="M11 45A24 24 0 1 1 45 45"/><path class="val" pathLength="100" stroke-dasharray="${(v * 100).toFixed(1)} 200" ${v < .005 ? 'style="stroke:none"' : ''} d="M11 45A24 24 0 1 1 45 45"/><line x1="${r(7)}" y1="${q(7)}" x2="${r(16)}" y2="${q(16)}"/></svg><span>${label}</span></div>`;
}
const knobs = a => `<div class="knobs">${a.map(([k, l]) => knob(k, l, S.tracks[cur].snd[k])).join('')}</div>`;

function render() {
  $('#tabs').innerHTML = [['base', 'Base'], ['passi', 'Passi'], ['suono', 'Suono'], ['suona', 'Suona']].map(([k, l]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`).join('');
  $('#pick').hidden = tab === 'base';
  $('#pick').innerHTML = TRACKS.map((n, i) => `<button data-t="${i}" aria-pressed="${cur === i}" class="${S.tracks[i].mute ? 'muted' : ''}">${n}</button>`).join('');
  $('#sname').textContent = S.name;
  $('#view').innerHTML = VIEWS[tab]();
  document.querySelectorAll('input[type=range]').forEach(r => r.style.setProperty('--p', r.value + '%'));
  drawKeys(); marks();
}
const VIEWS = {
  base() {
    const sc = curScale(), songs = Object.keys(store.get('songs', {}));
    return `<section><h2>Stile</h2><div class="chips">${Object.keys(STYLES).map(n => press('style:' + n, n, S.style === n)).join('')}</div></section>
<section><h2>Tracce</h2><div class="mix">${S.tracks.map((t, i) => `<div class="${t.mute ? 'off' : ''}"><span>${TRACKS[i]}</span><input type="range" min="0" max="100" value="${Math.round(t.vol * 100)}" data-vol="${i}" aria-label="Volume ${TRACKS[i]}"><button data-a="mute:${i}" aria-pressed="${t.mute}">${t.mute ? 'Muta' : 'Attiva'}</button></div>`).join('')}</div></section>
<section><h2>Giro di accordi, una battuta ciascuno</h2><div class="prog" id="prog">${S.prog.map((c, i) => `<button data-a="chord:${i}" class="${edit === i ? 'edit' : ''}">${cname(c)}</button>`).join('')}${S.prog.length < 16 ? '<button class="add" data-a="chadd" aria-label="Aggiungi accordo">+</button>' : ''}</div>
${edit != null && S.prog[edit] ? chordEd() : ''}
<div class="sels" style="margin-top:14px">${select('key', 'Tonalità', SH.map((n, i) => [i, n === FL[i] ? n : n + ' / ' + FL[i]]), S.key)}${select('mode', 'Modo', [['maj', 'Maggiore'], ['min', 'Minore']], S.mode)}${select('prog', 'Giri pronti', [['', 'Scegli…'], ...PROGS.map((p, i) => [i, `${p[0]} (${p[1] === 'maj' ? 'magg.' : 'min.'})`])], '')}</div></section>
<section><h2>Scala per improvvisare</h2><div class="chips">${suggest(S.mode, S.prog).map(k => press('scale:' + k, SCALES[k][0], sc === k)).join('')}</div>
<div id="fret">${fret(S.prog[0])}</div><p class="hint">In rosso la tonica ${nn(S.key)}, in pieno le note dell'accordo che suona.</p></section>
<section><h2>Tempo</h2><div class="sels">${select('swing', 'Andamento', [[0, 'Dritto'], [1, 'Shuffle, ottavi'], [2, 'Shuffle, sedicesimi']], S.swing)}${select('count', 'Conteggio iniziale', [[1, 'Una battuta'], [0, 'No']], S.count ? 1 : 0)}</div></section>
<section><h2>Le tue basi</h2><form class="row" data-f="song" style="flex-wrap:nowrap"><input type="text" name="n" maxlength="40" placeholder="Nome della base" aria-label="Nome della base" value="${esc(S.name)}"><button class="btn pri">Salva</button></form>
${songs.length ? `<ul class="list">${songs.map((n, i) => `<li><button data-a="load:${i}">${esc(n)}</button><button data-a="del:${i}">Elimina</button></li>`).join('')}</ul>` : ''}<p class="hint">Restano solo su questo dispositivo.</p></section>`;
  },
  passi() {
    const t = S.tracks[cur], pages = Math.ceil(t.len / 16); page = Math.min(page, pages - 1);
    const s = sel != null && stepAt(sel);
    return `<section>${cur ? '' : `<div class="lanes">${LANES.map((n, i) => `<button data-a="lane:${i}" aria-pressed="${lane === i}">${n}</button>`).join('')}</div>`}
<div class="pads" id="pads">${Array.from({ length: 16 }, (_, j) => pad(page * 16 + j)).join('')}</div>
<div class="row sp" style="margin-top:12px"><div class="pages">${pages > 1 ? Array.from({ length: pages }, (_, i) => `<button data-a="page:${i}" aria-pressed="${page === i}" aria-label="Pagina ${i + 1}">${i + 1}</button>`).join('') : ''}</div><div class="row"><button class="btn" data-a="dup"${t.len > 32 ? ' disabled' : ''}>Raddoppia</button>${press('clear', 'Svuota', null, 'btn')}</div></div></section>
${s ? `<section><div class="panel"><div class="sels">${select('sv', 'Forza', [[1, 'Piano'], [2, 'Media'], [3, 'Forte']], s.v)}${select('sp', 'Probabilità', [100, 75, 50, 25].map(x => [x, x + '%']), s.p)}${select('sr', 'Ripetizioni', [1, 2, 3, 4].map(x => [x, x === 1 ? 'Una' : x]), s.r)}${cur ? select('sl', 'Durata', [...new Set([.7, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, s.l])].sort((a, b) => a - b).map(x => [x, String(x).replace('.', ',') + (x === 1 ? ' passo' : ' passi')]), s.l) : ''}</div><div>${press('rmstep', 'Togli passo', null, 'btn')}</div></div></section>` : `<p class="hint">Tocca un passo per accenderlo${cur ? ', poi scegli le note sulla tastiera' : ''}.</p>`}
<section><div class="sels">${select('len', 'Lunghezza', Array.from({ length: 64 }, (_, i) => [i + 1, (i + 1) + (i ? ' passi' : ' passo')]), t.len)}${cur ? select('follow', 'Segue gli accordi', [[1, 'Sì'], [0, 'No']], t.follow ? 1 : 0) : ''}</div>
${cur && t.follow ? `<p class="hint">Scrivi le note come se l'accordo fosse ${nn(S.key)}: si spostano da sole a ogni cambio.</p>` : ''}
${Object.keys(t.motion).length ? `<div style="margin-top:14px">${press('nomotion', 'Cancella movimenti registrati', null, 'btn')}</div>` : ''}</section>`;
  },
  suono() {
    if (!cur) return `<section><h2>Batteria</h2>${knobs([['tune', 'Tono'], ['dec', 'Durata'], ['del', 'Delay'], ['rev', 'Riverbero']])}</section>${delaySel()}`;
    const t = S.tracks[cur], d = t.snd, mine = Object.keys(store.get('sounds', {}));
    return `<section><div class="sels"><label class="sel">Suono<select data-s="preset"><option value="">Personale</option><optgroup label="Pronti">${opts(Object.keys(SOUNDS).map(n => [n, n]), t.preset)}</optgroup>${mine.length ? `<optgroup label="Tuoi">${opts(mine.map(n => ['*' + n, n]), t.preset)}</optgroup>` : ''}</select></label></div></section>
<section><h2>Oscillatore</h2>${knobs([['saw', 'Sega'], ['sqr', 'Quadra'], ['sub', 'Sub'], ['noi', 'Rumore'], ['pw', 'Larghezza'], ['drw', 'Disegno'], ['chop', 'Chop'], ['chopn', 'Fette']])}
<div class="draw" id="draw" role="img" aria-label="Forma d'onda disegnata, trascina per modificarla">${d.wave.map(y => `<i style="--y:${y}"></i>`).join('')}</div><p class="hint">Trascina per disegnare l'onda. Il volume è la manopola Disegno.</p>
<div class="sels" style="margin-top:12px">${select('oct', 'Ottava', [-2, -1, 0, 1, 2].map(x => [x, x > 0 ? '+' + x : x]), d.oct)}</div></section>
<section><h2>Filtro</h2>${knobs([['cut', 'Taglio'], ['res', 'Risonanza'], ['fenv', 'Inviluppo'], ['fkey', 'Tastiera']])}</section>
<section><h2>Inviluppo</h2>${knobs([['a', 'Attacco'], ['d', 'Decadimento'], ['s', 'Tenuta'], ['r', 'Rilascio']])}</section>
<section><h2>LFO</h2>${knobs([['lfor', 'Velocità'], ['lfop', 'Vibrato'], ['flfo', 'Filtro'], ['lfopw', 'Larghezza']])}<div class="sels" style="margin-top:14px">${select('lfow', 'Forma', ['Sinusoide', 'Triangolo', 'Sega', 'Quadra', 'Casuale'].map((n, i) => [i, n]), d.lfow)}</div></section>
<section><h2>Voci</h2><div class="sels">${select('vmode', 'Modalità', [['mono', 'Mono'], ['unison', 'Unison'], ['poly', 'Poly'], ['chord', 'Accordo']], d.mode)}${d.mode === 'chord' ? select('chord', 'Accordo', CHORDS.map((c, i) => [i, c[0]]), d.chord) : ''}</div><div style="margin-top:16px">${knobs([['porta', 'Portamento']])}</div></section>
<section><h2>Effetti</h2>${knobs([['cho', 'Chorus'], ['del', 'Delay'], ['rev', 'Riverbero']])}</section>${delaySel()}
<section><h2>Salva questo suono</h2><form class="row" data-f="sound" style="flex-wrap:nowrap"><input type="text" name="n" maxlength="40" placeholder="Nome del suono" aria-label="Nome del suono"><button class="btn pri">Salva</button></form>${t.preset?.[0] === '*' ? `<div style="margin-top:12px">${press('delsound', 'Elimina ' + t.preset.slice(1), null, 'btn')}</div>` : ''}</section>`;
  },
  suona() {
    return `${cur ? `<section><h2>Arpeggiatore</h2><div class="chips">${press('arp', arp.on ? 'Acceso' : 'Spento', arp.on)}${press('hold', 'Tieni le note', arp.hold)}</div>${arp.hold ? '<p class="hint">Tocca un tasto per aggiungerlo, toccalo ancora per toglierlo.</p>' : ''}<div class="sels" style="margin-top:12px">${select('arpt', 'Tipo', ARPS.map((n, i) => [i, n]), arp.type)}${select('arpd', 'Velocità', [[4, 'Quarti'], [2, 'Ottavi'], [1, 'Sedicesimi']], arp.div)}</div></section>
<section><h2>D-Motion</h2>${press('tilt', bendOn ? 'Acceso' : 'Spento', bendOn)}<p class="hint" id="tilt">Inclina di lato per l'intonazione, avanti e indietro per il filtro.</p></section>` : ''}
<section><h2>Riser</h2><div class="chips">${riser ? press('rise:0', 'Ferma', true) : [1, 2, 4].map(n => press('rise:' + n, n === 1 ? '1 battuta' : n + ' battute')).join('')}</div><p class="hint">Rumore che sale e si chiude a inizio battuta.</p></section>
<p class="hint">Con Registra acceso, quello che suoni finisce nella traccia ${TRACKS[cur]}. Anche le manopole in Suono vengono registrate.</p>`;
  }
};
const delaySel = () => `<section><div class="sels">${select('delay', 'Tempo del delay, per tutte le tracce', [[2, 'Un ottavo'], [3, 'Ottavo puntato'], [4, 'Un quarto'], [1, 'Un sedicesimo']], S.delay)}</div></section>`;
function chordEd() {
  const c = S.prog[edit], dia = S.mode === 'maj' ? [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [9, 'min'], [11, 'dim']] : [[0, 'min'], [2, 'dim'], [3, 'maj'], [5, 'min'], [7, 'min'], [8, 'maj'], [10, 'maj']];
  return `<div class="panel"><div class="chips">${dia.map(([d, q]) => press(`setch:${d}:${q}`, cname({ d, q }), c.d === d && c.q === q)).join('')}</div><div class="sels">${select('croot', 'Fondamentale', Array.from({ length: 12 }, (_, d) => [d, nn(S.key + d)]), c.d)}${select('cq', 'Tipo', Object.entries(Q).map(([k, v]) => [k, v[1]]), c.q)}</div><div class="row">${S.prog.length > 1 ? press('chdel', 'Elimina', null, 'btn') : ''}${press('chok', 'Fatto', null, 'btn')}</div></div>`;
}
const stepAt = i => cur ? S.tracks[cur].steps[i] : S.tracks[0].lanes[lane][i];
function pad(i) {
  const t = S.tracks[cur], dead = i >= t.len, s = stepAt(i); let tie = false;
  if (cur && !s) for (let b = 1; b < 16 && i - b >= 0; b++) { const q = t.steps[i - b]; if (q) { tie = q.l > b; break } }
  const lab = !s ? '' : cur ? (s.n.length > 1 ? '×' + s.n.length : nn(s.n[0] + S.key)) : s.r > 1 ? '×' + s.r : '';
  return `<button data-p="${i}" ${dead ? 'disabled' : ''} class="${s ? 'on v' + s.v : ''} ${tie && !dead ? 'tie' : ''} ${dead ? 'dead' : ''} ${sel === i ? 'cur' : ''}" aria-label="Passo ${i + 1}${s ? ', acceso' : ''}">${lab}</button>`;
}
function fret(c) {
  const W = 364, sc = SCALES[curScale()][1], ch = c ? Q[c.q][2].map(i => (c.d + i) % 12) : [], X = f => f ? 24 + (f - .5) * 28 : 10, tun = [64, 59, 55, 50, 45, 40];
  let h = '';
  for (let f = 0; f <= 12; f++) h += `<line class="${f ? '' : 'nut'}" x1="${24 + f * 28}" x2="${24 + f * 28}" y1="12" y2="122"/>`;
  tun.forEach((m, s) => h += `<line x1="24" x2="${24 + 336}" y1="${12 + s * 22}" y2="${12 + s * 22}"/>`);
  tun.forEach((m, s) => { for (let f = 0; f <= 12; f++) { const d = mod(m + f - S.key, 12), on = sc.includes(d), inC = ch.includes(d); if (on || inC && c) h += `<g class="${inC ? 'ch' : ''} ${d === 0 ? 'rt' : ''}"><circle cx="${X(f)}" cy="${12 + s * 22}" r="9"/><text x="${X(f)}" y="${15 + s * 22}">${nn(m + f)}</text></g>` } });
  for (const f of [3, 5, 7, 9, 12]) h += `<text class="n" x="${X(f)}" y="141">${f}</text>`;
  return `<svg class="fret" viewBox="0 0 ${W} 146" role="img" aria-label="Manico della chitarra con la scala ${SCALES[curScale()][0]} di ${nn(S.key)}">${h}</svg>`;
}

/* keyboard */
const WH = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16], BK = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6], [13, 8], [15, 9]];
function drawKeys() {
  const el = $('#keys'); el.hidden = tab === 'base';
  if (el.hidden) { el.innerHTML = ''; measure(); return }
  const base = (oct + 1) * 12, sc = SCALES[curScale()][1], inS = n => sc.includes(mod(n - S.key, 12)) ? 's' : '';
  el.innerHTML = `<div class="oct">${cur ? `<button data-a="oct:-1" aria-label="Ottava giù">−</button><span>Ottava ${oct}</span><button data-a="oct:1" aria-label="Ottava su">+</button>` : '<span>Batteria</span>'}<button id="rec" data-a="rec" aria-pressed="${rec}">Registra</button></div><div class="kb" id="kb">${cur ? WH.map(o => `<div class="w ${inS(base + o)}" data-n="${base + o}">${nn(base + o)}</div>`).join('') + BK.map(([o, i]) => `<div class="b ${inS(base + o)}" data-n="${base + o}" style="left:calc(${i * 10}% - 3.5%)"></div>`).join('') : LANES.map((n, i) => `<div class="pad" data-n="${i}">${n}</div>`).join('')}</div><div style="height:8px"></div>`;
  keyMark(); measure();
}
const measure = () => document.documentElement.style.setProperty('--dock', $('#dock').offsetHeight + 'px');
function keyMark() {
  const on = new Set([...live.values()].map(x => x.n)); if (arp.hold && arp.on) arp.held.forEach(n => on.add(n));
  if (tab === 'passi' && cur && sel != null) stepAt(sel)?.n.forEach(n => on.add(n + keyOff()));
  document.querySelectorAll('#kb [data-n]').forEach(k => k.classList.toggle('down', on.has(+k.dataset.n)));
}
const keyAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('#kb [data-n]');
const kd = $('#keys');
kd.addEventListener('pointerdown', e => { const k = e.target.closest('[data-n]'); if (!k) return; e.preventDefault(); down(e.pointerId, +k.dataset.n) });
addEventListener('pointermove', e => { const s = live.get(e.pointerId); if (!s || !cur || (tab === 'passi' && sel != null)) return; const k = keyAt(e); if (k && +k.dataset.n !== s.n) { up(e.pointerId); down(e.pointerId, +k.dataset.n) } });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => up(e.pointerId));
kd.addEventListener('contextmenu', e => e.preventDefault());
const PC = 'awsedftgyhujkolp';
addEventListener('keydown', e => {
  if (e.target.matches('input,select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); play(); return }
  const i = PC.indexOf(e.key.toLowerCase()); if (i < 0 || e.repeat || tab === 'base') return; if (cur || i < 5) down('k' + i, cur ? (oct + 1) * 12 + i : i);
});
addEventListener('keyup', e => { const i = PC.indexOf(e.key.toLowerCase()); if (i >= 0) up('k' + i) });
addEventListener('blur', () => [...live.keys()].forEach(up));

/* knobs: drag sideways, so the page still scrolls */
function setKnob(el, v) {
  const k = el.dataset.k; v = clamp(v, 0, 1); S.tracks[cur].snd[k] = v; if (cur) S.tracks[cur].preset = '';
  setParam(cur, k, v); const f = document.createElement('div'); f.innerHTML = knob(k, el.dataset.l, v); el.innerHTML = f.firstChild.innerHTML; el.setAttribute('aria-valuenow', Math.round(v * 100)); save();
  const p = $('[data-s=preset]'); if (p) p.value = '';
}
let kn;
const view = $('#view');
view.addEventListener('pointerdown', e => {
  const k = e.target.closest('.knob'); if (k) { k.setPointerCapture(e.pointerId); kn = { el: k, x: e.clientX, v: S.tracks[cur].snd[k.dataset.k], id: e.pointerId, moved: false }; return }
  const d = e.target.closest('#draw'); if (d) { d.setPointerCapture(e.pointerId); drawing = true; drawAt(e, d) }
});
let drawing = false;
function drawAt(e, d) {
  const r = d.getBoundingClientRect(), i = clamp(Math.floor((e.clientX - r.left - 6) / (r.width - 12) * 16), 0, 15), y = clamp((r.top + r.height / 2 - e.clientY) / (r.height * .44), -1, 1), s = S.tracks[cur].snd;
  s.wave[i] = +y.toFixed(2); d.children[i].style.setProperty('--y', s.wave[i]); S.tracks[cur].preset = '';
  if (s.drw < .05) setKnob($('[data-k=drw]'), .7); setParam(cur, 'wave', s.wave); save();
}
view.addEventListener('pointermove', e => {
  if (drawing) { const d = $('#draw'); if (d) drawAt(e, d); return }
  if (!kn || kn.id !== e.pointerId) return; const dx = e.clientX - kn.x; if (!kn.moved && Math.abs(dx) < 3) return;
  kn.moved = true; dragging = { i: cur, k: kn.el.dataset.k }; setKnob(kn.el, kn.v + dx / 180); kn.el.querySelector('span').textContent = Math.round(S.tracks[cur].snd[kn.el.dataset.k] * 100);
});
for (const ev of ['pointerup', 'pointercancel']) view.addEventListener(ev, () => { drawing = false; if (kn) { kn.el.querySelector('span').textContent = kn.el.dataset.l; kn = null } dragging = null });
view.addEventListener('keydown', e => { const k = e.target.closest('.knob'); if (!k) return; const d = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .1, PageDown: -.1 }[e.key]; if (d) { e.preventDefault(); setKnob(k, S.tracks[cur].snd[k.dataset.k] + d) } });

/* actions */
const A = {
  style(n) { change('Stile ' + n, () => applyStyle(S, n)) },
  mute(i) { S.tracks[i].mute = !S.tracks[i].mute; syncMix(); save(); render() },
  chord(i) { edit = edit === +i ? null : +i; render() },
  chadd() { S.prog.push({ ...S.prog[S.prog.length - 1] }); edit = S.prog.length - 1; save(); render() },
  chdel() { S.prog.splice(edit, 1); edit = null; save(); render() },
  chok() { edit = null; render() },
  setch(d, q) { S.prog[edit] = { d: +d, q }; save(); render() },
  scale(k) { S.scale = k; save(); render() },
  load(i) { const m = store.get('songs', {}), n = Object.keys(m)[i]; if (playing) stop(); change('Aperta ' + n, () => { S = m[n] }) },
  del(i) { const m = store.get('songs', {}), n = Object.keys(m)[i], o = m[n]; delete m[n]; store.set('songs', m); render(); toast('Eliminata ' + n, () => { const x = store.get('songs', {}); x[n] = o; store.set('songs', x); render() }) },
  lane(i) { lane = +i; sel = null; ensure().then(() => { if (!playing) hit(lane, ctx.currentTime, .9) }, () => { }); render() },
  page(i) { page = +i; sel = null; render() },
  dup() { const t = S.tracks[cur], n = t.len, c = a => { for (let i = 0; i < n; i++) a[i + n] = copy(a[i]) }; if (n > 32) return; (cur ? [t.steps] : t.lanes).concat(Object.values(t.motion)).forEach(c); t.len = n * 2; save(); render(); toast(`Ora ${n * 2} passi`) },
  clear() { change(TRACKS[cur] + ' svuotata', () => { const t = S.tracks[cur]; t.motion = {}; if (cur) t.steps = Array(64).fill(null); else t.lanes = LANES.map(() => Array(64).fill(null)) }) },
  rmstep() { if (cur) S.tracks[cur].steps[sel] = null; else S.tracks[0].lanes[lane][sel] = null; sel = null; save(); render() },
  nomotion() { S.tracks[cur].motion = {}; syncTrack(cur); save(); render() },
  delsound() { const m = store.get('sounds', {}); delete m[S.tracks[cur].preset.slice(1)]; store.set('sounds', m); S.tracks[cur].preset = ''; save(); render() },
  oct(d) { oct = clamp(oct + +d, 1, 7); drawKeys() },
  rec() { rec = !rec; drawKeys(); if (rec && !playing) play() },
  arp() { arp.on = !arp.on; arp.held = []; arp.i = 0; ensure(); render() },
  hold() { arp.hold = !arp.hold; if (!arp.hold) arp.held = []; render() },
  tilt: toggleTilt, rise(n) { rise(+n) }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.a) { const [f, ...x] = d.a.split(':'); A[f](...x) }
  else if (d.tab) { tab = d.tab; sel = null; $('#toast').hidden = true; render(); scrollTo(0, 0) }
  else if (d.t) { cur = +d.t; sel = null; page = 0; arp.held = []; oct = cur === 1 ? 2 : 4; if (bendOn) for (let i = 1; i < 4; i++) node[i]?.port.postMessage({ k: 'p', v: { bend: 0, mcut: 0 } }); render() }
  else if (d.p) tapStep(+d.p);
});
function tapStep(i) {
  const s = stepAt(i);
  if (!cur) { if (s && sel === i) { S.tracks[0].lanes[lane][i] = null; sel = null } else { if (!s) S.tracks[0].lanes[lane][i] = { v: 2, p: 100, r: 1 }; sel = i } }
  else {
    const t = S.tracks[cur];
    if (s && sel === i) { t.steps[i] = null; sel = null }
    else { if (!s) t.steps[i] = lastStep && lastStep.c === cur ? copy(lastStep.s) : { n: cur === 2 ? [60, S.mode === 'min' ? 63 : 64, 67] : [cur === 1 ? 36 : 60], l: 1, v: 2, p: 100, r: 1 }; sel = i; lastStep = { c: cur, s: copy(t.steps[i]) };
      const o = Math.floor((Math.min(...t.steps[i].n) + keyOff()) / 12) - 1; oct = clamp(o, 1, 7);
      if (!playing) ensure().then(() => t.steps[i]?.n.forEach(n => note(cur, n + keyOff(), ctx.currentTime, .25, .75)), () => { }) }
  }
  save(); render();
}
let lastStep;
document.addEventListener('change', e => {
  const k = e.target.dataset.s; if (!k) return; const v = e.target.value, n = +v, t = S.tracks[cur];
  const snd = (p, x) => { t.snd[p] = x; t.preset = ''; setParam(cur, p, x) }, st = (p) => { const s = stepAt(sel); if (s) { s[p] = n; if (cur) lastStep = { c: cur, s: copy(s) } } };
  switch (k) {
    case 'key': S.key = n; break; case 'mode': S.mode = v; S.scale = null; break;
    case 'prog': if (v !== '') change('Giro ' + PROGS[n][0], () => { S.mode = PROGS[n][1]; S.prog = copy(PROGS[n][2]); S.scale = null }); return;
    case 'swing': S.swing = n; break; case 'count': S.count = !!n; break; case 'delay': S.delay = n; setDelay(); break;
    case 'croot': S.prog[edit].d = n; break; case 'cq': S.prog[edit].q = v; break;
    case 'len': t.len = n; if (sel >= n) sel = null; break; case 'follow': t.follow = !!n; break;
    case 'sv': st('v'); break; case 'sp': st('p'); break; case 'sr': st('r'); break; case 'sl': st('l'); break;
    case 'oct': snd('oct', n); break; case 'lfow': snd('lfow', n); break; case 'vmode': snd('mode', v); break; case 'chord': snd('chord', n); break;
    case 'arpt': arp.type = n; arp.i = 0; break; case 'arpd': arp.div = n; break;
    case 'preset': if (!v) break; t.snd = v[0] === '*' ? { ...copy(BASE), ...store.get('sounds', {})[v.slice(1)] } : sound(v); t.preset = v; syncTrack(cur); break;
  }
  save(); render(); ui();
});
document.addEventListener('input', e => { const i = e.target.dataset.vol; if (i == null) return; S.tracks[i].vol = e.target.value / 100; e.target.style.setProperty('--p', e.target.value + '%'); syncMix(); save() });
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target.dataset.f, n = e.target.n.value.trim(); if (!n) return e.target.n.focus();
  const key = f === 'song' ? 'songs' : 'sounds', m = store.get(key, {});
  if (f === 'song') { S.name = n; m[n] = S } else { m[n] = S.tracks[cur].snd; S.tracks[cur].preset = '*' + n }
  const ok = store.set(key, m); save(); document.activeElement?.blur(); render(); toast(ok ? 'Salvato' : 'Memoria del browser piena o bloccata');
});

/* transport */
function setBpm(v) { S.bpm = clamp(Math.round(v) || 100, 40, 220); setDelay(); save(); ui() }
$('#play').onclick = play; $('#bpm').onchange = e => setBpm(+e.target.value);
for (const [id, d] of [['#bm', -1], ['#bp', 1]]) { let h, r; const b = $(id); b.addEventListener('pointerdown', () => { h = setTimeout(() => r = setInterval(() => setBpm(S.bpm + d * 2), 90), 400) }); for (const x of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(x, () => { clearTimeout(h); clearInterval(r); }); b.addEventListener('click', () => setBpm(S.bpm + d)) }
function ui() {
  const b = $('#play'); b.classList.toggle('live', playing); b.setAttribute('aria-label', playing ? 'Ferma' : 'Avvia');
  b.innerHTML = playing ? '<svg viewBox="0 0 18 18"><rect x="2" y="2" width="14" height="14" rx="2"/></svg>' : '<svg viewBox="0 0 18 18"><path d="M4 1.5v15l12-7.5z"/></svg>';
  $('#bpm').value = S.bpm; if (!playing) $('#now').innerHTML = `${cname(S.prog[0])}<small>${S.prog.length} battut${S.prog.length > 1 ? 'e' : 'a'}</small>`;
}
let shownBar = null;
function marks() {
  const p = lastV, bar = p < 0 ? -1 : Math.floor(p / 16) % S.prog.length;
  if (tab === 'passi') { const st = p < 0 ? -1 : p % S.tracks[cur].len; document.querySelectorAll('#pads button').forEach(b => b.classList.toggle('play', +b.dataset.p === st)) }
  if (tab === 'base') { [...document.querySelectorAll('#prog [data-a^="chord:"]')].forEach((b, i) => b.classList.toggle('now', i === bar)); if (bar >= 0 || shownBar >= 0) { const f = $('#fret'), key = Math.max(0, bar); if (f && (f.dataset.b !== String(key))) { f.dataset.b = key; f.innerHTML = fret(S.prog[key]) } } }
  if (bar >= 0) { const c = S.prog[bar], nx = S.prog[(bar + 1) % S.prog.length], h = `${cname(c)}<small>poi ${cname(nx)}</small>`; const el = $('#now'); if (el.dataset.h !== h || shownBar === -1) { el.innerHTML = h; el.dataset.h = h } }
  shownBar = bar;
}
(function frame() {
  requestAnimationFrame(frame); if (!playing || !ctx || !vq.length) return;
  const t = heard(); let x; while (vq.length && vq[0].t <= t) x = vq.shift();
  if (!x) return; if (x.c) { $('#now').innerHTML = `${5 - x.c}<small>Si parte</small>`; shownBar = -1; return } lastV = x.pos; marks(); if (rec && tab === 'passi' && x.pos % 4 === 0) padsRefresh();
})();
function padsRefresh() { const el = $('#pads'); if (el) { el.innerHTML = Array.from({ length: 16 }, (_, j) => pad(page * 16 + j)).join(''); marks() } }
document.addEventListener('visibilitychange', async () => { if (document.hidden) flush(); else if (playing) { ctx?.resume(); try { lock = await navigator.wakeLock?.request('screen') } catch (_) { } } });
ui(); render();
