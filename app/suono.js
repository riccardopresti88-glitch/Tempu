// Corda pizzicata sintetica (Karplus-Strong): nessun file audio da scaricare.
let ctx, uscita; const cache = new Map();
export function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    uscita = ctx.createGain(); uscita.gain.value = 0.55;
    const corpo = ctx.createBiquadFilter(); corpo.type = 'peaking'; corpo.frequency.value = 190; corpo.gain.value = 5; corpo.Q.value = 1.1;
    const aria = ctx.createBiquadFilter(); aria.type = 'highshelf'; aria.frequency.value = 5200; aria.gain.value = -7;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    uscita.connect(corpo).connect(aria).connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function corda(midi) {
  if (cache.has(midi)) return cache.get(midi);
  const sr = ctx.sampleRate, f = 440 * Math.pow(2, (midi - 69) / 12), n = Math.floor(sr * 2.6), buf = ctx.createBuffer(1, n, sr), y = buf.getChannelData(0);
  const per = sr / f - 0.5, N = Math.floor(per), fr = per - N, a = (1 - fr) / (1 + fr), lin = new Float32Array(N);
  let lp = 0; for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.55; lin[i] = lp; }
  const pk = Math.floor(N * 0.18), ecc = lin.slice(); for (let i = 0; i < N; i++) lin[i] = ecc[i] - ecc[(i - pk + N) % N] * 0.8; // punto in cui si pizzica
  const perd = Math.pow(0.001, 1 / (f * (midi < 52 ? 4.6 : midi < 64 ? 3.4 : 2.4))); let k = 0, prec = 0, xa = 0, ya = 0, mx = 0;
  for (let i = 0; i < n; i++) { const v = lin[k], m = (v + prec) * 0.5 * perd; prec = v; const o = a * m + xa - a * ya; xa = m; ya = o; lin[k] = o; y[i] = v; if (++k >= N) k = 0; mx = Math.max(mx, Math.abs(v)); }
  for (let i = 0; i < n; i++) y[i] *= 0.8 / mx * Math.min(1, (n - i) / (sr * 0.3));
  cache.set(midi, buf); return buf;
}
const attive = new Map(); // una nota per corda: la nuova spegne la vecchia
let tutte = [];
export function pizzica(c, midi, quando, forza = 1, bend = 0, tempo = 0.2) {
  audio(); const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = corda(midi); if (bend) { s.playbackRate.setValueAtTime(1, quando); s.playbackRate.linearRampToValueAtTime(Math.pow(2, bend / 12), quando + tempo); } g.gain.value = 0.5 * forza; s.connect(g).connect(uscita); s.start(quando);
  const v = attive.get(c); if (v) v.gain.setTargetAtTime(0, quando, 0.012); attive.set(c, g);
  tutte.push([s, g]); if (tutte.length > 40) tutte.shift();
}
export function clic(quando, forte) { audio(); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = forte ? 1500 : 1000; g.gain.setValueAtTime(forte ? 0.25 : 0.14, quando); g.gain.exponentialRampToValueAtTime(0.001, quando + 0.05); o.connect(g).connect(ctx.destination); o.start(quando); o.stop(quando + 0.06); tutte.push([o, g]); if (tutte.length > 40) tutte.shift(); }
export function silenzio() { if (!ctx) return; for (const [s, g] of tutte) { try { g.gain.cancelScheduledValues(0); g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); s.stop(ctx.currentTime + 0.2); } catch { /* già finita */ } } tutte = []; attive.clear(); }
