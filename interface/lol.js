/* Lecture des donnees League of Legends :
   - Data Dragon (champion.json) + roles compacts { id: ['top', ...] } ;
   - Live Client Data API (allgamedata, activeplayername) pendant une partie ;
   - classement solo/duo du client (lol-ranked/v1/current-ranked-stats).
   Utilisable dans la page (window.LoL) et sous node (require). */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.LoL = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ROLES_VALIDES = ['top', 'jungle', 'mid', 'adc', 'support'];

  // Roles deduits des classes Data Dragon, pour un champion absent du fichier de roles
  function rolesDepuisTags(tags) {
    tags = tags || [];
    if (tags.indexOf('Marksman') !== -1) return ['adc'];
    if (tags.indexOf('Support') !== -1) return ['support'];
    if (tags.indexOf('Assassin') !== -1 || tags.indexOf('Mage') !== -1) return ['mid'];
    if (tags.indexOf('Fighter') !== -1 || tags.indexOf('Tank') !== -1) return ['top'];
    return ['mid'];
  }

  function cleNom(s) {
    return String(s == null ? '' : s)
      .normalize('NFD') // les accents deviennent des signes separes, retires ci-dessous
      .toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /* --- Styles de build ------------------------------------------------------
     Source actuelle : donnees\styles.json (editable a la main). Pour changer de source,
     il suffit de remplir index.styles autrement : tout passe par stylesDuChampion. */
  var LIBELLES_STYLES_DEFAUT = {
    ad_critique: 'AD critique (tireur)', ad_letalite: 'AD letalite', ad_onhit: 'AD on-hit', ad_bruiser: 'AD bruiser',
    ap_burst: 'AP burst', ap_dps: 'AP DPS / brulure', ap_bruiser: 'AP bruiser', tank: 'Tank', enchanteur: 'Enchanteur (soin/bouclier)',
    ap_onhit: 'AP on-hit', ap_tank: 'AP tank', tank_pv: 'Tank HP', hybride: 'Hybride AD/AP'
  };

  // Style deduit d'une classe Data Dragon ; un assassin va en AD ou en AP selon ses notes d'attaque et de magie
  function styleDepuisTag(tag, info) {
    switch (tag) {
      case 'Marksman': return 'ad_critique';
      case 'Mage': return 'ap_burst';
      case 'Tank': return 'tank';
      case 'Fighter': return 'ad_bruiser';
      case 'Support': return 'enchanteur';
      case 'Assassin': return (info && (info.magic || 0) > (info.attack || 0)) ? 'ap_burst' : 'ad_letalite';
      default: return null;
    }
  }

  // Repli : classe principale (poids 3), classe secondaire (poids 1)
  function stylesDepuisTags(tags, info) {
    var sortie = [];
    (tags || []).slice(0, 2).forEach(function (t, i) {
      var s = styleDepuisTag(t, info);
      if (s && !sortie.some(function (x) { return x.style === s; })) sortie.push({ style: s, poids: i === 0 ? 3 : 1 });
    });
    return sortie.length ? sortie : [{ style: 'ad_bruiser', poids: 1 }];
  }

  // LA fonction d'acces aux styles : [{ style, poids }] pour un champion
  function stylesDuChampion(index, id) {
    var table = index && index.styles && index.styles.champions;
    var ligne = table && table[id];
    if (ligne && typeof ligne === 'object') {
      var sortie = Object.keys(ligne).filter(function (s) {
        return typeof ligne[s] === 'number' && ligne[s] > 0 && index.styles.libelles[s];
      }).map(function (s) { return { style: s, poids: ligne[s] }; });
      if (sortie.length) return sortie;
    }
    var c = index && index.parId[id];
    return stylesDepuisTags(c ? c.tags : [], c ? c.info : null);
  }

  function stylesDeduits(index, id) {
    var table = index && index.styles && index.styles.champions;
    return !(table && table[id] && stylesDuChampion(index, id).length && Object.keys(table[id]).some(function (s) { return index.styles.libelles[s]; }));
  }

  function libelleStyle(index, code) {
    var l = index && index.styles && index.styles.libelles;
    return (l && l[code]) || LIBELLES_STYLES_DEFAUT[code] || code;
  }

  // json : contenu de champion.json ; roles : { id: [...] } ; styles : contenu de styles.json
  function indexerChampions(json, roles, styles, regions) {
    roles = roles || {};
    var data = (json && json.data) || {};
    var liste = Object.keys(data).map(function (cle) {
      var c = data[cle];
      var r = (roles[c.id] || []).filter(function (x) { return ROLES_VALIDES.indexOf(x) !== -1; });
      var deduits = false;
      if (!r.length) { r = rolesDepuisTags(c.tags); deduits = true; }
      return { id: c.id, cle: String(c.key), nom: c.name, titre: c.title || '', tags: c.tags || [], info: c.info || null, roles: r, rolesDeduits: deduits };
    }).sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
    var parId = {}, parCleNom = {}, parNumero = {};
    liste.forEach(function (c) {
      parId[c.id] = c;
      parCleNom[cleNom(c.id)] = c;
      parCleNom[cleNom(c.nom)] = c;
      parNumero[c.cle] = c;
    });
    var tableStyles = {
      libelles: Object.assign({}, LIBELLES_STYLES_DEFAUT, (styles && styles.libelles) || {}),
      champions: (styles && styles.champions) || {}
    };
    return { version: json && json.version, liste: liste, parId: parId, parCleNom: parCleNom, parNumero: parNumero, styles: tableStyles,
      regions: indexerRegions(regions, parId) };
  }

  // regions : contenu de regions.json -> { parChampion: { id: code }, noms: { code: libelle }, incertains: [] }
  // Les identifiants inconnus de Data Dragon sont ignores.
  function indexerRegions(regions, parId) {
    var res = { parChampion: {}, noms: {}, incertains: [] };
    var r = (regions && regions.regions) || {};
    Object.keys(r).forEach(function (code) {
      var bloc = r[code] || {};
      res.noms[code] = String(bloc.nom || code);
      (Array.isArray(bloc.champions) ? bloc.champions : []).forEach(function (id) {
        if (parId && !parId[id]) return;
        if (!res.parChampion[id]) res.parChampion[id] = code;
      });
    });
    res.incertains = (regions && Array.isArray(regions.incertains)) ? regions.incertains.slice() : [];
    return res;
  }

  function regionDe(index, id) {
    var code = index && index.regions && index.regions.parChampion[id];
    return code ? { code: code, nom: index.regions.noms[code] || code } : null;
  }

  // Champion d'un joueur de l'API live : rawChampionName ("game_character_displayname_MonkeyKing")
  // donne l'identifiant interne ; sinon on compare le nom affiche (langue du client).
  function championDuJoueur(joueur, index) {
    var brut = String(joueur.rawChampionName || '');
    var m = brut.match(/displayname_([A-Za-z0-9]+)/);
    if (m && index.parCleNom[cleNom(m[1])]) return index.parCleNom[cleNom(m[1])].id;
    var c = index.parCleNom[cleNom(joueur.championName)];
    return c ? c.id : null;
  }

  // Tous les noms sous lesquels un joueur peut apparaitre (avant/apres les Riot ID)
  function nomsDuJoueur(j) {
    var noms = [];
    function ajouter(s) {
      if (!s) return;
      s = String(s).trim();
      if (!s) return;
      noms.push(s.toLowerCase());
      var diese = s.indexOf('#');
      if (diese > 0) noms.push(s.slice(0, diese).toLowerCase());
    }
    ajouter(j.riotId);
    ajouter(j.summonerName);
    ajouter(j.riotIdGameName);
    if (j.riotIdGameName && j.riotIdTagLine) ajouter(j.riotIdGameName + '#' + j.riotIdTagLine);
    return noms;
  }

  // Trouve le joueur designe par un nom d'evenement : correspondance exacte d'abord, puis sans le #TAG
  function trouverJoueur(nom, joueurs) {
    if (!nom) return null;
    var n = String(nom).trim().toLowerCase();
    var i;
    for (i = 0; i < joueurs.length; i++) {
      var j = joueurs[i];
      if ([j.riotId, j.summonerName, j.riotIdGameName && j.riotIdTagLine ? j.riotIdGameName + '#' + j.riotIdTagLine : null]
        .some(function (x) { return x && String(x).trim().toLowerCase() === n; })) return j;
    }
    var court = n.indexOf('#') > 0 ? n.slice(0, n.indexOf('#')) : n;
    var trouves = joueurs.filter(function (j) { return nomsDuJoueur(j).indexOf(court) !== -1; });
    return trouves.length === 1 ? trouves[0] : null;
  }

  /* allgamedata -> {
       tempsJeu, joueurActif, monChampion, monEquipe, allies: [...], adversaires: [...],
       kills: [{ id, temps, cle, victime }], fin: 'victoire' | 'defaite' | null }
     nomActif : reponse de /activeplayername (peut etre null). */
  function analyserPartie(data, nomActif, index) {
    data = data || {};
    var brutJoueurs = Array.isArray(data.allPlayers) ? data.allPlayers : [];
    var joueurs = brutJoueurs.map(function (p) {
      return {
        riotId: p.riotId, summonerName: p.summonerName, riotIdGameName: p.riotIdGameName, riotIdTagLine: p.riotIdTagLine,
        nom: p.riotIdGameName || (p.riotId || p.summonerName || '').split('#')[0],
        equipe: p.team, champion: championDuJoueur(p, index), nomChampion: p.championName,
        mort: !!p.isDead, bot: !!p.isBot
      };
    });
    var actif = data.activePlayer || {};
    var moi = trouverJoueur(nomActif, joueurs) || trouverJoueur(actif.riotId, joueurs) ||
      trouverJoueur(actif.summonerName, joueurs) ||
      (actif.riotIdGameName ? trouverJoueur(actif.riotIdGameName + (actif.riotIdTagLine ? '#' + actif.riotIdTagLine : ''), joueurs) : null);

    var evenements = (data.events && Array.isArray(data.events.Events)) ? data.events.Events : [];
    var kills = [], assists = [], fin = null;
    evenements.forEach(function (e) {
      if (e.EventName === 'ChampionKill' && moi) {
        var victime = trouverJoueur(e.VictimName, joueurs);
        if (!victime || !victime.champion || victime === moi || victime.equipe === moi.equipe) return;
        var temps = typeof e.EventTime === 'number' ? e.EventTime : null;
        if (trouverJoueur(e.KillerName, joueurs) === moi) {
          kills.push({ id: victime.champion, temps: temps, cle: 'ev' + e.EventID, victime: victime.nom });
        } else if (Array.isArray(e.Assisters) && e.Assisters.some(function (nom) { return trouverJoueur(nom, joueurs) === moi; })) {
          assists.push({ id: victime.champion, temps: temps, cle: 'as' + e.EventID, victime: victime.nom });
        }
      } else if (e.EventName === 'GameEnd') {
        if (/win/i.test(e.Result)) fin = 'victoire';
        else if (/los/i.test(e.Result)) fin = 'defaite';
      }
    });
    var equipeMoi = moi ? moi.equipe : null;
    // Scores du joueur (fin de partie : argent) : K/D/A, CS, score de vision
    var brutMoi = moi ? brutJoueurs[joueurs.indexOf(moi)] : null;
    var sc = brutMoi && brutMoi.scores;
    var scores = sc ? {
      kills: Number(sc.kills) || 0, deaths: Number(sc.deaths) || 0, assists: Number(sc.assists) || 0,
      cs: Number(sc.creepScore) || 0, vision: Math.round(Number(sc.wardScore) || 0)
    } : null;
    return {
      scores: scores,
      tempsJeu: data.gameData && typeof data.gameData.gameTime === 'number' ? data.gameData.gameTime : null,
      mode: data.gameData ? data.gameData.gameMode : null,
      joueurActif: moi ? moi.nom : (nomActif || null),
      monChampion: moi ? moi.champion : null,
      allies: joueurs.filter(function (j) { return equipeMoi && j.equipe === equipeMoi; }),
      adversaires: joueurs.filter(function (j) { return equipeMoi && j.equipe !== equipeMoi; }),
      joueurs: joueurs,
      kills: kills,
      assists: assists,
      fin: fin
    };
  }

  /* --- Classement ---------------------------------------------------------- */

  var PALIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];
  var SOMMET = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
  var DIVISIONS = { IV: 0, III: 1, II: 2, I: 3 };
  var NOMS_PALIERS = {
    IRON: 'Fer', BRONZE: 'Bronze', SILVER: 'Argent', GOLD: 'Or', PLATINUM: 'Platine', EMERALD: 'Emeraude',
    DIAMOND: 'Diamant', MASTER: 'Maitre', GRANDMASTER: 'Grand maitre', CHALLENGER: 'Challenger'
  };

  // LP sur une echelle continue (Fer IV 0 LP = 0), pour calculer un gain malgre les changements de division
  function lpAbsolus(tier, division, lp) {
    tier = String(tier || '').toUpperCase();
    lp = Number(lp) || 0;
    var i = PALIERS.indexOf(tier);
    if (i !== -1) {
      var d = DIVISIONS[String(division || '').toUpperCase()];
      if (d === undefined) return null;
      return i * 400 + d * 100 + lp;
    }
    if (SOMMET.indexOf(tier) !== -1) return PALIERS.length * 400 + lp;
    return null;
  }

  // Reponse de /lol-ranked/v1/current-ranked-stats -> classement solo/duo ou null (non classe)
  function analyserClassement(json) {
    if (!json) return null;
    var file = null;
    if (Array.isArray(json.queues)) file = json.queues.filter(function (q) { return q.queueType === 'RANKED_SOLO_5x5'; })[0];
    if (!file && json.queueMap) file = json.queueMap.RANKED_SOLO_5x5;
    if (!file) return null;
    var tier = String(file.tier || '').toUpperCase();
    var absolu = lpAbsolus(tier, file.division, file.leaguePoints);
    if (absolu === null) return null;
    var sommet = SOMMET.indexOf(tier) !== -1;
    return {
      tier: tier, division: sommet ? '' : file.division, lp: Number(file.leaguePoints) || 0, absolu: absolu,
      victoires: file.wins || 0, defaites: file.losses || 0,
      texte: NOMS_PALIERS[tier] + (sommet ? '' : ' ' + file.division) + ', ' + (Number(file.leaguePoints) || 0) + ' LP'
    };
  }

  /* Rang affiche en grand : nom anglais + division en chiffre ("Gold 2", "Master") */
  var NOMS_ANGLAIS = {
    IRON: 'Iron', BRONZE: 'Bronze', SILVER: 'Silver', GOLD: 'Gold', PLATINUM: 'Platinum', EMERALD: 'Emerald',
    DIAMOND: 'Diamond', MASTER: 'Master', GRANDMASTER: 'Grandmaster', CHALLENGER: 'Challenger'
  };
  var CHIFFRES = { I: 1, II: 2, III: 3, IV: 4 };
  var ORDRE_PALIERS = PALIERS.concat(SOMMET);
  function texteRangCourt(tier, division) {
    tier = String(tier || '').toUpperCase();
    if (!NOMS_ANGLAIS[tier]) return 'Unranked';
    if (SOMMET.indexOf(tier) !== -1) return NOMS_ANGLAIS[tier];
    var d = CHIFFRES[String(division || '').toUpperCase()];
    return NOMS_ANGLAIS[tier] + (d ? ' ' + d : '');
  }
  // Chaleur du decor : 0 (Iron IV, prairie) a 1 (Challenger, volcan en eruption)
  function chaleurRang(tier, division) {
    tier = String(tier || '').toUpperCase();
    var i = ORDRE_PALIERS.indexOf(tier);
    if (i === -1) return 0;
    var d = SOMMET.indexOf(tier) !== -1 ? 0 : (DIVISIONS[String(division || '').toUpperCase()] || 0);
    return Math.min(1, (i + d / 4) / (ORDRE_PALIERS.length - 1));
  }

  function ecartLP(avant, apres) {
    if (!avant || !apres) return null;
    return apres.absolu - avant.absolu;
  }

  return {
    rolesDepuisTags: rolesDepuisTags, cleNom: cleNom, indexerChampions: indexerChampions, regionDe: regionDe,
    stylesDuChampion: stylesDuChampion, stylesDepuisTags: stylesDepuisTags, stylesDeduits: stylesDeduits, libelleStyle: libelleStyle,
    championDuJoueur: championDuJoueur, trouverJoueur: trouverJoueur, analyserPartie: analyserPartie,
    lpAbsolus: lpAbsolus, analyserClassement: analyserClassement, ecartLP: ecartLP,
    PALIERS: ORDRE_PALIERS, NOMS_ANGLAIS: NOMS_ANGLAIS, texteRangCourt: texteRangCourt, chaleurRang: chaleurRang
  };
});
