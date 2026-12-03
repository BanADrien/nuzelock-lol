/* Donnees fictives communes aux trois maquettes d'accueil (tour 1). */
window.NZL_EXEMPLE = {
  joueur: 'Brumelune',
  argent: 1340,
  rang: { palier: 'Or', division: 'II', lp: 47 },
  parties: 24,
  victoires: 14,
  // Collection : victoires cumulees, morts compris
  champions: [
    { id: 'Jinx', nom: 'Jinx', victoires: 9, vivant: true, styles: ['AD critique', 'AD on-hit'] },
    { id: 'Garen', nom: 'Garen', victoires: 7, vivant: false, styles: ['AD bruiser'] },
    { id: 'Ahri', nom: 'Ahri', victoires: 6, vivant: true, styles: ['AP burst'] },
    { id: 'Thresh', nom: 'Thresh', victoires: 4, vivant: true, styles: ['Tank', 'Enchanteur'] },
    { id: 'Zed', nom: 'Zed', victoires: 3, vivant: false, styles: ['AD letalite'] },
    { id: 'Sett', nom: 'Sett', victoires: 2, vivant: true, styles: ['Tank HP'] },
    { id: 'Nami', nom: 'Nami', victoires: 1, vivant: true, styles: ['Enchanteur'] }
  ],
  // Evenements de la run, dans l'ordre, avec le rang du moment
  evenements: [
    { type: 'capture', nom: 'Garen', rang: { palier: 'Fer', division: 'III', lp: 20 } },
    { type: 'capture', nom: 'Jinx', rang: { palier: 'Fer', division: 'I', lp: 60 } },
    { type: 'capture', nom: 'Thresh', rang: { palier: 'Bronze', division: 'II', lp: 10 } },
    { type: 'capture', nom: 'Zed', rang: { palier: 'Bronze', division: 'I', lp: 70 } },
    { type: 'mort', nom: 'Zed', rang: { palier: 'Argent', division: 'III', lp: 35 } },
    { type: 'capture', nom: 'Sett', rang: { palier: 'Argent', division: 'I', lp: 50 } },
    { type: 'mort', nom: 'Garen', rang: { palier: 'Or', division: 'IV', lp: 15 } },
    { type: 'capture', nom: 'Nami', rang: { palier: 'Or', division: 'III', lp: 80 } }
  ]
};
