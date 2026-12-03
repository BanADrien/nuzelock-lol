/* Maquette tour 3 : accueil (comme avant) et boutique, style pixel colore.
   Meme structure pour les trois variantes ; seuls variante.js (rendu de la carte), style.css et assets\ changent. */
(function () {
  'use strict';
  var D = window.NZL, V = window.VARIANTE || {};
  var argent = D.argent;
  var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, attrs, enfants) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'classe') n.className = v;
      else if (k === 'texte') n.textContent = v;
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    (enfants || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function nombre(n) { return n.toLocaleString('fr-FR'); }

  // Sprite pixel d'asset ; si le fichier manque, un repli dessine en CSS
  function sprite(nom, classe) {
    var i = el('img', { src: 'assets/' + nom + '.png', alt: '', classe: 'sprite ' + (classe || ''), draggable: 'false' });
    i.addEventListener('error', function () { i.replaceWith(el('span', { classe: 'sprite repli ' + (classe || ''), 'aria-hidden': 'true' })); });
    return i;
  }
  // Vrai portrait Data Dragon (route /portrait du serveur de concepts)
  function portrait(id, classe) {
    var s = el('span', { classe: 'portrait ' + (classe || '') });
    var img = el('img', { src: '/portrait/' + encodeURIComponent(id) + '.png', alt: '', draggable: 'false' });
    img.addEventListener('error', function () { img.remove(); s.textContent = id.slice(0, 2); });
    s.appendChild(img);
    return s;
  }
  var minuterie = null;
  function alerte(texte) {
    var a = document.getElementById('alerte');
    a.textContent = texte; a.hidden = false;
    clearTimeout(minuterie); minuterie = setTimeout(function () { a.hidden = true; }, 2600);
  }

  /* --- Accueil : carte + HUD ------------------------------------------------------------ */
  var corps = document.body;
  corps.dataset.vue = 'accueil';
  corps.appendChild(el('div', { classe: 'carte', id: 'carte', 'aria-hidden': 'true' }));
  corps.appendChild(el('div', { classe: 'calque', id: 'calque', 'aria-hidden': 'true' }));
  corps.appendChild(el('div', { classe: 'voile-carte', 'aria-hidden': 'true' }));

  var solde = el('b', { id: 'argent', texte: nombre(argent) });
  corps.appendChild(el('header', { classe: 'haut' }, [
    el('div', { classe: 'joueur cadre' }, [
      el('p', { classe: 'pseudo' }, [D.pseudo.nom, el('span', { classe: 'tag', texte: '#' + D.pseudo.tag })]),
      el('p', { classe: 'rang' }, [D.rang.texte, el('span', { classe: 'lp', texte: D.rang.lp + ' LP' })]),
      el('p', { classe: 'sous', texte: D.parties + ' parties sur cette run' })
    ]),
    el('nav', { classe: 'menu', 'aria-label': 'Pages' }, [
      ['equipe', 'Equipe'], ['bestiaire', 'Bestiaire'], ['boutique', 'Boutique'], ['coffres', 'Coffres'], ['parametres', 'Parametres']
    ].map(function (x) {
      return el('button', { type: 'button', classe: 'onglet bouton', 'data-vue': x[0], onclick: function () {
        if (x[0] === 'boutique') ouvrirBoutique(); else alerte(x[1] + ' : ecran montre au prochain tour.');
      } }, [x[1]]);
    })),
    el('p', { classe: 'bourse cadre' }, [sprite('piece', 'piece'), solde])
  ]));

  // podium : 2e, 1er, 3e
  var ol = el('ol', { classe: 'steles' });
  [[1, 'p2'], [0, 'p1'], [2, 'p3']].forEach(function (x) {
    var c = D.podium[x[0]];
    ol.appendChild(el('li', { classe: 'stele ' + x[1] }, [
      el('span', { classe: 'place', texte: String(x[0] + 1) }),
      portrait(c.id, 'tete'),
      el('span', { classe: 'nom', texte: c.nom }),
      el('span', { classe: 'nb', texte: c.victoires + ' victoires' })
    ]));
  });
  corps.appendChild(el('section', { classe: 'podium', 'aria-labelledby': 't-podium' }, [el('h2', { id: 't-podium', texte: 'Plus de victoires' }), ol]));
  corps.appendChild(el('button', { type: 'button', classe: 'lancer', onclick: function () { alerte('Ici : choix du champion pour la partie ' + (D.parties + 1) + '.'); } }, [
    el('span', { classe: 'lancer-texte', texte: 'LANCER' }), el('small', { texte: 'partie ' + (D.parties + 1) })
  ]));
  corps.appendChild(el('p', { classe: 'alerte', id: 'alerte', role: 'status', hidden: true }));

  /* --- Boutique ------------------------------------------------------------------------ */
  var panneau = el('section', { classe: 'panneau cadre', hidden: true, 'aria-labelledby': 'panneau-titre' });
  var corpsPanneau = el('div', { classe: 'panneau-corps' });
  panneau.appendChild(el('header', { classe: 'panneau-tete' }, [
    el('h2', { id: 'panneau-titre', tabindex: '-1', texte: 'Boutique' }),
    el('button', { type: 'button', classe: 'retour bouton', onclick: fermer }, ['Retour a la carte'])
  ]));
  panneau.appendChild(corpsPanneau);
  corps.appendChild(panneau);

  function ouvrirBoutique() {
    corps.dataset.vue = 'boutique';
    panneau.hidden = false;
    rendreBoutique();
    document.getElementById('panneau-titre').focus();
  }
  function fermer() { corps.dataset.vue = 'accueil'; panneau.hidden = true; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panneau.hidden) fermer(); });

  function rendreBoutique() {
    while (corpsPanneau.firstChild) corpsPanneau.removeChild(corpsPanneau.firstChild);
    var soldeB = el('b', { texte: nombre(argent) });
    corpsPanneau.appendChild(el('div', { classe: 'solde-boutique' }, [sprite('piece', 'piece grande'), soldeB, el('span', { texte: 'pieces' })]));
    corpsPanneau.appendChild(el('p', { classe: 'consigne', texte: 'Des ameliorations pour toutes tes runs.' }));
    var liste = el('ul', { classe: 'etal' });
    D.ameliorations.forEach(function (a) {
      var max = a.niveau >= a.prix.length, prix = max ? null : a.prix[a.niveau], manque = prix ? prix - argent : 0;
      var pips = el('span', { classe: 'niveaux', role: 'img', 'aria-label': 'Niveau ' + a.niveau + ' sur ' + a.prix.length });
      for (var i = 0; i < a.prix.length; i++) pips.appendChild(el('i', { classe: i < a.niveau ? 'plein' : '' }));
      var bouton = el('button', { type: 'button', classe: 'acheter bouton', disabled: max || manque > 0, onclick: function (ev) {
        argent -= prix; a.niveau++;
        pieceVolante(ev.currentTarget);
        document.getElementById('argent').textContent = nombre(argent);
        rendreBoutique();
        alerte(a.nom + ' : niveau ' + a.niveau + '.');
      } }, max ? ['Au maximum'] : [sprite('piece', 'piece mini'), nombre(prix)]);
      liste.appendChild(el('li', { classe: 'article cadre' + (max ? ' fini' : '') }, [
        sprite(a.code, 'icone'),
        el('div', { classe: 'article-texte' }, [el('h3', { texte: a.nom }), el('p', { texte: a.effet }), pips]),
        el('div', { classe: 'article-achat' }, [bouton, !max && manque > 0 ? el('span', { classe: 'manque', texte: 'Il manque ' + nombre(manque) }) : null])
      ]));
    });
    corpsPanneau.appendChild(liste);
  }
  // une piece saute du bouton vers le solde (reponse a l'achat)
  function pieceVolante(depuis) {
    if (reduit || !depuis) return;
    var r = depuis.getBoundingClientRect(), cible = document.querySelector('.solde-boutique') || document.getElementById('argent');
    var c = cible.getBoundingClientRect();
    var p = sprite('piece', 'piece volante');
    p.style.left = (r.left + r.width / 2) + 'px'; p.style.top = r.top + 'px';
    corps.appendChild(p);
    p.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(' + (c.left - r.left) + 'px,' + (c.top - r.top) + 'px)' }],
      { duration: 520, easing: 'steps(8, end)' }).onfinish = function () { p.remove(); };
  }

  /* --- Carte : vraie carte de l'appli, rendu propre a la variante ----------------------- */
  function lancerCarte() {
    if (!window.CarteRun) return;
    try {
      var carte = window.CarteRun.creer(document.getElementById('carte'), document.getElementById('calque'), { pixel: V.pixel, palette: V.palette });
      carte.maj({ parties: D.parties, chaleur: D.rang.chaleur, icone: null, parcours: D.parcours });
    } catch (e) { /* WebGL absent : fond seul */ }
  }
  if (window.CarteRun) lancerCarte(); else window.addEventListener('carte-prete', lancerCarte, { once: true });
})();
