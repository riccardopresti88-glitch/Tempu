// Forma — misure del corpo da una foto.
// Funzioni pure: ricevono i 33 punti del corpo (MediaPipe Pose) e la sagoma (maschera),
// restituiscono larghezze in cm. Nessuna foto esce dal telefono.

const P = { naso: 0, spallaS: 11, spallaD: 12, fiancoS: 23, fiancoD: 24, cavS: 27, cavD: 28, talS: 29, talD: 30, piedeS: 31, piedeD: 32 };

function media(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

export function sagoma(lm, mask) {
  const { w, h, data } = mask;
  const px = p => ({ x: p.x * w, y: p.y * h });
  const pt = i => px(lm[i]);
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y | 0) * w + (x | 0)] > 0.5;

  const naso = pt(P.naso);
  const sh = media(pt(P.spallaS), pt(P.spallaD));
  const hp = media(pt(P.fiancoS), pt(P.fiancoD));
  const piedi = [P.cavS, P.cavD, P.talS, P.talD, P.piedeS, P.piedeD].map(pt);

  // centro del corpo a una certa altezza (tra spalle e fianchi, poi verticale)
  const centroX = y => {
    if (y <= sh.y) return sh.x + (naso.x - sh.x) * Math.min(1, (sh.y - y) / Math.max(1, sh.y - naso.y));
    if (y >= hp.y) return hp.x;
    return sh.x + (hp.x - sh.x) * (y - sh.y) / Math.max(1, hp.y - sh.y);
  };

  // tratto continuo di sagoma che contiene il centro, su una riga
  const tratto = y => {
    y = Math.round(y);
    let cx = Math.round(centroX(y));
    if (!on(cx, y)) {
      let trovato = false;
      for (let d = 1; d < w * 0.05 && !trovato; d++) {
        if (on(cx - d, y)) { cx -= d; trovato = true; } else if (on(cx + d, y)) { cx += d; trovato = true; }
      }
      if (!trovato) return null;
    }
    let a = cx, b = cx;
    while (on(a - 1, y)) a--;
    while (on(b + 1, y)) b++;
    return { y, a, b, w: b - a + 1 };
  };

  // testa: prima riga con sagoma vicino al naso
  let top = -1;
  const fx = Math.round(w * 0.06);
  for (let y = 0; y < naso.y && top < 0; y++) {
    for (let x = Math.round(naso.x) - fx; x <= naso.x + fx; x++) if (on(x, y)) { top = y; break; }
  }
  // piedi: ultima riga con sagoma attorno alle caviglie
  const minX = Math.min(...piedi.map(p => p.x)) - w * 0.1, maxX = Math.max(...piedi.map(p => p.x)) + w * 0.1;
  let bottom = -1;
  for (let y = h - 1; y > hp.y && bottom < 0; y--) {
    for (let x = Math.max(0, minX | 0); x <= Math.min(w - 1, maxX); x += 2) if (on(x, y)) { bottom = y; break; }
  }
  bottom = Math.max(bottom, ...piedi.map(p => p.y));
  const avvisi = [];
  if (top <= 1) avvisi.push('La testa tocca il bordo: allontanati un po\'.');
  if (bottom >= h - 2 || Math.max(...lm.slice(27, 33).map(p => p.visibility ?? 1)) < 0.3) avvisi.push('Non vedo bene i piedi: devi stare tutto nella foto.');

  return { w, h, naso, sh, hp, top, bottom, alt: bottom - top, tratto, centroX, avvisi };
}

// minimo o massimo della larghezza in una fascia di righe
function cerca(s, y1, y2, tipo) {
  let best = null;
  for (let y = Math.round(Math.min(y1, y2)); y <= Math.max(y1, y2); y++) {
    const t = s.tratto(y);
    if (!t) continue;
    if (!best || (tipo === 'min' ? t.w < best.w : t.w > best.w)) best = t;
  }
  return best;
}

// Foto di fronte: spalle, collo, vita (punto più stretto), fianchi (punto più largo)
export function fronte(lm, mask, altezzaCm) {
  const s = sagoma(lm, mask);
  const T = s.hp.y - s.sh.y;
  const cm = altezzaCm / s.alt;
  const collo = cerca(s, s.naso.y + 0.5 * (s.sh.y - s.naso.y), s.sh.y - 0.15 * (s.sh.y - s.naso.y), 'min');
  const vita = cerca(s, s.sh.y + 0.45 * T, s.hp.y - 0.05 * T, 'min');
  const fianchi = cerca(s, s.hp.y - 0.05 * T, s.hp.y + 0.35 * T, 'max');
  const sS = { x: lm[P.spallaS].x * s.w, y: lm[P.spallaS].y * s.h }, sD = { x: lm[P.spallaD].x * s.w, y: lm[P.spallaD].y * s.h };
  const spallePx = Math.hypot(sS.x - sD.x, sS.y - sD.y);
  if (vita && vita.w > spallePx * 1.35) s.avvisi.push('Le braccia sembrano attaccate ai fianchi: tienile un po\' staccate.');
  const fr = t => t ? (t.y - s.top) / s.alt : null;  // altezza relativa, per ritrovare lo stesso punto di lato
  return {
    cmPx: cm,
    spalle: +(spallePx * cm).toFixed(1),
    collo: collo ? +(collo.w * cm).toFixed(1) : null,
    vita: vita ? +(vita.w * cm).toFixed(1) : null,
    fianchi: fianchi ? +(fianchi.w * cm).toFixed(1) : null,
    livelli: { collo: fr(collo), vita: fr(vita), fianchi: fr(fianchi) },
    linee: [collo, vita, fianchi].filter(Boolean),
    spalleLinea: [sS, sD],
    avvisi: s.avvisi,
  };
}

// Foto di lato: profondità del corpo agli stessi livelli trovati di fronte
export function lato(lm, mask, altezzaCm, livelli) {
  const s = sagoma(lm, mask);
  const cm = altezzaCm / s.alt;
  // valore mediano in una fascia stretta attorno allo stesso livello trovato di fronte
  const fascia = f => {
    if (f == null) return null;
    const righe = [];
    for (let y = Math.round(s.top + (f - 0.012) * s.alt); y <= s.top + (f + 0.012) * s.alt; y++) {
      const t = s.tratto(y);
      if (t) righe.push(t);
    }
    if (!righe.length) return null;
    righe.sort((p, q) => p.w - q.w);
    return righe[righe.length >> 1];
  };
  const collo = fascia(livelli.collo), vita = fascia(livelli.vita), fianchi = fascia(livelli.fianchi);
  return {
    collo: collo ? +(collo.w * cm).toFixed(1) : null,
    vita: vita ? +(vita.w * cm).toFixed(1) : null,
    fianchi: fianchi ? +(fianchi.w * cm).toFixed(1) : null,
    linee: [collo, vita, fianchi].filter(Boolean),
    avvisi: s.avvisi,
  };
}

// circonferenza di un'ellisse (Ramanujan) da larghezza e profondità
export function circonferenza(larg, prof) {
  if (!larg) return null;
  const a = larg / 2, b = (prof || larg * 0.72) / 2;   // senza foto di lato: profondità tipica
  return +(Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))).toFixed(1);
}

export function bmi(kg, cm) {
  if (!kg || !cm) return null;
  return +(kg / (cm / 100) ** 2).toFixed(1);
}

export function fasciaBmi(v) {
  if (v == null) return '';
  if (v < 18.5) return 'sotto la norma';
  if (v < 25) return 'nella norma';
  if (v < 30) return 'sopra la norma';
  return 'molto sopra la norma';
}

// Metodo U.S. Navy (circonferenze in cm)
export function grassoNavy(sesso, altezza, collo, vita, fianchi) {
  if (!altezza || !collo || !vita) return null;
  let v;
  if (sesso === 'F') {
    if (!fianchi || vita + fianchi - collo <= 0) return null;
    v = 495 / (1.29579 - 0.35004 * Math.log10(vita + fianchi - collo) + 0.221 * Math.log10(altezza)) - 450;
  } else {
    if (vita - collo <= 0) return null;
    v = 495 / (1.0324 - 0.19077 * Math.log10(vita - collo) + 0.15456 * Math.log10(altezza)) - 450;
  }
  return v > 2 && v < 60 ? +v.toFixed(1) : null;
}
