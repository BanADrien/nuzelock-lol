/* Maquette tour 2 : meme structure pour les trois directions, seule la feuille de style (et les
   images de assets\) change. Donnees fictives (donnees.js), rien n'est sauvegarde.
   Ecrans : accueil (carte 3D reelle), boutique, collection (+ fiche, onglet Objets). */
(function () {
  'use strict';
  var D = window.NZL;
  var etat = { vue: 'accueil', onglet: 'vivants', argent: D.argent };
  var sceneCoffre = null;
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
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function nombre(n) { return n.toLocaleString('fr-FR'); }
  function pluriel(n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); }

  // Image d'asset, avec repli dessine en CSS si le fichier manque
  function image(nom, classe, repli) {
    var i = el('img', { src: 'assets/' + nom + '.png', alt: '', classe: classe, draggable: 'false' });
    i.addEventListener('error', function () {
      var r = el('span', { classe: classe + ' repli ' + (repli || 'repli-' + nom), 'aria-hidden': 'true' });
      if (i.parentNode) i.parentNode.replaceChild(r, i);
    });
    return i;
  }
  function piece() { return image('piece', 'ico-piece', 'repli-piece'); }

  // Medaillon de champion : vrai portrait (route /portrait du serveur de concepts), initiales seulement s'il manque
  function medaillon(c, taille) {
    var s = el('span', { classe: 'medaillon ' + (taille || '') + (c.vivant === false ? ' mort' : ''), 'aria-hidden': 'true' });
    var img = document.createElement('img'); img.alt = ''; img.src = '/portrait/' + encodeURIComponent(c.id || c.nom) + '.png';
    img.addEventListener('error', function () { img.remove(); s.textContent = c.nom.slice(0, 2); });
    s.appendChild(img);
    return s;
  }

  /* --- Petites icones d'ameliorations (SVG, trait commun) ------------------------------- */
  var GLYPHES = {
    lame: 'M6 26 L22 10 L26 6 L24 12 L10 28 Z M8 22 L12 26',
    lien: 'M8 16 a6 6 0 0 1 6 -6 h4 M24 16 a6 6 0 0 1 -6 6 h-4 M12 16 h8',
    bourse: 'M10 12 h12 l3 12 a3 3 0 0 1 -3 3 h-12 a3 3 0 0 1 -3 -3 Z M12 12 l2 -5 h4 l2 5',
    filet: 'M6 8 h20 M6 8 l4 18 h12 l4 -18 M9 14 h14 M10 20 h12 M13 8 l2 18 M19 8 l-2 18',
    trefle: 'M16 16 a4 4 0 1 1 0 -8 a4 4 0 1 1 0 8 a4 4 0 1 1 8 0 a4 4 0 1 1 -8 0 a4 4 0 1 1 0 8 a4 4 0 1 1 0 -8 a4 4 0 1 1 -8 0 a4 4 0 1 1 8 0 M16 16 l3 11',
    endurance: 'M6 26 L13 12 L17 19 L21 10 L27 26 Z M19 13 l2 -3 l2 3'
  };
  function glyphe(code) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 32 32'); s.setAttribute('class', 'glyphe'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', GLYPHES[code] || 'M8 8 h16 v16 h-16 Z');
    s.appendChild(p);
    return s;
  }

  /* --- Retour de clic : un eclat la ou on clique, seulement sur ce qui est cliquable ---- */
  document.addEventListener('pointerdown', function (ev) {
    var cible = ev.target.closest('button:not([disabled]), [role="tab"]');
    if (!cible || reduit) return;
    var e = el('span', { classe: 'eclat', 'aria-hidden': 'true' });
    e.style.left = ev.clientX + 'px'; e.style.top = ev.clientY + 'px';
    document.body.appendChild(e);
    setTimeout(function () { e.remove(); }, 650);
  });

  var minuteurAlerte = 0;
  function alerte(texte) {
    var a = document.getElementById('alerte');
    a.textContent = texte; a.hidden = false;
    a.classList.remove('entre'); void a.offsetWidth; a.classList.add('entre');
    clearTimeout(minuteurAlerte);
    minuteurAlerte = setTimeout(function () { a.hidden = true; }, 3200);
  }

  /* --- Squelette ------------------------------------------------------------------------ */
  var corps = document.body;
  corps.appendChild(el('div', { classe: 'carte', id: 'carte', 'aria-hidden': 'true' }));
  corps.appendChild(el('div', { classe: 'calque', id: 'calque', 'aria-hidden': 'true' }));
  corps.appendChild(el('div', { classe: 'voile-carte', 'aria-hidden': 'true' }));

  var bourseValeur = el('b', { id: 'argent', texte: nombre(etat.argent) });
  var hud = el('header', { classe: 'hud' }, [
    el('div', { classe: 'joueur' }, [
      el('span', { classe: 'icone-joueur', 'aria-hidden': 'true' }, ['B']),
      el('div', { classe: 'joueur-texte' }, [
        el('p', { classe: 'pseudo' }, [D.pseudo.nom, el('span', { classe: 'tag', texte: '#' + D.pseudo.tag })]),
        el('p', { classe: 'rang' }, [D.rang.texte, el('span', { classe: 'lp', texte: D.rang.lp + ' LP' })]),
        el('p', { classe: 'run', texte: pluriel(D.parties, 'partie') + ' sur cette run, ' + pluriel(D.victoires, 'victoire') })
      ])
    ]),
    el('nav', { classe: 'menu', 'aria-label': 'Pages' }, [
      el('button', { type: 'button', classe: 'onglet-menu', 'data-vue': 'collection', onclick: function () { ouvrir('collection'); } }, [el('span', { texte: 'Collection' })]),
      el('button', { type: 'button', classe: 'onglet-menu', 'data-vue': 'boutique', onclick: function () { ouvrir('boutique'); } }, [el('span', { texte: 'Boutique' })])
    ]),
    el('p', { classe: 'bourse', title: 'Pieces' }, [piece(), bourseValeur])
  ]);
  corps.appendChild(hud);

  var podium = el('section', { classe: 'podium', 'aria-label': 'Plus de victoires' }, [
    el('h2', { classe: 'podium-titre', texte: 'Plus de victoires' }),
    el('ol', { classe: 'steles' }, D.podium.map(function (c, i) {
      return el('li', { classe: 'stele p' + (i + 1) }, [
        el('span', { classe: 'place', texte: String(i + 1) }), medaillon(c, 'moyen'),
        el('span', { classe: 'nom', texte: c.nom }), el('span', { classe: 'nb', texte: pluriel(c.victoires, 'victoire') })
      ]);
    }))
  ]);
  corps.appendChild(podium);
  corps.appendChild(el('button', { type: 'button', classe: 'lancer', onclick: function () { alerte('Ici : choix du champion pour la partie 25.'); } }, [
    el('span', { classe: 'lancer-texte', texte: 'LANCER' }), el('small', { texte: 'partie 25' })
  ]));

  var panneau = el('section', { classe: 'panneau', id: 'panneau', hidden: true, 'aria-labelledby': 'panneau-titre' });
  corps.appendChild(panneau);
  var fiche = el('dialog', { classe: 'fiche', id: 'fiche' });
  corps.appendChild(fiche);
  corps.appendChild(el('p', { classe: 'alerte', id: 'alerte', role: 'status', hidden: true }));

  /* --- Panneaux ------------------------------------------------------------------------ */
  function ouvrir(vue) {
    etat.vue = vue;
    document.querySelectorAll('.onglet-menu').forEach(function (b) { b.setAttribute('aria-current', b.dataset.vue === vue ? 'page' : 'false'); });
    corps.dataset.vue = vue;
    vider(panneau);
    panneau.hidden = false;
    panneau.classList.remove('entre'); void panneau.offsetWidth; panneau.classList.add('entre');
    var titre = vue === 'boutique' ? 'Boutique' : 'Collection';
    panneau.appendChild(el('div', { classe: 'panneau-tete' }, [
      el('h1', { id: 'panneau-titre', texte: titre }),
      el('button', { type: 'button', classe: 'fermer', 'aria-label': 'Fermer', onclick: fermer }, [el('span', { 'aria-hidden': 'true', texte: '×' })])
    ]));
    var c = el('div', { classe: 'panneau-corps' });
    panneau.appendChild(c);
    if (sceneCoffre) { sceneCoffre.detruire(); sceneCoffre = null; }
    if (vue === 'boutique') rendreBoutique(c); else rendreCollection(c);
  }
  function fermer() {
    if (sceneCoffre) { sceneCoffre.detruire(); sceneCoffre = null; }
    etat.vue = 'accueil';
    corps.dataset.vue = 'accueil';
    panneau.hidden = true;
    document.querySelectorAll('.onglet-menu').forEach(function (b) { b.setAttribute('aria-current', 'false'); });
  }
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !fiche.open && !panneau.hidden) fermer(); });

  function majBourse() {
    bourseValeur.textContent = nombre(etat.argent);
    var s = document.getElementById('solde-valeur');
    if (s) s.textContent = nombre(etat.argent);
  }

  /* --- Boutique ------------------------------------------------------------------------ */
  function rendreBoutique(c) {
    c.appendChild(el('div', { classe: 'solde' }, [
      el('span', { classe: 'solde-libelle', texte: 'Ta bourse' }),
      el('span', { classe: 'solde-montant' }, [piece(), el('b', { id: 'solde-valeur', texte: nombre(etat.argent) })])
    ]));
    c.appendChild(el('p', { classe: 'consigne', texte: 'Des ameliorations pour toutes tes runs. Elles restent apres la mort.' }));
    var liste = el('ul', { classe: 'etal' });
    D.ameliorations.forEach(function (a) { liste.appendChild(article(a)); });
    c.appendChild(liste);
    // les coffres ne s'achetent pas : rappel avec le coffre du jour, qu'on peut ouvrir ici
    var ouvert = false;
    var scene = el('span', { classe: 'scene-coffre' });
    var bouton = el('button', { type: 'button', classe: 'coffre-du-jour', 'aria-label': 'Ouvrir le coffre du jour', onclick: function () {
      if (ouvert) return;
      ouvert = true; bouton.disabled = true;
      var rarete = ['commun', 'rare', 'epique', 'legendaire'][Math.floor(Math.random() * 4)];
      var fini = sceneCoffre ? sceneCoffre.ouvrir(rarete) : new Promise(function (r) { setTimeout(r, 600); });
      fini.then(function () { alerte('Coffre ouvert : objet ' + D.rarete[rarete].toLowerCase() + '.'); });
    } }, [scene]);
    if (sceneCoffre) { sceneCoffre.detruire(); sceneCoffre = null; }
    if (window.Coffre3D) setTimeout(function () { try { sceneCoffre = window.Coffre3D.sceneCoffre(scene, { rarete: 'commun' }); } catch (e) { } }, 0);
    else scene.appendChild(image('coffre-ferme', 'ico-coffre', 'repli-coffre'));
    c.appendChild(el('div', { classe: 'bandeau-coffre' }, [bouton, el('p', { classe: 'note', texte: 'Aucun coffre ne s\'achete : un gratuit par jour, et parfois un apres une victoire. Celui du jour t\'attend.' })]));
  }
  function article(a) {
    var li = el('li', { classe: 'article' + (a.niveau >= a.max ? ' max' : '') });
    function dessiner() {
      vider(li);
      li.className = 'article' + (a.niveau >= a.max ? ' max' : '');
      var pips = el('span', { classe: 'niveaux', role: 'img', 'aria-label': 'Niveau ' + a.niveau + ' sur ' + a.max });
      for (var i = 0; i < a.max; i++) pips.appendChild(el('i', { classe: i < a.niveau ? 'plein' : '' }));
      var manque = a.prix - etat.argent;
      li.appendChild(el('span', { classe: 'article-icone' }, [glyphe(a.code)]));
      li.appendChild(el('h3', { texte: a.nom }));
      li.appendChild(pips);
      li.appendChild(el('p', { classe: 'article-effet', texte: a.effet }));
      li.appendChild(a.niveau >= a.max ? el('p', { classe: 'article-max', texte: 'Niveau maximum' }) : el('button', {
        type: 'button', classe: 'acheter', disabled: manque > 0,
        onclick: function (ev) {
          etat.argent -= a.prix; a.niveau++; a.prix = Math.round(a.prix * 1.5 / 50) * 50;
          voler(ev.currentTarget);
          majBourse(); dessiner();
          li.classList.add('achete');
          alerte(a.nom + (a.max > 1 ? ' niveau ' + a.niveau : '') + ' : achete.');
        }
      }, manque > 0 ? ['Il manque ', piece(), nombre(manque)] : ['Acheter ', piece(), nombre(a.prix)]));
    }
    dessiner();
    return li;
  }
  // Des pieces partent du bouton vers la bourse
  function voler(depart) {
    if (reduit) return;
    var a = depart.getBoundingClientRect(), b = document.getElementById('solde-valeur').getBoundingClientRect();
    for (var i = 0; i < 5; i++) {
      var p = el('span', { classe: 'piece-vol', 'aria-hidden': 'true' }, [piece()]);
      p.style.left = (a.left + a.width / 2) + 'px'; p.style.top = (a.top + a.height / 2) + 'px';
      p.style.setProperty('--dx', (b.left - a.left - a.width / 2 + 10) + 'px');
      p.style.setProperty('--dy', (b.top - a.top - a.height / 2) + 'px');
      p.style.animationDelay = (i * 60) + 'ms';
      document.body.appendChild(p);
      setTimeout(function (x) { x.remove(); }.bind(null, p), 1100);
    }
  }

  /* --- Collection ---------------------------------------------------------------------- */
  function rendreCollection(c) {
    var vivants = D.champions.filter(function (x) { return x.vivant; });
    var morts = D.champions.filter(function (x) { return !x.vivant; });
    var objets = D.objets.filter(function (o) { return o.qte > 0; });
    var onglets = [['vivants', 'Collection', vivants.length], ['cimetiere', 'Cimetiere', morts.length], ['objets', 'Objets', objets.length]];
    c.appendChild(el('div', { classe: 'onglets', role: 'tablist' }, onglets.map(function (o) {
      return el('button', { type: 'button', role: 'tab', classe: 'onglet', 'aria-selected': etat.onglet === o[0] ? 'true' : 'false',
        onclick: function () { etat.onglet = o[0]; ouvrir('collection'); } }, [o[1], el('span', { classe: 'compte', texte: String(o[2]) })]);
    })));
    if (etat.onglet === 'objets') { rendreObjets(c, objets); return; }
    var liste = etat.onglet === 'cimetiere' ? morts : vivants;
    var g = el('ul', { classe: 'grille' + (etat.onglet === 'cimetiere' ? ' cimetiere' : '') });
    liste.forEach(function (ch, i) {
      var b = el('button', { type: 'button', classe: 'tuile' + (ch.vivant ? '' : ' mort'), onclick: function () { ouvrirFiche(ch); } }, [
        medaillon(ch, 'grand'),
        el('span', { classe: 'tuile-nom', texte: ch.nom }),
        el('span', { classe: 'tuile-info', texte: ch.vivant ? pluriel(ch.victoires, 'victoire') : 'Tombe apres ' + pluriel(ch.parties, 'partie') }),
        ch.vivant ? fatigue(ch.fatigue) : null
      ]);
      b.style.setProperty('--i', i);
      g.appendChild(el('li', null, [b]));
    });
    c.appendChild(g);
  }
  function fatigue(n) {
    var f = el('span', { classe: 'fatigue', role: 'img', 'aria-label': 'Fatigue ' + n + ' sur 4' });
    for (var i = 0; i < 4; i++) f.appendChild(el('i', { classe: i < n ? 'pris' : '' }));
    return f;
  }
  function rendreObjets(c, objets) {
    var ul = el('ul', { classe: 'sac' });
    objets.forEach(function (o, i) {
      var li = el('li', { classe: 'objet r-' + o.rarete }, [
        el('span', { classe: 'objet-image' }, [image('objet-' + o.code, 'ico-objet', 'repli-objet')]),
        el('div', { classe: 'objet-texte' }, [
          el('h3', null, [o.nom, el('span', { classe: 'qte', texte: 'x' + o.qte })]),
          el('p', { classe: 'objet-rarete', texte: D.rarete[o.rarete] }),
          el('p', { classe: 'objet-effet', texte: o.effet }),
          el('p', { classe: 'objet-moment', texte: 'Propose ' + o.moment + '.' })
        ]),
        o.direct ? el('button', { type: 'button', classe: 'utiliser', onclick: function () {
          alerte(o.code === 'pilule' ? 'Ici : choix du champion, puis du style a oublier.' : 'Ici : choix du style mort a faire revivre.');
        } }, ['Utiliser']) : null
      ]);
      li.style.setProperty('--i', i);
      ul.appendChild(li);
    });
    c.appendChild(ul);
  }

  function ouvrirFiche(ch) {
    vider(fiche);
    fiche.appendChild(el('form', { method: 'dialog' }, [
      el('div', { classe: 'fiche-tete' }, [
        medaillon(ch, 'geant'),
        el('div', null, [
          el('h2', { texte: ch.nom }),
          el('p', { classe: 'fiche-titre', texte: ch.titre }),
          el('p', { classe: 'fiche-region', texte: 'Region : ' + ch.region }),
          ch.vivant ? el('div', { classe: 'fiche-fatigue' }, [el('span', { texte: 'Fatigue' }), fatigue(ch.fatigue)]) : el('p', { classe: 'fiche-mort', texte: 'Au cimetiere' })
        ])
      ]),
      el('dl', { classe: 'stats' }, [['Parties', ch.parties], ['Victoires', ch.victoires], ['Defaites', ch.defaites], ['Kills', ch.kills]].map(function (x) {
        return el('div', null, [el('dt', { texte: x[0] }), el('dd', { texte: String(x[1]) })]);
      })),
      el('h3', { texte: 'Styles' }),
      el('p', { classe: 'styles' }, ch.styles.map(function (s) { return el('span', { classe: 'style', texte: s }); })
        .concat(ch.mortsStyles.map(function (s) { return el('span', { classe: 'style perdu', texte: s, title: 'Perdu en defaite' }); }))),
      ch.vivant ? el('div', { classe: 'fiche-actions' }, [
        el('button', { type: 'button', classe: 'action', onclick: function () { alerte('Ici : quel style oublier ?'); } }, ['Pilule de talent (2)'])
      ]) : null,
      ch.vivant ? el('div', { classe: 'palier' }, [el('h3', { texte: 'Palier de 3 victoires' })].concat(ch.victoires < 3
        ? [el('p', { classe: 'raison', texte: 'Encore ' + pluriel(3 - ch.victoires, 'victoire') + ' avec lui : au palier, tu choisis entre un reroll et un nouveau style.' })]
        : [el('div', { classe: 'palier-choix' }, [
            el('div', null, [el('button', { type: 'button', classe: 'action', onclick: function () { alerte('Ici : ' + ch.nom + ' laisse sa place a un champion de ' + ch.region + '.'); } }, ['Reroll']),
              el('p', { classe: 'raison', texte: 'Un autre champion de la region ' + ch.region + '.' })]),
            el('div', null, [el('button', { type: 'button', classe: 'action', disabled: ch.styles.length + ch.mortsStyles.length >= 3 }, ['Nouveau style']),
              el('p', { classe: 'raison', texte: ch.styles.length + ch.mortsStyles.length >= 3 ? 'Plus aucun style a debloquer.' : 'Un style jamais obtenu, sans vie en plus.' })])
          ])])) : null,
      el('div', { classe: 'fiche-pied' }, [el('button', { type: 'submit', classe: 'fermer-fiche' }, ['Fermer'])])
    ]));
    fiche.showModal();
  }

  /* --- Carte 3D reelle (interface\carte.js) ---------------------------------------------- */
  function lancerCarte() {
    if (!window.CarteRun) return;
    try {
      var carte = window.CarteRun.creer(document.getElementById('carte'), document.getElementById('calque'));
      carte.maj({ parties: D.parties, chaleur: D.rang.chaleur, icone: null, parcours: D.parcours });
    } catch (e) { /* WebGL absent : fond seul */ }
  }
  window.addEventListener('coffre-pret', function () { if (etat.vue === 'boutique') ouvrir('boutique'); });
  if (window.CarteRun) lancerCarte(); else window.addEventListener('carte-prete', lancerCarte, { once: true });
  corps.dataset.vue = 'accueil';
})();
