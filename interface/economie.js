/* Economie de Nuzlocke LoL : argent de fin de partie, boutique (ameliorations permanentes),
   coffres et consommables. Fonctions pures sur l'etat de la run, comme regles.js.
   Le profil (run.profil) passe d'une run a la suivante. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique(require('./regles.js'));
  else racine.Economie = fabrique(racine.Regles);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  /* --- Catalogues ------------------------------------------------------------ */

  var AMELIORATIONS = [
    { code: 'lame', nom: 'Lame affutee', effet: '+2 % de capture par kill, par niveau.', prix: [400, 600, 800, 1000, 1200] },
    { code: 'lien', nom: 'Lien d\'equipe', effet: '+1 % de capture par assist, par niveau.', prix: [250, 400, 550, 700, 850] },
    { code: 'bourse', nom: 'Bourse', effet: '+10 % d\'argent gagne, par niveau.', prix: [500, 750, 1000, 1250, 1500] },
    { code: 'regard', nom: 'Regard tactique', effet: 'Le style se choisit pendant la partie, plus avant.', prix: [1200] },
    { code: 'filet', nom: 'Double filet', effet: 'Deux tentatives de capture apres chaque victoire.', prix: [2500] },
    { code: 'flair', nom: 'Flair du pillard', effet: 'Chances de coffre en fin de partie multipliees par 1,25 par niveau.', prix: [500, 800, 1100, 1400] },
    { code: 'trefle', nom: 'Trefle', effet: 'Tous les coffres sortent plus souvent des objets rares.', prix: [600, 1000, 1500] },
    { code: 'cle', nom: 'Deuxieme cle', effet: 'Deux coffres gratuits par jour au lieu d\'un.', prix: [1800] },
    { code: 'endurance', nom: 'Endurance', effet: 'Une partie d\'affilee de plus avant le repos, par niveau.', prix: [400, 700, 1000] }
  ];

  var RARETES = ['commun', 'rare', 'epique', 'legendaire'];
  var NOMS_RARETES = { commun: 'Commun', rare: 'Rare', epique: 'Epique', legendaire: 'Legendaire' };
  /* Quatre coffres, du plus courant au plus precieux. Chacun a sa table de rarete (%) :
     commun, rare, epique, legendaire. */
  var TYPES_COFFRE = ['bois', 'metal', 'or', 'diamant'];
  var NOMS_COFFRE = { bois: 'Coffre de bois', metal: 'Coffre de metal', or: 'Coffre d\'or', diamant: 'Coffre de diamant' };
  var MATIERES_COFFRE = { bois: 'bois', metal: 'metal', or: 'or', diamant: 'diamant' };
  var TABLES_COFFRE = { bois: [75, 20, 4.5, 0.5], metal: [50, 35, 12, 3], or: [25, 40, 27, 8], diamant: [0, 30, 45, 25] };
  // Trefle : par niveau, 6 points passent de la rarete la plus basse aux suivantes (rare 2, epique 3, legendaire 1)
  var TREFLE_POINTS = 6, TREFLE_POIDS = [0, 2, 3, 1];
  // Fin de partie (gagnee ou perdue) : un coffre au plus, le plus rare tire d'abord
  var CHANCES_FIN = { diamant: 1, or: 3, metal: 5, bois: 15 };
  var FLAIR_BONUS = 0.25; // +25 % relatif par niveau de Flair du pillard
  /* Rang des coffres : monte avec le nombre de parties de la run (bois, puis metal a 10, or a 30,
     diamant a 80). Le coffre du jour et celui du chemin prennent le rang du moment ou ils sont gagnes. */
  var RANGS_COFFRE = [[0, 'bois'], [10, 'metal'], [30, 'or'], [80, 'diamant']];
  // Chemin : un coffre toutes les 5 cases (parties comptees)
  var PAS_CHEMIN = 5;
  var GARANTIE_LEGENDAIRE = 30; // au plus tard le 30e coffre sans legendaire en donne un
  var PIECES_POIGNEE = 80;

  /* moment : quand l'appli propose l'objet
     lancement = juste apres le lancement d'une partie ; capture = ecran de capture ; echec = juste apres un jet rate ;
     defaite = avant de valider une defaite ; mort = cimetiere ou juste apres une defaite ; fiche = fiche d'un champion ;
     ouverture = effet immediat a l'ouverture du coffre */
  var OBJETS = {
    appat_mineur: { nom: 'Appat mineur', rarete: 'commun', moment: 'lancement', effet: '+10 % de capture sur le champion adverse que tu designes, pour cette partie.' },
    encens: { nom: 'Encens', rarete: 'commun', moment: 'lancement', effet: '+2 % de capture par kill, pour cette partie.' },
    ruban: { nom: 'Ruban', rarete: 'commun', moment: 'lancement', effet: '+1 % de capture par assist, pour cette partie.' },
    bourse_percee: { nom: 'Bourse percee', rarete: 'commun', moment: 'lancement', effet: '+20 % d\'argent gagne sur cette partie.' },
    parchemin: { nom: 'Parchemin de reperage', rarete: 'commun', moment: 'capture', effet: 'Montre quel style chaque capture debloquerait.' },
    poignee: { nom: 'Poignee de pieces', rarete: 'commun', moment: 'ouverture', effet: '+' + PIECES_POIGNEE + ' pieces, tout de suite.' },
    appat: { nom: 'Appat', rarete: 'rare', moment: 'lancement', effet: '+25 % de capture sur le champion adverse que tu designes, pour cette partie.' },
    pilule: { nom: 'Pilule de talent', rarete: 'epique', moment: 'fiche', effet: 'Remplace un style vivant par un style que le champion n\'a jamais eu.' },
    sceau: { nom: 'Sceau', rarete: 'rare', moment: 'capture', effet: 'Sur une recapture, tu choisis le style debloque.' },
    seconde_chance: { nom: 'Seconde chance', rarete: 'rare', moment: 'echec', effet: 'Relance un jet de capture rate.' },
    oeil: { nom: 'Oeil tactique', rarete: 'epique', moment: 'lancement', effet: 'Pour cette partie, le style se choisit pendant la partie.' },
    filet_double: { nom: 'Filet double', rarete: 'epique', moment: 'capture', effet: 'Deux tentatives de capture pour cette victoire.' },
    contrat: { nom: 'Contrat dore', rarete: 'epique', moment: 'lancement', effet: 'Un pari avant la partie : 0 mort, ou 10 kills. Tenu : argent x3. Rate : 0 piece.' },
    rappel: { nom: 'Rappel', rarete: 'legendaire', moment: 'mort', effet: 'Un style mort revit. Si le champion est au cimetiere, il revient avec ce style.' },
    talisman: { nom: 'Talisman', rarete: 'legendaire', moment: 'defaite', effet: 'La defaite ne tue pas le style joue.' },
    masterball: { nom: 'Masterball', rarete: 'legendaire', moment: 'capture', effet: 'La carte du champion de ton premier kill passe a 100 %.' }
  };
  var PARIS = { zero_mort: 'Finir la partie sans mourir', dix_kills: 'Faire au moins 10 kills' };

  function objetsDeRarete(rarete) { return Object.keys(OBJETS).filter(function (c) { return OBJETS[c].rarete === rarete; }); }

  /* --- Outils ------------------------------------------------------------------ */

  function profil(run) { return run.profil || R.profilVide(); }
  function niveau(run, code) { return R.niveau(run, code); }
  function quantite(run, code) { var inv = profil(run).inventaire || {}; return inv[code] || 0; }
  function retirerObjet(run, code) {
    if (quantite(run, code) < 1) throw new Error('Tu n\'as pas de ' + (OBJETS[code] ? OBJETS[code].nom : code) + '.');
    run.profil.inventaire[code]--;
    if (!run.profil.inventaire[code]) delete run.profil.inventaire[code];
  }
  function copie(run) { var r = R.cloner(run); if (!r.profil) r.profil = R.profilVide(); return r; }

  /* --- Argent ------------------------------------------------------------------ */

  // Gains d'une partie terminee : { lignes, base, multiplicateur, contrat, total }
  function gainsPartie(run, partie, reglages) {
    var r = R.normaliserReglages(reglages);
    var s = partie.scores || { kills: 0, deaths: 0, assists: 0, cs: 0, vision: 0 };
    var e = partie.effets || {};
    var lignes = [];
    function ligne(texte, montant) { if (montant) lignes.push({ texte: texte, montant: montant }); }
    ligne(s.kills + ' kill' + (s.kills > 1 ? 's' : ''), s.kills * r.argentKill);
    ligne(s.assists + ' assist' + (s.assists > 1 ? 's' : ''), s.assists * r.argentAssist);
    ligne(s.deaths + ' mort' + (s.deaths > 1 ? 's' : ''), -s.deaths * r.argentMort);
    ligne(s.cs + ' CS', Math.floor(s.cs / 10) * r.argentCs);
    ligne('Vision ' + s.vision, s.vision * r.argentVision);
    if (partie.resultat === 'victoire') ligne('Victoire', r.argentVictoire);
    var base = Math.max(0, lignes.reduce(function (t, l) { return t + l.montant; }, 0));
    var multiplicateur = 1 + 0.1 * niveau(run, 'bourse') + (e.bourse_percee ? 0.2 : 0);
    var total = Math.round(base * multiplicateur);
    var contrat = null;
    if (e.contrat && e.contrat.pari) {
      var tenu = e.contrat.pari === 'zero_mort' ? s.deaths === 0 : s.kills >= 10;
      contrat = { pari: e.contrat.pari, tenu: tenu };
      total = tenu ? total * 3 : 0;
    }
    return { lignes: lignes, base: base, multiplicateur: multiplicateur, contrat: contrat, total: total };
  }

  /* --- Coffres gagnes en jouant -------------------------------------------------- */

  // Chances (%) de coffre en fin de partie, par type, Flair compris
  function chancesFin(run) {
    var f = 1 + FLAIR_BONUS * niveau(run, 'flair'), rep = {};
    TYPES_COFFRE.forEach(function (t) { rep[t] = Math.round(CHANCES_FIN[t] * f * 100) / 100; });
    return rep;
  }
  function chanceCoffre(run) { var c = chancesFin(run); return Math.round(TYPES_COFFRE.reduce(function (t, k) { return t + c[k]; }, 0) * 100) / 100; }
  // Un seul tirage : diamant, puis or, metal, bois ; null = pas de coffre
  function tirerCoffreFin(run, rng) {
    var c = chancesFin(run), x = rng() * 100;
    var ordre = TYPES_COFFRE.slice().reverse();
    for (var i = 0; i < ordre.length; i++) { x -= c[ordre[i]]; if (x < 0) return ordre[i]; }
    return null;
  }
  // Rang des coffres apres n parties comptees
  function rangCoffre(n) {
    var t = 'bois';
    RANGS_COFFRE.forEach(function (r) { if ((n || 0) >= r[0]) t = r[1]; });
    return t;
  }
  function rangCoffreRun(run) { return rangCoffre(R.partiesComptees(run)); }
  // Rang suivant : { type, dans } (parties restantes), ou null au dernier rang
  function rangSuivant(run) {
    var n = R.partiesComptees(run);
    for (var i = 0; i < RANGS_COFFRE.length; i++) if (RANGS_COFFRE[i][0] > n) return { type: RANGS_COFFRE[i][1], dans: RANGS_COFFRE[i][0] - n, a: RANGS_COFFRE[i][0] };
    return null;
  }
  // Coffre pose sur la case n du chemin (toutes les PAS_CHEMIN cases), au rang de cette case ; sinon null
  function typeCoffreCase(n) {
    if (!n || n % PAS_CHEMIN) return null;
    return rangCoffre(n);
  }
  // Prochaine case a coffre apres la case actuelle
  function prochainCoffreChemin(run) {
    var n = (Math.floor(R.partiesComptees(run) / PAS_CHEMIN) + 1) * PAS_CHEMIN;
    return { case: n, type: typeCoffreCase(n), dans: n - R.partiesComptees(run) };
  }
  function stock(run) {
    var c = profil(run).coffres || {};
    var s = c.stock || {};
    var rep = {};
    TYPES_COFFRE.forEach(function (t) { rep[t] = s[t] || 0; });
    // ancienne forme (avant les types) : les coffres gagnes sont des coffres de bois
    if (!c.stock && c.gagnes) rep.bois += c.gagnes;
    return rep;
  }
  function ajouterCoffre(run, type) {
    var c = run.profil.coffres;
    if (!c.stock) { c.stock = stock(run); delete c.gagnes; }
    c.stock[type] = (c.stock[type] || 0) + 1;
  }

  /* Fin de partie complete : regles (mort de style, capture) + argent + coffres.
     issue : { resultat, lp, scores, talisman } ; le Talisman est retire de l'inventaire.
     Coffres : jet de fin de partie (gagnee ou perdue) puis coffre du chemin toutes les PAS_CHEMIN cases.
     Rend { run, evenements } ; les evenements argent et coffres passent avant fin_run. */

  function terminerPartie(run, issue, reglages, rng, maintenant, stylesDe) {
    if (issue.talisman) {
      if (issue.resultat !== 'defaite') throw new Error('Le Talisman ne sert qu\'en cas de defaite.');
      if (quantite(run, 'talisman') < 1) throw new Error('Tu n\'as pas de Talisman.');
    }
    var res = R.terminerPartie(run, issue, reglages, rng, maintenant, stylesDe);
    run = res.run;
    if (!run.profil) run.profil = R.profilVide();
    if (issue.talisman) { retirerObjet(run, 'talisman'); R.journaliser(run, 'objet', maintenant, { code: 'talisman', nom: OBJETS.talisman.nom }); }
    var enr = run.parties[run.parties.length - 1];
    var gains = gainsPartie(run, enr, reglages);
    enr.argent = gains.total;
    run.profil.argent += gains.total;
    var fiche = run.fiches[enr.champion];
    if (fiche) fiche.argent = (fiche.argent || 0) + gains.total;
    R.journaliser(run, 'argent', maintenant, { total: gains.total, partie: enr.numero });
    var evenements = res.evenements.filter(function (e) { return e.type !== 'fin_run'; });
    var fin = res.evenements.length !== evenements.length;
    evenements.push({ type: 'argent', gains: gains, solde: run.profil.argent });
    var tire = tirerCoffreFin(run, rng);
    if (tire) {
      ajouterCoffre(run, tire);
      enr.coffre = tire;
      R.journaliser(run, 'coffre_gagne', maintenant, { partie: enr.numero, coffre: tire });
      evenements.push({ type: 'coffre_gagne', coffre: tire });
    }
    // Coffre du chemin : atteint en arrivant sur la case (partie gagnee ou perdue)
    var cases = R.partiesComptees(run), chemin = typeCoffreCase(cases);
    if (chemin) {
      ajouterCoffre(run, chemin);
      enr.coffreChemin = cases;
      R.journaliser(run, 'coffre_chemin', maintenant, { case: cases, coffre: chemin, partie: enr.numero });
      evenements.push({ type: 'coffre_chemin', coffre: chemin, case: cases });
    }
    if (fin) evenements.push({ type: 'fin_run' });
    return { run: run, evenements: evenements };
  }

  /* --- Boutique ------------------------------------------------------------------ */

  function amelioration(code) { return AMELIORATIONS.filter(function (a) { return a.code === code; })[0]; }

  // Prix du prochain niveau, ou null si le maximum est atteint
  function prixSuivant(run, code) {
    var a = amelioration(code);
    if (!a) throw new Error('Amelioration inconnue.');
    var n = niveau(run, code);
    return n < a.prix.length ? a.prix[n] : null;
  }

  function acheter(run, code, maintenant) {
    var a = amelioration(code);
    var prix = prixSuivant(run, code);
    if (prix === null) throw new Error(a.nom + ' est deja au niveau maximum.');
    if (profil(run).argent < prix) throw new Error('Il manque ' + (prix - profil(run).argent) + ' pieces pour ' + a.nom + '.');
    run = copie(run);
    run.profil.argent -= prix;
    run.profil.ameliorations[code] = niveau(run, code) + 1;
    R.journaliser(run, 'achat', maintenant, { code: code, nom: a.nom, niveau: run.profil.ameliorations[code], prix: prix });
    return run;
  }

  /* --- Coffres -------------------------------------------------------------------- */

  function quotaGratuit(run) { return 1 + (niveau(run, 'cle') > 0 ? 1 : 0); }

  // jour : date locale 'AAAA-MM-JJ'
  function gratuitsRestants(run, jour) {
    var c = profil(run).coffres || {};
    var ouverts = c.jour === jour ? (c.ouvertsJour || 0) : 0;
    return Math.max(0, quotaGratuit(run) - ouverts);
  }
  // Coffres a ouvrir par type ; les gratuits du jour prennent le rang actuel des coffres
  function coffresParType(run, jour) {
    var s = stock(run);
    s[rangCoffreRun(run)] += gratuitsRestants(run, jour);
    return s;
  }
  function coffresDisponibles(run, jour) {
    var s = coffresParType(run, jour);
    return TYPES_COFFRE.reduce(function (t, k) { return t + s[k]; }, 0);
  }

  // Table de rarete d'un type de coffre, Trefle compris (niveau force possible pour l'apercu)
  function tauxRarete(run, type, niveauTrefle) {
    var base = (TABLES_COFFRE[type] || TABLES_COFFRE.bois).slice();
    var n = niveauTrefle === undefined ? niveau(run, 'trefle') : niveauTrefle;
    var bas = base.findIndex(function (x) { return x > 0; });
    var pris = Math.min(base[bas], TREFLE_POINTS * n);
    var poids = TREFLE_POIDS.map(function (p, i) { return i > bas ? (p || 0) : 0; });
    var total = poids.reduce(function (t, p) { return t + p; }, 0);
    if (!total) return base;
    base[bas] -= pris;
    for (var i = bas + 1; i < base.length; i++) base[i] += pris * poids[i] / total;
    return base.map(function (x) { return Math.round(x * 100) / 100; });
  }

  function tirerRarete(run, rng, type) {
    var c = profil(run).coffres || {};
    if ((c.sansLegendaire || 0) + 1 >= GARANTIE_LEGENDAIRE) return 'legendaire';
    var taux = tauxRarete(run, type), x = rng() * 100;
    for (var i = 0; i < RARETES.length; i++) { x -= taux[i]; if (x < 0 && taux[i] > 0) return RARETES[i]; }
    return RARETES[RARETES.length - 1];
  }

  /* Ouvre un coffre du type voulu (par defaut le premier disponible, du bois au diamant).
     Rang actuel : d'abord un gratuit du jour, sinon un coffre gagne.
     Rend { run, type, rarete, objet, source, pieces } ; la Poignee de pieces est encaissee tout de suite. */
  function ouvrirCoffre(run, jour, rng, maintenant, type) {
    var dispo = coffresParType(run, jour);
    if (!type) type = TYPES_COFFRE.filter(function (t) { return dispo[t] > 0; })[0];
    if (!type || !dispo[type]) throw new Error(type ? 'Aucun ' + NOMS_COFFRE[type].toLowerCase() + ' a ouvrir.' : 'Aucun coffre a ouvrir. Reviens demain, ou joue des parties.');
    run = copie(run);
    var c = run.profil.coffres;
    if (!c.stock) { c.stock = stock(run); delete c.gagnes; }
    var source;
    if (type === rangCoffreRun(run) && gratuitsRestants(run, jour) > 0) {
      if (c.jour !== jour) { c.jour = jour; c.ouvertsJour = 0; }
      c.ouvertsJour++;
      source = 'gratuit';
    } else {
      c.stock[type]--;
      source = 'gagne';
    }
    var rarete = tirerRarete(run, rng, type);
    c.sansLegendaire = rarete === 'legendaire' ? 0 : (c.sansLegendaire || 0) + 1;
    var liste = objetsDeRarete(rarete);
    var objet = liste[Math.min(liste.length - 1, Math.floor(rng() * liste.length))];
    var pieces = 0;
    if (objet === 'poignee') { pieces = PIECES_POIGNEE; run.profil.argent += pieces; }
    else {
      run.profil.inventaire[objet] = (run.profil.inventaire[objet] || 0) + 1;
      // nouveau tant que l'inventaire n'a pas ete ouvert
      run.profil.nouveaux = run.profil.nouveaux || {};
      run.profil.nouveaux[objet] = (run.profil.nouveaux[objet] || 0) + 1;
    }
    R.journaliser(run, 'coffre', maintenant, { objet: objet, nom: OBJETS[objet].nom, rarete: NOMS_RARETES[rarete].toLowerCase(), source: source, coffre: type });
    return { run: run, type: type, rarete: rarete, objet: objet, source: source, pieces: pieces };
  }

  /* Objets nouveaux (pas encore vus dans l'Inventaire) : { code: nombre }, borne par la quantite possedee */
  function objetsNouveaux(run) {
    var n = (profil(run).nouveaux) || {}, rep = {};
    Object.keys(n).forEach(function (code) { var q = Math.min(n[code] || 0, quantite(run, code)); if (q > 0) rep[code] = q; });
    return rep;
  }
  function nombreNouveaux(run) { var n = objetsNouveaux(run); return Object.keys(n).reduce(function (t, k) { return t + n[k]; }, 0); }
  function marquerObjetsVus(run) {
    if (!nombreNouveaux(run) && !(profil(run).nouveaux && Object.keys(profil(run).nouveaux).length)) return run;
    run = copie(run);
    run.profil.nouveaux = {};
    return run;
  }

  /* --- Consommables ------------------------------------------------------------------ */

  function plusieursRestants(run, id, stylesDe) { return R.stylesRestants(run, id, stylesDe).length >= 2; }

  /* Objets possedes ET utiles a ce moment (jamais utilises automatiquement : l'appli propose).
     ctx : { id } pour la fiche ou le cimetiere. */
  function objetsUtiles(run, moment, ctx, reglages, stylesDe) {
    ctx = ctx || {};
    var r = R.normaliserReglages(reglages);
    var p = run.partieEnCours, a = run.captureEnAttente;
    var e = (p && p.effets) || {};
    var utiles = {
      lancement: {
        appat_mineur: p && !e.appat, appat: p && !e.appat,
        encens: p && !e.encens, ruban: p && !e.ruban, bourse_percee: p && !e.bourse_percee,
        contrat: p && !e.contrat,
        oeil: p && r.styleImpose && !p.styleLibre && R.stylesVivants(run.fiches[p.champion]).length > 1
      },
      capture: {
        parchemin: a && r.styleImpose && a.options.some(function (o) { return !a.apercu || a.apercu[o.id] === undefined; }),
        sceau: a && r.styleImpose && !a.sceau && a.options.some(function (o) { return o.genre !== 'nouveau' && plusieursRestants(run, o.id, stylesDe); }),
        filet_double: a && (a.restantes || 1) < 2 && !(a.faites > 0),
        masterball: a && R.masterballUtile(run)
      },
      echec: { seconde_chance: !!run.jetRate },
      defaite: { talisman: !!p },
      mort: {
        rappel: Object.keys(run.fiches).some(function (id) { return (!ctx.id || ctx.id === id) && (R.estVivant(run, id) || run.cimetiere.indexOf(id) !== -1) && R.stylesMorts(run.fiches[id]).length > 0; })
      },
      fiche: {
        pilule: !!ctx.id && R.estVivant(run, ctx.id) && R.stylesVivants(run.fiches[ctx.id]).length > 0 &&
          R.stylesRestants(run, ctx.id, stylesDe).length > 0 && !(p && p.champion === ctx.id)
      }
    }[moment] || {};
    return Object.keys(utiles).filter(function (code) { return utiles[code] && quantite(run, code) > 0; });
  }

  /* Utilise un objet : verifie qu'il est possede, applique l'effet, le retire.
     params : { cible } (appats), { pari } (contrat), { id, style } (rappel, pilule).
     Rend { run, resultat } (resultat : jet relance, style obtenu...) */
  function utiliserObjet(run, code, params, reglages, rng, maintenant, stylesDe) {
    params = params || {};
    var o = OBJETS[code];
    if (!o) throw new Error('Objet inconnu.');
    if (quantite(run, code) < 1) throw new Error('Tu n\'as pas de ' + o.nom + '.');
    var resultat = null;
    switch (code) {
      case 'appat_mineur': run = R.poserEffet(run, 'appat', { id: params.cible, bonus: 10 }); break;
      case 'appat': run = R.poserEffet(run, 'appat', { id: params.cible, bonus: 25 }); break;
      case 'encens': run = R.poserEffet(run, 'encens'); break;
      case 'ruban': run = R.poserEffet(run, 'ruban'); break;
      case 'bourse_percee': run = R.poserEffet(run, 'bourse_percee'); break;
      case 'oeil': run = R.poserEffet(run, 'oeil'); break;
      case 'contrat': run = R.poserEffet(run, 'contrat', { pari: params.pari }); break;
      case 'parchemin': run = R.revelerStyles(run, reglages, rng, stylesDe); break;
      case 'sceau': run = R.activerSceau(run); break;
      case 'filet_double': run = R.ajouterTentative(run); break;
      case 'masterball': run = R.appliquerMasterball(run, params.id); params = { id: run.captureEnAttente.masterball }; break;
      case 'seconde_chance': { var j = R.relancerJet(run, reglages, rng, maintenant, stylesDe); run = j.run; resultat = j.resultat; break; }
      case 'rappel': run = R.rappelerStyle(run, params.id, params.style, maintenant); break;
      case 'pilule': { var pl = R.changerStyleFiche(run, params.id, params.style, rng, maintenant, stylesDe); run = pl.run; resultat = { nouveau: pl.nouveau }; break; }
      case 'talisman': throw new Error('Le Talisman se joue en validant une defaite.');
      case 'poignee': throw new Error('La Poignee de pieces s\'encaisse a l\'ouverture du coffre.');
      default: throw new Error('Objet inconnu.');
    }
    if (!run.profil) run.profil = R.profilVide();
    retirerObjet(run, code);
    R.journaliser(run, 'objet', maintenant, { code: code, nom: o.nom, cible: params.cible || params.id || null });
    return { run: run, resultat: resultat };
  }

  return {
    AMELIORATIONS: AMELIORATIONS, OBJETS: OBJETS, RARETES: RARETES, NOMS_RARETES: NOMS_RARETES,
    TYPES_COFFRE: TYPES_COFFRE, NOMS_COFFRE: NOMS_COFFRE, MATIERES_COFFRE: MATIERES_COFFRE, TABLES_COFFRE: TABLES_COFFRE,
    CHANCES_FIN: CHANCES_FIN, FLAIR_BONUS: FLAIR_BONUS, PAS_CHEMIN: PAS_CHEMIN,
    GARANTIE_LEGENDAIRE: GARANTIE_LEGENDAIRE, PIECES_POIGNEE: PIECES_POIGNEE, PARIS: PARIS,
    objetsDeRarete: objetsDeRarete, quantite: quantite, gainsPartie: gainsPartie, chanceCoffre: chanceCoffre,
    chancesFin: chancesFin, tirerCoffreFin: tirerCoffreFin, typeCoffreCase: typeCoffreCase, prochainCoffreChemin: prochainCoffreChemin,
    RANGS_COFFRE: RANGS_COFFRE, rangCoffre: rangCoffre, rangCoffreRun: rangCoffreRun, rangSuivant: rangSuivant,
    stock: stock, coffresParType: coffresParType,
    terminerPartie: terminerPartie, amelioration: amelioration, prixSuivant: prixSuivant, acheter: acheter,
    quotaGratuit: quotaGratuit, gratuitsRestants: gratuitsRestants, coffresDisponibles: coffresDisponibles,
    tauxRarete: tauxRarete, tirerRarete: tirerRarete, ouvrirCoffre: ouvrirCoffre,
    objetsUtiles: objetsUtiles, utiliserObjet: utiliserObjet,
    objetsNouveaux: objetsNouveaux, nombreNouveaux: nombreNouveaux, marquerObjetsVus: marquerObjetsVus
  };
});
