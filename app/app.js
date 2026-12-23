import { Scena, COLORI } from './scena.js';
import * as M from './musica.js';
import * as S from './suono.js';
import { accordatore, metronomo } from './strumenti.js';
import { BRANI, ELENCO, DA_AGGIUNGERE } from './brani.js';
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const mem = { leggi(k, d) { try { return JSON.parse(localStorage.getItem('manico-' + k)) ?? d; } catch { return d; } }, scrivi(k, v) { try { localStorage.setItem('manico-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const opz = Object.assign({ met: false, conta: true, manc: false, vel: 100, mano: 1, vista: 'occhi', brano: 'inno' }, mem.leggi('opzioni', {}));
const salvaOpz = () => mem.scrivi('opzioni', opz);

let brano, i = 0, pos = 0, suona = false, ancora = 0, prossimoEv = 0, prossimoClic = 0, ripeti = null, modo = 'home', attesa = 0, blocco = null;
const scena = new Scena($('#tela'));
const spb = () => 60 / (brano.bpm * opz.vel / 100);
const midi = (c, f) => (brano?.accordatura || M.ACCORDATURA)[c - 1] + f + (brano?.capo || 0);

/* ---------- stato mostrato ---------- */
function mostraEv(n) {
  i = Math.max(0, Math.min(brano.eventi.length - 1, n)); const e = brano.eventi[i]; let pross = [];
  for (let k = i + 1; k < brano.eventi.length && k < i + 5 && !pross.length; k++) {
    const q = brano.eventi[k]; q.note.forEach(([s, f], j) => { const d = q.ditoNota[j], o = e.dita[d]; if (f > 0 && !(o && o.f === f && o.a >= s && o.b <= s)) pross.push({ s, f, d }); });
  }
  const mute = []; if (e.acc && e.note.length > 2) { const a = M.leggiAccordo(e.acc); a.tasti.forEach((f, k) => f < 0 && mute.push(k + 1)); }
  scena.mostra({ dita: e.dita, pos: e.pos, vuote: e.note.filter(n => n[1] === 0).map(n => n[0]), mute, prossime: pross });
  scriviDita(e.dita, e.note, e.ditoNota, e.acc);
}
function scriviDita(dita, note, ditoNota, acc) {
  const el = $('#istr'); let h = '';
  h += '<div>';
  for (let d = 1; d < 5; d++) {
    const o = dita[d]; if (!o) continue; const ora = ditoNota.includes(d), tira = note.find((n, k) => n[2] && ditoNota[k] === d);
    const dove = o.a === o.b ? M.NOMI_CORDE[o.a - 1] : `barré ${o.a - o.b + 1} corde`;
    h += `<span class="dito ${ora ? '' : 'tenuto'}"><i style="background:${COLORI[d]}">${d}</i>${dove}, tasto ${o.f}${tira ? ', tira ' + (tira[2] <= 1 ? 'mezzo tono' : tira[2] <= 2 ? 'un tono' : 'un tono e mezzo') : ''}</span>`;
  }
  const v = note.filter(n => n[1] === 0).map(n => M.NOMI_CORDE[n[0] - 1]);
  if (v.length && !acc && v.length < 4) h += `<span class="dito vuota"><i>0</i>${v.join(', ')} a vuoto</span>`;
  el.innerHTML = (acc ? `<span id="acc">${M.nomeIt(M.leggiAccordo(acc))}</span>` : '') + h + '</div>';
}
function suonaEv(e, quando) {
  const nn = [...e.note].sort((a, b) => e.dir < 0 ? a[0] - b[0] : b[0] - a[0]);
  nn.forEach(([c, f, b], k) => S.pizzica(c, midi(c, f), quando + (e.dir ? k * 0.014 : k * 0.003), e.dir ? 0.62 : 0.95, b, Math.min(0.28, e.d * spb() * 0.45)));
}

/* ---------- riproduzione ---------- */
const evA = t => { const a = brano.eventi; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].t < t - 1e-6) lo = m + 1; else hi = m; } return lo; };
const estremi = () => { const q = M.quartiBattuta(brano), l = brano.levare || 0; return ripeti ? [Math.max(0, l + (ripeti.a - 1) * q - (ripeti.a === 1 ? l : 0)), Math.min(brano.fine, l + ripeti.b * q)] : [0, brano.fine]; };
let contato = false;
function via() {
  if (!contato) { contato = true; segnaUso(opz.brano, 1); }
  const ctx = S.audio(); let [a, b] = estremi(); if (pos >= b - 0.01 || pos < a) pos = a;
  suona = true; const cont = opz.conta ? 4 : 0; if (cont) for (let k = 0; k < cont; k++) S.clic(ctx.currentTime + 0.12 + k * spb(), k === 0);
  attesa = cont; ancora = ctx.currentTime + 0.12 + (cont - pos) * spb(); prossimoEv = evA(pos); prossimoClic = Math.ceil(pos - (brano.levare || 0) - 1e-6);
  $('#playP').setAttribute('d', 'M6 4h4.5v16H6zM13.5 4H18v16h-4.5z'); $('#play').setAttribute('aria-label', 'Pausa');
  navigator.wakeLock?.request('screen').then(w => { if (suona) blocco = w; else w.release(); }).catch(() => {});
}
function ferma() { if (!suona) return; suona = false; S.silenzio(); $('#playP').setAttribute('d', 'M7 4v16l13-8z'); $('#play').setAttribute('aria-label', 'Suona'); blocco?.release().catch(() => {}); blocco = null; }
function programma() {
  if (!suona) return; const ctx = S.audio(), p = spb(), ora = ctx.currentTime, [a, b] = estremi(), lim = (ora + 0.16 - ancora) / p;
  while (prossimoEv < brano.eventi.length && brano.eventi[prossimoEv].t < Math.min(lim, b - 1e-6)) { const e = brano.eventi[prossimoEv++]; suonaEv(e, Math.max(ora, ancora + e.t * p)); }
  if (opz.met) { const l = brano.levare || 0, q = M.quartiBattuta(brano); while (l + prossimoClic < Math.min(lim, b - 1e-6)) { S.clic(Math.max(ora, ancora + (l + prossimoClic) * p), prossimoClic % q === 0); prossimoClic++; } }
  if ((ora - ancora) / p >= b) {
    if (ripeti) { ancora += (b - a) * p; pos = a; prossimoEv = evA(a); prossimoClic = Math.ceil(a - (brano.levare || 0) - 1e-6); programma(); } else { ferma(); pos = 0; mostraEv(0); disegnaTab(); }
  }
}
setInterval(programma, 40);
let ultimoSuonato = -1;
function giro(t0) {
  const t = performance.now(); scena.passo((t - (giro.t || t)) / 1000); giro.t = t; void t0;
  if (suona) {
    pos = (S.audio().currentTime - ancora) / spb(); const [a, b] = estremi();
    if (pos >= a) {
      let k = evA(pos + 0.13 / spb()) - 1; while (k >= 0 && brano.eventi[k].t >= b - 1e-6) k--; if (k >= 0 && k !== i) mostraEv(k);
      const s = evA(pos + 1e-4) - 1; if (s !== ultimoSuonato && s >= 0) { ultimoSuonato = s; scena.pizzica(brano.eventi[s].note.map(n => n[0])); }
    }
    disegnaTab();
  }
  requestAnimationFrame(giro);
}
function passo(v) {
  ferma(); let n = i + v; const [a, b] = estremi(), p = evA(a), u = evA(b) - 1; if (n > u) n = ripeti ? p : u; if (n < p) n = p;
  mostraEv(n); pos = brano.eventi[i].t; suonaEv(brano.eventi[i], S.audio().currentTime + 0.01); scena.pizzica(brano.eventi[i].note.map(x => x[0])); disegnaTab();
}

/* ---------- tab ---------- */
const tab = $('#tab'), g = tab.getContext('2d'); let W = 0, H = 0, PX = 60, ditoSu = null;
function misuraTab() { const r = Math.min(devicePixelRatio || 1, 3); W = tab.clientWidth; H = tab.clientHeight; if (!W) return; tab.width = W * r; tab.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); disegnaTab(); }
const cap = () => Math.round(W * 0.3);
function disegnaTab() {
  if (!W || !brano || modo !== 'brano') return;
  const y0 = 42, dy = (H - y0 - 20) / 5, x0 = cap(), X = t => x0 + (t - pos) * PX, q = M.quartiBattuta(brano), l = brano.levare || 0, R = Math.min(dy * 0.49, 12);
  g.fillStyle = '#e4ede5'; g.fillRect(0, 0, W, H);
  if (ripeti) { const [a, b] = estremi(); g.fillStyle = '#c9dccd'; g.fillRect(X(a) - 12, 0, (b - a) * PX, H); }
  g.lineWidth = 1; for (let c = 0; c < 6; c++) { g.strokeStyle = '#7d978b'; g.lineWidth = 0.8 + c * 0.22; g.beginPath(); g.moveTo(Math.max(0, X(0) - 16), y0 + c * dy); g.lineTo(Math.min(W, X(brano.fine)), y0 + c * dy); g.stroke(); }
  g.textBaseline = 'middle'; const f0 = Math.floor((pos - x0 / PX - l) / q);
  for (let b = f0; l + b * q <= brano.fine + 0.01 && X(l + b * q) < W + 20; b++) { if (l + b * q < 0) continue; const x = X(l + b * q) - 14; g.strokeStyle = '#5d776c'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + 5 * dy); g.stroke(); if (l + b * q < brano.fine - 0.01) { g.fillStyle = '#5d776c'; g.font = '500 14px "Barlow Condensed"'; g.textAlign = 'right'; g.fillText(b + 1, x - 2, y0 - 23); } }
  g.strokeStyle = '#10241f'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y0 - 14); g.lineTo(x0, H - 6); g.stroke();
  let acc = null; const da = evA(pos - x0 / PX - 1); if (da > 0) acc = brano.eventi[da - 1].acc;
  for (let k = da; k < brano.eventi.length; k++) {
    const e = brano.eventi[k], x = X(e.t); if (x > W + 20) break; const ora = k === i;
    if (e.acc && e.acc !== acc) { g.fillStyle = '#10241f'; g.font = '700 20px "Barlow Condensed"'; g.textAlign = 'left'; g.fillText(M.nomeIt(M.leggiAccordo(e.acc)), x - 7, y0 - 24); } acc = e.acc;
    if (e.dir) { g.strokeStyle = '#5d776c'; g.lineWidth = 1.6; const u = H - 8, s = e.dir > 0 ? 1 : -1; g.beginPath(); g.moveTo(x, u - 5 * s); g.lineTo(x, u + 4 * s); g.moveTo(x - 3.5, u + 0.5 * s); g.lineTo(x, u + 4.5 * s); g.lineTo(x + 3.5, u + 0.5 * s); g.stroke(); }
    e.note.forEach(([c, f, b], j) => {
      const y = y0 + (c - 1) * dy, d = e.ditoNota[j], r = ora ? R * 1.1 : R;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = d ? COLORI[d] : '#e4ede5'; g.fill(); g.strokeStyle = '#10241f'; g.lineWidth = ora ? 2.2 : (d ? 0.8 : 1); g.stroke();
      g.fillStyle = '#10241f'; g.font = `700 ${Math.round(r * 1.55)}px "Barlow Condensed"`; g.textAlign = 'center'; g.fillText(f, x, y + 1);
      if (b) { g.strokeStyle = '#10241f'; g.lineWidth = 1.8; const x1 = x + r + 7, y1 = y - dy * 0.95; g.beginPath(); g.moveTo(x + r, y); g.quadraticCurveTo(x1, y, x1, y1); g.moveTo(x1 - 3.5, y1 + 5); g.lineTo(x1, y1); g.lineTo(x1 + 3.5, y1 + 5); g.stroke(); }
    });
  }
  if (X(0) > 34 || W) { g.fillStyle = 'rgba(228,237,229,.92)'; g.fillRect(0, y0 - 9, 26, H); g.fillStyle = '#3d574c'; g.font = '500 14px "Barlow Condensed"'; g.textAlign = 'left'; ['Mi', 'Si', 'Sol', 'Re', 'La', 'Mi'].forEach((n, c) => g.fillText(n, 5, y0 + c * dy)); }
}
tab.addEventListener('pointerdown', e => { ferma(); ditoSu = { x: e.clientX, p: pos, mosso: false }; tab.setPointerCapture(e.pointerId); });
tab.addEventListener('pointermove', e => { if (!ditoSu) return; const dx = e.clientX - ditoSu.x; if (Math.abs(dx) > 5) ditoSu.mosso = true; if (!ditoSu.mosso) return; pos = Math.max(0, Math.min(brano.fine - 0.01, ditoSu.p - dx / PX)); const k = Math.max(0, evA(pos + 0.02) - 1); if (k !== i) mostraEv(k); disegnaTab(); });
tab.addEventListener('pointerup', e => { if (!ditoSu) return; if (!ditoSu.mosso) { const t = pos + (e.clientX - tab.getBoundingClientRect().left - cap()) / PX; let k = evA(t); if (k > 0 && (k >= brano.eventi.length || t - brano.eventi[k - 1].t < brano.eventi[k].t - t)) k--; i = k; passo(0); } else { pos = brano.eventi[i].t; disegnaTab(); } ditoSu = null; });
tab.addEventListener('pointercancel', () => { ditoSu = null; });

/* ---------- brani ---------- */
function carica(b, id) {
  ferma(); contato = false; segnaUso(id); brano = b; ripeti = null; pos = 0; opz.brano = id; opz.aperto = true; salvaOpz(); aggRipeti();
  const dist = []; for (let k = 1; k < b.eventi.length; k++) dist.push(b.eventi[k].t - b.eventi[k - 1].t); dist.sort((x, y) => x - y);
  PX = Math.max(38, Math.min(170, 30 / Math.max(0.12, dist[Math.floor(dist.length * 0.08)] || 1)));
  cambiaModo('brano'); $('#titolo b').textContent = b.titolo; $('#titolo span').textContent = b.sotto = [b.autore, b.capo ? `capotasto al ${b.capo}` : '', M.descriviAccordatura(b.accordatura)].filter(Boolean).join(', '); mostraEv(0); disegnaTab();
}
// le canzoni aggiunte stanno in IndexedDB: molto più spazio di localStorage, dita già calcolate comprese
let tue = [];
const miei = () => tue;
const dbP = new Promise((ok, no) => { const r = indexedDB.open('manico', 1); r.onupgradeneeded = () => r.result.createObjectStore('brani', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
dbP.catch(() => {});
const inDb = fn => dbP.then(db => new Promise((ok, no) => { const t = db.transaction('brani', 'readwrite'), q = fn(t.objectStore('brani')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }));
async function salvaBrani(v) { tue = [...v, ...tue]; try { await inDb(s => { v.forEach(x => s.put(x)); }); navigator.storage?.persist?.(); return true; } catch { return false; } }
async function caricaMiei() {
  try { tue = (await inDb(s => s.getAll())).sort((a, b) => b.id.localeCompare(a.id)); } catch { tue = []; }
  const vecchi = mem.leggi('miei', []); if (vecchi.length && await salvaBrani(vecchi)) localStorage.removeItem('manico-miei');
}
const compatta = b => ({ dv: 3, titolo: b.titolo, autore: b.autore, bpm: b.bpm, tempo: b.tempo, levare: b.levare, accordatura: b.accordatura, capo: b.capo, fine: b.fine, eventi: b.eventi.map(e => ({ t: Math.round(e.t * 1000) / 1000, d: Math.round(e.d * 1000) / 1000, note: e.note, acc: e.acc, dir: e.dir, dita: e.dita, pos: e.pos, ditoNota: e.ditoNota })) });
function apri(id) {
  if (String(id).startsWith('mio')) { const m = miei().find(x => x.id === id); if (m) { if (!m.b.eventi[0].dita || m.b.dv !== 3) { M.calcolaDita(m.b); m.b.dv = 3; inDb(s => s.put(m)).catch(() => {}); } carica(m.b, id); return; } id = 'inno'; }
  const k = Math.max(0, ELENCO.findIndex(e => e.id === id)); carica(BRANI[k](), ELENCO[k].id);
}
async function aggiungi(b) {
  const id = 'mio' + Date.now(), ok = await salvaBrani([{ id, b: compatta(b) }]);
  carica(b, ok ? id : 'inno'); $('#dImporta').close(); $('#dBrani').close(); return ok;
}
/* preferiti, scalette e quanto suoni ogni brano: solo su questo telefono */
const lib = Object.assign({ pref: [], scal: [], uso: {} }, mem.leggi('libreria', {})), salvaLib = () => mem.scrivi('libreria', lib);
const segnaUso = (id, k) => { const u = lib.uso[id] ||= { n: 0, t: 0 }; if (k) u.n++; u.t = Date.now(); salvaLib(); };
let vistaB = 'tutti', apertoB = null;
const VISTE = [['tutti', 'Tutti'], ['pref', 'Preferiti'], ['scal', 'Scalette'], ['rec', 'Recenti'], ['uso', 'Più suonati'], ['art', 'Artisti']];
const ICO = { si: 'M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z', no: 'M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9zm0 4.5l-1.6 3.3-3.6.5 2.6 2.5-.6 3.6 3.2-1.7 3.2 1.7-.6-3.6 2.6-2.5-3.6-.5z', altro: 'M5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', su: 'M12 6l7 7-1.6 1.6L13 10.2V19h-2v-8.8l-4.4 4.4L5 13z', via: 'M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z' };
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const icona = (d, nome, fn) => { const b = el('button', 'ico'); b.setAttribute('aria-label', nome); b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; b.onclick = fn; return b; };
const tuttiBrani = () => [...miei().map(m => ({ id: m.id, titolo: m.b.titolo, autore: m.b.autore || 'Senza artista', mio: true, acc: M.descriviAccordatura(m.b.accordatura) || '', capo: m.b.capo || 0 })), ...ELENCO.map(e => ({ ...e, acc: '', capo: e.capo || 0 }))];
// nei brani già dentro l'app l'autore è una descrizione: qui li raccolgo sotto una voce sola
const artista = e => e.mio ? e.autore : /^(Tradizionale|Anonimo)/.test(e.autore) ? 'Tradizionali' : /^(L\.|F\.|J\.)/.test(e.autore) ? e.autore.replace(/, \d+$/, '') : 'Studi ed esercizi';
function rigaBrano(e, extra) {
  const f = document.createDocumentFragment(), r = el('div', 'brano'), b = el('button', '', e.titolo), pr = lib.pref.includes(e.id);
  b.append(el('small', '', [e.autore, e.acc, e.capo ? `capotasto al ${e.capo}` : '', vistaB === 'uso' ? `suonato ${lib.uso[e.id].n} ${lib.uso[e.id].n === 1 ? 'volta' : 'volte'}` : ''].filter(Boolean).join(', ')));
  b.onclick = () => { apri(e.id); $('#dBrani').close(); }; r.append(b);
  if (extra) r.append(...extra);
  else {
    const s = icona(pr ? ICO.si : ICO.no, pr ? 'Togli dai preferiti' : 'Metti nei preferiti', () => { lib.pref = pr ? lib.pref.filter(x => x !== e.id) : [e.id, ...lib.pref]; salvaLib(); elenca(); }); s.setAttribute('aria-pressed', pr);
    const m = icona(ICO.altro, 'Altro', () => { apertoB = apertoB === e.id ? null : e.id; elenca(); }); m.setAttribute('aria-expanded', apertoB === e.id); r.append(s, m);
  }
  f.append(r); if (!extra && apertoB === e.id) f.append(altroBrano(e)); return f;
}
function altroBrano(e) {
  const z = el('div', 'sotto');
  for (const s of lib.scal) { const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = s.ids.includes(e.id); c.onchange = () => { s.ids = c.checked ? [...s.ids, e.id] : s.ids.filter(x => x !== e.id); salvaLib(); }; l.append(c, `Nella scaletta "${s.n}"`); z.append(l); }
  const r = el('div', 'riga2'), i = el('input'), b = el('button', 'vuoto', 'Crea'); i.type = 'text'; i.placeholder = 'Nuova scaletta'; i.setAttribute('aria-label', 'Nome della nuova scaletta'); b.onclick = () => { const n = i.value.trim(); if (!n) return i.focus(); lib.scal.push({ n, ids: [e.id] }); salvaLib(); elenca(); }; r.append(i, b); z.append(r);
  if (e.mio) { const x = el('button', 'vuoto', 'Elimina la canzone'); x.style.marginTop = '8px'; x.onclick = () => { if (!x.dataset.ok) { x.dataset.ok = 1; x.textContent = 'Sicuro? Tocca ancora per eliminarla'; return; } tue = tue.filter(q => q.id !== e.id); inDb(s => s.delete(e.id)).catch(() => {}); lib.pref = lib.pref.filter(q => q !== e.id); lib.scal.forEach(s => { s.ids = s.ids.filter(q => q !== e.id); }); delete lib.uso[e.id]; salvaLib(); if (opz.brano === e.id) { opz.brano = 'inno'; salvaOpz(); } elenca(); }; z.append(x); }
  return z;
}
function elenca() {
  const L = $('#lista'), tutti = tuttiBrani(), perId = new Map(tutti.map(e => [e.id, e])), q = pulito($('#bCerca').value), aA = $('#bAcc').value, cA = $('#bCapo').value; L.textContent = '';
  $('#bViste').textContent = ''; for (const [k, n] of VISTE) { const b = el('button', '', n); b.setAttribute('aria-pressed', !q && k === vistaB); b.onclick = () => { vistaB = k; apertoB = null; $('#bCerca').value = ''; elenca(); b.scrollIntoView?.({ inline: 'nearest', block: 'nearest' }); }; $('#bViste').append(b); }
  // i filtri compaiono solo se servono: qualche brano con altra accordatura o capotasto
  const acc = [...new Set(tutti.map(e => e.acc).filter(Boolean))]; $('#bFiltri').hidden = !(acc.length || tutti.some(e => e.capo)) || vistaB === 'scal' && !q;
  const sA = $('#bAcc'); sA.textContent = ''; sA.add(new Option('Ogni accordatura', '')); sA.add(new Option('Standard', '-')); acc.forEach(a => sA.add(new Option(a[0].toUpperCase() + a.slice(1), a))); sA.value = [...sA.options].some(o => o.value === aA) ? aA : '';
  const va = e => (!sA.value || (sA.value === '-' ? !e.acc : e.acc === sA.value)) && (!cA || (cA === 'si') === !!e.capo);
  const metti = (v, t) => { v = v.filter(va); if (!v.length) return 0; if (t) L.append(el('h2', '', t)); v.forEach(e => L.append(rigaBrano(e))); return v.length; }, vuoto = t => L.append(el('p', 'nota', t));
  if (q) { if (!metti(tutti.filter(e => pulito(e.titolo + ' ' + e.autore).includes(q)))) vuoto('Nessun brano con questo nome. Puoi aggiungerlo con il pulsante qui sotto.'); return; }
  if (vistaB === 'pref') { if (!metti(lib.pref.map(i => perId.get(i)).filter(Boolean))) vuoto('Tocca la stella accanto a un brano per ritrovarlo qui.'); return; }
  if (vistaB === 'rec' || vistaB === 'uso') { const v = tutti.filter(e => lib.uso[e.id]?.[vistaB === 'rec' ? 't' : 'n']).sort((a, b) => vistaB === 'rec' ? lib.uso[b.id].t - lib.uso[a.id].t : lib.uso[b.id].n - lib.uso[a.id].n).slice(0, 30); if (!metti(v)) vuoto(vistaB === 'rec' ? 'Qui trovi i brani che hai aperto per ultimi.' : 'Qui trovi i brani che suoni di più, contati ogni volta che premi Suona.'); return; }
  if (vistaB === 'scal') return elencaScalette(L, perId, vuoto);
  if (vistaB === 'art') {
    const m = new Map(); for (const e of tutti.filter(va)) { const n = artista(e); if (!m.has(n)) m.set(n, []); m.get(n).push(e); } let let0 = '';
    for (const [n, v] of [...m].sort((a, b) => a[0].localeCompare(b[0], 'it', { sensitivity: 'base' }))) { const c = n[0].normalize('NFD')[0].toUpperCase(); if (c !== let0) { let0 = c; L.append(el('h2', '', c)); } const d = el('details'), s = el('summary', '', n); s.append(el('small', '', v.length === 1 ? '1 brano' : `${v.length} brani`)); d.append(s); if (v.some(e => e.id === apertoB)) d.open = true; v.forEach(e => d.append(rigaBrano(e))); L.append(d); }
    if (!m.size) vuoto('Nessun brano con questi filtri.'); return;
  }
  elencaDaAggiungere(L); let n = metti(tutti.filter(e => e.mio), 'Le tue canzoni');
  for (const l of new Set(ELENCO.map(e => e.livello))) n += metti(tutti.filter(e => !e.mio && e.livello === l), l); if (!n) vuoto('Nessun brano con questi filtri.');
}
function elencaScalette(L, perId, vuoto) {
  if (!lib.scal.length) vuoto('Una scaletta è una lista di brani in ordine, per esempio per una serata. Creane una qui, poi aggiungi i brani con i tre puntini accanto al titolo.');
  lib.scal.forEach((s, k) => {
    L.append(el('h2', '', s.n)); const v = s.ids.filter(i => perId.has(i)); if (!v.length) vuoto('Ancora vuota: aggiungi i brani con i tre puntini accanto al titolo.');
    v.forEach((id, j) => L.append(rigaBrano(perId.get(id), [...(j ? [icona(ICO.su, 'Sposta su', () => { [v[j - 1], v[j]] = [v[j], v[j - 1]]; s.ids = v; salvaLib(); elenca(); })] : []), icona(ICO.via, 'Togli dalla scaletta', () => { s.ids = v.filter(x => x !== id); salvaLib(); elenca(); })])));
    const x = el('button', 'voce', 'Elimina scaletta'); x.style.color = 'var(--salvia)'; x.style.marginLeft = '-11px'; x.onclick = () => { if (!x.dataset.ok) { x.dataset.ok = 1; x.textContent = 'Sicuro? I brani restano'; return; } lib.scal.splice(k, 1); salvaLib(); elenca(); }; L.append(x);
  });
  const r = el('div', 'sotto'), w = el('div', 'riga2'), i = el('input'), b = el('button', 'vuoto', 'Crea'); r.style.cssText = 'margin-top:16px;border-radius:9px;padding-top:4px'; i.type = 'text'; i.placeholder = 'Nuova scaletta'; i.setAttribute('aria-label', 'Nome della nuova scaletta'); b.onclick = () => { const n = i.value.trim(); if (!n) return i.focus(); lib.scal.push({ n, ids: [] }); salvaLib(); elenca(); }; w.append(i, b); r.append(w); L.append(r);
}
/* ---------- importazione ---------- */
const pulito = s => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');
function apriImporta(t) { esito(''); $('#tracce').textContent = ''; $('#iTit').value = t; aggCerca(); $('#dImporta').showModal(); $('#dImporta .foglio').scrollTop = 0; }
function aggCerca() {
  const t = $('#iTit').value.trim(); $('#cerca').hidden = !t; if (!t) return;
  for (const [id, x] of [['#cGP', 'guitar pro tab'], ['#cAcc', 'accordi chitarra'], ['#cBpm', 'bpm']]) $(id).href = 'https://www.google.com/search?q=' + encodeURIComponent(`${t} ${x}`);
}
$('#iTit').oninput = aggCerca;
function elencaDaAggiungere(L) {
  const ho = miei().map(m => pulito(m.b.titolo));
  for (const [chi, siti, titoli] of DA_AGGIUNGERE) {
    const d = document.createElement('details'), s = document.createElement('summary'), manca = titoli.filter(t => !ho.some(h => h.includes(pulito(t))));
    s.textContent = `${chi}, da aggiungere`; const n = document.createElement('small'); n.textContent = manca.length ? `${manca.length} titoli: tocca una canzone per cercarla e caricarla` : 'Le hai già tutte'; s.append(n); d.append(s);
    const z = document.createElement('div'); z.className = 'azioni'; for (const [n1, u] of siti) { const a = document.createElement('a'); a.className = 'vuoto'; a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.textContent = n1; z.append(a); } d.append(z);
    for (const t of manca) { const b = document.createElement('button'); b.className = 'titolo'; b.textContent = t; b.onclick = () => apriImporta(`${t} - ${chi}`); d.append(b); }
    L.append(d);
  }
}
const esito = t => { $('#esito').textContent = t; };
$('#iOk').onclick = async () => {
  const t = $('#iTxt').value, tit = $('#iTit').value.trim() || 'Senza titolo', bpm = Math.max(30, Math.min(260, +$('#iBpm').value || 80));
  if (!t.trim()) return esito('Incolla prima un tab o degli accordi.');
  const b = M.daTabTesto(tit, t, bpm) || M.daAccordi(tit, t, bpm, +$('#iDur').value);
  if (!b) return esito('Non trovo né un tab con sei righe né una fila di accordi. Copia tutte e sei le righe, trattini compresi.');
  const ok = await aggiungi(b); $('#iTxt').value = ''; esito(ok ? '' : 'La memoria del telefono è piena: il brano si può suonare ora ma non resta salvato.');
};
let alpha; const caricaAlpha = () => alpha ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/alphatab.js'; s.onload = () => ok(window.alphaTab); s.onerror = () => { alpha = null; no(new Error('lettore')); }; document.head.append(s); });
$('#file').onchange = async ev => {
  const ff = [...ev.target.files]; ev.target.value = ''; if (ff.length > 1) return importaMolti(ff); const f = ff[0]; const box = $('#tracce'); box.textContent = ''; if (!f) return; const p = document.createElement('p'); p.className = 'nota'; p.textContent = 'Leggo il file.'; box.append(p);
  try {
    const at = await caricaAlpha(), sc = at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await f.arrayBuffer()), new at.Settings()), tr = M.tracceGP(sc);
    if (!tr.length) { p.textContent = 'In questo file non c\'è una traccia per chitarra a sei corde.'; return; }
    if (!sc.title) sc.title = f.name.replace(/\.[^.]+$/, '');
    p.textContent = tr.length > 1 ? 'Quale chitarra vuoi imparare?' : 'Trovata la chitarra:';
    const z = document.createElement('div'); z.className = 'azioni'; box.append(z);
    for (const t of tr) { const b = document.createElement('button'); b.className = 'vuoto'; b.textContent = t.nome; b.onclick = () => { const x = M.daGP(sc, t.i); if (x) { aggiungi(x); box.textContent = ''; } else p.textContent = 'Questa traccia è vuota, scegline un\'altra.'; }; z.append(b); }
  } catch (e) { console.warn(e); p.textContent = 'Non riesco a leggere questo file. Prova con un .gp5 o .gp dello stesso brano.'; }
};
async function importaMolti(ff) {
  const box = $('#tracce'), p = document.createElement('p'); p.className = 'nota'; box.textContent = ''; box.append(p); const no = [], nuovi = []; let at;
  try { at = await caricaAlpha(); } catch { p.textContent = 'Il lettore dei file non si è caricato. Chiudi e riapri l\'app, poi riprova.'; return; }
  for (const [k, f] of ff.entries()) {
    p.textContent = `Leggo ${k + 1} di ${ff.length}: ${f.name}`; await new Promise(r => setTimeout(r));
    try { const s = at.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(await f.arrayBuffer()), new at.Settings()), t = M.tracciaMigliore(s), b = t && M.daGP(s, t.i); if (!b) throw 0; if (!s.title) b.titolo = f.name.replace(/\.[^.]+$/, ''); nuovi.push({ id: 'mio' + Date.now() + k, b: compatta(b) }); } catch { no.push(f.name); }
  }
  const ok = !nuovi.length || await salvaBrani(nuovi); elenca();
  p.textContent = !ok ? 'Non c\'è abbastanza spazio per salvarle tutte: prova con meno file alla volta.' : `${nuovi.length === 1 ? 'Aggiunta 1 canzone' : `Aggiunte ${nuovi.length} canzoni`}: le trovi in Brani.${no.length ? ' Non lette: ' + no.join(', ') + '.' : ''}`;
}
/* ---------- accordi ---------- */
const sc = { r: 0, t: '' };
function mostraAcc(suono) {
  const a = M.accordo(sc.r, sc.t), occ = M.ditaDaAccordo(a), note = a.tasti.map((f, k) => [k + 1, f]).filter(n => n[1] >= 0);
  let p = 99; for (let d = 1; d < 5; d++) if (occ[d]) p = Math.min(p, Math.max(1, occ[d].f - d + 1)); 
  scena.mostra({ dita: occ, pos: occ[1] ? occ[1].f : p, vuote: note.filter(n => !n[1]).map(n => n[0]), mute: a.tasti.map((f, k) => f < 0 ? k + 1 : 0).filter(Boolean) });
  $('#titolo b').textContent = `${M.NOTE_IT[sc.r]} ${M.TIPI.find(x => x[0] === sc.t)[1].toLowerCase()}`; $('#titolo span').textContent = a.nome + ', dal Mi basso: ' + [...a.tasti].reverse().map(f => f < 0 ? '×' : f).join(' ');
  $$('#radici button').forEach((b, k) => b.setAttribute('aria-pressed', k === sc.r)); $$('#tipi button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === sc.t));
  if (suono) { const t = S.audio().currentTime + 0.02; [...note].reverse().forEach(([c, f], k) => S.pizzica(c, M.ACCORDATURA[c - 1] + f, t + k * 0.05, 0.75)); scena.pizzica(note.map(n => n[0])); }
}
M.NOTE_IT.forEach((n, k) => { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { sc.r = k; mostraAcc(true); }; $('#radici').append(b); });
M.TIPI.forEach(([t, n]) => { const b = document.createElement('button'); b.textContent = n; b.dataset.t = t; b.onclick = () => { sc.t = t; mostraAcc(true); }; $('#tipi').append(b); });
$('#suonaAcc').onclick = () => mostraAcc(true);
function cambiaModo(m) {
  const da = modo; modo = m; document.body.dataset.modo = m;
  $('#home').hidden = m !== 'home'; $('header').hidden = m === 'home'; $('#accordi').hidden = m !== 'accordi';
  for (const q of ['#istr', '#tab', '#comandi']) $(q).hidden = m !== 'brano';
  if (m === 'brano') aggRipeti(); else $('#ripeti').hidden = true;
  if (da === 'home' && m !== 'home') { fermaVetrina(); scena.mano = opz.mano; scena.impostaVista(opz.vista); if (!history.state?.dentro) history.pushState({ dentro: true }, ''); }
  misura();
}
/* ---------- menu iniziale ---------- */
let vetrina = 0, nVetrina = 0; const GIRO = [[0, ''], [9, 'm'], [2, 'm'], [7, '7']];
function passoVetrina() { const a = M.accordo(...GIRO[nVetrina++ % GIRO.length]), occ = M.ditaDaAccordo(a); scena.mostra({ dita: occ, pos: 1, vuote: [], mute: [] }); scena.pizzica([6, 5, 4, 3, 2, 1].filter(c => a.tasti[c - 1] >= 0)); }
function fermaVetrina() { clearInterval(vetrina); vetrina = 0; }
function mostraHome() {
  ferma(); cambiaModo('home'); scena.mano = 1; scena.impostaVista('occhi');
  const id = opz.brano, e = ELENCO.find(x => x.id === id) || miei().find(x => x.id === id)?.b;
  $('#hRiprendi').hidden = !opz.aperto || !e; if (e) $('#hUltimo').textContent = e.titolo;
  const n = ELENCO.length + miei().length; $('#hQuanti').textContent = `${n} tra canzoni, studi ed esercizi`;
  passoVetrina(); fermaVetrina(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) vetrina = setInterval(() => { if (!document.hidden && !$('dialog[open]')) passoVetrina(); }, 2600);
}
// così il tasto indietro del telefono chiude il foglio invece di uscire dall'app
$('#home').addEventListener('click', e => { if (/hBrani|hAggiungi|hOpz|hAcco$|hMetro/.test(e.target.closest('button')?.id) && !history.state?.dentro) history.pushState({ dentro: true }, ''); }, true);
$('#hRiprendi').onclick = () => apri(opz.brano);
$('#hBrani').onclick = () => { elenca(); $('#dBrani').showModal(); };
$('#bCerca').oninput = () => { apertoB = null; elenca(); }; $('#bAcc').onchange = $('#bCapo').onchange = elenca;
const apriAcco = accordatore($, mem.leggi, mem.scrivi, () => modo === 'brano' ? brano : null), apriMetro = metronomo($, mem.leggi, mem.scrivi);
$('#hAcco').onclick = apriAcco; $('#hMetro').onclick = apriMetro; $('#oAcco').onclick = () => { ferma(); $('#dOpz').close(); apriAcco(); }; $('#oMetro').onclick = () => { ferma(); $('#dOpz').close(); apriMetro(); };
$('#hAccordi').onclick = () => { cambiaModo('accordi'); mostraAcc(false); };
$('#hAggiungi').onclick = () => apriImporta('');
$('#btLic').onclick = async () => { $('#dLic').showModal(); $('#testoLic').textContent = await fetch('licenze.txt').then(r => r.text()).catch(() => 'Testo non disponibile.'); };
$('#hOpz').onclick = () => $('#dOpz').showModal();
$('#btMenu').onclick = () => { if (history.state?.dentro) history.back(); else mostraHome(); };
addEventListener('popstate', () => { const d = $$('dialog[open]').pop(); if (d) { d.close(); if (modo !== 'home') history.pushState({ dentro: true }, ''); } else if (modo !== 'home') mostraHome(); });

/* ---------- comandi ---------- */
$('#play').onclick = () => suona ? ferma() : via(); $('#ind').onclick = () => passo(-1); $('#ava').onclick = () => passo(1);
const testoVel = () => { $('#velT').textContent = `Velocità ${opz.vel}%`; }; $('#velR').value = opz.vel; testoVel();
$('#velR').oninput = e => { const p = pos; opz.vel = +e.target.value; testoVel(); if (suona) { S.silenzio(); ancora = S.audio().currentTime - p * spb(); prossimoEv = evA(p); prossimoClic = Math.ceil(p - (brano.levare || 0)); } salvaOpz(); };
const nBatt = () => Math.max(1, Math.ceil((brano.fine - (brano.levare || 0)) / M.quartiBattuta(brano) - 0.01));
function aggRipeti() { $('#btRip').setAttribute('aria-pressed', !!ripeti); $('#ripeti').hidden = !ripeti; if (ripeti) { $('#rA').textContent = ripeti.a; $('#rB').textContent = ripeti.b; } }
$('#btRip').onclick = () => { const era = suona; ferma(); if (ripeti) ripeti = null; else { const b = Math.max(1, Math.min(nBatt(), Math.floor((pos - (brano.levare || 0)) / M.quartiBattuta(brano) + 0.001) + 1)); ripeti = { a: b, b: Math.min(nBatt(), b + 1) }; } aggRipeti(); disegnaTab(); if (era) via(); };
$('#ripeti').onclick = e => { const k = e.target.dataset?.r; if (!k) return; ferma(); const v = k[1] === '+' ? 1 : -1; if (k[0] === 'a') { ripeti.a = Math.max(1, Math.min(nBatt(), ripeti.a + v)); ripeti.b = Math.max(ripeti.a, ripeti.b); } else ripeti.b = Math.max(ripeti.a, Math.min(nBatt(), ripeti.b + v)); aggRipeti(); pos = estremi()[0]; mostraEv(evA(pos)); disegnaTab(); };
$('#viste').onclick = e => { const v = e.target.dataset?.v; if (!v) return; opz.vista = v; salvaOpz(); aggViste(); scena.impostaVista(v); };
const aggViste = () => $$('#viste button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === opz.vista));
const aggMano = () => { scena.mano = opz.mano; scena.sporco = true; $('#btMano').textContent = opz.mano === 1 ? 'Mano piena' : opz.mano ? 'Mano trasparente' : 'Solo numeri'; };
$('#btMano').onclick = () => { opz.mano = opz.mano === 1 ? 0.42 : opz.mano ? 0 : 1; salvaOpz(); aggMano(); };
$('#btBrani').onclick = $('#titolo').onclick = () => { ferma(); elenca(); $('#dBrani').showModal(); }; $('#btOpz').onclick = () => $('#dOpz').showModal(); $('#btImporta').onclick = () => apriImporta('');
$$('[data-chiudi]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
for (const [id, k] of [['#oMet', 'met'], ['#oConta', 'conta'], ['#oManc', 'manc']]) { $(id).checked = opz[k]; $(id).onchange = e => { opz[k] = e.target.checked; salvaOpz(); scena.mancino = opz.manc; scena.sporco = true; if (suona && k === 'met') prossimoClic = Math.ceil(pos - (brano.levare || 0)); }; }
addEventListener('keydown', e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || $('dialog[open]') || modo !== 'brano') return; if (e.code === 'Space') { e.preventDefault(); suona ? ferma() : via(); } if (e.code === 'ArrowRight') passo(1); if (e.code === 'ArrowLeft') passo(-1); });
document.addEventListener('visibilitychange', () => { if (document.hidden) ferma(); });
let invito; addEventListener('beforeinstallprompt', e => { e.preventDefault(); invito = e; $('#installa').hidden = false; }); $('#installa').onclick = async () => { await invito?.prompt(); $('#installa').hidden = true; };
function misura() { scena.misura(); misuraTab(); } new ResizeObserver(misura).observe($('#palco')); addEventListener('resize', misura);

await Promise.all([document.fonts.load('700 20px "Barlow Condensed"'), document.fonts.load('500 14px "Barlow Condensed"')]).catch(() => {});
scena.mancino = opz.manc; scena.radice.remove(scena.g); scena.segni(); aggMano(); aggViste(); scena.impostaVista('occhi', true); await caricaMiei(); if (history.state?.dentro) history.replaceState(null, ''); mostraHome(); scena.cx = scena.cxV; requestAnimationFrame(giro);
window.manico = { scena, apri, passo, mostraEv, carica, M, aggiungi, get brano() { return brano; }, get pos() { return pos; }, get i() { return i; }, mostraHome, get miei() { return miei(); }, get suona() { return suona; } };
if ('serviceWorker' in navigator && !window.Capacitor) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
