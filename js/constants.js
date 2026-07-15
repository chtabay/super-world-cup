// Dimensions logiques du terrain (unités monde). Terrain vertical comme sur NES :
// but adverse en haut, le nôtre en bas. Des murs entourent le terrain (pas de touches).
export const FIELD = {
  W: 760,
  H: 1500,
  WALL: 10,           // épaisseur de rebond des murs
  GOAL_W: 170,        // largeur des buts
  GOAL_DEPTH: 44,     // profondeur visuelle de la cage
  BOX_W: 380,         // surface de réparation
  BOX_H: 170,
};

export const TICK = 1 / 60;

export const PLAYER = {
  R: 13,              // rayon de collision
  SPEED: 168,         // vitesse de base (unités/s)
  GK_SPEED: 150,
  DRIBBLE_SLOW: 0.88, // malus de vitesse balle au pied
  SLIDE_SPEED: 330,
  SLIDE_TIME: 0.38,
  SLIDE_COOLDOWN: 0.65,
  STUN_TIME: 0.9,
  KICK_TIME: 0.22,
};

export const BALL = {
  R: 6,
  FRICTION: 0.985,     // par tick à 60Hz (au sol)
  WALL_BOUNCE: 0.55,
  PASS_SPEED: 430,
  SHOT_SPEED: 560,
  SUPER_SPEED: 820,
  VOLLEY_SPEED: 660,
  CHARGE_TIME: 0.85,   // temps de charge pour un super tir
  GRAVITY: 850,        // pour les balles aériennes (dégagements, centres)
  PUNT_SPEED: 440,
  PUNT_VZ: 290,
  GOAL_HEIGHT: 58,     // au-dessus : barre transversale
};

// Types de terrain (comme les stades variés de la NES)
export const FIELD_TYPES = {
  herbe: { label: 'HERBE',        friction: 0.985, spdMul: 1,    inertia: 0 },
  terre: { label: 'TERRE BATTUE', friction: 0.976, spdMul: 0.87, inertia: 0 },
  glace: { label: 'GLACE',        friction: 0.996, spdMul: 1.0,  inertia: 1 },
};

export const MATCH = {
  HALF_LENGTH: 90,     // secondes par mi-temps
  KICKOFF_FREEZE: 1.2,
};

// Directions 8-way : index dans les spritesheets PixelLab
export const DIRS = ['south','south-west','west','north-west','north','north-east','east','south-east'];

export function angleToDir8(a) {
  // a en radians, 0 = est, sens trigo écran (y vers le bas)
  const oct = Math.round(a / (Math.PI / 4)) & 7;
  // 0:est 1:sud-est 2:sud 3:sud-ouest 4:ouest 5:nord-ouest 6:nord 7:nord-est
  return ['east','south-east','south','south-west','west','north-west','north','north-east'][oct];
}

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
export const lerp = (a, b, t) => a + (b - a) * t;
