// Accordatore (microfono) e metronomo.
import * as S from './suono.js';
import { NOTE_IT, ACCORDATURA } from './musica.js';

/* ---------- riconoscere l'altezza di una corda (metodo YIN) ---------- */
// torna { f, chiaro } oppure null se non c'è una nota netta
export function altezza(b, sr, fMin = 58, fMax = 480) {
  const tMax = Math.min(Math.floor(sr / fMin), b.length >> 1), tMin = Math.max(2, Math.floor(sr / fMax)), n = b.length - tMax;
  let e = 0; for (let i = 0; i < b.length; i++) e += b[i] * b[i]; if (Math.sqrt(e / b.length) < 0.004) return null;
  const d = new Float32Array(tMax + 1); let somma = 0, meglio = -1; d[0] = 1;
  for (let t = 1; t <= tMax; t++) { let s = 0; for (let i = 0; i < n; i++) { const v = b[i] - b[i + t]; s += v * v; } somma += s; d[t] = somma ? s * t / somma : 1; }
  for (let t = tMin; t < tMax; t++) if (d[t] < 0.14) { while (t + 1 < tMax && d[t + 1] < d[t]) t++; meglio = t; break; }
  if (meglio < 0) return null;
  const a = d[meglio - 1], c = d[meglio], z = d[meglio + 1], q = a + z - 2 * c;
  return { f: sr / (meglio + (q ? (a - z) / (2 * q) : 0)), chiaro: 1 - c };
}
export const daHz = f => 69 + 12 * Math.log2(f / 440);
export const nomeNota = m => NOTE_IT[((Math.round(m) % 12) + 12) % 12];

const giu = n => ACCORDATURA.map(m => m - n);
export const PRESET = [['Standard', ACCORDATURA], ['Mezzo tono sotto (Vaughan)', giu(1)], ['Un tono sotto', giu(2)], ['Re basso (drop D)', [64, 59, 55, 50, 45, 38]]];

export function accordatore($, legge, scrive, brano) {
  let flusso = null, sorg = null, an = null, buf = null, giro = 0, corde = ACCORDATURA, fissa = -1, sordo = 0, ultime = [], fermo = 0, buone = new Set(), acceso = false, vista = 0;
  const box = $('#aCorde'), stato = t => { $('#aStato').textContent = t; };
  function scelte() {
    const s = $('#aTipo'), b = brano(), v = [...PRESET]; if (b?.accordatura && !v.some(([, a]) => a.join() === b.accordatura.join())) v.push([`Di "${b.titolo}"`, b.accordatura]);
    s.textContent = ''; v.forEach(([n], k) => s.add(new Option(n, k)));
    const k = b?.accordatura ? v.findIndex(([, a]) => a.join() === b.accordatura.join()) : Math.min(legge('accordo', 0), PRESET.length - 1);
    s.value = Math.max(0, k); s.onchange = () => { corde = v[+s.value][1]; if (+s.value < PRESET.length) scrive('accordo', +s.value); azzera(); }; corde = v[+s.value][1]; azzera();
  }
  function azzera() { fissa = -1; buone.clear(); ultime = []; disegnaCorde(-1); lancetta(null); }
  function disegnaCorde(att) {
    box.textContent = '';
    for (let k = 5; k >= 0; k--) {
      const b = document.createElement('button'); b.innerHTML = `<b>${nomeNota(corde[k])}</b><small>${buone.has(k) ? 'a posto' : k + 1 + 'ª'}</small>`; b.className = (k === att ? 'att ' : '') + (buone.has(k) ? 'ok' : ''); b.setAttribute('aria-pressed', fissa === k);
      b.setAttribute('aria-label', `Corda ${k + 1}, ${nomeNota(corde[k])}: ascolta`);
      b.onclick = () => { fissa = fissa === k ? -1 : k; ultime = []; if (fissa === k) { const t = S.audio().currentTime + 0.02; S.pizzica(k + 1, corde[k], t, 1); sordo = performance.now() + 2700; stato('Questo è il suono giusto. Poi pizzica la tua corda.'); } disegnaCorde(fissa); };
      box.append(b);
    }
  }
  function lancetta(c) { const x = $('#aLanc'); x.hidden = c == null; if (c != null) { x.style.left = `${50 + Math.max(-50, Math.min(50, c)) * 0.94}%`; x.classList.toggle('ok', Math.abs(c) <= 5); } }
  function ascolta() {
    if (!acceso) return; giro = setTimeout(ascolta, 60); if (performance.now() < sordo) return;
    an.getFloatTimeDomainData(buf); const r = altezza(buf, S.audio().sampleRate);
    if (!r) { if (performance.now() - vista > 1800 && vista) { vista = 0; ultime = []; lancetta(null); $('#aNota').textContent = '–'; stato('Pizzica una corda alla volta.'); disegnaCorde(fissa); } return; }
    vista = performance.now(); ultime.push(daHz(r.f)); if (ultime.length > 5) ultime.shift();
    const m = [...ultime].sort((a, b) => a - b)[ultime.length >> 1];
    if (ultime.length > 2 && Math.abs(daHz(r.f) - m) > 1.5) { ultime = [daHz(r.f)]; return; }
    let k = fissa; if (k < 0) corde.forEach((x, j) => { if (k < 0 || Math.abs(m - x) < Math.abs(m - corde[k])) k = j; });
    const c = Math.round((m - corde[k]) * 100), lontana = Math.abs(c) > 50;
    $('#aNota').textContent = nomeNota(corde[k]); lancetta(c);
    stato(Math.abs(c) <= 5 ? 'Giusta' : `${c < 0 ? 'Bassa' : 'Alta'} ${lontana ? 'di più di mezzo semitono' : `di ${Math.abs(c)} centesimi`}: ${c < 0 ? 'tira' : 'allenta'} ${lontana ? 'piano ' : ''}la corda`);
    if (Math.abs(c) <= 5) { if (++fermo > 5) buone.add(k); } else { fermo = 0; if (Math.abs(c) > 12) buone.delete(k); }
    disegnaCorde(k); if (buone.size === 6) stato('Chitarra accordata');
  }
  async function apri() {
    scelte(); $('#aNota').textContent = '–'; $('#dAcco').showModal(); $('#aRiprova').hidden = true; stato('Accendo il microfono.'); const ctx = S.audio(); acceso = true;
    try {
      const f = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!acceso) { f.getTracks().forEach(t => t.stop()); return; }
      flusso = f; sorg = ctx.createMediaStreamSource(f); an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0; buf = new Float32Array(an.fftSize); sorg.connect(an);
      stato('Pizzica una corda alla volta.'); vista = 0; ascolta();
    } catch (e) { acceso = false; $('#aRiprova').hidden = false; stato(e?.name === 'NotAllowedError' ? 'Il microfono è bloccato: dai il permesso a Manico nelle impostazioni del telefono. Intanto puoi toccare le corde e accordare a orecchio.' : 'Non riesco ad aprire il microfono. Puoi toccare le corde e accordare a orecchio.'); }
  }
  function chiudi() { acceso = false; clearTimeout(giro); sorg?.disconnect(); flusso?.getTracks().forEach(t => t.stop()); flusso = sorg = null; }
  $('#dAcco').addEventListener('close', chiudi); $('#aRiprova').onclick = () => { $('#dAcco').close(); setTimeout(apri, 60); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && $('#dAcco').open) $('#dAcco').close(); });
  return apri;
}

export function metronomo($, legge, scrive) {
  const m = Object.assign({ bpm: 80, q: 4 }, legge('metronomo', {})); let gira = 0, n = 0, pross = 0, tocchi = [], blocco = null;
  const NOMI = [[40, 'Molto lento'], [66, 'Lento'], [84, 'Andante'], [112, 'Moderato'], [140, 'Allegro'], [180, 'Veloce'], [999, 'Molto veloce']];
  const punti = k => [...$('#mPunti').children].forEach((x, j) => x.classList.toggle('ora', j === k));
  function agg() { m.bpm = Math.max(30, Math.min(260, Math.round(m.bpm))); $('#mBpm').textContent = m.bpm; $('#mR').value = m.bpm; $('#mNome').textContent = NOMI.find(x => m.bpm <= x[0])[1]; scrive('metronomo', m); [...$('#mQ').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.q === m.q)); if ($('#mPunti').children.length !== m.q) $('#mPunti').innerHTML = '<i></i>'.repeat(m.q); }
  function batti() { const c = S.audio(); while (pross < c.currentTime + 0.14) { const k = n++ % m.q, quando = pross; S.clic(quando, k === 0); setTimeout(() => gira && punti(k), Math.max(0, (quando - c.currentTime) * 1000)); pross += 60 / m.bpm; } }
  function via() { n = 0; pross = S.audio().currentTime + 0.08; gira = setInterval(batti, 40); $('#mVia').textContent = 'Ferma'; navigator.wakeLock?.request('screen').then(w => { if (gira) blocco = w; else w.release(); }).catch(() => {}); }
  function ferma() { clearInterval(gira); gira = 0; $('#mVia').textContent = 'Avvia'; punti(-1); S.silenzio(); blocco?.release().catch(() => {}); blocco = null; }
  $('#mVia').onclick = () => gira ? ferma() : via(); $('#mR').oninput = e => { m.bpm = +e.target.value; agg(); };
  $('#mMeno').onclick = () => { m.bpm--; agg(); }; $('#mPiu').onclick = () => { m.bpm++; agg(); };
  $('#mQ').onclick = e => { const q = +e.target.dataset?.q; if (q) { m.q = q; n = 0; agg(); } };
  $('#mTap').onclick = () => { const t = performance.now(); if (tocchi.length && t - tocchi.at(-1) > 2200) tocchi = []; tocchi.push(t); if (tocchi.length > 6) tocchi.shift(); if (tocchi.length > 2) { m.bpm = 60000 * (tocchi.length - 1) / (tocchi.at(-1) - tocchi[0]); agg(); } };
  $('#dMetro').addEventListener('close', ferma); document.addEventListener('visibilitychange', () => { if (document.hidden && gira) ferma(); });
  return () => { agg(); $('#dMetro').showModal(); };
}
