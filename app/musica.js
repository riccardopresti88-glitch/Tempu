// Manico: accordi, calcolo delle dita, lettura dei tab. Nessuna dipendenza dallo schermo.
// Corde: 1 = Mi cantino (acuta) ... 6 = Mi basso. Tempi in quarti.
export const ACCORDATURA = [64, 59, 55, 50, 45, 40]; // corda 1..6 (note MIDI)
export const NOMI_CORDE = ['Mi cantino', 'Si', 'Sol', 'Re', 'La', 'Mi basso'];
export const NOMI_DITA = ['', 'Indice', 'Medio', 'Anulare', 'Mignolo'];
export const NOTE_IT = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'Sib', 'Si'];
const NOTE_EN = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

/* ---------------- Accordi ---------------- */
export const TIPI = [
  ['', 'Maggiore'], ['m', 'Minore'], ['7', 'Settima'], ['m7', 'Minore 7'], ['maj7', 'Maj7'], ['sus2', 'Sus2'], ['sus4', 'Sus4'],
];
// tasti dalla 6ª alla 1ª corda, poi le dita
const APERTI = {
  C: 'x32010 032010', C7: 'x32310 032410', Cmaj7: 'x32000 032000', Csus4: 'x33011 034011',
  D: 'xx0232 000132', Dm: 'xx0231 000231', D7: 'xx0212 000213', Dm7: 'xx0211 000211', Dmaj7: 'xx0222 000123', Dsus2: 'xx0230 000130', Dsus4: 'xx0233 000134',
  E: '022100 023100', Em: '022000 023000', E7: '020100 020100', Em7: '020000 020000', Emaj7: '021100 031200', Esus4: '022200 023400',
  F: '133211 134211', Fmaj7: 'xx3210 003210',
  G: '320003 210003', G7: '320001 320001', Gmaj7: '320002 320001',
  A: 'x02220 001230', Am: 'x02210 002310', A7: 'x02020 002030', Am7: 'x02010 002010', Amaj7: 'x02120 002130', Asus2: 'x02200 001200', Asus4: 'x02230 001240',
  B7: 'x21202 021304',
};
const FORMA_MI = { '': [[0, 2, 2, 1, 0, 0], [1, 3, 4, 2, 1, 1]], m: [[0, 2, 2, 0, 0, 0], [1, 3, 4, 1, 1, 1]], 7: [[0, 2, 0, 1, 0, 0], [1, 3, 1, 2, 1, 1]], m7: [[0, 2, 0, 0, 0, 0], [1, 3, 1, 1, 1, 1]], maj7: [[0, 2, 1, 1, 0, 0], [1, 4, 2, 3, 1, 1]], sus4: [[0, 2, 2, 2, 0, 0], [1, 2, 3, 4, 1, 1]] };
const FORMA_LA = { '': [[-1, 0, 2, 2, 2, 0], [0, 1, 2, 3, 4, 1]], m: [[-1, 0, 2, 2, 1, 0], [0, 1, 3, 4, 2, 1]], 7: [[-1, 0, 2, 0, 2, 0], [0, 1, 3, 1, 4, 1]], m7: [[-1, 0, 2, 0, 1, 0], [0, 1, 3, 1, 2, 1]], maj7: [[-1, 0, 2, 1, 2, 0], [0, 1, 3, 2, 4, 1]], sus2: [[-1, 0, 2, 2, 0, 0], [0, 1, 3, 4, 1, 1]], sus4: [[-1, 0, 2, 2, 3, 0], [0, 1, 2, 3, 4, 1]] };

export function accordo(radice, tipo) { // radice 0-11 -> {nome, tasti[6], dita[6]} con indice 0 = corda 1
  const nome = NOTE_EN[radice] + tipo;
  let t, d;
  if (APERTI[nome]) {
    const [a, b] = APERTI[nome].split(' ');
    t = [...a].map(c => c === 'x' ? -1 : +c); d = [...b].map(Number);
  } else {
    const fMi = (radice - 4 + 12) % 12, fLa = (radice - 9 + 12) % 12;
    const usaMi = FORMA_MI[tipo] && fMi > 0 && (fLa === 0 || fMi <= fLa || !FORMA_LA[tipo]);
    const [ft, fd] = usaMi ? FORMA_MI[tipo] : FORMA_LA[tipo];
    const cap = usaMi ? fMi : (fLa || 12);
    t = ft.map(x => x < 0 ? -1 : x + cap); d = fd.slice();
  }
  return { nome, radice, tipo, tasti: t.reverse(), dita: d.reverse() };
}
export const nomeIt = a => NOTE_IT[a.radice] + (a.tipo === 'm' ? 'm' : a.tipo);

const RAD_EN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const RAD_IT = { DO: 0, RE: 2, MI: 4, FA: 5, SOL: 7, LA: 9, SI: 11 };
const RE_ACC = /^(DO|RE|MI|FA|SOL|LA|SI|Do|Re|Mi|Fa|Sol|La|Si|[A-G])([#b♯♭]?)((?:maj|min|dim|aug|sus|add|m|M|-|\+|°|\d|[#b](?=\d)|\(|\))*)(?:\/(?:DO|RE|MI|FA|SOL|LA|SI|Do|Re|Mi|Fa|Sol|La|Si|[A-G])[#b♯♭]?)?$/;
export function leggiAccordo(s) {
  if (s === 'F~') return { nome: 'F', radice: 5, tipo: '', tasti: [1, 1, 2, 3, -1, -1], dita: [1, 1, 2, 3, 0, 0], esatto: true }; // Fa piccolo, quattro corde
  const m = RE_ACC.exec(s); if (!m) return null;
  let r = m[1].length > 1 ? RAD_IT[m[1].toUpperCase()] : RAD_EN[m[1]];
  if (/[#♯]/.test(m[2])) r++; if (/[b♭]/.test(m[2])) r--;
  r = (r + 12) % 12;
  const q = m[3]; let tipo = '';
  if (/sus2/.test(q)) tipo = 'sus2'; else if (/sus/.test(q)) tipo = 'sus4';
  else if (/maj7|M7|maj9/.test(q)) tipo = 'maj7';
  else if (/^(m(?!aj)|min|-)/.test(q)) tipo = /7|9|11/.test(q) ? 'm7' : 'm';
  else if (/^(7|9|11|13)/.test(q)) tipo = '7';
  const esatto = ['', 'm', 'min', '-', '7', 'm7', 'min7', '-7', 'maj7', 'M7', 'sus2', 'sus4', 'sus'].includes(q) && !s.includes('/');
  return { ...accordo(r, tipo), esatto };
}

const FORME = new Map(); // tasti -> dita, per riconoscere gli accordi nei tab importati
for (let r = 0; r < 12; r++) for (const [t] of TIPI) {
  const a = accordo(r, t); const k = a.tasti.map(x => x > 0 ? x : 0).join(',');
  if (!FORME.has(k)) FORME.set(k, a.dita);
}

/* ---------------- Dita più comode ----------------
   Cerca la sequenza che fa muovere meno la mano: prova più diteggiature insieme (beam search)
   e fa pagare spostamenti, allargamenti e salti dello stesso dito. */
export function ditaDaAccordo(a) {
  const occ = [null, null, null, null, null];
  a.dita.forEach((d, i) => {
    if (!d || a.tasti[i] <= 0) return;
    const s = i + 1, o = occ[d];
    if (o) { o.a = Math.max(o.a, s); o.b = Math.min(o.b, s); } else occ[d] = { f: a.tasti[i], a: s, b: s };
  });
  return occ;
}
const posDaOcc = occ => { let p = 99; for (let d = 1; d < 5; d++) if (occ[d]) p = Math.min(p, Math.max(1, occ[d].f - d + 1)); if (occ[1]) p = occ[1].f; return p === 99 ? 1 : p; };

function assegnazioni(note) {
  const pre = note.filter(n => n[1] > 0).sort((x, y) => x[1] - y[1] || y[0] - x[0]);
  const ris = [];
  const prova = (i, occ, ult, costo) => {
    if (i === pre.length) { ris.push({ occ, costo }); return; }
    const [s, f, tira] = pre[i];
    if (ult && occ[ult].f === f) { // stesso dito: barré
      const o = occ[ult], a = Math.max(o.a, s), b = Math.min(o.b, s);
      if (!note.some(n => n[0] < a && n[0] > b && n[1] < f)) {
        const nuovo = occ.slice(); nuovo[ult] = { f, a, b };
        prova(i + 1, nuovo, ult, costo + (o.a === o.b ? [0, 1, 4, 2.2, 5][ult] : 0));
      }
    }
    for (let d = ult + 1; d <= 4; d++) {
      const nuovo = occ.slice(); nuovo[d] = { f, a: s, b: s };
      prova(i + 1, nuovo, d, costo + [0, 0, 0.02, 0.12, 0.4][d] + (tira ? [0, 1, .4, 0, 3][d] : 0));
    }
  };
  while (!ris.length) { // più note di quante ne prendano quattro dita: si rinuncia alla più lontana
    prova(0, [null, null, null, null, null], 0, 0);
    if (!ris.length) pre.pop();
  }
  return ris;
}
function sforzo(occ, pos) {
  let c = 0;
  for (let d = 1; d < 5; d++) if (occ[d]) {
    const x = occ[d].f - (pos + d - 1);
    if (!x) continue;
    if (d === 1 && x === -1 || d === 4 && x === 1) c += pos < 5 ? 1.3 : 0.9; else c += (x < 0 && d > 1 ? 0.45 : 2.4) * x * x;
  }
  return c;
}
const copre = (o, s, f) => o && o.f === f && s <= o.a && s >= o.b;

export function calcolaDita(brano) {
  const spb = 60 / brano.bpm, cache = new Map();
  let fascio = [{ c: 0, pos: 0, occ: [null, null, null, null, null], uso: [0, -9, -9, -9, -9], prec: null }];
  for (const ev of brano.eventi) {
    const t = ev.t * spb, nuovi = [];
    if (ev.acc) {
      const a = leggiAccordo(ev.acc), occ = ditaDaAccordo(a), pos = posDaOcc(occ);
      for (const st of fascio) nuovi.push({ c: st.c + (st.pos ? Math.abs(pos - st.pos) : 0), pos, occ, uso: [0, t, t, t, t], prec: st });
    } else {
      const k = ev.note.map(n => n.join('.')).join('+');
      let ass = cache.get(k);
      if (!ass) {
        ass = assegnazioni(ev.note);
        const tt = [0, 0, 0, 0, 0, 0]; ev.note.forEach(n => { if (n[1] > 0) tt[n[0] - 1] = n[1]; });
        const forma = ev.note.filter(n => n[1] > 0).length > 1 && FORME.get(tt.join(','));
        if (forma) for (const x of ass) if (tt.every((f, i) => !f || copre(x.occ[forma[i]], i + 1, f))) x.costo -= 3;
        cache.set(k, ass);
      }
      const suonate = new Map(ev.note);
      for (const st of fascio) for (const x of ass) {
        const usate = [1, 2, 3, 4].filter(d => x.occ[d]);
        let posiz = [st.pos];
        if (usate.length) {
          const base = Math.max(1, x.occ[usate[0]].f - usate[0] + 1);
          posiz = [...new Set([base, base + 1, Math.max(1, base - 1), Math.max(1, st.pos)])];
        }
        for (const pos of posiz) {
          let c = st.c + x.costo + (usate.length ? sforzo(x.occ, pos) : 0);
          const sposta = st.pos ? Math.abs(pos - st.pos) : 0;
          if (sposta) c += 1.1 + 0.55 * sposta;
          const occ = [null, null, null, null, null], uso = st.uso.slice();
          for (let d = 1; d < 5; d++) {
            const n = x.occ[d], v = st.occ[d];
            if (n) {
              if (v && v.f === n.f && v.a >= n.a && v.b <= n.b) { c -= 0.35; occ[d] = v.a === n.a && v.b === n.b ? n : v; }
              else if (d === 1 && v && v.f === n.f && t - st.uso[d] < 1.2 && ev.note.every(q => q[0] > Math.max(v.a, n.a) || q[0] < Math.min(v.b, n.b) || q[1] >= n.f)) { // l'indice si allunga in barré
                occ[d] = { f: n.f, a: Math.max(v.a, n.a), b: Math.min(v.b, n.b) }; c += 0.3;
              } else {
                const pausa = t - st.uso[d];
                if (pausa < 1) c += (v && v.f !== n.f && v.b === n.b ? 1.1 : 1.8) * (1 - pausa * 0.7);
                occ[d] = n;
              }
              uso[d] = t;
            } else if (v && !sposta && t - st.uso[d] < 2.2) { // il dito resta giù se non dà fastidio
              let ok = true;
              for (let s = v.b; s <= v.a; s++) if (suonate.has(s) && suonate.get(s) < v.f) ok = false;
              for (const e of usate) { const o = x.occ[e]; if ((e < d && o.f > v.f) || (e > d && o.f < v.f)) ok = false; }
              for (let e = 1; e < 5; e++) { const o = e < d ? occ[e] : x.occ[e]; if (e !== d && o && o.f === v.f && o.a >= v.b && o.b <= v.a) ok = false; } // già coperto da un altro dito
              if (ok) occ[d] = v;
            }
          }
          nuovi.push({ c, pos, occ, uso, prec: st });
        }
      }
    }
    nuovi.sort((x, y) => x.c - y.c);
    const visti = new Set(); fascio = [];
    for (const n of nuovi) {
      const k = n.pos + '|' + n.occ.map(o => o ? o.f + '.' + o.a + '.' + o.b : '-').join('|');
      if (visti.has(k)) continue; visti.add(k); fascio.push(n);
      if (fascio.length >= 48) break;
    }
  }
  let st = fascio[0];
  for (let i = brano.eventi.length - 1; i >= 0; i--) {
    const ev = brano.eventi[i];
    ev.dita = st.occ; ev.pos = st.pos || 1;
    ev.ditoNota = ev.note.map(([s, f]) => { if (f <= 0) return 0; for (let d = 1; d < 5; d++) if (copre(st.occ[d], s, f)) return d; return 0; });
    // due dita sullo stesso punto: resta quello che suona, o il più largo
    for (let a = 1; a < 5; a++) for (let c = a + 1; c < 5; c++) {
      const x = ev.dita[a], y = ev.dita[c]; if (!x || !y || x.f !== y.f || x.a < y.b || y.a < x.b) continue;
      const via = !ev.ditoNota.includes(c) ? c : !ev.ditoNota.includes(a) ? a : (x.a - x.b >= y.a - y.b ? c : a);
      ev.dita = ev.dita.slice(); ev.dita[via] = null;
      ev.ditoNota = ev.note.map(([s, f], k) => { if (f <= 0) return 0; for (let d = 1; d < 5; d++) if (copre(ev.dita[d], s, f)) return d; return ev.ditoNota[k] === via ? 0 : ev.ditoNota[k]; });
    }
    st = st.prec;
  }
  // se si parte con corde a vuoto, la mano aspetta già dove servirà
  const primo = brano.eventi.find(e => e.dita.some(Boolean));
  if (primo) for (const e of brano.eventi) { if (e === primo) break; e.pos = primo.pos; }
  return brano;
}

/* ---------------- Costruzione brani ---------------- */
export const quartiBattuta = b => b.tempo[0] * 4 / b.tempo[1];
// "[Am]5.0:.5 4.2:.5 | 1.0+6.0:1 r:1"  corda.tasto:durata, + insieme, r pausa, "|" solo per leggere
export function daTesto(meta, testo) {
  let t = 0, acc = null; const eventi = [];
  for (let tok of testo.split(/\s+/)) {
    if (!tok || tok === '|') continue;
    const m = /^\[(.*?)\]/.exec(tok); if (m) { acc = m[1] || null; tok = tok.slice(m[0].length); }
    const [n, d] = tok.split(':'); const dur = parseFloat(d);
    if (n[0] === 'v' || n[0] === '^') { eventi.push(pennata(acc, t, dur, n[0] === 'v' ? 1 : -1)); }
    else if (n !== 'r') eventi.push({ t, d: dur, note: n.split('+').map(x => { const [c, r] = x.split('.'), [f, b] = r.split('b'); return b ? [+c, +f, +b] : [+c, +f]; }), acc });
    t += dur;
  }
  return calcolaDita({ ...meta, eventi, fine: t });
}
export function pennata(nome, t, d, dir) {
  const a = leggiAccordo(nome), note = [];
  a.tasti.forEach((f, i) => { if (f >= 0 && (dir > 0 || i < 4)) note.push([i + 1, f]); });
  return { t, d, note, acc: nome, dir };
}

/* ---------------- Importazione ---------------- */
const PENNATE = { 4: [[0, 1, 1], [1, .5, 1], [1.5, 1, -1], [2.5, .5, -1], [3, .5, 1], [3.5, .5, -1]], 3: [[0, 1, 1], [1, .5, 1], [1.5, .5, -1], [2, 1, 1]], 2: [[0, 1, 1], [1, .5, 1], [1.5, .5, -1]] };
export function daAccordi(titolo, testo, bpm = 80, durata = 4) {
  const giri = [], approx = new Set();
  for (let riga of testo.replace(/\[\/?(?:ch|tab)\]/g, ' ').replace(/\[([^\]\s]+)\]/g, ' $1 ').split(/\n/)) {
    riga = riga.replace(/^\s*[\p{L}\d ]{2,20}:/u, ' ');
    const tok = riga.replace(/[()*]/g, ' ').split(/[\s|,]+|(?<=\s)[-–](?=\s)/).filter(x => x && !/^([-–]+|x\d+|\d+x|\d+|%)$/i.test(x)); if (!tok.length) continue;
    const letti = tok.map(leggiAccordo);
    const buoni = letti.filter(Boolean);
    const chordpro = /\[[^\]\s]+\]/.test(riga);
    if (buoni.length && (chordpro || buoni.length / tok.length > 0.6)) letti.forEach((a, i) => { if (!a) return; giri.push(tok[i]); if (!a.esatto) approx.add(tok[i]); });
  }
  if (!giri.length) return null;
  const eventi = []; let t = 0;
  for (const a of giri) { for (const [q, d, dir] of PENNATE[durata]) eventi.push(pennata(a, t + q, d, dir)); t += durata; }
  return calcolaDita({ titolo, autore: 'Accordi importati', bpm, tempo: [durata === 3 ? 3 : 4, 4], eventi, fine: t, approx: [...approx] });
}
const RE_RIGA = /^\s*(?:([A-Ga-g][#b]?)\s*)?[|:]?(?=.*-)([-\d|hpbrsxXt~/\\()<>^*.=:\sv]+)$/;
export function daTabTesto(titolo, testo, bpm = 90) {
  const blocchi = []; let corr = [];
  for (const riga of testo.replace(/\r/g, '').replace(/\[\/?(?:ch|tab)\]/g, '').split('\n')) {
    const m = RE_RIGA.exec(riga);
    if (m && (riga.match(/-/g) || []).length >= 4) { corr.push(riga.replace(/^\s*[A-Ga-g]?[#b]?\s*(?=[|:\-\d])/, '').replace(/^[|:]+/, '')); if (corr.length === 6) { blocchi.push(corr); corr = []; } }
    else corr = [];
  }
  if (!blocchi.length) return null;
  const eventi = []; let t = 0;
  for (const b of blocchi) {
    const L = Math.max(...b.map(r => r.length)); const righe = b.map(r => r.padEnd(L, '-'));
    const stanghe = []; for (let c = 0; c < L; c++) if (righe.filter(r => r[c] === '|').length >= 5) stanghe.push(c);
    if (!stanghe.length || stanghe[stanghe.length - 1] < L - 3) stanghe.push(L);
    let da = 0;
    for (const a of stanghe) {
      const col = new Map();
      righe.forEach((r, i) => {
        const pezzo = r.slice(da, a), re = /(\d+)(b\(?(\d+)?\)?(?:r\(?\d*\)?)?)?/g; let m;
        while ((m = re.exec(pezzo))) { let f = m[1], c = m.index; if (m[2]) { const arr = +m[3] || 0; agg(c, i + 1, +f, arr > +f && arr - f < 5 ? arr - f : 2); continue; } if (+f > 24) { [...f].forEach((x, k) => agg(c + k, i + 1, +x)); } else agg(c, i + 1, +f); }
      });
      function agg(c, s, f, b) { if (!col.has(c)) col.set(c, []); col.get(c).push(b ? [s, f, b] : [s, f]); }
      if (col.size) {
        const cc = [...col.keys()].sort((x, y) => x - y);
        // i numeri a due cifre spostano di una colonna: unisci le colonne attaccate con corde diverse
        for (let i = cc.length - 1; i > 0; i--) if (cc[i] - cc[i - 1] === 1) {
          const p = col.get(cc[i - 1]), q = col.get(cc[i]);
          if (!q.some(n => p.some(m => m[0] === n[0])) && (q.some(n => n[1] > 9) || p.some(n => n[1] > 9))) { p.push(...q); cc.splice(i, 1); }
        }
        const inizio = cc[0], largh = Math.max(a - da - inizio, 1);
        let pos = cc.map(c => Math.round((c - inizio) / largh * 8) / 2); // prova a ottavi, se no sedicesimi
        if (new Set(pos).size < pos.length) pos = cc.map(c => Math.round((c - inizio) / largh * 16) / 4);
        for (let i = 1; i < pos.length; i++) if (pos[i] <= pos[i - 1]) pos[i] = pos[i - 1] + 0.25;
        const lung = Math.max(4, Math.ceil(pos[pos.length - 1] + 0.25));
        cc.forEach((c, i) => eventi.push({ t: t + pos[i], d: (pos[i + 1] ?? lung) - pos[i], note: col.get(c) }));
        t += lung;
      }
      da = a + 1;
    }
  }
  return eventi.length ? calcolaDita({ titolo, autore: 'Tab importato', bpm, tempo: [4, 4], eventi, fine: t, ritmoStimato: true }) : null;
}
// Guitar Pro (alphaTab legge il file; qui diventa un brano)
export function tracceGP(score) {
  return score.tracks.map((tr, i) => ({ i, nome: tr.name || 'Traccia ' + (i + 1), acc: tr.staves[0]?.tuning || [] })).filter(x => x.acc.length === 6 && !score.tracks[x.i].staves[0].isPercussion);
}
export function daGP(score, iTr) {
  const st = score.tracks[iTr].staves[0], eventi = []; let t = 0;
  const mb = score.masterBars, ordine = []; let inizio = 0, giro = 1, chiuso = false;
  for (let i = 0, g = 0; i < mb.length && g < 5000; g++) {
    const m = mb[i];
    if (chiuso && !m.alternateEndings) { giro = 1; inizio = i; chiuso = false; }
    if (m.isRepeatStart && inizio !== i) { inizio = i; giro = 1; }
    if (!m.alternateEndings || m.alternateEndings & (1 << (giro - 1))) ordine.push(i);
    if (m.repeatCount > 1 && giro < m.repeatCount && ordine[ordine.length - 1] === i) { giro++; i = inizio; continue; }
    if (m.repeatCount > 1 && giro >= m.repeatCount) chiuso = true;
    i++;
  }
  for (const b of ordine) {
    const m = mb[b], lung = m.timeSignatureNumerator * 4 / m.timeSignatureDenominator, mappa = new Map(), swing = m.tripletFeel === 2;
    const inTerzine = x => { const b = Math.floor(x + 1e-6), r = x - b; return b + (r < .5 ? r * 4 / 3 : 2 / 3 + (r - .5) * 2 / 3); };
    for (const v of st.bars[b].voices) for (const be of v.beats) {
      if (be.isEmpty || be.isRest || be.graceType) continue;
      const note = be.notes.filter(n => !n.isTieDestination && !n.isDead && n.string > 0).map(n => n.hasBend && n.maxBendPoint?.value > 0 ? [7 - n.string, n.fret, n.maxBendPoint.value / 2] : [7 - n.string, n.fret]);
      if (!note.length) continue;
      const k = Math.round((swing ? inTerzine(be.playbackStart / 960) : be.playbackStart / 960) * 1000) / 1000;
      const e = mappa.get(k) || { t: t + k, d: be.playbackDuration / 960, note: [] };
      for (const n of note) if (!e.note.some(q => q[0] === n[0])) e.note.push(n);
      mappa.set(k, e);
    }
    eventi.push(...[...mappa.values()].sort((x, y) => x.t - y.t)); t += lung;
  }
  if (!eventi.length) return null;
  const m0 = mb[0];
  return calcolaDita({ titolo: score.title || 'Senza titolo', autore: score.artist || 'Guitar Pro', bpm: Math.round(score.tempo) || 100, tempo: [m0.timeSignatureNumerator, m0.timeSignatureDenominator], accordatura: Array.from(st.tuning), capo: st.capo || 0, eventi, fine: t });
}

// traccia più adatta quando si importano più file insieme: quella con più note, basso e batteria esclusi
export function tracciaMigliore(score) {
  let m = null, n = -1;
  for (const t of tracceGP(score)) { const c = score.tracks[t.i].staves[0].bars.reduce((a, b) => a + b.voices.reduce((x, v) => x + v.beats.filter(q => q.notes.length).length, 0), 0) * (/bass|basso|vo(ce|cal|x)|sing|piano|tast/i.test(t.nome) ? .2 : 1); if (c > n) { n = c; m = t; } }
  return n > 0 ? m : null;
}
export function descriviAccordatura(a) {
  if (!a) return ''; const d = a.map((x, i) => x - ACCORDATURA[i]);
  if (d.every(x => !x)) return '';
  if (d.every(x => x === d[0])) return d[0] === -1 ? 'accordata mezzo tono sotto' : d[0] === -2 ? 'accordata un tono sotto' : `accordata ${Math.abs(d[0])} semitoni ${d[0] < 0 ? 'sotto' : 'sopra'}`;
  return 'accordatura ' + [...a].reverse().map(x => NOTE_IT[x % 12]).join(' ');
}
