/* Carte de la run : un chemin a flanc de montagne vu de cote, en 3D (premier plan, flanc, chaines du fond, ciel). Un bonhomme baton (tete = icone du joueur)
   la gravit, une partie = un pas de 3 unites. Steles toutes les 5 parties, cristaux pour les captures,
   tombes pour les morts. Le decor depend du rang (chaleur 0 = prairie, 1 = volcan en eruption).
   Module ES : expose window.CarteRun = { creer(conteneur, calque) }. */
import * as THREE from '/lib/three.module.js';
import { creerCoffre } from './coffre3d.js';

const PAS = 3;               // distance entre deux parties
const LEVE = 0.03;           // le sentier epouse la corniche (a peine au-dessus, pour ne pas scintiller)
const reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Hauteur du chemin : monte toujours, avec des ondulations
function hauteur(x) { return x * 0.32 + Math.sin(x * 0.09) * 2.2 + Math.sin(x * 0.031) * 3; }
function pente(x) { return (hauteur(x + 0.5) - hauteur(x - 0.5)); }
// Trace du sentier en profondeur : il serpente en lacets doux sur la corniche, et sa largeur varie
function zc(x) { return Math.sin(x * 0.12) * 1.3 + Math.sin(x * 0.047 + 1.3) * 0.8; }
function largeur(x) { return 1.35 + Math.sin(x * 0.27) * 0.17 + Math.sin(x * 0.71 + 2) * 0.09; }

// Alea reproductible : le decor ne change pas d'une ouverture a l'autre
function alea(graine) {
  let s = graine % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/* Palette selon la chaleur : prairie (Iron) -> roche seche -> cendres -> volcan (Challenger) */
const ETAPES = [
  { c: 0.00, sol: '#5d9442', terre: '#5b4632', loin: '#86b27a', tresLoin: '#a9c9b4', haut: '#7fb6e2', horizon: '#e4f0ea', baton: '#1c1512', soleil: '#fff3d6' },
  { c: 0.35, sol: '#8f9548', terre: '#6a4c34', loin: '#a8a46e', tresLoin: '#c6b996', haut: '#9fb2c8', horizon: '#f0d9a8', baton: '#1c1512', soleil: '#ffe2b0' },
  { c: 0.60, sol: '#76583f', terre: '#4f3628', loin: '#8a6450', tresLoin: '#a8765c', haut: '#5a3a36', horizon: '#d98a55', baton: '#f2e9dc', soleil: '#ffc18a' },
  { c: 0.82, sol: '#3f2d27', terre: '#2a1d19', loin: '#53352d', tresLoin: '#6e3a2a', haut: '#2d1715', horizon: '#c4532a', baton: '#f2e9dc', soleil: '#ff9a5a' },
  { c: 1.00, sol: '#2a1c19', terre: '#1a110f', loin: '#3a221d', tresLoin: '#5a2418', haut: '#1a0a09', horizon: '#ff5a1f', baton: '#f2e9dc', soleil: '#ff7a3a' }
];
function couleurs(chaleur, etapes) {
  const E = etapes || ETAPES;
  let a = E[0], b = E[E.length - 1];
  for (let i = 0; i < E.length - 1; i++) {
    if (chaleur >= E[i].c && chaleur <= E[i + 1].c) { a = E[i]; b = E[i + 1]; break; }
  }
  const t = b.c === a.c ? 0 : (chaleur - a.c) / (b.c - a.c);
  const sortie = {};
  Object.keys(a).forEach((k) => { if (k !== 'c') sortie[k] = new THREE.Color(a[k]).lerp(new THREE.Color(b[k]), t); });
  return sortie;
}
function css(c) { return '#' + c.getHexString(); }

/* Texture de la tete : icone de profil dans un cercle cercle d'or, ou tete par defaut */
function texteTete(image) {
  const t = 128, cv = document.createElement('canvas');
  cv.width = cv.height = t;
  const g = cv.getContext('2d');
  g.beginPath(); g.arc(t / 2, t / 2, t / 2 - 6, 0, Math.PI * 2); g.closePath();
  g.fillStyle = '#3a2e28'; g.fill();
  g.save(); g.clip();
  if (image) g.drawImage(image, 6, 6, t - 12, t - 12);
  else {
    // tete par defaut : un pic enneige stylise
    g.fillStyle = '#a2968c';
    g.beginPath(); g.moveTo(20, 100); g.lineTo(64, 34); g.lineTo(108, 100); g.closePath(); g.fill();
    g.fillStyle = '#f2e9dc';
    g.beginPath(); g.moveTo(50, 55); g.lineTo(64, 34); g.lineTo(78, 55); g.lineTo(70, 50); g.lineTo(64, 58); g.lineTo(57, 50); g.closePath(); g.fill();
  }
  g.restore();
  g.lineWidth = 7; g.strokeStyle = '#f1c04a';
  g.beginPath(); g.arc(t / 2, t / 2, t / 2 - 5, 0, Math.PI * 2); g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* Medaillon de capture : portrait du champion dans un cercle, liseret selon le genre de capture.
   Les initiales s'affichent tant que l'image n'est pas chargee (ou si elle manque). gris : tombe. */
const LISERES = { nouveau: '#49c39a', style: '#5aa9ff', revenant: '#f1c04a', mort: '#8a847e', victoire: '#8fd16a', defaite: '#c8402e' };
function texteMedaillon(m, gris) {
  // 256 px : portrait net meme en grand ; bordure epaisse a la couleur du resultat, cerclee de sombre pour le contraste
  const t = 256, cv = document.createElement('canvas');
  cv.width = cv.height = t;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const liseret = gris ? LISERES.mort : (LISERES[m.genre] || LISERES.nouveau);
  const bord = 30;
  // capture : le champion capture en grand, le champion joue en petit medaillon (en bas a droite)
  let principal = null, petit = null;
  function dessiner(img) {
    if (img !== undefined) principal = img;
    img = principal;
    g.clearRect(0, 0, t, t);
    g.beginPath(); g.arc(t / 2, t / 2, t / 2 - 2, 0, Math.PI * 2); g.fillStyle = '#120d0b'; g.fill();
    g.beginPath(); g.arc(t / 2, t / 2, t / 2 - 8, 0, Math.PI * 2); g.fillStyle = liseret; g.fill();
    g.save();
    g.beginPath(); g.arc(t / 2, t / 2, t / 2 - bord, 0, Math.PI * 2); g.closePath();
    g.fillStyle = '#2a211d'; g.fill(); g.clip();
    if (img) {
      if (gris) g.filter = 'grayscale(1) brightness(.8)';
      g.drawImage(img, bord - 4, bord - 4, t - 2 * bord + 8, t - 2 * bord + 8);
      g.filter = 'none';
    } else {
      g.fillStyle = '#f2e9dc'; g.font = '700 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(m.nom || m.id || '?').slice(0, 2), t / 2, t / 2 + 4);
    }
    g.restore();
    g.lineWidth = 5; g.strokeStyle = '#120d0b';
    g.beginPath(); g.arc(t / 2, t / 2, t / 2 - bord + 2, 0, Math.PI * 2); g.stroke();
    if (petit) {
      const cx = t - 52, cy = t - 52, rr = 44;
      g.beginPath(); g.arc(cx, cy, rr + 6, 0, Math.PI * 2); g.fillStyle = '#120d0b'; g.fill();
      g.beginPath(); g.arc(cx, cy, rr + 2, 0, Math.PI * 2); g.fillStyle = '#f2e9dc'; g.fill();
      g.save(); g.beginPath(); g.arc(cx, cy, rr - 2, 0, Math.PI * 2); g.clip();
      g.drawImage(petit, cx - rr, cy - rr, rr * 2, rr * 2);
      g.restore();
    }
    tex.needsUpdate = true;
  }
  dessiner(null);
  if (m.joue && m.joue.portrait && m.joue.id !== m.id) {
    const ij = new Image();
    ij.onload = () => { petit = ij; dessiner(); };
    ij.src = m.joue.portrait;
  }
  if (m.portrait) {
    // le serveur telecharge le portrait a la premiere demande : deux nouvelles tentatives avant de garder les initiales
    const img = new Image();
    let essais = 0;
    img.onload = () => dessiner(img);
    img.onerror = () => { if (++essais <= 2) setTimeout(() => { img.src = m.portrait + '?essai=' + essais; }, 1500 * essais); };
    img.src = m.portrait;
  }
  return tex;
}

function texteFumee() {
  const t = 64, cv = document.createElement('canvas');
  cv.width = cv.height = t;
  const g = cv.getContext('2d');
  const d = g.createRadialGradient(t / 2, t / 2, 2, t / 2, t / 2, t / 2);
  d.addColorStop(0, 'rgba(255,255,255,0.9)'); d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d; g.fillRect(0, 0, t, t);
  return new THREE.CanvasTexture(cv);
}

/* Terrain : une nappe continue (pas de tranche). z < 0 : flanc de la montagne qui monte vers l'arriere ;
   z > 0 : la pente redescend vers le spectateur et remplit le bas de l'ecran. Le chemin suit une
   corniche plate (|z| < 2) a la hauteur hauteur(x). */
const CORNICHE = 2.3;
function bruit(x, z) {
  return Math.sin(x * 0.21 + z * 0.13) * 0.6 + Math.sin(x * 0.057 - z * 0.11) * 1.4 + Math.sin(x * 0.5 + z * 0.37) * 0.25;
}
// relief fin : ravines et bosses irregulieres (somme de sinus decales, pas de motif visible)
function rides(x, z) {
  const a = Math.sin(x * 0.83 + Math.sin(z * 0.41) * 2.1) * 0.35;
  const b = Math.sin(x * 1.9 - z * 1.3 + Math.sin(x * 0.27) * 3) * 0.12;
  const c = Math.abs(Math.sin(x * 0.35 + z * 0.22)) * -0.6; // ravines
  return a + b + c;
}
function sol(x, zAbs) {
  // z relatif au trace : la corniche suit les lacets du sentier
  const z = zAbs - zc(x);
  const h = hauteur(x) - 0.05;
  if (z < -CORNICHE) {
    const d = -z - CORNICHE;
    const k = Math.min(1, d / 4);
    return h + 10 * (1 - Math.exp(-d / 13)) + d * 0.09 + bruit(x, z) * Math.min(1, d / 5) * 1.3 + rides(x, z) * k * (0.6 + Math.min(1, d / 20));
  }
  if (z > CORNICHE) {
    const d = z - CORNICHE;
    return h - d * 0.3 - d * d * 0.006 + bruit(x, z) * Math.min(1, d / 5) * 0.5 + rides(x, z) * Math.min(1, d / 4) * 0.35;
  }
  return h;
}
// Chaines du fond : cretes dont le pied reste cache derriere le flanc
function fond(x, z) {
  const t = Math.min(1, Math.max(0, (-z - 60) / 150));
  const r1 = 1 - Math.abs(Math.sin(x * 0.043 + z * 0.029));
  const r2 = 1 - Math.abs(Math.sin(x * 0.11 - z * 0.063));
  return hauteur(x) - 14 + t * 26 + (r1 * r1 * 0.8 + r2 * 0.3) * (8 + t * 26);
}

/* Maillage d'une nappe y = f(x, z), couleurs par sommet (teinte(x, z, y) -> Color), faces vers le haut */
// decal(x) : decale chaque rangee en z (le terrain proche suit les lacets du sentier)
function nappe(xs, zs, f, teinte, decal) {
  const nx = xs.length, pos = new Float32Array(nx * zs.length * 3), col = new Float32Array(nx * zs.length * 3), idx = [];
  let n = 0;
  zs.forEach((zr) => xs.forEach((x) => {
    const z = decal ? zr + decal(x) : zr;
    const y = f(x, z), c = teinte(x, z, y);
    pos[n] = x; pos[n + 1] = y; pos[n + 2] = z;
    col[n] = c.r; col[n + 1] = c.g; col[n + 2] = c.b;
    n += 3;
  }));
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}
function pas(a, b, d) { const t = []; for (let x = a; x < b; x += d) t.push(x); t.push(b); return t; }
// assemble plusieurs petites geometries en une seule (un seul InstancedMesh par type de plante ou d'animal)
function fusion(geos) {
  const pos = [];
  geos.forEach((g) => { const a = (g.index ? g.toNonIndexed() : g).attributes.position.array; for (let i = 0; i < a.length; i++) pos.push(a[i]); });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function bonhomme(materiau) {
  const g = new THREE.Group();
  const segment = (longueur) => {
    const geo = new THREE.CylinderGeometry(0.075, 0.075, longueur, 6);
    geo.translate(0, -longueur / 2, 0);
    return new THREE.Mesh(geo, materiau);
  };
  const corps = new THREE.Group(); g.add(corps);
  const tronc = segment(1.0); tronc.position.y = 2.15; corps.add(tronc);
  const membre = (y) => {
    const haut = new THREE.Group(); haut.position.y = y;
    const a = segment(0.55); haut.add(a);
    const bas = new THREE.Group(); bas.position.y = -0.55; haut.add(bas);
    bas.add(segment(0.55));
    corps.add(haut);
    return { haut, bas };
  };
  const jambeG = membre(1.15), jambeD = membre(1.15), brasG = membre(2.0), brasD = membre(2.0);
  const tete = new THREE.Sprite(new THREE.SpriteMaterial({ map: texteTete(null), transparent: true }));
  tete.scale.set(1.05, 1.05, 1);
  tete.position.y = 2.65;
  corps.add(tete);
  return { groupe: g, corps, jambeG, jambeD, brasG, brasD, tete };
}

function poser(b, phase, marche) {
  const s = Math.sin(phase), c = Math.cos(phase);
  const amp = marche ? 0.62 : 0.04;
  b.jambeG.haut.rotation.z = s * amp; b.jambeD.haut.rotation.z = -s * amp;
  b.jambeG.bas.rotation.z = marche ? -Math.max(0, -c) * 0.9 : 0;
  b.jambeD.bas.rotation.z = marche ? -Math.max(0, c) * 0.9 : 0;
  b.brasG.haut.rotation.z = -s * amp * 0.8; b.brasD.haut.rotation.z = s * amp * 0.8;
  b.brasG.bas.rotation.z = marche ? 0.5 : 0.15; b.brasD.bas.rotation.z = marche ? 0.5 : 0.15;
  b.corps.position.y = marche ? Math.abs(c) * 0.08 : Math.sin(phase * 0.5) * 0.02;
}

/* options (maquettes) : pixel = rendu a 1/pixel de la resolution, agrandi net ; palette = couleurs fixes
   (memes cles que ETAPES), a la place de la palette selon la chaleur. Sans options : rendu habituel. */
function creer(conteneur, calque, options) {
  const opt = options || {};
  const pixel = Math.max(1, Math.round(opt.pixel || 1));
  const rendu = new THREE.WebGLRenderer({ antialias: pixel === 1, alpha: true, powerPreference: 'low-power' });
  rendu.setPixelRatio(pixel > 1 ? 1 / pixel : Math.min(window.devicePixelRatio || 1, 1.75));
  if (pixel > 1) rendu.domElement.style.imageRendering = 'pixelated';
  const teintes = (chaleur) => opt.palette ? couleurs(0, [Object.assign({}, ETAPES[0], opt.palette, { c: 0 })]) : couleurs(chaleur);
  rendu.setClearColor(0x000000, 0);
  conteneur.appendChild(rendu.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 400);
  const decor = new THREE.Group(); scene.add(decor);
  const balises = new THREE.Group(); scene.add(balises);
  const lumiereCiel = new THREE.HemisphereLight(0xffffff, 0x333333, 1.2); scene.add(lumiereCiel);
  const soleil = new THREE.DirectionalLight(0xffffff, 1.6); soleil.position.set(-30, 60, 40); scene.add(soleil);
  const lueur = new THREE.PointLight(0xff6a20, 0, 40, 1.6); scene.add(lueur);

  const matBaton = new THREE.MeshBasicMaterial({ color: 0x1c1512 });
  const b = bonhomme(matBaton);
  scene.add(b.groupe);

  const etiquettes = [];   // { div, pos: Vector3 }
  const animes = [];       // fonctions (t, dt) du decor
  const coffresCarte = []; // coffres des paliers (oscillent doucement)
  let etat = { parties: -1, chaleur: -1, icone: null, marques: '' };
  let xActuel = 0, xDepart = 0, xCible = 0, debutMarche = 0, dureeMarche = 0;
  let camX = 0, camY = 0, enPause = false, horloge = performance.now(), phase = 0, idAnim = 0;

  /* Glisser : clic gauche maintenu sur la carte -> la camera parcourt le chemin (passe et futur).
     Inertie legere, bornes aux extremites ; 3 s sans interaction -> retour doux sur le bonhomme.
     Seul le canvas ecoute : les boutons poses par-dessus ne recoivent rien. */
  let decalage = 0, vitesse = 0, glisse = null, dernierGeste = 0, finChemin = 60;
  const toile = rendu.domElement;
  toile.style.cursor = 'grab';
  toile.style.touchAction = 'none';
  function unitesParPixel() { return 2 * 27 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (conteneur.clientHeight || 1); }
  function borner(d) { return Math.max(-5 - xActuel, Math.min(finChemin - xActuel, d)); }
  toile.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    glisse = { x: ev.clientX, t: performance.now(), id: ev.pointerId };
    vitesse = 0;
    toile.setPointerCapture(ev.pointerId);
    toile.style.cursor = 'grabbing';
    ev.preventDefault();
  });
  toile.addEventListener('pointermove', (ev) => {
    if (!glisse || ev.pointerId !== glisse.id) return;
    const maintenant = performance.now();
    const dx = (ev.clientX - glisse.x) * unitesParPixel();
    decalage = borner(decalage - dx);
    vitesse = -dx / Math.max(1, maintenant - glisse.t);
    glisse.x = ev.clientX; glisse.t = maintenant;
    dernierGeste = maintenant;
  });
  function lacher(ev) {
    if (!glisse || ev.pointerId !== glisse.id) return;
    glisse = null;
    dernierGeste = performance.now();
    toile.style.cursor = 'grab';
    if (toile.hasPointerCapture(ev.pointerId)) toile.releasePointerCapture(ev.pointerId);
  }
  toile.addEventListener('pointerup', lacher);
  toile.addEventListener('pointercancel', lacher);
  // un glisser ne se transforme jamais en clic
  toile.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); });

  function viderGroupe(g) {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map && m.map !== texFumee) m.map.dispose(); m.dispose(); });
    });
    while (g.children.length) g.remove(g.children[0]);
  }
  const texFumee = texteFumee();

  /* --- Decor selon la chaleur --------------------------------------------------- */
  function construireDecor(chaleur, longueur) {
    viderGroupe(decor);
    animes.length = 0;
    const k = teintes(chaleur);
    const r = alea(1234);
    conteneur.style.background = 'linear-gradient(180deg, ' + css(k.haut) + ' 0%, ' + css(k.horizon) + ' 72%, ' + css(k.horizon) + ' 100%)';
    // brume en profondeur : le chemin (a ~27 de la camera) reste net, le flanc et les chaines s'estompent
    scene.fog = new THREE.Fog(k.horizon, 36, 200);
    // eclairage doux : beaucoup de ciel, un soleil plus bas et moins dur
    lumiereCiel.color.copy(k.haut).lerp(k.soleil, 0.6); lumiereCiel.groundColor.copy(k.terre).lerp(k.sol, 0.4);
    lumiereCiel.intensity = 1.6;
    soleil.color.copy(k.soleil);
    soleil.intensity = 1.15 - chaleur * 0.5;
    matBaton.color.copy(k.baton);

    const x0 = -40, x1 = longueur + 80;
    const plat = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    // la montagne : corniche du chemin, flanc qui monte derriere, pente qui descend devant
    const roche = k.terre.clone().lerp(new THREE.Color('#77706a'), 0.45);
    const neige = new THREE.Color('#f4f1ec');
    const tache = new THREE.Color();
    // rangees relatives au trace (decalees de zc) : les bords de la corniche tombent sur des rangees, pas de marche
    const zsMontagne = [-48, -40, -33, -27, -22, -18, -14.5, -11.5, -9, -7, -5.2, -3.8, -3, -2.3, -1.5, -0.7, 0, 0.7, 1.5, 2.3, 3, 3.8, 5, 6.6, 8.6, 11, 14, 18, 23, 28];
    decor.add(nappe(pas(x0, x1, 1.1), zsMontagne, sol, (x, z, y) => {
      // pente mesuree large : passage herbe -> roche progressif, sans bande tranchee au bord de la corniche
      const raide = Math.min(1, Math.abs(sol(x + 1.4, z) - sol(x - 1.4, z)) * 0.32 + Math.abs(sol(x, z - 1.6) - sol(x, z + 1.6)) * 0.22);
      const varie = (Math.sin(x * 1.7 + z * 2.3) + Math.sin(x * 0.61 - z * 1.1)) * 0.25 + 0.5;
      tache.copy(k.sol).lerp(roche, Math.min(1, raide * 0.9 + (z < -CORNICHE ? Math.min(0.5, (-z - CORNICHE) / 60) : 0)));
      return tache.clone().lerp(k.terre, varie * 0.25);
    }, zc));
    // chaines de montagnes du fond (neige en haut tant que le rang est froid)
    const enneige = Math.max(0, 1 - chaleur * 2.4);
    decor.add(nappe(pas(x0 - 160, x1 + 220, 5), pas(-230, -60, 10), fond, (x, z, y) => {
      const t = Math.min(1, (-z - 60) / 150);
      tache.copy(k.loin).lerp(k.tresLoin, t);
      const haut = y - (hauteur(x) - 14 + t * 26);
      if (enneige > 0 && haut > 14 + (1 - t) * 6) tache.lerp(neige, enneige * Math.min(1, (haut - 14) / 8));
      return tache.clone();
    }));

    // montagne au loin : devient volcan avec la chaleur
    const montagne = new THREE.Mesh(new THREE.ConeGeometry(48, 80, 9, 1, true), plat(k.tresLoin.clone().lerp(k.terre, 0.35)));
    montagne.position.set(0, 0, -170);
    decor.add(montagne);
    let cratere = null;
    if (chaleur > 0.5) {
      cratere = new THREE.Mesh(new THREE.SphereGeometry(5.5, 10, 6), new THREE.MeshBasicMaterial({ color: 0xff6a1f, fog: false }));
      cratere.scale.y = 0.45;
      decor.add(cratere);
    }
    animes.push(() => {
      // parallaxe : la montagne suit lentement la camera
      montagne.position.x = camX * 0.75 + 80;
      montagne.position.y = camY + 8;
      if (cratere) cratere.position.set(montagne.position.x, montagne.position.y + 38, -170);
    });

    /* Vegetation, rochers, eboulis. Regle de lisibilite : derriere le chemin (z < -2.4) tout est permis ;
       devant (cote camera) seulement du bas (herbes, fleurs, petits buissons, cailloux), d'autant plus bas
       qu'on est pres du sentier : rien ne passe jamais devant le chemin ni devant les ronds. */
    const vert = Math.max(0, 1 - chaleur * 2.1);           // prairie verte
    const automne = Math.min(1, chaleur * 3);              // feuillage qui roussit en montant
    const morts = Math.max(0, Math.min(1, chaleur * 3 - 0.9)) * (chaleur < 0.85 ? 1 : 0.5);
    const roches = 0.2 + chaleur * 0.9;
    const C = (h) => new THREE.Color(h);
    // ruisseaux du flanc (zone verte) : calcules d'abord pour ne pas y planter d'arbres
    const ruisseaux = [];
    if (vert > 0.35) for (let x = x0 + 18 + r() * 10; x < x1 - 10; x += 48 + r() * 30) ruisseaux.push(x);
    const loinDesRuisseaux = (p) => ruisseaux.every((xr) => Math.abs(p.x - xr - Math.sin(p.z * 0.35) * 1.2) > 1.6);
    function pt(x, z, s) {
      // h : hauteur maximale permise devant le chemin (le rayon camera -> sentier passe juste au-dessus)
      const xx = x + r() * 0.9;
      return { x: xx, z: z + zc(xx), t: r(), s, h: z > 0 ? Math.min(1.1, 0.18 + (z - 2.4) * 0.1) : 99 };
    }
    const flanc = [], herbes = [], fleurs = [], buissons = [], cailloux = [], eboulis = [];
    for (let x = x0; x < x1; x += 1.4) {
      flanc.push(pt(x, -2.8 - r() * 4.5, 0.5 + r() * 1.2));
      if (r() < 0.75) flanc.push(pt(x, -7.5 - r() * r() * 26, 0.6 + r() * 1.4));
    }
    for (let x = x0; x < x1; x += 0.9) {
      herbes.push(pt(x, 2.5 + r() * r() * 12, 0.7 + r() * 0.6));
      herbes.push(pt(x, -2.4 - r() * 9, 0.7 + r() * 0.8));
      if (r() < 0.55 * vert + 0.04) fleurs.push(pt(x, r() < 0.5 ? 2.5 + r() * 8 : -2.5 - r() * 7, 0.8 + r() * 0.5));
      if (r() < 0.32) buissons.push(pt(x, r() < 0.45 ? 4.5 + r() * 9 : -2.8 - r() * 11, 0.6 + r() * 0.8));
      if (r() < 0.2 + chaleur * 0.4) cailloux.push(pt(x, 2.6 + r() * 10, 0.3 + r() * 0.4));
    }
    // eboulis : la ou le flanc est raide
    for (let x = x0; x < x1; x += 0.55) {
      const z = zc(x) - 2.7 - r() * 20;
      const raide = Math.abs(sol(x, z - 0.8) - sol(x, z + 0.8)) + Math.abs(sol(x + 0.8, z) - sol(x - 0.8, z));
      if (r() < Math.min(0.9, raide * 0.45) * (0.3 + roches * 0.6)) eboulis.push({ x, z, t: r(), s: 0.14 + r() * 0.32 });
    }

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), vec = new THREE.Vector3(), ech = new THREE.Vector3(), teinteI = new THREE.Color();
    // opt : haut (hauteur de la geometrie, pour respecter p.h), enfonce, penche, sy, teinte(p, couleur) -> couleur
    function instances(liste, geo, mat, opt) {
      const o = opt || {};
      if (!liste.length) return;
      const im = new THREE.InstancedMesh(geo, mat, liste.length);
      liste.forEach((p, i) => {
        e.set(o.penche ? (p.t - 0.5) * 0.25 : 0, p.t * 6.28, o.penche ? (p.t - 0.5) * 0.3 : 0);
        q.setFromEuler(e);
        const s = o.haut ? Math.min(p.s, p.h / o.haut) : p.s;
        ech.set(s, s * (o.sy || 1), s);
        vec.set(p.x, sol(p.x, p.z) - (o.enfonce !== undefined ? o.enfonce : 0.2) * s, p.z);
        m4.compose(vec, q, ech);
        im.setMatrixAt(i, m4);
        if (o.teinte) im.setColorAt(i, o.teinte(p, teinteI));
      });
      decor.add(im);
    }
    const blanc = () => plat(0xffffff);
    const arbres = flanc.filter(loinDesRuisseaux);
    if (vert > 0) {
      // sapins (deux etages) et feuillus de tailles variees, tons qui varient d'un arbre a l'autre
      const sapin = fusion([new THREE.ConeGeometry(0.95, 2.0, 7).translate(0, 1.7, 0), new THREE.ConeGeometry(0.7, 1.7, 7).translate(0, 2.75, 0)]);
      const tronc = new THREE.CylinderGeometry(0.13, 0.18, 1.0, 5).translate(0, 0.5, 0);
      const houppe = fusion([new THREE.IcosahedronGeometry(0.85, 0).translate(0, 2.0, 0), new THREE.IcosahedronGeometry(0.6, 0).translate(0.45, 2.45, 0.2), new THREE.IcosahedronGeometry(0.55, 0).translate(-0.4, 2.35, -0.2)]);
      const fut = new THREE.CylinderGeometry(0.12, 0.17, 1.6, 5).translate(0, 0.8, 0);
      const sapins = arbres.filter((p) => p.t < vert * 0.42);
      const feuillus = arbres.filter((p) => p.t >= vert * 0.42 && p.t < vert * 0.78);
      const vertSapin = C('#2f6b35'), vertFeuille = C('#5f9a3c'), roux = C('#c77a2c');
      instances(sapins, sapin, blanc(), { teinte: (p, c) => c.copy(vertSapin).lerp(C('#4f7f3a'), p.t * 2).lerp(C('#6e6a3a'), automne * 0.5) });
      instances(sapins, tronc, plat(C('#5a3d28')));
      instances(feuillus, houppe, blanc(), { teinte: (p, c) => c.copy(vertFeuille).lerp(C('#8fb34a'), (p.x * 0.37 % 1 + 1) % 1 * 0.5).lerp(roux, automne * (0.4 + p.s * 0.3)) });
      instances(feuillus, fut, plat(C('#6a4a30')));
    }
    if (morts > 0) {
      const sec = new THREE.CylinderGeometry(0.05, 0.16, 2.4, 4).translate(0, 1.2, 0);
      const branche = new THREE.CylinderGeometry(0.03, 0.06, 1.1, 3).rotateZ(0.9).translate(0.35, 1.6, 0);
      const mat = plat(C('#2a1f1a'));
      const secs = arbres.filter((p) => p.t > 0.55 && p.t < 0.55 + morts * 0.35);
      instances(secs, sec, mat, { penche: true });
      instances(secs, branche, mat, { penche: true });
    }
    // herbes en touffes (jaunissent puis grisent avec la chaleur), fleurs, buissons
    const touffe = fusion([-0.35, 0, 0.35].map((a, i) => new THREE.ConeGeometry(0.06, 0.45 - i * 0.05, 3).translate(0, 0.22, 0).rotateZ(a).translate(a * 0.25, 0, (i - 1) * 0.05)));
    const herbe = C('#6aa043').lerp(C('#b9a85a'), Math.min(1, chaleur * 2.2)).lerp(C('#5a4a40'), Math.max(0, chaleur - 0.5) * 1.6);
    instances(herbes.filter((p) => r() < 1 - chaleur * 0.7), touffe, blanc(), { haut: 0.45, enfonce: 0.05, teinte: (p, c) => c.copy(herbe).multiplyScalar(0.8 + p.t * 0.4) });
    const COULEURS_FLEURS = ['#f6f1e4', '#f2c94c', '#c77dd8', '#e2574c', '#7fb2ff', '#f29ab8'].map(C);
    const fleur = fusion([new THREE.OctahedronGeometry(0.09, 0).translate(0, 0.24, 0), new THREE.CylinderGeometry(0.012, 0.012, 0.24, 3).translate(0, 0.12, 0)]);
    instances(fleurs, fleur, blanc(), { haut: 0.3, enfonce: 0.02, teinte: (p, c) => c.copy(COULEURS_FLEURS[Math.floor(p.t * COULEURS_FLEURS.length)]) });
    const buisson = fusion([new THREE.IcosahedronGeometry(0.42, 0).translate(0, 0.32, 0), new THREE.IcosahedronGeometry(0.32, 0).translate(0.35, 0.24, 0.1), new THREE.IcosahedronGeometry(0.3, 0).translate(-0.33, 0.22, -0.08)]);
    const feuillage = C('#4d8a3a').lerp(C('#8a7a3a'), automne * 0.7).lerp(C('#3a2a22'), Math.max(0, chaleur - 0.55) * 2);
    instances(buissons.filter(loinDesRuisseaux), buisson, blanc(), { haut: 0.75, enfonce: 0.08, sy: 0.85, teinte: (p, c) => c.copy(feuillage).multiplyScalar(0.8 + p.t * 0.35) });
    // rochers (flanc), eboulis (pentes raides), cailloux plats (devant)
    const pierre = k.terre.clone().lerp(C('#8a837c'), 0.55);
    const teintePierre = (p, c) => c.copy(pierre).multiplyScalar(0.75 + p.t * 0.45);
    const rocher = new THREE.IcosahedronGeometry(0.55, 0).translate(0, 0.25, 0);
    const bloc = new THREE.DodecahedronGeometry(0.5, 0).translate(0, 0.2, 0);
    instances(flanc.filter((p) => p.t > 1 - roches * 0.3), rocher, blanc(), { teinte: teintePierre });
    instances(eboulis, bloc, blanc(), { sy: 0.7, enfonce: 0.1, teinte: teintePierre });
    instances(cailloux, bloc, blanc(), { haut: 0.4, sy: 0.55, enfonce: 0.15, teinte: teintePierre });

    // ruisseaux : descendent le flanc en serpentant et s'arretent avant le chemin ; l'eau coule (texture qui defile)
    if (ruisseaux.length) {
      const cv = document.createElement('canvas'); cv.width = 8; cv.height = 64;
      const g2 = cv.getContext('2d');
      g2.fillStyle = '#5fa9cf'; g2.fillRect(0, 0, 8, 64);
      for (let i = 0; i < 9; i++) { g2.fillStyle = 'rgba(235,248,255,' + (0.35 + r() * 0.4) + ')'; g2.fillRect(r() * 6, r() * 64, 2 + r() * 4, 3 + r() * 6); }
      const texEau = new THREE.CanvasTexture(cv);
      texEau.wrapS = texEau.wrapT = THREE.RepeatWrapping;
      texEau.colorSpace = THREE.SRGBColorSpace;
      const matEau = new THREE.MeshBasicMaterial({ map: texEau, transparent: true, opacity: 0.92 });
      ruisseaux.forEach((xr) => {
        const pts = [], uv = [], ids = [];
        let v0 = 0;
        pas(-26, zc(xr) - 2.6, 0.6).forEach((z, i) => {
          const xc = xr + Math.sin(z * 0.35) * 1.2, large = 0.22 + (z + 26) * 0.008;
          const y = Math.max(sol(xc - large, z), sol(xc, z), sol(xc + large, z)) + 0.06;
          pts.push(xc - large, y, z, xc + large, y, z);
          v0 += i ? 0.6 + Math.abs(sol(xc, z) - sol(xc, z - 0.6)) : 0;
          uv.push(0, v0 / 3, 1, v0 / 3);
          if (i) ids.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(ids);
        decor.add(new THREE.Mesh(g, matEau));
      });
      animes.push((t, dt) => { if (!reduit) texEau.offset.y += dt * 0.0005; });
    }

    construireVie(chaleur, vert, r);

    // lave : flaques au bord du chemin, puis rigoles qui descendent la pente avant
    if (chaleur > 0.58) {
      const matLave = new THREE.MeshBasicMaterial({ color: 0xff5a14, fog: false });
      const n = Math.round((chaleur - 0.55) * 40);
      for (let i = 0; i < n; i++) {
        const x = x0 + 20 + r() * (x1 - x0 - 40);
        const flaque = new THREE.Mesh(new THREE.CircleGeometry(0.6 + r() * 1.2, 10), matLave);
        flaque.rotation.x = -Math.PI / 2;
        flaque.rotation.y = 0;
        const z = zc(x) + (r() < 0.5 ? -3.2 - r() * 2 : 3 + r() * 1.5);
        flaque.position.set(x, sol(x, z) + 0.08, z);
        flaque.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), Math.atan(pente(x)));
        decor.add(flaque);
        if (r() < 0.6) {
          // ruban pose sur le terrain, du bord du chemin vers le bas de l'ecran
          const xc = x + 0.5, large = 0.2 + r() * 0.15, pts = [], ids = [];
          const zs = pas(zc(xc) + 2.8, zc(xc) + 2.8 + 8 + r() * 10, 0.8);
          zs.forEach((z, i) => {
            const dx = Math.sin(z * 0.7 + x) * 0.4;
            pts.push(xc + dx - large, sol(xc + dx - large, z) + 0.06, z, xc + dx + large, sol(xc + dx + large, z) + 0.06, z);
            if (i) ids.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
          });
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(ids);
          decor.add(new THREE.Mesh(g, matLave));
        }
      }
      animes.push((t) => { matLave.color.setHSL(0.045 + Math.sin(t * 0.0013) * 0.01, 1, 0.5 + Math.sin(t * 0.002) * 0.05); });
    }
    lueur.intensity = chaleur > 0.55 ? (chaleur - 0.55) * 60 : 0;

    // fumee : du cratere, puis des flaques
    if (chaleur > 0.45) {
      const n = Math.round(6 + chaleur * 14);
      const fumees = [];
      for (let i = 0; i < n; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texFumee, color: new THREE.Color('#2e2622').lerp(new THREE.Color('#6b5a52'), 1 - chaleur), transparent: true, depthWrite: false, opacity: 0 }));
        s.userData = { age: r(), vitesse: 0.04 + r() * 0.05, dx: (r() - 0.5) * 8 };
        decor.add(s); fumees.push(s);
      }
      const opa = 0.35 + chaleur * 0.4;
      animes.push((t, dt) => {
        fumees.forEach((s) => {
          const u = s.userData;
          u.age = (u.age + dt * u.vitesse * 0.01) % 1;
          const base = cratere ? cratere.position : new THREE.Vector3(camX + 60, camY + 40, -170);
          s.position.set(base.x + u.dx * u.age * 3, base.y + 2 + u.age * 45, -168);
          const taille = 8 + u.age * 28;
          s.scale.set(taille, taille, 1);
          s.material.opacity = Math.sin(u.age * Math.PI) * opa;
        });
      });
    }

    // braises
    if (chaleur > 0.5) {
      const n = Math.round(chaleur * 220);
      const pos = new Float32Array(n * 3), vit = new Float32Array(n);
      for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 60; pos[i * 3 + 1] = r() * 30; pos[i * 3 + 2] = -10 + r() * 8.5; vit[i] = 0.5 + r(); } // derriere le chemin
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff8a3a, size: 0.22, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      decor.add(pts);
      animes.push((t, dt) => {
        pts.position.set(camX, camY - 10, 0);
        if (reduit) return;
        for (let i = 0; i < n; i++) {
          pos[i * 3 + 1] += vit[i] * dt * 0.004;
          pos[i * 3] += Math.sin(t * 0.001 + i) * dt * 0.0012;
          if (pos[i * 3 + 1] > 30) pos[i * 3 + 1] = 0;
        }
        geo.attributes.position.needsUpdate = true;
      });
    }

    // eruption (Challenger) : jets de lave du cratere
    if (chaleur >= 0.99 && cratere) {
      const n = 160;
      const pos = new Float32Array(n * 3), v = [];
      for (let i = 0; i < n; i++) v.push({ age: r() * 1.5, vx: (r() - 0.5) * 9, vy: 14 + r() * 12 });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const jets = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffb040, size: 1.4, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      decor.add(jets);
      animes.push((t, dt) => {
        const c = cratere.position;
        for (let i = 0; i < n; i++) {
          const p = v[i];
          if (!reduit) p.age += dt / 1000;
          if (p.age > 1.6) { p.age = 0; p.vx = (r() - 0.5) * 9; p.vy = 14 + r() * 12; }
          pos[i * 3] = c.x + p.vx * p.age;
          pos[i * 3 + 1] = c.y + p.vy * p.age - 9.8 * p.age * p.age;
          pos[i * 3 + 2] = -169;
        }
        geo.attributes.position.needsUpdate = true;
        cratere.material.color.setHSL(0.06, 1, 0.5 + Math.sin(t * 0.008) * 0.08);
      });
    }
  }

  /* --- Vie du decor selon le biome -------------------------------------------------
     Tout ce qui bouge reste derriere le chemin (z < -1.5) ou haut dans le ciel : le sentier et les ronds
     ne sont jamais caches. Les elements tournent autour de la camera (retour de l'autre cote hors champ). */
  function autour(xw, largeur) { const w = largeur || 110; return camX + (((xw - camX) % w) + w * 1.5) % w - w / 2; }
  function construireVie(chaleur, vert, r) {
    const flat = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

    // oiseaux (prairie, roche) ou corbeaux qui tournoient (volcan), haut dans le ciel
    const corbeaux = chaleur > 0.62;
    const nOiseaux = corbeaux ? 5 : (chaleur < 0.45 ? 7 : 3);
    const matOiseau = new THREE.MeshBasicMaterial({ color: corbeaux ? 0x120d0c : 0x3a3330, side: THREE.DoubleSide });
    const corpsO = new THREE.ConeGeometry(0.07, 0.42, 4).rotateZ(-Math.PI / 2);
    const aileO = new THREE.BufferGeometry();
    aileO.setAttribute('position', new THREE.Float32BufferAttribute([-0.12, 0, 0, 0.14, 0, 0, -0.06, 0, corbeaux ? 0.55 : 0.42], 3));
    const oiseaux = [];
    for (let i = 0; i < nOiseaux; i++) {
      const g = new THREE.Group(), ga = new THREE.Mesh(aileO, matOiseau), da = new THREE.Mesh(aileO, matOiseau);
      da.scale.z = -1;
      g.add(new THREE.Mesh(corpsO, matOiseau), ga, da);
      g.scale.setScalar(corbeaux ? 1.6 : 1.3);
      decor.add(g);
      oiseaux.push({ g, ga, da, x: r() * 110, y: 8 + r() * 6, z: -12 - r() * 22, v: (corbeaux ? 1 : 2) + r() * 1.5, ph: r() * 6.28, rayon: 3 + r() * 4 });
    }
    animes.push((t) => {
      const s = reduit ? 0 : t / 1000;
      oiseaux.forEach((o) => {
        if (corbeaux) {
          const a = s * 0.3 * o.v + o.ph;
          o.g.position.set(autour(o.x + Math.cos(a) * o.rayon), camY + o.y + Math.sin(a * 2) * 0.4, o.z + Math.sin(a) * o.rayon * 0.5);
          o.g.rotation.y = -Math.atan2(Math.cos(a) * 0.5, -Math.sin(a));
        } else {
          o.g.position.set(autour(o.x + s * o.v), camY + o.y + Math.sin(s * 0.8 + o.ph) * 0.6, o.z);
        }
        // battements, avec des planes
        const f = Math.max(-0.3, Math.sin(s * (corbeaux ? 6 : 10) + o.ph)) * 0.8;
        o.ga.rotation.x = -f; o.da.rotation.x = f;
      });
    });

    // papillons (prairie) au-dessus des herbes du flanc
    if (vert > 0.3) {
      const aileP = new THREE.PlaneGeometry(0.15, 0.13).rotateX(-Math.PI / 2).translate(0, 0, 0.075);
      const pap = [];
      ['#f2c94c', '#f6f1e4', '#7fb2ff', '#e98b3a', '#c77dd8', '#f2c94c', '#f6f1e4', '#e98b3a'].forEach((c) => {
        const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
        const g = new THREE.Group(), ga = new THREE.Mesh(aileP, m), da = new THREE.Mesh(aileP, m);
        da.scale.z = -1;
        g.add(ga, da);
        decor.add(g);
        pap.push({ g, ga, da, x: r() * 60, z: -2.8 - r() * 3.5, ph: r() * 6.28 });
      });
      animes.push((t) => {
        const s = reduit ? 0 : t / 1000;
        pap.forEach((p) => {
          const x = autour(p.x + Math.sin(s * 0.5 + p.ph) * 1.6, 60), z = zc(x) + p.z + Math.sin(s * 0.7 + p.ph * 2) * 0.5;
          p.g.position.set(x, sol(x, z) + 0.6 + Math.sin(s * 2.3 + p.ph) * 0.25, z);
          p.g.rotation.y = Math.cos(s * 0.5 + p.ph) > 0 ? 0 : Math.PI;
          const f = Math.sin(s * 18 + p.ph) * 1.1;
          p.ga.rotation.x = -f; p.da.rotation.x = f;
        });
      });
    }

    // petits animaux low-poly sur le flanc : lapins (prairie), renards (prairie, roche), chevres (roche)
    const especes = [];
    if (vert > 0.25) especes.push({ n: 4, mouv: 'saut', mat: flat(0xa08a72), geo: fusion([B(0.34, 0.22, 0.2, 0, 0.16, 0), B(0.16, 0.16, 0.15, 0.2, 0.3, 0), B(0.04, 0.17, 0.05, 0.2, 0.45, 0.04), B(0.04, 0.17, 0.05, 0.2, 0.45, -0.04), B(0.08, 0.08, 0.08, -0.19, 0.2, 0)]) });
    if (chaleur < 0.4) especes.push({ n: 2, mouv: 'trot', mat: flat(0xc9622b), geo: fusion([B(0.52, 0.2, 0.18, 0, 0.32, 0), B(0.06, 0.24, 0.06, 0.2, 0.12, 0.06), B(0.06, 0.24, 0.06, 0.2, 0.12, -0.06), B(0.06, 0.24, 0.06, -0.2, 0.12, 0.06), B(0.06, 0.24, 0.06, -0.2, 0.12, -0.06), B(0.2, 0.17, 0.17, 0.33, 0.42, 0), B(0.12, 0.07, 0.08, 0.46, 0.38, 0), B(0.05, 0.1, 0.04, 0.37, 0.55, 0.05), B(0.05, 0.1, 0.04, 0.37, 0.55, -0.05), new THREE.BoxGeometry(0.34, 0.1, 0.1).rotateZ(0.5).translate(-0.38, 0.4, 0)]) });
    if (chaleur > 0.2 && chaleur < 0.7) especes.push({ n: 4, mouv: 'broute', mat: flat(0xe3ddd0), geo: fusion([B(0.56, 0.3, 0.26, 0, 0.55, 0), B(0.07, 0.42, 0.07, 0.2, 0.2, 0.09), B(0.07, 0.42, 0.07, 0.2, 0.2, -0.09), B(0.07, 0.42, 0.07, -0.2, 0.2, 0.09), B(0.07, 0.42, 0.07, -0.2, 0.2, -0.09), B(0.18, 0.22, 0.15, 0.36, 0.8, 0), B(0.06, 0.12, 0.05, 0.42, 0.62, 0), new THREE.ConeGeometry(0.03, 0.22, 3).rotateZ(0.6).translate(0.3, 0.98, 0.05), new THREE.ConeGeometry(0.03, 0.22, 3).rotateZ(0.6).translate(0.3, 0.98, -0.05)]) });
    const betes = [];
    especes.forEach((sp) => {
      for (let i = 0; i < sp.n; i++) {
        const m = new THREE.Mesh(sp.geo, sp.mat);
        decor.add(m);
        betes.push({ m, mouv: sp.mouv, x: r() * 60, z: -3.3 - r() * 5, ph: r() * 6.28 });
      }
    });
    animes.push((t) => {
      const s = reduit ? 0 : t / 1000;
      betes.forEach((b) => {
        let x = b.x, dy = 0, sens = Math.cos(b.ph);
        if (b.mouv === 'saut') {
          x += Math.sin(s * 0.4 + b.ph) * 1.5; sens = Math.cos(s * 0.4 + b.ph);
          if (Math.abs(sens) > 0.3) dy = Math.abs(Math.sin(s * 6 + b.ph)) * 0.18;
        } else if (b.mouv === 'trot') {
          x += Math.sin(s * 0.18 + b.ph) * 3; sens = Math.cos(s * 0.18 + b.ph);
          dy = Math.abs(Math.sin(s * 8 + b.ph)) * 0.03;
        } else {
          x += Math.sin(s * 0.1 + b.ph) * 0.5;
          b.m.rotation.z = Math.sin(s * 0.7 + b.ph) * 0.08;
        }
        x = autour(x, 60);
        const zb = zc(x) + b.z;
        b.m.position.set(x, sol(x, zb) + dy - 0.03, zb);
        b.m.rotation.y = sens >= 0 ? 0 : Math.PI;
      });
    });

    // feuilles (prairie), neige (roche froide), cendres (volcan, en plus des braises)
    const genre = chaleur < 0.22 ? (vert > 0.5 ? 'feuilles' : null) : chaleur < 0.45 ? 'neige' : chaleur >= 0.5 ? 'cendres' : null;
    if (genre) {
      const n = genre === 'feuilles' ? 45 : genre === 'neige' ? 160 : 110;
      const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vit = new Float32Array(n);
      const teinte = new THREE.Color();
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (r() - 0.5) * 52; pos[i * 3 + 1] = -4 + r() * 20; pos[i * 3 + 2] = -14 + r() * 12.5;
        vit[i] = 0.4 + r() * 0.6;
        teinte.set(genre === 'feuilles' ? ['#d98a2b', '#b5452a', '#8fb34a', '#e3b341'][i % 4] : genre === 'neige' ? '#ffffff' : '#9a918a');
        col[i * 3] = teinte.r; col[i * 3 + 1] = teinte.g; col[i * 3 + 2] = teinte.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const nuage = new THREE.Points(geo, new THREE.PointsMaterial({ size: genre === 'feuilles' ? 0.2 : 0.11, vertexColors: true, transparent: true, opacity: genre === 'cendres' ? 0.7 : 0.9, depthWrite: false }));
      decor.add(nuage);
      const chute = genre === 'neige' ? 0.0011 : genre === 'feuilles' ? 0.0009 : 0.0006;
      animes.push((t, dt) => {
        nuage.position.set(camX, camY, 0);
        if (reduit) return;
        for (let i = 0; i < n; i++) {
          pos[i * 3 + 1] -= vit[i] * dt * chute;
          pos[i * 3] += Math.sin(t * 0.0011 + i) * dt * (genre === 'feuilles' ? 0.0012 : 0.0005);
          if (pos[i * 3 + 1] < -4) pos[i * 3 + 1] = 16;
        }
        geo.attributes.position.needsUpdate = true;
      });
    }
  }

  /* --- Chemin, steles, captures et morts --------------------------------------- */
  /* Sentier parcouru : seulement derriere le bonhomme (devant, le terrain reste vierge, a decouvrir).
     Terre claire posee a plat sur la corniche, bords irreguliers qui se fondent dans l'herbe (alpha par sommet),
     pointilles bruns au milieu pour lire le trajet, pierres de bordure semees au hasard, marches aux passages raides. */
  function sentierParcouru(xa, xb) {
    const g = new THREE.Group();
    if (xb <= xa + 0.2) return g;
    const r = alea(4242);
    // colonnes en travers du trace (fraction de la demi-largeur) et opacite : bords fondus
    const U = [-1.4, -1.12, -0.86, -0.4, 0, 0.4, 0.86, 1.12, 1.4];
    const A = [0, 0.5, 0.92, 1, 1, 1, 0.92, 0.5, 0];
    const terre = new THREE.Color('#e3c79a'), usee = new THREE.Color('#f2dcb2'), bord = new THREE.Color('#b8956a');
    const pts = [], col = [], idx = [], c = new THREE.Color();
    let i = 0;
    for (let x = xa; ; x = Math.min(xb, x + 0.35)) {
      const w = largeur(x), z0 = zc(x);
      // la terre s'efface sur le dernier metre avant le bonhomme
      const fin = Math.min(1, (xb - x) / 1.2 + 0.25);
      U.forEach((u, j) => {
        const cote = u < 0 ? -1 : 1;
        const irr = Math.abs(u) > 0.8 ? 1 + 0.14 * Math.sin(x * 2.1 + cote * 1.7) + 0.09 * Math.sin(x * 5.3 + cote * 3.1) : 1;
        const z = z0 + u * w * irr;
        pts.push(x, sol(x, z) + LEVE, z);
        const grain = 0.9 + 0.1 * Math.sin(x * 3.7 + u * 5.1) * Math.sin(x * 1.3 - u * 2);
        c.copy(bord).lerp(terre, Math.min(1, 1.25 - Math.abs(u) * 0.55)).lerp(usee, Math.abs(u) < 0.5 ? 0.35 : 0).multiplyScalar(grain);
        col.push(c.r, c.g, c.b, A[j] * fin);
      });
      if (i > 0) {
        const n = U.length, a0 = (i - 1) * n, b0 = i * n;
        for (let j = 0; j < n - 1; j++) idx.push(a0 + j, a0 + j + 1, b0 + j, a0 + j + 1, b0 + j + 1, b0 + j);
      }
      i++;
      if (x >= xb) break;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const chemin = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide }));
    chemin.renderOrder = 1;
    g.add(chemin);

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color();
    // pointilles : tirets plats dans l'axe du trace, de l'origine jusqu'au bonhomme
    const tirets = [];
    for (let x = Math.max(xa, -6) + 0.3; x < xb - 0.6; x += 0.85) tirets.push(x);
    if (tirets.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.03, 0.17), new THREE.MeshBasicMaterial({ color: 0x7a4626 }), tirets.length);
      tirets.forEach((x, k) => {
        const dz = zc(x + 0.2) - zc(x - 0.2), dy = hauteur(x + 0.2) - hauteur(x - 0.2);
        e.set(0, -Math.atan2(dz, 0.4), Math.atan2(dy, 0.4), 'YZX'); q.setFromEuler(e);
        m.compose(new THREE.Vector3(x, sol(x, zc(x)) + LEVE + 0.03, zc(x)), q, new THREE.Vector3(1, 1, 1));
        im.setMatrixAt(k, m);
      });
      im.renderOrder = 2;
      g.add(im);
    }
    // pierres de bordure : semees au hasard, tailles et ecarts irreguliers, parfois en petits groupes
    const pierres = [];
    for (let x = xa + r() * 2; x < xb - 0.5; x += 0.6 + r() * 2.4) {
      const cote = r() < 0.5 ? -1 : 1, n = r() < 0.25 ? 2 + Math.floor(r() * 2) : 1;
      for (let k = 0; k < n; k++) {
        const xx = x + k * (0.25 + r() * 0.2), z = zc(xx) + cote * largeur(xx) * (1.05 + r() * 0.35);
        pierres.push({ x: xx, z, s: 0.55 + r() * 0.9, t: r() });
      }
    }
    // marches : dalles en travers du sentier la ou ca monte fort
    const marches = [];
    for (let x = xa + 0.5; x < xb - 0.8; x += 1.4 + r() * 2.2) if (pente(x) > 0.6 && r() < 0.6) marches.push(x);
    if (pierres.length) {
      const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.17, 0), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), pierres.length);
      pierres.forEach((p, k) => {
        e.set(p.t * 3, p.t * 7, 0); q.setFromEuler(e);
        m.compose(new THREE.Vector3(p.x, sol(p.x, p.z) - 0.02 * p.s, p.z), q, new THREE.Vector3(p.s, p.s * 0.6, p.s));
        im.setMatrixAt(k, m);
        im.setColorAt(k, cc.set(0x9a9088).multiplyScalar(0.75 + p.t * 0.45));
      });
      g.add(im);
    }
    if (marches.length) {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.12, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), marches.length);
      marches.forEach((x, k) => {
        const w = largeur(x) * (1.3 + r() * 0.3);
        e.set(0, (r() - 0.5) * 0.25, 0); q.setFromEuler(e);
        m.compose(new THREE.Vector3(x, sol(x, zc(x)) + 0.02, zc(x) + (r() - 0.5) * 0.2), q, new THREE.Vector3(1, 1, w));
        im.setMatrixAt(k, m);
        im.setColorAt(k, cc.set(0xb3a493).multiplyScalar(0.85 + r() * 0.25));
      });
      g.add(im);
    }
    return g;
  }

  /* parcours : une entree par partie comptee, dans l'ordre :
       { resultat: 'victoire' | 'defaite', champion: { id, nom, portrait }, capture: { id, nom, portrait, genre } | null, mort }
     A chaque partie : un rond. Capture -> grand rond avec le portrait du champion capture (liseret selon le genre) ;
     sinon petit rond discret avec le champion joue (liseret victoire / defaite) ; mort -> tombe + portrait grise.
     Toutes les 5 cases (PAS_CHEMIN) : une stele portant un coffre a la matiere de son rang (ferme tant que la case n'est pas atteinte).
     Regle et rangs dans economie.js (window.Economie) ; valeurs de secours si absent. */
  const ECO = window.Economie || null;
  const PALIER = ECO ? ECO.PAS_CHEMIN : 5;
  const matiereCase = (n) => (ECO ? ECO.rangCoffre(n) : (n >= 80 ? 'diamant' : n >= 30 ? 'or' : n >= 10 ? 'metal' : 'bois'));
  const NOMS_MATIERE = { bois: 'Coffre de bois', metal: 'Coffre de metal', or: 'Coffre d\'or', diamant: 'Coffre de diamant' };
  function parcoursDepuisMarques(parties, marques) {
    const p = [];
    for (let i = 0; i < parties; i++) p.push({ resultat: 'victoire', champion: null, capture: null, mort: false });
    (marques || []).forEach((m) => {
      const e = p[Math.max(1, Math.min(parties, m.partie || 1)) - 1];
      if (!e) return;
      if (m.type === 'capture') e.capture = m; else { e.mort = true; e.resultat = 'defaite'; e.champion = m; }
    });
    return p;
  }
  function construireBalises(parties, marques, chaleur, parcours) {
    viderGroupe(balises);
    coffresCarte.length = 0;
    etiquettes.forEach((e) => e.div.remove());
    etiquettes.length = 0;
    parcours = Array.isArray(parcours) ? parcours.slice(0, parties) : parcoursDepuisMarques(parties, marques);
    const k = teintes(chaleur);
    const xFig = parties * PAS;
    const fin = Math.max(parties + 15, 20) * PAS;
    // seul le trajet deja fait est trace ; devant, le terrain naturel
    balises.add(sentierParcouru(-30, xFig));

    // coffres du chemin : un toutes les PALIER cases (parties, gagnees ou perdues), au rang de la case
    const paliers = [];
    for (let n = PALIER; n * PAS <= fin; n += PALIER) paliers.push({ n, x: n * PAS, atteint: n <= parties, matiere: matiereCase(n) });
    const matPierre = new THREE.MeshLambertMaterial({ color: 0x4a3a32, flatShading: true });
    const pilier = new THREE.BoxGeometry(0.8, 2.1, 0.55); pilier.translate(0, 1.05, 0);
    paliers.forEach((pl) => {
      // stele derriere le trace, posee sur le terrain (objectif visible devant tant qu'il n'est pas atteint)
      const x = pl.x, zs = zc(x) - largeur(x) - 0.75, y = sol(x, zs);
      const p = new THREE.Mesh(pilier, matPierre); p.position.set(x, y - 0.1, zs); balises.add(p);
      const c = creerCoffre({ matiere: pl.matiere, rarete: 'legendaire', etat: pl.atteint ? 'ouvert' : 'ferme', lumiere: false, halo: true });
      c.groupe.scale.setScalar(0.62);
      c.groupe.position.set(x, y + 2.05, zs);
      c.groupe.userData.base = y + 2.05;
      c.groupe.userData.phase = x * 0.7;
      balises.add(c.groupe);
      coffresCarte.push(c);
      const div = document.createElement('span');
      div.className = 'carte-num m-' + pl.matiere + (pl.atteint ? ' atteint' : '');
      div.textContent = String(pl.n);
      div.title = NOMS_MATIERE[pl.matiere] + ' : case ' + pl.n + (pl.atteint ? ' (atteinte)' : '');
      calque.appendChild(div);
      etiquettes.push({ div, pos: new THREE.Vector3(x, y + 3.6, zs) });
    });

    const tombe = new THREE.BoxGeometry(0.75, 0.9, 0.25); tombe.translate(0, 0.45, 0);
    const haut = new THREE.CylinderGeometry(0.375, 0.375, 0.25, 10, 1, false, 0, Math.PI); haut.rotateX(Math.PI / 2); haut.rotateZ(Math.PI / 2); haut.translate(0, 0.9, 0);
    const matTombe = new THREE.MeshLambertMaterial({ color: 0x8a847e, flatShading: true });
    /* Ronds : sprites (toujours face camera), dessines par-dessus le decor (depthTest coupe, renderOrder haut),
       ancres au bord du sentier par un piquet sur un petit socle (ou poses sur la tombe). */
    const matPiquet = new THREE.MeshLambertMaterial({ color: 0x3b2a20, flatShading: true });
    const piquet = new THREE.CylinderGeometry(0.045, 0.06, 1, 5).translate(0, 0.5, 0);
    const socle = new THREE.CylinderGeometry(0.2, 0.26, 0.14, 7).translate(0, 0.07, 0);
    // ronds : au bord du trace, cote spectateur
    const zRond = (x) => zc(x) + largeur(x) + 0.45;
    function rond(m, gris, taille, x, y, z) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texteMedaillon(m, gris), transparent: true, depthTest: false, depthWrite: false }));
      s.renderOrder = 10;
      s.scale.set(taille, taille, 1);
      s.position.set(x, y, z);
      balises.add(s);
    }
    function ancre(x, longueur) {
      const z = zRond(x), y = sol(x, z);
      const b = new THREE.Mesh(socle, matPierre); b.position.set(x, y, z); balises.add(b);
      const p = new THREE.Mesh(piquet, matPiquet); p.position.set(x, y + 0.1, z); p.scale.y = longueur; balises.add(p);
      return y + 0.1 + longueur;
    }
    parcours.forEach((p, i) => {
      // decale vers l'arriere du pas : le dernier rond ne recouvre jamais le bonhomme
      const x = (i + 1) * PAS - 1.1;
      if (p.mort) {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(tombe, matTombe), new THREE.Mesh(haut, matTombe));
        const zt = zRond(x) + 0.1;
        g.position.set(x, sol(x, zt) - 0.05, zt);
        g.rotation.z = Math.atan(pente(x)) * 0.5;
        balises.add(g);
        if (p.champion) rond(p.champion, true, 0.9, x, sol(x, zt) + 1.25 + 0.38, zt + 0.05);
      } else if (p.capture) {
        rond(Object.assign({}, p.capture, { joue: p.champion }), false, 1.6, x, ancre(x, 0.55) + 0.72, zRond(x));
      } else if (p.champion) {
        rond(Object.assign({}, p.champion, { genre: p.resultat }), false, 1.0, x, ancre(x, 0.3) + 0.45, zRond(x));
      }
    });
  }

  /* --- Boucle ------------------------------------------------------------------------ */
  function taille() {
    const l = conteneur.clientWidth || 1, h = conteneur.clientHeight || 1;
    rendu.setSize(l, h, false);
    camera.aspect = l / h;
    camera.updateProjectionMatrix();
  }
  const obs = new ResizeObserver(taille); obs.observe(conteneur); taille();

  const v = new THREE.Vector3();
  function image(t) {
    idAnim = requestAnimationFrame(image);
    if (enPause || document.hidden) { horloge = t; return; }
    const dt = Math.min(64, t - horloge); horloge = t;

    // marche : de la partie precedente a la partie actuelle
    let marche = false;
    if (xActuel !== xCible) {
      const u = dureeMarche ? Math.min(1, (t - debutMarche) / dureeMarche) : 1;
      xActuel = xDepart + (xCible - xDepart) * (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
      if (u >= 1) xActuel = xCible;
      marche = u < 1;
    }
    if (!reduit) phase += dt * (marche ? 0.011 : 0.004);
    poser(b, phase, marche);
    b.groupe.position.set(xActuel, sol(xActuel, zc(xActuel)) + 0.05 + LEVE, zc(xActuel));
    b.corps.rotation.z = -Math.atan(pente(xActuel)) * 0.35 - (marche ? 0.08 : 0);

    // camera : le bonhomme au tiers gauche, un peu de chemin derriere et devant
    if (!glisse) {
      if (Math.abs(vitesse) > 0.0005 && !reduit) {
        decalage = borner(decalage + vitesse * dt);
        vitesse *= Math.pow(0.004, dt / 1000);
      } else vitesse = 0;
      if (decalage !== 0 && t - dernierGeste > 3000) {
        decalage *= Math.pow(0.25, dt / 1000);
        if (Math.abs(decalage) < 0.02) decalage = 0;
      }
    }
    const vueX = xActuel + decalage;
    const cibleX = vueX + 5, cibleY = hauteur(vueX) + 3.2;
    const lissage = reduit || glisse ? 1 : 1 - Math.pow(0.001, dt / 1000);
    camX += (cibleX - camX) * lissage; camY += (cibleY - camY) * lissage;
    camera.position.set(camX, camY + 5.5, 27); // un peu plus haut : on voit le dessus de la corniche et les lacets
    camera.lookAt(camX, camY, 0);
    lueur.position.set(camX, camY - 4, 8);

    animes.forEach((f) => f(t, dt));
    if (!reduit) balises.children.forEach((o) => { if (o.userData.tourne) o.rotation.y += dt * 0.0012; });
    coffresCarte.forEach((c) => {
      c.animer(t, dt);
      if (reduit) return;
      const g = c.groupe, ph = g.userData.phase;
      g.rotation.y = Math.sin(t * 0.0008 + ph) * 0.35;
      g.position.y = g.userData.base + Math.sin(t * 0.0016 + ph) * 0.08;
    });
    rendu.render(scene, camera);

    // etiquettes HTML (numeros des steles)
    const l = conteneur.clientWidth, h = conteneur.clientHeight;
    // un numero ne passe jamais sous la barre du haut de l'accueil : il disparait avant
    const barre = document.getElementById('haut');
    const plafond = barre && !barre.hidden ? barre.getBoundingClientRect().bottom - conteneur.getBoundingClientRect().top + 14 : 0;
    etiquettes.forEach((e) => {
      v.copy(e.pos).project(camera);
      const dehors = v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2 || (1 - v.y) / 2 * h < plafond;
      e.div.hidden = dehors;
      if (!dehors) e.div.style.transform = 'translate(' + Math.round((v.x + 1) / 2 * l) + 'px,' + Math.round((1 - v.y) / 2 * h) + 'px)';
    });
  }
  idAnim = requestAnimationFrame(image);

  function chargerIcone(url) {
    if (!url) { b.tete.material.map.dispose(); b.tete.material.map = texteTete(null); b.tete.material.needsUpdate = true; return; }
    const img = new Image();
    img.onload = () => { b.tete.material.map.dispose(); b.tete.material.map = texteTete(img); b.tete.material.needsUpdate = true; };
    img.onerror = () => chargerIcone(null);
    img.src = url;
  }

  /* d : { parties, chaleur (0..1), icone (url ou null), marques: [{ partie, type: 'capture' | 'mort' }] } */
  function maj(d) {
    const parties = Math.max(0, d.parties | 0);
    const chaleur = Math.max(0, Math.min(1, Number(d.chaleur) || 0));
    const marques = JSON.stringify([d.marques || [], d.parcours || null]);
    const longueur = Math.max(parties + 30, 60) * PAS;
    finChemin = (Math.max(parties + 15, 20) + 10) * PAS;
    if (Math.abs(chaleur - etat.chaleur) > 0.005 || longueur > (etat.longueur || 0)) construireDecor(chaleur, longueur);
    if (parties !== etat.parties || marques !== etat.marques || Math.abs(chaleur - etat.chaleur) > 0.005) construireBalises(parties, d.marques || [], chaleur, d.parcours);
    if (parties !== etat.parties) {
      // premiere ouverture : on rejoue le dernier pas ; ensuite : de l'ancienne position a la nouvelle
      xDepart = etat.parties < 0 ? Math.max(0, parties - 1) * PAS : xActuel;
      xCible = parties * PAS;
      xActuel = xDepart;
      debutMarche = performance.now() + (etat.parties < 0 ? 400 : 150);
      dureeMarche = reduit ? 0 : 1400 + Math.min(4, Math.abs(xCible - xDepart) / PAS) * 500;
      if (etat.parties < 0) { camX = xDepart + 5; camY = hauteur(xDepart) + 3.2; }
    }
    if (d.icone !== etat.icone) chargerIcone(d.icone);
    etat = { parties, chaleur, icone: d.icone, marques, longueur: Math.max(longueur, etat.longueur || 0) };
  }

  return {
    maj,
    pause(oui) { enPause = !!oui; },
    detruire() {
      cancelAnimationFrame(idAnim); obs.disconnect();
      viderGroupe(decor); viderGroupe(balises);
      etiquettes.forEach((e) => e.div.remove());
      rendu.dispose(); rendu.domElement.remove();
    }
  };
}

window.CarteRun = { creer, hauteur };
window.dispatchEvent(new Event('carte-prete'));
