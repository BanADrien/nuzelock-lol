/* Interface de Nuzlocke LoL (direction Ascension).
   Regles : regles.js ; argent, boutique, coffres, objets : economie.js ; lecture du jeu : lol.js ;
   carte 3D : carte.js (module). */
(function () {
  'use strict';
  var R = window.Regles, E = window.Economie, L = window.LoL, S = window.Simulation, RU = window.Runs, IS = window.IconesStyles;

  var VITESSE_SIMULATION = 30; // secondes de jeu par seconde reelle
  var mouvementReduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var etat = {
    run: null, reglages: null, index: null, vue: 'accueil', ongletCollection: 'obtenus',
    live: null, liveSource: null, avertLive: '', demandeLive: false,
    sim: null, simDebut: 0, classement: null, lpLuFin: false,
    sceneEnCours: false, iconeClient: null, carte: null, banni: null,
    choixLancer: { id: null, style: null },
    saisie: { lp: '', kill: '', scores: {}, touches: {} },
    signaturePartie: '', refusLancement: {},
    // plusieurs runs : toutes les runs lues ({ n, run }), numero de la run chargee, menu d'accueil
    runs: [], n: null, menu: true, menuVue: 'menu', detailRun: null
  };

  /* --- Jeton et appels au serveur ------------------------------------------ */
  var jeton = '';
  (function () {
    var h = (location.hash || '').replace('#', '');
    if (/^[a-f0-9]{64}$/.test(h)) { jeton = h; try { sessionStorage.setItem('nzl-jeton', h); } catch (e) { } }
    else { try { jeton = sessionStorage.getItem('nzl-jeton') || ''; } catch (e) { } }
    if (location.hash) history.replaceState(null, '', location.pathname);
    window.addEventListener('hashchange', function () { if (/^#[a-f0-9]{64}$/.test(location.hash)) location.reload(); });
  })();

  function api(chemin, corps) {
    return fetch(chemin, {
      method: 'POST', headers: { 'X-Jeton': jeton, 'Content-Type': 'application/json' },
      body: corps === undefined ? '' : JSON.stringify(corps)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j && j.erreur ? j.erreur : 'Le serveur local a refuse la demande.');
        return j;
      });
    });
  }
  // Sauvegarde de la run chargee dans son fichier (runs\{n}.json) ; la liste du menu suit
  function sauverRun() {
    if (!etat.run || !etat.n) return Promise.resolve();
    RU.retenirMeilleurRang(etat.run);
    var n = etat.n, run = etat.run;
    var entree = etat.runs.filter(function (e) { return e.n === n; })[0];
    if (entree) entree.run = run; else etat.runs.push({ n: n, run: run });
    return api('/api/sauver-run/' + n, run).catch(function (e) {
      alerte('Sauvegarde impossible : ' + e.message + ' Relance Nuzlocke LoL.cmd si la fenetre noire a ete fermee.');
    });
  }
  function sauverReglages() {
    return api('/api/sauver-reglages', etat.reglages || {}).catch(function (e) { alerte('Parametres non enregistres : ' + e.message); });
  }

  function regles() { return R.normaliserReglages(etat.reglages); }
  function reglagesApp() {
    var r = etat.reglages || {};
    return {
      suiviAuto: typeof r.suiviAuto === 'boolean' ? r.suiviAuto : true,
      lpAuto: typeof r.lpAuto === 'boolean' ? r.lpAuto : true,
      icone: /^\d{1,6}$/.test(String(r.icone || '')) ? String(r.icone) : '',
      pseudo: String(r.pseudo || '').trim().slice(0, 40)
    };
  }

  /* --- Outils DOM -------------------------------------------------------------- */
  function $(id) { return document.getElementById(id); }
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
  function pluriel(n, mot, motPluriel) { return n + ' ' + (n > 1 ? (motPluriel || mot + 's') : mot); }
  // « 2 victoires · 0 defaite »
  function bilanVD(f) { return pluriel((f && f.victoires) || 0, 'victoire') + ' · ' + pluriel((f && f.defaites) || 0, 'defaite'); }
  // montant en pieces, separateur de milliers, accord (« 1 piece », « -12 pieces »)
  function pieces(n) { return n.toLocaleString('fr-FR') + ' ' + (Math.abs(n) > 1 ? 'pieces' : 'piece'); }
  function jourLocal() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function mmss(sec) {
    if (sec == null) return '';
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function attendre(ms) { return new Promise(function (ok) { setTimeout(ok, mouvementReduit ? 0 : ms); }); }

  function champion(id) { return etat.index && etat.index.parId[id]; }
  function nom(id) { var c = champion(id); return c ? c.nom : id; }
  // Surnom donne dans Equipe (purement visuel, garde dans la fiche du champion), sinon son nom
  function nomEquipe(id) { var f = etat.run && etat.run.fiches && etat.run.fiches[id]; return f && f.surnom ? f.surnom : nom(id); }
  function stylesDe(id) { return L.stylesDuChampion(etat.index, id); }
  function libelle(code) { return L.libelleStyle(etat.index, code); }
  function stylesJouables(id) { return regles().styleImpose && etat.run ? R.stylesVivants(etat.run.fiches[id]) : []; }
  /* Style de build : icone (icones-styles.js) + nom, ou icone seule avec le nom en info-bulle.
     etatS : vivant (couleur), mort (gris barre), restant (contour, jamais obtenu) */
  function puceStyle(code, etatS, seule, taille) {
    etatS = etatS || 'vivant';
    var t = libelle(code) + (etatS === 'mort' ? ' (perdu)' : etatS === 'restant' ? ' (a obtenir)' : '');
    return el('span', { classe: 'puce-style ' + etatS + (seule ? ' seule' : ''), title: t, role: seule ? 'img' : null, 'aria-label': seule ? t : null }, [
      IS.iconeStyle(code, taille || (seule ? 18 : 16), etatS),
      seule ? null : el('span', { classe: 'puce-nom', texte: libelle(code) })
    ]);
  }
  // Icone + nom en noeuds (pour les boutons et les phrases)
  function avecIcone(code, texte, taille) {
    return el('span', { classe: 'avec-icone' }, [IS.iconeStyle(code, taille || 18, 'vivant'), texte === undefined ? libelle(code) : texte]);
  }
  // Styles d'une fiche quelconque (runs de l'historique) : vivants puis perdus, icones seules
  function iconesDeFiche(f, taille) {
    if (!f || !regles().styleImpose) return null;
    var parts = R.stylesVivants(f).map(function (s) { return puceStyle(s, 'vivant', true, taille); })
      .concat(R.stylesMorts(f).map(function (s) { return puceStyle(s, 'mort', true, taille); }));
    return parts.length ? el('span', { classe: 'icones-styles' }, parts) : null;
  }
  // Rangee compacte des styles d'un champion : vivants, perdus, puis jamais obtenus (options)
  function iconesStyles(id, opts) {
    opts = opts || {};
    var run = etat.run, f = opts.fiche || (run && run.fiches[id]) || {};
    if (!regles().styleImpose) return null;
    var t = opts.taille;
    var parts = R.stylesVivants(f).map(function (s) { return puceStyle(s, 'vivant', true, t); });
    if (opts.morts) parts = parts.concat(R.stylesMorts(f).map(function (s) { return puceStyle(s, 'mort', true, t); }));
    if (opts.restants && run) parts = parts.concat(R.stylesRestants(run, id, stylesDe).map(function (x) { return puceStyle(x.style, 'restant', true, t); }));
    return parts.length ? el('span', { classe: 'icones-styles' }, parts) : null;
  }
  function nomObjet(code) { return E.OBJETS[code] ? E.OBJETS[code].nom : code; }

  /* Portrait Data Dragon servi par /portrait/{id}.png. Le serveur le telecharge a la premiere demande :
     s'il est occupe ou si le telechargement echoue, on reessaie deux fois avant d'afficher les initiales. */
  function imageForge(nom, classe) {
    var i = el('img', { src: '/assets/obsidienne/' + nom + '.png', alt: '', classe: classe || '', draggable: 'false' });
    i.addEventListener('error', function () { i.remove(); });
    return i;
  }
  function urlPortrait(id) { return '/portrait/' + encodeURIComponent(id) + '.png'; }
  function portrait(id, classe, differe) {
    var c = champion(id);
    var cadre = el('span', { classe: 'portrait ' + (classe || ''), 'data-initiales': (c ? c.nom : String(id || '?')).slice(0, 2) });
    if (id) {
      var essais = 0;
      var img = el('img', { alt: '', draggable: 'false' });
      if (differe) img.loading = 'lazy';
      img.addEventListener('error', function () {
        if (++essais <= 2) { setTimeout(function () { img.src = urlPortrait(id) + '?essai=' + essais; }, 1500 * essais); return; }
        cadre.classList.add('sans-image'); img.remove();
      });
      img.src = urlPortrait(id);
      cadre.appendChild(img);
    }
    return cadre;
  }

  /* Illustration (splash art Data Dragon) servie par /splash/{id}.jpg, mise en cache par le serveur.
     Chargement differe ; si elle manque (hors ligne), le bloc disparait et la carte garde son portrait. */
  function splash(id, classe, parent) {
    var bloc = el('span', { classe: 'splash ' + (classe || ''), 'aria-hidden': 'true' });
    if (!id) return bloc;
    var img = el('img', { alt: '', draggable: 'false', decoding: 'async' });
    img.loading = 'lazy';
    img.addEventListener('load', function () { bloc.classList.add('chargee'); if (parent) parent.classList.add('avec-splash'); });
    img.addEventListener('error', function () { bloc.remove(); });
    img.src = '/splash/' + encodeURIComponent(id) + '.jpg';
    bloc.appendChild(img);
    return bloc;
  }

  /* Icones des actions principales : petits traits SVG (couleur du texte) */
  var ICONES = {
    jouer: [['path', { d: 'M8 5.5v13l10.5-6.5z', fill: 'currentColor', stroke: 'none' }]],
    nouvelle: [['path', { d: 'M12 2.5l2 6 6 2-6 2-2 6-2-6-6-2 6-2z' }], ['path', { d: 'M19 16v5M16.5 18.5h5' }]],
    charger: [['path', { d: 'M3 6.5h6l2 2.5h10v10.5H3z' }], ['path', { d: 'M3 11h18' }]],
    historique: [['circle', { cx: '12', cy: '12', r: '8.5' }], ['path', { d: 'M12 7.5V12l3 2.5' }]],
    parametres: [['path', { d: 'M4 7h9M17 7h3M4 17h3M11 17h9' }], ['circle', { cx: '15', cy: '7', r: '2' }], ['circle', { cx: '9', cy: '17', r: '2' }]],
    quitter: [['path', { d: 'M12 3.5v8' }], ['path', { d: 'M6.6 7a8 8 0 1 0 10.8 0' }]],
    retour: [['path', { d: 'M14.5 5.5L8 12l6.5 6.5' }]],
    supprimer: [['path', { d: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13' }]],
    menu: [['path', { d: 'M4 6.5h16M4 12h16M4 17.5h16' }]],
    crayon: [['path', { d: 'M4.5 19.5l1-4.2L16 4.8l3.2 3.2L8.7 18.5z' }], ['path', { d: 'M13.8 7l3.2 3.2' }]]
  };
  function icone(nomIcone) {
    var ns = 'http://www.w3.org/2000/svg';
    var s = document.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    (ICONES[nomIcone] || []).forEach(function (p) {
      var n = document.createElementNS(ns, p[0]);
      Object.keys(p[1]).forEach(function (k) { n.setAttribute(k, p[1][k]); });
      s.appendChild(n);
    });
    return s;
  }

  // Barre de fatigue discrete : un quart par partie d'affilee
  function barreFatigue(id) {
    var r = regles();
    var seuil = etat.run ? R.seuilFatigue(etat.run, r) : 0;
    if (!seuil) return null;
    var n = Math.min(R.fatigue(etat.run, id), seuil);
    var repos = R.estFatigue(etat.run, id, r);
    var b = el('span', { classe: 'fatigue' + (repos ? ' repos' : ''), role: 'img', 'aria-label': repos ? 'Au repos' : 'Fatigue ' + n + ' sur ' + seuil });
    for (var i = 0; i < seuil; i++) b.appendChild(el('i', { classe: i < n ? 'plein' : '' }));
    b.appendChild(el('span', { classe: 'fatigue-texte', texte: repos ? 'au repos' : 'Fatigue ' + n + '/' + seuil }));
    return b;
  }
  // Fiche : combien de parties d'affilee avant le repos
  function texteAvantRepos(id) {
    var r = regles(), seuil = R.seuilFatigue(etat.run, r);
    if (!seuil) return null;
    if (R.estFatigue(etat.run, id, r)) return 'Au repos : il saute la prochaine partie.';
    if (R.fatigueIgnoree(etat.run, id, r)) return 'Seul champion vivant : il ne se fatigue pas.';
    var reste = seuil - Math.min(R.fatigue(etat.run, id), seuil);
    return 'Encore ' + pluriel(reste, 'partie') + ' d\'affilee avant repos.';
  }

  function alerte(texte) {
    var a = $('alerte');
    if (!texte) { a.hidden = true; return; }
    a.textContent = texte;
    a.hidden = false;
    clearTimeout(alerte.minuteur);
    alerte.minuteur = setTimeout(function () { a.hidden = true; }, 7000);
  }

  /* --- Questions (dialogue) : confirmation, objet, choix --------------------------
     options : { titre, texte, detail, contenu (noeud), choix: [{ valeur, libelle, classe }] }
     Rend la valeur du bouton clique (null si Echap). */
  function demander(options) {
    return new Promise(function (resoudre) {
      var d = $('question'), form = vider($('question-form'));
      if (options.image) form.appendChild(el('div', { classe: 'question-image' }, [imageForge(options.image, 'ico-objet')]));
      if (options.titre) form.appendChild(el('h2', { texte: options.titre }));
      if (options.texte) form.appendChild(el('p', { texte: options.texte }));
      if (options.detail) form.appendChild(el('p', { classe: 'detail', texte: options.detail }));
      if (options.contenu) form.appendChild(options.contenu);
      var boutons = el('div', { classe: 'boutons' });
      (options.choix || [{ valeur: 'ok', libelle: 'OK', classe: 'principal' }]).forEach(function (c) {
        boutons.appendChild(el('button', { type: 'submit', classe: 'btn ' + (c.classe || 'discret'), value: c.valeur }, [c.libelle]));
      });
      form.appendChild(boutons);
      var fini = false;
      function terminer(v) {
        if (fini) return;
        fini = true;
        form.removeEventListener('submit', surEnvoi);
        d.removeEventListener('close', surFermeture);
        resoudre(v);
      }
      function surEnvoi(ev) { terminer(ev.submitter ? ev.submitter.value : null); }
      function surFermeture() { terminer(null); }
      form.addEventListener('submit', surEnvoi);
      d.addEventListener('close', surFermeture);
      d.showModal();
    });
  }
  // Surnom d'un champion de l'equipe (visuel seulement) ; vide = son vrai nom
  function renommer(id) {
    var actuel = (etat.run.fiches[id] || {}).surnom || '';
    var champ = el('input', { type: 'text', name: 'surnom', maxlength: '24', value: actuel, placeholder: nom(id), autocomplete: 'off', classe: 'champ-surnom',
      onkeydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); var b = $('question-form').querySelector('button[value="oui"]'); if (b) b.click(); } } });
    demander({ titre: 'Renommer ' + nom(id), texte: 'Juste pour l\'affichage. Laisse vide pour revenir a ' + nom(id) + '.', contenu: champ,
      choix: [{ valeur: 'non', libelle: 'Annuler' }, { valeur: 'oui', libelle: 'Renommer', classe: 'principal' }] }).then(function (v) {
      if (v !== 'oui') return;
      var s = champ.value.replace(/\s+/g, ' ').trim().slice(0, 24);
      agir(function (run) {
        run = R.cloner(run);
        if (!run.fiches[id]) return run;
        if (s && s !== nom(id)) run.fiches[id].surnom = s; else delete run.fiches[id].surnom;
        return run;
      });
    });
    setTimeout(function () { champ.focus(); champ.select(); }, 0);
  }
  function confirmer(texte, libelleOui) {
    return demander({ texte: texte, choix: [{ valeur: 'non', libelle: 'Annuler' }, { valeur: 'oui', libelle: libelleOui || 'Confirmer', classe: 'principal' }] })
      .then(function (v) { return v === 'oui'; });
  }
  // Propose un objet possede : « Utiliser X ? »
  function proposerObjet(code, texte, contenu) {
    var o = E.OBJETS[code];
    var n = E.quantite(etat.run, code);
    return demander({
      titre: 'Utiliser ' + o.nom + ' ?', texte: texte || o.effet, image: 'objet-' + code,
      detail: 'Tu en as ' + n + '. Il disparait a l\'usage.', contenu: contenu,
      choix: [{ valeur: 'non', libelle: 'Garder' }, { valeur: 'oui', libelle: 'Utiliser', classe: 'principal' }]
    }).then(function (v) { return v === 'oui'; });
  }

  // Applique une transformation de la run, sauvegarde, redessine ; les erreurs de regle s'affichent
  function agir(transformation) {
    try {
      var res = transformation(etat.run);
      if (res) etat.run = res;
      sauverRun();
      rendre();
      return true;
    } catch (e) {
      alerte(e.message);
      return false;
    }
  }
  function utiliser(code, params) {
    var resultat = null;
    var ok = agir(function (run) {
      var u = E.utiliserObjet(run, code, params || {}, regles(), Math.random, Date.now(), stylesDe);
      resultat = u.resultat;
      return u.run;
    });
    return ok ? { resultat: resultat } : null;
  }

  /* --- Rang et icone --------------------------------------------------------------- */
  function rangActuel() { return etat.run && etat.run.profil && etat.run.profil.rang; }
  function texteRang() { var r = rangActuel(); return r ? L.texteRangCourt(r.tier, r.division) : 'Unranked'; }
  function chaleur() { var r = rangActuel(); return r ? L.chaleurRang(r.tier, r.division) : 0; }

  function lireClassement() {
    if (!reglagesApp().lpAuto) return Promise.resolve(null);
    return api('/api/classement').then(function (rep) {
      if (!rep.disponible) return null;
      var c = L.analyserClassement(rep.classement);
      if (c) noterRangClient(c);
      return c;
    }).catch(function () { return null; });
  }
  function noterRangClient(c) {
    etat.classement = c;
    if (!etat.run || !etat.run.profil) return;
    var avant = etat.run.profil.rang;
    var nouveau = { tier: c.tier, division: c.division || '', lp: c.lp, source: 'client' };
    if (!avant || avant.tier !== nouveau.tier || avant.division !== nouveau.division || avant.lp !== nouveau.lp) {
      etat.run = R.cloner(etat.run);
      etat.run.profil.rang = nouveau;
      sauverRun();
      rendreAccueil(); majCarte();
    }
  }
  /* Pseudo : client LoL (Nom#TAG), sinon nom du joueur de la partie en cours ; garde dans le profil.
     Repli : champ Pseudo des parametres. */
  function decouperPseudo(texte) {
    texte = String(texte || '').trim();
    var i = texte.lastIndexOf('#');
    return i > 0 ? { nom: texte.slice(0, i), tag: texte.slice(i + 1) } : { nom: texte, tag: '' };
  }
  function pseudoActuel() {
    var p = etat.run && etat.run.profil && etat.run.profil.pseudo;
    if (p && p.nom) return p;
    var m = decouperPseudo(reglagesApp().pseudo);
    return m.nom ? m : null;
  }
  function noterPseudo(nom, tag) {
    nom = String(nom || '').trim().slice(0, 40); tag = String(tag || '').trim().slice(0, 10);
    if (!nom || !etat.run || !etat.run.profil) return;
    var avant = etat.run.profil.pseudo;
    if (avant && avant.nom === nom && (avant.tag === tag || !tag)) return;
    etat.run = R.cloner(etat.run);
    etat.run.profil.pseudo = { nom: nom, tag: tag || (avant && avant.nom === nom ? avant.tag : '') };
    sauverRun();
    rendreAccueil();
  }
  function lireIcone() {
    return api('/api/icone').then(function (rep) {
      var avant = etat.clientOk;
      etat.clientOk = !!rep.disponible;
      // client ouvert apres l'appli : on reprend aussi le rang, et l'icone du jeu se met a jour
      if (etat.clientOk && !avant) lireClassement();
      if (etat.clientOk !== avant) majIconeJeu();
      if (!rep.disponible) return;
      etat.iconeClient = rep.icone ? String(rep.icone) : null;
      if (rep.disponible && rep.nom) noterPseudo(rep.nom, rep.tag);
      majCarte();
    }).catch(function () { });
  }
  function urlIcone() {
    var id = etat.iconeClient || reglagesApp().icone;
    return id ? '/icone/' + id + '.png' : null;
  }

  /* --- Carte 3D ---------------------------------------------------------------------- */
  function majCarte() {
    if (!window.CarteRun || !etat.run || !etat.index) return;
    if (!etat.carte) {
      try { etat.carte = window.CarteRun.creer($('carte'), $('calque')); } catch (e) { etat.carte = null; return; }
      etat.carte.pause(!$('fond-titre').hidden);
    }
    // une entree par partie comptee : champion joue, resultat, capture eventuelle (journal), mort
    function infos(id) {
      var c = id ? champion(id) : null;
      return id ? { id: id, nom: c ? c.nom : id, portrait: '/portrait/' + encodeURIComponent(id) + '.png' } : null;
    }
    var captures = {};
    etat.run.journal.forEach(function (e) {
      if (e.type === 'capture' && e.d && e.d.partie && !captures[e.d.partie]) captures[e.d.partie] = Object.assign(infos(e.d.id) || {}, { genre: e.d.genre || 'nouveau' });
    });
    var parcours = etat.run.parties.filter(function (p) { return p.resultat !== 'annulee'; }).map(function (p) {
      return { resultat: p.resultat, champion: infos(p.champion), capture: captures[p.numero] || null, mort: !!p.mort };
    });
    etat.carte.maj({ parties: parcours.length, chaleur: chaleur(), icone: urlIcone(), parcours: parcours });
  }
  window.addEventListener('carte-prete', majCarte);
  window.addEventListener('coffre-pret', function () { if (etat.run && vueForcee() === 'coffres' && !ouvertureEnCours) rendrePanneau(); });

  /* --- Rendu ---------------------------------------------------------------------------- */
  function vueForcee() {
    var run = etat.run;
    if (!etat.index) return 'chargement';
    if (etat.menu) return etat.menuVue;
    if (!run && etat.vue === 'parametres') return 'parametres';
    if (!run || run.statut === 'starter') return 'starter';
    if (run.statut === 'perdue') return 'fin';
    if (run.partieEnCours && (etat.vue === 'lancer' || etat.vue === 'partie')) return 'partie';
    if (etat.vue === 'partie') return 'accueil';
    return etat.vue;
  }

  function rendre() {
    rendreAccueil();
    rendrePanneau();
    majCarte();
    if (etat.run && !etat.menu && etat.run.remplacement && !etat.sceneEnCours && !etat.choixRelache) setTimeout(function () { if (!etat.sceneEnCours) regleEquipe(); }, 0);
  }

  /* Equipe a 7 : le joueur relache un membre ou le nouveau venu. Ecran sans echappatoire, le choix est obligatoire. */
  function regleEquipe() {
    var run = etat.run;
    if (!run || !run.remplacement || etat.choixRelache) return Promise.resolve();
    etat.choixRelache = true;
    var dansScene = etat.sceneEnCours;
    var nouveau = run.remplacement.id;
    var c = ouvrirScene('carte-scene relache-scene');
    c.appendChild(el('h2', { texte: 'Qui remplacer ?' }));
    c.appendChild(el('p', { texte: nom(nouveau) + ' arrive : l\'equipe ne garde que ' + R.EQUIPE_MAX + ' champions. Celui que tu relaches n\'est pas mort, il redevient capturable plus tard, comme un nouveau.' }));
    return new Promise(function (resoudre) {
      var g = el('ul', { classe: 'grille relache-choix' });
      run.collection.forEach(function (id) {
        var f = run.fiches[id] || {};
        var sv = regles().styleImpose ? R.stylesVivants(f) : [];
        g.appendChild(el('li', null, [el('button', { type: 'button', classe: 'carte-champion' + (id === nouveau ? ' nouveau-venu' : ''), onclick: function () {
          var ok = agir(function (rn) { return R.relacher(rn, id, Date.now()); });
          if (!ok) return;
          etat.choixRelache = false;
          if (!dansScene) $('scene').hidden = true;
          alerte(nom(id) + ' relache.');
          resoudre();
        } }, [
          portrait(id, 'moyen'),
          el('span', { classe: 'carte-nom', texte: nom(id) }),
          pipsVies(id),
          el('span', { classe: 'carte-info', texte: id === nouveau ? 'Nouveau venu' : bilanVD(f) + (sv.length ? ', ' + sv.map(libelle).join(', ') : '') }),
          el('span', { classe: 'carte-action', texte: id === nouveau ? 'Le relacher' : 'Relacher' })
        ])]));
      });
      c.appendChild(g);
    });
  }

  function rendreAccueil() {
    var run = etat.run;
    var vue = vueForcee();
    $('haut').hidden = $('bas').hidden = !run || etat.menu || vue === 'chargement' || vue === 'starter' || vue === 'fin';
    if (!run || !run.profil) return;
    var r = rangActuel();
    var ps = pseudoActuel(), zp = vider($('pseudo'));
    zp.hidden = !ps;
    if (ps) { zp.appendChild(document.createTextNode(ps.nom)); if (ps.tag) zp.appendChild(el('span', { classe: 'tag', texte: '#' + ps.tag })); }
    vider($('rang')).appendChild(document.createTextNode(texteRang()));
    if (r && r.tier) $('rang').appendChild(el('span', { classe: 'lp', texte: (r.lp || 0) + ' LP' }));
    var comptees = R.partiesComptees(run);
    var victoires = run.parties.filter(function (p) { return p.resultat === 'victoire'; }).length;
    $('rang-sous').textContent = comptees ? pluriel(comptees, 'partie') + ' sur cette run, ' + pluriel(victoires, 'victoire') : 'Premier pas de la run';
    $('argent').textContent = run.profil.argent.toLocaleString('fr-FR');
    var dispo = E.coffresDisponibles(run, jourLocal());
    $('pastille-coffres').hidden = !dispo;
    $('pastille-coffres').textContent = String(dispo);
    var nNouveaux = E.nombreNouveaux(run);
    $('pastille-inventaire').hidden = !nNouveaux;
    $('pastille-inventaire').textContent = String(nNouveaux);
    document.querySelectorAll('.onglet, .bouton-cote').forEach(function (b) { b.classList.toggle('actif', b.getAttribute('data-vue') === vue); });
    // panneau ouvert : LANCER et le podium s'effacent
    $('bas').classList.toggle('sous-panneau', vue !== 'accueil');

    // podium : 3 champions avec le plus de victoires, morts compris
    var ol = vider($('podium'));
    var top = Object.keys(run.fiches).filter(function (id) { return (run.fiches[id].victoires || 0) > 0; })
      .sort(function (a, b) { return (run.fiches[b].victoires || 0) - (run.fiches[a].victoires || 0) || (run.fiches[a].parties || 0) - (run.fiches[b].parties || 0); })
      .slice(0, 3);
    [[1, 'p2'], [0, 'p1'], [2, 'p3']].forEach(function (x) {
      var id = top[x[0]];
      if (!id) {
        ol.appendChild(el('li', { classe: 'stele vide ' + x[1] }, [
          el('span', { classe: 'place', texte: String(x[0] + 1) }),
          el('span', { classe: 'nb', texte: 'a conquerir' })
        ]));
        return;
      }
      var mort = !R.estVivant(run, id);
      var v = run.fiches[id].victoires;
      ol.appendChild(el('li', { classe: 'stele ' + x[1] + (mort ? ' mort' : '') }, [
        el('span', { classe: 'place', texte: String(x[0] + 1) }),
        portrait(id, 'tete'),
        el('span', { classe: 'nom', texte: nom(id) }),
        el('span', { classe: 'nb', texte: pluriel(v, 'victoire') + (mort ? ', mort' : '') })
      ]));
    });

    var lancerTexte = 'LANCER', lancerSous = 'partie ' + R.numeroPartie(run);
    if (run.partieEnCours) { lancerTexte = 'Partie en cours'; lancerSous = nom(run.partieEnCours.champion) + ', reprendre le suivi'; }
    else if (run.remplacement) { lancerTexte = 'Equipe pleine'; lancerSous = 'choisis qui relacher'; }
    else if (run.captureEnAttente) { lancerTexte = 'Capture en attente'; lancerSous = 'tente ta chance'; }
    else {
      var ph = R.phase(run, regles());
      lancerSous = 'partie ' + ph.numero + (ph.nom === 'garantie' ? ', capture garantie' : '');
    }
    $('lancer-texte').textContent = lancerTexte;
    $('lancer-sous').textContent = lancerSous;

    // rond du champion de la prochaine partie, a gauche de LANCER
    var sel = run.partieEnCours || run.remplacement || run.captureEnAttente ? null : selectionCourante();
    var rond = vider($('btn-selection'));
    rond.hidden = !sel;
    if (sel) {
      var st = texteStyleSelection(sel);
      rond.appendChild(portrait(sel.id, 'rond-selection'));
      rond.appendChild(el('span', { classe: 'selection-style' }, [
        sel.style && regles().styleImpose && R.niveau(run, 'regard') === 0 ? IS.iconeStyle(sel.style, 16, 'vivant') : null, st || nomEquipe(sel.id)
      ]));
      rond.setAttribute('aria-label', 'Prochaine partie : ' + nomEquipe(sel.id) + (st ? ', ' + st : '') + '. Changer de champion');
      rond.title = 'Changer de champion pour la prochaine partie';
    }

    // equipe sous le rang : 6 carres (portrait, styles vivants, vies), clic -> fiche
    var rangee = vider($('equipe-rangee'));
    var enAvant = run.partieEnCours ? run.partieEnCours.champion : (sel && sel.id);
    for (var k = 0; k < R.EQUIPE_MAX; k++) {
      var membre = run.collection[k];
      if (!membre) { rangee.appendChild(el('li', { classe: 'case-equipe vide', 'aria-hidden': 'true' })); continue; }
      (function (id) {
        var choisi = id === enAvant;
        rangee.appendChild(el('li', { classe: 'case-equipe' + (choisi ? ' choisi' : '') + (R.estFatigue(run, id, regles()) ? ' repos' : '') }, [
          el('button', { type: 'button', title: nomEquipe(id) + (choisi ? ' : prochaine partie' : ''), 'aria-label': nomEquipe(id) + (choisi ? ', prochaine partie' : '') + ', ouvrir la fiche',
            onclick: function () { ouvrirFiche(id); } }, [
            portrait(id, 'case'),
            pipsVies(id),
            iconesStyles(id, { taille: 15 })
          ])
        ]));
      })(membre);
    }
  }

  var TITRES = {
    chargement: 'Chargement', starter: 'Choisis ton starter', fin: 'Fin de la run', lancer: 'Lancer une partie', partie: 'Partie en cours',
    equipe: 'Equipe', collection: 'Collection', inventaire: 'Inventaire', boutique: 'Boutique', coffres: 'Coffres', parametres: 'Parametres',
    menu: 'Nuzlocke LoL', charger: 'Charger une run', historique: 'Historique des runs', 'detail-run': 'Run terminee'
  };
  var VUES_MENU = ['menu', 'charger', 'historique', 'detail-run'];

  function libererCoffre3D() {
    if (etat.sceneCoffre) { try { etat.sceneCoffre.detruire(); } catch (e) { } etat.sceneCoffre = null; }
  }
  function rendrePanneau(force) {
    var vue = vueForcee();
    if (!ouvertureEnCours) libererCoffre3D();
    var panneau = $('panneau');
    majFond(vue);
    if (vue === 'accueil') { panneau.hidden = true; etat.signaturePartie = ''; etat.vueAffichee = 'accueil'; return; }
    panneau.hidden = false;
    // nouvelle page : la plaque tombe et s'enclenche (classe gardee le temps de l'animation)
    if (vue !== etat.vueAffichee) etat.entreJusqua = Date.now() + 900;
    panneau.className = 'panneau vue-' + vue + (Date.now() < (etat.entreJusqua || 0) ? ' entre' : '');
    etat.vueAffichee = vue;
    $('panneau-titre').textContent = TITRES[vue];
    $('btn-retour').hidden = vue === 'chargement' || vue === 'starter' || vue === 'fin' || vue === 'menu';
    var br = vider($('btn-retour'));
    br.appendChild(icone('retour'));
    br.appendChild(document.createTextNode(VUES_MENU.indexOf(vue) !== -1 || !etat.run ? 'Retour au menu' : 'Retour a la carte'));
    document.body.classList.toggle('au-menu', VUES_MENU.indexOf(vue) !== -1);
    if (vue === 'partie') { rendrePartie(force); return; }
    etat.signaturePartie = '';
    var corps = vider($('panneau-corps'));
    ({ chargement: rendreChargement, starter: rendreStarter, fin: rendreFin, lancer: rendreLancer, equipe: rendreEquipe, collection: rendreCollection,
      boutique: rendreBoutique, coffres: rendreCoffres, inventaire: rendreInventaire, parametres: rendreParametres,
      menu: rendreMenu, charger: rendreChargerRun, historique: rendreHistorique, 'detail-run': rendreDetailRun })[vue](corps);
  }
  /* Fond plein ecran des ecrans sans carte (menu, starter, fin), braises par-dessus.
     Ecran titre : le champion le plus victorieux, toutes runs confondues (morts et fiches archivees compris) ;
     repli : starter de la derniere run, sinon un champion au hasard. */
  function choixFondMenu() {
    var total = {};
    (etat.runs || []).forEach(function (e) {
      var run = e.run || {};
      Object.keys(run.fiches || {}).forEach(function (id) { total[id] = (total[id] || 0) + (run.fiches[id].victoires || 0); });
      Object.keys(run.archives || {}).forEach(function (id) {
        (run.archives[id] || []).forEach(function (a) { total[id] = (total[id] || 0) + ((a && a.victoires) || 0); });
      });
    });
    var meilleur = Object.keys(total).filter(function (id) { return total[id] > 0; })
      .sort(function (a, b) { return total[b] - total[a] || nom(a).localeCompare(nom(b), 'fr'); })[0];
    if (meilleur) return { id: meilleur, forge: true, nom: nom(meilleur), legende: pluriel(total[meilleur], 'victoire') };
    var e = RU.derniereJouee(etat.runs) || (etat.runs || []).slice().sort(function (a, b) { return b.n - a.n; })[0];
    var st = e ? RU.resume(e.run).starter : null;
    if (st) return { id: st, legende: nom(st) + ', starter de la run ' + e.n };
    if (!etat.fondHasard && etat.index && etat.index.liste.length) etat.fondHasard = etat.index.liste[Math.floor(Math.random() * etat.index.liste.length)].id;
    return etat.fondHasard ? { id: etat.fondHasard, legende: nom(etat.fondHasard) } : null;
  }
  /* Menu : carrousel des illustrations de l'equipe de la derniere run jouee (celle de « Continuer »),
     une image toutes les 6 s en fondu. Sans equipe : fond fixe de choixFondMenu. */
  var carrousel = null; // { cle, minuteur }
  function arreterCarrousel() { if (carrousel) { clearInterval(carrousel.minuteur); carrousel = null; } }
  function equipeFondMenu() {
    var e = RU.derniereJouee(etat.runs);
    var ids = e ? RU.resume(e.run).equipe : [];
    return ids.length ? { n: e.n, ids: ids } : null;
  }
  function lancerCarrousel(f, equipe) {
    var cle = 'equipe:' + equipe.n + ':' + equipe.ids.join(',');
    if (carrousel && carrousel.cle === cle) return;
    arreterCarrousel();
    f.setAttribute('data-id', cle);
    f.querySelectorAll('.splash').forEach(function (n) { n.remove(); });
    var leg = vider($('fond-legende')), i = -1;
    function actif() { return carrousel && carrousel.cle === cle; }
    function suivant() {
      i = (i + 1) % equipe.ids.length;
      var id = equipe.ids[i], bloc = splash(id, 'splash-titre');
      bloc.firstChild.loading = 'eager';
      // la nouvelle image se pose par-dessus et apparait en fondu ; l'ancienne part une fois recouverte
      bloc.firstChild.addEventListener('load', function () {
        if (!actif()) return;
        vider(leg).className = 'fond-legende forge';
        leg.appendChild(el('span', { classe: 'forge-titre', texte: 'Equipe de la run ' + equipe.n }));
        leg.appendChild(el('strong', { classe: 'forge-nom', texte: nom(id) }));
        if (equipe.ids.length > 1) leg.appendChild(el('span', { classe: 'forge-victoires', texte: (equipe.ids.indexOf(id) + 1) + ' / ' + equipe.ids.length }));
        setTimeout(function () { if (actif()) f.querySelectorAll('.splash').forEach(function (n) { if (n !== bloc) n.remove(); }); }, 1300);
      });
      f.insertBefore(bloc, leg);
    }
    carrousel = { cle: cle, minuteur: equipe.ids.length > 1 ? setInterval(suivant, 6000) : null };
    suivant();
  }
  function majFond(vue) {
    var f = $('fond-titre');
    var menu = VUES_MENU.indexOf(vue) !== -1 || (vue === 'parametres' && !etat.run);
    var plein = menu || vue === 'starter' || vue === 'fin' || vue === 'chargement';
    f.hidden = $('braises').hidden = !plein;
    // la carte 3D est cachee sous le fond plein ecran : on arrete son rendu
    if (etat.carte) etat.carte.pause(plein);
    var equipe = menu ? equipeFondMenu() : null;
    if (equipe) { lancerCarrousel(f, equipe); return; }
    arreterCarrousel();
    if (!plein) return;
    var choix = null;
    if (menu) choix = choixFondMenu();
    else if (vue === 'fin' && etat.run) {
      var s = RU.resume(etat.run), idFin = s.mvp ? s.mvp.id : s.starter;
      if (idFin) choix = { id: idFin, legende: nom(idFin) + (s.mvp ? ', MVP de cette run' : ', starter de cette run') };
    }
    // legende : « Champion de la forge » en evidence (nom en grand, victoires en petit), sinon une ligne discrete
    var leg = vider($('fond-legende'));
    leg.className = 'fond-legende' + (choix && choix.forge ? ' forge' : '');
    if (choix && choix.forge) {
      leg.appendChild(el('span', { classe: 'forge-titre', texte: 'Champion de la forge' }));
      leg.appendChild(el('strong', { classe: 'forge-nom', texte: choix.nom }));
      leg.appendChild(el('span', { classe: 'forge-victoires', texte: choix.legende }));
    } else if (choix) leg.textContent = choix.legende;
    var id = choix ? choix.id : '';
    if (f.getAttribute('data-id') === id) return;
    f.setAttribute('data-id', id);
    f.querySelectorAll('.splash').forEach(function (n) { n.remove(); });
    if (id) f.insertBefore(splash(id, 'splash-titre'), f.firstChild);
  }

  // Bouton retour du panneau (et Echap) : sous-pages du menu -> menu ; sans run chargee -> menu ; sinon la carte
  function retour() {
    if (etat.menu) { etat.menuVue = etat.menuVue === 'detail-run' ? 'historique' : 'menu'; rendre(); return; }
    if (!etat.run) { ouvrirMenu(); return; }
    aller('accueil');
  }

  function aller(vue) {
    // raccourci : « Morts » est un onglet de la Collection ; la Collection s'ouvre sur « Obtenus »
    if (vue === 'morts') { etat.ongletCollection = 'morts'; vue = 'collection'; }
    else if (vue === 'collection' && etat.vue !== 'collection') etat.ongletCollection = 'obtenus';
    if (vue !== 'inventaire') etat.badgesInventaire = null;
    if (vue === 'coffres' && etat.vue !== 'coffres') etat.typeCoffre = null;
    etat.vue = vue;
    if (vue === 'lancer') { var sel = selectionCourante(); etat.choixLancer = sel ? { id: sel.id, style: sel.style } : { id: null, style: null }; }
    rendre();
    var t = $('panneau-titre');
    if (!$('panneau').hidden && t) { t.tabIndex = -1; t.focus(); }
  }

  /* --- Chargement, starter, fin ----------------------------------------------------- */
  var messageChargement = { titre: 'Chargement', texte: 'Lecture de la run et de la liste des champions...' };
  function rendreChargement(corps) {
    $('panneau-titre').textContent = messageChargement.titre;
    corps.appendChild(el('p', { classe: 'consigne', texte: messageChargement.texte }));
  }

  function rendreStarter(corps) {
    var run = etat.run;
    if (!run) {
      corps.appendChild(el('p', { classe: 'consigne', texte: 'Trois champions de roles differents sont tires. Tu en gardes un : c\'est ta seule vie au depart. Chaque victoire te donne une chance de capturer un adversaire ; chaque defaite coute le style joue.' }));
      corps.appendChild(el('div', { classe: 'actions' }, [
        el('button', { type: 'button', classe: 'btn principal grand', onclick: nouvelleRun }, [icone('nouvelle'), 'Tirer mes starters']),
        el('button', { type: 'button', classe: 'btn discret', onclick: ouvrirMenu }, [icone('menu'), 'Menu'])
      ]));
      return;
    }
    corps.appendChild(el('p', { classe: 'consigne', texte: 'Trois roles, trois champions. Celui que tu prends ouvre la montee.' }));
    var ul = el('ul', { classe: 'starters' });
    run.starter.propositions.forEach(function (prop) {
      var c = champion(prop.id);
      var carte = el('button', { type: 'button', classe: 'starter-carte', onclick: function () { agir(function (rn) { return R.choisirStarter(rn, prop.id, Date.now()); }); etat.vue = 'accueil'; rendre(); } });
      // illustration en fond de carte ; le portrait ne sert que si elle manque (hors ligne)
      carte.appendChild(splash(prop.id, 'splash-starter', carte));
      [
        portrait(prop.id, 'geant'),
        el('span', { classe: 'starter-role', texte: R.NOMS_ROLES[prop.role] }),
        el('span', { classe: 'starter-nom', texte: c ? c.nom : prop.id }),
        el('span', { classe: 'starter-titre', texte: c ? c.titre : '' }),
        prop.style && regles().styleImpose ? el('span', { classe: 'starter-style' }, [avecIcone(prop.style, undefined, 22)]) : null,
        el('span', { classe: 'starter-prendre', texte: 'Prendre ' + (c ? c.nom : prop.id) })
      ].forEach(function (n) { if (n) carte.appendChild(n); });
      ul.appendChild(el('li', null, [carte]));
    });
    corps.appendChild(ul);
    var reste = R.relancesRestantes(run, regles());
    corps.appendChild(el('div', { classe: 'actions relance' }, [
      reste > 0 ? el('button', { type: 'button', classe: 'btn', onclick: function () { agir(function (rn) { return R.relancerStarters(rn, etat.index.liste, regles(), Math.random, Date.now(), stylesDe); }); } }, [icone('nouvelle'), 'Relancer le tirage']) : null,
      el('span', { classe: 'note', texte: reste > 0 ? (reste === 1 ? 'Une relance possible.' : reste + ' relances possibles.') : 'Pas de relance : ce tirage est le bon.' }),
      el('button', { type: 'button', classe: 'btn discret pousse-droite', onclick: ouvrirMenu }, [icone('menu'), 'Menu'])
    ]));
  }

  function rendreFin(corps) {
    var run = etat.run;
    var comptees = R.partiesComptees(run);
    var victoires = run.parties.filter(function (p) { return p.resultat === 'victoire'; }).length;
    var gagne = run.parties.reduce(function (t, p) { return t + (p.argent || 0); }, 0);
    corps.appendChild(el('p', { classe: 'fin-titre', texte: run.abandon ? 'Run abandonnee.' : 'Plus personne debout.' }));
    corps.appendChild(el('p', { classe: 'consigne', texte: pluriel(comptees, 'partie') + ', ' + pluriel(victoires, 'victoire') + ', ' + pluriel(Object.keys(run.fiches).length, 'champion') + ' passes par la collection, ' + gagne.toLocaleString('fr-FR') + ' pieces gagnees. La run part dans l\'historique ; la prochaine repart de zero (argent, ameliorations, objets).' }));
    if (run.cimetiere.length) {
      var g = el('ul', { classe: 'grille petite' });
      run.cimetiere.forEach(function (id) { g.appendChild(el('li', { classe: 'carte-champion mort' }, [portrait(id, 'moyen'), el('span', { classe: 'carte-nom', texte: nom(id) })])); });
      corps.appendChild(g);
    }
    var actions = el('div', { classe: 'actions' });
    if (!run.abandon && E.quantite(run, 'rappel') > 0 && E.objetsUtiles(run, 'mort', {}, regles(), stylesDe).length) {
      actions.appendChild(el('button', { type: 'button', classe: 'btn', onclick: function () { choisirRappel(); } }, ['Utiliser un Rappel']));
    }
    actions.appendChild(el('button', { type: 'button', classe: 'btn principal grand', onclick: nouvelleRun }, [icone('nouvelle'), 'Tirer mes starters']));
    actions.appendChild(el('button', { type: 'button', classe: 'btn discret', onclick: ouvrirMenu }, [icone('menu'), 'Menu']));
    corps.appendChild(actions);
  }

  /* --- Plusieurs runs : nouvelle, chargement, menu ------------------------------------ */
  function quitterRunAffichee() {
    etat.sim = null; etat.live = null; etat.liveSource = null; etat.vue = 'accueil';
    etat.choixLancer = { id: null, style: null }; etat.signaturePartie = '';
    if (etat.carte) { etat.carte.detruire(); etat.carte = null; }
    $('scene').hidden = true;
  }
  // Nouvelle run dans un nouveau fichier : les autres runs restent sauvegardees. Argent, objets... repartent de zero.
  function nouvelleRun() {
    var n = RU.numeroSuivant(etat.runs), run;
    try {
      run = R.nouvelleRun(etat.index.liste, regles(), Math.random, Date.now(), stylesDe, etat.run ? etat.run.profil : RU.profilRecent(etat.runs));
    } catch (e) { alerte(e.message); return; }
    quitterRunAffichee();
    etat.run = run; etat.n = n; etat.menu = false;
    sauverRun();
    rendre();
  }
  function chargerRun(entree) {
    if (!entree) return;
    quitterRunAffichee();
    etat.run = R.migrerRun(entree.run);
    etat.n = entree.n; etat.menu = false;
    etat.run.ouverteLe = new Date().toISOString();
    var partis = etat.run.migrationRelaches;
    delete etat.run.migrationRelaches;
    sauverRun();
    if (etat.classement) noterRangClient(etat.classement);
    rendre();
    if (partis && partis.length) alerte('Equipe limitee a ' + R.EQUIPE_MAX + ' : ' + partis.map(nom).join(', ') + (partis.length > 1 ? ' sont relaches' : ' est relache') + '. Tu les retrouves dans la Collection.');
    if (etat.run.captureEnAttente && !etat.run.partieEnCours) setTimeout(reprendreCapture, 0);
  }
  function ouvrirMenu() {
    if (etat.sceneEnCours) return;
    etat.menu = true; etat.menuVue = 'menu';
    $('scene').hidden = true;
    rendre();
  }
  function allerMenu(vue) { etat.menuVue = vue; rendre(); }

  function dateCourte(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function texteRangDe(r) { return r && r.tier ? L.texteRangCourt(r.tier, r.division) + ' ' + (r.lp || 0) + ' LP' : 'Unranked'; }
  function enteteRun(e, s) {
    return el('span', { classe: 'run-tete' }, [
      s.starter ? portrait(s.starter, 'moyen') : el('span', { classe: 'portrait moyen vide' }),
      el('span', { classe: 'run-nom', texte: 'Run ' + e.n }),
      el('span', { classe: 'run-starter', texte: s.starter ? 'Starter : ' + nom(s.starter) : 'Starter a choisir' })
    ]);
  }

  function rendreMenu(corps) {
    var suite = RU.derniereJouee(etat.runs);
    var nEnCours = RU.listeEnCours(etat.runs).length, nFinies = RU.listeTerminees(etat.runs).length;
    // sans run en cours : « Continuer » disparait et « Nouvelle run » passe en avant ; un bouton grise dit pourquoi
    // bouton du menu : icone, intitule, ligne d'explication (la raison quand il est grise)
    function entree(ico, titre, sous, classe, action, inactif) {
      return el('button', { type: 'button', classe: 'btn grand entree-menu ' + (classe || ''), disabled: !!inactif, onclick: action }, [
        icone(ico), el('span', { classe: 'entree-texte' }, [el('span', { classe: 'entree-titre', texte: titre }), el('small', { texte: sous })])
      ]);
    }
    var principal = el('nav', { classe: 'menu-titre', 'aria-label': 'Menu' }, [
      suite ? entree('jouer', 'Continuer la run', 'Run ' + suite.n + (suite.run.starter && suite.run.starter.choisi ? ', ' + nom(suite.run.starter.choisi) : ''), 'principal', function () { chargerRun(suite); }) : null,
      entree('nouvelle', 'Nouvelle run', 'tirage des starters' + (suite ? ' ; les autres runs restent' : ''), suite ? '' : 'principal', nouvelleRun),
      entree('charger', 'Charger une run', nEnCours ? pluriel(nEnCours, 'run en cours', 'runs en cours') : 'aucune run en cours a charger', '', function () { allerMenu('charger'); }, !nEnCours),
      entree('historique', 'Historique des runs', nFinies ? pluriel(nFinies, 'run terminee', 'runs terminees') : 'aucune run terminee pour l\'instant', '', function () { allerMenu('historique'); }, !nFinies)
    ]);
    corps.appendChild(principal);
    corps.appendChild(el('p', { classe: 'menu-discret' }, [
      el('button', { type: 'button', classe: 'btn discret', onclick: function () { etat.menu = false; aller('parametres'); } }, [icone('parametres'), 'Parametres'])
    ]));
  }

  function rendreChargerRun(corps) {
    var liste = RU.listeEnCours(etat.runs);
    if (!liste.length) { corps.appendChild(el('p', { classe: 'consigne', texte: 'Aucune run en cours.' })); return; }
    var ul = el('ul', { classe: 'liste-runs' });
    liste.forEach(function (e) {
      var s = RU.resume(e.run);
      var equipe = el('span', { classe: 'run-equipe' });
      s.equipe.forEach(function (id) { equipe.appendChild(portrait(id, 'mini', true)); });
      ul.appendChild(el('li', null, [
        el('button', { type: 'button', classe: 'run-carte', onclick: function () { chargerRun(e); } }, [
          splash(s.starter, 'splash-run'),
          enteteRun(e, s),
          el('span', { classe: 'run-info', texte: (s.dernierePartie ? 'Derniere partie le ' + dateCourte(s.dernierePartie) : 'Pas encore de partie') + ' · ' + pluriel(s.parties, 'partie') + ', ' + pluriel(s.victoires, 'victoire') + ' · ' + texteRangDe(s.rang) }),
          equipe
        ]),
        el('button', { type: 'button', classe: 'btn danger mini', onclick: function () { supprimerRun(e); } }, [icone('supprimer'), 'Supprimer'])
      ]));
    });
    corps.appendChild(ul);
  }
  function supprimerRun(e) {
    confirmer('Supprimer la run ' + e.n + ' ? Elle disparait du menu (le fichier est mis de cote dans runs\\supprimees).', 'Supprimer').then(function (oui) {
      if (!oui) return;
      api('/api/supprimer-run/' + e.n).then(function () {
        etat.runs = etat.runs.filter(function (x) { return x.n !== e.n; });
        if (etat.n === e.n) { quitterRunAffichee(); etat.run = null; etat.n = null; }
        alerte('Run ' + e.n + ' supprimee.');
        rendre();
      }).catch(function (err) { alerte('Suppression impossible : ' + err.message); });
    });
  }

  function texteCause(s) { return s.cause === 'abandon' ? 'Abandonnee' : 'Perdue : plus personne debout'; }
  function rendreHistorique(corps) {
    var liste = RU.listeTerminees(etat.runs);
    if (!liste.length) { corps.appendChild(el('p', { classe: 'consigne', texte: 'Aucune run terminee.' })); return; }
    var ul = el('ul', { classe: 'liste-runs' });
    liste.forEach(function (e) {
      var s = RU.resume(e.run);
      ul.appendChild(el('li', null, [
        el('button', { type: 'button', classe: 'run-carte', onclick: function () { etat.detailRun = e.n; allerMenu('detail-run'); } }, [
          splash(s.mvp ? s.mvp.id : s.starter, 'splash-run'),
          enteteRun(e, s),
          el('span', { classe: 'run-info', texte: texteCause(s) + ' · ' + pluriel(s.parties, 'partie') + ', ' + pluriel(s.victoires, 'victoire') + ' · meilleur rang ' + texteRangDe(s.meilleurRang) }),
          el('span', { classe: 'run-info', texte: (s.mvp ? 'MVP : ' + nom(s.mvp.id) + ' (' + pluriel(s.mvp.victoires, 'victoire') + ')' : 'Pas de MVP') + ' · ' + s.argentGagne.toLocaleString('fr-FR') + ' pieces gagnees' })
        ])
      ]));
    });
    corps.appendChild(ul);
  }
  // Detail d'une run terminee : lecture seule (resume, cimetiere, journal)
  function rendreDetailRun(corps) {
    var e = etat.runs.filter(function (x) { return x.n === etat.detailRun; })[0];
    if (!e) { etat.menuVue = 'historique'; rendreHistorique(corps); return; }
    var run = e.run, s = RU.resume(run);
    $('panneau-titre').textContent = 'Run ' + e.n;
    if (s.mvp || s.starter) corps.appendChild(splash(s.mvp ? s.mvp.id : s.starter, 'splash-banniere'));
    corps.appendChild(el('p', { classe: 'consigne', texte: texteCause(s) + '. ' + (s.starter ? 'Starter : ' + nom(s.starter) + '. ' : '') + pluriel(s.parties, 'partie') + ', ' + pluriel(s.victoires, 'victoire') + ', meilleur rang ' + texteRangDe(s.meilleurRang) + ', ' + s.argentGagne.toLocaleString('fr-FR') + ' pieces gagnees.' }));
    if (s.mvp) corps.appendChild(el('p', { classe: 'run-mvp' }, [portrait(s.mvp.id, 'moyen'), el('span', { texte: 'MVP : ' + nom(s.mvp.id) + ', ' + pluriel(s.mvp.victoires, 'victoire') }), iconesDeFiche(run.fiches && run.fiches[s.mvp.id], 18)]));
    if ((run.cimetiere || []).length) {
      corps.appendChild(el('h3', { texte: 'Cimetiere' }));
      var g = el('ul', { classe: 'grille petite' });
      run.cimetiere.forEach(function (id) { g.appendChild(el('li', { classe: 'carte-champion mort' }, [portrait(id, 'moyen', true), el('span', { classe: 'carte-nom', texte: nom(id) }), iconesDeFiche(run.fiches && run.fiches[id], 16)])); });
      corps.appendChild(g);
    }
    corps.appendChild(el('h3', { texte: 'Journal' }));
    var j = el('ul', { classe: 'journal' }), jour = '';
    (run.journal || []).slice().reverse().forEach(function (x) {
      var d = dateCourte(x.t);
      if (d !== jour) { jour = d; j.appendChild(el('li', { classe: 'jour', texte: d })); }
      var h = x.t ? new Date(x.t) : null;
      j.appendChild(el('li', { classe: 'ligne t-' + x.type }, [
        el('time', { texte: h && !isNaN(h) ? String(h.getHours()).padStart(2, '0') + ':' + String(h.getMinutes()).padStart(2, '0') : '' }),
        el('span', { texte: R.texteJournal(x, nom, libelle) })
      ]));
    });
    corps.appendChild(j);
  }

  /* --- Champion de la prochaine partie (rond de l'accueil, pre-rempli dans Lancer) --- */
  function selectionCourante() {
    return etat.run && etat.run.statut === 'en_cours' ? R.selectionLancer(etat.run, regles()) : null;
  }
  function memoriserSelection(id, style) {
    try { etat.run = R.choisirSelection(etat.run, id, style, regles()); } catch (e) { alerte(e.message); return false; }
    sauverRun();
    return true;
  }
  function texteStyleSelection(sel) {
    if (!regles().styleImpose) return '';
    if (R.niveau(etat.run, 'regard') > 0) return 'style choisi en partie';
    return sel.style ? libelle(sel.style) : '';
  }
  // Petit selecteur : equipe seulement, fatigues grises avec la raison, puis le style s'il y en a plusieurs
  function ouvrirSelecteur() {
    var run = etat.run, r = regles();
    if (!run || run.statut !== 'en_cours' || run.partieEnCours) return;
    var courant = selectionCourante(), seuil = R.seuilFatigue(run, r);
    var grille = el('div', { classe: 'selecteur-equipe' }, R.vivants(run).map(function (id) {
      var repos = R.estFatigue(run, id, r), nb = stylesJouables(id).length;
      return el('button', {
        type: 'submit', value: id, disabled: repos,
        classe: 'choix-champion' + (courant && courant.id === id ? ' choisi' : '') + (repos ? ' repos' : ''),
        title: repos ? nom(id) + ' doit se reposer une partie.' : null
      }, [
        portrait(id, 'moyen'),
        el('span', { classe: 'carte-nom', texte: nomEquipe(id) }),
        repos ? el('span', { classe: 'carte-info', texte: 'Au repos : ' + seuil + ' parties d\'affilee' }) : (nb ? iconesStyles(id, { taille: 20 }) : null)
      ]);
    }));
    demander({ titre: 'Qui monte la prochaine partie ?', contenu: grille, choix: [{ valeur: '', libelle: 'Annuler' }] }).then(function (id) {
      if (!id) return;
      var styles = stylesJouables(id);
      var plusieurs = r.styleImpose && R.niveau(run, 'regard') === 0 && styles.length > 1;
      var defaut = R.selectionLancer(R.choisirSelection(etat.run, id, null, r), r).style;
      (plusieurs ? demander({ titre: 'Style de ' + nom(id), texte: 'Il sera verrouille une fois la partie lancee.',
        choix: styles.map(function (s) { return { valeur: s, libelle: avecIcone(s), classe: s === defaut ? 'principal' : 'discret' }; }) })
        : Promise.resolve(null)).then(function (style) {
        if (memoriserSelection(id, style || null)) rendre();
      });
    });
  }

  /* --- Lancer une partie ------------------------------------------------------------- */
  function rendreLancer(corps) {
    var run = etat.run, r = regles();
    if (run.captureEnAttente) {
      corps.appendChild(el('p', { classe: 'consigne', texte: 'Une capture attend encore sa tentative.' }));
      corps.appendChild(el('button', { type: 'button', classe: 'btn principal', onclick: reprendreCapture }, ['Tenter la capture']));
      return;
    }
    var choix = etat.choixLancer;
    var vivants = R.vivants(run);
    var seul = vivants.length === 1 && R.fatigueIgnoree(run, vivants[0], r);
    corps.appendChild(el('p', { classe: 'consigne' }, [iconeJeu(), etat.banni ? nom(etat.banni) + ' est banni' + (vivants.length > 1 ? ' : choisis un autre champion.' : '. C\'est ton seul champion : relance la file avec lui.') : 'Qui monte cette fois ? Lance la file, puis clique sur ton champion.']));
    if (seul) corps.appendChild(el('p', { classe: 'note', texte: nom(vivants[0]) + ' est fatigue, mais c\'est ton seul champion vivant : il continue.' }));
    var grille = el('ul', { classe: 'grille' });
    vivants.forEach(function (id) {
      // banni : grise seulement s'il reste un autre champion jouable
      var banni = etat.banni === id && vivants.some(function (x) { return x !== id && !R.estFatigue(run, x, r); });
      var repos = banni || R.estFatigue(run, id, r);
      var nb = stylesJouables(id).length;
      grille.appendChild(el('li', null, [el('button', {
        type: 'button', classe: 'carte-champion' + (choix.id === id ? ' choisi' : '') + (repos ? ' repos' : ''),
        disabled: repos, 'aria-pressed': choix.id === id ? 'true' : 'false',
        title: banni ? nom(id) + ' est banni pour cette partie.' : (repos ? nom(id) + ' doit se reposer une partie.' : null),
        onclick: function () {
          etat.choixLancer = { id: id, style: null };
          if (memoriserSelection(id, null)) { var s = R.selectionLancer(etat.run, regles()); if (s && s.id === id) etat.choixLancer.style = s.style; }
          rendrePanneau();
        }
      }, [
        splash(id, 'splash-carte'),
        portrait(id, 'moyen'),
        el('span', { classe: 'carte-nom', texte: nomEquipe(id) }),
        pipsVies(id),
        banni || repos || !nb ? el('span', { classe: 'carte-info', texte: banni ? 'Banni cette partie' : (repos ? 'Se repose : joue un autre champion' : '') }) : iconesStyles(id, { taille: 20, morts: true }),
        barreFatigue(id)
      ])]));
    });
    corps.appendChild(grille);
    if (!choix.id || !R.estVivant(run, choix.id)) return;

    // Build : liste deroulante a droite du champion choisi (verrouille une fois lance), ou pendant la partie avec Regard tactique
    var styles = stylesJouables(choix.id);
    var libre = R.niveau(run, 'regard') > 0;
    var fiche = run.fiches[choix.id] || {};
    var choixBuild = null;
    if (r.styleImpose && styles.length) {
      if (libre) choixBuild = el('span', { classe: 'note', texte: 'Build choisi pendant la partie (Regard tactique)' });
      else {
        if (!choix.style || styles.indexOf(choix.style) === -1) choix.style = styles.indexOf(fiche.dernierStyle) !== -1 ? fiche.dernierStyle : styles[0];
        choixBuild = el('label', { classe: 'choix-build' }, [
          IS.iconeStyle(choix.style, 20, 'vivant'),
          el('select', { 'aria-label': 'Build de la partie', disabled: styles.length < 2,
            onchange: function (ev) { choix.style = ev.target.value; memoriserSelection(choix.id, choix.style); rendrePanneau(); } },
            styles.map(function (s) { return el('option', { value: s, selected: s === choix.style, texte: libelle(s) }); }))
        ]);
      }
    }
    corps.appendChild(el('div', { classe: 'ligne-choisi' }, [portrait(choix.id, 'moyen'), el('strong', { texte: nomEquipe(choix.id) }), choixBuild]));
    var style = r.styleImpose && !libre ? (choix.style || styles[0]) : undefined;
    corps.appendChild(el('div', { classe: 'actions' }, [
      el('button', { type: 'button', classe: 'btn principal grand', onclick: function () { lancerPartie(choix.id, 'manuel', null, style); } }, ['Lancer avec ' + nomEquipe(choix.id)]),
      el('button', { type: 'button', classe: 'btn discret', onclick: function () { lancerSimulation(choix.id, style); }, title: 'Fausse partie acceleree, pour essayer l\'appli sans le jeu' }, ['Simuler une partie'])
    ]));
    if (etat.avertLive) corps.appendChild(el('p', { classe: 'note', texte: etat.avertLive }));
  }
  /* Petite icone : l'appli lit-elle le jeu ? vert = partie lue, or = client LoL connecte, gris = rien */
  function iconeJeu() {
    var suivi = reglagesApp().suiviAuto;
    var niveau = !suivi ? 'coupe' : etat.liveOk ? 'partie' : etat.clientOk ? 'client' : 'absent';
    var texte = { coupe: 'Suivi du jeu coupe (Parametres)', partie: 'Partie LoL lue', client: 'Client LoL connecte', absent: 'Jeu non detecte' }[niveau];
    return el('span', { classe: 'icone-jeu ' + niveau, id: 'icone-jeu', title: texte, role: 'img', 'aria-label': texte });
  }
  function majIconeJeu() {
    var ancien = $('icone-jeu');
    if (ancien) ancien.replaceWith(iconeJeu());
  }

  function lancerPartie(id, source, cleLive, style) {
    var ok = agir(function (run) {
      var r = R.commencerPartie(run, id, regles(), Math.random, Date.now(), source, stylesDe, style);
      if (cleLive) r.partieEnCours.cleLive = cleLive;
      return r;
    });
    if (!ok) return false;
    etat.saisie = { lp: '', kill: '', scores: {}, touches: {} };
    etat.lpLuFin = false; etat.avertLive = ''; etat.refusLancement = {}; etat.banni = null;
    etat.vue = 'partie';
    rendre();
    if (reglagesApp().lpAuto) {
      lireClassement().then(function (c) {
        if (c && etat.run.partieEnCours) { etat.run = R.cloner(etat.run); etat.run.partieEnCours.lpAvant = c; sauverRun(); }
      });
    }
    setTimeout(proposerLancement, 0);
    return true;
  }

  function lancerSimulation(id, style) {
    var sim = S.creerSimulation(etat.index, id, Math.random);
    var analyse = L.analyserPartie(sim.a(0), sim.nomActif, etat.index);
    if (!lancerPartie(id, 'simulation', cleDePartie('simulation', analyse), style)) return;
    etat.sim = sim; etat.simDebut = Date.now();
    etat.live = analyse; etat.liveSource = 'simulation';
    rendre();
  }

  // Objets du lancement : proposes un par un, jamais utilises sans accord
  var enProposition = false;
  function proposerLancement() {
    if (enProposition || !etat.run || !etat.run.partieEnCours || etat.sceneEnCours || $('question').open) return;
    var utiles = E.objetsUtiles(etat.run, 'lancement', {}, regles(), stylesDe).filter(function (c) { return !etat.refusLancement[c]; });
    if (!utiles.length) return;
    enProposition = true;
    var code = utiles[0];
    proposerObjetLancement(code).then(function () {
      enProposition = false;
      proposerLancement();
    });
  }
  function proposerObjetLancement(code) {
    var p = etat.run.partieEnCours;
    if (code === 'appat' || code === 'appat_mineur') {
      var bonus = code === 'appat' ? 25 : 10;
      var champ = el('input', { list: 'liste-champions', placeholder: 'Champion adverse', 'aria-label': 'Champion a attirer', autocomplete: 'off' });
      var adv = etat.live && etat.liveSource === p.source ? etat.live.adversaires.map(function (j) { return j.champion; }).filter(Boolean) : [];
      var contenu = el('div', { classe: 'champ-question' }, [el('label', { texte: 'Champion vise' }), champ,
        adv.length ? el('p', { classe: 'detail', texte: 'En face : ' + adv.map(nom).join(', ') }) : null]);
      return proposerObjet(code, '+' + bonus + ' % de capture sur le champion que tu designes, pour cette partie.', contenu).then(function (oui) {
        if (!oui) { etat.refusLancement[code] = true; return; }
        var c = etat.index.parCleNom[L.cleNom(champ.value)];
        if (!c) { alerte('Champion inconnu : choisis un nom dans la liste.'); return; }
        utiliser(code, { cible: c.id });
      });
    }
    if (code === 'contrat') {
      return demander({
        titre: 'Utiliser Contrat dore ?', texte: E.OBJETS.contrat.effet,
        detail: 'Tu en as ' + E.quantite(etat.run, 'contrat') + '. Il disparait a l\'usage.',
        choix: [{ valeur: 'non', libelle: 'Garder' }, { valeur: 'zero_mort', libelle: E.PARIS.zero_mort, classe: 'principal' }, { valeur: 'dix_kills', libelle: E.PARIS.dix_kills, classe: 'principal' }]
      }).then(function (v) {
        if (v === 'zero_mort' || v === 'dix_kills') utiliser('contrat', { pari: v });
        else etat.refusLancement.contrat = true;
      });
    }
    return proposerObjet(code).then(function (oui) { if (oui) utiliser(code); else etat.refusLancement[code] = true; });
  }

  /* --- Partie en cours ---------------------------------------------------------------- */
  function liveDeLaPartie() {
    var p = etat.run && etat.run.partieEnCours;
    return p && etat.liveSource === p.source ? etat.live : null;
  }

  function memoriserSaisie() {
    var s = etat.saisie;
    ['kills', 'deaths', 'assists', 'cs', 'vision'].forEach(function (k) { var c = $('score-' + k); if (c) s.scores[k] = c.value; });
    if ($('saisie-lp')) s.lp = $('saisie-lp').value;
    if ($('saisie-kill')) s.kill = $('saisie-kill').value;
  }

  function rendrePartie(force) {
    var run = etat.run, p = run.partieEnCours;
    var live = liveDeLaPartie();
    // les scores lus en direct ne redessinent pas le panneau : seules les valeurs changent (majScoresLive)
    var signature = JSON.stringify([p, run.profil.inventaire, live && live.fin, !!(live && live.scores), live && live.joueurs.map(function (x) { return x.champion; }),
      etat.avertLive, live && live.monChampion, etat.liveSource, etat.sim ? 1 : 0, etat.reglages]);
    if (!force && signature === etat.signaturePartie) { rendreChrono(); majScoresLive(live); return; }
    etat.signaturePartie = signature;
    var actif = document.activeElement && document.activeElement.id;
    memoriserSaisie();
    var corps = vider($('panneau-corps'));
    var r = regles(), ph = R.phase(run, r);
    $('panneau-titre').textContent = 'Partie ' + p.numero + ({ manuel: '', jeu: ', lue dans le jeu', simulation: ', simulation' }[p.source] || '');

    // Champion, style, effets
    var styles = stylesJouables(p.champion);
    var tete = el('div', { classe: 'joue' }, [splash(p.champion, 'splash-joue'), portrait(p.champion, 'moyen'), el('div', null, [
      el('p', { classe: 'joue-nom', texte: nom(p.champion) }),
      el('p', { classe: 'joue-info', texte: ph.nom === 'garantie' ? 'Victoire = capture garantie parmi les champions tues' : 'Victoire = une tentative de capture' }),
      el('p', { classe: 'chrono', id: 'chrono' })
    ])]);
    corps.appendChild(tete);
    if (r.styleImpose && p.style) {
      if (R.styleModifiable(p) && styles.length > 1) {
        corps.appendChild(el('div', { classe: 'choix-style', role: 'group', 'aria-label': 'Style joue' }, [el('span', { texte: p.styleLibre ? 'Style (libre toute la partie) :' : 'Style joue :' })].concat(styles.map(function (s) {
          return el('button', { type: 'button', classe: 'btn discret' + (s === p.style ? ' actif' : ''), 'aria-pressed': s === p.style ? 'true' : 'false',
            onclick: function () { if (s !== p.style || !p.styleChoisi) agir(function (rn) { return R.choisirStylePartie(rn, s, Date.now()); }); } }, [avecIcone(s)]);
        }))));
      } else {
        corps.appendChild(el('p', { classe: 'style-joue' }, [el('span', { classe: 'verrou', texte: 'Style verrouille' }), ' ', p.style ? avecIcone(p.style) : null]));
      }
    }
    var effets = Object.keys(p.effets || {});
    if (effets.length) {
      var noms = { encens: 'Encens', ruban: 'Ruban', bourse_percee: 'Bourse percee', oeil: 'Oeil tactique' };
      corps.appendChild(el('p', { classe: 'effets', texte: 'Actif cette partie : ' + effets.map(function (k) {
        var v = p.effets[k];
        if (k === 'appat') return 'Appat sur ' + nom(v.id) + ' (+' + v.bonus + ' %)';
        if (k === 'contrat') return 'Contrat dore : ' + E.PARIS[v.pari].toLowerCase();
        return noms[k] || k;
      }).join(', ') + '.' }));
    }
    var sac = E.objetsUtiles(run, 'lancement', {}, r, stylesDe);
    if (sac.length) {
      corps.appendChild(el('p', { classe: 'sac' }, [el('span', { texte: 'Dans ton inventaire : ' })].concat(sac.map(function (code) {
        return el('button', { type: 'button', classe: 'btn mini', onclick: function () { delete etat.refusLancement[code]; proposerObjetLancement(code); } }, [nomObjet(code) + ' x' + E.quantite(run, code)]);
      }))));
    }
    if (p.source === 'simulation' && !etat.sim) corps.appendChild(el('p', { classe: 'note attention', texte: 'Simulation interrompue par un rechargement : termine la partie a la main.' }));
    if (live && live.monChampion && live.monChampion !== p.champion) corps.appendChild(el('p', { classe: 'note attention', texte: 'Le jeu indique ' + nom(live.monChampion) + ' : verifie le champion joue.' }));
    if (p.fenetre) corps.appendChild(el('p', { classe: 'fenetre', id: 'fenetre' }));

    // Adversaires : kills et assists, chance de capture
    var comptes = R.comptesParChampion(p);
    var options = R.optionsCapture(run, p, p.numero, r, stylesDe);
    var pctDe = {};
    options.forEach(function (o) { pctDe[o.id] = o; });
    var ids = [];
    function ajouterId(id) { if (id && id !== p.champion && ids.indexOf(id) === -1) ids.push(id); }
    if (live) live.adversaires.forEach(function (j) { ajouterId(j.champion); });
    (p.adversaires || []).forEach(ajouterId);
    (p.kills || []).concat(p.assists || []).forEach(function (a) { ajouterId(a.id); });
    function compteur(id, type, valeur) {
      var mot = type === 'kills' ? 'kill' : 'assist';
      return el('span', { classe: 'compteur' }, [
        el('button', { type: 'button', classe: 'pm', 'aria-label': 'Retirer un ' + mot + ' sur ' + nom(id), disabled: valeur < 1, onclick: function () { agir(function (rn) { return R.retirerAction(rn, type, id); }); } }, ['-']),
        el('span', { classe: 'valeur', texte: String(valeur) }),
        el('button', { type: 'button', classe: 'pm', 'aria-label': 'Ajouter un ' + mot + ' sur ' + nom(id), onclick: function () { agir(function (rn) { return R.ajouterAction(rn, type, { id: id, temps: null, source: 'manuel' }); }); } }, ['+'])
      ]);
    }
    var table = el('table', { classe: 'adversaires' }, [
      el('thead', null, [el('tr', null, [el('th', { scope: 'col', texte: 'En face' }), el('th', { scope: 'col', texte: 'Kills' }), el('th', { scope: 'col', texte: 'Assists' }), el('th', { scope: 'col', texte: 'Capture' })])]),
      el('tbody', null, ids.map(function (id) {
        var c = comptes[id] || { kills: 0, assists: 0 };
        var ch = pctDe[id] ? pctDe[id].pct + ' %' : (!c.kills && !c.assists ? '' : (ph.nom === 'garantie' && !c.kills ? 'il faut un kill' : 'pas capturable'));
        return el('tr', { classe: pctDe[id] ? 'eligible' : '' }, [
          el('th', { scope: 'row' }, [portrait(id, 'mini'), el('span', { texte: nom(id) })]),
          el('td', null, [compteur(id, 'kills', c.kills)]), el('td', null, [compteur(id, 'assists', c.assists)]),
          el('td', { classe: pctDe[id] ? 'chance' : 'chance non', texte: ch })
        ]);
      }))
    ]);
    var ch = R.chancesCapture(run, p, r);
    corps.appendChild(el('section', { classe: 'bloc' }, [
      el('h3', { texte: 'Tes kills et assists sur l\'equipe adverse' }),
      ids.length ? table : el('p', { classe: 'note', texte: live ? 'Aucun adversaire lu pour l\'instant.' : 'Ajoute les champions adverses pour noter tes kills et assists.' }),
      el('div', { classe: 'ligne-saisie' }, [
        el('input', { id: 'saisie-kill', list: 'liste-champions', placeholder: 'Champion adverse', 'aria-label': 'Champion adverse a ajouter', autocomplete: 'off', onkeydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); ajouterAdversaireManuel(); } } }),
        el('button', { type: 'button', classe: 'btn discret', onclick: ajouterAdversaireManuel }, ['Ajouter'])
      ]),
      el('p', { classe: 'note', texte: ph.nom === 'garantie' ? 'Partie ' + ph.numero + ' sur ' + ph.total + ' a capture garantie : en cas de victoire, un champion tue au choix, a coup sur.'
        : 'En cas de victoire : ' + ch.pctKill + ' % par kill, ' + ch.pctAssist + ' % par assist sur le champion vise.' })
    ]));

    // Fin de partie : K/D/A, CS, vision (argent), LP pour info
    var sc = live && live.scores;
    var s = etat.saisie.scores;
    // kills et assists du tableau par adversaire : valeur par defaut de la ligne de fin, ou ecart signale
    var duTableau = { kills: 0, assists: 0 };
    Object.keys(comptes).forEach(function (id) { duTableau.kills += comptes[id].kills || 0; duTableau.assists += comptes[id].assists || 0; });
    function champScore(k, lib, max) {
      var parDefaut = sc ? String(sc[k]) : (k === 'kills' || k === 'assists' ? String(duTableau[k]) : (s[k] || ''));
      var valeur = s[k] !== undefined && s[k] !== '' && etat.saisie.touches[k] ? s[k] : parDefaut;
      return el('label', { classe: 'score' }, [el('span', { texte: lib }), el('input', {
        id: 'score-' + k, type: 'number', min: '0', max: String(max), step: '1', inputmode: 'numeric', value: valeur,
        oninput: function () { etat.saisie.touches[k] = true; etat.saisie.scores[k] = this.value; }
      })]);
    }
    corps.appendChild(el('section', { classe: 'bloc' }, [
      el('h3', { texte: 'Ta ligne de fin de partie' }),
      el('div', { classe: 'scores' }, [champScore('kills', 'Kills', 99), champScore('deaths', 'Morts', 99), champScore('assists', 'Assists', 99), champScore('cs', 'CS', 2000), champScore('vision', 'Vision', 500)]),
      el('p', { classe: 'note', texte: sc ? 'Lu dans le jeu, corrige si besoin.' : 'Kills et assists repris du tableau ci-dessus ; le reste a remplir en fin de partie : c\'est ce qui fait l\'argent.' }),
      el('p', { classe: 'note attention', id: 'ecart-scores', hidden: true }),
      el('div', { classe: 'ligne-saisie' }, [
        el('label', { for: 'saisie-lp', texte: 'LP (facultatif, pour le journal)' }),
        el('input', { id: 'saisie-lp', type: 'number', step: '1', inputmode: 'numeric', placeholder: 'ex. 21 ou -18' }),
        el('button', { type: 'button', classe: 'btn discret', onclick: lireLPFin }, ['Lire dans le client'])
      ])
    ]));
    if (live && live.fin) corps.appendChild(el('p', { classe: 'annonce-fin ' + live.fin, texte: 'Le jeu annonce une ' + live.fin + '. Confirme ci-dessous.' }));
    corps.appendChild(el('div', { classe: 'resultat barre-actions' }, [
      el('button', { type: 'button', classe: 'btn victoire' + (live && live.fin === 'victoire' ? ' suggere' : ''), onclick: function () { finirPartie('victoire'); } }, ['Victoire']),
      el('button', { type: 'button', classe: 'btn defaite' + (live && live.fin === 'defaite' ? ' suggere' : ''), onclick: function () { finirPartie('defaite'); } }, ['Defaite']),
      el('button', { type: 'button', classe: 'btn discret', onclick: bannir, title: 'Ton champion est banni : retour au choix, la partie ne compte pas' }, ['Champion banni']),
      el('button', { type: 'button', classe: 'btn discret', onclick: annulerPartie, title: 'Remake, partie qui ne doit pas compter' }, ['Partie annulee'])
    ]));
    if ($('saisie-lp')) $('saisie-lp').value = etat.saisie.lp;
    if ($('saisie-kill')) $('saisie-kill').value = etat.saisie.kill;
    if (actif && $(actif)) $(actif).focus();
    etat.duTableau = duTableau;
    ['kills', 'assists'].forEach(function (k) { var c = $('score-' + k); if (c) c.addEventListener('input', majEcart); });
    majEcart();
    rendreChrono();
  }

  // Scores lus dans le jeu : mise a jour sur place des champs que le joueur n'a pas touches
  function majScoresLive(live) {
    var sc = live && live.scores;
    if (!sc) return;
    ['kills', 'deaths', 'assists', 'cs', 'vision'].forEach(function (k) {
      var c = $('score-' + k);
      if (c && !etat.saisie.touches[k] && document.activeElement !== c && c.value !== String(sc[k])) c.value = String(sc[k]);
    });
    majEcart();
  }
  // Ecart entre la ligne de fin et le tableau par adversaire (kills, assists)
  function majEcart() {
    var n = $('ecart-scores'), t = etat.duTableau;
    if (!n || !t) return;
    var ecarts = [];
    [['kills', 'kills'], ['assists', 'assists']].forEach(function (x) {
      var c = $('score-' + x[0]), v = c && c.value.trim() !== '' ? Number(c.value) : 0;
      if (c && v !== t[x[0]]) ecarts.push(x[1] + ' : ' + v + ' dans la ligne, ' + t[x[0]] + ' dans le tableau');
    });
    n.hidden = !ecarts.length;
    n.textContent = ecarts.length ? 'Ecart avec le tableau des adversaires (' + ecarts.join(' ; ') + '). Seul le tableau compte pour la capture.' : '';
  }

  function rendreChrono() {
    var p = etat.run && etat.run.partieEnCours;
    var live = liveDeLaPartie();
    var t = live ? live.tempsJeu : null;
    if ($('chrono')) $('chrono').textContent = t != null ? 'Temps de jeu ' + mmss(t) : '';
    var f = $('fenetre');
    if (f && p && p.fenetre) {
      var a = p.fenetre.debut, b = p.fenetre.debut + p.fenetre.duree;
      f.className = 'fenetre';
      if (t == null) f.textContent = 'Fenetre de capture : de ' + mmss(a) + ' a ' + mmss(b) + ' de jeu. Seuls ces kills comptent.';
      else if (t < a) f.textContent = 'Fenetre de capture : pas encore ouverte.';
      else if (t <= b) { f.textContent = 'Fenetre de capture ouverte jusqu\'a ' + mmss(b) + '.'; f.classList.add('ouverte'); }
      else { f.textContent = 'Fenetre de capture fermee (de ' + mmss(a) + ' a ' + mmss(b) + ').'; f.classList.add('fermee'); }
    }
  }

  function ajouterAdversaireManuel() {
    var champ = $('saisie-kill');
    var texte = champ ? champ.value.trim() : '';
    if (!texte) return;
    var c = etat.index.parCleNom[L.cleNom(texte)];
    if (!c) { alerte('Champion inconnu : ' + texte + '. Choisis un nom dans la liste.'); return; }
    etat.saisie.kill = ''; champ.value = '';
    if (c.id === etat.run.partieEnCours.champion) { alerte('C\'est ton propre champion.'); return; }
    agir(function (run) { return R.ajouterAdversaire(run, c.id); });
  }

  function lireLPFin() {
    var p = etat.run && etat.run.partieEnCours;
    if (!p) return;
    api('/api/classement').then(function (rep) {
      if (!rep.disponible) { alerte(rep.raison || 'Client LoL introuvable : saisis les LP a la main.'); return; }
      var c = L.analyserClassement(rep.classement);
      if (!c) { alerte('Pas de classement solo/duo dans le client : saisis les LP a la main.'); return; }
      noterRangClient(c);
      if (!p.lpAvant) { alerte('Rang lu (' + L.texteRangCourt(c.tier, c.division) + '), mais pas celui du debut de partie : saisis les LP a la main.'); return; }
      var ecart = L.ecartLP(p.lpAvant, c);
      if (ecart === 0) { alerte('Le client n\'a pas encore mis a jour tes LP. Reessaie dans quelques secondes.'); return; }
      etat.saisie.lp = String(ecart);
      if ($('saisie-lp')) $('saisie-lp').value = etat.saisie.lp;
    }).catch(function () { alerte('Client LoL injoignable : saisis les LP a la main.'); });
  }

  function lireScores() {
    var sortie = {}, erreur = null;
    [['kills', 99], ['deaths', 99], ['assists', 99], ['cs', 2000], ['vision', 500]].forEach(function (x) {
      var c = $('score-' + x[0]);
      var brut = c ? c.value.trim() : '';
      if (brut === '') { sortie[x[0]] = 0; return; }
      if (!/^\d{1,4}$/.test(brut) || Number(brut) > x[1]) { erreur = erreur || c; return; }
      sortie[x[0]] = Number(brut);
    });
    if (erreur) { alerte('Ligne de fin de partie : des nombres entiers positifs.'); erreur.focus(); return null; }
    return sortie;
  }

  function finirPartie(resultat) {
    var run = etat.run, p = run.partieEnCours;
    var lp = null;
    var brut = ($('saisie-lp') ? $('saisie-lp').value : etat.saisie.lp).trim();
    if (brut !== '') {
      if (!/^[+-]?\d{1,4}$/.test(brut)) { alerte('LP : un nombre entier, par exemple 21 ou -18 (ou laisse vide).'); return; }
      lp = parseInt(brut, 10);
    }
    var scores = lireScores();
    if (!scores) return;
    var styles = stylesJouables(p.champion);
    // Talisman : propose avant de valider une defaite
    var talisman = Promise.resolve(false);
    if (resultat === 'defaite' && E.objetsUtiles(run, 'defaite', {}, regles(), stylesDe).indexOf('talisman') !== -1) {
      talisman = proposerObjet('talisman', p.style && regles().styleImpose ? 'Cette defaite ne tuera pas le style ' + libelle(p.style) + ' de ' + nom(p.champion) + '.' : nom(p.champion) + ' restera debout apres cette defaite.');
    }
    talisman.then(function (avecTalisman) {
      var ligne = scores.kills + '/' + scores.deaths + '/' + scores.assists + ', ' + scores.cs + ' CS, vision ' + scores.vision;
      var texte = (resultat === 'victoire' ? 'Victoire' : 'Defaite') + ' avec ' + nom(p.champion) + ' (' + ligne + ')' + (lp !== null ? ', ' + (lp >= 0 ? '+' : '') + lp + ' LP' : '') + '.';
      if (resultat === 'defaite' && !avecTalisman) {
        var resteVies = Math.max(0, viesDe(p.champion) - 1);
        var resteStyles = styles.filter(function (s) { return s !== p.style; }).length;
        var meurt = resteVies === 0 || (p.style && regles().styleImpose && resteStyles === 0);
        texte += ' ' + nom(p.champion) + (p.style && regles().styleImpose ? ' perd le style ' + libelle(p.style) + ' et 1 vie' : ' perd 1 vie') +
          (meurt ? ' et meurt.' : ' (reste ' + resteVies + ').');
      }
      return confirmer(texte, resultat === 'victoire' ? 'Valider la victoire' : 'Valider la defaite').then(function (oui) {
        if (!oui) return;
        var evenements = [];
        var cle = p.cleLive;
        var ok = agir(function (rn) {
          var res = E.terminerPartie(rn, { resultat: resultat, lp: lp, scores: scores, talisman: avecTalisman }, regles(), Math.random, Date.now(), stylesDe);
          evenements = res.evenements;
          if (cle) res.run.cleLiveTraitee = cle;
          return res.run;
        });
        if (!ok) return;
        etat.sim = null; etat.saisie = { lp: '', kill: '', scores: {}, touches: {} };
        if (etat.liveSource === 'simulation') { etat.live = null; etat.liveSource = null; }
        etat.vue = 'accueil';
        jouerScenes(evenements);
      });
    });
  }

  // Ban : la partie ne compte pas, retour direct au choix d'un autre champion
  function bannir() {
    var p = etat.run.partieEnCours, id = p.champion, cle = p.cleLive;
    var ok = agir(function (run) {
      var r = R.bannirChampion(run, Date.now());
      if (cle) r.cleLiveTraitee = cle;
      return r;
    });
    if (!ok) return;
    etat.sim = null;
    if (etat.liveSource === 'simulation') { etat.live = null; etat.liveSource = null; }
    aller('lancer');
    etat.banni = id;
    // le champion banni ne reste pas pre-selectionne s'il y a un autre choix
    if (etat.choixLancer.id === id && R.vivants(etat.run).some(function (x) { return x !== id && !R.estFatigue(etat.run, x, regles()); })) etat.choixLancer = { id: null, style: null };
    rendrePanneau();
  }

  function annulerPartie() {
    var p = etat.run.partieEnCours;
    confirmer('Annuler cette partie ? Elle ne comptera pas (champion banni, remake...).', 'Annuler la partie').then(function (oui) {
      if (!oui) return;
      var cle = p.cleLive;
      agir(function (run) {
        var r = R.annulerPartie(run, '', Date.now());
        if (cle) r.cleLiveTraitee = cle;
        return r;
      });
      etat.sim = null;
      if (etat.liveSource === 'simulation') { etat.live = null; etat.liveSource = null; }
      etat.vue = 'accueil';
      rendre();
    });
  }

  /* --- Lecture du jeu (vrai jeu ou simulation) ------------------------------------- */
  function cleDePartie(source, analyse) {
    return source + ':' + analyse.joueurs.map(function (j) { return (j.riotId || j.summonerName) + '/' + j.champion; }).sort().join('|');
  }

  function traiterAnalyse(a, source) {
    var run = etat.run;
    etat.live = a; etat.liveSource = source;
    if (!run || run.statut !== 'en_cours' || etat.sceneEnCours) { rafraichirPartie(); return; }
    var cle = cleDePartie(source, a);
    var p = run.partieEnCours;
    if (!p) {
      if (source !== 'jeu' || a.fin || cle === run.cleLiveTraitee || run.captureEnAttente) { etat.avertLive = ''; return; }
      if (a.monChampion && R.estVivant(run, a.monChampion) && !R.estFatigue(run, a.monChampion, regles())) {
        lancerPartie(a.monChampion, 'jeu', cle);
      } else if (a.monChampion && R.estVivant(run, a.monChampion)) {
        etat.avertLive = 'Partie detectee avec ' + nom(a.monChampion) + ', qui doit se reposer. Elle n\'est pas suivie.';
      } else if (a.monChampion) {
        etat.avertLive = 'Partie detectee avec ' + nom(a.monChampion) + ', absent de ta collection. Si elle doit compter, lance-la a la main.';
      } else {
        etat.avertLive = 'Partie detectee, mais ton champion n\'a pas ete reconnu : lance la partie a la main.';
      }
      return;
    }
    // partie lancee a la main avant le chargement : le jeu prend le relais s'il s'agit du meme champion
    if (source === 'jeu' && p.source === 'manuel' && !p.cleLive && !a.fin && a.monChampion === p.champion && cle !== run.cleLiveTraitee) {
      run = R.cloner(run);
      run.partieEnCours.source = 'jeu';
      run.partieEnCours.cleLive = cle;
      etat.run = run; p = run.partieEnCours;
      sauverRun();
    }
    if (p.source === source && p.cleLive === cle) {
      var avant = p.kills.length + (p.assists || []).length;
      var r = run;
      a.kills.forEach(function (k) { r = R.ajouterKill(r, { id: k.id, temps: k.temps, source: 'auto', cle: k.cle }); });
      (a.assists || []).forEach(function (k) { r = R.ajouterAssist(r, { id: k.id, temps: k.temps, source: 'auto', cle: k.cle }); });
      etat.run = r;
      if (r.partieEnCours.kills.length + r.partieEnCours.assists.length !== avant) sauverRun();
      if (a.fin && !etat.lpLuFin && reglagesApp().lpAuto && source === 'jeu') {
        etat.lpLuFin = true;
        setTimeout(lireLPFin, 8000); // le client met quelques secondes a afficher les nouveaux LP
      }
    }
    rafraichirPartie();
  }
  function rafraichirPartie() {
    if (vueForcee() === 'partie' && !$('panneau').hidden) rendrePanneau();
    else if (etat.vue === 'lancer') { /* message de suivi mis a jour au prochain rendu */ }
  }

  function boucle() {
    if (etat.sim) {
      var t = (Date.now() - etat.simDebut) / 1000 * VITESSE_SIMULATION;
      traiterAnalyse(L.analyserPartie(etat.sim.a(t), etat.sim.nomActif, etat.index), 'simulation');
      return;
    }
    // client LoL : recherche toutes les 15 s tant qu'il est absent (ouvert apres l'appli), toutes les 60 s sinon
    if (++boucle.secondes % (etat.clientOk ? 60 : 15) === 0) lireIcone();
    if (!reglagesApp().suiviAuto || etat.menu || !etat.run || etat.run.statut !== 'en_cours' || etat.demandeLive) return;
    // le jeu est interroge toutes les 3 s pendant une partie, toutes les 5 s sinon
    if (boucle.compteur++ % (etat.liveSource === 'jeu' || etat.run.partieEnCours ? 3 : 5) !== 0) return;
    etat.demandeLive = true;
    api('/api/live').then(function (rep) {
      etat.demandeLive = false;
      if (!!rep.disponible !== !!etat.liveOk) { etat.liveOk = !!rep.disponible; majIconeJeu(); }
      if (rep.disponible && typeof rep.joueur === 'string') { var pj = decouperPseudo(rep.joueur); noterPseudo(pj.nom, pj.tag); }
      if (rep.disponible && rep.partie) traiterAnalyse(L.analyserPartie(rep.partie, rep.joueur, etat.index), 'jeu');
      else if (etat.liveSource === 'jeu') { etat.live = null; etat.liveSource = null; etat.avertLive = ''; rafraichirPartie(); }
    }).catch(function () { etat.demandeLive = false; });
  }
  boucle.compteur = 0; boucle.secondes = 0;

  /* --- Scenes de fin de partie ----------------------------------------------------- */
  function ouvrirScene(classe) {
    var c = vider($('scene-contenu'));
    c.className = 'scene-contenu ' + (classe || '');
    void c.offsetWidth; // relance l'animation d'entree a chaque scene
    c.classList.add('entre');
    $('scene').hidden = false;
    return c;
  }
  function boutonSuite(contenu, libelleBouton, classe) {
    return new Promise(function (resoudre) {
      var b = el('button', { type: 'button', classe: 'btn ' + (classe || 'principal') + ' continuer' }, [libelleBouton || 'Continuer']);
      b.addEventListener('click', function () { resoudre(); });
      contenu.appendChild(b);
      b.focus();
    });
  }
  function sceneTexte(titre, texte, classe) {
    var c = ouvrirScene('carte-scene ' + (classe || ''));
    c.appendChild(el('h2', { texte: titre }));
    if (texte) c.appendChild(el('p', { texte: texte }));
    return boutonSuite(c);
  }

  // Vies : une rangee de petits coeurs (au-dela de 5, un nombre)
  function viesDe(id) { return R.vies(etat.run.fiches[id]); }
  function pipsVies(id) {
    var n = viesDe(id);
    var s = el('span', { classe: 'vies', title: pluriel(n, 'vie'), 'aria-label': pluriel(n, 'vie') });
    for (var i = 0; i < Math.min(n, 5); i++) s.appendChild(el('span', { classe: 'coeur', 'aria-hidden': 'true' }));
    if (n > 5) s.appendChild(el('span', { classe: 'vies-plus', texte: '+' + (n - 5) }));
    return s;
  }

  function sceneMort(ev) {
    var c = ouvrirScene('carte-scene mort-scene');
    c.appendChild(splash(ev.id, 'splash-scene', c));
    c.appendChild(el('div', { classe: 'tombe' }, [portrait(ev.id, 'geant')]));
    var mortsTombe = iconesStyles(ev.id, { morts: true, taille: 30 });
    if (mortsTombe) c.appendChild(mortsTombe);
    c.appendChild(el('h2', { texte: nom(ev.id) + ' tombe' }));
    c.appendChild(el('p', { texte: (ev.cause === 'vies' ? 'Plus aucune vie' : 'Plus aucun style') + (ev.style ? ' : le style ' + libelle(ev.style) + ' tombe avec lui. ' : '. ') + 'Direction le cimetiere. Il ne revient que par une capture, avec un style jamais obtenu.' }));
    return boutonSuite(c).then(function () { return proposerRappel(ev.id, ev.style); });
  }
  function sceneStylePerdu(ev) {
    var c = ouvrirScene('carte-scene style-perdu-scene');
    c.appendChild(splash(ev.id, 'splash-scene', c));
    c.appendChild(el('div', { classe: 'blesse' }, [portrait(ev.id, 'geant'), el('span', { classe: 'style-barre' }, [IS.iconeStyle(ev.style, 28, 'mort'), ' ' + libelle(ev.style)])]));
    c.appendChild(el('h2', { texte: nom(ev.id) + ' perd ' + (ev.style ? libelle(ev.style) + ' et 1 vie' : '1 vie') }));
    c.appendChild(el('p', { texte: 'Il reste debout : ' + pluriel(ev.vies, 'vie') + (ev.vivants.length ? ', ' + ev.vivants.map(libelle).join(', ') : '') + '.' + (ev.style ? ' Ce style ne reviendra pas.' : '') }));
    return boutonSuite(c).then(function () { return proposerRappel(ev.id, ev.style); });
  }
  // Rappel : juste apres une defaite, sur le style qui vient de tomber
  function proposerRappel(id, style) {
    if (!style || E.quantite(etat.run, 'rappel') < 1) return null;
    if (R.stylesMorts(etat.run.fiches[id]).indexOf(style) === -1) return null;
    var revient = etat.run.cimetiere.indexOf(id) !== -1;
    return proposerObjet('rappel', 'Le style ' + libelle(style) + ' de ' + nom(id) + ' revit' + (revient ? ' et ' + nom(id) + ' quitte le cimetiere.' : '.')).then(function (oui) {
      if (oui) utiliser('rappel', { id: id, style: style });
    });
  }

  function sceneArgent(ev) {
    var g = ev.gains;
    var c = ouvrirScene('carte-scene argent-scene');
    c.appendChild(el('h2', { texte: (g.total > 0 ? '+' : '') + g.total.toLocaleString('fr-FR') + ' pieces' }));
    var lignes = el('dl', { classe: 'gains' });
    g.lignes.forEach(function (l) { lignes.appendChild(el('dt', { texte: l.texte })); lignes.appendChild(el('dd', { texte: (l.montant > 0 ? '+' : '') + l.montant })); });
    if (g.multiplicateur !== 1) { lignes.appendChild(el('dt', { texte: 'Bonus' })); lignes.appendChild(el('dd', { texte: 'x' + g.multiplicateur.toFixed(1).replace('.', ',') })); }
    if (g.contrat) { lignes.appendChild(el('dt', { texte: 'Contrat dore' })); lignes.appendChild(el('dd', { texte: g.contrat.tenu ? 'tenu, x3' : 'rate, 0' })); }
    c.appendChild(lignes);
    c.appendChild(el('p', { classe: 'solde', texte: 'Bourse : ' + ev.solde.toLocaleString('fr-FR') + ' pieces' }));
    return boutonSuite(c);
  }

  function sceneCoffreGagne(titre, type) {
    var c = ouvrirScene('carte-scene coffre-scene');
    c.appendChild(el('div', { classe: 'coffre petit m-' + (type || 'bois'), 'aria-hidden': 'true' }, [el('span', { classe: 'couvercle' }), el('span', { classe: 'caisse' })]));
    c.appendChild(el('h2', { texte: titre || 'Un coffre tombe du butin' }));
    c.appendChild(el('p', { texte: 'Il t\'attend dans les Coffres.' }));
    return new Promise(function (resoudre) {
      var plusTard = el('button', { type: 'button', classe: 'btn discret', onclick: function () { resoudre(false); } }, ['Plus tard']);
      var ouvrir = el('button', { type: 'button', classe: 'btn principal', onclick: function () { resoudre(true); } }, ['L\'ouvrir maintenant']);
      c.appendChild(el('div', { classe: 'boutons' }, [plusTard, ouvrir]));
      ouvrir.focus();
    }).then(function (oui) { if (oui) etat.vueApresScenes = 'coffres'; });
  }

  function sceneFatigue(ev) {
    var n = R.seuilFatigue(etat.run, regles());
    return sceneTexte(nom(ev.id) + ' est fatigue', ev.seul
      ? n + ' parties d\'affilee. C\'est ton seul champion vivant : il continue quand meme.'
      : n + ' parties d\'affilee : il doit se reposer une partie. Joue un autre champion, puis il revient.', 'fatigue-scene');
  }

  // Capture : cartes, objets de l'ecran de capture, une ou deux tentatives, Seconde chance
  function sceneCapture() {
    return new Promise(function (resoudre) {
      function etape() {
        var run = etat.run, a = run.captureEnAttente;
        if (!a) { resoudre(); return; }
        var c = ouvrirScene('capture-choix');
        c.appendChild(el('h2', { texte: a.garantie ? 'Capture garantie' : (a.restantes > 1 ? 'Deux tentatives de capture' : 'Une tentative de capture') }));
        c.appendChild(el('p', { texte: a.garantie ? 'Choisis le champion que tu prends.' : (a.faites ? 'Encore une tentative : choisis ta cible.' : 'Choisis ta cible. Le jet decide.') }));
        // objets utiles ici : proposes, jamais utilises sans accord
        var utiles = E.objetsUtiles(run, 'capture', {}, regles(), stylesDe);
        if (utiles.length) {
          c.appendChild(el('div', { classe: 'propositions' }, utiles.map(function (code) {
            return el('p', { classe: 'proposition' }, [
              el('span', null, [code === 'masterball' ? el('span', { classe: 'sphere-or', 'aria-hidden': 'true' }) : null,
                'Utiliser ' + nomObjet(code) + ' ? ' + (code === 'masterball' && a.premierKill ? 'Premier kill : ' + nom(a.premierKill) + '. Sa carte passe a 100 %.' : E.OBJETS[code].effet)]),
              el('button', { type: 'button', classe: 'btn mini', onclick: function () { if (code === 'masterball') masterball(); else if (utiliser(code)) etape(); } }, ['Utiliser (' + E.quantite(run, code) + ')'])
            ]);
          })));
        }
        if (a.sceau) c.appendChild(el('p', { classe: 'note', texte: 'Sceau actif : sur une recapture, tu choisis le style.' }));
        var genres = { nouveau: 'Nouveau champion', style: 'Deja possede : +1 vie', revenant: 'Retour du cimetiere' };
        var cartes = el('ul', { classe: 'cartes-capture' });
        a.options.forEach(function (o) {
          var detail = [];
          if (o.kills) detail.push(pluriel(o.kills, 'kill'));
          if (o.assists) detail.push(pluriel(o.assists, 'assist'));
          var apercu = a.apercu && a.apercu[o.id] !== undefined ? a.apercu[o.id] : undefined;
          cartes.appendChild(el('li', null, [el('button', { type: 'button', classe: 'carte-capture genre-' + o.genre, onclick: function () { choisirCarte(o); } }, [
            splash(o.id, 'splash-carte'),
            portrait(o.id, 'moyen'),
            el('span', { classe: 'carte-nom', texte: nom(o.id) }),
            el('span', { classe: 'carte-genre', texte: genres[o.genre] }),
            el('span', { classe: 'carte-detail', texte: detail.join(', ') }),
            apercu !== undefined ? el('span', { classe: 'carte-apercu' }, apercu ? ['Debloque : ', avecIcone(apercu)] : ['Aucun style']) : null,
            el('span', { classe: 'carte-pct', texte: o.pct + ' %' })
          ])]));
        });
        c.appendChild(cartes);
        c.appendChild(el('button', { type: 'button', classe: 'btn discret passer', onclick: function () {
          confirmer(a.faites ? 'Laisser tomber la tentative restante ?' : 'Renoncer a la capture de cette partie ?', 'Renoncer').then(function (oui) {
            if (!oui) return;
            agir(function (rn) { return R.renoncerCapture(rn, Date.now()); });
            resoudre();
          });
        } }, [a.faites ? 'Garder ma tentative' : 'Ne pas tenter']));
        var premiere = cartes.querySelector('button');
        if (premiere) premiere.focus();

        // Masterball : premier kill connu (API live) -> direct ; saisie a la main -> on demande lequel
        function masterball() {
          var cible = a.premierKill ? Promise.resolve(a.premierKill) : demander({
            titre: 'Quel etait ton premier kill ?', texte: 'La Masterball met sa carte a 100 %.',
            choix: [{ valeur: '', libelle: 'Annuler' }].concat(a.options.filter(function (o) { return o.kills > 0 && o.pct < 100; })
              .map(function (o) { return { valeur: o.id, libelle: nom(o.id), classe: 'principal' }; }))
          });
          cible.then(function (id) { if (id && utiliser('masterball', { id: id })) etape(); });
        }

        function choisirCarte(o) {
          var choixSceau = Promise.resolve(null);
          var restants = R.stylesRestants(etat.run, o.id, stylesDe);
          if (a.sceau && o.genre !== 'nouveau' && restants.length > 1) {
            choixSceau = demander({ titre: 'Sceau : quel style ?', texte: 'Si la capture reussit, ' + nom(o.id) + ' debloque le style choisi.',
              choix: restants.map(function (x) { return { valeur: x.style, libelle: avecIcone(x.style), classe: 'principal' }; }) });
          }
          choixSceau.then(function (style) {
            var resultat = null;
            var ok = agir(function (rn) {
              var res = R.tenterCapture(rn, o.id, regles(), Math.random, Date.now(), stylesDe, style || undefined);
              resultat = res.resultat;
              return res.run;
            });
            if (!ok) return;
            jet(o, resultat).then(function () {
              if (!resultat.reussite && etat.run.jetRate && E.objetsUtiles(etat.run, 'echec', {}, regles(), stylesDe).indexOf('seconde_chance') !== -1) {
                return proposerObjet('seconde_chance', 'Relance le jet sur ' + nom(o.id) + ', toujours a ' + o.pct + ' %.').then(function (oui) {
                  if (!oui) return;
                  var u = utiliser('seconde_chance');
                  if (u && u.resultat) return jet(o, u.resultat);
                });
              }
            }).then(regleEquipe).then(etape);
          });
        }
      }
      etape();
    });
  }

  // Le jet : un curseur balaie la jauge et s'arrete sur le resultat ; zone de reussite = 1 a pct
  function jet(o, resultat) {
    var c = ouvrirScene('capture-jet');
    c.appendChild(splash(o.id, 'splash-scene', c));
    c.appendChild(el('div', { classe: 'jet-tete' }, [portrait(o.id, 'moyen'), el('div', null, [
      el('h2', { texte: nom(o.id) + (resultat.relance ? ', seconde chance' : '') }),
      el('p', { texte: 'Reussite si le jet tombe entre 1 et ' + o.pct + '.' })
    ])]));
    var jauge = el('div', { classe: 'jauge', role: 'img', 'aria-label': 'Jauge de reussite : ' + o.pct + ' %' });
    var zone = el('span', { classe: 'zone' }); zone.style.width = o.pct + '%';
    var curseur = el('span', { classe: 'curseur' });
    jauge.appendChild(zone); jauge.appendChild(curseur);
    c.appendChild(jauge);
    c.appendChild(el('div', { classe: 'graduation', 'aria-hidden': 'true' }, [el('span', { texte: '1' }), el('span', { texte: '100' })]));
    var issue = el('div', { classe: 'jet-issue', 'aria-live': 'polite' });
    c.appendChild(issue);
    return new Promise(function (resoudre) {
      // a 100 % (capture garantie, Masterball) : pas de suspense, le resultat s'affiche tout de suite
      var duree = mouvementReduit || o.pct >= 100 ? 0 : 2600, debut = Date.now(), cible = resultat.jet - 0.5;
      (function animer() {
        var t = duree ? Math.min(1, (Date.now() - debut) / duree) : 1;
        var lent = 1 - Math.pow(1 - t, 3);
        var pos = t < 1 ? Math.abs(Math.sin(lent * Math.PI * 3.5)) * 100 * (1 - lent) + cible * lent : cible;
        curseur.style.left = pos + '%';
        if (t < 1) { requestAnimationFrame(animer); return; }
        jauge.classList.add(resultat.reussite ? 'reussie' : 'ratee');
        issue.appendChild(el('p', { classe: 'jet-valeur', texte: 'Jet : ' + resultat.jet }));
        if (resultat.reussite) {
          var cap = resultat.capture;
          var texte = cap.genre === 'style' ? (cap.style ? nom(cap.id) + ' apprend ' + libelle(cap.style) + '.' : 'Capture reussie.')
            : cap.genre === 'revenant' ? nom(cap.id) + ' sort du cimetiere' + (cap.style ? ', avec ' + libelle(cap.style) : '') + '.'
              : nom(cap.id) + ' rejoint ton equipe' + (cap.style ? ', en ' + libelle(cap.style) : '') + '.';
          issue.appendChild(el('p', { classe: 'jet-titre reussite', texte: 'Capture' }));
          issue.appendChild(el('p', null, [cap.style ? IS.iconeStyle(cap.style, 32, 'vivant') : null, ' ' + texte]));
        } else {
          issue.appendChild(el('p', { classe: 'jet-titre echec', texte: 'Rate' }));
          issue.appendChild(el('p', { texte: nom(o.id) + ' s\'echappe.' }));
        }
        boutonSuite(c).then(resoudre);
      })();
    });
  }

  /* Bilan de fin de partie : pieces, talisman, fatigue, coffres gagnes, absence de capture, sur un seul ecran
     (les scenes qui demandent un choix - capture, mort, style perdu - restent a part, avant). */
  var EN_BILAN = ['argent', 'talisman', 'fatigue', 'coffre_gagne', 'coffre_chemin', 'coffre_palier', 'sans_capture'];
  function sceneBilan(evs) {
    var c = ouvrirScene('carte-scene argent-scene bilan-scene');
    if (evs.some(function (e) { return e.type === 'argent'; })) c.appendChild(imageForge('piece', 'ico-piece bilan-piece'));
    var argent = evs.filter(function (e) { return e.type === 'argent'; })[0];
    c.appendChild(el('h2', { texte: argent ? (argent.gains.total > 0 ? '+' : '') + pieces(argent.gains.total) : 'Bilan' }));
    if (argent) {
      var g = argent.gains, lignes = el('dl', { classe: 'gains' });
      g.lignes.forEach(function (l) { lignes.appendChild(el('dt', { texte: l.texte })); lignes.appendChild(el('dd', { texte: (l.montant > 0 ? '+' : '') + l.montant })); });
      if (g.multiplicateur !== 1) { lignes.appendChild(el('dt', { texte: 'Bonus' })); lignes.appendChild(el('dd', { texte: 'x' + g.multiplicateur.toFixed(1).replace('.', ',') })); }
      if (g.contrat) { lignes.appendChild(el('dt', { texte: 'Contrat dore' })); lignes.appendChild(el('dd', { texte: g.contrat.tenu ? 'tenu, x3' : 'rate, 0' })); }
      c.appendChild(lignes);
      c.appendChild(el('p', { classe: 'solde', texte: 'Bourse : ' + pieces(argent.solde) }));
    }
    var notes = el('ul', { classe: 'bilan-notes' }), coffre = false, n = 0;
    evs.forEach(function (ev) {
      var t = null;
      if (ev.type === 'talisman') t = 'Le Talisman tient bon : ' + nom(ev.id) + (ev.style ? ' garde ' + libelle(ev.style) : ' reste debout') + '.';
      else if (ev.type === 'fatigue') { var s = R.seuilFatigue(etat.run, regles()); t = nom(ev.id) + ' est fatigue (' + s + ' parties d\'affilee)' + (ev.seul ? ' : seul champion vivant, il continue.' : ' : il se repose une partie.'); }
      else if (ev.type === 'coffre_gagne') { coffre = true; t = (ev.coffre ? E.NOMS_COFFRE[ev.coffre] : 'Un coffre') + ' tombe du butin : il t\'attend dans les Coffres.'; }
      else if (ev.type === 'coffre_chemin') { coffre = true; t = E.NOMS_COFFRE[ev.coffre] + ' sur le chemin : case ' + ev.case + '.'; }
      else if (ev.type === 'coffre_palier') { coffre = true; t = 'Coffre de palier : ' + ev.victoires + ' victoires.'; }
      else if (ev.type === 'sans_capture') t = 'Pas de capture : ' + (ev.raison === 'aucun_kill' ? (ev.garantie ? 'aucun champion adverse tue.' : 'aucun kill ni assist sur un adversaire.') : 'personne a prendre (deja possedes, ou morts sans retour possible).');
      if (t) { notes.appendChild(el('li', { texte: t })); n++; }
    });
    if (n) c.appendChild(notes);
    return new Promise(function (resoudre) {
      var boutons = [el('button', { type: 'button', classe: 'btn ' + (coffre ? 'discret' : 'principal'), onclick: function () { resoudre(); } }, ['Continuer'])];
      if (coffre) boutons.push(el('button', { type: 'button', classe: 'btn principal', onclick: function () { etat.vueApresScenes = 'coffres'; resoudre(); } }, ['Ouvrir le coffre']));
      c.appendChild(el('div', { classe: 'boutons' }, boutons));
      boutons[boutons.length - 1].focus();
    });
  }

  function jouerScenes(evenements) {
    var bilan = evenements.filter(function (e) { return EN_BILAN.indexOf(e.type) !== -1; });
    var aMontrer = evenements.filter(function (e) { return e.type !== 'fin_run' && EN_BILAN.indexOf(e.type) === -1; });
    if (bilan.length) aMontrer.push({ type: 'bilan', evs: bilan });
    etat.sceneEnCours = true;
    etat.vueApresScenes = null;
    var chaine = Promise.resolve();
    aMontrer.forEach(function (ev) {
      chaine = chaine.then(function () {
        switch (ev.type) {
          case 'bilan': return sceneBilan(ev.evs);
          case 'choix_capture': return sceneCapture();
          case 'mort': return sceneMort(ev);
          case 'style_perdu': return sceneStylePerdu(ev);
          case 'talisman': return sceneTexte('Le Talisman tient bon', nom(ev.id) + (ev.style ? ' garde ' + libelle(ev.style) : ' reste debout') + '. La defaite ne coute rien cette fois.', 'talisman-scene');
          case 'fatigue': return sceneFatigue(ev);
          case 'argent': return sceneArgent(ev);
          case 'coffre_gagne': return sceneCoffreGagne(ev.coffre ? E.NOMS_COFFRE[ev.coffre] + ' tombe du butin' : null, ev.coffre);
          case 'coffre_chemin': return sceneCoffreGagne(E.NOMS_COFFRE[ev.coffre] + ' : case ' + ev.case, ev.coffre);
          case 'coffre_palier': return sceneCoffreGagne('Coffre de palier : ' + ev.victoires + ' victoires');
          case 'sans_capture': return sceneTexte('Pas de capture', ev.raison === 'aucun_kill'
            ? (ev.garantie ? 'Aucun champion adverse tue cette partie.' : 'Aucun kill ni assist sur un adversaire.')
            : 'Personne a prendre : deja possedes, ou morts sans retour possible.', 'vide-scene');
          default: return null;
        }
      });
    });
    chaine.then(function () {
      $('scene').hidden = true;
      etat.sceneEnCours = false;
      if (etat.vueApresScenes && etat.run.statut === 'en_cours') { if (etat.vueApresScenes === 'coffres') etat.typeCoffre = null; etat.vue = etat.vueApresScenes; }
      rendre();
    });
  }

  function reprendreCapture() {
    if (etat.sceneEnCours || !etat.run.captureEnAttente) return;
    etat.vue = 'accueil';
    jouerScenes([{ type: 'choix_capture' }]);
  }

  /* --- Collection : obtenus (equipe + relaches), morts, rates (capture tentee et ratee, jamais obtenu) --- */
  var ONGLETS_COLLECTION = [['obtenus', 'Obtenus'], ['morts', 'Morts'], ['rates', 'Rates']];
  function rendreCollection(corps) {
    var run = etat.run, col = R.collectionRun(run);
    if (!col[etat.ongletCollection]) etat.ongletCollection = 'obtenus';
    var onglet = etat.ongletCollection;
    corps.appendChild(el('div', { classe: 'onglets', role: 'tablist' }, ONGLETS_COLLECTION.map(function (o) {
      return el('button', { type: 'button', role: 'tab', classe: 'btn discret' + (onglet === o[0] ? ' actif' : ''), 'aria-selected': onglet === o[0] ? 'true' : 'false',
        onclick: function () { etat.ongletCollection = o[0]; rendrePanneau(); } }, [o[1] + ' (' + col[o[0]].length + ')']);
    })));
    var vides = { obtenus: 'Personne pour l\'instant.', morts: 'Personne au cimetiere. Pour l\'instant.', rates: 'Aucune capture ratee.' };
    if (!col[onglet].length) { corps.appendChild(el('p', { classe: 'note', texte: vides[onglet] })); return; }
    var g = el('ul', { classe: 'grille collection' });
    col[onglet].forEach(function (x) {
      var id = onglet === 'rates' ? x.id : x;
      var relache = onglet === 'obtenus' && run.collection.indexOf(id) === -1;
      var f = ficheDe(id);
      var info = onglet === 'rates' ? 'Ratee a ' + x.pct + ' %' + (x.partie ? ', partie ' + x.partie : '') + (x.essais > 1 ? ' (' + x.essais + ' essais)' : '')
        : (relache ? 'Relache. ' : '') + bilanVD(f);
      g.appendChild(el('li', null, [el('button', { type: 'button', classe: 'carte-champion etat-' + (onglet === 'morts' ? 'mort mort' : onglet === 'rates' ? 'rate' : relache ? 'relache' : 'equipe'), onclick: function () { ouvrirFiche(id); }, 'aria-label': nom(id) + ', ouvrir la fiche' }, [
        portrait(id, 'moyen', true),
        el('span', { classe: 'carte-nom', texte: nom(id) }),
        onglet === 'obtenus' && !relache ? pipsVies(id) : null,
        onglet !== 'rates' ? iconesStyles(id, { fiche: f, morts: true, taille: 18 }) : null,
        el('span', { classe: 'carte-info', texte: info })
      ])]));
    });
    corps.appendChild(g);
  }
  // Fiche actuelle, ou la derniere archivee (reroll) : la trace est gardee
  function ficheDe(id) {
    var run = etat.run;
    if (run.fiches[id]) return run.fiches[id];
    var ar = run.archives && run.archives[id];
    return ar && ar.length ? ar[ar.length - 1] : {};
  }

  // Equipe : les 6 emplacements (vides visibles) ; clic -> fiche
  function rendreEquipe(corps) {
    var run = etat.run, r = regles();
    corps.appendChild(el('p', { classe: 'liens-equipe' }, [
      el('button', { type: 'button', classe: 'btn discret mini', onclick: function () { aller('morts'); } }, ['Morts (' + run.cimetiere.length + ')'])
    ]));
    var g = el('ol', { classe: 'equipe-grille' });
    for (var i = 0; i < R.EQUIPE_MAX; i++) {
      var mid = run.collection[i];
      if (!mid) { g.appendChild(el('li', { classe: 'membre vide' }, [el('span', { classe: 'membre-creux', 'aria-hidden': 'true' }), el('span', { classe: 'membre-nom', texte: 'Place libre' })])); continue; }
      (function (id) {
        var f = run.fiches[id] || {};
        var styles = null;
        if (r.styleImpose) {
          var restants = R.stylesRestants(run, id, stylesDe);
          styles = el('p', { classe: 'styles-fiche' },
            R.stylesVivants(f).map(function (s) { return puceStyle(s, 'vivant'); })
              .concat(R.stylesMorts(f).map(function (s) { return puceStyle(s, 'mort', true); }))
              .concat(restants.map(function (x) { return puceStyle(x.style, 'restant', true); })));
        }
        g.appendChild(el('li', { classe: 'membre-case' }, [el('button', { type: 'button', classe: 'membre' + (R.estFatigue(run, id, r) ? ' repos' : ''), onclick: function () { ouvrirFiche(id); }, 'aria-label': nomEquipe(id) + ', ouvrir la fiche' }, [
          splash(id, 'splash-membre'),
          portrait(id, 'grand'),
          el('span', { classe: 'membre-corps' }, [
            el('span', { classe: 'membre-nom', texte: nomEquipe(id) }),
            f.surnom ? el('span', { classe: 'membre-vrai-nom', texte: nom(id) }) : null,
            el('span', { classe: 'membre-vies' }, [pipsVies(id), ' ' + pluriel(viesDe(id), 'vie')]),
            styles,
            el('span', { classe: 'carte-info', texte: bilanVD(f) }),
            barreFatigue(id)
          ])
        ]), el('button', { type: 'button', classe: 'btn-renommer', title: 'Renommer', 'aria-label': 'Renommer ' + nomEquipe(id), onclick: function () { renommer(id); } }, [icone('crayon')])]));
      })(mid);
    }
    corps.appendChild(g);
  }

  function ouvrirFiche(id) {
    var run = etat.run, r = regles();
    var d = $('fiche'), corps = vider($('fiche-corps'));
    var c = champion(id) || { nom: id, titre: '' };
    var f = ficheDe(id);
    var vivant = R.estVivant(run, id);
    var etatB = R.etatBestiaire(run, id);
    var anciennes = (run.archives && run.archives[id]) || [];
    corps.className = 'fiche-corps' + (vivant ? '' : ' fiche-absent');
    corps.appendChild(splash(id, 'splash-fiche', corps));
    corps.appendChild(el('div', { classe: 'fiche-tete' }, [portrait(id, 'grand'), el('div', null, [
      el('h2', { texte: f.surnom || c.nom }), el('p', { classe: 'fiche-titre', texte: f.surnom ? c.nom + ', ' + c.titre : c.titre }),
      el('p', { classe: 'fiche-origine', texte: f.origine === 'starter' ? 'Starter de la run' : f.origine === 'reroll' ? 'Arrive par reroll' + (f.rerollDe ? ' (a la place de ' + nom(f.rerollDe) + ')' : '') : (f.captureLe ? 'Capture le ' + new Date(f.captureLe).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + (f.capturePartie ? ', partie ' + f.capturePartie : '') : 'Capture') }),
      vivant ? el('p', { classe: 'fiche-vies' }, [pipsVies(id), ' ' + pluriel(viesDe(id), 'vie')]) : null,
      vivant && texteAvantRepos(id) ? el('p', { classe: 'note', texte: texteAvantRepos(id) }) : null,
      vivant ? barreFatigue(id) : el('p', { classe: 'fiche-mort', texte: etatB === 'mort' ? 'Au cimetiere' : etatB === 'relache' ? 'Relache : capturable a nouveau, comme un nouveau' : 'Croise en partie, jamais capture' }),
      anciennes.length && run.fiches[id] ? el('p', { classe: 'note', texte: 'Deja possede avant : ' + anciennes.map(function (a) { return bilanVD(a); }).join(', ') + '.' }) : null
    ])]));
    var stats = el('dl', { classe: 'stats' });
    [['Parties', f.parties || 0], ['Victoires', f.victoires || 0], ['Defaites', f.defaites || 0], ['Kills', f.kills || 0], ['Assists', f.assists || 0], ['Pieces gagnees', (f.argent || 0).toLocaleString('fr-FR')]]
      .forEach(function (x) { stats.appendChild(el('div', null, [el('dt', { texte: x[0] }), el('dd', { texte: String(x[1]) })])); });
    corps.appendChild(stats);
    if (r.styleImpose) {
      var vivants = R.stylesVivants(f), mortsS = R.stylesMorts(f), restants = R.stylesRestants(run, id, stylesDe);
      corps.appendChild(el('h3', { texte: 'Styles' }));
      corps.appendChild(el('p', { classe: 'styles-fiche' },
        vivants.map(function (s) { return puceStyle(s, 'vivant'); })
          .concat(mortsS.map(function (s) { return puceStyle(s, 'mort'); }))
          .concat([el('span', { classe: 'restants', texte: restants.length ? 'A obtenir :' : 'Tous les styles obtenus' })])
          .concat(restants.map(function (x) { return puceStyle(x.style, 'restant'); }))));
    }
    var actions = el('div', { classe: 'fiche-actions' });
    if (vivant && run.statut === 'en_cours' && E.objetsUtiles(run, 'fiche', { id: id }, r, stylesDe).indexOf('pilule') !== -1) {
      actions.appendChild(el('button', { type: 'button', classe: 'btn', onclick: function () { d.close(); choisirPilule(id); } }, ['Pilule de talent (' + E.quantite(run, 'pilule') + ')']));
    }
    if (E.objetsUtiles(run, 'mort', { id: id }, r, stylesDe).indexOf('rappel') !== -1) {
      actions.appendChild(el('button', { type: 'button', classe: 'btn', onclick: function () { d.close(); choisirRappel(id); } }, ['Rappel (' + E.quantite(run, 'rappel') + ')']));
    }
    if (vivant && run.statut === 'en_cours') {
      // palier de 3 victoires : au choix, Reroll (meme region) ou Nouveau style (sans vie en plus)
      var er = etatReroll(id), es = R.etatNouveauStyle(run, id, r, stylesDe);
      var raisons = {
        partie: 'Pas pendant une partie.',
        region: 'Region inconnue : voir donnees\\regions.json.',
        candidats: 'Aucun autre champion de la region ' + nomRegion(er.region) + '.',
        aucun_style: 'Plus aucun style a debloquer.',
        sans_styles: 'Styles desactives dans les parametres.'
      };
      var palier = el('div', { classe: 'palier' }, [el('h3', { texte: 'Palier de ' + R.REROLL_VICTOIRES + ' victoires' })]);
      if (er.raison === 'victoires') palier.appendChild(el('p', { classe: 'note', texte: 'Encore ' + pluriel(er.manque, 'victoire') + ' avec lui : au palier, tu choisis entre un reroll et un nouveau style.' }));
      else {
        palier.appendChild(el('div', { classe: 'palier-choix' }, [
          el('div', null, [
            el('button', { type: 'button', classe: 'btn', disabled: !er.possible, onclick: function () { d.close(); lancerReroll(id); } }, ['Reroll']),
            el('p', { classe: 'note', texte: er.possible ? 'Un autre champion de la region ' + nomRegion(er.region) + '.' : raisons[er.raison] || '' })
          ]),
          el('div', null, [
            el('button', { type: 'button', classe: 'btn', disabled: !es.possible, onclick: function () { d.close(); lancerNouveauStyle(id); } }, ['Nouveau style']),
            el('p', { classe: 'note', texte: es.possible ? 'Un style jamais obtenu, sans vie en plus.' : raisons[es.raison] || '' })
          ])
        ]));
      }
      actions.appendChild(palier);
    }
    corps.appendChild(actions);
    corps.appendChild(el('div', { classe: 'boutons' }, [el('button', { type: 'submit', classe: 'btn discret', value: 'fermer' }, ['Fermer'])]));
    d.showModal();
  }

  /* --- Reroll par region ---------------------------------------------------------- */
  function regionDe(id) { var x = L.regionDe(etat.index, id); return x ? x.code : null; }
  function nomRegion(code) { return (etat.index && etat.index.regions && etat.index.regions.noms[code]) || code || '?'; }
  function idsChampions() { return etat.index ? etat.index.liste.map(function (c) { return c.id; }) : []; }
  function etatReroll(id) { return R.etatReroll(etat.run, id, regionDe, idsChampions()); }
  function lancerNouveauStyle(id) {
    confirmer(nom(id) + ' debloque un style jamais obtenu, tire au hasard comme pour une recapture. Le palier de ' + R.REROLL_VICTOIRES + ' victoires repart a zero.', 'Nouveau style').then(function (oui) {
      if (!oui) return;
      var res = null;
      var ok = agir(function (run) { res = R.nouveauStylePalier(run, id, regles(), Math.random, Date.now(), stylesDe); return res.run; });
      if (ok && res) alerte(nom(id) + ' debloque le style ' + libelle(res.style) + '.');
    });
  }
  function lancerReroll(id) {
    var er = etatReroll(id);
    var n = R.candidatsReroll(etat.run, id, regionDe, idsChampions()).length;
    confirmer(nom(id) + ' quitte la collection et laisse sa place a un champion de la region ' + nomRegion(er.region) +
      ' tire au hasard (' + pluriel(n, 'possible') + '). Il arrive avec un style et des statistiques a zero. ' + nom(id) + ' redevient capturable.', 'Reroll').then(function (oui) {
      if (!oui) return;
      var res = null;
      var ok = agir(function (run) { res = R.reroll(run, id, regles(), Math.random, Date.now(), regionDe, idsChampions(), stylesDe, nomRegion); return res.run; });
      if (ok && res) alerte(nom(id) + ' devient ' + nom(res.nouveau) + (res.style ? ' (' + libelle(res.style) + ')' : '') + '.');
    });
  }

  function choisirPilule(id) {
    var vivants = R.stylesVivants(etat.run.fiches[id]);
    demander({ titre: 'Utiliser Pilule de talent ?', texte: 'Quel style de ' + nom(id) + ' remplacer ? Le nouveau est tire parmi ceux qu\'il n\'a jamais eus.',
      detail: 'Tu en as ' + E.quantite(etat.run, 'pilule') + '. Elle disparait a l\'usage.',
      choix: [{ valeur: '', libelle: 'Garder' }].concat(vivants.map(function (s) { return { valeur: s, libelle: avecIcone(s, 'Oublier ' + libelle(s)), classe: 'principal' }; }))
    }).then(function (s) {
      if (!s) return;
      var u = utiliser('pilule', { id: id, style: s });
      if (u && u.resultat) alerte(nom(id) + ' oublie ' + libelle(s) + ' et apprend ' + libelle(u.resultat.nouveau) + '.');
    });
  }

  // Objets utilisables hors partie, depuis l'onglet Objets
  function boutonObjet(code) {
    var run = etat.run, r = regles();
    if (code === 'pilule') {
      var cibles = run.statut === 'en_cours' ? run.collection.filter(function (id) { return E.objetsUtiles(run, 'fiche', { id: id }, r, stylesDe).indexOf('pilule') !== -1; }) : [];
      return el('span', { classe: 'objet-action' }, [
        el('button', { type: 'button', classe: 'btn mini', disabled: !cibles.length, onclick: function () {
          demander({ titre: 'Pilule de talent : sur quel champion ?', choix: [{ valeur: '', libelle: 'Annuler' }].concat(cibles.map(function (id) { return { valeur: id, libelle: nom(id), classe: 'principal' }; })) })
            .then(function (id) { if (id) choisirPilule(id); });
        } }, ['Utiliser']),
        cibles.length ? null : el('span', { classe: 'note', texte: 'Aucun champion vivant avec un style a changer.' })
      ]);
    }
    if (code === 'rappel') {
      var ok = E.objetsUtiles(run, 'mort', {}, r, stylesDe).indexOf('rappel') !== -1;
      return el('span', { classe: 'objet-action' }, [
        el('button', { type: 'button', classe: 'btn mini', disabled: !ok, onclick: function () { choisirRappel(null); } }, ['Utiliser']),
        ok ? null : el('span', { classe: 'note', texte: 'Aucun style mort a faire revivre.' })
      ]);
    }
    return null;
  }

  function choisirRappel(idImpose) {
    var run = etat.run;
    var choix = [];
    Object.keys(run.fiches).forEach(function (id) {
      if (idImpose && id !== idImpose) return;
      R.stylesMorts(run.fiches[id]).forEach(function (s) { choix.push({ valeur: id + '|' + s, libelle: avecIcone(s, nom(id) + ' : ' + libelle(s)), classe: 'principal' }); });
    });
    if (!choix.length) return;
    demander({ titre: 'Utiliser Rappel ?', texte: 'Quel style mort doit revivre ? Un champion du cimetiere revient avec lui.',
      detail: 'Tu en as ' + E.quantite(run, 'rappel') + '. Il disparait a l\'usage.',
      choix: [{ valeur: '', libelle: 'Garder' }].concat(choix)
    }).then(function (v) {
      if (!v) return;
      var x = v.split('|');
      if (utiliser('rappel', { id: x[0], style: x[1] })) { etat.vue = 'accueil'; rendre(); }
    });
  }

  /* --- Boutique ------------------------------------------------------------------------- */
  function rendreBoutique(corps) {
    var run = etat.run;
    corps.appendChild(el('div', { classe: 'solde-boutique' }, [el('span', { classe: 'solde-libelle', texte: 'Ta bourse' }),
      el('span', { classe: 'solde-montant' }, [imageForge('piece', 'ico-piece'), el('strong', { texte: run.profil.argent.toLocaleString('fr-FR') }), ' pieces'])]));
    corps.appendChild(el('p', { classe: 'consigne', texte: 'Des ameliorations pour cette run. Elles ne se perdent pas a la mort d\'un champion.' }));
    var liste = el('ul', { classe: 'boutique' });
    E.AMELIORATIONS.forEach(function (a) {
      var n = R.niveau(run, a.code), prix = E.prixSuivant(run, a.code);
      var manque = prix !== null ? prix - run.profil.argent : 0;
      var niveaux = el('span', { classe: 'niveaux', role: 'img', 'aria-label': 'Niveau ' + n + ' sur ' + a.prix.length });
      for (var i = 0; i < a.prix.length; i++) niveaux.appendChild(el('i', { classe: i < n ? 'plein' : '', title: 'Niveau ' + (i + 1) }));
      var item = el('li', { classe: 'amelioration' + (prix === null ? ' max' : '') }, [
        el('div', { classe: 'am-tete' }, [el('span', { classe: 'am-icone' }, [imageForge('amelioration-' + a.code, 'ico-amelioration')]), el('h3', { texte: a.nom }), niveaux]),
        el('p', { texte: a.effet }),
        a.code === 'trefle' ? tableTaux(run) : null,
        el('p', { classe: 'am-prix', texte: prix === null ? 'Niveau ' + n + '/' + a.prix.length + ' · maximum atteint' : 'Cout ' + pieces(prix) + ' · niveau ' + n + '/' + a.prix.length }),
        prix === null ? null : el('button', {
          type: 'button', classe: 'btn achat', disabled: manque > 0,
          onclick: function () { if (agir(function (rn) { return E.acheter(rn, a.code, Date.now()); })) alerte(a.nom + ' niveau ' + (n + 1) + ' : achete.'); }
        }, ['Acheter le niveau ' + (n + 1)]),
        prix !== null && manque > 0 ? el('p', { classe: 'am-manque', texte: 'Il manque ' + pieces(manque) + '.' }) : null
      ]);
      liste.appendChild(item);
    });
    corps.appendChild(liste);
    corps.appendChild(el('p', { classe: 'note', texte: 'Aucun coffre ne s\'achete : un gratuit par jour, un toutes les ' + E.PAS_CHEMIN + ' parties sur le chemin, et parfois un en fin de partie.' }));
  }

  function pct(x) { return String(x).replace('.', ',') + ' %'; }
  var MATIERES = { bois: 'Bois', metal: 'Metal', or: 'Or', diamant: 'Diamant' };
  // Table de rarete par type de coffre, Trefle actuel (et le niveau suivant pour le type choisi) ;
  // seul : uniquement le coffre choisi (ecran Coffres)
  function tableTaux(run, typeChoisi, seul) {
    var n = R.niveau(run, 'trefle'), max = E.prixSuivant(run, 'trefle') === null;
    var lignes = (seul ? [typeChoisi] : E.TYPES_COFFRE).map(function (t) { return [E.NOMS_COFFRE[t], E.tauxRarete(run, t), t === typeChoisi]; });
    if (!max) lignes.push([E.NOMS_COFFRE[typeChoisi] + ', Trefle niveau ' + (n + 1), E.tauxRarete(run, typeChoisi, n + 1), false]);
    return el('table', { classe: 'taux' }, [
      el('thead', null, [el('tr', null, [el('th', { texte: '' })].concat(E.RARETES.map(function (x) { return el('th', { scope: 'col', classe: 'r-' + x, texte: E.NOMS_RARETES[x] }); })))]),
      el('tbody', null, lignes.map(function (l) { return el('tr', { classe: l[2] ? 'actif' : '' }, [el('th', { scope: 'row', texte: l[0] })].concat(l[1].map(function (t) { return el('td', { texte: pct(t) }); }))); }))
    ]);
  }

  /* --- Coffres ------------------------------------------------------------------------- */
  var MOMENTS = { lancement: 'au lancement d\'une partie', capture: 'sur l\'ecran de capture', echec: 'apres un jet rate', defaite: 'avant de valider une defaite', mort: 'apres une defaite ou au cimetiere', fiche: 'depuis la fiche d\'un champion', ouverture: 'a l\'ouverture' };

  function rendreCoffres(corps) {
    var run = etat.run, jour = jourLocal();
    var parType = E.coffresParType(run, jour);
    // type choisi (clic sur un onglet) ; a l'arrivee : le premier disponible, sinon le rang actuel
    if (!etat.typeCoffre) etat.typeCoffre = E.TYPES_COFFRE.filter(function (t) { return parType[t] > 0; })[0] || E.rangCoffreRun(run);
    var type = etat.typeCoffre, dispo = parType[type];
    // rang des coffres et prochain coffre du chemin
    // inventaire des coffres par type : un onglet par type
    corps.appendChild(el('div', { classe: 'types-coffre', role: 'tablist', 'aria-label': 'Type de coffre' }, E.TYPES_COFFRE.map(function (t) {
      return el('button', { type: 'button', role: 'tab', classe: 'type-coffre m-' + t + (t === type ? ' actif' : '') + (parType[t] ? '' : ' vide'), 'aria-selected': t === type ? 'true' : 'false',
        onclick: function () { if (ouvertureEnCours) return; etat.typeCoffre = t; libererCoffre3D(); rendrePanneau(); } }, [
        el('span', { classe: 'type-pastille', 'aria-hidden': 'true' }),
        el('span', { classe: 'type-nom', texte: MATIERES[t] }),
        el('span', { classe: 'type-nombre', texte: String(parType[t]) })
      ]);
    })));
    var zone = el('div', { classe: 'zone-coffre' });
    // coffre 3D (coffre3d.js) ; dessin CSS si WebGL ou le module manque
    var en3D = !!window.Coffre3D;
    var coffre = el('button', { type: 'button', classe: 'coffre m-' + type + (en3D ? ' coffre-3d' : ''), id: 'coffre', disabled: !dispo, 'aria-label': dispo ? 'Ouvrir un ' + E.NOMS_COFFRE[type].toLowerCase() : 'Aucun ' + E.NOMS_COFFRE[type].toLowerCase() + ' a ouvrir', onclick: ouvrirCoffre },
      en3D ? [el('span', { classe: 'scene-coffre', id: 'scene-coffre' })] : [
        el('span', { classe: 'lueur' }), el('span', { classe: 'couvercle' }), el('span', { classe: 'caisse' }, [el('span', { classe: 'serrure' })])
      ]);
    zone.appendChild(coffre);
    if (en3D) {
      libererCoffre3D();
      try { etat.sceneCoffre = window.Coffre3D.sceneCoffre(coffre.firstChild, { rarete: 'commun', matiere: type }); }
      catch (e) { etat.sceneCoffre = null; }
    }
    zone.appendChild(el('div', { classe: 'coffre-info' }, [
      el('p', { classe: 'coffre-compte', id: 'coffre-compte', texte: texteCompteCoffres() }),
      el('button', { type: 'button', classe: 'btn principal grand', id: 'btn-ouvrir-coffre', hidden: !dispo, onclick: ouvrirCoffre }, ['Ouvrir le ' + E.NOMS_COFFRE[type].toLowerCase()]),
      el('div', { classe: 'tirage', id: 'tirage', 'aria-live': 'polite' })
    ]));
    corps.appendChild(zone);
    corps.appendChild(tableTaux(run, type, true));

    var nObjets = Object.keys(run.profil.inventaire || {}).reduce(function (t, k) { return t + (run.profil.inventaire[k] || 0); }, 0);
    corps.appendChild(el('p', { classe: 'actions' }, [el('button', { type: 'button', classe: 'btn', onclick: function () { aller('inventaire'); } }, ['Voir l\'inventaire (' + pluriel(nObjets, 'objet') + ')'])]));
  }
  /* Inventaire : les objets gagnes ; ceux pas encore vus portent « Nouveau » le temps de la visite */
  function rendreInventaire(corps) {
    var nouveaux = E.objetsNouveaux(etat.run);
    if (Object.keys(nouveaux).length) {
      etat.badgesInventaire = Object.assign({}, etat.badgesInventaire || {}, nouveaux);
      etat.run = E.marquerObjetsVus(etat.run);
      sauverRun();
      setTimeout(rendreAccueil, 0);
    }
    var sac = el('div', { id: 'zone-sac' });
    rendreSac(sac, true);
    corps.appendChild(sac);
  }
  function coffresDispo() { return E.coffresDisponibles(etat.run, jourLocal()); }
  function texteCompteCoffres() {
    var t = etat.typeCoffre || 'bois', n = E.coffresParType(etat.run, jourLocal())[t];
    return n ? pluriel(n, 'coffre') + ' ' + E.NOMS_COFFRE[t].replace('Coffre ', '') + ' a ouvrir' : 'Rien a ouvrir ici pour l\'instant';
  }

  /* Inventaire : quantite, rarete, effet, moment. actions : bouton direct pour les objets utilisables hors partie */
  function rendreSac(corps, actions) {
    var run = etat.run;
    var inv = run.profil.inventaire || {};
    var codes = Object.keys(E.OBJETS).filter(function (k) { return inv[k] > 0; });
    if (!codes.length) { corps.appendChild(el('p', { classe: 'note', texte: 'Inventaire vide. Chaque coffre donne un objet.' })); return; }
    var ul = el('ul', { classe: 'sac-liste' });
    codes.sort(function (a, b) { return E.RARETES.indexOf(E.OBJETS[b].rarete) - E.RARETES.indexOf(E.OBJETS[a].rarete); }).forEach(function (k) {
      var o = E.OBJETS[k];
      ul.appendChild(el('li', { classe: 'objet r-' + o.rarete }, [
        el('span', { classe: 'objet-icone' }, [imageForge('objet-' + k, 'ico-objet')]),
        el('span', { classe: 'objet-nom' }, [o.nom, etat.badgesInventaire && etat.badgesInventaire[k] ? el('span', { classe: 'badge-nouveau', texte: 'Nouveau' }) : null]), el('span', { classe: 'objet-qte', texte: 'x' + inv[k] }),
        el('span', { classe: 'objet-rarete r-' + o.rarete, texte: E.NOMS_RARETES[o.rarete] }),
        el('span', { classe: 'objet-effet', texte: o.effet }),
        el('span', { classe: 'objet-moment', texte: 'Propose ' + MOMENTS[o.moment] + '.' }),
        actions ? boutonObjet(k) : null
      ]));
    });
    corps.appendChild(ul);
  }

  var ouvertureEnCours = false;
  function ouvrirCoffre() {
    if (ouvertureEnCours) return;
    var res = null;
    try { res = E.ouvrirCoffre(etat.run, jourLocal(), Math.random, Date.now(), etat.typeCoffre); } catch (e) { alerte(e.message); return; }
    ouvertureEnCours = true;
    etat.run = res.run;
    sauverRun();
    var coffre = $('coffre'), tirage = vider($('tirage'));
    coffre.disabled = true;
    if ($('btn-ouvrir-coffre')) $('btn-ouvrir-coffre').hidden = true;
    // compteur a jour tout de suite ; l'objet se range seul dans le sac au tirage
    if ($('coffre-compte')) $('coffre-compte').textContent = texteCompteCoffres();
    var animation;
    if (etat.sceneCoffre) {
      // 3D : le coffre tremble, le couvercle s'ouvre, faisceau a la couleur de la rarete
      coffre.classList.add('r-' + res.rarete);
      animation = etat.sceneCoffre.ouvrir(res.rarete);
    } else {
      coffre.classList.add('secoue');
      animation = attendre(1300).then(function () {
        coffre.classList.remove('secoue');
        coffre.classList.add('ouvert', 'r-' + res.rarete);
        return attendre(500);
      });
    }
    animation.then(function () {
      var o = E.OBJETS[res.objet];
      tirage.className = 'tirage tirage-objet r-' + res.rarete;
      tirage.appendChild(el('div', { classe: 'tirage-image' }, [imageForge('objet-' + res.objet, 'ico-objet')]));
      tirage.appendChild(el('p', { classe: 'tirage-rarete', texte: E.NOMS_RARETES[res.rarete] }));
      tirage.appendChild(el('p', { classe: 'tirage-nom' }, [o.nom]));
      tirage.appendChild(el('p', { texte: res.pieces ? '+' + pluriel(res.pieces, 'piece') + ' dans ta bourse.' : o.effet + ' Range dans l\'inventaire.' }));
      if ($('zone-sac')) rendreSac(vider($('zone-sac')), true);
      rendreAccueil();
      return attendre(400);
    }).then(function () {
      ouvertureEnCours = false;
      if (coffresDispo() > 0) {
        var suite = el('button', { type: 'button', classe: 'btn principal', onclick: function () {
          if (!E.coffresParType(etat.run, jourLocal())[etat.typeCoffre]) etat.typeCoffre = null;
          libererCoffre3D(); rendrePanneau();
        } }, ['Coffre suivant']);
        tirage.appendChild(suite);
        suite.focus();
      }
    });
  }

  /* --- Parametres ---------------------------------------------------------------------- */
  function rendreParametres(corps) {
    var r = regles(), a = reglagesApp(), rang = rangActuel() || {};
    var form = el('form', { classe: 'reglages', id: 'form-reglages', novalidate: true });
    function nombre(nomChamp, lib, min, max) {
      return el('label', null, [el('span', { texte: lib }), el('input', { type: 'number', name: nomChamp, min: String(min), max: String(max), step: '1', value: String(r[nomChamp]) })]);
    }
    function caseACocher(nomChamp, lib, valeur) {
      return el('label', { classe: 'case' }, [el('input', { type: 'checkbox', name: nomChamp, checked: valeur }), el('span', { texte: lib })]);
    }
    function groupe(titre, enfants) { return el('fieldset', null, [el('legend', { texte: titre })].concat(enfants)); }
    function section(titre, classe, enfants) { return el('section', { classe: 'section-reglages ' + (classe || '') }, [el('h3', { texte: titre })].concat(enfants)); }

    /* --- Profil : rang, pseudo, icone, lecture du jeu --- */
    var tier = el('select', { name: 'tier', 'aria-label': 'Palier' }, [el('option', { value: '', texte: 'Unranked' })].concat(L.PALIERS.map(function (t) { return el('option', { value: t, texte: L.NOMS_ANGLAIS[t], selected: rang.tier === t }); })));
    var division = el('select', { name: 'division', 'aria-label': 'Division' }, ['IV', 'III', 'II', 'I'].map(function (d, i) { return el('option', { value: d, texte: String(4 - i), selected: rang.division === d }); }));
    var lp = el('input', { type: 'number', name: 'lp', min: '0', max: '3000', step: '1', value: String(rang.lp || 0), 'aria-label': 'LP' });
    var icone = el('input', { type: 'number', name: 'icone', min: '0', max: '999999', step: '1', value: a.icone, placeholder: 'ex. 4568' });
    var champPseudo = el('input', { type: 'text', name: 'pseudo', maxlength: '40', value: a.pseudo, placeholder: 'Nom#TAG', autocomplete: 'off' });
    var psClient = etat.run && etat.run.profil && etat.run.profil.pseudo;
    form.appendChild(section('Profil', 'profil', [
      groupe('Rang affiche', [
        el('p', { classe: 'note', texte: rang.source === 'client' ? 'Lu dans le client LoL : ' + texteRang() + '.' : (etat.run ? 'Le client LoL le donne quand il est ouvert. Sinon, saisis-le ici : il fixe le decor de la carte.' : 'Le rang est garde dans la run : charge ou lance une run pour le saisir.') }),
        el('div', { classe: 'ligne-saisie' }, [tier, division, lp, el('span', { texte: 'LP' }),
          el('button', { type: 'button', classe: 'btn discret', onclick: function () { lireClassement().then(function (c) { if (!c) alerte('Client LoL introuvable : saisis le rang a la main.'); else rendre(); }); } }, ['Lire dans le client'])
        ])
      ]),
      groupe('Pseudo', [
        el('p', { classe: 'note', texte: psClient && psClient.nom ? 'Lu dans le jeu : ' + psClient.nom + (psClient.tag ? '#' + psClient.tag : '') + '. Le champ ne sert que si rien n\'a ete lu.' : 'Lu dans le client LoL ou pendant une partie. Sinon, celui-ci.' }),
        el('label', null, [el('span', { texte: 'Pseudo' }), champPseudo])
      ]),
      groupe('Icone de profil', [
        el('p', { classe: 'note', texte: etat.iconeClient ? 'Lue dans le client LoL (icone ' + etat.iconeClient + ').' : 'Le client LoL la donne quand il est ouvert. Sinon, le numero ici ; vide = tete par defaut.' }),
        el('label', null, [el('span', { texte: 'Numero d\'icone' }), icone])
      ]),
      groupe('Lecture du jeu', [
        caseACocher('suiviAuto', 'Suivre la partie en cours (champion, kills, scores, resultat)', a.suiviAuto),
        caseACocher('lpAuto', 'Lire le rang et les LP dans le client LoL', a.lpAuto)
      ])
    ]));

    /* --- Regles (avance) --- */
    var enJeu = etat.run && RU.enCours(etat.run);
    var regl = [];
    regl.push(el('p', { classe: 'note' + (enJeu ? ' attention' : ''), texte: enJeu ? 'Run en cours : un changement de regle compte des la prochaine partie et touche aussi les autres runs.' : 'Reglages avances, communs a toutes les runs.' }));
    regl.push(groupe('Capture', [
      nombre('partiesGaranties', 'Parties a capture garantie (champions tues, 100 %)', 0, 50),
      nombre('pctKill', 'Ensuite : % par kill sur le champion', 0, 100),
      nombre('pctAssist', '% par assist sur le champion', 0, 100),
      caseACocher('recaptureMorts', 'Un champion mort peut revenir par une capture', r.recaptureMorts),
      nombre('relancesStarter', 'Relances du tirage de starters', 0, 20)
    ]));
    regl.push(groupe('Styles et fatigue', [
      caseACocher('styleImpose', 'Styles de build : un par capture ; une defaite tue le style joue', r.styleImpose),
      nombre('seuilFatigue', 'Parties d\'affilee avant repos (0 = jamais)', 0, 20)
    ]));
    regl.push(groupe('Argent de fin de partie', [
      nombre('argentKill', 'Par kill', 0, 1000), nombre('argentAssist', 'Par assist', 0, 1000), nombre('argentMort', 'Retire par mort', 0, 1000),
      nombre('argentCs', 'Par tranche de 10 CS', 0, 1000), nombre('argentVision', 'Par point de vision', 0, 1000), nombre('argentVictoire', 'Victoire', 0, 10000)
    ]));
    regl.push(groupe('Fenetre de capture', [
      caseACocher('fenetreActive', 'Seuls les kills et assists faits dans une fenetre tiree au hasard comptent', r.fenetreActive),
      nombre('fenetreDuree', 'Duree (minutes)', 1, 60), nombre('fenetreDebutMax', 'Ouverture au plus tard a la minute', 0, 60)
    ]));
    form.appendChild(section('Regles (avance)', 'regles', regl));
    // un seul bouton : profil, rang et regles ensemble
    form.appendChild(el('div', { classe: 'actions barre-actions' }, [el('button', { type: 'submit', classe: 'btn principal' }, ['Enregistrer'])]));
    form.addEventListener('submit', function (ev) { ev.preventDefault(); enregistrerReglages(form); });
    corps.appendChild(form);

    /* --- Zone dangereuse --- */
    corps.appendChild(section('Zone dangereuse', 'danger', [
      el('p', { classe: 'note', texte: enJeu ? 'Abandonner arrete la run ' + etat.n + ' : elle part dans l\'historique et tu reviens au menu. Ses pieces, ameliorations et objets restent avec elle.' : 'Aucune run en cours chargee.' }),
      el('div', { classe: 'actions' }, [
        enJeu ? el('button', { type: 'button', classe: 'btn danger', onclick: abandonner }, ['Abandonner la run']) : null
      ])
    ]));
  }

  function enregistrerReglages(form) {
    var brut = {};
    Object.keys(R.REGLAGES_DEFAUT).forEach(function (k) {
      var champ = form.elements[k];
      if (champ) brut[k] = champ.type === 'checkbox' ? champ.checked : Number(champ.value);
    });
    var r = R.normaliserReglages(brut);
    r.suiviAuto = form.elements.suiviAuto.checked;
    r.lpAuto = form.elements.lpAuto.checked;
    var ic = String(form.elements.icone.value || '').trim();
    r.icone = /^\d{1,6}$/.test(ic) ? ic : '';
    r.pseudo = String(form.elements.pseudo.value || '').trim().slice(0, 40);
    etat.reglages = r;
    sauverReglages();
    // rang saisi a la main : garde dans la run chargee, s'il a change
    var avant = rangActuel() || {}, t = form.elements.tier.value;
    var nouveau = t ? { tier: t, division: ['MASTER', 'GRANDMASTER', 'CHALLENGER'].indexOf(t) !== -1 ? '' : form.elements.division.value, lp: Math.max(0, parseInt(form.elements.lp.value, 10) || 0), source: 'manuel' } : null;
    var change = (avant.tier || '') !== (t || '') || (nouveau && (nouveau.division !== (avant.division || '') || nouveau.lp !== (avant.lp || 0)));
    if (etat.run && change) {
      etat.run = R.cloner(etat.run);
      etat.run.profil.rang = nouveau;
      sauverRun();
    }
    alerte('Parametres enregistres' + (etat.run && change ? ', rang : ' + texteRang() : '') + '. Ils comptent des la prochaine partie.');
    rendre();
  }

  function abandonner() {
    confirmer('Abandonner la run ' + etat.n + ' ? Elle s\'arrete ici et part dans l\'historique. Tu reviens au menu.', 'Abandonner').then(function (oui) {
      if (!oui) return;
      etat.run = R.abandonnerRun(etat.run, Date.now());
      sauverRun();
      quitterRunAffichee();
      etat.run = null; etat.n = null;
      ouvrirMenu();
    });
  }

  /* Signal de vie : le serveur s'arrete seul ~30 s apres le dernier signal (plus aucun onglet ouvert).
     Toutes les 10 s, et un dernier message a la fermeture de l'onglet (un rechargement renvoie aussitot un signal). */
  function signalerVie() {
    if (!jeton) return;
    api('/api/vivant').catch(function () { });
    setInterval(function () { api('/api/vivant').catch(function () { }); }, 10000);
    window.addEventListener('pagehide', function () {
      try { fetch('/api/fermeture', { method: 'POST', keepalive: true, headers: { 'X-Jeton': jeton, 'Content-Type': 'application/json' }, body: '{}' }); } catch (e) { }
    });
  }

  /* --- Demarrage ------------------------------------------------------------------- */
  function brancher() {
    document.querySelectorAll('.onglet[data-vue], .bouton-cote[data-vue]').forEach(function (b) { b.addEventListener('click', function () { aller(b.getAttribute('data-vue')); }); });
    $('btn-retour').addEventListener('click', retour);
    $('btn-menu').addEventListener('click', ouvrirMenu);
    $('rang').addEventListener('click', function () { aller('parametres'); });
    $('btn-selection').addEventListener('click', ouvrirSelecteur);
    $('btn-lancer').addEventListener('click', function () {
      if (etat.run && etat.run.remplacement) { regleEquipe(); return; }
      if (etat.run && etat.run.captureEnAttente && !etat.run.partieEnCours) { reprendreCapture(); return; }
      aller(etat.run && etat.run.partieEnCours ? 'partie' : 'lancer');
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && !$('panneau').hidden && !$('btn-retour').hidden && !document.querySelector('dialog[open]')) retour();
    });
  }

  function chargement(titre, texte) { messageChargement = { titre: titre, texte: texte }; rendre(); }

  function demarrer() {
    brancher();
    rendre();
    if (!jeton) { chargement('Session absente', 'Ouvre l\'appli en double-cliquant sur Nuzlocke LoL.cmd.'); return; }
    signalerVie();
    Promise.all([api('/api/etat'), api('/api/champions')]).then(function (res) {
      var donnees = res[0], champs = res[1];
      if (champs.erreur) { chargement('Champions introuvables', champs.erreur); return; }
      etat.index = L.indexerChampions(champs.champions, champs.roles, champs.styles, champs.regions);
      etat.reglages = donnees.reglages || null;
      // toutes les runs sauvegardees ; l'appli s'ouvre sur le menu d'accueil, aucune run chargee
      etat.runs = (donnees.runs || []).filter(function (e) { return e && e.n > 0 && e.run && e.run.format === 1; });
      etat.run = null; etat.n = null; etat.menu = true; etat.menuVue = 'menu';
      var dl = vider($('liste-champions'));
      etat.index.liste.forEach(function (c) { dl.appendChild(el('option', { value: c.nom })); });
      rendre();
      lireClassement();
      lireIcone();
      setInterval(boucle, 1000);
    }).catch(function (e) {
      chargement('Serveur injoignable', e.message.indexOf('Session') !== -1 ? e.message : 'Relance Nuzlocke LoL.cmd : la fenetre noire doit rester ouverte pendant la run.');
    });
  }

  document.addEventListener('DOMContentLoaded', demarrer);
})();
