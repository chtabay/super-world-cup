// Entrées unifiées clavier + tactile.
// Expose un état: { moveX, moveY, aHeld, aPressed, aReleased, bHeld, bPressed, start }
// A = tir (maintenir pour charger) / tacle en défense. B = passe / changement de joueur.

export class Input {
  constructor() {
    this.moveX = 0;
    this.moveY = 0;
    this.aHeld = false;
    this.bHeld = false;
    this.aPressed = false;
    this.aReleased = false;
    this.bPressed = false;
    this.start = false;
    this.anyPressed = false;

    this._keys = new Set();
    this._prevA = false;
    this._prevB = false;
    this._touchA = false;
    this._touchB = false;
    this._stick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 };
    this._startQueued = false;
    this._anyQueued = false;
    this.isTouch = false;

    window.addEventListener('keydown', e => {
      if (e.repeat) return;
      this._keys.add(e.code);
      this._anyQueued = true;
      if (e.code === 'Enter') this._startQueued = true;
      if (e.code === 'KeyP' || e.code === 'Escape') this._pauseQueued = true;
      if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this._keys.delete(e.code));

    this._setupTouch();
  }

  _setupTouch() {
    const stickZone = document.getElementById('stick-zone');
    const btnA = document.getElementById('btn-a');
    const btnB = document.getElementById('btn-b');
    if (!stickZone) return;

    const markTouch = () => {
      if (!this.isTouch) {
        this.isTouch = true;
        document.body.classList.add('touch');
      }
    };
    window.addEventListener('touchstart', () => { markTouch(); this._anyQueued = true; this._startQueued = true; }, { passive: false, once: false });

    // Joystick dynamique : l'origine se place là où le doigt touche
    stickZone.addEventListener('touchstart', e => {
      e.preventDefault();
      const t = e.changedTouches[0];
      this._stick = { active: true, id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
    }, { passive: false });

    const stickMove = e => {
      if (!this._stick.active) return;
      for (const t of e.changedTouches) {
        if (t.identifier === this._stick.id) {
          this._stick.x = t.clientX;
          this._stick.y = t.clientY;
          e.preventDefault();
        }
      }
    };
    const stickEnd = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === this._stick.id) this._stick.active = false;
      }
    };
    stickZone.addEventListener('touchmove', stickMove, { passive: false });
    stickZone.addEventListener('touchend', stickEnd);
    stickZone.addEventListener('touchcancel', stickEnd);

    const bindBtn = (el, prop) => {
      el.addEventListener('touchstart', e => {
        e.preventDefault();
        this[prop] = true;
        el.classList.add('pressed');
      }, { passive: false });
      const off = e => {
        e.preventDefault();
        this[prop] = false;
        el.classList.remove('pressed');
      };
      el.addEventListener('touchend', off, { passive: false });
      el.addEventListener('touchcancel', off, { passive: false });
    };
    bindBtn(btnA, '_touchA');
    bindBtn(btnB, '_touchB');
  }

  // Renvoie l'état du joystick virtuel pour l'affichage (ou null)
  stickVisual() {
    if (!this._stick.active) return null;
    const dx = this._stick.x - this._stick.ox;
    const dy = this._stick.y - this._stick.oy;
    const d = Math.hypot(dx, dy);
    const max = 52;
    const k = d > max ? max / d : 1;
    return { ox: this._stick.ox, oy: this._stick.oy, dx: dx * k, dy: dy * k };
  }

  update() {
    // -- déplacement
    let mx = 0, my = 0;
    const k = this._keys;
    if (k.has('ArrowLeft') || k.has('KeyA') || k.has('KeyQ')) mx -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) mx += 1;
    if (k.has('ArrowUp') || k.has('KeyW') || k.has('KeyZ')) my -= 1;
    if (k.has('ArrowDown') || k.has('KeyS')) my += 1;

    if (this._stick.active) {
      const dx = this._stick.x - this._stick.ox;
      const dy = this._stick.y - this._stick.oy;
      const d = Math.hypot(dx, dy);
      const dead = 8, max = 52;
      if (d > dead) {
        const m = Math.min(1, (d - dead) / (max - dead));
        mx = (dx / d) * m;
        my = (dy / d) * m;
      }
    }
    const mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; }
    this.moveX = mx;
    this.moveY = my;

    // -- boutons (A: X ou L; B: C, V ou K)
    const a = this._touchA || k.has('KeyX') || k.has('KeyL') || k.has('Space');
    const b = this._touchB || k.has('KeyC') || k.has('KeyV') || k.has('KeyK');
    this.aPressed = a && !this._prevA;
    this.aReleased = !a && this._prevA;
    this.bPressed = b && !this._prevB;
    this.aHeld = a;
    this.bHeld = b;
    this._prevA = a;
    this._prevB = b;

    this.start = this._startQueued;
    this.pause = this._pauseQueued;
    this.anyPressed = this._anyQueued || this.aPressed || this.bPressed;
    this._startQueued = false;
    this._pauseQueued = false;
    this._anyQueued = false;
  }
}
