// 8 équipes nationales, palettes de recoloration des maillots.
// jersey: couleur principale (remplace le rouge du sprite source)
// shorts / accent : utilisés pour l'UI et les mini-joueurs du radar.
// special : tir spécial de l'équipe (déclenché sur super tir chargé ou reprise de volée)
export const TEAMS = [
  { id: 'FRA', name: 'FRANCE',    jersey: '#2244cc', shorts: '#ffffff', accent: '#e83030', flag: ['#2244cc','#ffffff','#e83030'], atk: 3, def: 3, spd: 3, special: { type: 'comete',  name: 'COMÈTE',  color: '#ffb030' } },
  { id: 'BRA', name: 'BRÉSIL',    jersey: '#f8d020', shorts: '#2244cc', accent: '#22a03a', flag: ['#22a03a','#f8d020','#2244cc'], atk: 5, def: 2, spd: 4, special: { type: 'banane',  name: 'BANANE',  color: '#70e070' } },
  { id: 'GER', name: 'ALLEMAGNE', jersey: '#f0f0f0', shorts: '#111111', accent: '#e8b020', flag: ['#111111','#e83030','#f8d020'], flagStyle: 'h', atk: 4, def: 4, spd: 2, special: { type: 'panzer',  name: 'PANZER',  color: '#c0c0d0' } },
  { id: 'ITA', name: 'ITALIE',    jersey: '#1a66d0', shorts: '#ffffff', accent: '#22a03a', flag: ['#22a03a','#ffffff','#e83030'], atk: 2, def: 5, spd: 3, special: { type: 'fantome', name: 'FANTÔME', color: '#80c0ff' } },
  { id: 'ESP', name: 'ESPAGNE',   jersey: '#d82020', shorts: '#1a2a66', accent: '#f8d020', flag: ['#d82020','#f8d020','#d82020'], atk: 4, def: 3, spd: 3, special: { type: 'zigzag',  name: 'ZIGZAG',  color: '#ff5050' } },
  { id: 'ENG', name: 'ANGLETERRE',jersey: '#ffffff', shorts: '#1a2a66', accent: '#d82020', flag: ['#ffffff','#d82020','#ffffff'], atk: 3, def: 4, spd: 3, special: { type: 'foudre',  name: 'FOUDRE',  color: '#f0f060' } },
  { id: 'ARG', name: 'ARGENTINE', jersey: '#7ec8f0', shorts: '#111111', accent: '#f8d020', flag: ['#7ec8f0','#ffffff','#7ec8f0'], flagStyle: 'h', atk: 5, def: 3, spd: 3, special: { type: 'tornade', name: 'TORNADE', color: '#50d0e0' } },
  { id: 'JPN', name: 'JAPON',     jersey: '#2a3a8c', shorts: '#ffffff', accent: '#e83030', flag: ['#ffffff','#e83030','#ffffff'], flagStyle: 'disc', atk: 3, def: 3, spd: 5, special: { type: 'eclair',  name: 'ÉCLAIR',  color: '#ffffff' } },
];

// Archétypes de joueurs (3 attaquants puis 3 défenseurs) : mêmes gabarits pour
// toutes les nations, seuls les noms changent — de légères différences qui
// créent de vrais choix de compo, façon NBA Jam.
export const ROSTER_TEMPLATE = [
  { pos: 'FW', spd: 5, sho: 3, tac: 1 },   // le sprinteur
  { pos: 'FW', spd: 3, sho: 5, tac: 1 },   // le sniper
  { pos: 'FW', spd: 4, sho: 4, tac: 2 },   // la star complète
  { pos: 'DF', spd: 2, sho: 2, tac: 5 },   // le tank
  { pos: 'DF', spd: 4, sho: 2, tac: 3 },   // le chien de garde rapide
  { pos: 'DF', spd: 3, sho: 4, tac: 3 },   // le relanceur qui frappe de loin
];

export const ROSTERS = {
  FRA: ['LA FUSÉE', 'LE CANON', 'LE MAGO', 'LE ROC', 'LE MUR', 'LE RENARD'],
  BRA: ['GINGA', 'CANHÃO', 'SAMBA', 'ROCHA', 'JAGUAR', 'CAPOEIRA'],
  GER: ['BLITZ', 'HAMMER', 'KAISER', 'BETON', 'WOLF', 'GRAF'],
  ITA: ['VELOCE', 'BOMBER', 'GENIO', 'ROCCIA', 'VOLPE', 'BARONE'],
  ESP: ['RAYO', 'TORO', 'DUENDE', 'ROBLE', 'LOBO', 'HIDALGO'],
  ENG: ['ROCKET', 'CANNON', 'DUKE', 'CASTLE', 'BULLDOG', 'KNIGHT'],
  ARG: ['ZURDO', 'PIBE', 'DIEZ', 'PAMPA', 'PUMA', 'CONDOR'],
  JPN: ['KAZE', 'TORA', 'RAIDEN', 'ISHI', 'NINJA', 'SHOGUN'],
};

export function getRoster(teamId) {
  return (ROSTERS[teamId] || ROSTERS.FRA).map((name, i) => ({ name, ...ROSTER_TEMPLATE[i] }));
}

// Formation 4 joueurs de champ + gardien, en fractions du terrain
// (x: 0..1 gauche→droite, y: 0..1 — 0 = but adverse, 1 = notre but)
export const FORMATION = [
  { role: 'GK', x: 0.50, y: 0.97 },
  { role: 'DF', x: 0.30, y: 0.78 },
  { role: 'DF', x: 0.70, y: 0.78 },
  { role: 'FW', x: 0.28, y: 0.45 },
  { role: 'FW', x: 0.68, y: 0.45 },
];

// Positions de coup d'envoi pour l'équipe qui engage (les attaquants au centre)
export const KICKOFF_FORMATION = [
  { role: 'GK', x: 0.50, y: 0.97 },
  { role: 'DF', x: 0.30, y: 0.80 },
  { role: 'DF', x: 0.70, y: 0.80 },
  { role: 'FW', x: 0.50, y: 0.515 },  // engage au point central
  { role: 'FW', x: 0.34, y: 0.56 },
];
