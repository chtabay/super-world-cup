// Audio 8-bit généré en WebAudio : aucun asset externe.
class Chip {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.musicTimer = null;
    this.enabled = true;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      return true;
    } catch { return false; }
  }

  _osc(type, freq, t0, dur, vol = 0.3, slide = 0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  _noise(t0, dur, vol = 0.25, freq = 1200) {
    const ctx = this.ctx;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  kick()   { if (!this.ensure()) return; const t = this.ctx.currentTime; this._noise(t, 0.08, 0.35, 900); this._osc('square', 180, t, 0.09, 0.25, -120); }
  volley() { if (!this.ensure()) return; const t = this.ctx.currentTime; this._noise(t, 0.1, 0.45, 1800); this._osc('square', 520, t, 0.12, 0.25, -320); }
  punt()   { if (!this.ensure()) return; const t = this.ctx.currentTime; this._noise(t, 0.12, 0.4, 500); this._osc('triangle', 110, t, 0.22, 0.4, -60); }
  dive()   { if (!this.ensure()) return; const t = this.ctx.currentTime; this._noise(t, 0.22, 0.22, 420); }
  pass()   { if (!this.ensure()) return; const t = this.ctx.currentTime; this._noise(t, 0.05, 0.22, 1400); }
  bounce() { if (!this.ensure()) return; const t = this.ctx.currentTime; this._osc('square', 220, t, 0.06, 0.15, -80); }
  tackle() { if (!this.ensure()) return; const t = this.ctx.currentTime; this._noise(t, 0.18, 0.3, 500); this._osc('sawtooth', 120, t, 0.15, 0.2, -60); }
  steal()  { if (!this.ensure()) return; const t = this.ctx.currentTime; this._osc('square', 500, t, 0.07, 0.2, 200); }
  charge() { if (!this.ensure()) return; const t = this.ctx.currentTime; this._osc('square', 300, t, 0.3, 0.12, 500); }

  superShot() {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.25, 0.4, 800);
    this._osc('sawtooth', 700, t, 0.35, 0.3, -550);
    this._osc('square', 350, t, 0.35, 0.2, -260);
  }

  whistle(long = false) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const dur = long ? 0.7 : 0.35;
    this._osc('square', 2200, t, dur, 0.18);
    this._osc('square', 2215, t, dur, 0.18);
    if (long) { this._osc('square', 2200, t + 0.8, 0.35, 0.18); this._osc('square', 2200, t + 1.25, 0.8, 0.18); }
  }

  goal() {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const notes = [523, 659, 784, 1047, 784, 1047, 1319];
    notes.forEach((f, i) => {
      this._osc('square', f, t + i * 0.09, 0.14, 0.22);
      this._osc('triangle', f / 2, t + i * 0.09, 0.14, 0.25);
    });
    this._noise(t, 1.4, 0.12, 600);
  }

  menuMove()   { if (!this.ensure()) return; this._osc('square', 700, this.ctx.currentTime, 0.05, 0.15); }
  menuSelect() { if (!this.ensure()) return; const t = this.ctx.currentTime; this._osc('square', 600, t, 0.07, 0.2); this._osc('square', 900, t + 0.08, 0.12, 0.2); }

  // Petit jingle de titre en boucle
  startTitleMusic() {
    if (!this.ensure() || this.musicTimer) return;
    const seq = [
      [392, 0.00], [523, 0.15], [659, 0.30], [784, 0.45],
      [659, 0.70], [784, 0.85], [1047, 1.00],
      [0, 1.4], [880, 1.6], [784, 1.75], [659, 1.9], [523, 2.05],
    ];
    const loopLen = 2.6;
    const playBar = () => {
      const t = this.ctx.currentTime + 0.05;
      for (const [f, dt] of seq) {
        if (!f) continue;
        this._osc('square', f, t + dt, 0.13, 0.08);
        this._osc('triangle', f / 2, t + dt, 0.15, 0.1);
      }
    };
    playBar();
    this.musicTimer = setInterval(playBar, loopLen * 1000);
  }

  stopTitleMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }

  // Bruit de foule continu pendant le match
  startCrowd() {
    if (!this.ensure() || this.crowdGain) return;
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let v = 0;
    for (let i = 0; i < len; i++) {
      v = v * 0.98 + (Math.random() * 2 - 1) * 0.02;
      d[i] = v * 8;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = 0.06;
    src.connect(f).connect(this.crowdGain).connect(this.master);
    src.start();
    this._crowdSrc = src;
  }

  crowdExcite() {
    if (!this.crowdGain) return;
    const t = this.ctx.currentTime;
    this.crowdGain.gain.cancelScheduledValues(t);
    this.crowdGain.gain.setValueAtTime(0.22, t);
    this.crowdGain.gain.exponentialRampToValueAtTime(0.06, t + 2.5);
  }

  stopCrowd() {
    if (this._crowdSrc) { try { this._crowdSrc.stop(); } catch {} this._crowdSrc = null; this.crowdGain = null; }
  }
}

export const audio = new Chip();
