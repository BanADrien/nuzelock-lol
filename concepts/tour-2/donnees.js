/* Donnees fictives communes aux trois directions (tour 2). Rien n'est sauvegarde. */
window.NZL = {
  pseudo: { nom: 'Brumelune', tag: 'EUW' },
  rang: { texte: 'Or II', lp: 47, chaleur: 0.42 },
  argent: 1340,
  parties: 24,
  victoires: 14,
  // marques sur le chemin : medaillon (capture, liseret selon le genre) ou tombe ; pas de portrait hors ligne -> initiales
  marques: [
    { partie: 2, type: 'capture', id: 'Garen', nom: 'Garen', genre: 'nouveau' }, { partie: 5, type: 'capture', id: 'Jinx', nom: 'Jinx', genre: 'nouveau' },
    { partie: 9, type: 'capture', id: 'Thresh', nom: 'Thresh', genre: 'nouveau' }, { partie: 12, type: 'mort', id: 'Zed', nom: 'Zed' },
    { partie: 15, type: 'capture', id: 'Jinx', nom: 'Jinx', genre: 'style' }, { partie: 19, type: 'capture', id: 'Sett', nom: 'Sett', genre: 'nouveau' },
    { partie: 22, type: 'mort', id: 'Garen', nom: 'Garen' }, { partie: 23, type: 'capture', id: 'Ahri', nom: 'Ahri', genre: 'revenant' }
  ],
  podium: [
    { id: 'Jinx', nom: 'Jinx', victoires: 9 },
    { id: 'Ahri', nom: 'Ahri', victoires: 6 },
    { id: 'Thresh', nom: 'Thresh', victoires: 4 }
  ],
  champions: [
    { id: 'Jinx', nom: 'Jinx', titre: 'la Gachette folle', region: 'Zaun', victoires: 9, defaites: 2, parties: 11, kills: 87, styles: ['AD critique', 'AD on-hit'], mortsStyles: [], fatigue: 2, vivant: true },
    { id: 'Ahri', nom: 'Ahri', titre: 'le Renard a neuf queues', region: 'Ionia', victoires: 6, defaites: 1, parties: 7, kills: 54, styles: ['AP burst'], mortsStyles: ['AP DPS'], fatigue: 0, vivant: true },
    { id: 'Thresh', nom: 'Thresh', titre: 'le Geolier', region: 'Iles obscures', victoires: 4, defaites: 1, parties: 5, kills: 12, styles: ['Tank', 'Enchanteur'], mortsStyles: [], fatigue: 1, vivant: true },
    { id: 'Sett', nom: 'Sett', titre: 'le Boss', region: 'Ionia', victoires: 2, defaites: 0, parties: 2, kills: 15, styles: ['Tank'], mortsStyles: [], fatigue: 0, vivant: true },
    { id: 'Nami', nom: 'Nami', titre: 'l\'Ondine', region: 'Bilgewater', victoires: 1, defaites: 0, parties: 1, kills: 3, styles: ['Enchanteur'], mortsStyles: [], fatigue: 0, vivant: true },
    { id: 'Garen', nom: 'Garen', titre: 'la Force de Demacia', region: 'Demacia', victoires: 7, defaites: 2, parties: 9, kills: 41, styles: [], mortsStyles: ['AD bruiser'], fatigue: 0, vivant: false },
    { id: 'Zed', nom: 'Zed', titre: 'le Maitre des ombres', region: 'Ionia', victoires: 3, defaites: 1, parties: 4, kills: 38, styles: [], mortsStyles: ['AD letalite'], fatigue: 0, vivant: false }
  ],
  objets: [
    { code: 'masterball', nom: 'Masterball', rarete: 'legendaire', qte: 1, effet: 'La carte du champion de ton premier kill passe a 100 %.', moment: 'sur l\'ecran de capture' },
    { code: 'rappel', nom: 'Rappel', rarete: 'legendaire', qte: 1, effet: 'Un style mort revit. Un champion du cimetiere revient avec lui.', moment: 'apres une defaite ou au cimetiere', direct: true },
    { code: 'talisman', nom: 'Talisman', rarete: 'legendaire', qte: 0, effet: 'La defaite ne tue pas le style joue.', moment: 'avant de valider une defaite' },
    { code: 'pilule', nom: 'Pilule de talent', rarete: 'epique', qte: 2, effet: 'Remplace un style vivant par un style que le champion n\'a jamais eu.', moment: 'depuis la fiche d\'un champion', direct: true },
    { code: 'parchemin', nom: 'Parchemin de reperage', rarete: 'rare', qte: 1, effet: 'Montre le style que chaque carte debloquerait.', moment: 'sur l\'ecran de capture' },
    { code: 'appat', nom: 'Appat', rarete: 'commun', qte: 3, effet: '+25 % de capture sur le champion choisi pour la prochaine partie.', moment: 'au lancement d\'une partie' }
  ],
  ameliorations: [
    { code: 'lame', nom: 'Lame affutee', effet: '+2 % de capture par kill, par niveau.', niveau: 2, max: 5, prix: 800 },
    { code: 'lien', nom: 'Lien d\'equipe', effet: '+1 % de capture par assist, par niveau.', niveau: 1, max: 5, prix: 400 },
    { code: 'bourse', nom: 'Bourse', effet: '+10 % de pieces en fin de partie, par niveau.', niveau: 0, max: 3, prix: 500 },
    { code: 'filet', nom: 'Double filet', effet: 'Deux tentatives de capture apres chaque victoire.', niveau: 0, max: 1, prix: 2500 },
    { code: 'trefle', nom: 'Trefle', effet: 'Les coffres sortent plus souvent des objets rares.', niveau: 1, max: 3, prix: 1000 },
    { code: 'endurance', nom: 'Endurance', effet: '+1 partie avant le repos, par niveau.', niveau: 0, max: 3, prix: 400 }
  ],
  rarete: { commun: 'Commun', rare: 'Rare', epique: 'Epique', legendaire: 'Legendaire' }
};

/* Parcours de la run pour la carte : une entree par partie (24), 14 victoires.
   Capture -> grand rond (portrait du capture) ; sinon petit rond du champion joue ; mort -> tombe. */
(function () {
  var D = window.NZL;
  var joues = 'Garen Garen Garen Jinx Jinx Garen Jinx Thresh Thresh Jinx Zed Zed Jinx Ahri Jinx Sett Jinx Ahri Thresh Garen Garen Garen Jinx Ahri'.split(' ');
  var resultats = 'VVDVVDVVDVDDVVVDVVDVDDVV'.split('');
  var c = function (id) { return { id: id, nom: id, portrait: '/portrait/' + id + '.png' }; };
  D.parcours = joues.map(function (id, i) {
    var m = D.marques.filter(function (x) { return x.partie === i + 1; })[0];
    var mort = !!(m && m.type === 'mort');
    return {
      resultat: mort ? 'defaite' : (resultats[i] === 'V' ? 'victoire' : 'defaite'),
      champion: c(mort ? m.id : id),
      capture: m && m.type === 'capture' ? { id: m.id, nom: m.nom, genre: m.genre, portrait: '/portrait/' + m.id + '.png' } : null,
      mort: mort
    };
  });
  D.victoires = D.parcours.filter(function (p) { return p.resultat === 'victoire'; }).length;
})();
