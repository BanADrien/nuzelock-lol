/* Plusieurs runs : liste, run a continuer, resumes pour le menu d'accueil, meilleur rang.
   Une entree = { n: numero du fichier (runs\n.json), run }. Fonctions pures, sans DOM.
   Module UMD : window.Runs dans la page, require() dans les tests. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.Runs = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ORDRE = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
  var DIVISIONS = { IV: 0, III: 1, II: 2, I: 3 };

  function enCours(run) { return !!run && (run.statut === 'starter' || run.statut === 'en_cours'); }
  function terminee(run) { return !!run && run.statut === 'perdue'; }

  // Derniere activite : ouverture dans l'appli ou derniere ligne du journal (ISO, comparables en texte)
  function activite(run) {
    var t = [run.creeLe || '', run.ouverteLe || ''];
    if (run.journal && run.journal.length) t.push(run.journal[run.journal.length - 1].t || '');
    return t.sort().pop();
  }
  function parActivite(a, b) { return activite(b.run).localeCompare(activite(a.run)) || b.n - a.n; }

  function listeEnCours(entrees) { return (entrees || []).filter(function (e) { return enCours(e.run); }).sort(parActivite); }
  function listeTerminees(entrees) { return (entrees || []).filter(function (e) { return terminee(e.run); }).sort(parActivite); }
  // « Continuer » : la run en cours jouee le plus recemment (null s'il n'y en a pas)
  function derniereJouee(entrees) { return listeEnCours(entrees)[0] || null; }
  function numeroSuivant(entrees) {
    return (entrees || []).reduce(function (m, e) { return Math.max(m, e.n | 0); }, 0) + 1;
  }
  // Profil d'ou reprendre le rang et le pseudo pour une nouvelle run : la run touchee le plus recemment
  function profilRecent(entrees) {
    var t = (entrees || []).slice().sort(parActivite)[0];
    return t ? t.run.profil || null : null;
  }

  // Rang comparable : palier, division, LP
  function valeurRang(r) {
    if (!r || ORDRE.indexOf(String(r.tier || '').toUpperCase()) === -1) return -1;
    var d = DIVISIONS[r.division] !== undefined ? DIVISIONS[r.division] : 0;
    return ORDRE.indexOf(String(r.tier).toUpperCase()) * 100000 + d * 10000 + Math.min(9999, Math.max(0, r.lp | 0));
  }
  // Retient le meilleur rang vu pendant la run (run.rangMax). Modifie la run, rend vrai si change.
  function retenirMeilleurRang(run) {
    var r = run && run.profil && run.profil.rang;
    if (valeurRang(r) <= valeurRang(run.rangMax)) return false;
    run.rangMax = { tier: r.tier, division: r.division || '', lp: r.lp | 0 };
    return true;
  }

  // Resume d'une run pour les listes du menu
  function resume(run) {
    var victoires = run.parties.filter(function (p) { return p.resultat === 'victoire'; }).length;
    var jouees = run.parties.filter(function (p) { return p.resultat !== 'annulee'; });
    var mvp = null;
    Object.keys(run.fiches || {}).forEach(function (id) {
      var v = run.fiches[id].victoires || 0;
      if (v > 0 && (!mvp || v > mvp.victoires)) mvp = { id: id, victoires: v };
    });
    return {
      statut: enCours(run) ? 'en_cours' : 'terminee',
      starter: run.starter && run.starter.choisi || null,
      creeLe: run.creeLe || null,
      dernierePartie: jouees.length ? jouees[jouees.length - 1].fin || null : null,
      activite: activite(run),
      parties: jouees.length,
      victoires: victoires,
      equipe: (run.collection || []).slice(),
      rang: (run.profil && run.profil.rang) || null,
      meilleurRang: run.rangMax || (run.profil && run.profil.rang) || null,
      mvp: mvp,
      argentGagne: run.parties.reduce(function (t, p) { return t + (p.argent || 0); }, 0),
      cause: terminee(run) ? (run.abandon ? 'abandon' : 'equipe') : null
    };
  }

  return {
    enCours: enCours, terminee: terminee, activite: activite,
    listeEnCours: listeEnCours, listeTerminees: listeTerminees, derniereJouee: derniereJouee,
    numeroSuivant: numeroSuivant, profilRecent: profilRecent,
    valeurRang: valeurRang, retenirMeilleurRang: retenirMeilleurRang, resume: resume
  };
});
