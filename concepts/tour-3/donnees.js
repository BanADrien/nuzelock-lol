/* Donnees fictives du tour 3 (accueil + boutique). Rien n'est sauvegarde. */
window.NZL = {
  pseudo: { nom: 'Brumelune', tag: 'EUW' },
  rang: { texte: 'Or II', lp: 47, chaleur: 0.42 },
  argent: 1340,
  parties: 24,
  podium: [
    { id: 'Jinx', nom: 'Jinx', victoires: 9 },
    { id: 'Ahri', nom: 'Ahri', victoires: 6 },
    { id: 'Thresh', nom: 'Thresh', victoires: 4 }
  ],
  // ameliorations reelles de l'appli (economie.js), niveaux fictifs
  ameliorations: [
    { code: 'lame', nom: 'Lame affutee', effet: '+2 % de capture par kill.', prix: [400, 600, 800, 1000, 1200], niveau: 2 },
    { code: 'lien', nom: 'Lien d\'equipe', effet: '+1 % de capture par assist.', prix: [250, 400, 550, 700, 850], niveau: 1 },
    { code: 'bourse', nom: 'Bourse', effet: '+10 % d\'argent gagne.', prix: [500, 750, 1000, 1250, 1500], niveau: 0 },
    { code: 'regard', nom: 'Regard tactique', effet: 'Le style se choisit pendant la partie.', prix: [1200], niveau: 0 },
    { code: 'filet', nom: 'Double filet', effet: 'Deux tentatives de capture par victoire.', prix: [2500], niveau: 0 },
    { code: 'flair', nom: 'Flair du pillard', effet: '+5 % de chance de coffre par victoire.', prix: [500, 800, 1100, 1400], niveau: 1 },
    { code: 'trefle', nom: 'Trefle', effet: 'Plus d\'objets rares dans les coffres.', prix: [600, 1000, 1500], niveau: 0 },
    { code: 'cle', nom: 'Deuxieme cle', effet: 'Deux coffres gratuits par jour.', prix: [1800], niveau: 0 },
    { code: 'endurance', nom: 'Endurance', effet: 'Une partie de plus avant le repos.', prix: [400, 700, 1000], niveau: 3 }
  ]
};

/* Parcours pour la vraie carte : une entree par partie, portraits servis par /portrait/{id}.png */
(function () {
  var D = window.NZL;
  var joues = 'Garen Garen Garen Jinx Jinx Garen Jinx Thresh Thresh Jinx Zed Zed Jinx Ahri Jinx Sett Jinx Ahri Thresh Garen Garen Garen Jinx Ahri'.split(' ');
  var resultats = 'VVDVVDVVDVDDVVVDVVDVDDVV'.split('');
  var captures = { 2: ['Garen', 'nouveau'], 5: ['Jinx', 'nouveau'], 9: ['Thresh', 'nouveau'], 15: ['Jinx', 'style'], 19: ['Sett', 'nouveau'], 23: ['Ahri', 'revenant'] };
  var morts = { 12: 'Zed', 22: 'Garen' };
  var c = function (id) { return { id: id, nom: id, portrait: '/portrait/' + id + '.png' }; };
  D.parcours = joues.map(function (id, i) {
    var n = i + 1, cap = captures[n], mort = morts[n];
    return {
      resultat: mort ? 'defaite' : (resultats[i] === 'V' ? 'victoire' : 'defaite'),
      champion: c(mort || id),
      capture: cap ? Object.assign(c(cap[0]), { genre: cap[1] }) : null,
      mort: !!mort
    };
  });
})();
