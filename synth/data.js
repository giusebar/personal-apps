// Sounds, styles, progressions and scales. No audio or DOM here.
const mod = (n, m) => ((n % m) + m) % m;

const BASE = { saw: .7, sqr: 0, sub: 0, noi: 0, drw: 0, pw: 0, chop: 0, chopn: .3, oct: 0, cut: .6, res: .1, fenv: .3, fkey: .3, flfo: 0, a: 0, d: .4, s: .6, r: .3,
  lfow: 0, lfor: .45, lfop: 0, lfopw: 0, mode: 'poly', porta: 0, chord: 0, cho: 0, del: 0, rev: .15,
  wave: [0, .38, .7, .92, 1, .92, .7, .38, 0, -.38, -.7, -.92, -1, -.92, -.7, -.38] };
const DRUMSND = { tune: .5, dec: .5, del: 0, rev: .15 };

const SOUNDS = {
  'Basso rotondo': { saw: .35, sub: .8, cut: .36, res: .08, fenv: .3, d: .42, s: .35, r: .2, mode: 'mono', rev: 0 },
  'Basso acido': { saw: .8, cut: .24, res: .8, fenv: .55, d: .36, s: .1, r: .16, mode: 'mono', porta: .25, rev: .05 },
  'Basso synth': { saw: .5, sqr: .5, sub: .4, cut: .38, res: .3, fenv: .4, d: .38, s: .2, r: .18, mode: 'mono', rev: 0 },
  'Tappeto caldo': { saw: .45, sqr: .3, pw: .3, lfopw: .4, cut: .48, fenv: .1, a: .62, d: .6, s: .8, r: .62, lfor: .3, cho: .6, rev: .4 },
  'Organo': { saw: 0, sqr: .3, sub: .3, drw: .7, wave: [0, .8, 1, .6, .2, .5, .7, .3, 0, -.3, -.7, -.5, -.2, -.6, -1, -.8], cut: .7, fenv: 0, d: .4, s: .9, r: .14, cho: .55, lfor: .72, lfop: .08, rev: .2 },
  'Piano elettrico': { saw: 0, sqr: .18, drw: .8, cut: .52, fenv: .28, a: 0, d: .68, s: .12, r: .4, cho: .35, rev: .2 },
  'Accordo secco': { saw: .6, sqr: .3, cut: .44, res: .18, fenv: .4, d: .4, s: .06, r: .22, rev: .2 },
  'Ottoni': { saw: .8, cut: .4, res: .1, fenv: .4, a: .4, d: .55, s: .6, r: .35, cho: .3, rev: .25 },
  'Solista': { saw: .5, sqr: .4, cut: .56, res: .25, fenv: .25, d: .5, s: .7, r: .32, mode: 'mono', porta: .3, lfor: .74, lfop: .13, del: .3, rev: .2 },
  'Solista largo': { saw: .8, sub: .2, cut: .6, res: .15, fenv: .2, d: .5, s: .8, r: .38, mode: 'unison', porta: .2, del: .3, rev: .3 },
  'Campana': { saw: 0, drw: .9, wave: [0, 1, .2, .9, -.3, .4, -.8, .1, 0, -.1, .8, -.4, .3, -.9, -.2, -1], cut: .66, fenv: .2, d: .7, s: 0, r: .62, del: .25, rev: .45 },
  'Pizzicato': { saw: .5, sqr: .4, cut: .34, res: .3, fenv: .5, d: .33, s: 0, r: .3, del: .4, rev: .25 },
  'A fette': { saw: .8, chop: .9, chopn: .55, cut: .6, res: .3, flfo: .3, lfor: .4, d: .5, s: .6, r: .3, del: .3, rev: .2 }
};

const LANES = ['Cassa', 'Rullante', 'Piatto', 'Aperto', 'Clap'];
const TRACKS = ['Batteria', 'Basso', 'Accordi', 'Melodia'];
const CHORDS = [['Maggiore', [0, 4, 7]], ['Minore', [0, 3, 7]], ['Settima', [0, 4, 7, 10]], ['Minore 7', [0, 3, 7, 10]], ['Quinta', [0, 7, 12]], ['Sus 4', [0, 5, 7]]];
const ARPS = ['Su', 'Giù', 'Su e giù', 'Su, 2 ottave', 'Giù, 2 ottave', 'Su e giù, 2 ottave', 'Ordine suonato', 'Casuale'];

// Chord qualities: suffix, name, intervals
const Q = { maj: ['', 'Maggiore', [0, 4, 7]], min: ['m', 'Minore', [0, 3, 7]], 7: ['7', 'Settima', [0, 4, 7, 10]], m7: ['m7', 'Minore 7', [0, 3, 7, 10]], maj7: ['maj7', 'Maggiore 7', [0, 4, 7, 11]], dim: ['dim', 'Diminuito', [0, 3, 6]] };

const pr = s => s.split(' ').map(x => { const [d, q] = x.split(':'); return { d: +d, q: q || 'maj' } });
const BLUES = '0:7 5:7 0:7 0:7 5:7 5:7 0:7 0:7 7:7 5:7 0:7 7:7';
const PROGS = [
  ['Pop', 'maj', pr('0 7 9:min 5')], ['Rock', 'maj', pr('0 10 5 0')], ['Anni 50', 'maj', pr('0 9:min 5 7')], ['Jazz ii-V-I', 'maj', pr('2:m7 7:7 0:maj7 0:maj7')], ['Blues 12', 'maj', pr(BLUES)],
  ['Epico', 'min', pr('0:min 8 3 10')], ['Andaluso', 'min', pr('0:min 10 8 7:7')], ['Blues minore', 'min', pr('0:m7 0:m7 0:m7 0:m7 5:m7 5:m7 0:m7 0:m7 8:maj7 7:7 0:m7 7:7')], ['Dorico', 'min', pr('0:m7 5:7')], ['Lento', 'min', pr('0:min 5:min 10 3')]
];

const SCALES = {
  pmaj: ['Pentatonica maggiore', [0, 2, 4, 7, 9]], pmin: ['Pentatonica minore', [0, 3, 5, 7, 10]], blues: ['Blues', [0, 3, 5, 6, 7, 10]],
  ion: ['Maggiore', [0, 2, 4, 5, 7, 9, 11]], mix: ['Misolidia', [0, 2, 4, 5, 7, 9, 10]], aeo: ['Minore naturale', [0, 2, 3, 5, 7, 8, 10]], dor: ['Dorica', [0, 2, 3, 5, 7, 9, 10]], har: ['Minore armonica', [0, 2, 3, 5, 7, 8, 11]]
};
// Scales worth trying on a progression, best first.
function suggest(mode, prog) {
  const miss = k => prog.reduce((a, c) => a + Q[c.q][2].filter(i => !SCALES[k][1].includes((c.d + i) % 12)).length, 0);
  const rank = l => l.map((k, i) => [miss(k), i, k]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
  if (mode === 'maj' && prog.some(c => c.d === 0 && c.q === '7')) return ['blues', 'pmin', 'mix', 'pmaj'];
  return mode === 'maj' ? ['pmaj', ...rank(['ion', 'mix']), 'blues'] : ['pmin', ...rank(['aeo', 'dor', 'har']), 'blues'];
}

// Patterns are written as if the chord were C major; playback moves them to each chord.
const dr = s => Array.from({ length: 64 }, (_, i) => { const c = s[i % s.length]; return c === 'X' ? { v: 3, p: 100, r: 1 } : c === 'x' ? { v: 2, p: 100, r: 1 } : c === 'o' ? { v: 1, p: 100, r: 1 } : null });
const mel = list => { const a = Array(64).fill(null); for (const [i, n, l, v] of list) a[i] = { n: [].concat(n), l: l || 1, v: v || 2, p: 100, r: 1 }; return a };
const B = 36, C = 60, T7 = [C, C + 4, C + 7, C + 10], TR = [C, C + 4, C + 7];
const STYLES = {
  Rock: { bpm: 110, sw: 0, d: ['X.......x.x.....', '....X.......X...', 'X.x.X.x.X.x.X.x.', '', ''],
    b: ['Basso synth', [0, 2, 4, 6, 8, 10, 12, 14].map(i => [i, B, 1.6])], c: ['Accordo secco', [[0, TR, 6], [6, TR, 2], [10, TR, 5]], { s: .5, saw: .8, cho: .3 }] },
  Blues: { bpm: 84, sw: 1, prog: 4, d: ['X.......x.......', '....X.......X...', 'X.x.X.x.X.x.X.x.', '', ''],
    b: ['Basso rotondo', [[0, B, 2], [2, B, 1.5], [4, B + 4, 3], [8, B + 7, 3], [12, B + 9, 2], [14, B + 7, 1.5]]], c: ['Organo', [[2, T7, 1.5], [6, T7, 1.5], [14, T7, 1.5]]] },
  Funk: { bpm: 98, sw: 2, d: ['X..x......x.....', '....X..o.o..X..o', 'XoxoXoxoXoxoXo.o', '..............x.', ''],
    b: ['Basso synth', [[0, B, 2, 3], [3, B, 1], [6, B + 12, 1], [7, B + 7, 1], [10, B, 1.5], [12, B + 7, 1], [14, B + 9, 1], [15, B + 12, 1]]], c: ['Accordo secco', [[2, T7, 1], [5, T7, 1, 1], [7, T7, 1], [10, T7, 1], [13, T7, 1, 1]]] },
  Ballata: { bpm: 70, sw: 0, d: ['X......xx.......', '....x.......x...', 'x.o.x.o.x.o.x.o.', '', ''],
    b: ['Basso rotondo', [[0, B, 7], [8, B + 7, 6]]], c: ['Piano elettrico', [0, 7, 12, 16, 19, 16, 12, 7].map((n, i) => [i * 2, C - 12 + n, 3])] },
  Reggae: { bpm: 74, sw: 2, d: ['........X.......', '........x.......', 'x.x.X.x.x.x.X.x.', '', ''],
    b: ['Basso rotondo', [[0, B, 3], [4, B + 7, 1.5], [6, B + 4, 1.5], [8, B, 2], [11, B + 7, 1], [12, B + 12, 2]]], c: ['Organo', [[4, TR, 1], [6, TR, .7, 1], [12, TR, 1], [14, TR, .7, 1]]] },
  Synthwave: { bpm: 104, sw: 0, d: ['X...X...X...X...', '....X.......X...', 'x.x.x.x.x.x.x.x.', '..x...x...x...x.', '....x.......x...'],
    b: ['Basso acido', Array.from({ length: 16 }, (_, i) => [i, B + (i % 4 === 2 ? 12 : 0), .9, i % 4 ? 2 : 3]), { res: .45, porta: 0 }], c: ['Tappeto caldo', [[0, TR, 15.5]]] }
};
