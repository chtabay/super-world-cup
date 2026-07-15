// Chargement des spritesheets PixelLab + recoloration des maillots par équipe.
// Le sprite source porte un maillot ROUGE : on remappe les pixels à dominante
// rouge vers la couleur d'équipe en préservant l'ombrage.
import { DIRS } from './constants.js';

const ANIMS = ['idle', 'run', 'slide', 'hurt', 'ko', 'celebrate'];
const REQUIRED = ['idle', 'run', 'slide'];   // les grimaces sont optionnelles

export class SpriteBank {
  constructor() {
    this.loaded = false;
    // frames[anim][dir] = [canvas, ...] (source rouge)
    this.frames = { idle: {}, run: {}, slide: {}, hurt: {}, ko: {}, celebrate: {} };
    // cache recoloré : key = `${color}|${anim}|${dir}|${i}`
    this._tinted = new Map();
  }

  async load() {
    let manifest;
    try {
      const res = await fetch('assets/manifest.json');
      if (!res.ok) throw new Error('no manifest');
      manifest = await res.json();
    } catch {
      this.loaded = false;
      return false; // le rendu utilisera des placeholders
    }
    const jobs = [];
    for (const anim of ANIMS) {
      const entry = manifest[anim];
      if (!entry) continue;
      for (const dir of DIRS) {
        const files = entry[dir];
        if (!files) continue;
        this.frames[anim][dir] = new Array(files.length);
        files.forEach((f, i) => {
          jobs.push(loadImage('assets/' + f)
            .then(img => { this.frames[anim][dir][i] = toCanvas(img); })
            .catch(() => {}));   // une grimace manquante ne bloque pas le jeu
        });
      }
    }
    await Promise.all(jobs);
    this.loaded = REQUIRED.every(a => this.frames[a]['south'] && this.frames[a]['south'].length);
    return this.loaded;
  }

  /** Frame recolorée pour une équipe. anim ∈ idle|run|slide, t = phase 0..1 */
  get(color, anim, dir, t) {
    const src = this.frames[anim]?.[dir];
    if (!src || !src.length) return null;
    const i = Math.min(src.length - 1, Math.floor(t * src.length)) | 0;
    if (!src[i]) return null;
    const key = color + '|' + anim + '|' + dir + '|' + i;
    let c = this._tinted.get(key);
    if (!c) {
      c = tint(src[i], color);
      this._tinted.set(key, c);
    }
    return c;
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function toCanvas(img) {
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  return c;
}

/** Remplace les pixels à dominante rouge par `hex`, ombrage préservé. */
function tint(srcCanvas, hex) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(srcCanvas, 0, 0);
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const tr = parseInt(hex.slice(1, 3), 16);
  const tg = parseInt(hex.slice(3, 5), 16);
  const tb = parseInt(hex.slice(5, 7), 16);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 10) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    // rouge saturé (maillot/chaussettes), pas la peau
    if (r > 70 && r > g * 1.55 && r > b * 1.55) {
      const shade = Math.min(1.25, r / 200);       // préserve les ombres
      d[i]     = Math.min(255, tr * shade);
      d[i + 1] = Math.min(255, tg * shade);
      d[i + 2] = Math.min(255, tb * shade);
    }
  }
  ctx.putImageData(im, 0, 0);
  return c;
}
