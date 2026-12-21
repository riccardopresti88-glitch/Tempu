// Manico: la chitarra e la mano in 3D. Misure in centimetri, x lungo il manico (0 = capotasto), y su, z verso il Mi basso.
import * as T from './lib/three.js';
export const COLORI = ['#eef4ee', '#ffd23f', '#ff7a59', '#5cc3ff', '#d59bff'];
const L = 64.8, TASTI = 20;
const tx = n => L * (1 - Math.pow(2, -n / 12));
const mezzo = x => 1.75 + x * 0.0125;
const cz = (s, x) => mezzo(x) * (s - 3.5) / 2.5;
const Y_CORDA = 0.24;
const premiX = f => tx(f - 1) + (tx(f) - tx(f - 1)) * 0.7;
const V = (x, y, z) => new T.Vector3(x, y, z);

function telo(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
function legno(base, vena, n, w = 1024, h = 128) {
  return telo(w, h, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const y = Math.random() * h, a = Math.random() * 3; g.strokeStyle = vena; g.globalAlpha = 0.06 + Math.random() * 0.2; g.lineWidth = 0.5 + Math.random() * 1.6;
      g.beginPath(); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / 170 + a) * 2.5 + Math.sin(x / 47 + i) * 0.6); g.stroke();
    }
  });
}
function rastremato(x0, x1, z0, z1, y0, y1) { // blocco che si allarga lungo il manico
  const g = new T.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) + .5, z = z0 + (z1 - z0) * u; p.setXYZ(i, x0 + (x1 - x0) * u, p.getY(i) < 0 ? y0 : y1, p.getZ(i) * 2 * z); }
  g.computeVertexNormals(); return g;
}
function etichetta(testo, stile = {}) {
  const t = telo(128, 128, g => {
    const { sfondo, bordo, colore = '#10241f', r = 56, font = 86 } = stile;
    g.beginPath(); g.arc(64, 64, r, 0, 7); if (sfondo) { g.fillStyle = sfondo; g.fill(); } if (bordo) { g.lineWidth = 10; g.strokeStyle = bordo; g.stroke(); }
    g.fillStyle = colore; g.font = `700 ${font}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; if (!sfondo) { g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = '#10241f'; g.strokeText(testo, 64, 70); } g.fillText(testo, 64, 70);
  });
  const s = new T.Sprite(new T.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true })); s.renderOrder = 20; return s;
}

/* Tubo morbido con raggio variabile: serve per dita, palmo e pollice */
class Tubo {
  constructor(mat, matPrima, anelli = 26, lati = 14) {
    this.n = anelli; this.m = lati; const g = this.g = new T.BufferGeometry(), nv = anelli * lati;
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(nv * 3).fill(1), 3));
    const ix = []; for (let i = 0; i < anelli - 1; i++) for (let j = 0; j < lati; j++) { const a = i * lati + j, b = i * lati + (j + 1) % lati, c = a + lati, d = b + lati; ix.push(a, b, c, b, d, c); }
    g.setIndex(ix); this.mesh = new T.Mesh(g, mat); this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
    this.prima = new T.Mesh(g, matPrima); this.prima.frustumCulled = false; this.prima.renderOrder = 5;
  }
  // campioni: [{p, r, rx, c}] già ordinati
  posa(c) {
    const { n, m, g } = this, P = g.attributes.position, C = g.attributes.color, t = new T.Vector3(), lato = new T.Vector3(), su = new T.Vector3();
    for (let i = 0; i < n; i++) {
      t.subVectors(c[Math.min(n - 1, i + 1)].p, c[Math.max(0, i - 1)].p).normalize();
      lato.set(1, 0, 0).addScaledVector(t, -t.x).normalize(); su.crossVectors(t, lato);
      for (let j = 0; j < m; j++) {
        const a = j / m * Math.PI * 2, x = Math.cos(a) * c[i].rx, y = Math.sin(a) * c[i].r, k = i * m + j;
        P.setXYZ(k, c[i].p.x + lato.x * x + su.x * y, c[i].p.y + lato.y * x + su.y * y, c[i].p.z + lato.z * x + su.z * y);
        C.setXYZ(k, c[i].c.r, c[i].c.g, c[i].c.b);
      }
    }
    P.needsUpdate = C.needsUpdate = true; g.computeVertexNormals();
  }
}
const PELLE = new T.Color('#d39a7a');

export class Scena {
  constructor(canvas) {
    this.canvas = canvas; this.pos = 1; this.mancino = false; this.mano = 1; // 1 piena, .4 trasparente, 0 nascosta
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    const s = this.s = new T.Scene(); s.background = telo(8, 256, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#0e2f28'); q.addColorStop(.55, '#1b4a3f'); q.addColorStop(1, '#123a31'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
    const pm = new T.PMREMGenerator(r); s.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.55;
    this.cam = new T.PerspectiveCamera(28, 1, 1, 300);
    const luce = this.luce = new T.DirectionalLight('#fff1dc', 2.6); luce.castShadow = true; luce.shadow.mapSize.set(1024, 1024); luce.shadow.bias = -0.0008; luce.shadow.normalBias = 0.03; luce.shadow.radius = 4;
    Object.assign(luce.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 }); s.add(luce, luce.target);
    const fredda = new T.DirectionalLight('#9fd8d0', 0.7); fredda.position.set(-20, 8, -20); s.add(fredda);
    this.radice = new T.Group(); s.add(this.radice);
    this.chitarra(); this.fareMano(); this.segni();
    this.vista = { th: 0, ph: 0, z: 1 }; this.voluta = { th: 0, ph: 0, z: 1 }; this.impostaVista('occhi', true); this.cx = 8; this.gesti();
    this.vibra = [0, 0, 0, 0, 0, 0, 0]; this.sporco = true; this.stato = null;
  }
  agg(g, m, o = {}) { const x = new T.Mesh(g, m); x.receiveShadow = true; x.castShadow = !!o.ombra; if (o.p) x.position.set(...o.p); (o.in || this.radice).add(x); return x; }
  chitarra() {
    const palissandro = new T.MeshStandardMaterial({ map: legno('#4a2a1c', '#190b06', 170), roughness: 0.62 });
    const mogano = new T.MeshStandardMaterial({ map: legno('#8a4a2a', '#4f2412', 120), roughness: 0.38 });
    const abete = new T.MeshStandardMaterial({ map: legno('#d99a52', '#9a5a22', 260, 1024, 512), roughness: 0.35 });
    const metallo = new T.MeshStandardMaterial({ color: '#e9e4d8', metalness: 1, roughness: 0.22 });
    const osso = new T.MeshStandardMaterial({ color: '#f3ead6', roughness: 0.5 });
    const perla = new T.MeshPhysicalMaterial({ color: '#e9f3ee', roughness: 0.18, iridescence: 1, iridescenceIOR: 1.6 });
    const fine = tx(TASTI) + 0.6, W = x => mezzo(x) + 0.42;
    this.agg(rastremato(0, fine, W(0), W(fine), -0.65, 0), palissandro);
    // retro del manico
    const prof = new T.CylinderGeometry(1, 1, 1, 24, 1, false, Math.PI / 2, Math.PI); prof.rotateZ(Math.PI / 2);
    const pp = prof.attributes.position; for (let i = 0; i < pp.count; i++) { const u = pp.getX(i) + .5, x = u * 37, yy = -Math.abs(pp.getY(i)), zz = pp.getZ(i); const y0 = pp.getY(i), giu = Math.sqrt(Math.max(0, 1 - zz * zz)); pp.setXYZ(i, x, -0.62 - giu * 1.6 * (Math.abs(y0) + Math.abs(zz) > 0.01 ? 1 : 0), zz * W(x)); void yy; }
    prof.computeVertexNormals(); mogano.side = T.DoubleSide; this.agg(prof, mogano);
    this.agg(rastremato(-0.55, 0, W(0), W(0), -0.6, 0.2), osso);
    for (let n = 1; n <= TASTI; n++) {
      const x = tx(n), g = new T.CylinderGeometry(0.11, 0.11, 2 * W(x) - 0.04, 10); g.rotateX(Math.PI / 2); g.scale(1, 0.95, 1); this.agg(g, metallo, { p: [x, 0.03, 0], ombra: true });
      const c = (tx(n - 1) + x) / 2;
      const punto = z => { const d = this.agg(new T.CircleGeometry(0.34, 28), perla, { p: [c, 0.012, z] }); d.rotation.x = -Math.PI / 2; };
      if ([3, 5, 7, 9, 15, 17, 19].includes(n)) punto(0); if (n === 12) { punto(-1.15); punto(1.15); }
      const e = etichetta(String(n), { colore: [3, 5, 7, 9, 12, 15].includes(n) ? '#ffffff' : '#a9c7bb', font: 92 }); e.renderOrder = 8; e.scale.setScalar(0.95); e.position.set(c, -0.2, W(x) + 0.75); this.radice.add(e);
    }
    // paletta e meccaniche
    const f = new T.Shape(); f.moveTo(0, -2.15); f.lineTo(-3.5, -3.4); f.lineTo(-17, -3.8); f.quadraticCurveTo(-18.5, 0, -17, 3.8); f.lineTo(-3.5, 3.4); f.lineTo(0, 2.15); f.closePath();
    const pal = new T.Group(); pal.position.set(-0.4, -0.5, 0); pal.rotation.z = 0.2; this.radice.add(pal);
    const pg = new T.ExtrudeGeometry(f, { depth: 1.3, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 }); pg.rotateX(Math.PI / 2); this.agg(pg, new T.MeshStandardMaterial({ color: '#5a2f1b', roughness: 0.4 }), { in: pal });
    const spessori = [0, 0.026, 0.034, 0.042, 0.055, 0.068, 0.084], pioli = [0, [-13, -2.2], [-9.2, -2.2], [-5.4, -2.2], [-5.4, 2.2], [-9.2, 2.2], [-13, 2.2]];
    this.corde = [null];
    for (let c = 1; c <= 6; c++) {
      const [px, pz] = pioli[c]; const k = this.agg(new T.CylinderGeometry(0.32, 0.36, 1.5, 16), metallo, { p: [px, 0.6, pz], in: pal, ombra: true }); void k;
      const ch = this.agg(new T.SphereGeometry(0.75, 16, 10), metallo, { p: [px, -0.8, Math.sign(pz) * 5.2], in: pal }); ch.scale.set(1.1, 0.5, 0.8);
      const m = new T.MeshStandardMaterial({ color: c > 3 ? '#d8b483' : '#eceff0', metalness: 0.95, roughness: 0.28, emissive: '#ffe9a8', emissiveIntensity: 0 });
      const tratto = (a, b) => { const g = new T.CylinderGeometry(spessori[c], spessori[c], a.distanceTo(b), 8); const x = this.agg(g, m, { ombra: true }); x.position.copy(a).add(b).multiplyScalar(.5); x.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return x; };
      const cap = V(0, Y_CORDA, cz(c, 0)), corpo = tratto(cap, V(L, 0.75, cz(c, L)));
      pal.updateMatrix(); tratto(cap, V(px, 1, pz * 0.86).applyMatrix4(pal.matrix));
      corpo.userData.y = corpo.position.y; corpo.userData.z = corpo.position.z; this.corde.push(corpo);
    }
    // cassa
    const b = new T.Shape(), x0 = tx(14); b.moveTo(x0, 0); b.bezierCurveTo(x0 - 1, 14, x0 + 12, 15.5, x0 + 18, 12.5); b.bezierCurveTo(x0 + 24, 11, x0 + 30, 20, x0 + 40, 19.5); b.bezierCurveTo(x0 + 52, 18, x0 + 52, -18, x0 + 40, -19.5); b.bezierCurveTo(x0 + 30, -20, x0 + 24, -11, x0 + 18, -12.5); b.bezierCurveTo(x0 + 12, -15.5, x0 - 1, -14, x0, 0);
    const buco = new T.Path(); buco.absarc(tx(TASTI) + 5.2, 0, 4.9, 0, Math.PI * 2, true); b.holes.push(buco);
    abete.map.wrapS = abete.map.wrapT = T.RepeatWrapping; abete.map.repeat.set(1 / 60, 1 / 40);
    const bg = new T.ExtrudeGeometry(b, { depth: 9, bevelEnabled: false, curveSegments: 28 }); bg.rotateX(Math.PI / 2); this.agg(bg, [abete, new T.MeshStandardMaterial({ color: '#6b3519', roughness: 0.4 })], { p: [0, -0.68, 0] });
    const fondo = this.agg(new T.CircleGeometry(5.2, 32), new T.MeshBasicMaterial({ color: '#120805' }), { p: [tx(TASTI) + 5.2, -3, 0] }); fondo.rotation.x = -Math.PI / 2;
    this.agg(new T.BoxGeometry(2.6, 1, 15), palissandro, { p: [L + 0.3, -0.3, 0], ombra: true });
  }
  fareMano() {
    const mat = this.pelle = new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, sheen: 0.5, sheenColor: '#ff9f80', transparent: true, opacity: 1 });
    const prima = this.pelleZ = new T.MeshBasicMaterial({ colorWrite: false });
    this.gMano = new T.Group(); this.radice.add(this.gMano);
    this.tubi = []; for (let i = 0; i < 6; i++) { const t = new Tubo(mat, prima, i === 5 ? 18 : 26, i === 5 ? 24 : 14); this.tubi.push(t); this.gMano.add(t.mesh, t.prima); }
    // stato animato: punta di ogni dito, centro della mano
    this.dita = [null]; for (let d = 1; d < 5; d++) this.dita.push({ p: V(6 + d * 2, 2, -1.5), v: V(6 + d * 2, 2, -1.5), barre: 0, barreV: 0, attivo: 0, attivoV: 0, lato: 0 });
    this.palmo = { p: V(8, 0.2, -4.8), v: V(8, 0.2, -4.8) };
  }
  segni() {
    this.g = new T.Group(); this.radice.add(this.g);
    this.bolli = [null]; this.barre = [null]; this.anelli = [];
    for (let d = 1; d < 5; d++) {
      const e = etichetta(String(d), { sfondo: COLORI[d], bordo: '#10241f' }); e.visible = false; this.g.add(e); this.bolli.push(e);
      const b = new T.Mesh(new T.CapsuleGeometry(0.5, 1, 6, 14), new T.MeshStandardMaterial({ color: COLORI[d], roughness: 0.5, transparent: true, opacity: 0.9 })); b.rotation.x = Math.PI / 2; b.visible = false; this.g.add(b); this.barre.push(b);
    }
    for (let i = 0; i < 6; i++) { const m = new T.Mesh(new T.RingGeometry(0.4, 0.58, 28), new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.85, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 4; this.g.add(m); this.anelli.push(m); }
    this.vuote = [null]; this.mute = [null];
    for (let c = 1; c <= 6; c++) {
      const o = etichetta('0', { bordo: '#eef4ee', sfondo: '#12382f', colore: '#eef4ee', font: 74 }), x = etichetta('×', { colore: '#ffb3a3', font: 120 });
      for (const q of [o, x]) { q.scale.setScalar(0.72); q.position.set(-1.15, 0.5, cz(c, 0)); q.visible = false; this.g.add(q); } this.vuote.push(o); this.mute.push(x);
    }
  }
  /* s = {dita:[,{f,a,b}..], pos, vuote:[corde], mute:[corde], prossime:[{s,f,d}]} */
  mostra(s) {
    this.stato = s; this.sporco = true;
    const usa = []; let zm = 0, nz = 0;
    for (let d = 1; d < 5; d++) if (s.dita[d]) {
      const o = s.dita[d], x = premiX(o.f), D = this.dita[d], bar = o.a !== o.b;
      const z = bar ? cz(o.a, x) + 0.15 : cz(o.a, x); D.v.set(x, bar ? 0.72 : 0.7, z); D.barreV = bar ? (o.a - o.b > 2 ? 1 : 0.5) : 0; D.attivoV = 1; D.o = o; usa.push([d, x]); zm += bar ? 0 : z; nz++;
    }
    const off = [0, -2.9, -0.95, 0.95, 2.7]; let px;
    const p = Math.max(1, s.pos), larg = (tx(p + 3) - tx(p - 1)) / 4;
    const base = premiX(p) + larg * 1.35;
    if (usa.length) { px = usa.reduce((a, [d, x]) => a + x - off[d] * (larg / 1.9) * 0.9, 0) / usa.length; px = px * 0.6 + base * 0.4; } else px = base;
    zm = nz ? zm / nz : -0.5; const bar1 = s.dita[1] && s.dita[1].a - s.dita[1].b > 2;
    this.palmo.v.set(px, bar1 ? -0.9 : 0.1, -5.1 + 0.42 * (zm + 1.8) - (bar1 ? 0.5 : 0));
    for (let d = 1; d < 5; d++) if (!s.dita[d]) {
      const D = this.dita[d], px2 = px + off[d] * Math.max(0.85, larg / 2.1); D.v.set(px2, 2.1 + (d === 4 ? 0.3 : 0), Math.min(zm - 0.2, 0.6) - 0.5); D.barreV = 0; D.attivoV = 0; D.o = null;
      // un dito libero non può incrociare i vicini
      for (let e = d - 1; e > 0; e--) if (s.dita[e]) { D.v.x = Math.max(D.v.x, premiX(s.dita[e].f) + 1.5 * (d - e)); break; }
      for (let e = d + 1; e < 5; e++) if (s.dita[e]) { D.v.x = Math.min(D.v.x, premiX(s.dita[e].f) - 1.5 * (e - d)); break; }
    }
    // dita sullo stesso tasto: affiancate, non sovrapposte
    for (let f = 1; f < 25; f++) { const g = usa.filter(([d]) => s.dita[d].f === f && s.dita[d].a === s.dita[d].b); if (g.length > 1) { const amp = Math.min(0.55, (tx(f) - tx(f - 1)) * 0.19); g.forEach(([d], i) => { this.dita[d].v.x += (i - (g.length - 1)) * amp + amp * 0.35; }); } }
    for (let c = 1; c <= 6; c++) { this.vuote[c].visible = (s.vuote || []).includes(c); this.mute[c].visible = (s.mute || []).includes(c); }
    this.anelli.forEach((m, i) => { const n = (s.prossime || [])[i]; m.visible = !!n; if (n) { const x = premiX(n.f); m.position.set(x, 0.3, cz(n.s, x)); m.material.color.set(COLORI[n.d] || '#fff'); } });
    this.cxV = px;
  }
  pizzica(corde) { for (const c of corde) this.vibra[c] = 1; this.sporco = true; }
  impostaVista(n, subito) {
    const v = { occhi: { th: -0.1, ph: 0.72, z: 1 }, sopra: { th: 0, ph: 0.02, z: 1 }, fronte: { th: Math.PI, ph: 0.5, z: 1 } }[n];
    this.nomeVista = n; this.voluta = { ...v }; if (subito) this.vista = { ...v }; this.sporco = true;
  }
  gesti() {
    const c = this.canvas, pt = new Map(); let d0 = 0, z0 = 1;
    c.addEventListener('pointerdown', e => { pt.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); if (pt.size === 2) { const [a, b] = [...pt.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = this.voluta.z; } });
    c.addEventListener('pointermove', e => {
      const p = pt.get(e.pointerId); if (!p) return;
      if (pt.size === 1) { const q = this.voluta; q.th -= (e.clientX - p[0]) * 0.007; q.ph = Math.min(1.45, Math.max(0.02, q.ph - (e.clientY - p[1]) * 0.006)); }
      pt.set(e.pointerId, [e.clientX, e.clientY]);
      if (pt.size === 2) { const [a, b] = [...pt.values()]; this.voluta.z = Math.min(2.6, Math.max(0.5, z0 * d0 / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])))); }
      this.sporco = true;
    });
    const via = e => pt.delete(e.pointerId); c.addEventListener('pointerup', via); c.addEventListener('pointercancel', via);
    c.addEventListener('wheel', e => { e.preventDefault(); this.voluta.z = Math.min(2.6, Math.max(0.5, this.voluta.z * (1 + e.deltaY * 0.001))); this.sporco = true; }, { passive: false });
    c.addEventListener('dblclick', () => this.impostaVista(this.nomeVista));
  }
  misura() { const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; this.r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.sporco = true; }
  // avanza l'animazione; restituisce true se c'era qualcosa da disegnare
  passo(dt) {
    if (!this.sporco) return false;
    dt = Math.min(dt, 0.05); let moto = 0;
    const k = 1 - Math.exp(-dt * 17), kp = 1 - Math.exp(-dt * 11), kc = 1 - Math.exp(-dt * 5);
    for (let d = 1; d < 5; d++) {
      const D = this.dita[d], oriz = Math.hypot(D.v.x - D.p.x, D.v.z - D.p.z);
      D.p.x += (D.v.x - D.p.x) * k; D.p.z += (D.v.z - D.p.z) * k; const yV = D.v.y + Math.min(1.5, oriz * 0.8); D.p.y += (yV - D.p.y) * Math.min(1, k * 1.5);
      D.barre += (D.barreV - D.barre) * k; D.attivo += (D.attivoV - D.attivo) * k; moto += oriz + Math.abs(D.v.y - D.p.y) + Math.abs(D.barreV - D.barre) + Math.abs(D.attivoV - D.attivo);
    }
    this.palmo.p.lerp(this.palmo.v, kp); moto += this.palmo.p.distanceTo(this.palmo.v);
    if (this.cxV != null) { this.cx += (this.cxV - this.cx) * kc; moto += Math.abs(this.cxV - this.cx); }
    for (const q of ['th', 'ph', 'z']) { const e = this.voluta[q] - this.vista[q]; this.vista[q] += e * (1 - Math.exp(-dt * 10)); moto += Math.abs(e); }
    for (let c = 1; c <= 6; c++) {
      const v = this.vibra[c], m = this.corde[c]; this.vibra[c] = v < 0.02 ? 0 : v * Math.exp(-dt * 3.2);
      m.position.z = m.userData.z + (v ? Math.sin(performance.now() * 0.09 + c) * 0.045 * v : 0); m.material.emissiveIntensity = v * 0.9; moto += v;
    }
    this.posaMano(); this.disegna(); this.sporco = moto > 0.02; return true;
  }
  posaMano() {
    const P = this.palmo.p, visibile = this.mano > 0; this.gMano.visible = visibile; this.pelle.opacity = this.mano; this.pelleZ.visible = this.mano < 1;
    const off = [0, -2.9, -0.95, 0.95, 2.7], oy = [0, -0.1, 0.15, 0, -0.45], oz = [0, 0.05, 0, 0, 0.35], lun = [0, 0.96, 1.04, 1, 0.84], gr = [0, 1, 1.02, 0.98, 0.86];
    const giu = V(0.06, -0.52, -0.85).normalize();
    for (let d = 1; d < 5; d++) {
      const D = this.dita[d], b = this.bolli[d], bar = this.barre[d], o = D.o;
      b.visible = !!o; bar.visible = !!o && o.a !== o.b && this.mano < 1;
      const T0 = D.p;
      if (o) { const zb = o.a !== o.b ? cz(o.a, D.v.x) - 0.15 : null; b.position.set(T0.x, T0.y + 0.5, zb ?? T0.z); b.scale.setScalar(this.mano > 0 ? 0.95 : 1.05); }
      if (bar.visible) { const x = premiX(o.f), z1 = cz(o.a, x), z2 = cz(o.b, x); bar.position.set(x, 0.32, (z1 + z2) / 2); bar.scale.set(0.75, z1 - z2, 0.5); bar.scale.y = (z1 - z2) / 1.6 + 0.3; }
      if (!visibile) continue;
      const M = V(P.x + off[d], P.y + oy[d], P.z + oz[d]), l1 = 4.1 * lun[d], l2 = 2.5 * lun[d], l3 = 1.95 * lun[d], B = D.barre;
      const lateral = (M.x - T0.x) * 0.1;
      let dir = V(lateral, 0.93, -0.42).lerp(V(lateral, 0.05, -1), B).normalize(), DIP = T0.clone().addScaledVector(dir, l3);
      const max = l1 + l2 - 0.15;
      for (let i = 0; i < 8 && DIP.distanceTo(M) > max; i++) { dir.lerp(M.clone().sub(T0).normalize(), 0.25).normalize(); DIP = T0.clone().addScaledVector(dir, l3); }
      const asse = DIP.clone().sub(M), dist = asse.length(); asse.normalize();
      const dc = Math.min(max, Math.max(Math.abs(l1 - l2) + 0.1, dist)), a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * (1 - 0.8 * B);
      const su = V(0, 1, -0.25).addScaledVector(asse, -V(0, 1, -0.25).dot(asse)).normalize();
      const PIP = M.clone().addScaledVector(asse, a * dist / dc).addScaledVector(su, h);
      const curva = new T.CatmullRomCurve3([M.clone().addScaledVector(giu, 2.2), M, M.clone().lerp(PIP, .55), PIP, PIP.clone().lerp(DIP, .55), DIP, T0], false, 'centripetal');
      const N = 26, cap = 6, c = [], colore = new T.Color(COLORI[d]), rr = u => (u < .5 ? 1.02 - u * .3 : .87 - (u - .5) * .42) * gr[d] * 0.92, fineDir = curva.getTangent(1);
      for (let i = 0; i < N; i++) {
        let p, r;
        if (i < N - cap) { const u = i / (N - cap); p = curva.getPoint(u); r = rr(u); const nocca = Math.exp(-Math.pow((u - .5) * 14, 2)) * .05; r += nocca; }
        else { const q = (i - (N - cap)) / (cap - 1) * Math.PI / 2, R = rr(1); p = T0.clone().addScaledVector(fineDir, Math.sin(q) * R * 0.75); r = Math.max(0.01, Math.cos(q) * R); }
        const u = i / N, tinta = T.MathUtils.smoothstep(u, 0.66, 0.8) * D.attivo;
        c.push({ p, r: r * 0.95, rx: r, c: PELLE.clone().lerp(colore, tinta * 0.85) });
      }
      this.tubi[d - 1].posa(c);
    }
    if (!visibile) return;
    // pollice: sta dietro al manico, opposto al medio
    const po = new T.CatmullRomCurve3([P.clone().add(V(-1.6, -4, -4.6)), P.clone().add(V(-2.6, -4.3, -2.2)), V(P.x - 2.4, -4.3, -2.6), V(P.x - 1.7, -3.35, 0.2)], false, 'centripetal'), cp = [];
    for (let i = 0; i < 26; i++) { const u = Math.min(1, i / 20), q = i > 20 ? (i - 20) / 5 * Math.PI / 2 : 0, r = (1.35 - u * .4); const p = po.getPoint(u); if (i > 20) p.addScaledVector(po.getTangent(1), Math.sin(q) * r * .8); cp.push({ p, r: Math.max(.01, r * Math.cos(q)) * .85, rx: Math.max(.01, r * Math.cos(q)), c: PELLE }); }
    this.tubi[4].posa(cp);
    // palmo, polso, avambraccio
    const pal = []; const S = [[-1.0, .01, .01], [-.8, 2.6, .75], [-.3, 3.5, 1.05], [.6, 3.95, 1.25], [2, 4.1, 1.5], [4, 4, 1.75], [6, 3.6, 1.8], [7.8, 3.0, 1.7], [9.5, 2.75, 1.7], [13, 3.1, 2], [20, 3.9, 2.8], [34, 4.6, 3.8]];
    for (let i = 0; i < 18; i++) { const u = i / 17 * (S.length - 1), j = Math.min(S.length - 2, Math.floor(u)), t = u - j, g = q => S[j][q] + (S[j + 1][q] - S[j][q]) * t; const s = g(0); pal.push({ p: P.clone().add(V(0.05 + s * .07, -.25, 0)).addScaledVector(giu, s), rx: g(1), r: g(2), c: PELLE }); }
    this.tubi[5].posa(pal);
  }
  disegna() {
    const sp = this.mancino ? -1 : 1; this.radice.scale.x = sp;
    const v = this.vista, a = this.cam.aspect, tg = Math.tan(this.cam.fov * Math.PI / 360);
    const largo = 16.5, alto = 12.5; const d = Math.max(largo / (2 * tg * a), alto / (2 * tg)) * v.z;
    const cx = (this.cx + (a > 1.6 ? 1 : 0)) * sp, cz0 = -2.7, th = v.th * sp;
    this.cam.position.set(cx + d * Math.sin(v.ph) * Math.sin(th), d * Math.cos(v.ph), cz0 + d * Math.sin(v.ph) * Math.cos(th)); this.cam.lookAt(cx, 0.3, cz0);
    this.luce.position.set(cx - 7, 22, 9); this.luce.target.position.set(cx, 0, 0);
    this.r.render(this.s, this.cam);
  }
}
