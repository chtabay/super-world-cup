// IA d'équipe : contrôle les joueurs CPU et les coéquipiers non contrôlés.
import { FIELD, PLAYER, BALL, dist, clamp } from './constants.js';
import { FORMATION } from './teams.js';
import { rng } from './game.js';

// paramètres par difficulté : 0 facile, 1 normal, 2 difficile
const DIFF = [
  { react: 0.55, slideProb: 0.010, shootRange: 0.24, superProb: 0.08, passSmart: 0.5, chasers: 1 },
  { react: 0.75, slideProb: 0.022, shootRange: 0.29, superProb: 0.18, passSmart: 0.75, chasers: 2 },
  { react: 0.95, slideProb: 0.038, shootRange: 0.34, superProb: 0.35, passSmart: 1.0, chasers: 2 },
];

export function aiUpdateSide(match, side) {
  const isHumanTeam = side === match.humanSide;
  const d = DIFF[isHumanTeam ? 1 : match.difficulty];

  for (const p of match.teamPlayers(side)) {
    if (isHumanTeam && p.idx === match.controlled && p.role !== 'GK') continue;
    if (p.state === 'slide' || p.state === 'stun' || p.state === 'dive') continue;
    if (p.role === 'GK') gkAI(match, p, d);
    else fieldAI(match, p, d, isHumanTeam);
  }
}

function homePos(match, p) {
  // position de formation, décalée élastiquement vers la balle
  const f = FORMATION[p.idx];
  const fx = p.side === 0 ? f.x : 1 - f.x;
  const fy = p.side === 0 ? f.y : 1 - f.y;
  const bx = match.ball.x, by = match.ball.y;
  let x = fx * FIELD.W + (bx - FIELD.W / 2) * 0.28;
  let y = fy * FIELD.H + (by - FIELD.H / 2) * 0.42;
  return { x: clamp(x, 30, FIELD.W - 30), y: clamp(y, 30, FIELD.H - 30) };
}

function seek(p, tx, ty, urgency = 1) {
  const dx = tx - p.x, dy = ty - p.y;
  const dd = Math.hypot(dx, dy);
  if (dd < 6) { p.aim.x = 0; p.aim.y = 0; return; }
  const m = Math.min(1, urgency);
  p.aim.x = (dx / dd) * m;
  p.aim.y = (dy / dd) * m;
}

function fieldAI(match, p, d, isHumanTeam) {
  const b = match.ball;
  const owner = b.owner;

  // ------ je porte la balle (CPU, ou gardien humain géré ailleurs)
  if (owner === p) {
    carrierAI(match, p, d, isHumanTeam);
    return;
  }

  const myTeamHas = owner && owner.side === p.side;
  const oppHas = owner && owner.side !== p.side;

  // ------ balle libre : le plus proche fonce dessus
  if (!owner) {
    // reprise de volée opportuniste : un centre aérien arrive près d'un attaquant bien placé
    if (p.role === 'FW' && b.lastKicker && b.lastKicker !== p && p.volleyT <= 0 &&
        Math.hypot(b.vx, b.vy) > 150 && b.z > 8) {
      const gy = match.goalYFor(p.side);
      if (dist(p.x, p.y, FIELD.W / 2, gy) < FIELD.H * 0.38 &&
          dist(p.x, p.y, b.x, b.y) < 110 && rng() < 0.010 + d.react * 0.014) {
        p.volleyT = 0.25;
      }
    }
    const mates = match.teamPlayers(p.side).filter(q => q.role !== 'GK');
    mates.sort((a, q) => dist(a.x, a.y, b.x, b.y) - dist(q.x, q.y, b.x, b.y));
    const rank = mates.indexOf(p);
    if (rank < 2) {
      // anticipe la trajectoire
      const t = Math.min(0.5, dist(p.x, p.y, b.x, b.y) / 400);
      seek(p, b.x + b.vx * t, b.y + b.vy * t, d.react + 0.25);
      return;
    }
    const h = homePos(match, p);
    seek(p, h.x, h.y, 0.8);
    return;
  }

  // ------ l'adversaire a la balle : presser / tacler
  if (oppHas) {
    // inutile de harceler le gardien porteur (intouchable) : on recule pour
    // couvrir le dégagement au lieu de s'empiler sur lui
    if (owner.role === 'GK') {
      const h = homePos(match, p);
      const mid = FIELD.H / 2;
      seek(p, h.x, (h.y + mid) / 2, 0.85);
      return;
    }
    const mates = match.teamPlayers(p.side).filter(q => q.role !== 'GK');
    mates.sort((a, q) => dist(a.x, a.y, owner.x, owner.y) - dist(q.x, q.y, owner.x, owner.y));
    const rank = mates.indexOf(p);
    if (rank < d.chasers) {
      seek(p, owner.x + owner.vx * 0.15, owner.y + owner.vy * 0.15, d.react + 0.2);
      const dd = dist(p.x, p.y, owner.x, owner.y);
      if (dd < 55 && p.slideCD <= 0 && rng() < d.slideProb) p.wantSlide = true;
      return;
    }
    // les autres coupent la ligne vers leur but
    const h = homePos(match, p);
    const gy = match.goalYFor(1 - p.side); // notre but
    seek(p, (h.x + owner.x) / 2, (h.y + gy) / 2 * 0 + h.y, 0.85);
    return;
  }

  // ------ mon équipe a la balle : soutien / démarquage
  if (myTeamHas) {
    const h = homePos(match, p);
    // les attaquants plongent vers le but adverse
    if (p.role === 'FW') {
      const gy = match.goalYFor(p.side);
      const targetY = h.y * 0.5 + (gy + match.attackDir(p.side) * -FIELD.H * 0.18) * 0.5;
      seek(p, h.x, targetY, 0.9);
    } else {
      seek(p, h.x, h.y, 0.8);
    }
    return;
  }
}

function carrierAI(match, p, d, isHumanTeam) {
  const b = match.ball;
  const gy = match.goalYFor(p.side);
  const gx = FIELD.W / 2;
  const distGoal = dist(p.x, p.y, gx, gy);

  // pression adverse ?
  let nearestOpp = Infinity;
  for (const q of match.players) {
    if (q.side === p.side || q.state === 'stun') continue;
    nearestOpp = Math.min(nearestOpp, dist(p.x, p.y, q.x, q.y));
  }

  // coéquipiers humains : jouer simple, remettre vite au joueur contrôlé
  if (isHumanTeam) {
    p.holdT = (p.holdT || 0) + 1 / 60;
    if (distGoal < FIELD.H * 0.22 && rng() < 0.02) { p.wantShoot = true; p.shootCharge = 0.4; p.holdT = 0; return; }
    if (p.holdT > 0.55 || nearestOpp < 45) { p.wantPass = true; p.holdT = 0; return; }
    seek(p, gx + (p.x < gx ? -120 : 120), gy + match.attackDir(p.side) * -FIELD.H * 0.3, 0.9);
    return;
  }
  p.holdT = 0;

  // tir ?
  if (distGoal < FIELD.H * d.shootRange) {
    const clearShot = nearestOpp > 40 || distGoal < FIELD.H * 0.16;
    if (clearShot && rng() < 0.014 + d.react * 0.012) {
      const superTry = rng() < d.superProb && distGoal < FIELD.H * 0.45;
      p.wantShoot = true;
      p.shootCharge = superTry ? BALL.CHARGE_TIME : 0.35;
      return;
    }
  }

  // passe si pressé
  if (nearestOpp < 55 && rng() < 0.08 * d.passSmart) {
    p.wantPass = true;
    return;
  }

  // dribble vers le but, en évitant l'adversaire le plus proche
  let ex = gx + (rng() - 0.5) * 40, ey = gy;
  let avoidX = 0, avoidY = 0;
  for (const q of match.players) {
    if (q.side === p.side) continue;
    const dd = dist(p.x, p.y, q.x, q.y);
    if (dd < 90 && dd > 1) {
      avoidX += (p.x - q.x) / dd * (90 - dd) / 90;
      avoidY += (p.y - q.y) / dd * (90 - dd) / 90;
    }
  }
  const dx = ex - p.x, dy = ey - p.y;
  const dd = Math.hypot(dx, dy) || 1;
  p.aim.x = dx / dd + avoidX * 1.1;
  p.aim.y = dy / dd + avoidY * 1.1;
  const m = Math.hypot(p.aim.x, p.aim.y) || 1;
  p.aim.x /= m; p.aim.y /= m;
}

function gkAI(match, p, d) {
  const b = match.ball;
  const ownGoalY = p.side === 0 ? FIELD.H : 0;
  const lineY = ownGoalY + (p.side === 0 ? -26 : 26);

  // gardien porteur : il garde la balle puis fait un grand dégagement aérien.
  // Le gardien humain dégage quand le joueur presse A/B (ou automatiquement au bout de 2.4 s).
  if (b.owner === p) {
    p.holdT = (p.holdT || 0) + 1 / 60;
    p.facing = p.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    p.aim.x = 0; p.aim.y = 0;
    const auto = p.side === match.humanSide ? 2.4 : 1.3;
    if (p.holdT > auto) {
      // sous pression (adversaire dans notre tiers) → grande relance ;
      // sinon, relance courte au sol la plupart du temps
      let pressure = 0;
      for (const o of match.players) {
        if (o.side === p.side) continue;
        const inOurThird = p.side === 0 ? o.y > FIELD.H * 0.66 : o.y < FIELD.H * 0.34;
        if (inOurThird) pressure++;
      }
      if (pressure >= 2 || rng() < 0.35) p.wantPunt = true;
      else p.wantThrow = true;
      p.holdT = 0;
    }
    return;
  }
  p.holdT = 0;

  const ballDist = dist(p.x, p.y, b.x, b.y);
  const ballComing = Math.sign(b.vy) === Math.sign(ownGoalY - b.y) && Math.abs(b.vy) > 40;
  const inMyHalf = p.side === 0 ? b.y > FIELD.H * 0.6 : b.y < FIELD.H * 0.4;

  // sortie sur balle libre proche (au sol seulement)
  if (!b.owner && ballDist < 110 && inMyHalf && Math.hypot(b.vx, b.vy) < 260 && b.z < 20) {
    seek(p, b.x, b.y, 1);
    return;
  }

  // sinon : suit la balle le long de la ligne. La lecture de trajectoire est
  // volontairement imparfaite (mélange position/prédiction) : un tir bien
  // croisé peut prendre le gardien à contre-pied.
  const spanHalf = FIELD.GOAL_W / 2 + 14;
  let predictX = b.x;
  if (ballComing && Math.abs(b.vy) > 60) {
    const t = (lineY - b.y) / b.vy;
    if (t > 0 && t < 1.6) predictX = b.x * 0.5 + (b.x + b.vx * t) * 0.5;
  }
  let tx = clamp(predictX, FIELD.W / 2 - spanHalf, FIELD.W / 2 + spanHalf);
  // avance un peu si la balle est dans la surface
  const advance = inMyHalf && ballDist < 260 ? (p.side === 0 ? -30 : 30) : 0;
  seek(p, tx, lineY + advance, d.react + 0.2);
}
