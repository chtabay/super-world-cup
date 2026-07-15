// Rendu canvas : terrain, sprites, effets, HUD et écrans de menu.
import { FIELD, PLAYER, BALL, angleToDir8, clamp, lerp } from './constants.js';

const VIEW_H = 860;          // hauteur monde visible de référence
const SPRITE_SIZE = 76;      // taille de dessin du canvas sprite 60px (unités monde)

export class Renderer {
  constructor(canvas, bank) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.bank = bank;
    this.camY = FIELD.H / 2;
    this.camX = FIELD.W / 2;
    this.shake = 0;
    this.particles = [];
    this.fx = [];               // effets cartoon en coordonnées monde
    this.squash = {};           // squash & stretch par joueur (clé side*5+idx)
    this.banner = null;         // { text, color, t, dur }
    this.subBanner = null;      // annonce de tir spécial
    this.flash = 0;
    this.t = 0;
    this._fieldType = 'herbe';
    this.fieldCanvas = buildField('herbe');
    this.crowdCanvas = buildCrowd();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.round(this.cv.clientWidth * dpr) || 1;
    this.cv.height = Math.round(this.cv.clientHeight * dpr) || 1;
    this.dpr = dpr;
    this.ctx.imageSmoothingEnabled = false;
  }

  // échelle monde→écran
  get scale() {
    const cw = this.cv.width, ch = this.cv.height;
    let s = Math.min(cw / (FIELD.W + 60), ch / VIEW_H);
    // portrait (mobile) : caméra rapprochée, on ne voit qu'une partie du terrain
    if (ch > cw) s = Math.max(s, cw / 600);
    return s;
  }

  handleEvents(events, audio) {
    for (const e of events) {
      switch (e.type) {
        case 'goal':
          this.shake = 14; this.flash = 1;
          this.banner = { text: 'BUT !!!', color: '#ffe030', t: 0, dur: 2.6 };
          this.confetti();
          audio.goal(); audio.crowdExcite();
          break;
        case 'super':
          this.shake = 6;
          audio.superShot();
          if (e.name) this.subBanner = { text: '★ ' + e.name + ' !', color: e.color || '#ffe030', t: 0, dur: 1.1 };
          break;
        case 'kick': audio.kick(); break;
        case 'volley': audio.volley(); break;
        case 'punt': audio.punt(); break;
        case 'dive': audio.dive(); break;
        case 'pass': audio.pass(); break;
        case 'bounce': audio.bounce(); break;
        case 'tackle':
          this.shake = Math.max(this.shake, 4);
          audio.tackle();
          if (e.x !== undefined) {
            this.fx.push({ type: 'pow', x: e.x, y: e.y - 30, t: 0, dur: 0.55,
              word: ['POW!', 'BAM!', 'AÏE!', 'OUCH!'][(Math.random() * 4) | 0] });
            if (e.key !== undefined) this.squash[e.key] = 0.32;
          }
          break;
        case 'slide': audio.tackle(); break;
        case 'steal':
          audio.steal();
          if (e.x !== undefined) this.fx.push({ type: 'emote', x: e.x, y: e.y - 40, t: 0, dur: 0.5, text: '!' });
          break;
        case 'catch': audio.pass(); break;
        case 'whistle': audio.whistle(e.long); break;
        case 'fulltime': break;
      }
    }
  }

  confetti() {
    for (let i = 0; i < 70; i++) {
      this.particles.push({
        x: Math.random(), y: -0.02 - Math.random() * 0.12,
        vx: (Math.random() - 0.5) * 0.06, vy: 0.25 + Math.random() * 0.3,
        c: ['#ffe030', '#ff5050', '#50c8ff', '#70e070', '#ffffff'][i % 5],
        s: 5 + Math.random() * 5, life: 2.2 + Math.random() * 0.8, w: Math.random() * 7,
      });
    }
  }

  /** ---- rendu du match ---- */
  drawMatch(match, input, dt) {
    this.t += dt;
    const { ctx, cv } = this;
    const s = this.scale;

    if (match.fieldType !== this._fieldType) {
      this._fieldType = match.fieldType;
      this.fieldCanvas = buildField(match.fieldType);
    }

    // caméra : suit la balle avec anticipation
    const b = match.ball;
    const targetY = clamp(b.y + b.vy * 0.18, (cv.height / s) / 2 - 60, FIELD.H - (cv.height / s) / 2 + 60);
    this.camY = lerp(this.camY, targetY, 1 - Math.pow(0.0018, dt));
    const viewW = cv.width / s, viewH = cv.height / s;
    if (viewW < FIELD.W + 40) {
      const targetX = clamp(b.x, viewW / 2 - 40, FIELD.W - viewW / 2 + 40);
      this.camX = lerp(this.camX, targetX, 1 - Math.pow(0.0018, dt));
    } else {
      this.camX = FIELD.W / 2;
    }

    this.shake = Math.max(0, this.shake - dt * 30);
    const shx = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const shy = this.shake ? (Math.random() - 0.5) * this.shake : 0;

    ctx.save();
    ctx.fillStyle = '#0d3010';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.scale(s, s);
    ctx.translate(viewW / 2 - this.camX + shx, viewH / 2 - this.camY + shy);

    // tribunes autour du terrain
    const pat = this.crowdCanvas;
    for (let cy = -pat.height; cy < FIELD.H + pat.height; cy += pat.height) {
      ctx.drawImage(pat, -pat.width - FIELD.WALL, cy);
      ctx.drawImage(pat, FIELD.W + FIELD.WALL, cy);
    }
    ctx.drawImage(pat, -pat.width, -pat.height - FIELD.GOAL_DEPTH);
    ctx.drawImage(pat, 0, -pat.height - FIELD.GOAL_DEPTH);
    ctx.drawImage(pat, FIELD.W - pat.width, -pat.height - FIELD.GOAL_DEPTH);
    ctx.drawImage(pat, -pat.width, FIELD.H + FIELD.GOAL_DEPTH);
    ctx.drawImage(pat, 0, FIELD.H + FIELD.GOAL_DEPTH);
    ctx.drawImage(pat, FIELD.W - pat.width, FIELD.H + FIELD.GOAL_DEPTH);

    ctx.drawImage(this.fieldCanvas, -40, -80);

    // décrémente les timers de squash & stretch
    for (const kk in this.squash) this.squash[kk] = Math.max(0, this.squash[kk] - dt);

    // entités triées par y (le ballon s'intercale)
    const ents = [...match.players.map(p => ({ y: p.y, p })), { y: b.y + 4, ball: true }];
    ents.sort((a, c) => a.y - c.y);
    for (const e of ents) {
      if (e.ball) this.drawBall(match);
      else this.drawPlayer(match, e.p);
    }

    this.drawFxWorld(dt);

    // trainée de super tir (couleur du tir spécial)
    if (b.superShot && !b.owner) {
      const col = b.special ? b.special.color : '#ff9020';
      const n = b.special && b.special.type === 'eclair' ? 7 : 4;
      ctx.globalAlpha = 0.7;
      for (let i = 1; i <= n; i++) {
        const k = i / (n + 1);
        ctx.fillStyle = i < 2 ? '#ffffff' : col;
        const r = BALL.R * (1.15 - k * 0.7);
        ctx.beginPath();
        ctx.arc(b.x - b.vx * 0.016 * i, b.y - 2 - b.z * 0.85 - b.vy * 0.016 * i, r, 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    this.drawParticles(dt);
    this.drawHUD(match);
    this.drawBanner(match, dt);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.7})`;
      ctx.fillRect(0, 0, cv.width, cv.height);
      this.flash = Math.max(0, this.flash - dt * 2.5);
    }
  }

  /** Effets cartoon dessinés dans le repère monde. */
  drawFxWorld(dt) {
    const { ctx } = this;
    this.fx = this.fx.filter(f => (f.t += dt) < f.dur);
    for (const f of this.fx) {
      const k = f.t / f.dur;
      if (f.type === 'pow') {
        // étoile d'impact + onomatopée qui grossit
        const r = 16 + k * 14;
        ctx.save();
        ctx.translate(f.x, f.y - k * 14);
        ctx.rotate(k * 0.6);
        ctx.fillStyle = (f.t * 16 | 0) % 2 ? '#ffe030' : '#ffffff';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const rr = i % 2 ? r : r * 0.45;
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.rotate(-k * 0.6);
        ctx.font = `bold ${Math.round(11 + k * 4)}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#000';
        ctx.fillText(f.word, 1.5, 1.5);
        ctx.fillStyle = '#e83030';
        ctx.fillText(f.word, 0, 0);
        ctx.restore();
      } else if (f.type === 'emote') {
        ctx.font = `bold ${Math.round(18 - k * 4)}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#000';
        ctx.fillText(f.text, f.x + 1.5, f.y - k * 18 + 1.5);
        ctx.fillStyle = '#ffe030';
        ctx.fillText(f.text, f.x, f.y - k * 18);
      } else if (f.type === 'dust') {
        ctx.globalAlpha = (1 - k) * 0.55;
        ctx.fillStyle = '#d8d0c0';
        const r = 3 + k * 7;
        ctx.beginPath();
        ctx.arc(f.x, f.y - k * 6, r, 0, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (f.type === 'sweat') {
        // grosse goutte de sueur qui tombe
        ctx.globalAlpha = 1 - k * 0.4;
        ctx.fillStyle = '#8ad4ff';
        ctx.strokeStyle = '#1a5a8a';
        ctx.lineWidth = 1.5;
        const y = f.y + k * 16;
        ctx.beginPath();
        ctx.moveTo(f.x, y - 8);
        ctx.quadraticCurveTo(f.x + 6, y + 2, f.x, y + 6);
        ctx.quadraticCurveTo(f.x - 6, y + 2, f.x, y - 8);
        ctx.fill(); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  drawPlayer(match, p) {
    const { ctx } = this;
    const team = match.teams[p.side];
    const color = p.role === 'GK' ? team.accent : team.jersey;
    const dir = angleToDir8(p.facing);
    const isCtrl = p.side === match.humanSide && p.idx === match.controlled && p.role !== 'GK';
    const key = p.side * 5 + p.idx;
    const isScorer = match.phase === 'goal' && match.scorer === p;

    // ombre
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4, PLAYER.R + 2, (PLAYER.R + 2) * 0.45, 0, 0, 7);
    ctx.fill();

    // marqueur du joueur contrôlé
    if (isCtrl) {
      ctx.fillStyle = '#ffe030';
      const yy = p.y - SPRITE_SIZE * 0.62 - 3 + Math.sin(this.t * 6) * 2;
      ctx.beginPath();
      ctx.moveTo(p.x - 7, yy - 8);
      ctx.lineTo(p.x + 7, yy - 8);
      ctx.lineTo(p.x, yy);
      ctx.fill();
      if (match.charge > 0) {
        const k = match.charge / BALL.CHARGE_TIME;
        ctx.strokeStyle = k >= 1 ? '#ff4020' : '#ffe030';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, PLAYER.R + 8, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        ctx.stroke();
        if (k >= 1 && (this.t * 10 | 0) % 2) {
          ctx.strokeStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, PLAYER.R + 11, 0, 7);
          ctx.stroke();
        }
      }
    }

    let img = null;
    let jumpY = 0;
    if (this.bank.loaded) {
      if (isScorer) {
        // le buteur saute de joie
        img = this.bank.get(color, 'celebrate', 'south', 0) || this.bank.get(color, 'idle', 'south', 0);
        jumpY = Math.abs(Math.sin(this.t * 7)) * 11;
      } else if (p.state === 'stun') {
        // la grimace aux yeux exorbités ; KO = même grimace mais couché par terre
        img = this.bank.get(color, 'hurt', dir, 0) || this.bank.get(color, 'idle', dir, 0);
      } else if (p.state === 'run' || (p.state === 'kick' && Math.hypot(p.vx, p.vy) > 10)) {
        img = this.bank.get(color, 'run', dir, (p.animT * 1.6) % 1);
      } else if (p.state === 'slide') {
        img = this.bank.get(color, 'slide', dir, 1 - p.stateT / PLAYER.SLIDE_TIME);
      } else if (p.state === 'dive') {
        // le plongeon du gardien réutilise l'animation de tacle glissé
        img = this.bank.get(color, 'slide', dir, clamp(1 - p.stateT / 0.6, 0, 0.99));
      } else {
        img = this.bank.get(color, 'idle', dir, 0);
      }
    }

    // poussière de glissade / plongeon
    if ((p.state === 'slide' || p.state === 'dive') && Math.random() < 0.4) {
      this.fx.push({ type: 'dust', x: p.x - Math.cos(p.facing) * 10 + (Math.random() - 0.5) * 8, y: p.y + 6, t: 0, dur: 0.45 });
    }
    // le gardien battu transpire à grosses gouttes
    if (p.role === 'GK' && match.phase === 'goal' && match.lastScorer === 1 - p.side && Math.random() < 0.05) {
      this.fx.push({ type: 'sweat', x: p.x + (Math.random() < 0.5 ? -14 : 14), y: p.y - 44, t: 0, dur: 0.7 });
    }

    // squash & stretch à l'impact
    let sqx = 1, sqy = 1;
    const sq = this.squash[key] || 0;
    if (sq > 0) {
      const e = sq / 0.32;
      sqx = 1 + 0.42 * e;
      sqy = 1 - 0.34 * e;
    }

    if (img) {
      const sz = SPRITE_SIZE;
      ctx.save();
      if (p.state === 'stun' && p.stunKind === 'ko') {
        // KO : il bascule et reste couché, les jambes en l'air
        const fall = clamp((1.15 - p.stateT) / 0.22, 0, 1);
        ctx.translate(p.x, p.y - sz * 0.2 - jumpY);
        ctx.rotate(fall * Math.PI / 2 * (Math.cos(p.facing) >= 0 ? 1 : -1));
        ctx.scale(sqx, sqy);
        ctx.drawImage(img, -sz / 2, -sz * 0.55, sz, sz);
      } else {
        ctx.translate(p.x, p.y + sz * 0.28 - jumpY);   // pivot aux pieds
        ctx.scale(sqx, sqy);
        ctx.drawImage(img, -sz / 2, -sz, sz, sz);
      }
      ctx.restore();
    } else {
      // placeholder : disque coloré avec encoche directionnelle
      ctx.fillStyle = color;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 6, PLAYER.R, 0, 7);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(p.facing) * 8, p.y - 6 + Math.sin(p.facing) * 8, 3.5, 0, 7);
      ctx.fill();
    }

    if (p.state === 'stun') {
      // étoiles qui tournent autour de la tête
      ctx.fillStyle = '#ffe030';
      for (let i = 0; i < 3; i++) {
        const a = this.t * 5 + i * 2.09;
        const px = p.x + Math.cos(a) * 15;
        const py = p.y - SPRITE_SIZE * 0.6 + Math.sin(a) * 4;
        ctx.fillRect(px - 2, py - 2, 4, 4);
        ctx.fillRect(px - 1, py - 4, 2, 8);
        ctx.fillRect(px - 4, py - 1, 8, 2);
      }
    }
    if (isScorer) {
      // petites étoiles de joie
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 2; i++) {
        const a = this.t * 6 + i * 3.14;
        ctx.fillRect(p.x + Math.cos(a) * 20 - 1.5, p.y - SPRITE_SIZE * 0.7 - jumpY + Math.sin(a * 1.3) * 6, 3, 3);
      }
    }
  }

  drawBall(match) {
    const { ctx } = this;
    const b = match.ball;
    // ombre au sol (rétrécit quand la balle monte)
    const shScale = Math.max(0.35, 1 - b.z / 160);
    ctx.fillStyle = `rgba(0,0,0,${0.30 * shScale})`;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 3, BALL.R * shScale + 2, (BALL.R * shScale + 2) * 0.5, 0, 0, 7);
    ctx.fill();

    // balle fantôme : invisible par intermittence
    if (b.special && b.special.type === 'fantome' && (this.t * 14 | 0) % 3 === 0) return;

    const by = b.y - 2 - b.z * 0.85;                 // élévation visuelle
    const r = BALL.R * (1 + Math.min(0.6, b.z / 150)); // paraît plus grosse en l'air
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, by, r, 0, 7);
    ctx.fill(); ctx.stroke();
    // motif qui tourne avec le déplacement
    const roll = (b.x + b.y) * 0.25;
    ctx.fillStyle = '#222';
    for (let i = 0; i < 2; i++) {
      const a = roll + i * Math.PI;
      const px = b.x + Math.cos(a) * r * 0.5;
      const py = by + Math.sin(a) * r * 0.5;
      ctx.fillRect(px - 1.6, py - 1.6, 3.2, 3.2);
    }
  }

  drawParticles(dt) {
    const { ctx, cv } = this;
    this.particles = this.particles.filter(pt => (pt.life -= dt) > 0 && pt.y < 1.05);
    for (const pt of this.particles) {
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      const flutter = Math.sin(this.t * 6 + (pt.w || 0)) * 0.6 + 1; // les confettis « voltigent »
      ctx.fillStyle = pt.c;
      ctx.fillRect(pt.x * cv.width, pt.y * cv.height, pt.s * this.dpr * flutter, pt.s * this.dpr);
    }
  }

  drawHUD(match) {
    const { ctx, cv } = this;
    const u = Math.min(cv.width, cv.height) / 420; // unité UI
    const cx = cv.width / 2;
    const [tA, tB] = match.teams;

    // bandeau score
    const w = 240 * u, h = 34 * u, y = 8 * u;
    ctx.fillStyle = 'rgba(8,8,26,0.95)';
    ctx.fillRect(cx - w / 2, y, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - w / 2, y, w, h);

    pixelText(ctx, tA.id, cx - w / 2 + 30 * u, y + h / 2, 15 * u, tA.jersey === '#ffffff' || tA.jersey === '#f0f0f0' ? '#dddddd' : tA.jersey, 'center');
    pixelText(ctx, tB.id, cx + w / 2 - 30 * u, y + h / 2, 15 * u, tB.jersey === '#ffffff' || tB.jersey === '#f0f0f0' ? '#dddddd' : tB.jersey, 'center');
    pixelText(ctx, `${match.score[0]} - ${match.score[1]}`, cx, y + h / 2, 17 * u, '#ffffff', 'center');

    // chrono
    const t = Math.max(0, Math.ceil(match.timeLeft));
    const min = (match.half - 1) * 45 + Math.floor((1 - match.timeLeft / 90) * 45);
    pixelText(ctx, `${String(Math.min(90, min)).padStart(2, '0')}'`, cx, y + h + 13 * u, 12 * u, t < 10 ? '#ff5050' : '#ffe030', 'center');

    // radar
    const rw = 52 * u, rh = rw * (FIELD.H / FIELD.W);
    const rx = 10 * u, ry = 10 * u;
    ctx.fillStyle = 'rgba(10,40,14,0.75)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.beginPath();
    ctx.moveTo(rx, ry + rh / 2); ctx.lineTo(rx + rw, ry + rh / 2);
    ctx.stroke();
    for (const p of match.players) {
      ctx.fillStyle = match.teams[p.side].jersey;
      const d = 3 * u;
      ctx.fillRect(rx + (p.x / FIELD.W) * rw - d / 2, ry + (p.y / FIELD.H) * rh - d / 2, d, d);
    }
    ctx.fillStyle = '#ffffff';
    const bd = 3.4 * u;
    ctx.fillRect(rx + (match.ball.x / FIELD.W) * rw - bd / 2, ry + (match.ball.y / FIELD.H) * rh - bd / 2, bd, bd);

    // aide contextuelle : notre gardien a la balle
    if (match.humanSide !== null && match.ball.owner === match.gk(match.humanSide)) {
      pixelText(ctx, 'A : GRANDE RELANCE   B : PASSE COURTE', cv.width / 2, cv.height - 22 * u, 11 * u, '#ffe030', 'center', true);
    }
  }

  drawBanner(match, dt) {
    const { ctx, cv } = this;
    const u = Math.min(cv.width, cv.height) / 420;

    // annonce de tir spécial (courte, au-dessus du centre)
    if (this.subBanner) {
      this.subBanner.t += dt;
      if (this.subBanner.t > this.subBanner.dur) this.subBanner = null;
      else {
        const bl = (this.subBanner.t * 10 | 0) % 2 === 0;
        pixelText(ctx, this.subBanner.text, cv.width / 2, cv.height * 0.24, 22 * u, bl ? this.subBanner.color : '#ffffff', 'center', true);
      }
    }

    let text = null, color = '#ffffff';
    if (match.phase === 'kickoff') { text = 'COUP D\'ENVOI'; }
    else if (match.phase === 'halftime') { text = 'MI-TEMPS'; color = '#ffe030'; }
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > this.banner.dur) this.banner = null;
      else {
        const bl = (this.banner.t * 8 | 0) % 2 === 0;
        pixelText(ctx, this.banner.text, cv.width / 2, cv.height * 0.38, 42 * u, bl ? this.banner.color : '#ffffff', 'center', true);
        const scTeam = match.teams[match.lastScorer];
        if (scTeam) {
          const label = match.scorer && match.scorer.name ? match.scorer.name + ' · ' + scTeam.name : scTeam.name;
          pixelText(ctx, label, cv.width / 2, cv.height * 0.38 + 40 * u, 16 * u, '#ffffff', 'center', true);
        }
        return;
      }
    }
    if (text) {
      pixelText(ctx, text, cv.width / 2, cv.height * 0.38, 26 * u, color, 'center', true);
      if (match.phase === 'kickoff') {
        const label = { herbe: 'HERBE', terre: 'TERRE BATTUE', glace: 'GLACE' }[match.fieldType] || '';
        pixelText(ctx, 'STADE : ' + label, cv.width / 2, cv.height * 0.38 + 30 * u, 11 * u, '#7ec8f0', 'center', true);
      }
    }
  }

  /** ---- écrans hors match ---- */
  clearScreen(grad = true) {
    const { ctx, cv } = this;
    if (grad) {
      const g = ctx.createLinearGradient(0, 0, 0, cv.height);
      g.addColorStop(0, '#0a0a2e');
      g.addColorStop(1, '#1a0a3a');
      ctx.fillStyle = g;
    } else ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
}

export function pixelText(ctx, str, x, y, size, color = '#fff', align = 'center', outline = false) {
  ctx.font = `bold ${Math.round(size)}px "Courier New", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const off = Math.max(1.5, size * 0.09);
  ctx.fillStyle = '#000000';
  ctx.fillText(str, x + off, y + off);
  if (outline) {
    ctx.lineWidth = Math.max(2, size * 0.14);
    ctx.strokeStyle = '#000000';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// Palettes par type de stade (les stades variés de la NES)
const FIELD_SKINS = {
  herbe: { a: '#2e8a34', b: '#28782e', line: '#e8f0e8', speck: 'rgba(255,255,255,0.025)' },
  terre: { a: '#b08a50', b: '#a67e46', line: '#f5eeda', speck: 'rgba(80,50,20,0.10)' },
  glace: { a: '#a8d4e8', b: '#9ccadf', line: '#ffffff', speck: 'rgba(255,255,255,0.22)' },
};

/** Terrain pré-rendu (avec marges pour cages et murs). */
function buildField(type = 'herbe') {
  const skin = FIELD_SKINS[type] || FIELD_SKINS.herbe;
  const M = 40, MT = 80;
  const c = document.createElement('canvas');
  c.width = FIELD.W + M * 2;
  c.height = FIELD.H + MT * 2;
  const x = c.getContext('2d');
  x.translate(M, MT);

  // sol rayé
  for (let i = 0; i < 12; i++) {
    x.fillStyle = i % 2 ? skin.a : skin.b;
    x.fillRect(-M, (FIELD.H / 12) * i, FIELD.W + M * 2, FIELD.H / 12 + 1);
  }
  // texture légère
  x.fillStyle = skin.speck;
  for (let i = 0; i < 500; i++) {
    x.fillRect(Math.random() * FIELD.W, Math.random() * FIELD.H, 3, 3);
  }

  // murs (style NES : bandes qui entourent le terrain)
  x.fillStyle = '#173a1a';
  x.fillRect(-M, -FIELD.WALL, M + FIELD.WALL - 10, FIELD.H + FIELD.WALL * 2); // approx gauche
  x.fillStyle = '#5a3a20';
  x.fillRect(-FIELD.WALL, -FIELD.WALL, FIELD.WALL, FIELD.H + FIELD.WALL * 2);
  x.fillRect(FIELD.W, -FIELD.WALL, FIELD.WALL, FIELD.H + FIELD.WALL * 2);
  const mouthL = (FIELD.W - FIELD.GOAL_W) / 2, mouthR = (FIELD.W + FIELD.GOAL_W) / 2;
  x.fillRect(-FIELD.WALL, -FIELD.WALL, mouthL + FIELD.WALL, FIELD.WALL);
  x.fillRect(mouthR, -FIELD.WALL, FIELD.W - mouthR + FIELD.WALL, FIELD.WALL);
  x.fillRect(-FIELD.WALL, FIELD.H, mouthL + FIELD.WALL, FIELD.WALL);
  x.fillRect(mouthR, FIELD.H, FIELD.W - mouthR + FIELD.WALL, FIELD.WALL);
  x.fillStyle = '#7a5230';
  x.fillRect(-FIELD.WALL, -FIELD.WALL, 4, FIELD.H + FIELD.WALL * 2);
  x.fillRect(FIELD.W + FIELD.WALL - 4, -FIELD.WALL, 4, FIELD.H + FIELD.WALL * 2);

  // lignes
  x.strokeStyle = skin.line;
  x.lineWidth = 4;
  x.strokeRect(2, 2, FIELD.W - 4, FIELD.H - 4);
  x.beginPath();
  x.moveTo(0, FIELD.H / 2); x.lineTo(FIELD.W, FIELD.H / 2);
  x.stroke();
  x.beginPath();
  x.arc(FIELD.W / 2, FIELD.H / 2, 90, 0, 7);
  x.stroke();
  x.fillStyle = skin.line;
  x.beginPath(); x.arc(FIELD.W / 2, FIELD.H / 2, 6, 0, 7); x.fill();

  // surfaces
  const bx = (FIELD.W - FIELD.BOX_W) / 2;
  x.strokeRect(bx, 2, FIELD.BOX_W, FIELD.BOX_H);
  x.strokeRect(bx, FIELD.H - FIELD.BOX_H - 2, FIELD.BOX_W, FIELD.BOX_H);
  x.beginPath(); x.arc(FIELD.W / 2, FIELD.BOX_H + 60, 7, 0, 7); x.fill();
  x.beginPath(); x.arc(FIELD.W / 2, FIELD.H - FIELD.BOX_H - 60, 7, 0, 7); x.fill();

  // cages
  for (const top of [true, false]) {
    const gy = top ? -FIELD.GOAL_DEPTH : FIELD.H;
    x.fillStyle = '#dddddd';
    x.fillRect(mouthL - 6, gy, 6, FIELD.GOAL_DEPTH);
    x.fillRect(mouthR, gy, 6, FIELD.GOAL_DEPTH);
    x.fillRect(mouthL - 6, top ? gy : gy + FIELD.GOAL_DEPTH - 6, FIELD.GOAL_W + 12, 6);
    // filet
    x.strokeStyle = 'rgba(255,255,255,0.45)';
    x.lineWidth = 1;
    for (let i = 0; i <= FIELD.GOAL_W; i += 12) {
      x.beginPath(); x.moveTo(mouthL + i, gy); x.lineTo(mouthL + i, gy + FIELD.GOAL_DEPTH); x.stroke();
    }
    for (let j = 0; j <= FIELD.GOAL_DEPTH; j += 12) {
      x.beginPath(); x.moveTo(mouthL, gy + j); x.lineTo(mouthR, gy + j); x.stroke();
    }
    x.strokeStyle = skin.line;
  }
  return c;
}

/** Motif de tribunes (foule en pixels). */
function buildCrowd() {
  const c = document.createElement('canvas');
  c.width = 200; c.height = 200;
  const x = c.getContext('2d');
  x.fillStyle = '#1c1c30';
  x.fillRect(0, 0, 200, 200);
  const cols = ['#c8b090', '#e8d0b0', '#a08060', '#d04040', '#4060c0', '#e0e0e0', '#40a050', '#e8c030'];
  for (let ry = 4; ry < 200; ry += 10) {
    for (let rx = 2; rx < 200; rx += 7) {
      x.fillStyle = cols[(Math.random() * cols.length) | 0];
      x.fillRect(rx + ((ry / 10) % 2) * 3, ry, 4, 4);
      x.fillStyle = 'rgba(0,0,0,0.35)';
      x.fillRect(rx + ((ry / 10) % 2) * 3, ry + 4, 4, 2);
    }
  }
  return c;
}
