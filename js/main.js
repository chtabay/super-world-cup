// Boucle principale + écrans (titre, sélection, match, résultat).
import { Match, setSeed } from './game.js';
import { Renderer, pixelText } from './render.js';
import { SpriteBank } from './sprites.js';
import { Input } from './input.js';
import { audio } from './audio.js';
import { TEAMS, getRoster } from './teams.js';
import { TICK } from './constants.js';

const cv = document.getElementById('game');
const input = new Input();
const bank = new SpriteBank();
const R = new Renderer(cv, bank);

let screen = 'loading';   // loading | title | select | match | result
let match = null;
let sel = { step: 0, cursor: 0, human: 0, cpu: 1, diff: 1, squad: [] };
let paused = false;
let tAnim = 0;
let taps = [];            // taps écran pour les menus

bank.load().then(() => { if (screen === 'loading') screen = 'title'; });
setTimeout(() => { if (screen === 'loading') screen = 'title'; }, 4000);

cv.addEventListener('pointerdown', e => {
  const r = cv.getBoundingClientRect();
  taps.push({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
});

// ------------------------------------------------------------------ boucle
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tAnim += dt;
  input.update();

  // le CSS peut arriver après l'init : on resynchronise la taille du canvas
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== Math.round(cv.clientWidth * dpr) || cv.height !== Math.round(cv.clientHeight * dpr)) {
    R.resize();
  }

  if (screen === 'match' && !paused) {
    acc += dt;
    while (acc >= TICK) {
      acc -= TICK;
      match.setHumanInput(input);
      match.step();
      R.handleEvents(match.events, audio);
      if (match.phase === 'fulltime' && match.phaseT < 4.9) {
        screen = 'result';
        audio.stopCrowd();
        audio.whistle(true);
      }
    }
  }
  document.body.classList.toggle('playing', screen === 'match' && !paused);
  _navCd = Math.max(0, _navCd - dt);   // cooldown de navigation en temps réel
  draw(dt);
  taps.length = 0;
}
requestAnimationFrame(frame);

// Fallback : si requestAnimationFrame ne tourne pas (webview suspendue…),
// un minuteur prend le relais.
setInterval(() => {
  const now = performance.now();
  if (now - last > 50) frame(now);
}, 1000 / 30);

function draw(dt) {
  switch (screen) {
    case 'loading': drawLoading(); break;
    case 'title': drawTitle(); break;
    case 'select': drawSelect(); break;
    case 'match': drawMatchScreen(dt); break;
    case 'result': drawResult(); break;
  }
}

// ------------------------------------------------------------------ écrans
function ui() {
  const u = Math.min(cv.width, cv.height) / 420;
  return { u, w: cv.width, h: cv.height, cx: cv.width / 2, cy: cv.height / 2 };
}

function drawLoading() {
  R.clearScreen();
  const { u, cx, cy } = ui();
  pixelText(R.ctx, 'CHARGEMENT...', cx, cy, 16 * u, '#ffffff');
}

function drawTitle() {
  R.clearScreen();
  const { u, cx, cy, w, h } = ui();
  const ctx = R.ctx;

  // ballon animé en fond
  ctx.save();
  ctx.globalAlpha = 0.13;
  for (let i = 0; i < 6; i++) {
    const a = tAnim * 0.4 + i * 1.05;
    const bx = cx + Math.cos(a) * w * 0.35;
    const by = cy + Math.sin(a * 1.3) * h * 0.3;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(bx, by, 18 * u, 0, 7); ctx.fill();
  }
  ctx.restore();

  const bounce = Math.sin(tAnim * 2.2) * 5 * u;
  pixelText(ctx, 'SUPER', cx, cy - 92 * u + bounce, 52 * u, '#ffe030', 'center', true);
  pixelText(ctx, 'WORLD CUP', cx, cy - 44 * u + bounce, 52 * u, '#ffffff', 'center', true);
  pixelText(ctx, '★ L\'HÉRITIER DE LA NES ★', cx, cy + 4 * u, 12 * u, '#7ec8f0');

  if ((tAnim * 1.6 | 0) % 2 === 0) {
    pixelText(ctx, input.isTouch ? 'TOUCHEZ POUR COMMENCER' : 'APPUYEZ SUR ENTRÉE', cx, cy + 70 * u, 15 * u, '#ffffff');
  }
  pixelText(ctx, 'CLAVIER : FLÈCHES + X (TIR)  C (PASSE)', cx, cv.height - 34 * u, 9 * u, '#8888aa');
  pixelText(ctx, '2026 · PIXEL ART PAR PIXELLAB', cx, cv.height - 18 * u, 9 * u, '#8888aa');

  audio.startTitleMusic();
  if (input.start || input.anyPressed || taps.length) {
    audio.ensure();
    audio.menuSelect();
    sel = { step: 0, cursor: 0, human: 0, cpu: 1, diff: 1, squad: [] };
    screen = 'select';
  }
}

const DIFF_NAMES = ['FACILE', 'NORMAL', 'DIFFICILE'];

function drawSelect() {
  R.clearScreen();
  const { u, cx, w, h } = ui();
  const ctx = R.ctx;
  const titles = ['CHOISIS TON ÉQUIPE', 'COMPOSE TON ÉQUIPE', 'ÉQUIPE ADVERSE', 'DIFFICULTÉ'];
  pixelText(ctx, titles[sel.step], cx, 40 * u, 20 * u, '#ffe030', 'center', true);

  if (sel.step === 1) {
    drawSquad();
    return;
  }
  if (sel.step === 0 || sel.step === 2) {
    // grille 2 x 4 d'équipes
    const cols = 2, rows = 4;
    const cw = Math.min(190 * u, w * 0.44), ch = 62 * u;
    const gx = cx - cw - 8 * u, gy = 78 * u;
    const cells = [];
    for (let i = 0; i < TEAMS.length; i++) {
      const col = i % cols, row = (i / cols) | 0;
      const x = gx + col * (cw + 16 * u), y = gy + row * (ch + 10 * u);
      cells.push({ x, y, w: cw, h: ch, i });
      const t = TEAMS[i];
      const active = sel.cursor === i;
      const isTaken = sel.step === 2 && i === sel.human;
      ctx.fillStyle = active ? 'rgba(255,224,48,0.22)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, y, cw, ch);
      ctx.strokeStyle = active ? '#ffe030' : (isTaken ? '#555566' : '#8888aa');
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.strokeRect(x, y, cw, ch);
      // drapeau
      const fw = 30 * u, fh = 20 * u, fx = x + 10 * u, fy = y + ch / 2 - fh / 2;
      drawFlag(ctx, t, fx, fy, fw, fh);
      pixelText(ctx, t.name, fx + fw + 8 * u, y + ch / 2 - 16 * u, 11.5 * u, isTaken ? '#666677' : '#ffffff', 'left');
      // stats en étoiles
      pixelText(ctx, 'ATT ' + '★'.repeat(t.atk), fx + fw + 8 * u, y + ch / 2 + 0 * u, 7.5 * u, '#ffb050', 'left');
      pixelText(ctx, 'VIT ' + '★'.repeat(t.spd), fx + fw + 8 * u + 62 * u, y + ch / 2 + 0 * u, 7.5 * u, '#7ec8f0', 'left');
      // tir spécial
      pixelText(ctx, 'TIR ★ ' + t.special.name, fx + fw + 8 * u, y + ch / 2 + 15 * u, 7.5 * u, isTaken ? '#666677' : t.special.color, 'left');
    }
    // navigation clavier
    handleGridKeys(cols, TEAMS.length);
    // taps
    for (const tp of taps) {
      for (const c of cells) {
        if (tp.x * w > c.x && tp.x * w < c.x + c.w && tp.y * h > c.y && tp.y * h < c.y + c.h) {
          if (sel.step === 2 && c.i === sel.human) continue;
          sel.cursor = c.i;
          confirmSelect();
        }
      }
    }
    if (input.start || justPressed()) confirmSelect();
    pixelText(ctx, sel.step === 0 ? '' : `TOI : ${TEAMS[sel.human].name}`, cx, gy + rows * (ch + 10 * u) + 14 * u, 11 * u, '#7ec8f0');
    return;
  }
  {
    // difficulté
    const cells = [];
    for (let i = 0; i < 3; i++) {
      const bw = Math.min(280 * u, w * 0.8), bh = 52 * u;
      const x = cx - bw / 2, y = 120 * u + i * (bh + 18 * u);
      cells.push({ x, y, w: bw, h: bh, i });
      const active = sel.cursor === i;
      ctx.fillStyle = active ? 'rgba(255,224,48,0.22)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, y, bw, bh);
      ctx.strokeStyle = active ? '#ffe030' : '#8888aa';
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.strokeRect(x, y, bw, bh);
      pixelText(ctx, DIFF_NAMES[i], cx, y + bh / 2, 16 * u, ['#70e070', '#ffe030', '#ff5050'][i]);
    }
    pixelText(ctx, `${TEAMS[sel.human].name}  VS  ${TEAMS[sel.cpu].name}`, cx, 88 * u, 13 * u, '#ffffff');
    if (navVert(3)) audio.menuMove();
    for (const tp of taps) {
      for (const c of cells) {
        if (tp.x * w > c.x && tp.x * w < c.x + c.w && tp.y * h > c.y && tp.y * h < c.y + c.h) {
          sel.cursor = c.i;
          confirmSelect();
        }
      }
    }
    if (input.start || justPressed()) confirmSelect();
  }
}

// Écran de composition : 3 attaquants et 3 défenseurs, on en garde 2 de chaque
function drawSquad() {
  const { u, cx, w, h } = ui();
  const ctx = R.ctx;
  const team = TEAMS[sel.human];
  const roster = getRoster(team.id);

  pixelText(ctx, team.name, cx, 62 * u, 12 * u, team.jersey === '#ffffff' || team.jersey === '#f0f0f0' ? '#dddddd' : team.jersey);

  const cols = 2;
  const cw = Math.min(190 * u, w * 0.44), ch = 66 * u;
  const gx = cx - cw - 8 * u, gy = 96 * u;
  pixelText(ctx, 'ATTAQUANTS', gx + cw / 2, gy - 12 * u, 10 * u, '#ffb050');
  pixelText(ctx, 'DÉFENSEURS', gx + cw + 16 * u + cw / 2, gy - 12 * u, 10 * u, '#7ec8f0');

  const cells = [];
  for (let i = 0; i < 6; i++) {
    const col = i % 2, row = (i / 2) | 0;
    const ri = col === 0 ? row : 3 + row;          // index dans le roster
    const r = roster[ri];
    const x = gx + col * (cw + 16 * u), y = gy + row * (ch + 10 * u);
    cells.push({ x, y, w: cw, h: ch, i });
    const active = sel.cursor === i;
    const picked = sel.squad.includes(ri);
    ctx.fillStyle = picked ? 'rgba(112,224,112,0.16)' : active ? 'rgba(255,224,48,0.20)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = active ? '#ffe030' : picked ? '#70e070' : '#8888aa';
    ctx.lineWidth = active || picked ? 3 : 1.5;
    ctx.strokeRect(x, y, cw, ch);
    pixelText(ctx, r.name, x + 12 * u, y + ch / 2 - 17 * u, 11.5 * u, picked ? '#70e070' : '#ffffff', 'left');
    if (picked) pixelText(ctx, '✓', x + cw - 16 * u, y + ch / 2 - 15 * u, 15 * u, '#70e070');
    pixelText(ctx, 'VIT ' + '★'.repeat(r.spd), x + 12 * u, y + ch / 2 + 1 * u, 7.5 * u, '#7ec8f0', 'left');
    pixelText(ctx, 'TIR ' + '★'.repeat(r.sho), x + 12 * u + 68 * u, y + ch / 2 + 1 * u, 7.5 * u, '#ffb050', 'left');
    pixelText(ctx, 'TAC ' + '★'.repeat(r.tac), x + 12 * u, y + ch / 2 + 16 * u, 7.5 * u, '#ff8080', 'left');
  }

  const nFW = sel.squad.filter(j => roster[j].pos === 'FW').length;
  const nDF = sel.squad.filter(j => roster[j].pos === 'DF').length;
  pixelText(ctx, `ATTAQUANTS ${nFW}/2 · DÉFENSEURS ${nDF}/2`, cx, gy + 3 * (ch + 10 * u) + 14 * u,
    10.5 * u, nFW === 2 && nDF === 2 ? '#70e070' : '#ffffff');

  handleGridKeys(cols, 6);
  for (const tp of taps) {
    for (const c of cells) {
      if (tp.x * w > c.x && tp.x * w < c.x + c.w && tp.y * h > c.y && tp.y * h < c.y + c.h) {
        sel.cursor = c.i;
        confirmSelect();
      }
    }
  }
  if (input.start || justPressed()) confirmSelect();
}

function drawFlag(ctx, t, fx, fy, fw, fh) {
  if (t.flagStyle === 'disc') {
    ctx.fillStyle = t.flag[0];
    ctx.fillRect(fx, fy, fw, fh);
    ctx.fillStyle = t.flag[1];
    ctx.beginPath();
    ctx.arc(fx + fw / 2, fy + fh / 2, fh * 0.32, 0, 7);
    ctx.fill();
  } else if (t.flagStyle === 'h') {
    t.flag.forEach((c, k) => {
      ctx.fillStyle = c;
      ctx.fillRect(fx, fy + (fh / 3) * k, fw, fh / 3 + 1);
    });
  } else {
    t.flag.forEach((c, k) => {
      ctx.fillStyle = c;
      ctx.fillRect(fx + (fw / 3) * k, fy, fw / 3 + 1, fh);
    });
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.strokeRect(fx, fy, fw, fh);
}

let _navCd = 0;
function handleGridKeys(cols, n) {
  if (_navCd > 0) return;
  const { moveX, moveY } = input;
  let c = sel.cursor;
  if (moveX > 0.5) c = (c % cols === cols - 1) ? c - (cols - 1) : c + 1;
  else if (moveX < -0.5) c = (c % cols === 0) ? c + (cols - 1) : c - 1;
  else if (moveY > 0.5) c = (c + cols) % n;
  else if (moveY < -0.5) c = (c - cols + n) % n;
  else return;
  if (sel.step === 2 && c === sel.human) c = (c + 1) % n;
  if (c !== sel.cursor) { sel.cursor = c; audio.menuMove(); }
  _navCd = 0.18;
}
function navVert(n) {
  if (_navCd > 0) return false;
  if (input.moveY > 0.5) { sel.cursor = (sel.cursor + 1) % n; _navCd = 0.2; return true; }
  if (input.moveY < -0.5) { sel.cursor = (sel.cursor - 1 + n) % n; _navCd = 0.2; return true; }
  return false;
}
function justPressed() { return input.aPressed || input.bPressed; }

function confirmSelect() {
  audio.menuSelect();
  if (sel.step === 0) {
    sel.human = sel.cursor;
    sel.squad = [];
    sel.cursor = 0;
    sel.step = 1;
  } else if (sel.step === 1) {
    // sélection / désélection du joueur sous le curseur (max 2 par poste)
    const ri = sel.cursor % 2 === 0 ? sel.cursor / 2 : 3 + (sel.cursor - 1) / 2;
    const roster = getRoster(TEAMS[sel.human].id);
    const at = sel.squad.indexOf(ri);
    if (at >= 0) {
      sel.squad.splice(at, 1);
    } else {
      const pos = roster[ri].pos;
      if (sel.squad.filter(j => roster[j].pos === pos).length < 2) sel.squad.push(ri);
      else audio.menuMove();
    }
    if (sel.squad.length === 4) {
      sel.cursor = (sel.human + 1) % TEAMS.length;
      sel.step = 2;
    }
  } else if (sel.step === 2) {
    sel.cpu = sel.cursor;
    sel.cursor = 1;
    sel.step = 3;
  } else {
    sel.diff = sel.cursor;
    startMatch();
  }
}

// hook de debug/test (lecture seule)
Object.defineProperty(window, '__game', { get: () => ({ screen, match, sel, paused }) });

function startMatch() {
  // plein écran sur mobile (appelé depuis un geste utilisateur)
  if (input.isTouch && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  setSeed((Math.random() * 1e9) | 0);
  const roster = getRoster(TEAMS[sel.human].id);
  const picked = (sel.squad || []).map(i => roster[i]);
  const lineup = picked.length === 4
    ? [...picked.filter(r => r.pos === 'DF'), ...picked.filter(r => r.pos === 'FW')]
    : null;
  match = new Match({
    home: TEAMS[sel.human],
    away: TEAMS[sel.cpu],
    humanSide: 0,
    difficulty: sel.diff,
    lineups: lineup ? { 0: lineup } : null,
  });
  R.camY = match.ball.y;
  R.banner = null;
  R.particles.length = 0;
  paused = false;
  screen = 'match';
  audio.stopTitleMusic();
  audio.startCrowd();
  audio.whistle();
}

function drawMatchScreen(dt) {
  R.drawMatch(match, input, dt);
  const { u, w } = ui();
  const ctx = R.ctx;

  // joystick virtuel
  const sv = input.stickVisual();
  if (sv) {
    const r = cv.getBoundingClientRect();
    const k = cv.width / r.width;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sv.ox * k, sv.oy * k, 52 * k, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc((sv.ox + sv.dx) * k, (sv.oy + sv.dy) * k, 22 * k, 0, 7); ctx.fill();
  }

  // zone pause (coin haut droit)
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  const px = w - 26 * u, py = 14 * u;
  ctx.fillRect(px, py, 4 * u, 14 * u);
  ctx.fillRect(px + 7 * u, py, 4 * u, 14 * u);
  const wasPaused = paused;
  if (wasPaused) {
    ctx.fillStyle = 'rgba(0,0,10,0.65)';
    ctx.fillRect(0, 0, cv.width, cv.height);
    pixelText(ctx, 'PAUSE', cv.width / 2, cv.height / 2 - 20 * u, 34 * u, '#ffe030', 'center', true);
    pixelText(ctx, input.isTouch ? 'TOUCHEZ POUR REPRENDRE' : 'ENTRÉE POUR REPRENDRE', cv.width / 2, cv.height / 2 + 26 * u, 12 * u, '#ffffff');
    if (input.start || input.pause || taps.length) paused = false;
  } else {
    const pauseTap = taps.some(tp => tp.x > 0.86 && tp.y < 0.09);
    if ((input.start || input.pause || pauseTap) && match.phase === 'play') paused = true;
  }
}

function drawResult() {
  R.clearScreen();
  const { u, cx, cy } = ui();
  const ctx = R.ctx;
  const [a, b] = match.score;
  const win = a > b ? 0 : b > a ? 1 : -1;

  pixelText(ctx, 'FIN DU MATCH', cx, cy - 110 * u, 24 * u, '#ffffff', 'center', true);
  pixelText(ctx, `${match.teams[0].name}  ${a} - ${b}  ${match.teams[1].name}`, cx, cy - 50 * u, 17 * u, '#ffe030');

  if (win === -1) {
    pixelText(ctx, 'MATCH NUL !', cx, cy + 10 * u, 28 * u, '#7ec8f0', 'center', true);
  } else {
    const wt = match.teams[win];
    const blink = (tAnim * 3 | 0) % 2 === 0;
    pixelText(ctx, `${wt.name} GAGNE !`, cx, cy + 10 * u, 28 * u, blink ? '#ffe030' : '#ffffff', 'center', true);
    if (win === 0) pixelText(ctx, '★ CHAMPION ★', cx, cy + 46 * u, 15 * u, '#70e070');
  }

  if ((tAnim * 1.6 | 0) % 2 === 0) {
    pixelText(ctx, input.isTouch ? 'TOUCHEZ POUR REJOUER' : 'ENTRÉE POUR REJOUER', cx, cy + 110 * u, 13 * u, '#ffffff');
  }
  if (input.start || justPressed() || taps.length) {
    audio.menuSelect();
    screen = 'title';
  }
}
