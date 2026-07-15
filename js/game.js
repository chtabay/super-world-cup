// Simulation de match déterministe (aucune dépendance au rendu / DOM).
// Toute la logique tourne à pas fixe (60 Hz) — prête pour un futur mode en ligne
// où les entrées des deux camps seraient échangées sur le réseau.
import { FIELD, PLAYER, BALL, MATCH, FIELD_TYPES, clamp, dist, lerp } from './constants.js';
import { FORMATION, KICKOFF_FORMATION, getRoster } from './teams.js';
import { aiUpdateSide } from './ai.js';

let seed = 12345;
export function rng() {
  // PRNG déterministe (mulberry32)
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function setSeed(s) { seed = s; }

export class Match {
  /**
   * @param {object} o
   * @param {object} o.home  équipe côté bas (side 0)
   * @param {object} o.away  équipe côté haut (side 1)
   * @param {number|null} o.humanSide  0, 1 ou null (démo IA vs IA)
   * @param {number} o.difficulty  0 facile, 1 normal, 2 difficile
   * @param {object|null} o.lineups  {0: [DF,DF,FW,FW], 1: [...]} entrées du roster ;
   *                                 un camp absent reçoit une compo aléatoire valide
   */
  constructor({ home, away, humanSide = 0, difficulty = 1, fieldType = null, lineups = null }) {
    this.teams = [home, away];
    this.humanSide = humanSide;
    this.difficulty = difficulty;
    this.fieldType = fieldType || ['herbe', 'herbe', 'terre', 'glace'][(rng() * 4) | 0];
    this.fmod = FIELD_TYPES[this.fieldType];
    this.score = [0, 0];
    this.half = 1;
    this.timeLeft = MATCH.HALF_LENGTH;
    this.phase = 'kickoff';       // kickoff | play | goal | halftime | fulltime
    this.phaseT = MATCH.KICKOFF_FREEZE;
    this.kickoffSide = 0;
    this.controlled = -1;         // index du joueur contrôlé (équipe humaine)
    this.charge = 0;              // charge de tir du joueur humain
    this.lastScorer = -1;
    this.scorer = null;           // joueur qui vient de marquer (célébration)
    this.events = [];             // consommés par le rendu/audio à chaque tick
    this.tick = 0;

    this.ball = {
      x: FIELD.W / 2, y: FIELD.H / 2, vx: 0, vy: 0,
      z: 0, vz: 0,                       // hauteur (dégagements, centres)
      owner: null, noPickup: 0, lastKicker: null,
      superShot: false, spin: 0, special: null, specialT: 0, flightT: 0,
    };

    // compos : ordre [DF, DF, FW, FW] pour les index 1..4 de la formation
    this.lineups = [null, null].map((_, side) => {
      if (lineups && lineups[side]) return lineups[side];
      // compo aléatoire valide : 2 DF + 2 FW piochés dans le roster
      const roster = getRoster(this.teams[side].id);
      const fws = roster.filter(r => r.pos === 'FW');
      const dfs = roster.filter(r => r.pos === 'DF');
      const pick2 = arr => { const a = [...arr]; a.splice((rng() * a.length) | 0, 1); if (a.length > 2) a.splice((rng() * a.length) | 0, 1); return a; };
      return [...pick2(dfs), ...pick2(fws)];
    });

    this.players = [];
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < FORMATION.length; i++) {
        const entry = i === 0 ? null : this.lineups[side][i - 1];
        this.players.push({
          side, idx: i, role: FORMATION[i].role,
          name: entry ? entry.name : this.teams[side].id + ' GK',
          pstats: entry ? { spd: entry.spd, sho: entry.sho, tac: entry.tac } : { spd: 3, sho: 3, tac: 3 },
          x: 0, y: 0, vx: 0, vy: 0,
          facing: side === 0 ? -Math.PI / 2 : Math.PI / 2,
          state: 'idle', stateT: 0, slideCD: 0, animT: 0,
          aim: { x: 0, y: 0 },     // intention de déplacement (IA ou humain)
          wantPass: false, wantShoot: false, wantSlide: false, wantPunt: false, wantThrow: false,
          shootCharge: 0, volleyT: 0, holdT: 0,
        });
      }
    }
    this.resetPositions(this.kickoffSide);
    this._pickControlled(true);
  }

  emit(type, data) { this.events.push({ type, ...data }); }

  attackDir(side) { return side === 0 ? -1 : 1; } // équipe 0 attaque vers y=0
  goalYFor(side) { return side === 0 ? 0 : FIELD.H; } // but visé par `side`
  teamPlayers(side) { return this.players.filter(p => p.side === side); }
  gk(side) { return this.players[side * FORMATION.length]; }

  resetPositions(kickoffSide) {
    for (const p of this.players) {
      const engages = p.side === kickoffSide;
      const f = (engages ? KICKOFF_FORMATION : FORMATION)[p.idx];
      // side 0 : formation en bas (y proche de H). side 1 : miroir.
      const fx = p.side === 0 ? f.x : 1 - f.x;
      const fy = p.side === 0 ? f.y : 1 - f.y;
      p.x = fx * FIELD.W;
      p.y = fy * FIELD.H;
      p.vx = p.vy = 0;
      p.state = 'idle'; p.stateT = 0; p.slideCD = 0;
      p.facing = p.side === 0 ? -Math.PI / 2 : Math.PI / 2;
      p.wantPass = p.wantShoot = p.wantSlide = p.wantPunt = p.wantThrow = false;
      p.shootCharge = 0; p.volleyT = 0; p.holdT = 0;
    }
    const b = this.ball;
    b.x = FIELD.W / 2; b.y = FIELD.H / 2;
    b.vx = b.vy = 0; b.z = 0; b.vz = 0;
    b.owner = null; b.noPickup = 0; b.superShot = false; b.spin = 0; b.gkTried = false;
    b.special = null; b.specialT = 0; b.flightT = 0;
    // le joueur qui engage reçoit la balle
    const kicker = this.teamPlayers(kickoffSide).find(p => p.idx === 3);
    if (kicker) { kicker.x = FIELD.W / 2; kicker.y = FIELD.H / 2 + this.attackDir(kickoffSide) * -26; this._give(kicker); }
    this._pickControlled(true);
  }

  _give(p) {
    const b = this.ball;
    b.owner = p;
    b.vx = b.vy = 0; b.z = 0; b.vz = 0;
    b.superShot = false;
    b.special = null;
    b.gkTried = false;
  }

  /** Entrées humaines pour ce tick. */
  setHumanInput(inp) {
    if (this.humanSide === null) return;
    const p = this.players[this.humanSide * FORMATION.length + this.controlled];
    if (!p) return;
    const iOwn = this.ball.owner && this.ball.owner.side === this.humanSide;
    p.aim.x = inp.moveX; p.aim.y = inp.moveY;

    const myGK = this.gk(this.humanSide);
    if (this.ball.owner === myGK) {
      // notre gardien a la balle : A = grande relance, B = passe courte au sol
      if (inp.aPressed) { myGK.wantPunt = true; this.charge = 0; return; }
      if (inp.bPressed) { myGK.wantThrow = true; this.charge = 0; return; }
    }

    if (this.ball.owner === p) {
      // porteur : A charge le tir, relâcher = tir ; B = passe
      if (inp.aHeld) this.charge = Math.min(BALL.CHARGE_TIME, this.charge + 1 / 60);
      if (inp.aReleased && this.charge > 0) { p.wantShoot = true; p.shootCharge = this.charge; this.charge = 0; }
      if (inp.bPressed) { p.wantPass = true; this.charge = 0; }
    } else {
      this.charge = 0;
      if (inp.aPressed) {
        // reprise de volée si une balle libre arrive à portée, sinon tacle
        const b = this.ball;
        if (!b.owner && dist(p.x, p.y, b.x, b.y) < 110 && Math.hypot(b.vx, b.vy) > 130) {
          p.volleyT = 0.28;
        } else {
          p.wantSlide = true;
        }
      }
      if (inp.bPressed && !iOwn) this._pickControlled(false, true); // B = changer de joueur
    }
  }

  _pickControlled(force = false, cycle = false) {
    if (this.humanSide === null) return;
    const side = this.humanSide;
    const mine = this.teamPlayers(side).filter(p => p.role !== 'GK');
    if (this.ball.owner && this.ball.owner.side === side && this.ball.owner.role !== 'GK') {
      this.controlled = this.ball.owner.idx;
      return;
    }
    const cur = this.players[side * FORMATION.length + this.controlled];
    let best = null, bd = Infinity;
    for (const p of mine) {
      const d = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (d < bd) { bd = d; best = p; }
    }
    if (cycle && cur) {
      // changer vers le plus proche qui n'est pas l'actuel
      let alt = null, ad = Infinity;
      for (const p of mine) {
        if (p === cur) continue;
        const d = dist(p.x, p.y, this.ball.x, this.ball.y);
        if (d < ad) { ad = d; alt = p; }
      }
      if (alt) { this.controlled = alt.idx; return; }
    }
    if (force || !cur) { this.controlled = best ? best.idx : 1; return; }
    // hystérésis : ne change que si un coéquipier est nettement plus proche
    const curD = dist(cur.x, cur.y, this.ball.x, this.ball.y);
    if (best && best !== cur && bd < curD * 0.7 - 12) this.controlled = best.idx;
  }

  step() {
    this.tick++;
    this.events.length = 0;
    const dt = 1 / 60;

    if (this.phase !== 'play') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        switch (this.phase) {
          case 'goal':
          case 'halftime':
            this.phase = 'kickoff'; this.phaseT = MATCH.KICKOFF_FREEZE;
            this.resetPositions(this.kickoffSide);
            this.emit('whistle');
            break;
          case 'kickoff':
            this.phase = 'play';
            break;
          case 'fulltime':
            this.phaseT = 0;
            break;
        }
      }
      if (this.phase !== 'play') return;
    }

    // --- temps de jeu
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      if (this.half === 1) {
        this.half = 2;
        this.timeLeft = MATCH.HALF_LENGTH;
        this.kickoffSide = 1;
        this.phase = 'halftime'; this.phaseT = 3;
        this.resetPositions(1);
        this.emit('whistle', { long: true });
        return;
      } else {
        this.phase = 'fulltime'; this.phaseT = 5;
        this.emit('whistle', { long: true });
        this.emit('fulltime');
        return;
      }
    }

    // --- IA (contrôle tous les joueurs non humains + coéquipiers)
    aiUpdateSide(this, 0);
    aiUpdateSide(this, 1);

    // --- joueurs
    for (const p of this.players) this._stepPlayer(p, dt);

    // --- actions demandées
    for (const p of this.players) {
      if (p.wantPass) { p.wantPass = false; this._doPass(p); }
      if (p.wantShoot) { p.wantShoot = false; this._doShoot(p, p.shootCharge); p.shootCharge = 0; }
      if (p.wantSlide) { p.wantSlide = false; this._doSlide(p); }
      if (p.wantPunt) { p.wantPunt = false; this._doPunt(p); }
      if (p.wantThrow) { p.wantThrow = false; this._doThrow(p); }
    }

    this._stepBall(dt);
    this._pickControlled();
  }

  _stepPlayer(p, dt) {
    p.slideCD = Math.max(0, p.slideCD - dt);
    p.volleyT = Math.max(0, p.volleyT - dt);
    p.animT += dt;

    if (p.state === 'dive') {
      // plongeon du gardien : il glisse vers le point d'interception
      p.stateT -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      if (p.stateT <= 0) { p.state = 'idle'; p.vx = p.vy = 0; }
      this._clampPlayer(p);
      return;
    }
    if (p.state === 'stun') {
      p.stateT -= dt;
      p.vx *= 0.9; p.vy *= 0.9;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.stateT <= 0) p.state = 'idle';
      this._clampPlayer(p);
      return;
    }
    if (p.state === 'slide') {
      p.stateT -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      // le tacle peut voler la balle — sauf au gardien : ballon en main, il est
      // intouchable (comme sur NES). Le tacleur rebondit sur lui.
      const b = this.ball;
      if (b.owner && b.owner.role === 'GK' && b.owner.side !== p.side &&
          dist(p.x, p.y, b.owner.x, b.owner.y) < PLAYER.R * 2.1) {
        const d = Math.max(1, dist(p.x, p.y, b.owner.x, b.owner.y));
        p.state = 'idle'; p.stateT = 0;
        p.vx = (p.x - b.owner.x) / d * 140;
        p.vy = (p.y - b.owner.y) / d * 140;
        this.emit('bounce');
      } else if (b.owner && b.owner.side !== p.side && dist(p.x, p.y, b.owner.x, b.owner.y) < PLAYER.R * 2.1) {
        const victim = b.owner;
        victim.state = 'stun'; victim.stateT = PLAYER.STUN_TIME;
        victim.stunKind = 'hit';
        victim.vx = p.vx * 0.35; victim.vy = p.vy * 0.35;
        b.owner = null;
        b.vx = p.vx * 0.45 + (rng() - 0.5) * 60;
        b.vy = p.vy * 0.45 + (rng() - 0.5) * 60;
        b.noPickup = 0.12; b.lastKicker = p; b.gkTried = false;
        this.emit('tackle', { x: victim.x, y: victim.y, key: victim.side * 5 + victim.idx });
      } else if (!b.owner && dist(p.x, p.y, b.x, b.y) < PLAYER.R + BALL.R + 4 && b.noPickup <= 0) {
        this._give(p);
        this.emit('steal', { x: p.x, y: p.y, key: p.side * 5 + p.idx });
      }
      if (p.stateT <= 0) { p.state = 'idle'; p.vx = p.vy = 0; }
      this._clampPlayer(p);
      return;
    }
    if (p.state === 'kick') {
      p.stateT -= dt;
      if (p.stateT <= 0) p.state = 'idle';
    }

    // déplacement normal
    const isGK = p.role === 'GK';
    let sp = isGK ? PLAYER.GK_SPEED : PLAYER.SPEED;
    const stats = this.teams[p.side];
    sp *= 1 + (stats.spd - 3) * 0.035;
    sp *= 1 + (p.pstats.spd - 3) * 0.045;   // stat individuelle du joueur
    sp *= this.fmod.spdMul;
    if (this.ball.owner === p) sp *= PLAYER.DRIBBLE_SLOW;
    if (p === this._humanPlayer() && this.charge > 0) sp *= 0.55; // on ralentit en chargeant

    const ax = p.aim.x, ay = p.aim.y;
    const am = Math.hypot(ax, ay);
    let tvx = 0, tvy = 0;
    if (am > 0.05) {
      tvx = (ax / (am > 1 ? am : 1)) * sp * Math.min(1, am);
      tvy = (ay / (am > 1 ? am : 1)) * sp * Math.min(1, am);
      p.facing = Math.atan2(tvy, tvx);
    }
    if (this.fmod.inertia) {
      // glace : on glisse, les changements de direction sont mous
      p.vx += (tvx - p.vx) * 0.055;
      p.vy += (tvy - p.vy) * 0.055;
    } else {
      p.vx = tvx; p.vy = tvy;
    }
    const moving = Math.hypot(p.vx, p.vy) > 25;
    if (moving && p.state === 'idle') p.state = 'run';
    if (!moving && p.state === 'run') p.state = 'idle';
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // collisions entre joueurs (poussée douce)
    for (const q of this.players) {
      if (q === p) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      const min = PLAYER.R * 1.7;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = (p.x - q.x) / d, ny = (p.y - q.y) / d;
        p.x += nx * push; p.y += ny * push;
        q.x -= nx * push; q.y -= ny * push;
      }
    }
    this._clampPlayer(p);
  }

  _humanPlayer() {
    if (this.humanSide === null) return null;
    return this.players[this.humanSide * FORMATION.length + this.controlled];
  }

  _clampPlayer(p) {
    p.x = clamp(p.x, PLAYER.R, FIELD.W - PLAYER.R);
    p.y = clamp(p.y, PLAYER.R, FIELD.H - PLAYER.R);
  }

  _doPass(p) {
    if (this.ball.owner !== p) return;
    // meilleure cible : coéquipier dans la direction du regard / du stick
    const mates = this.teamPlayers(p.side).filter(q => q !== p);
    const dirX = Math.cos(p.facing), dirY = Math.sin(p.facing);
    let best = null, bs = -Infinity;
    for (const m of mates) {
      const dx = m.x - p.x, dy = m.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d < 20) continue;
      const dot = (dx * dirX + dy * dirY) / d;   // -1..1
      const fwd = -(m.y - p.y) * this.attackDir(p.side) > -40 ? 0.25 : 0; // léger bonus vers l'avant
      const score = dot * 2 + fwd - d / 900 - (m.role === 'GK' ? 1.2 : 0);
      if (score > bs) { bs = score; best = m; }
    }
    if (!best) return;
    const lead = 0.22; // anticipe le déplacement du receveur
    const tx = best.x + best.vx * lead, ty = best.y + best.vy * lead;
    const d = dist(p.x, p.y, tx, ty);
    const b = this.ball;
    b.owner = null;
    b.x = p.x + (tx - p.x) / d * (PLAYER.R + BALL.R + 2);
    b.y = p.y + (ty - p.y) / d * (PLAYER.R + BALL.R + 2);
    if (d > 320) {
      // passe longue = centre en cloche (reprise de volée possible à la réception !)
      b.z = 10; b.vz = 240;
      const flight = 2 * 240 / BALL.GRAVITY;
      const sp = clamp(d / flight, 320, 720);
      b.vx = (tx - b.x) / d * sp;
      b.vy = (ty - b.y) / d * sp;
    } else {
      b.vx = (tx - b.x) / d * BALL.PASS_SPEED;
      b.vy = (ty - b.y) / d * BALL.PASS_SPEED;
    }
    b.noPickup = 0.15; b.lastKicker = p; b.superShot = false; b.gkTried = false;
    p.state = 'kick'; p.stateT = PLAYER.KICK_TIME;
    p.facing = Math.atan2(ty - p.y, tx - p.x);
    if (p.side === this.humanSide) this.controlled = best.idx;
    this.emit('pass');
  }

  /** Direction de tir : l'humain vise avec le stick, l'IA choisit un coin. */
  _shotAngle(p, isSuper) {
    const gy = this.goalYFor(p.side);
    const gx = FIELD.W / 2;
    const distGoal = dist(p.x, p.y, gx, gy);
    const stats = this.teams[p.side];
    const isHumanCtrl = p.side === this.humanSide && p.idx === this.controlled;
    let aimX;
    if (isHumanCtrl) {
      // le stick gauche/droite pendant le tir vise le poteau
      aimX = gx + clamp(p.aim.x, -1, 1) * FIELD.GOAL_W * 0.60;
    } else {
      aimX = gx + (rng() < 0.5 ? -1 : 1) * (0.2 + rng() * 0.5) * FIELD.GOAL_W * 0.60;
    }
    // dispersion selon distance + stat d'attaque de l'équipe + tir du joueur
    const spread = (distGoal / FIELD.H) * (1 - (stats.atk - 3) * 0.08)
      * (1 - (p.pstats.sho - 3) * 0.10) * (isSuper ? 0.3 : 0.8);
    aimX += (rng() - 0.5) * FIELD.GOAL_W * spread;
    return Math.atan2(gy - p.y, aimX - p.x);
  }

  /** Configure la balle pour le tir spécial de l'équipe. */
  _applySpecial(p) {
    const b = this.ball;
    const sp = this.teams[p.side].special;
    b.superShot = true;
    b.special = { type: sp.type, name: sp.name, color: sp.color, baseAng: Math.atan2(b.vy, b.vx) };
    b.specialT = 0;
    b.spin = 0;
    const cur = Math.hypot(b.vx, b.vy);
    let mul = 1;
    switch (sp.type) {
      case 'comete': mul = 1.12; break;                            // pure vitesse
      case 'banane': b.spin = (p.x < FIELD.W / 2 ? 1 : -1) * 440; break;
      case 'tornade': b.spin = (p.x < FIELD.W / 2 ? -1 : 1) * 500; mul = 1.05; break;
      case 'panzer': mul = 0.92; break;                            // lourd mais renverse tout
      case 'foudre': mul = 0.6; break;                             // part lentement puis accélère
      case 'fantome': break;                                       // invisible par intermittence
      case 'zigzag': break;
      case 'eclair': break;
    }
    b.vx *= mul; b.vy *= mul;
    this.emit('super', { name: sp.name, color: sp.color });
  }

  _doShoot(p, charge = 0) {
    if (this.ball.owner !== p) return;
    const gy = this.goalYFor(p.side);
    const distGoal = dist(p.x, p.y, FIELD.W / 2, gy);
    const isSuper = charge >= BALL.CHARGE_TIME - 0.01 && distGoal < FIELD.H * 0.62;
    const ang = this._shotAngle(p, isSuper);
    const b = this.ball;
    const shoMul = 1 + (p.pstats.sho - 3) * 0.035;
    const speed = (isSuper ? BALL.SUPER_SPEED : BALL.SHOT_SPEED * (0.75 + 0.25 * Math.min(1, charge / BALL.CHARGE_TIME + 0.4))) * shoMul;
    b.owner = null;
    b.x = p.x + Math.cos(ang) * (PLAYER.R + BALL.R + 2);
    b.y = p.y + Math.sin(ang) * (PLAYER.R + BALL.R + 2);
    b.vx = Math.cos(ang) * speed;
    b.vy = Math.sin(ang) * speed;
    b.noPickup = 0.18; b.lastKicker = p; b.gkTried = false;
    b.superShot = false; b.special = null; b.spin = 0;
    p.state = 'kick'; p.stateT = PLAYER.KICK_TIME;
    p.facing = ang;
    if (isSuper) this._applySpecial(p);
    else this.emit('kick');
  }

  /** Reprise de volée : frappe directe sur une balle libre en mouvement.
      Sur une passe d'un coéquipier ou une balle aérienne → tir spécial (comme sur NES). */
  _doVolley(p) {
    const b = this.ball;
    if (b.owner || p.volleyT <= 0) return;
    p.volleyT = 0;
    // seule une reprise sur ballon AÉRIEN (centre, dégagement) déclenche le tir
    // spécial — comme les reprises acrobatiques de la NES
    const isSuper = b.z > 14;
    const ang = this._shotAngle(p, isSuper);
    const speed = (isSuper ? BALL.SUPER_SPEED : BALL.VOLLEY_SPEED) * (1 + (p.pstats.sho - 3) * 0.035);
    b.owner = null;
    b.x = p.x + Math.cos(ang) * (PLAYER.R + BALL.R + 2);
    b.y = p.y + Math.sin(ang) * (PLAYER.R + BALL.R + 2);
    b.z = Math.min(b.z, 18); b.vz = b.z > 0 ? 40 : 0;
    b.vx = Math.cos(ang) * speed;
    b.vy = Math.sin(ang) * speed;
    b.noPickup = 0.18; b.lastKicker = p; b.gkTried = false;
    b.superShot = false; b.special = null; b.spin = 0;
    p.state = 'kick'; p.stateT = PLAYER.KICK_TIME + 0.08;
    p.facing = ang;
    this.emit('volley');
    if (isSuper) this._applySpecial(p);
    else this.emit('kick');
  }

  /** Relance courte du gardien : passe au sol vers le coéquipier proche le mieux démarqué. */
  _doThrow(p) {
    const b = this.ball;
    if (b.owner !== p) return;
    const mates = this.teamPlayers(p.side).filter(q => q !== p && q.role !== 'GK');
    mates.sort((a, q) => dist(a.x, a.y, p.x, p.y) - dist(q.x, q.y, p.x, p.y));
    // préfère un receveur proche qui n'est pas marqué de trop près
    const free = mates.find(mm => {
      let no = Infinity;
      for (const o of this.players) if (o.side !== p.side && o.role !== 'GK') no = Math.min(no, dist(o.x, o.y, mm.x, mm.y));
      return no > 70;
    });
    const t = free || mates[0];
    const lead = 0.15;
    const tx = t.x + t.vx * lead, ty = t.y + t.vy * lead;
    const d = Math.max(1, dist(p.x, p.y, tx, ty));
    b.owner = null;
    b.x = p.x + (tx - p.x) / d * (PLAYER.R + BALL.R + 2);
    b.y = p.y + (ty - p.y) / d * (PLAYER.R + BALL.R + 2);
    b.vx = (tx - b.x) / d * 370;
    b.vy = (ty - b.y) / d * 370;
    b.z = 0; b.vz = 0;
    b.noPickup = 0.12; b.lastKicker = p; b.gkTried = false;
    b.superShot = false; b.special = null; b.spin = 0;
    p.state = 'kick'; p.stateT = 0.25; p.holdT = 0;
    p.facing = Math.atan2(ty - p.y, tx - p.x);
    if (p.side === this.humanSide) this.controlled = t.idx;
    this.emit('pass');
  }

  /** Dégagement du gardien : longue balle aérienne vers le coéquipier le plus avancé. */
  _doPunt(p) {
    const b = this.ball;
    if (b.owner !== p) return;
    const mates = this.teamPlayers(p.side).filter(q => q !== p && q.role !== 'GK');
    const dir = this.attackDir(p.side);
    mates.sort((a, q) => (a.y - q.y) * -dir);          // le plus avancé d'abord
    const t = mates[0];
    const tx = clamp(t.x + (rng() - 0.5) * 120, 50, FIELD.W - 50);
    const ty = clamp(t.y + dir * 60, 60, FIELD.H - 60);
    const fwd = p.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    b.owner = null;
    b.x = p.x + Math.cos(fwd) * (PLAYER.R + BALL.R + 2);
    b.y = p.y + Math.sin(fwd) * (PLAYER.R + BALL.R + 2);
    const d = Math.max(1, dist(b.x, b.y, tx, ty));
    b.z = 12; b.vz = BALL.PUNT_VZ;
    const flight = 2 * BALL.PUNT_VZ / BALL.GRAVITY;    // temps de vol balistique
    const speed = clamp(d / flight, 240, 540);
    b.vx = (tx - b.x) / d * speed;
    b.vy = (ty - b.y) / d * speed;
    b.noPickup = 0.25; b.lastKicker = p; b.gkTried = false;
    b.superShot = false; b.special = null; b.spin = 0;
    p.state = 'kick'; p.stateT = 0.3; p.holdT = 0;
    p.facing = fwd;
    this.emit('punt');
  }

  _doSlide(p) {
    if (p.state !== 'idle' && p.state !== 'run') return;
    if (p.slideCD > 0 || this.ball.owner === p) return;
    let ang = p.facing;
    // aide : si la balle/porteur est proche, on oriente le tacle vers elle
    const b = this.ball;
    const tx = b.owner ? b.owner.x : b.x, ty = b.owner ? b.owner.y : b.y;
    if (dist(p.x, p.y, tx, ty) < 150) ang = Math.atan2(ty - p.y, tx - p.x);
    const tacMul = 1 + (p.pstats.tac - 3) * 0.06;
    p.state = 'slide';
    p.stateT = PLAYER.SLIDE_TIME;
    p.slideCD = PLAYER.SLIDE_TIME + PLAYER.SLIDE_COOLDOWN * (1 - (p.pstats.tac - 3) * 0.12);
    p.vx = Math.cos(ang) * PLAYER.SLIDE_SPEED * tacMul;
    p.vy = Math.sin(ang) * PLAYER.SLIDE_SPEED * tacMul;
    p.facing = ang;
    this.emit('slide');
  }

  _stepBall(dt) {
    const b = this.ball;
    b.noPickup = Math.max(0, b.noPickup - dt);

    if (b.owner) {
      const o = b.owner;
      b.flightT = 0;
      if (o.state === 'stun') { b.owner = null; }
      else {
        b.x = o.x + Math.cos(o.facing) * (PLAYER.R + BALL.R + 1);
        b.y = o.y + Math.sin(o.facing) * (PLAYER.R + BALL.R + 1);
        b.vx = o.vx; b.vy = o.vy; b.z = 0; b.vz = 0;
        return;
      }
    }
    b.flightT += dt;

    // --- comportement des tirs spéciaux
    if (b.special) {
      b.specialT += dt;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 60) {
        switch (b.special.type) {
          case 'zigzag': {
            const a = b.special.baseAng + Math.sin(b.specialT * 16) * 0.55;
            b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
            break;
          }
          case 'foudre': {
            const ns = Math.min(1050, sp + 1100 * dt);   // accélère en vol
            b.vx *= ns / sp; b.vy *= ns / sp;
            break;
          }
          case 'eclair': {
            const pulse = Math.sin(b.specialT * 22) > 0 ? 1080 : 460;  // avance par à-coups
            b.vx *= pulse / sp; b.vy *= pulse / sp;
            break;
          }
        }
      }
    }
    // effet enroulé (banane / tornade / super générique)
    if (b.superShot && b.spin) {
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 60) {
        const a = Math.atan2(b.vy, b.vx) + (b.spin / sp) * dt;
        b.vx = Math.cos(a) * sp;
        b.vy = Math.sin(a) * sp;
      }
    }

    // --- hauteur (dégagements, centres)
    if (b.z > 0 || b.vz !== 0) {
      b.z += b.vz * dt;
      b.vz -= BALL.GRAVITY * dt;
      if (b.z <= 0) {
        b.z = 0;
        if (b.vz < -110) {
          // la pelouse absorbe l'élan : le ballon reste contrôlable à la retombée
          b.vz = -b.vz * 0.40;
          b.vx *= 0.52;
          b.vy *= 0.52;
          this.emit('bounce');
        } else b.vz = 0;
      }
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const fr = b.z > 0 ? 0.999 : this.fmod.friction;  // presque pas de freinage en l'air
    b.vx *= fr;
    b.vy *= fr;
    if (Math.hypot(b.vx, b.vy) < 8 && b.z <= 0) { b.vx = b.vy = 0; b.superShot = false; b.special = null; }

    // --- BUT ? (sous la barre uniquement)
    const inMouth = b.x > (FIELD.W - FIELD.GOAL_W) / 2 && b.x < (FIELD.W + FIELD.GOAL_W) / 2;
    const underBar = b.z < BALL.GOAL_HEIGHT;
    if (b.y < BALL.R && inMouth && underBar) { this._goal(0); return; }   // but du haut : équipe 0 marque
    if (b.y > FIELD.H - BALL.R && inMouth && underBar) { this._goal(1); return; }

    // --- murs (et barre transversale si la balle arrive trop haut)
    let bounced = false;
    if (b.x < BALL.R) { b.x = BALL.R; b.vx = Math.abs(b.vx) * BALL.WALL_BOUNCE; bounced = true; }
    if (b.x > FIELD.W - BALL.R) { b.x = FIELD.W - BALL.R; b.vx = -Math.abs(b.vx) * BALL.WALL_BOUNCE; bounced = true; }
    if (b.y < BALL.R && (!inMouth || !underBar)) { b.y = BALL.R; b.vy = Math.abs(b.vy) * BALL.WALL_BOUNCE; bounced = true; }
    if (b.y > FIELD.H - BALL.R && (!inMouth || !underBar)) { b.y = FIELD.H - BALL.R; b.vy = -Math.abs(b.vy) * BALL.WALL_BOUNCE; bounced = true; }
    if (bounced) { b.superShot = false; b.special = null; if (Math.hypot(b.vx, b.vy) > 60) this.emit('bounce'); }

    const ballSpeed = Math.hypot(b.vx, b.vy);

    // --- le gardien plonge sur un tir cadré (interception physique, plus de magie)
    if (!b.gkTried && ballSpeed > 240 && b.lastKicker && b.flightT > 0.10 && b.z < 85) {
      const gk = this.gk(1 - b.lastKicker.side);
      if (gk && gk.state !== 'stun' && gk.state !== 'dive' && b.lastKicker.side !== gk.side && Math.abs(b.vy) > 40) {
        const tc = (gk.y - b.y) / b.vy;
        if (tc > 0 && tc < 0.30 && Math.abs(gk.y - this.goalYFor(b.lastKicker.side)) < 110) {
          // point d'interception estimé, avec une erreur de lecture
          const err = (rng() - 0.5) * (gk.side === this.humanSide ? 34 : Math.max(14, 44 - this.difficulty * 12));
          const xTrue = b.x + b.vx * tc;
          // ne plonge que si le ballon file vers la cage (ou juste à côté)
          const onTarget = Math.abs(xTrue - FIELD.W / 2) <= FIELD.GOAL_W / 2 + 34;
          const xAt = xTrue + err;
          const yAt = b.y + b.vy * tc;
          const dx = xAt - gk.x, dyi = yAt - gk.y;
          const dd = Math.hypot(dx, dyi);
          b.gkTried = true;
          if (onTarget && dd < 125) {
            gk.state = 'dive';
            gk.stateT = Math.max(0.3, tc + 0.15);
            gk.diveDist = dd;   // plus le plongeon est long, plus l'arrêt est dur
            // contre-pied : plus le tir est croisé, plus le gardien risque de
            // plonger du mauvais côté — c'est là que se marquent les buts
            const wrongProb = clamp((dd - 18) / 130, 0, 0.8) *
              (gk.side === this.humanSide ? 1 : 1 - this.difficulty * 0.12);
            const wrongFoot = rng() < wrongProb;
            const ddx = wrongFoot ? -dx : dx;
            const diveSpeed = Math.min(600, dd / Math.max(tc, 0.1));
            gk.vx = ddx / (dd || 1) * diveSpeed;
            gk.vy = dyi / (dd || 1) * diveSpeed;
            gk.facing = Math.atan2(dyi, ddx);
            this.emit('dive');
          }
        }
      }
    }

    // --- reprise de volée : un joueur avec la fenêtre ouverte touche une balle libre.
    // Le ballon doit avoir un peu voyagé : pas de contre instantané à bout portant,
    // et un dégagement du gardien ne se reprend qu'une fois retombé loin de sa cage.
    const volleyable = b.flightT > 0.18 &&
      !(b.lastKicker && b.lastKicker.role === 'GK' && b.flightT < 0.55);
    if (volleyable) {
      for (const p of this.players) {
        if (p.volleyT <= 0 || p.role === 'GK' || p.state === 'stun' || p.state === 'slide') continue;
        if (b.lastKicker === p) continue;
        if (b.z > 75) continue;
        if (dist(p.x, p.y, b.x, b.y) < PLAYER.R + BALL.R + 16) {
          this._doVolley(p);
          return;
        }
      }
    }

    // --- récupération / contact
    if (b.noPickup > 0) return;
    for (const p of this.players) {
      if (p.state === 'stun') continue;
      const isGK = p.role === 'GK';
      const reach = PLAYER.R + BALL.R + (isGK ? (p.state === 'dive' ? 15 : 6) : 2);
      if (dist(p.x, p.y, b.x, b.y) > reach) continue;
      if (b.z > (isGK ? 55 : 24)) continue;               // balle trop haute
      if (b.lastKicker === p && ballSpeed > 50) continue;

      if (isGK && ballSpeed > 220 && b.lastKicker && b.lastKicker.side !== p.side) {
        this._gkSave(p, ballSpeed);
        return;
      }
      // le Panzer renverse les joueurs de champ sur son passage
      if (!isGK && b.special && b.special.type === 'panzer' && ballSpeed > 300 && p.side !== b.lastKicker.side) {
        p.state = 'stun'; p.stateT = 0.9;
        p.stunKind = 'ko';
        p.vx = b.vx * 0.18; p.vy = b.vy * 0.18;
        this.emit('tackle', { x: p.x, y: p.y, key: p.side * 5 + p.idx });
        continue;
      }
      if (ballSpeed > 470 && !isGK) {
        // balle trop rapide pour être prise directement : contrôle amorti —
        // elle meurt à quelques pas du joueur, prête à être récupérée
        const d = Math.max(1, dist(p.x, p.y, b.x, b.y));
        b.vx = (b.x - p.x) / d * ballSpeed * 0.16;
        b.vy = (b.y - p.y) / d * ballSpeed * 0.16;
        b.vz *= 0.4;
        b.superShot = false; b.special = null; b.spin = 0;
        b.noPickup = 0.08;
        continue;
      }
      this._give(p);
      return;
    }
  }

  /** Tentative d'arrêt du gardien — uniquement au contact physique de la balle. */
  _gkSave(p, ballSpeed) {
    const b = this.ball;
    const diffBonus = p.side !== this.humanSide ? 0.03 + this.difficulty * 0.05 : 0.07;
    const fantome = b.special && b.special.type === 'fantome' ? -0.08 : 0;
    // un plongeon étiré vers le poteau est bien plus dur à réussir qu'une prise de balle
    const stretch = p.state === 'dive' ? clamp(1 - (p.diveDist || 0) / 150, 0.30, 1) : 1;
    const catchProb = ((b.superShot ? 0.16 : 0.74) + diffBonus + (this.teams[p.side].def - 3) * 0.04 + fantome) * stretch;
    p.diveDist = 0;
    if (rng() < catchProb) {
      this._give(p);
      p.state = 'kick'; p.stateT = 0.3; p.holdT = 0;
      this.emit('catch');
    } else if (b.superShot) {
      // le super tir transperce / repousse le gardien (mais dévie un peu)
      p.state = 'stun'; p.stateT = 1.1;
      p.stunKind = 'ko';
      p.vx = b.vx * 0.22; p.vy = b.vy * 0.22;
      const a = Math.atan2(b.vy, b.vx) + (rng() - 0.5) * 0.8;
      const sp = Math.hypot(b.vx, b.vy) * 0.5;
      b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      b.noPickup = 0.2;
      this.emit('tackle', { x: p.x, y: p.y, key: p.side * 5 + p.idx });
    } else {
      // claquette : la balle est déviée sur le côté
      const side = rng() < 0.5 ? -1 : 1;
      const a = Math.atan2(b.vy, b.vx) + side * (1.1 + rng() * 0.5);
      const sp = ballSpeed * 0.45;
      b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp;
      b.noPickup = 0.25; b.superShot = false; b.gkTried = false;
      p.state = 'kick'; p.stateT = 0.25;
      this.emit('bounce');
    }
  }

  _goal(scoringSide) {
    this.score[scoringSide]++;
    this.lastScorer = scoringSide;
    this.kickoffSide = 1 - scoringSide;
    this.phase = 'goal';
    this.phaseT = 3.0;
    const b = this.ball;
    // le buteur (pour la célébration) et le gardien battu (pour la grimace)
    this.scorer = b.lastKicker && b.lastKicker.side === scoringSide ? b.lastKicker : null;
    const beaten = this.gk(1 - scoringSide);
    if (beaten.state !== 'stun') { beaten.state = 'stun'; beaten.stateT = 2.2; beaten.stunKind = 'hit'; }
    b.vx = b.vy = 0;
    b.y = scoringSide === 0 ? -14 : FIELD.H + 14;
    b.owner = null;
    this.emit('goal', { side: scoringSide });
  }
}
