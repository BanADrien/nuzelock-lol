/* Carte 3D de la run, commune aux trois maquettes : relief, chemin des rangs, volcan anime.
   Chaque direction change la palette, la camera et le rendu via les options. */
import * as THREE from '../../interface/lib/three.module.js';

export const RANGS = ['Fer', 'Bronze', 'Argent', 'Or', 'Platine', 'Emeraude', 'Diamant', 'Maitre', 'Grand Maitre', 'Challenger'];
export const COULEURS_RANGS = ['#7a7570', '#a8673f', '#b9c3cc', '#e2b23f', '#4fb6ab', '#2fa86e', '#7a93f2', '#b462d8', '#d9473f', '#f4d98a'];
const DIVISIONS = ['IV', 'III', 'II', 'I'];

// Position des jalons sur le chemin (0 = depart, 1 = cratere)
export function tRang(i) { return 0.04 + i * 0.1; }

export function progression(r) {
  const i = Math.max(0, RANGS.indexOf(r.palier));
  let f = 0;
  if (i <= 6) f = (Math.max(0, DIVISIONS.indexOf(r.division)) + Math.min(99, r.lp || 0) / 100) / 4;
  else if (i < 9) f = Math.min(0.95, (r.lp || 0) / 600);
  return Math.min(0.97, tRang(i) + 0.1 * f);
}

export function texteRang(r) {
  return r.palier + (RANGS.indexOf(r.palier) <= 6 && r.division ? ' ' + r.division : '');
}

/* --- Relief ------------------------------------------------------------------ */

const LARG = 132, PROF = 160, CENTRE_Z = -28;
const V = { x: 2, z: -80 };          // volcan
const CONTROLE = [[-4, 44], [9, 33], [-6, 22], [-15, 10], [2, 0], [14, -10], [4, -22], [-12, -32], [-8, -46], [8, -54], [12, -64], [6, -70]];
const COULEE = [[8, -79], [15, -75], [22, -70], [30, -67], [39, -64], [48, -63]];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lisse = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function hash(i, j) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function bruit(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, z) {
  let s = 0, amp = 0.5, f = 1;
  for (let o = 0; o < 4; o++) { s += amp * bruit(x * f + o * 17.3, z * f - o * 9.1); f *= 2.03; amp *= 0.5; }
  return s / 0.9375;
}
const avancee = (z) => clamp((48 - z) / 128, 0, 1);

function altitudeBrute(x, z) {
  const p = avancee(z);
  let h = (fbm(x * 0.045, z * 0.045) - 0.45) * (3 + 7 * p) + p * 4;
  h += lisse(18, 60, Math.abs(x)) * (5 + 12 * fbm(x * 0.08 + 40, z * 0.08)) * (0.5 + p);
  const d = Math.hypot(x - V.x, z - V.z);
  if (d < 40) h += 34 * Math.pow(1 - d / 40, 1.35) - 11 * (1 - lisse(0, 7.5, d));
  return h;
}

// Chemin echantillonne
const courbe = new THREE.CatmullRomCurve3(CONTROLE.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const N = 260;
const PTS = courbe.getSpacedPoints(N - 1);
let ALT = PTS.map((p) => altitudeBrute(p.x, p.z));
for (let passe = 0; passe < 3; passe++) {
  ALT = ALT.map((_, i) => { let s = 0, n = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < N) { s += ALT[j]; n++; } } return s / n; });
}
function altChemin(t) {
  const s = clamp(t, 0, 1) * (N - 1), i = Math.min(N - 2, Math.floor(s));
  return ALT[i] + (ALT[i + 1] - ALT[i]) * (s - i);
}
function distChemin(x, z) {
  let meilleur = Infinity, tm = 0;
  for (let i = 0; i < N - 1; i++) {
    const a = PTS[i], b = PTS[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const u = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
    const ex = a.x + dx * u - x, ez = a.z + dz * u - z;
    const d2 = ex * ex + ez * ez;
    if (d2 < meilleur) { meilleur = d2; tm = (i + u) / (N - 1); }
  }
  return { d: Math.sqrt(meilleur), t: tm };
}
function altitude(x, z) {
  const brute = altitudeBrute(x, z);
  const { d, t } = distChemin(x, z);
  const k = 1 - lisse(1.4, 5, d);
  return brute + (altChemin(t) - 0.2 - brute) * k;
}
function pointChemin(t) {
  const s = clamp(t, 0, 1) * (N - 1), i = Math.min(N - 2, Math.floor(s)), f = s - i;
  const p = PTS[i].clone().lerp(PTS[i + 1], f);
  const dir = PTS[i + 1].clone().sub(PTS[i]).normalize();
  p.y = altChemin(t) - 0.2;
  return { p, dir, perp: new THREE.Vector3(-dir.z, 0, dir.x) };
}

// Ruban qui suit le sol (chemin, coulee de lave)
function ruban(points, largeur, decalage, couleurs) {
  const pos = [], uv = [], col = [], idx = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    const px = -dz / l * largeur / 2, pz = dx / l * largeur / 2;
    for (const s of [-1, 1]) {
      const x = points[i].x + px * s, z = points[i].z + pz * s;
      pos.push(x, altitude(x, z) + decalage, z);
      uv.push((s + 1) / 2, i / (n - 1));
      if (couleurs) { const c = couleurs(i / (n - 1)); col.push(c.r, c.g, c.b); }
    }
    if (i < n - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (couleurs) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const LAVE_VERTEX = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const LAVE_FRAGMENT = `
uniform float uTemps; uniform vec2 uEchelle; uniform float uVitesse; uniform float uTourne;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  vec2 q = vUv - 0.5;
  float a = uTourne * uTemps * 0.05;
  q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q + 0.5;
  vec2 p = q * uEchelle; p.y -= uTemps * uVitesse;
  float v = n(p) * 0.55 + n(p * 2.3 + 7.0 + uTemps * 0.07) * 0.3 + n(p * 5.1 - uTemps * 0.11) * 0.15;
  v = smoothstep(0.28, 0.82, v);
  vec3 c = mix(vec3(0.30, 0.03, 0.01), vec3(1.0, 0.40, 0.05), v);
  c = mix(c, vec3(1.0, 0.85, 0.42), smoothstep(0.78, 1.0, v));
  gl_FragColor = vec4(c, 1.0);
}`;

function textureDouce() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* --- Carte -------------------------------------------------------------------
   hote : element qui recoit le canvas ; calque : element des etiquettes (au-dessus)
   donnees : { rang, evenements } ; o : options de la direction */
export function creerCarte(hote, calque, donnees, o) {
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tIci = progression(donnees.rang);

  const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  rendu.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  rendu.setClearColor(0x000000, 0);
  hote.appendChild(rendu.domElement);
  rendu.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  if (o.brouillard) scene.fog = new THREE.Fog(o.brouillard.couleur, o.brouillard.pres, o.brouillard.loin);

  // Sol : degrade de verdoyant (depart) a volcanique (fin)
  const geo = new THREE.PlaneGeometry(LARG, PROF, o.segments[0], o.segments[1]);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, CENTRE_Z);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, altitude(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const stops = o.sol.map((c) => new THREE.Color(c));
  const roche = new THREE.Color(o.roche), braise = new THREE.Color(o.braise);
  const nor = geo.attributes.normal, cols = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const s = avancee(z) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(s));
    c.copy(stops[k]).lerp(stops[k + 1], s - k);
    c.lerp(roche, lisse(0.22, 0.6, 1 - nor.getY(i)) * 0.65);
    const dV = Math.hypot(x - V.x, z - V.z);
    c.lerp(braise, (1 - lisse(5, 11, dV)) * 0.75);
    c.multiplyScalar(0.9 + 0.2 * hash(Math.round(x * 3), Math.round(z * 3)));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const matSol = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: !!o.facettes });
  if (o.contours) {
    matSol.onBeforeCompile = (sh) => {
      sh.uniforms.couleurContour = { value: new THREE.Color(o.contours.couleur) };
      sh.uniforms.pasContour = { value: o.contours.pas };
      sh.vertexShader = 'varying float vAlt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAlt = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'varying float vAlt;\nuniform vec3 couleurContour;\nuniform float pasContour;\n' + sh.fragmentShader.replace('#include <dithering_fragment>',
        'float fc = vAlt / pasContour; float wc = fwidth(fc);\n' +
        'float lc = 1.0 - smoothstep(0.0, wc * 1.3, abs(fract(fc - 0.5) - 0.5));\n' +
        'gl_FragColor.rgb = mix(gl_FragColor.rgb, couleurContour, lc * ' + (o.contours.force || 0.5).toFixed(2) + ');\n#include <dithering_fragment>');
    };
  }
  scene.add(new THREE.Mesh(geo, matSol));

  // Socle : flancs du diorama
  if (o.socle) {
    const sx = o.segments[0] + 1, sz = o.segments[1] + 1, bord = [];
    for (let i = 0; i < sx; i++) bord.push(i);
    for (let j = 1; j < sz; j++) bord.push(j * sx + sx - 1);
    for (let i = sx - 2; i >= 0; i--) bord.push((sz - 1) * sx + i);
    for (let j = sz - 2; j > 0; j--) bord.push(j * sx);
    bord.push(0);
    const p2 = [], id2 = [];
    bord.forEach((v, k) => { p2.push(pos.getX(v), pos.getY(v), pos.getZ(v), pos.getX(v), o.socle.bas, pos.getZ(v)); if (k < bord.length - 1) { const a = k * 2; id2.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
    g2.setIndex(id2); g2.computeVertexNormals();
    scene.add(new THREE.Mesh(g2, new THREE.MeshLambertMaterial({ color: o.socle.couleur, side: THREE.DoubleSide })));
  }

  // Chemin : la partie deja parcourue est plus claire
  const cParcouru = new THREE.Color(o.chemin.parcouru), cAvenir = new THREE.Color(o.chemin.avenir), cTmp = new THREE.Color();
  const geoChemin = ruban(PTS, o.chemin.largeur || 1.6, 0.14, (t) => {
    if (t <= tIci) return cTmp.copy(cParcouru);
    return cTmp.copy(cAvenir).lerp(braise, lisse(0.82, 1, t) * 0.8);
  });
  scene.add(new THREE.Mesh(geoChemin, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));

  // Lave : cratere + coulee
  const uLave = { uTemps: { value: 0 }, uEchelle: { value: new THREE.Vector2(6, 6) }, uVitesse: { value: 0.12 }, uTourne: { value: 1 } };
  const matCratere = new THREE.ShaderMaterial({ uniforms: uLave, vertexShader: LAVE_VERTEX, fragmentShader: LAVE_FRAGMENT, fog: false });
  const cratere = new THREE.Mesh(new THREE.CircleGeometry(5.6, 28), matCratere);
  cratere.rotation.x = -Math.PI / 2;
  const yLave = altitudeBrute(V.x, V.z) + 1.1;
  cratere.position.set(V.x, yLave, V.z);
  scene.add(cratere);
  const uCoulee = { uTemps: uLave.uTemps, uEchelle: { value: new THREE.Vector2(2, 18) }, uVitesse: { value: -0.35 }, uTourne: { value: 0 } };
  const ptsCoulee = new THREE.CatmullRomCurve3(COULEE.map(([x, z]) => new THREE.Vector3(x, 0, z))).getSpacedPoints(60);
  scene.add(new THREE.Mesh(ruban(ptsCoulee, 1.6, 0.18), new THREE.ShaderMaterial({ uniforms: uCoulee, vertexShader: LAVE_VERTEX, fragmentShader: LAVE_FRAGMENT, fog: false, polygonOffset: true, polygonOffsetFactor: -3 })));

  // Lumieres
  scene.add(new THREE.HemisphereLight(o.lumiere.ciel, o.lumiere.sol, o.lumiere.hemi));
  const soleil = new THREE.DirectionalLight(o.lumiere.soleil, o.lumiere.intensite);
  soleil.position.set(-60, 90, 50);
  scene.add(soleil);
  const lumLave = new THREE.PointLight(0xff6a20, o.lumiere.lave || 900, 70, 1.7);
  lumLave.position.set(V.x, yLave + 5, V.z);
  scene.add(lumLave);

  // Fumee et braises au-dessus du cratere
  const tex = textureDouce();
  const fumees = [];
  for (let i = 0; i < 34; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: o.fumee, transparent: true, depthWrite: false, opacity: 0 }));
    s.userData = { age: Math.random(), vie: 0.8 + Math.random() * 0.5, dx: (Math.random() - 0.5) * 3, dz: (Math.random() - 0.5) * 3 };
    scene.add(s); fumees.push(s);
  }
  const NB_BRAISES = 140;
  const braisesPos = new Float32Array(NB_BRAISES * 3), braisesVit = [];
  for (let i = 0; i < NB_BRAISES; i++) { braisesVit.push(Math.random()); }
  const geoBraises = new THREE.BufferGeometry();
  geoBraises.setAttribute('position', new THREE.BufferAttribute(braisesPos, 3));
  const braises = new THREE.Points(geoBraises, new THREE.PointsMaterial({ color: 0xffa040, size: o.tailleBraises || 0.35, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(braises);

  // Jalons des rangs, reperes de la run, position actuelle
  const etiquettes = [];
  function etiquette(classe, texte, v) {
    const e = document.createElement('div');
    e.className = classe;
    const s = document.createElement('span'); s.textContent = texte; e.appendChild(s);
    calque.appendChild(e);
    etiquettes.push({ e, v });
    return e;
  }
  const geoPilier = new THREE.CylinderGeometry(0.26, 0.42, 2.6, 6).translate(0, 1.3, 0);
  const geoFanion = new THREE.PlaneGeometry(1.4, 0.85).translate(0.7, 2.15, 0);
  const matPilier = new THREE.MeshLambertMaterial({ color: o.pilier });
  const rangIci = RANGS.indexOf(donnees.rang.palier);
  RANGS.forEach((nom, i) => {
    const { p, perp } = pointChemin(tRang(i));
    const cote = i % 2 ? 1 : -1;
    const x = p.x + perp.x * 2.6 * cote, z = p.z + perp.z * 2.6 * cote;
    const g = new THREE.Group();
    g.position.set(x, altitude(x, z) - 0.1, z);
    g.add(new THREE.Mesh(geoPilier, matPilier));
    const f = new THREE.Mesh(geoFanion, new THREE.MeshLambertMaterial({ color: COULEURS_RANGS[i], side: THREE.DoubleSide, emissive: COULEURS_RANGS[i], emissiveIntensity: i <= rangIci ? 0.25 : 0 }));
    f.rotation.y = Math.random() * Math.PI;
    g.add(f);
    scene.add(g);
    etiquette('jalon' + (i < rangIci ? ' atteint' : '') + (i === rangIci ? ' actuel' : ''), nom, g.position.clone().add(new THREE.Vector3(0, 3.4, 0)));
  });

  const vus = {};
  const geoCristal = new THREE.OctahedronGeometry(0.6, 0);
  const geoStele = new THREE.BoxGeometry(0.9, 1.3, 0.3).translate(0, 0.65, 0);
  const geoSocleStele = new THREE.BoxGeometry(1.2, 0.2, 0.5).translate(0, 0.1, 0);
  const matCapture = new THREE.MeshLambertMaterial({ color: o.capture, emissive: o.capture, emissiveIntensity: 0.35, flatShading: true });
  const matMort = new THREE.MeshLambertMaterial({ color: o.mort });
  const cristaux = [];
  donnees.evenements.forEach((ev, k) => {
    let t = progression(ev.rang);
    const cle = Math.round(t * 200);
    vus[cle] = (vus[cle] || 0) + 1;
    t += (vus[cle] - 1) * 0.012;
    const { p, perp } = pointChemin(t);
    const cote = k % 2 ? -1 : 1;
    const x = p.x + perp.x * 1.8 * cote, z = p.z + perp.z * 1.8 * cote;
    const y = altitude(x, z);
    let haut;
    if (ev.type === 'mort') {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geoSocleStele, matMort), new THREE.Mesh(geoStele, matMort));
      g.position.set(x, y - 0.05, z);
      g.lookAt(p.x, y, p.z);
      scene.add(g);
      haut = 2.1;
    } else {
      const m = new THREE.Mesh(geoCristal, matCapture);
      m.position.set(x, y + 1.1, z);
      scene.add(m); cristaux.push(m);
      haut = 2.4;
    }
    etiquette('repere ' + ev.type, ev.nom, new THREE.Vector3(x, y + haut, z));
  });

  const ici = pointChemin(tIci);
  const pion = new THREE.Group();
  const matIci = new THREE.MeshLambertMaterial({ color: o.ici, emissive: o.ici, emissiveIntensity: 0.6 });
  const anneau = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.13, 6, 28), matIci);
  anneau.rotation.x = Math.PI / 2;
  anneau.position.y = 0.25;
  const fleche = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 8), matIci);
  fleche.rotation.x = Math.PI;
  pion.add(anneau, fleche);
  pion.position.copy(ici.p);
  scene.add(pion);
  const lumIci = new THREE.PointLight(o.ici, 60, 14, 1.6);
  lumIci.position.set(ici.p.x, ici.p.y + 3, ici.p.z);
  scene.add(lumIci);
  etiquette('ici', o.texteIci || texteRang(donnees.rang), ici.p.clone().add(new THREE.Vector3(0, 4.6, 0)));

  // Camera
  let camera;
  if (o.camera === 'iso') camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1200);
  else camera = new THREE.PerspectiveCamera(o.fov || 35, 1, 0.5, 900);
  const cible = new THREE.Vector3();
  const sommet = new THREE.Vector3(V.x, yLave + 2, V.z);
  let largeur = 1, hauteur = 1;
  function placerCamera(temps) {
    const vague = calme ? 0 : 1;
    if (o.camera === 'iso') {
      const az = Math.PI / 4 + 0.05 * Math.sin(temps * 0.06) * vague;
      cible.set(0, 8, -28);
      camera.position.set(cible.x + Math.sin(az) * 420, cible.y + 360, cible.z + Math.cos(az) * 420);
      const hv = o.vueIso || 150, ratio = largeur / hauteur;
      camera.left = -hv * ratio / 2; camera.right = hv * ratio / 2; camera.top = hv / 2; camera.bottom = -hv / 2;
      camera.updateProjectionMatrix();
      camera.lookAt(cible);
    } else if (o.camera === 'suivi') {
      // Arrivee : la camera remonte le chemin du depart jusqu'au rang actuel
      const duree = calme ? 0 : 5;
      const a = duree ? lisse(0, 1, temps / duree) : 1;
      const t = tIci * a;
      const pc = pointChemin(t);
      const devant = pointChemin(Math.min(1, t + 0.13)).p;
      const pos = pc.p.clone().addScaledVector(pc.dir, -15).addScaledVector(pc.perp, 5 + Math.sin(temps * 0.15) * 1.5 * vague);
      pos.y = Math.max(pc.p.y, altitude(pos.x, pos.z)) + 9;
      camera.position.copy(pos);
      cible.copy(devant).lerp(sommet, 0.3);
      camera.lookAt(cible);
    } else {
      cible.set(0, 6, -30);
      const az = 0.1 * Math.sin(temps * 0.05) * vague, el = o.elevation || 0.8, r = o.distance || 205;
      camera.position.set(cible.x + Math.sin(az) * Math.cos(el) * r, cible.y + Math.sin(el) * r, cible.z + Math.cos(az) * Math.cos(el) * r);
      camera.lookAt(cible);
    }
  }

  function redimensionner() {
    largeur = Math.max(1, hote.clientWidth); hauteur = Math.max(1, hote.clientHeight);
    rendu.setSize(largeur, hauteur, false);
    rendu.domElement.style.width = '100%'; rendu.domElement.style.height = '100%';
    if (camera.isPerspectiveCamera) { camera.aspect = largeur / hauteur; camera.updateProjectionMatrix(); }
  }
  const ro = new ResizeObserver(redimensionner);
  ro.observe(hote);
  redimensionner();

  // Boucle
  const v = new THREE.Vector3();
  const vitesse = calme ? 0.25 : 1;
  let temps = 0, avant = performance.now(), arret = false;
  function image(maintenant) {
    if (arret) return;
    requestAnimationFrame(image);
    const dt = Math.min(0.05, (maintenant - avant) / 1000);
    avant = maintenant;
    temps += dt;
    const tl = temps * vitesse;
    uLave.uTemps.value = tl;
    lumLave.intensity = (o.lumiere.lave || 900) * (0.85 + 0.15 * Math.sin(tl * 7.3) * Math.sin(tl * 3.1));
    fumees.forEach((s) => {
      const d = s.userData;
      d.age += dt * vitesse / (d.vie * 9);
      if (d.age > 1) { d.age = 0; d.dx = (Math.random() - 0.5) * 3; d.dz = (Math.random() - 0.5) * 3; }
      const a = d.age;
      s.position.set(V.x + d.dx + a * 14, yLave + 1 + a * 26, V.z + d.dz + a * 5);
      const e = 3 + a * 13;
      s.scale.set(e, e, 1);
      s.material.opacity = Math.sin(Math.PI * a) * (o.opaciteFumee || 0.45);
    });
    for (let i = 0; i < NB_BRAISES; i++) {
      braisesVit[i] += dt * vitesse * 0.12;
      if (braisesVit[i] > 1) braisesVit[i] -= 1;
      const a = braisesVit[i], ang = i * 2.399;
      braisesPos[i * 3] = V.x + Math.cos(ang) * (1 + a * 6) + a * 8;
      braisesPos[i * 3 + 1] = yLave + a * 22;
      braisesPos[i * 3 + 2] = V.z + Math.sin(ang) * (1 + a * 6);
    }
    geoBraises.attributes.position.needsUpdate = true;
    cristaux.forEach((m, i) => { m.rotation.y = tl * 0.6 + i; });
    fleche.position.y = 2.6 + (calme ? 0 : Math.sin(temps * 2.2) * 0.35);
    placerCamera(temps);
    rendu.render(scene, camera);
    for (const { e, v: p } of etiquettes) {
      v.copy(p).project(camera);
      const visible = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 &&
        (!o.masquerAuDela || camera.position.distanceTo(p) < o.masquerAuDela);
      e.style.visibility = visible ? 'visible' : 'hidden';
      e.style.transform = 'translate(' + ((v.x + 1) / 2 * largeur).toFixed(1) + 'px,' + ((1 - v.y) / 2 * hauteur).toFixed(1) + 'px)';
    }
  }
  requestAnimationFrame(image);

  return {
    tIci,
    arreter() { arret = true; ro.disconnect(); rendu.dispose(); }
  };
}
