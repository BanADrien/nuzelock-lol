/* Icones des styles de build : un SVG par style, lisible de 16 a 48 px.
   iconeStyle(code, taille, etat) -> element <svg> ; etat : 'vivant' (couleur), 'mort' (gris barre),
   'restant' (contour seul, style jamais obtenu). Dessins maison, pas d'icones officielles. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.IconesStyles = fabrique();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var CONTOUR = '#2a160c';

  // Etoile a n branches (coup critique, etincelle)
  function etoile(cx, cy, rExt, rInt, n, depart) {
    var pts = [];
    for (var i = 0; i < n * 2; i++) {
      var a = (depart || -90) * Math.PI / 180 + i * Math.PI / n;
      var r = i % 2 ? rInt : rExt;
      pts.push((cx + r * Math.cos(a)).toFixed(2) + ' ' + (cy + r * Math.sin(a)).toFixed(2));
    }
    return 'M' + pts.join(' L') + ' Z';
  }

  /* Formes de base sur une grille 24 x 24 : [chemin, couleur, detail]
     detail = trait de relief, omis en contour seul */
  var FORMES = {
    epee: [
      ['M21 3 L21 6.6 L11.2 16.4 L7.6 12.8 L17.4 3 Z', '#dfe5ec'],
      ['M20.2 3.8 L10.4 13.6', '#ffffff', true, 'trait'],
      ['M4.6 12.4 L6.2 10.8 L13.2 17.8 L11.6 19.4 Z', '#d9a63a'],
      ['M8.6 15.4 L4.2 19.8 L5.4 21 L9.8 16.6 Z', '#7a4a2a'],
      ['M3.6 21.9 a1.5 1.5 0 1 1 0.01 0 Z', '#d9a63a']
    ],
    epeeRouge: [
      ['M21 3 L21 6.6 L11.2 16.4 L7.6 12.8 L17.4 3 Z', '#e8473b'],
      ['M20.2 3.8 L10.4 13.6', '#ffb3a8', true, 'trait'],
      ['M4.6 12.4 L6.2 10.8 L13.2 17.8 L11.6 19.4 Z', '#3a2416'],
      ['M8.6 15.4 L4.2 19.8 L5.4 21 L9.8 16.6 Z', '#7a1f18'],
      ['M3.6 21.9 a1.5 1.5 0 1 1 0.01 0 Z', '#3a2416']
    ],
    bouclier: [
      ['M12 2 L20 5 V11 C20 16.5 16.5 20 12 22 C7.5 20 4 16.5 4 11 V5 Z', '#4f86cc'],
      ['M12 4.6 L17.6 6.7 V11 C17.6 15 15.2 17.9 12 19.4 Z', '#8db8ee', true]
    ],
    bouclierBrise: [
      ['M12 2 L20 5 V11 C20 16.5 16.5 20 12 22 C7.5 20 4 16.5 4 11 V5 Z', '#7d8fa6'],
      ['M12.5 2.6 L10.4 8.6 L14 11.4 L10.8 16.4 L12 21.4', 'none', true, 'fissure']
    ],
    coeur: [
      ['M12 21 C12 21 3 15.5 3 9.2 C3 6.1 5.2 4 7.8 4 C9.7 4 11.1 5.1 12 6.6 C12.9 5.1 14.3 4 16.2 4 C18.8 4 21 6.1 21 9.2 C21 15.5 12 21 12 21 Z', '#e23b3b'],
      ['M7.4 7 a1.8 1.8 0 1 0 0.01 0 Z', '#ff9a8f', true]
    ],
    coeurRose: [
      ['M12 21 C12 21 3 15.5 3 9.2 C3 6.1 5.2 4 7.8 4 C9.7 4 11.1 5.1 12 6.6 C12.9 5.1 14.3 4 16.2 4 C18.8 4 21 6.1 21 9.2 C21 15.5 12 21 12 21 Z', '#ff79ad'],
      ['M7.4 7 a1.8 1.8 0 1 0 0.01 0 Z', '#ffd1e3', true]
    ],
    eclair: [['M14 1.5 L4.5 13.5 H11 L9.5 22.5 L19.5 10 H13 Z', '#ffcf2e']],
    orbe: [
      ['M12 3.5 a8.5 8.5 0 1 1 -0.01 0 Z', '#6d4dff'],
      ['M12 6 a6 6 0 0 1 0 12 a3 3 0 0 1 0 -6 a3 3 0 0 0 0 -6 Z', '#b9a6ff', true],
      ['M8.6 9.3 a1.3 1.3 0 1 0 0.01 0 Z', '#ece6ff', true]
    ],
    flamme: [
      ['M12 1.5 C13.2 6 18.5 8.2 18.5 14.4 A6.5 6.5 0 0 1 5.5 14.4 C5.5 11.2 7.2 9.4 8.8 7.8 C9.1 10 10.2 11.1 11.5 11.4 C10.7 7.8 11.4 4.2 12 1.5 Z', '#ff6f1a'],
      ['M12 11.6 C13.2 13.8 15.2 14.4 15.2 16.6 A3.2 3.2 0 0 1 8.8 16.6 C8.8 15 10.4 13.8 12 11.6 Z', '#ffd23f', true]
    ],
    critique: [
      [etoile(12, 12, 11, 4.2, 8, -90), '#ff8a1f'],
      [etoile(12, 12, 6, 2.6, 8, -67.5), '#ffe27a', true]
    ],
    etincelle: [[etoile(12, 12, 10.5, 2.6, 4, -90), '#fff0a0']]
  };

  // Composition par style : forme principale, puis medaillon en bas a droite (petit)
  var GRAND = '', MEDAILLON = 'translate(11.5 11.5) scale(.52)', COIN = 'translate(-1 -1) scale(.42)';
  var STYLES = {
    ad_critique: [['critique', GRAND]],
    ad_letalite: [['bouclierBrise', GRAND], ['epeeRouge', GRAND]],
    ad_onhit: [['epee', GRAND], ['eclair', MEDAILLON]],
    ad_bruiser: [['epee', GRAND], ['coeur', MEDAILLON]],
    ap_burst: [['orbe', GRAND]],
    ap_dps: [['orbe', GRAND], ['flamme', MEDAILLON]],
    ap_bruiser: [['coeur', GRAND], ['orbe', MEDAILLON]],
    ap_onhit: [['orbe', GRAND], ['eclair', MEDAILLON]],
    ap_tank: [['orbe', GRAND], ['bouclier', MEDAILLON]],
    tank: [['bouclier', GRAND]],
    tank_pv: [['coeur', GRAND], ['bouclier', MEDAILLON]],
    hybride: [['epee', GRAND], ['orbe', MEDAILLON]],
    enchanteur: [['coeurRose', GRAND], ['etincelle', MEDAILLON], ['etincelle', COIN]]
  };

  function noeud(nom, attrs) {
    var n = document.createElementNS(NS, nom);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  function iconeStyle(code, taille, etat) {
    etat = etat || 'vivant';
    var t = taille || 20;
    var svg = noeud('svg', { viewBox: '-1 -1 26 26', width: t, height: t, 'class': 'ico-style ico-style-' + etat, 'aria-hidden': 'true', focusable: 'false' });
    var couches = STYLES[code] || [['orbe', GRAND]];
    var gris = etat === 'mort', vide = etat === 'restant';
    couches.forEach(function (c, i) {
      var g = noeud('g', c[1] ? { transform: c[1] } : {});
      var medaillon = !!c[1];
      (FORMES[c[0]] || []).forEach(function (p) {
        var chemin = p[0], couleur = p[1], detail = p[2], genre = p[3];
        if (vide && detail) return;
        var a = { d: chemin, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };
        if (genre === 'trait') {
          if (gris) return;
          a.fill = 'none'; a.stroke = couleur; a['stroke-width'] = 1.1; a.opacity = '.8';
        } else if (genre === 'fissure') {
          a.fill = 'none'; a.stroke = CONTOUR; a['stroke-width'] = 1.7;
        } else if (vide) {
          a.fill = 'none'; a.stroke = couleur; a['stroke-width'] = medaillon ? 3 : 1.6;
        } else {
          a.fill = gris ? (detail ? '#a39790' : '#857870') : couleur;
          if (!detail) { a.stroke = CONTOUR; a['stroke-width'] = medaillon ? 3.2 : 1.3; a['paint-order'] = 'stroke'; }
        }
        g.appendChild(noeud('path', a));
      });
      // medaillon detache de la forme principale par un anneau sombre
      if (medaillon && !vide && i > 0) g.setAttribute('class', 'medaillon');
      svg.appendChild(g);
    });
    if (gris) svg.appendChild(noeud('path', { d: 'M2.5 21.5 L21.5 2.5', stroke: '#d0443a', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' }));
    return svg;
  }

  return { iconeStyle: iconeStyle, CODES: Object.keys(STYLES) };
}));
