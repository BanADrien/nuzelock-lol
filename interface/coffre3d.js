/* Coffre 3D low-poly (Three.js), sans fichier externe.
   - creerCoffre({ matiere, rarete, etat }) : le modele seul, a poser dans une scene (carte du chemin).
     matiere : 'bois' | 'metal' | 'or' | 'diamant' (type de coffre).
     etat : 'ferme' | 'ouvert' (couvercle ouvert + lueur) | 'vide' (deja ouvert, plus de lueur).
     rarete : 'commun' | 'rare' | 'epique' | 'legendaire' (couleur des ferrures et de la lueur).
   - sceneCoffre(conteneur, options) : petite scene autonome pour l'ecran d'ouverture :
     ouvrir(rarete) -> Promise (le coffre tremble, le couvercle s'ouvre, un faisceau sort).
   Expose aussi window.Coffre3D pour les scripts classiques (evenement 'coffre-pret'). */
import * as THREE from '/lib/three.module.js';

export const TEINTES = {
  commun: { metal: 0x8d9094, lueur: 0xfff1d0, rugosite: 0.5, metallisme: 0.75 },
  rare: { metal: 0x4f86c6, lueur: 0x7cc4ff, rugosite: 0.35, metallisme: 0.85 },
  epique: { metal: 0x9a5fd0, lueur: 0xd39bff, rugosite: 0.35, metallisme: 0.85 },
  legendaire: { metal: 0xe2a93b, lueur: 0xffcf5a, rugosite: 0.25, metallisme: 1 }
};

/* Matiere du coffre (type) : caisse, joints, ferrures, lueur de repos (halo sur la carte).
   bois : planches et fer ; metal : acier plein ; or : or massif ; diamant : cristal bleute, ferrures argent. */
export const MATIERES = {
  bois: { caisse: 0x7b4a27, rugCaisse: 0.85, metCaisse: 0, fonce: 0x3d2414, ferrure: 0x6f7378, rugFer: 0.5, metFer: 0.75, halo: 0xffd9a0 },
  // pas de carte d'environnement : metallisme modere, sinon le metal sort presque noir
  metal: { caisse: 0xaab2bb, rugCaisse: 0.45, metCaisse: 0.45, fonce: 0x3a4048, ferrure: 0x5d636b, rugFer: 0.4, metFer: 0.55, halo: 0xdfe8f2 },
  or: { caisse: 0xf2bb3f, rugCaisse: 0.4, metCaisse: 0.4, fonce: 0x7a5414, ferrure: 0xfff2c2, rugFer: 0.35, metFer: 0.45, halo: 0xffcf5a },
  diamant: { caisse: 0x8fe0ff, rugCaisse: 0.05, metCaisse: 0.1, fonce: 0x1f5d7a, ferrure: 0xe9f6ff, rugFer: 0.15, metFer: 1, halo: 0x8fe6ff, cristal: true }
};

// Halo additif partage (degrade radial blanc, teinte par le materiau)
let haloPartage = null;
function texteHalo() {
  if (haloPartage) return haloPartage;
  const t = 64, cv = document.createElement('canvas');
  cv.width = cv.height = t;
  const g = cv.getContext('2d');
  const d = g.createRadialGradient(t / 2, t / 2, 1, t / 2, t / 2, t / 2);
  d.addColorStop(0, 'rgba(255,255,255,1)'); d.addColorStop(0.35, 'rgba(255,255,255,.35)'); d.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = d; g.fillRect(0, 0, t, t);
  haloPartage = new THREE.CanvasTexture(cv);
  return haloPartage;
}

// Dimensions (unite = largeur 1.6)
const L = 1.6, H = 0.86, P = 1.0, R = P / 2;
const OUVERT = -1.95;

export function creerCoffre(options) {
  options = options || {};
  const groupe = new THREE.Group();
  const bois = new THREE.MeshStandardMaterial({ color: 0x7b4a27, roughness: 0.85, metalness: 0, flatShading: true });
  const boisFonce = new THREE.MeshStandardMaterial({ color: 0x3d2414, roughness: 0.9, metalness: 0, flatShading: true });
  const metal = new THREE.MeshStandardMaterial({ color: 0x8d9094, roughness: 0.45, metalness: 0.8, flatShading: true });
  const interieur = new THREE.MeshStandardMaterial({ color: 0x1a0f08, emissive: 0x000000, roughness: 1 });
  const aJeter = [bois, boisFonce, metal, interieur];
  function geo(g) { aJeter.push(g); return g; }
  function boite(l, h, p, mat, x, y, z) {
    const m = new THREE.Mesh(geo(new THREE.BoxGeometry(l, h, p)), mat);
    m.position.set(x, y, z);
    return m;
  }

  // caisse : trois planches empilees, joints sombres, fond interieur
  const caisse = new THREE.Group(); groupe.add(caisse);
  const hp = (H - 0.04) / 3;
  for (let i = 0; i < 3; i++) caisse.add(boite(L, hp, P, bois, 0, hp / 2 + i * (hp + 0.02), 0));
  caisse.add(boite(L - 0.02, 0.03, P - 0.02, boisFonce, 0, hp + 0.01, 0));
  caisse.add(boite(L - 0.02, 0.03, P - 0.02, boisFonce, 0, 2 * hp + 0.03, 0));
  const fond = boite(L - 0.16, 0.02, P - 0.16, interieur, 0, H + 0.005, 0); caisse.add(fond);
  // coins et bandes de ferrure
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) caisse.add(boite(0.11, H + 0.02, 0.11, metal, sx * (L / 2 - 0.035), H / 2, sz * (P / 2 - 0.035)));
  for (const x of [-0.42, 0.42]) caisse.add(boite(0.13, H + 0.01, P + 0.03, metal, x, H / 2, 0));
  // serrure
  caisse.add(boite(0.3, 0.32, 0.05, metal, 0, H - 0.2, P / 2 + 0.02));
  caisse.add(boite(0.05, 0.11, 0.02, boisFonce, 0, H - 0.22, P / 2 + 0.05));

  // couvercle bombe : pivot sur la charniere arriere
  const pivot = new THREE.Group(); pivot.position.set(0, H, -R); groupe.add(pivot);
  const couvercle = new THREE.Group(); couvercle.position.set(0, 0, R); pivot.add(couvercle);
  const voute = new THREE.CylinderGeometry(R, R, L, 7, 1, false, 0, Math.PI);
  voute.rotateZ(Math.PI / 2);
  couvercle.add(new THREE.Mesh(geo(voute), bois));
  // dessous du couvercle (plat sombre) pour ne pas voir a travers une fois ouvert
  const dessous = new THREE.Mesh(geo(new THREE.PlaneGeometry(L, P)), boisFonce);
  dessous.rotation.x = Math.PI / 2; couvercle.add(dessous);
  for (const x of [-0.42, 0.42, -(L / 2 - 0.03), L / 2 - 0.03]) {
    const bande = new THREE.CylinderGeometry(R + 0.025, R + 0.025, x === 0.42 || x === -0.42 ? 0.13 : 0.07, 7, 1, false, 0, Math.PI);
    bande.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(geo(bande), metal); m.position.x = x; couvercle.add(m);
  }
  const moraillon = boite(0.16, 0.2, 0.05, metal, 0, -0.02, R + 0.03); couvercle.add(moraillon);

  // lueur interieure (visible seulement ouvert)
  // lumiere : false sur la carte (plusieurs coffres : pas de lampe par coffre, un halo suffit)
  const lumiere = new THREE.PointLight(0xffcf5a, 0, 4, 1.5); lumiere.position.set(0, H + 0.35, 0);
  if (options.lumiere !== false) groupe.add(lumiere);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texteHalo(), color: 0xffcf5a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set(2.6, 2.6, 1); halo.position.set(0, H + 0.45, 0);
  if (options.halo) groupe.add(halo);
  aJeter.push(halo.material);

  let etat = 'ferme', rarete = 'commun', angle = 0, cible = 0, secousse = 0, eclat = 0, matiere = null;
  function appliquerMatiere(m) {
    matiere = MATIERES[m] ? m : null;
    if (!matiere) return;
    const t = MATIERES[matiere];
    bois.color.setHex(t.caisse); bois.roughness = t.rugCaisse; bois.metalness = t.metCaisse;
    boisFonce.color.setHex(t.fonce);
    metal.color.setHex(t.ferrure); metal.roughness = t.rugFer; metal.metalness = t.metFer;
    // cristal : un peu translucide et lumineux de lui-meme
    bois.transparent = !!t.cristal; bois.opacity = t.cristal ? 0.82 : 1;
    bois.emissive.setHex(t.cristal ? 0x1a6a8a : 0x000000); bois.emissiveIntensity = t.cristal ? 0.5 : 0;
    bois.needsUpdate = true;
    halo.material.color.setHex(t.halo);
  }
  // rarete de l'objet : couleur de la lueur ; sans matiere, aussi la couleur des ferrures (ancien rendu)
  function appliquerRarete(r) {
    rarete = TEINTES[r] ? r : 'commun';
    const t = TEINTES[rarete];
    if (!matiere) { metal.color.setHex(t.metal); metal.roughness = t.rugosite; metal.metalness = t.metallisme; halo.material.color.setHex(t.lueur); }
    lumiere.color.setHex(t.lueur);
  }
  function definirEtat(e, immediat) {
    etat = e === 'ouvert' || e === 'vide' ? e : 'ferme';
    cible = etat === 'ferme' ? 0 : OUVERT;
    if (immediat) angle = cible;
    eclat = etat === 'ouvert' ? 1 : 0;
    interieur.emissive.setHex(etat === 'ouvert' ? TEINTES[rarete].lueur : 0x000000);
    interieur.emissiveIntensity = etat === 'ouvert' ? 0.9 : 0;
  }
  appliquerMatiere(options.matiere);
  appliquerRarete(options.rarete);
  definirEtat(options.etat, true);

  return {
    groupe,
    get etat() { return etat; },
    definirEtat,
    definirRarete(r) { appliquerRarete(r); definirEtat(etat, false); },
    definirMatiere(m) { appliquerMatiere(m); appliquerRarete(rarete); },
    secouer(duree) { secousse = duree || 900; },
    // a appeler a chaque image ; dt en ms
    animer(t, dt) {
      angle += (cible - angle) * Math.min(1, dt / 140);
      pivot.rotation.x = angle;
      if (secousse > 0) {
        secousse -= dt;
        const f = Math.max(0, secousse) / 900;
        groupe.rotation.z = Math.sin(t * 0.06) * 0.06 * f;
        caisse.position.y = Math.abs(Math.sin(t * 0.045)) * 0.03 * f;
      } else { groupe.rotation.z = 0; caisse.position.y = 0; }
      lumiere.intensity = eclat * (2.2 + Math.sin(t * 0.004) * 0.4);
      halo.material.opacity = eclat * (0.55 + Math.sin(t * 0.003) * 0.15);
    },
    detruire() { aJeter.forEach((x) => x.dispose()); }
  };
}

/* Scene autonome pour l'ecran d'ouverture. */
export function sceneCoffre(conteneur, options) {
  options = options || {};
  const reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rendu = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  rendu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  rendu.setClearColor(0x000000, 0);
  rendu.outputColorSpace = THREE.SRGBColorSpace;
  conteneur.appendChild(rendu.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(2.4, 2.3, 4.1); camera.lookAt(0, 0.55, 0);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x2a1d16, 1.4));
  const cle = new THREE.DirectionalLight(0xffffff, 2.2); cle.position.set(3, 5, 4); scene.add(cle);
  const contre = new THREE.DirectionalLight(0x88aaff, 0.6); contre.position.set(-4, 2, -3); scene.add(contre);
  const coffre = creerCoffre({ rarete: options.rarete || 'commun', matiere: options.matiere, etat: 'ferme' });
  scene.add(coffre.groupe);

  // faisceau : cone ouvert additif, sort du coffre
  const coneGeo = new THREE.CylinderGeometry(0.9, 0.55, 3, 16, 1, true); coneGeo.translate(0, 1.5, 0);
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xffcf5a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const faisceau = new THREE.Mesh(coneGeo, coneMat); faisceau.position.y = H; faisceau.scale.y = 0.01; scene.add(faisceau);
  // poussiere lumineuse
  const n = 60, pos = new Float32Array(n * 3), vit = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 1.2; pos[i * 3 + 1] = H + Math.random() * 2.5; pos[i * 3 + 2] = (Math.random() - 0.5) * 0.8; vit[i] = 0.3 + Math.random() * 0.7; }
  const ptsGeo = new THREE.BufferGeometry(); ptsGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const ptsMat = new THREE.PointsMaterial({ color: 0xffcf5a, size: 0.05, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pts = new THREE.Points(ptsGeo, ptsMat); scene.add(pts);

  function taille() {
    const l = conteneur.clientWidth || 1, h = conteneur.clientHeight || 1;
    rendu.setSize(l, h, false); camera.aspect = l / h; camera.updateProjectionMatrix();
  }
  const obs = new ResizeObserver(taille); obs.observe(conteneur); taille();

  let horloge = performance.now(), id = 0, lumineux = 0, flotte = true;
  function image(t) {
    id = requestAnimationFrame(image);
    const dt = Math.min(64, t - horloge); horloge = t;
    coffre.animer(t, dt);
    if (flotte && !reduit) coffre.groupe.rotation.y = Math.sin(t * 0.0006) * 0.25;
    faisceau.scale.y += ((lumineux ? 1 : 0.01) - faisceau.scale.y) * Math.min(1, dt / 220);
    coneMat.opacity += ((lumineux ? 0.38 + Math.sin(t * 0.005) * 0.06 : 0) - coneMat.opacity) * Math.min(1, dt / 200);
    ptsMat.opacity = coneMat.opacity * 2;
    if (lumineux && !reduit) {
      for (let i = 0; i < n; i++) { pos[i * 3 + 1] += vit[i] * dt * 0.0012; if (pos[i * 3 + 1] > H + 2.8) pos[i * 3 + 1] = H; }
      ptsGeo.attributes.position.needsUpdate = true;
    }
    rendu.render(scene, camera);
  }
  id = requestAnimationFrame(image);
  function attendre(ms) { return new Promise((r) => setTimeout(r, reduit ? 0 : ms)); }

  return {
    coffre,
    // le coffre tremble, s'ouvre, le faisceau sort a la couleur de la rarete
    ouvrir(rarete) {
      coffre.definirRarete(rarete);
      const teinte = TEINTES[TEINTES[rarete] ? rarete : 'commun'].lueur;
      coneMat.color.setHex(teinte); ptsMat.color.setHex(teinte);
      flotte = false; coffre.groupe.rotation.y = 0.15;
      coffre.secouer(rarete === 'legendaire' ? 1300 : 900);
      return attendre(rarete === 'legendaire' ? 1300 : 900).then(() => {
        coffre.definirEtat('ouvert');
        lumineux = 1;
        return attendre(650);
      });
    },
    detruire() {
      cancelAnimationFrame(id); obs.disconnect();
      coffre.detruire(); coneGeo.dispose(); coneMat.dispose(); ptsGeo.dispose(); ptsMat.dispose();
      rendu.dispose(); rendu.domElement.remove();
    }
  };
}

window.Coffre3D = { creerCoffre, sceneCoffre, TEINTES, MATIERES };
window.dispatchEvent(new Event('coffre-pret'));
