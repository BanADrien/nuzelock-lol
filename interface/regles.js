/* Regles de la run Nuzlocke LoL : fonctions pures sur l'etat de la run.
   Le hasard passe par rng() (fonction qui rend un nombre dans [0, 1)) pour pouvoir tester.
   Utilisable dans la page (window.Regles) et sous node (require). */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.Regles = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ROLES = ['top', 'jungle', 'mid', 'adc', 'support'];
  var NOMS_ROLES = { top: 'Top', jungle: 'Jungle', mid: 'Mid', adc: 'ADC', support: 'Support' };

  var REGLAGES_DEFAUT = {
    relancesStarter: 0,
    partiesGaranties: 5,  // parties 1 a N : capture a 100 % parmi les champions tues
    pctKill: 10,          // ensuite : % de reussite par kill sur le champion
    pctAssist: 3,         //           % de reussite par assist sur le champion
    recaptureMorts: true,
    fenetreActive: false,
    fenetreDuree: 5,      // minutes
    fenetreDebutMax: 20,  // la fenetre s'ouvre au plus tard a cette minute
    styleImpose: true,    // styles de build : 1 a l'obtention, 1 de plus a chaque nouvelle capture
    // Argent gagne en fin de partie
    argentKill: 15,
    argentAssist: 5,
    argentMort: 10,       // retire par mort
    argentCs: 1,          // par tranche de 10 CS
    argentVision: 1,      // par point de score de vision
    argentVictoire: 100,
    chanceCoffre: 10,     // % de chance de gagner un coffre apres une victoire
    seuilFatigue: 4       // parties d'affilee avec le meme champion avant repos obligatoire (0 = jamais)
  };

  function entier(v, min, max, defaut) {
    var n = Number(v);
    if (!isFinite(n)) return defaut;
    n = Math.round(n);
    return Math.min(max, Math.max(min, n));
  }
  function booleen(v, defaut) { return typeof v === 'boolean' ? v : defaut; }

  function normaliserReglages(r) {
    r = r || {};
    var d = REGLAGES_DEFAUT;
    return {
      relancesStarter: entier(r.relancesStarter, 0, 20, d.relancesStarter),
      partiesGaranties: entier(r.partiesGaranties, 0, 50, d.partiesGaranties),
      pctKill: entier(r.pctKill, 0, 100, d.pctKill),
      pctAssist: entier(r.pctAssist, 0, 100, d.pctAssist),
      recaptureMorts: booleen(r.recaptureMorts, d.recaptureMorts),
      fenetreActive: booleen(r.fenetreActive, d.fenetreActive),
      fenetreDuree: entier(r.fenetreDuree, 1, 60, d.fenetreDuree),
      fenetreDebutMax: entier(r.fenetreDebutMax, 0, 60, d.fenetreDebutMax),
      styleImpose: booleen(r.styleImpose, d.styleImpose),
      argentKill: entier(r.argentKill, 0, 1000, d.argentKill),
      argentAssist: entier(r.argentAssist, 0, 1000, d.argentAssist),
      argentMort: entier(r.argentMort, 0, 1000, d.argentMort),
      argentCs: entier(r.argentCs, 0, 1000, d.argentCs),
      argentVision: entier(r.argentVision, 0, 1000, d.argentVision),
      argentVictoire: entier(r.argentVictoire, 0, 10000, d.argentVictoire),
      chanceCoffre: entier(r.chanceCoffre, 0, 100, d.chanceCoffre),
      seuilFatigue: entier(r.seuilFatigue, 0, 20, d.seuilFatigue)
    };
  }

  /* --- Profil de la run : argent, ameliorations, objets, coffres (propres a chaque run) ; rang et pseudo du joueur --- */
  function profilVide() {
    return { argent: 0, ameliorations: {}, inventaire: {}, coffres: { jour: '', ouvertsJour: 0, stock: { bois: 0, metal: 0, or: 0, diamant: 0 }, sansLegendaire: 0 }, rang: null };
  }
  // Profil d'une nouvelle run : rien de l'economie ne passe d'une run a l'autre, seuls le rang et le pseudo du joueur suivent
  function profilDepart(precedent) {
    var p = profilVide();
    if (precedent && precedent.rang) p.rang = JSON.parse(JSON.stringify(precedent.rang));
    if (precedent && precedent.pseudo) p.pseudo = JSON.parse(JSON.stringify(precedent.pseudo));
    return p;
  }
  function niveau(run, code) { return (run.profil && run.profil.ameliorations && run.profil.ameliorations[code]) || 0; }

  function melanger(tab, rng) {
    var t = tab.slice();
    for (var i = t.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var x = t[i]; t[i] = t[j]; t[j] = x;
    }
    return t;
  }

  function choisir(tab, rng) { return tab[Math.floor(rng() * tab.length)]; }

  function horodatage(maintenant) {
    return (maintenant ? new Date(maintenant) : new Date()).toISOString();
  }

  // Equipe : 6 champions possedes au plus, seuls jouables
  var EQUIPE_MAX = 6;

  function journaliser(run, type, maintenant, donnees) {
    run.journal.push({ t: horodatage(maintenant), type: type, d: donnees || {} });
  }

  /* Mise au format actuel. Modifie l'objet recu et le rend.
     - tres ancien format (equipe + PC) : l'equipe reste l'equipe, le PC est relache ;
     - collection sans limite : les 6 premiers vivants (par date d'obtention) forment l'equipe, les autres sont relaches
       (liste dans run.migrationRelaches, a signaler au joueur). */
  function migrer(run) {
    if (run && run.fiches && !Array.isArray(run.collection)) {
      run.collection = (run.equipe || []).slice();
      run.relaches = (run.pc || []).slice();
      delete run.equipe;
      delete run.pc;
    }
    if (run && run.fiches && !Array.isArray(run.relaches)) {
      run.relaches = [];
      if (run.collection.length > EQUIPE_MAX) {
        var ordre = run.collection.slice().sort(function (a, b) {
          var fa = run.fiches[a] || {}, fb = run.fiches[b] || {};
          var sa = fa.origine === 'starter' ? 0 : 1, sb = fb.origine === 'starter' ? 0 : 1;
          return sa - sb || String(fa.captureLe || '').localeCompare(String(fb.captureLe || '')) || run.collection.indexOf(a) - run.collection.indexOf(b);
        });
        var gardes = ordre.slice(0, EQUIPE_MAX);
        var partis = ordre.slice(EQUIPE_MAX);
        run.collection = run.collection.filter(function (id) { return gardes.indexOf(id) !== -1; });
        run.relaches = partis;
        run.migrationRelaches = partis.slice();
        var dernier = run.journal && run.journal.length ? run.journal[run.journal.length - 1].t : null;
        partis.forEach(function (id) { run.journal.push({ t: dernier, type: 'relache', d: { id: id, migration: true } }); });
      }
    }
    if (run && run.fiches && !Array.isArray(run.rencontres)) {
      var vus = Object.keys(run.fiches).concat(run.cimetiere || [], run.relaches || []);
      (run.parties || []).forEach(function (p) {
        ['kills', 'assists', 'adversaires'].forEach(function (k) { (p[k] || []).forEach(function (x) { vus.push(typeof x === 'string' ? x : x && x.id); }); });
      });
      run.rencontres = [];
      vus.forEach(function (id) { if (id && run.rencontres.indexOf(id) === -1) run.rencontres.push(id); });
    }
    if (run && run.fiches && !run.archives) run.archives = {};
    if (run && run.fiches && run.remplacement === undefined) run.remplacement = null;
    if (run && run.fiches && !run.profil) run.profil = profilVide();
    if (run && run.fiches) {
      var enVie = Array.isArray(run.collection) ? run.collection : [];
      Object.keys(run.fiches).forEach(function (id) {
        var fi = run.fiches[id];
        if (fi && typeof fi.vies !== 'number') fi.vies = enVie.indexOf(id) !== -1 ? Math.max(1, stylesVivants(fi).length) : 0;
      });
    }
    // captures ratees : reconstruites depuis le journal (tentatives ratees), sinon vides
    if (run && run.fiches && !Array.isArray(run.ratees)) {
      run.ratees = [];
      (run.journal || []).forEach(function (e) {
        if (e && e.type === 'tentative' && e.d && e.d.id && !e.d.reussite) run.ratees.push({ id: e.d.id, partie: e.d.partie || null, pct: e.d.pct || 0, t: e.t || null });
      });
    }
    // coffres par type : les coffres gagnes avant les types deviennent des coffres de bois
    if (run && run.profil) {
      var cf = run.profil.coffres || (run.profil.coffres = { jour: '', ouvertsJour: 0, sansLegendaire: 0 });
      if (!cf.stock) {
        cf.stock = { bois: cf.gagnes || 0, metal: 0, or: 0, diamant: 0 };
        delete cf.gagnes;
      }
    }
    return run;
  }
  // Copie d'un etat de run sauvegarde, mise au format actuel
  function migrerRun(run) { return cloner(run); }

  function cloner(o) { return migrer(JSON.parse(JSON.stringify(o))); }

  /* --- Styles de build ----------------------------------------------------
     stylesDe(id) rend [{ style, poids }] (voir LoL.stylesDuChampion) ; le tirage est pondere. */

  function tirerPondere(options, rng) {
    var valides = (options || []).filter(function (o) { return o && o.style && o.poids > 0; });
    if (!valides.length) return null;
    var total = valides.reduce(function (s, o) { return s + o.poids; }, 0);
    var x = rng() * total;
    for (var i = 0; i < valides.length; i++) {
      x -= valides[i].poids;
      if (x < 0) return valides[i].style;
    }
    return valides[valides.length - 1].style;
  }

  function tirerStyle(id, r, rng, stylesDe) {
    if (!r.styleImpose || typeof stylesDe !== 'function') return null;
    return tirerPondere(stylesDe(id), rng);
  }

  // Styles debloques d'une fiche (dans l'ordre du deblocage)
  function stylesFiche(f) { return f ? (f.styles || (f.style ? [f.style] : [])) : []; }

  // Styles perdus en defaite (ils ne reviennent jamais)
  function stylesMorts(f) { return (f && f.stylesMorts) || []; }

  /* Vies : compteur separe des styles. 1 a l'obtention ; une defaite coute 1 vie ET le style joue ;
     le champion meurt quand il n'a plus de vie OU plus de style vivant. */
  function vies(f) { return f && typeof f.vies === 'number' ? f.vies : 0; }

  // Styles encore jouables
  function stylesVivants(f) {
    var morts = stylesMorts(f);
    return stylesFiche(f).filter(function (s) { return morts.indexOf(s) === -1; });
  }

  // Styles jamais obtenus pour ce champion : [{ style, poids }] (un style mort ne revient pas)
  function stylesRestants(run, id, stylesDe) {
    if (typeof stylesDe !== 'function') return [];
    var acquis = stylesFiche(run.fiches[id]);
    return (stylesDe(id) || []).filter(function (o) { return o && o.style && o.poids > 0 && acquis.indexOf(o.style) === -1; });
  }

  // Debloque un style de plus (tirage pondere parmi les restants) ; rend le code ou null
  // voulu : style impose a l'avance (Parchemin de reperage, Sceau), s'il fait partie des restants
  function debloquerStyle(run, id, r, rng, stylesDe, voulu) {
    if (!r.styleImpose) return null;
    var restants = stylesRestants(run, id, stylesDe);
    var s = voulu && restants.some(function (o) { return o.style === voulu; }) ? voulu : tirerPondere(restants, rng);
    if (!s) return null;
    var f = run.fiches[id];
    f.styles = stylesFiche(f).concat([s]);
    delete f.style;
    return s;
  }

  /* --- Starters --------------------------------------------------------- */

  // champions : [{ id, roles: ['top', ...] }] -> 3 propositions [{ id, role }] de roles differents
  function tirerStarters(champions, rng) {
    var pris = {};
    var propositions = [];
    var roles = melanger(ROLES, rng);
    for (var i = 0; i < roles.length && propositions.length < 3; i++) {
      var role = roles[i];
      var possibles = champions.filter(function (c) {
        return !pris[c.id] && c.roles && c.roles.indexOf(role) !== -1;
      });
      if (!possibles.length) continue;
      var c = choisir(possibles, rng);
      pris[c.id] = true;
      propositions.push({ id: c.id, role: role });
    }
    if (propositions.length < 3) throw new Error('Pas assez de champions pour tirer 3 starters.');
    return propositions;
  }

  function avecStyles(propositions, r, rng, stylesDe) {
    return propositions.map(function (p) { return { id: p.id, role: p.role, style: tirerStyle(p.id, r, rng, stylesDe) }; });
  }

  // profil : celui d'une autre run, pour reprendre le rang et le pseudo (l'argent, les objets... repartent de zero)
  function nouvelleRun(champions, reglages, rng, maintenant, stylesDe, profil) {
    var rn = normaliserReglages(reglages);
    var run = {
      profil: profilDepart(profil),
      format: 1,
      id: horodatage(maintenant),
      creeLe: horodatage(maintenant),
      statut: 'starter',          // starter -> en_cours -> perdue
      starter: { propositions: avecStyles(tirerStarters(champions, rng), rn, rng, stylesDe), relancesUtilisees: 0, choisi: null },
      collection: [],             // l'equipe : 6 champions vivants au plus, seuls jouables
      relaches: [],               // relaches (ni morts ni possedes) : capturables a nouveau, comme des nouveaux
      rencontres: [],             // champions croises en partie (bestiaire)
      archives: {},               // id -> anciennes fiches (relaches puis recaptures, rerolls) : historique
      remplacement: null,         // { id } : equipe a 7 apres une capture, le joueur choisit qui relacher
      cimetiere: [],              // champions morts (dans l'ordre des morts)
      fiches: {},                 // id -> { origine, captureLe, morts, victoires, defaites, styles }
      parties: [],                // parties terminees (y compris annulees)
      lp: { cumul: 0 },           // LP notes, pour information
      rangTexte: '',
      partieEnCours: null,
      captureEnAttente: null,     // apres une victoire : la ou les tentatives de capture a jouer
      jetRate: null,              // dernier jet rate (pour une Seconde chance)
      ratees: [],                 // captures ratees : { id, partie, pct, t }
      journal: []
    };
    journaliser(run, 'run_creee', maintenant, { propositions: run.starter.propositions });
    return run;
  }

  function relancesRestantes(run, reglages) {
    return Math.max(0, normaliserReglages(reglages).relancesStarter - run.starter.relancesUtilisees);
  }

  function relancerStarters(run, champions, reglages, rng, maintenant, stylesDe) {
    if (run.statut !== 'starter') throw new Error('Le starter est deja choisi.');
    if (relancesRestantes(run, reglages) <= 0) throw new Error('Aucune relance autorisee.');
    run = cloner(run);
    run.starter.propositions = avecStyles(tirerStarters(champions, rng), normaliserReglages(reglages), rng, stylesDe);
    run.starter.relancesUtilisees++;
    journaliser(run, 'starters_relances', maintenant, { propositions: run.starter.propositions });
    return run;
  }

  function choisirStarter(run, id, maintenant) {
    if (run.statut !== 'starter') throw new Error('Le starter est deja choisi.');
    var prop = run.starter.propositions.filter(function (p) { return p.id === id; })[0];
    if (!prop) throw new Error('Ce champion ne fait pas partie du tirage.');
    run = cloner(run);
    run.starter.choisi = id;
    run.statut = 'en_cours';
    run.collection.push(id);
    run.fiches[id] = { origine: 'starter', captureLe: horodatage(maintenant), capturePartie: 0, morts: 0, victoires: 0, defaites: 0, vies: 1, styles: prop.style ? [prop.style] : [] };
    journaliser(run, 'starter', maintenant, { id: id, role: prop.role, style: prop.style || null });
    return run;
  }

  /* --- Etat ------------------------------------------------------------- */

  function idDe(x) { return typeof x === 'string' ? x : x && x.id; }
  function noterRencontres(run, ids) {
    if (!Array.isArray(run.rencontres)) run.rencontres = [];
    ids.forEach(function (id) { if (id && run.rencontres.indexOf(id) === -1) run.rencontres.push(id); });
  }

  // Bestiaire : etat d'un champion du jeu dans la run
  // 'equipe' | 'mort' | 'relache' | 'rencontre' | 'inconnu'
  function etatBestiaire(run, id) {
    if (estVivant(run, id)) return 'equipe';
    if ((run.cimetiere || []).indexOf(id) !== -1) return 'mort';
    if ((run.relaches || []).indexOf(id) !== -1) return 'relache';
    if ((run.rencontres || []).indexOf(id) !== -1) return 'rencontre';
    return 'inconnu';
  }
  // ids : tous les champions du jeu -> { equipe, mort, relache, rencontre, inconnu, total }
  function compterBestiaire(run, ids) {
    var c = { equipe: 0, mort: 0, relache: 0, rencontre: 0, inconnu: 0, total: ids.length };
    ids.forEach(function (id) { c[etatBestiaire(run, id)]++; });
    return c;
  }

  function noterRatee(run, id, partie, pct, maintenant) {
    if (!Array.isArray(run.ratees)) run.ratees = [];
    run.ratees.push({ id: id, partie: partie || null, pct: pct || 0, t: horodatage(maintenant) });
  }
  /* Collection de la run, en trois groupes :
     obtenus = equipe + relaches ; morts = cimetiere ;
     rates = captures tentees et ratees, jamais obtenus (derniere tentative : partie, %, nombre d'essais) */
  function collectionRun(run) {
    var obtenus = (run.collection || []).concat((run.relaches || []).filter(function (id) { return (run.collection || []).indexOf(id) === -1; }));
    var morts = (run.cimetiere || []).slice();
    var jamais = function (id) { return !(run.fiches || {})[id] && !((run.archives || {})[id] || []).length && obtenus.indexOf(id) === -1 && morts.indexOf(id) === -1; };
    var parId = {}, rates = [];
    (run.ratees || []).forEach(function (x) {
      if (!x || !x.id || !jamais(x.id)) return;
      if (!parId[x.id]) { parId[x.id] = { id: x.id, partie: x.partie, pct: x.pct, essais: 0 }; rates.push(parId[x.id]); }
      var e = parId[x.id];
      e.essais++; e.partie = x.partie; e.pct = x.pct;
    });
    return { obtenus: obtenus, morts: morts, rates: rates };
  }

  // Equipe a 7 : on relache un membre ou le nouveau venu
  function equipeDebordee(run) {
    if (run.collection.length > EQUIPE_MAX) run.remplacement = { id: run.collection[run.collection.length - 1] };
  }
  function relacher(run, id, maintenant) {
    if (!run.remplacement) throw new Error('L\'equipe n\'est pas pleine : personne a relacher.');
    if (run.collection.indexOf(id) === -1) throw new Error('Ce champion ne fait pas partie de l\'equipe.');
    run = cloner(run);
    retirerDe(run.collection, id);
    if (run.relaches.indexOf(id) === -1) run.relaches.push(id);
    var nouveau = run.remplacement.id === id;
    run.remplacement = null;
    journaliser(run, 'relache', maintenant, { id: id, nouveau: nouveau });
    return run;
  }

  function vivants(run) { return Array.isArray(run.collection) ? run.collection : (run.equipe || []); }

  function estVivant(run, id) { return vivants(run).indexOf(id) !== -1; }

  // Parties qui comptent (les annulees ne comptent pas)
  function partiesComptees(run) {
    return run.parties.filter(function (p) { return p.resultat !== 'annulee'; }).length;
  }

  // Numero de la partie a jouer (ou en cours), hors parties annulees
  function numeroPartie(run) { return partiesComptees(run) + 1; }

  // { nom: 'garantie', numero, total } ou { nom: 'chance', numero, pctKill, pctAssist }
  function phase(run, reglages) {
    var r = normaliserReglages(reglages);
    var numero = numeroPartie(run);
    if (numero <= r.partiesGaranties) return { nom: 'garantie', numero: numero, total: r.partiesGaranties };
    return { nom: 'chance', numero: numero, pctKill: r.pctKill, pctAssist: r.pctAssist };
  }

  /* --- Fatigue -------------------------------------------------------------
     Parties d'affilee jouees avec ce champion (styles confondus), parties annulees ignorees. */
  function fatigue(run, id) {
    var n = 0;
    for (var i = run.parties.length - 1; i >= 0; i--) {
      var p = run.parties[i];
      if (p.resultat === 'annulee') continue;
      if (p.champion !== id) break;
      n++;
    }
    return n;
  }
  // Seuil effectif : reglage + 1 par niveau d'Endurance (0 = fatigue coupee)
  function seuilFatigue(run, reglages) {
    var r = normaliserReglages(reglages);
    return r.seuilFatigue > 0 ? r.seuilFatigue + niveau(run, 'endurance') : 0;
  }
  // Fatigue au seuil : le champion se repose une partie, sauf s'il est le seul vivant
  function estFatigue(run, id, reglages) {
    var s = seuilFatigue(run, reglages);
    return s > 0 && fatigue(run, id) >= s && vivants(run).length > 1;
  }
  // Au seuil mais seul vivant : la fatigue est ignoree
  function fatigueIgnoree(run, id, reglages) {
    var s = seuilFatigue(run, reglages);
    return s > 0 && fatigue(run, id) >= s && vivants(run).length <= 1;
  }

  /* --- Selection pour la prochaine partie (accueil et ecran Lancer) ----------------
     run.selection = { id, style }. Si elle n'est plus valable (mort, relache, fatigue),
     defaut : le dernier champion joue s'il est disponible, sinon le premier disponible. */
  function estDisponible(run, id, reglages) { return !!id && estVivant(run, id) && !estFatigue(run, id, reglages); }
  function dernierJoue(run) {
    for (var i = (run.parties || []).length - 1; i >= 0; i--) {
      if (run.parties[i].resultat !== 'annulee') return run.parties[i].champion;
    }
    return null;
  }
  function selectionLancer(run, reglages) {
    var r = normaliserReglages(reglages);
    var sel = run.selection || {};
    var id = estDisponible(run, sel.id, r) ? sel.id : null;
    var voulu = id ? sel.style : null;
    if (!id) { var d = dernierJoue(run); id = estDisponible(run, d, r) ? d : null; }
    if (!id) id = vivants(run).filter(function (x) { return estDisponible(run, x, r); })[0] || null;
    if (!id) return null;
    var fiche = (run.fiches && run.fiches[id]) || {};
    return { id: id, style: r.styleImpose ? styleParDefaut(fiche, voulu) : null };
  }
  function choisirSelection(run, id, style, reglages) {
    var r = normaliserReglages(reglages);
    if (!estVivant(run, id)) throw new Error('On ne choisit qu\'un champion vivant de l\'equipe.');
    if (estFatigue(run, id, r)) throw new Error(id + ' est fatigue : il doit se reposer une partie.');
    if (style && stylesVivants(run.fiches[id]).indexOf(style) === -1) throw new Error('Ce style n\'est plus jouable pour ce champion.');
    run = cloner(run);
    run.selection = { id: id, style: style || null };
    return run;
  }

  function retirerDe(liste, id) {
    var i = liste.indexOf(id);
    if (i !== -1) liste.splice(i, 1);
    return i !== -1;
  }

  /* --- Partie ------------------------------------------------------------ */

  function styleParDefaut(fiche, voulu) {
    var acquis = stylesVivants(fiche);
    if (voulu && acquis.indexOf(voulu) !== -1) return voulu;
    if (fiche.dernierStyle && acquis.indexOf(fiche.dernierStyle) !== -1) return fiche.dernierStyle;
    return acquis[0] || null;
  }

  // style : style debloque choisi par le joueur pour cette partie (sinon le dernier joue, sinon le premier)
  function commencerPartie(run, championId, reglages, rng, maintenant, source, stylesDe, style) {
    var r = normaliserReglages(reglages);
    if (run.statut !== 'en_cours') throw new Error('Aucune run en cours.');
    if (run.captureEnAttente) throw new Error('Joue d\'abord la tentative de capture de la partie precedente.');
    if (run.remplacement) throw new Error('Equipe pleine : choisis d\'abord qui relacher.');
    if (run.partieEnCours) throw new Error('Une partie est deja en cours.');
    if (!estVivant(run, championId)) throw new Error('On ne joue qu\'un champion vivant de la collection.');
    if (estFatigue(run, championId, r)) throw new Error(championId + ' est fatigue : il doit se reposer une partie.');
    run = cloner(run);
    var fenetre = null;
    if (r.fenetreActive) {
      var debut = Math.floor(rng() * (r.fenetreDebutMax * 60 + 1));
      fenetre = { debut: debut, duree: r.fenetreDuree * 60 };
    }
    run.partieEnCours = {
      champion: championId,
      numero: numeroPartie(run),
      debut: horodatage(maintenant),
      source: source || 'manuel',
      kills: [],          // { id, temps, source, cle }
      assists: [],        // { id, temps, source, cle }
      adversaires: [],    // champions adverses ajoutes a la main
      fenetre: fenetre,
      lpAvant: null,
      style: null,
      // style choisi avant la partie : verrouille, sauf Regard tactique / Oeil tactique
      styleChoisi: !!style,
      styleLibre: niveau(run, 'regard') > 0,
      effets: {}          // consommables utilises pour cette partie
    };
    run.jetRate = null;
    var fiche = run.fiches[championId] || (run.fiches[championId] = { morts: 0, victoires: 0, defaites: 0 });
    if (r.styleImpose) {
      // aucun style encore (reglage active en cours de run) : on en debloque un
      if (!stylesFiche(fiche).length) {
        var nouveau = debloquerStyle(run, championId, r, rng, stylesDe);
        if (nouveau) journaliser(run, 'style', maintenant, { id: championId, style: nouveau });
      }
      run.partieEnCours.style = styleParDefaut(fiche, style);
      if (run.partieEnCours.style) fiche.dernierStyle = run.partieEnCours.style;
    }
    journaliser(run, 'partie_debut', maintenant, { id: championId, numero: run.partieEnCours.numero, fenetre: fenetre, style: run.partieEnCours.style });
    return run;
  }

  // Le style peut-il encore changer ? (partie lancee par le jeu sans choix, ou Regard / Oeil tactique)
  function styleModifiable(partie) { return !!partie && (!partie.styleChoisi || !!partie.styleLibre); }

  // Choix du style joue pendant la partie, parmi les styles vivants
  function choisirStylePartie(run, style, maintenant) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    if (!styleModifiable(run.partieEnCours)) throw new Error('Style verrouille pour cette partie : il se choisit avant de lancer.');
    var fiche = run.fiches[run.partieEnCours.champion];
    if (stylesVivants(fiche).indexOf(style) === -1) throw new Error('Ce style n\'est pas jouable : pas debloque ou deja perdu.');
    run = cloner(run);
    run.partieEnCours.style = style;
    if (!run.partieEnCours.styleLibre) run.partieEnCours.styleChoisi = true;
    run.fiches[run.partieEnCours.champion].dernierStyle = style;
    journaliser(run, 'style_partie', maintenant, { id: run.partieEnCours.champion, style: style });
    return run;
  }

  /* action : { id, temps (secondes de jeu ou null), source: 'auto' | 'manuel', cle (unique pour l'auto) }
     type : 'kills' ou 'assists' */
  function ajouterAction(run, type, action) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    if (type !== 'kills' && type !== 'assists') throw new Error('Type inconnu.');
    run = cloner(run);
    var p = run.partieEnCours;
    if (!p.assists) p.assists = [];
    var a = { id: action.id, temps: typeof action.temps === 'number' ? action.temps : null, source: action.source || 'manuel' };
    if (action.cle != null) {
      a.cle = String(action.cle);
      if (p[type].some(function (x) { return x.cle === a.cle; })) return run;
    }
    p[type].push(a);
    return run;
  }
  function ajouterKill(run, kill) { return ajouterAction(run, 'kills', kill); }
  function ajouterAssist(run, assist) { return ajouterAction(run, 'assists', assist); }

  // Retire le dernier kill (ou assist) note sur ce champion : correction a la main
  function retirerAction(run, type, id) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    run = cloner(run);
    var liste = run.partieEnCours[type] || [];
    for (var i = liste.length - 1; i >= 0; i--) {
      if (liste[i].id === id) { liste.splice(i, 1); break; }
    }
    return run;
  }

  // Ajoute un adversaire a la liste de saisie manuelle
  function ajouterAdversaire(run, id) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    run = cloner(run);
    var p = run.partieEnCours;
    if (!p.adversaires) p.adversaires = [];
    if (p.adversaires.indexOf(id) === -1) p.adversaires.push(id);
    return run;
  }

  function dansFenetre(fenetre, temps) {
    if (!fenetre || temps == null) return true; // saisi a la main : compte toujours
    return temps >= fenetre.debut && temps <= fenetre.debut + fenetre.duree;
  }

  // { id: { kills, assists } } en ne gardant que ce qui est dans la fenetre (si elle est active)
  function comptesParChampion(partie) {
    var c = {};
    function compter(liste, champ) {
      (liste || []).forEach(function (a) {
        if (!dansFenetre(partie.fenetre, a.temps)) return;
        if (!c[a.id]) c[a.id] = { kills: 0, assists: 0 };
        c[a.id][champ]++;
      });
    }
    compter(partie.kills, 'kills');
    compter(partie.assists, 'assists');
    return c;
  }

  // Champions differents tues (dans la fenetre)
  /* Premier kill de la partie : le kill (API live) au plus petit temps de jeu. Les kills saisis a la main
     n'ont pas de temps : null si aucun kill n'est date (l'interface demande alors lequel etait le premier). */
  function premierKill(partie) {
    var meilleur = null;
    (partie.kills || []).forEach(function (k) {
      var t = Number(k.temps);
      if (k.temps == null || !isFinite(t)) return;
      if (!meilleur || t < meilleur.t) meilleur = { id: k.id, t: t };
    });
    return meilleur ? meilleur.id : null;
  }

  function killsComptes(partie) {
    var c = comptesParChampion(partie);
    var vus = {}, sortie = [];
    (partie.kills || []).forEach(function (k) {
      if (!vus[k.id] && c[k.id] && c[k.id].kills > 0) { vus[k.id] = true; sortie.push(k.id); }
    });
    return sortie;
  }

  /* Un champion deja obtenu (vivant ou au cimetiere) reste capturable tant qu'il a un style jamais obtenu.
     Styles non imposes : un vivant n'est jamais capturable, un mort revient entier. */
  function estCapturable(run, id, r, stylesDe) {
    var auCimetiere = run.cimetiere.indexOf(id) !== -1;
    if (auCimetiere && !r.recaptureMorts) return false;
    if (!estVivant(run, id) && !auCimetiere) return true;
    if (!r.styleImpose) return auCimetiere;
    // vivant : toujours capturable (+1 vie, +1 style s'il en reste) ; mort : seulement s'il reste un style a obtenir
    if (!auCimetiere) return true;
    return stylesRestants(run, id, stylesDe).length > 0;
  }

  function candidatsCapture(run, ids, reglages, stylesDe) {
    var r = normaliserReglages(reglages);
    return ids.filter(function (id) { return estCapturable(run, id, r, stylesDe); });
  }

  function pourcentage(kills, assists, r) {
    return Math.min(100, kills * r.pctKill + assists * r.pctAssist);
  }

  /* Chances effectives d'une partie : reglages + ameliorations (Lame affutee, Lien d'equipe)
     + consommables de la partie (Encens, Ruban, Appat). */
  function chancesCapture(run, partie, reglages) {
    var r = normaliserReglages(reglages);
    var e = (partie && partie.effets) || {};
    return {
      pctKill: r.pctKill + 2 * niveau(run, 'lame') + (e.encens ? 2 : 0),
      pctAssist: r.pctAssist + niveau(run, 'lien') + (e.ruban ? 1 : 0),
      appat: e.appat || null
    };
  }

  /* Cartes de capture d'une partie : [{ id, kills, assists, pct, genre }]
     - parties garanties : seuls les champions TUES, 100 % ;
     - ensuite : kills ou assists, % = kills x pctKill + assists x pctAssist, plafond 100. */
  function optionsCapture(run, partie, numero, reglages, stylesDe) {
    var r = normaliserReglages(reglages);
    var garantie = numero <= r.partiesGaranties;
    var ch = chancesCapture(run, partie, r);
    var c = comptesParChampion(partie);
    var ordre = [];
    (partie.kills || []).concat(partie.assists || []).forEach(function (a) { if (ordre.indexOf(a.id) === -1) ordre.push(a.id); });
    return ordre.filter(function (id) {
      var x = c[id];
      if (!x || id === partie.champion) return false;
      if (garantie ? x.kills < 1 : x.kills + x.assists < 1) return false;
      return estCapturable(run, id, r, stylesDe);
    }).map(function (id) {
      var x = c[id];
      var pct = 100;
      if (!garantie) {
        pct = x.kills * ch.pctKill + x.assists * ch.pctAssist;
        if (ch.appat && ch.appat.id === id) pct += ch.appat.bonus;
        pct = Math.min(100, pct);
      }
      var genre = estVivant(run, id) ? 'style' : (run.cimetiere.indexOf(id) !== -1 ? 'revenant' : 'nouveau');
      return { id: id, kills: x.kills, assists: x.assists, pct: pct, genre: genre };
    }).filter(function (o) { return o.pct > 0; });
  }

  /* Trois cas : nouveau champion (1 vie, 1 style), champion deja vivant (+1 vie, +1 style s'il en reste),
     champion mort qui revient (1 vie, ses styles vivants + 1 nouveau). */
  function capturer(run, id, r, maintenant, partieNum, rng, stylesDe, voulu) {
    var vivant = estVivant(run, id);
    if (!vivant && retirerDe(run.relaches || [], id) && run.fiches[id]) {
      (run.archives[id] = run.archives[id] || []).push(run.fiches[id]);
      delete run.fiches[id];
    }
    var nouveau = !run.fiches[id];
    var revenant = !vivant && retirerDe(run.cimetiere, id);
    if (!vivant) run.collection.push(id);
    var f = run.fiches[id] || { morts: 0, victoires: 0, defaites: 0, styles: [] };
    run.fiches[id] = f;
    if (!vivant) { f.origine = 'capture'; f.captureLe = horodatage(maintenant); f.capturePartie = partieNum; f.victoiresCycle = 0; }
    f.captures = (f.captures || 1) + (nouveau ? 0 : 1);
    f.vies = vivant ? vies(f) + 1 : 1;
    var style = debloquerStyle(run, id, r, rng, stylesDe, voulu);
    var genre = nouveau ? 'nouveau' : (vivant ? 'style' : 'revenant');
    journaliser(run, 'capture', maintenant, { id: id, genre: genre, revenant: revenant, partie: partieNum, style: style, vies: f.vies });
    noterRencontres(run, [id]);
    if (!vivant) equipeDebordee(run);
    return { type: 'capture', genre: genre, id: id, revenant: revenant, style: style, vies: f.vies, remplacement: !!run.remplacement, styles: stylesFiche(f).slice(), vivants: stylesVivants(f), morts: stylesMorts(f).slice() };
  }

  // Scores de fin de partie : { kills, deaths, assists, cs, vision }, entiers positifs
  function normaliserScores(s) {
    if (!s) return null;
    function n(v) { v = Math.round(Number(v)); return isFinite(v) && v > 0 ? Math.min(v, 99999) : 0; }
    return { kills: n(s.kills), deaths: n(s.deaths), assists: n(s.assists), cs: n(s.cs), vision: n(s.vision) };
  }

  /* issue : { resultat: 'victoire' | 'defaite', lp (information, facultatif), scores (K/D/A, CS, vision),
              talisman: true pour que la defaite ne tue pas le style (l'objet est retire par l'economie) }
     Victoire : prepare la ou les tentatives de capture (run.captureEnAttente), a jouer avec tenterCapture.
     Rend { run, evenements } pour l'interface. */
  function terminerPartie(run, issue, reglages, rng, maintenant, stylesDe) {
    var r = normaliserReglages(reglages);
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    if (issue.resultat !== 'victoire' && issue.resultat !== 'defaite') throw new Error('Resultat inconnu.');
    run = cloner(run);
    var p = run.partieEnCours;
    var numero = numeroPartie(run);
    var ph = phase(run, r);
    var lp = (typeof issue.lp === 'number' && isFinite(issue.lp)) ? Math.round(issue.lp) : null;
    var evenements = [];
    var fiche = run.fiches[p.champion] || (run.fiches[p.champion] = { morts: 0, victoires: 0, defaites: 0, vies: 1 });
    var comptes = comptesParChampion(p);
    var scores = normaliserScores(issue.scores);
    var enregistrement = {
      numero: numero, champion: p.champion, style: p.style || null, resultat: issue.resultat, phase: ph.nom,
      comptes: comptes, kills: killsComptes(p), fenetre: p.fenetre, lp: lp, scores: scores, effets: p.effets || {},
      debut: p.debut, fin: horodatage(maintenant), capture: null, mort: false
    };
    fiche.parties = (fiche.parties || 0) + 1;
    if (scores) { fiche.kills = (fiche.kills || 0) + scores.kills; fiche.assists = (fiche.assists || 0) + scores.assists; }
    journaliser(run, 'partie_fin', maintenant, {
      numero: numero, id: p.champion, resultat: issue.resultat, comptes: comptes, lp: lp, style: p.style || null
    });
    if (lp !== null) {
      run.lp.cumul += lp;
      journaliser(run, 'lp', maintenant, { delta: lp, cumul: run.lp.cumul });
    }

    // Defaite : le style joue est perdu ; le champion ne meurt qu'avec son dernier style vivant
    var vivantsAvant = stylesVivants(fiche);
    if (issue.resultat === 'defaite' && issue.talisman) {
      fiche.defaites++;
      enregistrement.talisman = true;
      journaliser(run, 'talisman', maintenant, { id: p.champion, style: p.style || null, partie: numero });
      evenements.push({ type: 'talisman', id: p.champion, style: p.style || null });
    } else if (issue.resultat === 'defaite' && p.style && vivantsAvant.indexOf(p.style) !== -1) {
      fiche.stylesMorts = stylesMorts(fiche).concat([p.style]);
      if (fiche.dernierStyle === p.style) delete fiche.dernierStyle;
      enregistrement.styleMort = p.style;
    }
    // ... et coute 1 vie. Mort quand il n'a plus de vie OU plus de style vivant.
    var sansVie = false, sansStyle = false;
    if (issue.resultat === 'defaite' && !issue.talisman) {
      fiche.defaites++;
      fiche.vies = Math.max(0, vies(fiche) - 1);
      enregistrement.vies = fiche.vies;
      sansVie = fiche.vies <= 0;
      sansStyle = stylesFiche(fiche).length > 0 && stylesVivants(fiche).length === 0;
    }
    if (issue.resultat === 'defaite' && !issue.talisman && !sansVie && !sansStyle) {
      journaliser(run, 'style_perdu', maintenant, { id: p.champion, style: enregistrement.styleMort || null, partie: numero, restants: stylesVivants(fiche), vies: fiche.vies });
      evenements.push({ type: 'style_perdu', id: p.champion, style: enregistrement.styleMort || null, vivants: stylesVivants(fiche), vies: fiche.vies });
    } else if (issue.resultat === 'defaite' && !issue.talisman) {
      fiche.morts++;
      retirerDe(run.collection, p.champion);
      run.cimetiere.push(p.champion);
      enregistrement.mort = true;
      var cause = sansVie ? 'vies' : 'styles';
      journaliser(run, 'mort', maintenant, { id: p.champion, partie: numero, style: enregistrement.styleMort || null, cause: cause });
      evenements.push({ type: 'mort', id: p.champion, style: enregistrement.styleMort || null, cause: cause });
    } else if (issue.resultat === 'victoire') {
      fiche.victoires++;
      fiche.victoiresCycle = (fiche.victoiresCycle || 0) + 1;
      var options = optionsCapture(run, p, numero, r, stylesDe);
      if (options.length) {
        // Double filet (amelioration) : deux tentatives apres chaque victoire
        var restantes = niveau(run, 'filet') > 0 ? 2 : 1;
        var premier = premierKill(p);
        enregistrement.premierKill = premier;
        run.captureEnAttente = { partie: numero, garantie: ph.nom === 'garantie', options: options, restantes: restantes, faites: 0, apercu: null, sceau: false, premierKill: premier, masterball: null };
        evenements.push({ type: 'choix_capture', partie: numero, garantie: ph.nom === 'garantie', options: options, restantes: restantes, premierKill: premier });
      } else {
        var raison = Object.keys(comptes).length ? 'deja_pris' : 'aucun_kill';
        if (ph.nom === 'garantie' && !enregistrement.kills.length) raison = 'aucun_kill';
        journaliser(run, 'sans_capture', maintenant, { raison: raison, partie: numero, garantie: ph.nom === 'garantie' });
        evenements.push({ type: 'sans_capture', raison: raison, garantie: ph.nom === 'garantie' });
      }
    }

    noterRencontres(run, [p.champion].concat(p.adversaires || [], (p.kills || []).map(idDe), (p.assists || []).map(idDe)));
    run.parties.push(enregistrement);
    run.partieEnCours = null;

    // Fatigue : au seuil, le champion doit se reposer une partie (ignore s'il est le seul vivant)
    var seuil = seuilFatigue(run, r);
    if (estVivant(run, p.champion) && seuil > 0 && fatigue(run, p.champion) === seuil) {
      var seul = vivants(run).length <= 1;
      journaliser(run, 'fatigue', maintenant, { id: p.champion, seul: seul });
      evenements.push({ type: 'fatigue', id: p.champion, seul: seul });
    }

    if (!vivants(run).length) {
      run.statut = 'perdue';
      journaliser(run, 'fin_run', maintenant, { parties: partiesComptees(run) });
      evenements.push({ type: 'fin_run' });
    }
    return { run: run, evenements: evenements };
  }

  // Style que debloquerait une capture reussie : apercu du Parchemin, ou choix du Sceau
  function styleVoulu(attente, id, choix) {
    if (attente.sceau && choix) return choix;
    return attente.apercu && attente.apercu[id] !== undefined ? attente.apercu[id] : null;
  }

  function enregistrerTentative(run, partieNum, t) {
    var enr = run.parties.filter(function (p) { return p.numero === partieNum && p.resultat === 'victoire'; }).pop();
    if (!enr) return;
    enr.captures = (enr.captures || []).concat([t]);
    enr.capture = t;
  }

  /* Une tentative : le joueur a choisi une carte, le jet se joue (1 a 100, reussi si jet <= %).
     choix : style choisi avec un Sceau (recapture seulement).
     Apres une reussite, la carte de ce champion disparait ; s'il reste des tentatives, l'ecran reste ouvert.
     Rend { run, resultat: { reussite, id, pct, jet, capture (evenement), restantes } } */
  function tenterCapture(run, id, reglages, rng, maintenant, stylesDe, choix) {
    var r = normaliserReglages(reglages);
    var attente = run.captureEnAttente;
    if (!attente) throw new Error('Aucune capture a tenter.');
    var option = attente.options.filter(function (o) { return o.id === id; })[0];
    if (!option) throw new Error('Ce champion ne fait pas partie des cartes de capture.');
    if (run.remplacement) throw new Error('Equipe pleine : choisis d\'abord qui relacher.');
    run = cloner(run);
    attente = run.captureEnAttente;
    var jet = Math.floor(rng() * 100) + 1; // 1 a 100
    var reussite = jet <= option.pct;
    var voulu = styleVoulu(attente, id, choix);
    var resultat = { reussite: reussite, id: id, pct: option.pct, jet: jet, capture: null, restantes: 0 };
    journaliser(run, 'tentative', maintenant, { id: id, pct: option.pct, jet: jet, reussite: reussite, partie: attente.partie });
    if (!reussite) noterRatee(run, id, attente.partie, option.pct, maintenant);
    if (reussite) resultat.capture = capturer(run, id, r, maintenant, attente.partie, rng, stylesDe, voulu);
    enregistrerTentative(run, attente.partie, { id: id, pct: option.pct, jet: jet, reussite: reussite });
    attente.faites = (attente.faites || 0) + 1;
    attente.restantes = Math.max(0, (attente.restantes || 1) - 1);
    if (reussite) attente.options = attente.options.filter(function (o) { return o.id !== id && estCapturable(run, o.id, r, stylesDe); });
    run.jetRate = reussite ? null : { id: id, pct: option.pct, genre: option.genre, partie: attente.partie, voulu: voulu };
    if (!attente.restantes || !attente.options.length) run.captureEnAttente = null;
    resultat.restantes = run.captureEnAttente ? run.captureEnAttente.restantes : 0;
    return { run: run, resultat: resultat };
  }

  // Le joueur renonce aux tentatives qui restent
  function renoncerCapture(run, maintenant) {
    if (!run.captureEnAttente) throw new Error('Aucune capture a tenter.');
    run = cloner(run);
    journaliser(run, 'renonce', maintenant, { partie: run.captureEnAttente.partie });
    run.captureEnAttente = null;
    run.jetRate = null;
    return run;
  }

  /* --- Effets des consommables sur les regles (l'objet est retire par l'economie) --- */

  // Parchemin de reperage : chaque carte montre le style que sa capture debloquerait
  function revelerStyles(run, reglages, rng, stylesDe) {
    var r = normaliserReglages(reglages);
    if (!run.captureEnAttente) throw new Error('Le Parchemin se lit sur l\'ecran de capture.');
    if (!r.styleImpose) throw new Error('Les styles de build sont coupes dans les parametres.');
    run = cloner(run);
    var a = run.captureEnAttente;
    a.apercu = a.apercu || {};
    a.options.forEach(function (o) {
      if (a.apercu[o.id] === undefined) a.apercu[o.id] = tirerPondere(stylesRestants(run, o.id, stylesDe), rng);
    });
    return run;
  }

  // Sceau : pour une recapture (style ou retour du cimetiere), le joueur choisit le style debloque
  function activerSceau(run) {
    if (!run.captureEnAttente) throw new Error('Le Sceau s\'utilise sur l\'ecran de capture.');
    run = cloner(run);
    run.captureEnAttente.sceau = true;
    return run;
  }

  /* Masterball : la carte du champion du premier kill passe a 100 %.
     Premier kill connu (API live) : seul ce champion est accepte. Inconnu (saisie a la main) : le joueur
     dit lequel c'etait, parmi les cartes ou il a au moins un kill. */
  function cibleMasterball(a, id) {
    if (!a || a.masterball) return null;
    var o = a.options.filter(function (x) { return x.id === id; })[0];
    if (!o || o.pct >= 100 || !(o.kills > 0)) return null;
    if (a.premierKill && a.premierKill !== id) return null;
    return o;
  }
  function masterballUtile(run) {
    var a = run.captureEnAttente;
    if (!a || a.masterball) return false;
    if (a.premierKill) return !!cibleMasterball(a, a.premierKill);
    return a.options.some(function (o) { return !!cibleMasterball(a, o.id); });
  }
  function appliquerMasterball(run, id) {
    var a = run.captureEnAttente;
    if (!a) throw new Error('La Masterball s\'utilise sur l\'ecran de capture.');
    if (a.masterball) throw new Error('Masterball deja utilisee sur cette partie.');
    id = id || a.premierKill;
    if (a.premierKill && id !== a.premierKill) throw new Error('La Masterball ne vise que le champion de ton premier kill.');
    if (!cibleMasterball(a, id)) throw new Error('Cette carte n\'a pas besoin de la Masterball.');
    run = cloner(run);
    a = run.captureEnAttente;
    a.options.forEach(function (o) { if (o.id === id) o.pct = 100; });
    a.masterball = id;
    return run;
  }

  /* --- Reroll par region ---------------------------------------------------
     Apres REROLL_VICTOIRES victoires depuis la capture (ou le dernier reroll), un champion vivant peut etre
     echange contre un autre champion de la meme region, tire au hasard. regionDe(id) -> code ou null ;
     champions : identifiants connus. */
  var REROLL_VICTOIRES = 3;

  function candidatsReroll(run, id, regionDe, champions) {
    var region = regionDe(id);
    if (!region) return [];
    return (champions || []).filter(function (c) {
      return c !== id && regionDe(c) === region && !estVivant(run, c);
    });
  }

  // -> { possible, raison: null | 'mort' | 'partie' | 'victoires' | 'region' | 'candidats', manque, region }
  function etatReroll(run, id, regionDe, champions) {
    var f = run.fiches[id] || {};
    var res = { possible: false, raison: null, manque: 0, region: regionDe(id) || null };
    if (run.statut !== 'en_cours' || !estVivant(run, id)) { res.raison = 'mort'; return res; }
    if (run.partieEnCours || run.captureEnAttente) { res.raison = 'partie'; return res; }
    var v = f.victoiresCycle || 0;
    if (v < REROLL_VICTOIRES) { res.raison = 'victoires'; res.manque = REROLL_VICTOIRES - v; return res; }
    if (!res.region) { res.raison = 'region'; return res; }
    if (!candidatsReroll(run, id, regionDe, champions).length) { res.raison = 'candidats'; return res; }
    res.possible = true;
    return res;
  }

  /* Palier de 3 victoires, option b : un style jamais obtenu (tirage pondere, comme une recapture),
     donc une vie de plus. Consomme le palier comme le reroll. */
  function etatNouveauStyle(run, id, reglages, stylesDe) {
    var f = run.fiches[id] || {};
    var res = { possible: false, raison: null, manque: 0 };
    if (run.statut !== 'en_cours' || !estVivant(run, id)) { res.raison = 'mort'; return res; }
    if (run.partieEnCours || run.captureEnAttente) { res.raison = 'partie'; return res; }
    var v = f.victoiresCycle || 0;
    if (v < REROLL_VICTOIRES) { res.raison = 'victoires'; res.manque = REROLL_VICTOIRES - v; return res; }
    if (!normaliserReglages(reglages).styleImpose) { res.raison = 'sans_styles'; return res; }
    if (!stylesRestants(run, id, stylesDe).length) { res.raison = 'aucun_style'; return res; }
    res.possible = true;
    return res;
  }
  function nouveauStylePalier(run, id, reglages, rng, maintenant, stylesDe) {
    if (!etatNouveauStyle(run, id, reglages, stylesDe).possible) throw new Error('Pas de nouveau style possible pour ce champion.');
    var r = normaliserReglages(reglages);
    run = cloner(run);
    var style = debloquerStyle(run, id, r, rng, stylesDe, null);
    run.fiches[id].victoiresCycle = 0;
    journaliser(run, 'palier_style', maintenant, { id: id, style: style, victoires: REROLL_VICTOIRES });
    return { run: run, style: style };
  }

  /* L'ancien champion quitte la collection (ni mort ni au cimetiere : il redevient capturable comme un nouveau).
     Le nouveau arrive avec une fiche neuve : un style tire, statistiques a zero. */
  function reroll(run, id, reglages, rng, maintenant, regionDe, champions, stylesDe, nomRegion) {
    var etat = etatReroll(run, id, regionDe, champions);
    if (!etat.possible) throw new Error('Reroll impossible pour ce champion.');
    var r = normaliserReglages(reglages);
    run = cloner(run);
    var nouveau = choisir(candidatsReroll(run, id, regionDe, champions), rng);
    var idx = run.collection.indexOf(id);
    run.collection.splice(idx, 1, nouveau);
    retirerDe(run.cimetiere, nouveau);
    retirerDe(run.relaches, nouveau);
    if (run.fiches[nouveau]) (run.archives[nouveau] = run.archives[nouveau] || []).push(run.fiches[nouveau]);
    (run.archives[id] = run.archives[id] || []).push(run.fiches[id]);
    delete run.fiches[id];
    if (run.relaches.indexOf(id) === -1) run.relaches.push(id);
    noterRencontres(run, [nouveau]);
    run.fiches[nouveau] = { origine: 'reroll', rerollDe: id, captureLe: horodatage(maintenant), capturePartie: numeroPartie(run) - 1,
      morts: 0, victoires: 0, defaites: 0, victoiresCycle: 0, vies: 1, styles: [] };
    var style = debloquerStyle(run, nouveau, r, rng, stylesDe, null);
    journaliser(run, 'reroll', maintenant, { ancien: id, nouveau: nouveau, region: nomRegion ? nomRegion(etat.region) : etat.region, style: style });
    return { run: run, nouveau: nouveau, style: style };
  }

  // Filet double : une tentative de plus pour cette partie
  function ajouterTentative(run) {
    var a = run.captureEnAttente;
    if (!a) throw new Error('Le Filet double s\'utilise sur l\'ecran de capture.');
    if ((a.restantes || 1) >= 2) throw new Error('Tu as deja deux tentatives.');
    run = cloner(run);
    run.captureEnAttente.restantes = 2;
    return run;
  }

  // Seconde chance : relance le dernier jet rate, sur le meme champion, au meme pourcentage
  function relancerJet(run, reglages, rng, maintenant, stylesDe) {
    var r = normaliserReglages(reglages);
    var d = run.jetRate;
    if (!d) throw new Error('Aucun jet rate a relancer.');
    if (run.remplacement) throw new Error('Equipe pleine : choisis d\'abord qui relacher.');
    run = cloner(run);
    var jet = Math.floor(rng() * 100) + 1;
    var reussite = jet <= d.pct;
    var resultat = { reussite: reussite, id: d.id, pct: d.pct, jet: jet, capture: null, relance: true, restantes: 0 };
    journaliser(run, 'tentative', maintenant, { id: d.id, pct: d.pct, jet: jet, reussite: reussite, partie: d.partie, relance: true });
    if (reussite && !estCapturable(run, d.id, r, stylesDe)) reussite = false;
    resultat.reussite = reussite;
    if (!reussite) noterRatee(run, d.id, d.partie, d.pct, maintenant);
    if (reussite) resultat.capture = capturer(run, d.id, r, maintenant, d.partie, rng, stylesDe, d.voulu);
    enregistrerTentative(run, d.partie, { id: d.id, pct: d.pct, jet: jet, reussite: reussite, relance: true });
    if (reussite && run.captureEnAttente) {
      run.captureEnAttente.options = run.captureEnAttente.options.filter(function (o) { return o.id !== d.id && estCapturable(run, o.id, r, stylesDe); });
      if (!run.captureEnAttente.options.length) run.captureEnAttente = null;
    }
    run.jetRate = null;
    resultat.restantes = run.captureEnAttente ? run.captureEnAttente.restantes : 0;
    return { run: run, resultat: resultat };
  }

  // Effets poses au lancement d'une partie : encens, ruban, bourse, oeil, appat { id, bonus }, contrat { pari }
  function poserEffet(run, effet, valeur) {
    var p = run.partieEnCours;
    if (!p) throw new Error('Cet objet s\'utilise pendant une partie.');
    var e = p.effets || {};
    if (e[effet]) throw new Error('Deja actif pour cette partie.');
    if (effet === 'oeil' && p.styleLibre) throw new Error('Tu choisis deja ton style pendant la partie.');
    if (effet === 'appat' && (!valeur || !valeur.id)) throw new Error('Designe le champion a attirer.');
    if (effet === 'appat' && valeur.id === p.champion) throw new Error('C\'est ton propre champion.');
    if (effet === 'contrat' && (!valeur || (valeur.pari !== 'zero_mort' && valeur.pari !== 'dix_kills'))) throw new Error('Choisis le pari du contrat.');
    run = cloner(run);
    p = run.partieEnCours;
    p.effets = p.effets || {};
    p.effets[effet] = valeur === undefined ? true : valeur;
    if (effet === 'oeil') p.styleLibre = true;
    return run;
  }

  /* Rappel : un style mort revit ; si le champion etait au cimetiere, il revient avec ce style.
     Peut sauver une run perdue. */
  function rappelerStyle(run, id, style, maintenant) {
    var f = run.fiches[id];
    if (!f || stylesMorts(f).indexOf(style) === -1) throw new Error('Ce style n\'est pas mort.');
    if (run.remplacement) throw new Error('Equipe pleine : choisis d\'abord qui relacher.');
    if (!estVivant(run, id) && run.cimetiere.indexOf(id) === -1) throw new Error('Rappel : seulement pour l\'equipe ou le cimetiere.');
    run = cloner(run);
    f = run.fiches[id];
    f.stylesMorts = stylesMorts(f).filter(function (s) { return s !== style; });
    var revient = retirerDe(run.cimetiere, id);
    f.vies = revient ? 1 : vies(f) + 1;
    if (revient) { run.collection.push(id); equipeDebordee(run); }
    if (run.statut === 'perdue' && run.collection.length) run.statut = 'en_cours';
    journaliser(run, 'rappel', maintenant, { id: id, style: style, revient: revient });
    return run;
  }

  // Pilule de talent : un style vivant est remplace par un style jamais obtenu (tirage pondere)
  function changerStyleFiche(run, id, ancien, rng, maintenant, stylesDe) {
    var f = run.fiches[id];
    if (!estVivant(run, id) || stylesVivants(f).indexOf(ancien) === -1) throw new Error('Ce style n\'est pas un style vivant de ce champion.');
    if (run.partieEnCours && run.partieEnCours.champion === id) throw new Error('Pas pendant une partie avec ce champion.');
    var restants = stylesRestants(run, id, stylesDe);
    if (!restants.length) throw new Error('Plus aucun style a obtenir pour ce champion.');
    run = cloner(run);
    f = run.fiches[id];
    var nouveau = tirerPondere(restants, rng);
    f.styles = stylesFiche(f).map(function (s) { return s === ancien ? nouveau : s; });
    if (f.dernierStyle === ancien) f.dernierStyle = nouveau;
    journaliser(run, 'pilule', maintenant, { id: id, ancien: ancien, nouveau: nouveau });
    return { run: run, nouveau: nouveau };
  }

  // Abandon : la run s'arrete et passe dans l'historique (son profil reste dans la run, en lecture seule)
  function abandonnerRun(run, maintenant) {
    if (run.statut === 'perdue') return run;
    run = cloner(run);
    run.statut = 'perdue';
    run.abandon = true;
    run.partieEnCours = null;
    run.captureEnAttente = null;
    journaliser(run, 'abandon', maintenant, { parties: partiesComptees(run) });
    return run;
  }

  function annulerPartie(run, raison, maintenant) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    run = cloner(run);
    var p = run.partieEnCours;
    run.parties.push({
      numero: null, champion: p.champion, resultat: 'annulee', raison: raison || '',
      kills: [], lp: null, debut: p.debut, fin: horodatage(maintenant), capture: null, mort: false
    });
    run.partieEnCours = null;
    journaliser(run, 'partie_annulee', maintenant, { id: p.champion, raison: raison || '' });
    return run;
  }

  // Champion banni a la selection : la partie est annulee (ne compte ni dans les numeros ni dans la fatigue)
  function bannirChampion(run, maintenant) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    var id = run.partieEnCours.champion;
    run = annulerPartie(run, 'banni', maintenant);
    run.journal.pop(); // une seule ligne de journal : celle du ban
    journaliser(run, 'ban', maintenant, { id: id });
    return run;
  }

  function changerChampionPartie(run, id, maintenant, reglages) {
    if (!run.partieEnCours) throw new Error('Aucune partie en cours.');
    if (!estVivant(run, id)) throw new Error('On ne joue qu\'un champion vivant de la collection.');
    if (estFatigue(run, id, reglages)) throw new Error(id + ' est fatigue : il doit se reposer une partie.');
    run = cloner(run);
    run.partieEnCours.champion = id;
    if (run.partieEnCours.style !== undefined) {
      var f = run.fiches[id] || {};
      run.partieEnCours.style = styleParDefaut(f, null);
    }
    journaliser(run, 'partie_champion', maintenant, { id: id, style: run.partieEnCours.style || null });
    return run;
  }

  function noterRang(run, texte, maintenant) {
    run = cloner(run);
    run.rangTexte = String(texte || '').slice(0, 60);
    journaliser(run, 'rang', maintenant, { texte: run.rangTexte });
    return run;
  }

  /* --- Journal en clair --------------------------------------------------- */
  var MATIERE_COFFRE = { bois: 'de bois', metal: 'de metal', or: 'd\'or', diamant: 'de diamant' };

  function texteJournal(e, nom, libelleStyle) {
    function lib(code) { return libelleStyle ? libelleStyle(code) : code; }
    function st(code) { return code ? ', style ' + lib(code) : ''; }
    var d = e.d || {};
    function n(id) { return nom ? nom(id) : id; }
    function bilan(comptes) {
      var ids = Object.keys(comptes || {});
      if (!ids.length) return 'aucun kill ni assist';
      return ids.map(function (id) {
        var c = comptes[id], morceaux = [];
        if (c.kills) morceaux.push(c.kills + ' kill' + (c.kills > 1 ? 's' : ''));
        if (c.assists) morceaux.push(c.assists + ' assist' + (c.assists > 1 ? 's' : ''));
        return n(id) + ' (' + morceaux.join(', ') + ')';
      }).join(', ');
    }
    switch (e.type) {
      case 'run_creee': return 'Nouvelle run. Starters proposes : ' + d.propositions.map(function (p) { return n(p.id) + ' (' + NOMS_ROLES[p.role] + st(p.style) + ')'; }).join(', ') + '.';
      case 'starters_relances': return 'Relance du tirage : ' + d.propositions.map(function (p) { return n(p.id) + ' (' + NOMS_ROLES[p.role] + st(p.style) + ')'; }).join(', ') + '.';
      case 'starter': return 'Starter choisi : ' + n(d.id) + ' (' + NOMS_ROLES[d.role] + st(d.style) + ').';
      case 'style': return 'Style debloque pour ' + n(d.id) + ' : ' + lib(d.style) + '.';
      case 'style_partie': return 'Style joue avec ' + n(d.id) + ' : ' + lib(d.style) + '.';
      case 'partie_debut': return 'Partie ' + (d.numero || '') + ' lancee avec ' + n(d.id) + (d.style ? ' en ' + lib(d.style) : '') + (d.fenetre ? '. Fenetre de capture tiree.' : '.');
      case 'partie_champion': return 'Champion de la partie change : ' + n(d.id) + '.';
      case 'partie_fin':
        return 'Partie ' + d.numero + ' : ' + (d.resultat === 'victoire' ? 'victoire' : 'defaite') + ' avec ' + n(d.id) + '. Sur les adversaires : ' + bilan(d.comptes) +
          (d.lp !== null && d.lp !== undefined ? '. ' + (d.lp >= 0 ? '+' : '') + d.lp + ' LP' : '') + '.';
      case 'partie_annulee': return 'Partie annulee (' + n(d.id) + ')' + (d.raison ? ' : ' + d.raison : '') + '. Elle ne compte pas.';
      case 'relache': return n(d.id) + ' relache' + (d.migration ? ' (equipe limitee a 6)' : '') + '.';
      case 'style_perdu': return n(d.id) + ' perd ' + (d.style ? 'le style ' + lib(d.style) + ' et ' : '') + '1 vie' + (typeof d.vies === 'number' ? ' (reste ' + d.vies + ')' : '') + '.';
      case 'mort': return n(d.id) + (d.style ? ' perd le style ' + lib(d.style) + ' et' : '') + ' meurt' +
        (d.cause === 'vies' ? ' : plus de vie' : (d.cause === 'styles' ? ' : plus de style' : '')) + ', direction le cimetiere.';
      case 'tentative': return 'Tentative sur ' + n(d.id) + ' a ' + d.pct + ' % : jet de ' + d.jet + ', ' + (d.reussite ? 'reussie.' : 'ratee.');
      case 'renonce': return 'Pas de tentative de capture pour la partie ' + d.partie + '.';
      case 'capture':
        if (d.genre === 'style') return 'Capture de ' + n(d.id) + ' deja possede : +1 vie' + (d.style ? ' et nouveau style, ' + lib(d.style) : '') + '.';
        return 'Capture : ' + n(d.id) + (d.style ? ' (' + lib(d.style) + (d.genre === 'revenant' ? ', nouveau style' : '') + ')' : '') +
          (d.revenant ? ' revient du cimetiere' : '') + (d.lieu === 'pc' ? ', envoye au PC.' : (d.lieu === 'equipe' ? ', rejoint l\'equipe.' : ', rejoint la collection.'));
      case 'sans_capture': return d.raison === 'aucun_kill'
        ? 'Pas de capture : ' + (d.garantie ? 'aucun champion tue.' : 'aucun kill ni assist.')
        : 'Pas de capture : aucun des champions touches n\'est capturable.';
      case 'lp': return (d.delta >= 0 ? '+' : '') + d.delta + ' LP (total note sur la run : ' + d.cumul + ').';
      case 'vers_pc': return n(d.id) + ' range au PC.';
      case 'vers_equipe': return n(d.id) + ' rejoint l\'equipe.';
      case 'echange': return n(d.equipe) + ' remplace ' + n(d.pc) + ' dans l\'equipe.';
      case 'rang': return 'Rang note : ' + (d.texte || 'aucun') + '.';
      case 'fin_run': return 'Plus aucun champion vivant : run terminee.';
      case 'talisman': return 'Le Talisman encaisse la defaite : ' + n(d.id) + (d.style ? ' garde son style ' + lib(d.style) : ' reste debout') + '.';
      case 'rappel': return 'Rappel : le style ' + lib(d.style) + ' de ' + n(d.id) + ' revit, +1 vie' + (d.revient ? ', ' + n(d.id) + ' quitte le cimetiere.' : '.');
      case 'pilule': return 'Pilule de talent : ' + n(d.id) + ' oublie ' + lib(d.ancien) + ' et apprend ' + lib(d.nouveau) + '.';
      case 'fatigue': return d.seul
        ? n(d.id) + ' est fatigue, mais c\'est ton seul champion vivant : il continue.'
        : n(d.id) + ' est fatigue, il doit se reposer une partie.';
      case 'ban': return n(d.id) + ' banni, changement de champion.';
      case 'palier_style': return n(d.id) + ' debloque le style ' + lib(d.style) + ' (' + d.victoires + ' victoires).';
      case 'reroll': return n(d.ancien) + ' devient ' + n(d.nouveau) + ' (reroll, region ' + d.region + ').';
      case 'abandon': return 'Run abandonnee apres ' + d.parties + ' parties.';
      case 'argent': return (d.total >= 0 ? '+' : '') + d.total + ' pieces' + (d.partie ? ' (partie ' + d.partie + ')' : '') + '.';
      case 'achat': return 'Achat : ' + d.nom + (d.niveau > 1 ? ' niveau ' + d.niveau : '') + ' pour ' + d.prix + ' pieces.';
      case 'coffre_gagne': return d.coffre ? 'Un coffre ' + MATIERE_COFFRE[d.coffre] + ' tombe en fin de partie.' : 'Un coffre tombe apres la victoire.';
      case 'coffre_palier': return 'Coffre de palier : ' + d.victoires + ' victoires.';
      case 'coffre_chemin': return 'Coffre ' + MATIERE_COFFRE[d.coffre] + ' sur le chemin : case ' + d.case + '.';
      case 'coffre': return 'Coffre ' + (d.coffre ? MATIERE_COFFRE[d.coffre] + ' ' : '') + 'ouvert : ' + d.nom + ' (' + d.rarete + ').';
      case 'objet': return 'Objet utilise : ' + d.nom + (d.cible ? ' sur ' + n(d.cible) : '') + '.';
      default: return e.type;
    }
  }

  return {
    ROLES: ROLES, NOMS_ROLES: NOMS_ROLES, REGLAGES_DEFAUT: REGLAGES_DEFAUT,
    normaliserReglages: normaliserReglages, melanger: melanger,
    tirerStarters: tirerStarters, nouvelleRun: nouvelleRun, relancesRestantes: relancesRestantes,
    relancerStarters: relancerStarters, choisirStarter: choisirStarter, tirerPondere: tirerPondere,
    stylesFiche: stylesFiche, stylesMorts: stylesMorts, stylesVivants: stylesVivants, stylesRestants: stylesRestants, choisirStylePartie: choisirStylePartie,
    vivants: vivants, estVivant: estVivant, partiesComptees: partiesComptees, numeroPartie: numeroPartie, phase: phase,
    migrerRun: migrerRun, profilVide: profilVide, profilDepart: profilDepart, niveau: niveau, journaliser: journaliser, cloner: cloner,
    fatigue: fatigue, estFatigue: estFatigue, fatigueIgnoree: fatigueIgnoree,
    selectionLancer: selectionLancer, choisirSelection: choisirSelection, dernierJoue: dernierJoue, seuilFatigue: seuilFatigue, bannirChampion: bannirChampion,
    styleModifiable: styleModifiable, chancesCapture: chancesCapture, normaliserScores: normaliserScores, estCapturable: estCapturable, vies: vies, EQUIPE_MAX: EQUIPE_MAX, relacher: relacher,
    etatBestiaire: etatBestiaire, compterBestiaire: compterBestiaire, collectionRun: collectionRun,
    revelerStyles: revelerStyles, activerSceau: activerSceau, ajouterTentative: ajouterTentative, relancerJet: relancerJet,
    premierKill: premierKill, masterballUtile: masterballUtile, appliquerMasterball: appliquerMasterball,
    REROLL_VICTOIRES: REROLL_VICTOIRES, candidatsReroll: candidatsReroll, etatReroll: etatReroll, reroll: reroll,
    etatNouveauStyle: etatNouveauStyle, nouveauStylePalier: nouveauStylePalier,
    poserEffet: poserEffet, rappelerStyle: rappelerStyle, changerStyleFiche: changerStyleFiche, abandonnerRun: abandonnerRun,
    commencerPartie: commencerPartie, changerChampionPartie: changerChampionPartie,
    ajouterKill: ajouterKill, ajouterAssist: ajouterAssist, ajouterAction: ajouterAction,
    retirerAction: retirerAction, ajouterAdversaire: ajouterAdversaire, dansFenetre: dansFenetre,
    comptesParChampion: comptesParChampion, killsComptes: killsComptes,
    candidatsCapture: candidatsCapture, pourcentage: pourcentage, optionsCapture: optionsCapture,
    terminerPartie: terminerPartie, tenterCapture: tenterCapture, renoncerCapture: renoncerCapture,
    annulerPartie: annulerPartie, noterRang: noterRang, texteJournal: texteJournal
  };
});
