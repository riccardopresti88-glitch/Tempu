// Forma — app principale. Tutto resta nel telefono (IndexedDB).
import { fronte, lato, circonferenza, bmi, fasciaBmi, grassoNavy } from './misure.js';

const $ = id => document.getElementById(id);
const fmt = (v, d = 1) => v == null || isNaN(v) ? '—' : Number(v).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });

// ------------------------------------------------------------------ archivio
const db = new Promise((ok, ko) => {
  const r = indexedDB.open('forma', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('controlli', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
async function tx(modo, fn) {
  const d = await db;
  return new Promise((ok, ko) => {
    const t = d.transaction('controlli', modo);
    const st = t.objectStore('controlli');
    const r = fn(st);
    t.oncomplete = () => ok(r && r.result);
    t.onerror = () => ko(t.error);
  });
}
const tutti = async () => (await tx('readonly', s => s.getAll()) || []).sort((a, b) => a.id - b.id);
const metti = c => tx('readwrite', s => s.put(c));
const togli = id => tx('readwrite', s => s.delete(id));

function profilo() {
  try { return JSON.parse(localStorage.getItem('forma-profilo')) || {}; } catch { return {}; }
}

// ---------------------------------------------------------------- navigazione
window.vai = function (t) {
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === 't-' + t));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  if (t === 'andamento') disegnaAndamento();
  if (t === 'confronta') preparaConfronto();
  scrollTo(0, 0);
};
document.querySelectorAll('nav button').forEach(b => b.onclick = () => vai(b.dataset.t));

// ------------------------------------------------------------------- profilo
function caricaProfilo() {
  const p = profilo();
  $('altezza').value = p.altezza || '';
  $('sesso').value = p.sesso || 'M';
  $('chiave').value = p.chiave || '';
  $('primaVolta').hidden = !!p.altezza;
}
window.salvaProfilo = function () {
  const a = parseFloat($('altezza').value);
  if (!(a > 100 && a < 230)) { alert('Scrivi l\'altezza in centimetri, per esempio 178.'); return; }
  localStorage.setItem('forma-profilo', JSON.stringify({ altezza: a, sesso: $('sesso').value, chiave: $('chiave').value.trim() }));
  caricaProfilo();
calcola();
  rianalizza();
  vai('oggi');
};
function alertino(t) {
  const d = $('avvisi');
  vai('oggi');
  d.innerHTML = `<p class="avviso">${t}</p>`;
}

// -------------------------------------------------------- modello del corpo
let modello = null;
async function caricaModello() {
  if (modello) return modello;
  attesa(true, 'Preparo l\'analisi del corpo… (solo la prima volta ci vuole un po\')');
  const vision = await import('./mp/vision_bundle.mjs');
  const files = await vision.FilesetResolver.forVisionTasks('./mp/wasm');
  const opzioni = d => ({
    baseOptions: { modelAssetPath: './mp/pose_landmarker_full.task', delegate: d },
    runningMode: 'IMAGE', numPoses: 1, outputSegmentationMasks: true,
  });
  try { modello = await vision.PoseLandmarker.createFromOptions(files, opzioni('GPU')); }
  catch { modello = await vision.PoseLandmarker.createFromOptions(files, opzioni('CPU')); }
  return modello;
}
function attesa(on, testo) {
  $('attesa').classList.toggle('on', on);
  if (testo) $('attesaTesto').textContent = testo;
}

// ------------------------------------------------------------------ foto
const foto = { fronte: null, lato: null };   // {canvas, lm, mask, ris}

function ridimensiona(src, sw, sh, max = 1280) {
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return c;
}

async function analizzaFoto(vista, canvas) {
  const p = profilo();
  if (!p.altezza) { alertino('Prima imposta la tua altezza nel Profilo.'); return; }
  try {
    const m = await caricaModello();
    attesa(true, 'Cerco i punti del corpo…');
    const r = m.detect(canvas);
    if (!r.landmarks || !r.landmarks.length) {
      attesa(false);
      alertino(`Nella foto ${vista === 'fronte' ? 'di fronte' : 'di lato'} non trovo una persona intera. Riprova un po' più lontano.`);
      return;
    }
    const mk = r.segmentationMasks[0];
    const mask = { w: mk.width, h: mk.height, data: mk.getAsFloat32Array().slice() };
    try { mk.close(); } catch {}
    foto[vista] = { canvas, lm: r.landmarks[0], mask };
    rianalizza();
  } catch (e) {
    console.error(e);
    alertino('Non sono riuscito ad analizzare la foto. Controlla la connessione la prima volta che usi l\'app, poi riprova.');
  } finally {
    attesa(false);
  }
}

function rianalizza() {
  const p = profilo();
  const avvisi = [];
  if (foto.fronte && p.altezza) {
    foto.fronte.ris = fronte(foto.fronte.lm, foto.fronte.mask, p.altezza);
    avvisi.push(...foto.fronte.ris.avvisi.map(a => 'Di fronte: ' + a));
    disegnaSlot('fronte');
  }
  if (foto.lato && p.altezza) {
    const livelli = foto.fronte?.ris?.livelli || { collo: 0.16, vita: 0.4, fianchi: 0.5 };
    foto.lato.ris = lato(foto.lato.lm, foto.lato.mask, p.altezza, livelli);
    avvisi.push(...foto.lato.ris.avvisi.map(a => 'Di lato: ' + a));
    disegnaSlot('lato');
  }
  $('avvisi').innerHTML = avvisi.map(a => `<p class="avviso">⚠️ ${a}</p>`).join('');
  calcola();
}

function disegnaSlot(vista) {
  const f = foto[vista];
  const slot = $('slot-' + vista);
  let c = slot.querySelector('canvas');
  if (!c) { c = document.createElement('canvas'); slot.prepend(c); }
  c.width = f.canvas.width; c.height = f.canvas.height;
  const g = c.getContext('2d');
  g.drawImage(f.canvas, 0, 0);
  const sx = c.width / f.mask.w, sy = c.height / f.mask.h;
  const lw = Math.max(3, c.width / 160);
  g.lineWidth = lw;
  g.strokeStyle = '#3ddc97';
  for (const t of f.ris?.linee || []) {
    g.beginPath(); g.moveTo(t.a * sx, t.y * sy); g.lineTo(t.b * sx, t.y * sy); g.stroke();
  }
  if (f.ris?.spalleLinea) {
    g.strokeStyle = '#ffb347';
    const [a, b] = f.ris.spalleLinea;
    g.beginPath(); g.moveTo(a.x * sx, a.y * sy); g.lineTo(b.x * sx, b.y * sy); g.stroke();
  }
  g.fillStyle = '#ffffffcc';
  for (const p of f.lm) {
    if ((p.visibility ?? 1) < 0.5) continue;
    g.beginPath(); g.arc(p.x * c.width, p.y * c.height, lw, 0, 7); g.fill();
  }
  slot.classList.add('fatto');
  slot.querySelector('.mut').hidden = true;
}

// galleria
let vistaScelta = 'fronte';
window.scegli = function (vista) { vistaScelta = vista; $('galleria').value = ''; $('galleria').click(); };
$('galleria').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
  await analizzaFoto(vistaScelta, ridimensiona(bmp, bmp.width, bmp.height));
};

// ---------------------------------------------------------------- fotocamera
let flusso = null, vistaCam = 'fronte', faccia = 'user', timer = null;
const GUIDA = {
  fronte: '<circle cx="50" cy="22" r="9"/><path d="M50 31v4M30 42q20-8 40 0M30 42l-8 40M70 42l8 40M34 44l2 46 4 58M66 44l-2 46-4 58M40 90h20"/>',
  lato: '<circle cx="50" cy="22" r="9"/><path d="M50 31v6M44 40q-4 25 0 50l2 58M56 40q6 25 2 50l-2 58M50 44l4 40"/>',
};
window.apriCamera = async function (vista) {
  vistaCam = vista;
  $('guida').innerHTML = `<g fill="none" stroke="#3ddc97" stroke-width=".8" stroke-dasharray="2 2" opacity=".8">${GUIDA[vista]}</g>`;
  $('camtesto').textContent = vista === 'fronte'
    ? 'Di fronte: mettiti dentro la sagoma, braccia un po\' staccate.'
    : 'Di lato: girati di profilo, braccia lungo il corpo.';
  $('camera').classList.add('on');
  await avviaFlusso();
};
async function avviaFlusso() {
  fermaFlusso();
  try {
    flusso = await navigator.mediaDevices.getUserMedia({ video: { facingMode: faccia, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false });
    $('video').srcObject = flusso;
    await $('video').play();
    $('camera').classList.toggle('selfie', faccia === 'user');
  } catch (e) {
    chiudiCamera();
    alertino('Non riesco ad aprire la fotocamera. Controlla i permessi, oppure usa una foto dalla Galleria.');
  }
}
function fermaFlusso() { if (flusso) flusso.getTracks().forEach(t => t.stop()); flusso = null; }
window.giraCamera = () => { faccia = faccia === 'user' ? 'environment' : 'user'; avviaFlusso(); };
window.chiudiCamera = function () {
  clearInterval(timer); timer = null;
  $('conto').textContent = '';
  $('scatta').disabled = false;
  fermaFlusso();
  $('camera').classList.remove('on');
};
let audio;
function bip(alto) {
  try {
    audio = audio || new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = alto ? 1320 : 880; g.gain.value = 0.15;
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (alto ? 0.35 : 0.12));
  } catch {}
}
window.contoAllaRovescia = function () {
  if (timer) return;
  let n = 10;
  $('scatta').disabled = true;
  $('conto').textContent = n;
  bip(false);
  timer = setInterval(async () => {
    n--;
    if (n > 0) { $('conto').textContent = n; bip(false); return; }
    clearInterval(timer); timer = null;
    $('conto').textContent = '';
    bip(true);
    const v = $('video');
    const c = ridimensiona(v, v.videoWidth, v.videoHeight);
    chiudiCamera();
    await analizzaFoto(vistaCam, c);
  }, 1000);
};

// --------------------------------------------------------------- calcoli
let ultimo = null;
function num(id) { const v = parseFloat(String($(id).value).replace(',', '.')); return isNaN(v) ? null : v; }

function calcola() {
  const p = profilo();
  const peso = num('peso');
  const F = foto.fronte?.ris, L = foto.lato?.ris;
  const manuale = { collo: num('mCollo'), vita: num('mVita'), fianchi: num('mFianchi') };
  const giro = k => manuale[k] ?? (F?.[k] ? circonferenza(F[k], L?.[k]) : null);
  const r = {
    peso, altezza: p.altezza,
    bmi: bmi(peso, p.altezza),
    collo: giro('collo'), vita: giro('vita'), fianchi: giro('fianchi'),
    spalle: F?.spalle ?? null,
    rapportoV: F?.spalle && F?.vita ? +(F.spalle / F.vita).toFixed(2) : null,
    fonte: manuale.vita ? 'metro' : (L ? 'foto fronte + lato' : (F ? 'foto di fronte' : null)),
  };
  r.grasso = grassoNavy(p.sesso, p.altezza, r.collo, r.vita, r.fianchi);
  r.magra = r.grasso != null && peso ? +(peso * (1 - r.grasso / 100)).toFixed(1) : null;
  ultimo = r;

  // BMI subito sotto il peso
  $('bmiVivo').innerHTML = !p.altezza
    ? '<span class="avviso">Per il BMI imposta la tua altezza nel <a href="#" onclick="vai(\'profilo\');return false" style="color:inherit">Profilo</a>.</span>'
    : r.bmi != null
      ? `BMI <b style="font-size:22px;color:var(--acc)">${fmt(r.bmi)}</b> <span class="mut">· ${fasciaBmi(r.bmi)} · altezza ${fmt(p.altezza, 0)} cm</span>`
      : '<span class="mut">Scrivi il peso e il BMI compare qui.</span>';

  const caselle = [];
  if (r.bmi != null) caselle.push(['BMI', fmt(r.bmi), fasciaBmi(r.bmi)]);
  if (r.grasso != null) caselle.push(['Grasso corporeo', fmt(r.grasso) + '%', 'stima']);
  if (r.magra != null) caselle.push(['Massa magra', fmt(r.magra) + ' kg', 'peso senza grasso']);
  if (r.vita != null) caselle.push(['Giro vita', fmt(r.vita, 0) + ' cm', manuale.vita ? 'metro' : 'dalle foto']);
  if (r.spalle != null) caselle.push(['Spalle', fmt(r.spalle, 0) + ' cm', 'larghezza']);
  if (r.rapportoV != null) caselle.push(['Spalle / vita', fmt(r.rapportoV, 2), 'più alto = forma a V']);
  $('numeri').innerHTML = caselle.map(([t, v, s]) => `<div><small>${t}</small><b>${v}</b><small>${s}</small></div>`).join('');
  $('risultato').hidden = !caselle.length;
  $('nota').textContent = F && !L && !manuale.vita
    ? 'Con anche la foto di lato le circonferenze e il grasso corporeo sono più precisi.' : '';
}
['peso', 'mCollo', 'mVita', 'mFianchi'].forEach(id => $(id).addEventListener('input', calcola));

function miniatura(canvas) {
  if (!canvas) return null;
  return ridimensiona(canvas, canvas.width, canvas.height, 640).toDataURL('image/jpeg', 0.8);
}

window.salva = async function () {
  calcola();
  const r = ultimo;
  if (!r || (r.peso == null && !foto.fronte && r.vita == null)) { alertino('Scrivi almeno il peso o fai una foto.'); return; }
  const c = {
    id: Date.now(), data: new Date().toISOString(), ...r,
    fotoFronte: miniatura(foto.fronte?.canvas), fotoLato: miniatura(foto.lato?.canvas),
  };
  await metti(c);
  // pulisco per il prossimo controllo
  foto.fronte = foto.lato = null;
  for (const v of ['fronte', 'lato']) {
    const s = $('slot-' + v);
    s.classList.remove('fatto');
    s.querySelector('canvas')?.remove();
    s.querySelector('.mut').hidden = false;
  }
  ['peso', 'mCollo', 'mVita', 'mFianchi'].forEach(id => $(id).value = '');
  $('avvisi').innerHTML = '';
  $('risultato').hidden = true;
  vai('andamento');
};

// ------------------------------------------------------------- andamento
const METRICHE = [
  ['peso', 'Peso', 'kg', 1], ['bmi', 'BMI', '', 1], ['grasso', 'Grasso', '%', 1],
  ['magra', 'Massa magra', 'kg', 1], ['vita', 'Vita', 'cm', 0], ['spalle', 'Spalle', 'cm', 0], ['rapportoV', 'Spalle/vita', '', 2],
];
let metrica = 'peso';
async function disegnaAndamento() {
  const dati = await tutti();
  $('metriche').innerHTML = METRICHE.map(([k, t]) => `<button data-k="${k}" class="${k === metrica ? 'on' : ''}">${t}</button>`).join('');
  $('metriche').querySelectorAll('button').forEach(b => b.onclick = () => { metrica = b.dataset.k; disegnaAndamento(); });
  const [k, nome, u, dec] = METRICHE.find(m => m[0] === metrica);
  const pts = dati.filter(c => c[k] != null).map(c => ({ t: c.id, v: c[k] }));

  if (pts.length < 1) {
    $('grafico').innerHTML = `<div class="vuoto">Nessun dato per "${nome}" ancora.</div>`;
    $('riassunto').textContent = '';
  } else {
    const W = 520, H = 220, m = { l: 40, r: 12, t: 12, b: 26 };
    let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
    const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.02 || 1; lo -= pad; hi += pad;
    const t0 = pts[0].t, t1 = pts.at(-1).t === t0 ? t0 + 1 : pts.at(-1).t;
    const X = t => m.l + (t - t0) / (t1 - t0) * (W - m.l - m.r) + (pts.length === 1 ? (W - m.l - m.r) / 2 : 0);
    const Y = v => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
    const tick = [lo + pad, (lo + hi) / 2, hi - pad];
    const data = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    $('grafico').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${nome} nel tempo">
      ${tick.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#28313a"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(v, dec)}</text>`).join('')}
      <polyline fill="none" stroke="#3ddc97" stroke-width="2.5" stroke-linejoin="round" points="${pts.map(p => X(p.t) + ',' + Y(p.v)).join(' ')}"/>
      ${pts.map(p => `<circle cx="${X(p.t)}" cy="${Y(p.v)}" r="4" fill="#3ddc97"><title>${data(p.t)}: ${fmt(p.v, dec)} ${u}</title></circle>`).join('')}
      <text x="${m.l}" y="${H - 6}">${data(pts[0].t)}</text><text x="${W - m.r}" y="${H - 6}" text-anchor="end">${data(pts.at(-1).t)}</text>
    </svg>`;
    if (pts.length > 1) {
      const d = pts.at(-1).v - pts[0].v;
      const giorni = Math.max(1, Math.round((pts.at(-1).t - pts[0].t) / 864e5));
      $('riassunto').textContent = `${nome}: ${d > 0 ? '+' : ''}${fmt(d, dec)} ${u} in ${giorni} giorni (da ${fmt(pts[0].v, dec)} a ${fmt(pts.at(-1).v, dec)}).`;
    } else $('riassunto').textContent = 'Serve almeno un secondo controllo per vedere l\'andamento.';
  }

  $('lista').innerHTML = dati.length ? dati.slice().reverse().map(c => `<div><span>${new Date(c.id).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
    <span>${c.peso != null ? fmt(c.peso) + ' kg' : ''} ${c.grasso != null ? '· ' + fmt(c.grasso) + '%' : ''}</span>
    <button data-id="${c.id}">Elimina</button></div>`).join('') : '<div class="vuoto">Ancora nessun controllo.</div>';
  $('lista').querySelectorAll('button').forEach(b => b.onclick = async () => {
    if (confirm('Eliminare questo controllo?')) { await togli(+b.dataset.id); disegnaAndamento(); }
  });
}

// ------------------------------------------------------------- coach IA
const MODELLI = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-lite-latest'];
function md(t) {
  const esc = x => x.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return esc(t).split(/\n+/).filter(Boolean).map(r => '<p style="margin:0 0 8px">' + r.replace(/^[-*]\s+/, '• ').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') + '</p>').join('');
}
window.chiediCoach = async function () {
  const p = profilo();
  if (!p.chiave) { $('coach').innerHTML = '<p class="avviso">Metti la chiave Gemini nel Profilo.</p>'; return; }
  const dati = (await tutti()).slice(-12).map(c => ({
    data: new Date(c.id).toISOString().slice(0, 10), peso: c.peso, bmi: c.bmi, grasso_pct: c.grasso, massa_magra: c.magra,
    vita_cm: c.vita, collo_cm: c.collo, fianchi_cm: c.fianchi, spalle_cm: c.spalle, spalle_su_vita: c.rapportoV, fonte_misure: c.fonte,
  }));
  if (!dati.length) { $('coach').innerHTML = '<p class="avviso">Salva almeno un controllo.</p>'; return; }
  const testo = `Sei un personal trainer esperto, onesto e incoraggiante. Una persona (${p.sesso === 'F' ? 'donna' : 'uomo'}, ${p.altezza} cm) si allena in palestra e segue il suo corpo con questa app.
Questi sono i suoi controlli (le misure "foto" sono stime con qualche cm di errore, quelle "metro" sono più precise):
${JSON.stringify(dati)}
Scrivi in italiano semplice, frasi brevi, massimo 150 parole:
**Come stai andando** – cosa dicono i numeri (tendenze, non singoli valori: peso, grasso, massa magra, vita, spalle/vita).
**Cosa significa** – se sta mettendo muscolo, perdendo grasso o entrambi.
**Prossimo passo** – 1-2 consigli pratici di allenamento o abitudini. Niente diete estreme, niente numeri di calorie.
Se i dati sono pochi, dillo e spiega cosa misurare.`;
  $('coachBtn').disabled = true;
  $('coach').innerHTML = '<p class="mut">Il coach sta guardando i tuoi numeri…</p>';
  let errore = '';
  for (const m of MODELLI) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': p.chiave },
        body: JSON.stringify({ contents: [{ parts: [{ text: testo }] }], generationConfig: { temperature: 0.5, maxOutputTokens: 2048 } }),
      });
      const j = await r.json();
      if (!r.ok) {
        errore = j.error?.message || ('errore ' + r.status);
        if (r.status === 400 || r.status === 401 || r.status === 403) break;
        continue;
      }
      const out = (j.candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('').trim();
      if (out) { $('coach').innerHTML = md(out); $('coachBtn').disabled = false; return; }
    } catch (e) { errore = 'niente connessione'; }
  }
  $('coach').innerHTML = `<p class="avviso">Il coach non ha risposto (${errore.slice(0, 120)}). Controlla la chiave nel Profilo.</p>`;
  $('coachBtn').disabled = false;
};

// ------------------------------------------------------------- confronto
let vistaConf = 'fronte';
document.querySelectorAll('#t-confronta .chips button').forEach(b => b.onclick = () => {
  vistaConf = b.dataset.v;
  document.querySelectorAll('#t-confronta .chips button').forEach(x => x.classList.toggle('on', x === b));
  mostraConfronto();
});
let datiConf = [];
async function preparaConfronto() {
  datiConf = await tutti();
  const op = datiConf.map((c, i) => `<option value="${i}">${new Date(c.id).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: '2-digit' })}</option>`).join('');
  $('cA').innerHTML = $('cB').innerHTML = op;
  if (datiConf.length) { $('cA').value = 0; $('cB').value = datiConf.length - 1; }
  mostraConfronto();
}
$('cA').onchange = $('cB').onchange = () => mostraConfronto();
function mostraConfronto() {
  const a = datiConf[$('cA').value], b = datiConf[$('cB').value];
  if (!a || !b) { $('diff').innerHTML = '<tr><td>Salva almeno un controllo per confrontare.</td></tr>'; $('iA').removeAttribute('src'); $('iB').removeAttribute('src'); return; }
  const k = vistaConf === 'fronte' ? 'fotoFronte' : 'fotoLato';
  a[k] ? $('iA').src = a[k] : $('iA').removeAttribute('src');
  b[k] ? $('iB').src = b[k] : $('iB').removeAttribute('src');
  $('diff').innerHTML = '<tr><th></th><th>Prima</th><th>Dopo</th><th>Diff.</th></tr>' + METRICHE.map(([key, t, u, dec]) => {
    if (a[key] == null && b[key] == null) return '';
    const d = a[key] != null && b[key] != null ? b[key] - a[key] : null;
    return `<tr><td>${t}</td><td>${fmt(a[key], dec)}</td><td>${fmt(b[key], dec)}</td><td>${d == null ? '—' : (d > 0 ? '+' : '') + fmt(d, dec)} ${d == null ? '' : u}</td></tr>`;
  }).join('');
}

// ------------------------------------------------------------- backup
window.esporta = async function () {
  const blob = new Blob([JSON.stringify({ app: 'forma', versione: 1, profilo: { ...profilo(), chiave: undefined }, controlli: await tutti() })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `forma-copia-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
};
$('importa').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'forma') throw 0;
    if (d.profilo?.altezza) localStorage.setItem('forma-profilo', JSON.stringify(d.profilo));
    for (const c of d.controlli || []) await metti(c);
    caricaProfilo();
calcola();
    vai('andamento');
  } catch { alertino('Questo file non è una copia di Forma.'); }
};
window.cancellaTutto = async function () {
  if (!confirm('Cancellare tutte le foto e le misure da questo telefono?')) return;
  await tx('readwrite', s => s.clear());
  localStorage.removeItem('forma-profilo');
  caricaProfilo();
calcola();
  vai('profilo');
};

// ------------------------------------------------------------- app installabile
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
let invito = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); invito = e; $('installa').hidden = false; });
$('installa').onclick = async () => { if (!invito) return; invito.prompt(); await invito.userChoice; invito = null; $('installa').hidden = true; };

caricaProfilo();
calcola();
