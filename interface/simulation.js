/* Fausse partie au format de la Live Client Data API (allgamedata), pour essayer l'appli sans le jeu.
   La page lit la simulation exactement comme une vraie partie (meme analyse). */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.Simulation = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PSEUDOS = ['Brumelune', 'Taupe Royale', 'Kaolin', "Sirop d'Erable", 'Ventre Vide', 'Marmotte', 'Pile ou Face', 'Gros Orteil', 'Chouquette'];

  function creerSimulation(index, monChampionId, rng, options) {
    options = options || {};
    var pris = {}; pris[monChampionId] = true;
    var autres = index.liste.filter(function (c) { return !pris[c.id]; });
    function tirer() {
      var c;
      do { c = autres[Math.floor(rng() * autres.length)]; } while (pris[c.id]);
      pris[c.id] = true;
      return c;
    }
    function joueur(nom, tag, c, equipe) {
      return {
        championName: c.nom, isBot: false, isDead: false, level: 1, position: '',
        rawChampionName: 'game_character_displayname_' + c.id, riotId: nom + '#' + tag,
        riotIdGameName: nom, riotIdTagLine: tag, summonerName: nom + '#' + tag, team: equipe,
        scores: { assists: 0, creepScore: 0, deaths: 0, kills: 0, wardScore: 0 }, skinID: 0
      };
    }
    var moi = joueur('Toi', 'SIM', index.parId[monChampionId], 'ORDER');
    var joueurs = [moi];
    for (var i = 0; i < 9; i++) joueurs.push(joueur(PSEUDOS[i], 'EUW', tirer(), i < 4 ? 'ORDER' : 'CHAOS'));

    var duree = options.duree || Math.round((22 + rng() * 12) * 60);
    var evenements = [{ EventID: 0, EventName: 'GameStart', EventTime: 0.03 }, { EventID: 1, EventName: 'MinionsSpawning', EventTime: 65 }];
    var t = 90, id = 2;
    while (true) {
      t += 25 + rng() * 70;
      if (t >= duree - 20) break;
      var tueur, victime, r = rng();
      if (r < 0.06) {
        evenements.push({ EventID: id++, EventName: 'ChampionKill', EventTime: t, KillerName: 'Turret_T200_L1_P3_1957325461', VictimName: moi.riotIdGameName, Assisters: [] });
        continue;
      }
      if (r < 0.32) { tueur = moi; }
      else { tueur = joueurs[1 + Math.floor(rng() * 9)]; }
      var adverses = joueurs.filter(function (j) { return j.team !== tueur.team; });
      victime = adverses[Math.floor(rng() * adverses.length)];
      // les deux formats de nom existent selon la version du jeu : nom seul ou Riot ID complet
      var nomDe = function (j) { return rng() < 0.5 ? j.riotIdGameName : j.riotId; };
      // de 0 a 3 assists parmi les allies du tueur ; toi un peu plus souvent que les autres
      var allies = joueurs.filter(function (j) { return j.team === tueur.team && j !== tueur; });
      var assisteurs = [];
      if (tueur !== moi && tueur.team === moi.team && rng() < 0.45) assisteurs.push(moi);
      var nbAssists = Math.floor(rng() * 3);
      for (var a = 0; a < nbAssists; a++) {
        var x = allies[Math.floor(rng() * allies.length)];
        if (assisteurs.indexOf(x) === -1) assisteurs.push(x);
      }
      evenements.push({ EventID: id++, EventName: 'ChampionKill', EventTime: t, KillerName: nomDe(tueur), VictimName: victime.riotIdGameName, Assisters: assisteurs.map(nomDe) });
    }
    var resultat = options.resultat || (rng() < 0.55 ? 'Win' : 'Lose');
    evenements.push({ EventID: id++, EventName: 'GameEnd', EventTime: duree, Result: resultat });

    return {
      duree: duree,
      nomActif: moi.riotId,
      // Etat de l'API a un instant de jeu donne (secondes)
      a: function (tempsJeu) {
        var temps = Math.min(tempsJeu, duree);
        var passes = evenements.filter(function (e) { return e.EventTime <= temps; });
        // scores du joueur a cet instant : K/D/A tires des evenements, CS et vision au fil du temps
        function estMoi(n) { return n === moi.riotIdGameName || n === moi.riotId; }
        var sc = { kills: 0, deaths: 0, assists: 0, creepScore: Math.floor(temps / 60 * 6.5), wardScore: Math.round(temps / 60 * 0.9 * 100) / 100 };
        passes.forEach(function (e) {
          if (e.EventName !== 'ChampionKill') return;
          if (estMoi(e.KillerName)) sc.kills++;
          if (estMoi(e.VictimName)) sc.deaths++;
          if ((e.Assisters || []).some(estMoi)) sc.assists++;
        });
        var copie = joueurs.map(function (j) { return j === moi ? Object.assign({}, j, { scores: sc }) : j; });
        return {
          activePlayer: { riotId: moi.riotId, riotIdGameName: moi.riotIdGameName, riotIdTagLine: moi.riotIdTagLine, summonerName: moi.summonerName, level: 1 },
          allPlayers: copie,
          events: { Events: passes },
          gameData: { gameMode: 'CLASSIC', gameTime: temps, mapName: 'Map11', mapNumber: 11, mapTerrain: 'Default' }
        };
      }
    };
  }

  return { creerSimulation: creerSimulation };
});
