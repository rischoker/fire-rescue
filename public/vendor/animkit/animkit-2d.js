/**
 * AnimKit 2D — la misma API de AnimKit para spritesheets en <canvas> (p. ej. hojas de Sprite Forge).
 * Autor: Leonardo Perez Espinosa (rischoker) · https://github.com/rischoker/animkit
 *
 *   const hero = new SpriteAnimator(imagen, {
 *     frameWidth: 64, frameHeight: 64,
 *     anims: {
 *       idle:   { row: 0, frames: 6, fps: 8 },
 *       walk:   { row: 1, frames: 8, fps: 12 },
 *       run:    { row: 2, frames: 8, fps: 16 },
 *       attack: { row: 3, frames: 6, fps: 14, events: [{ at: 0.5, name: 'impact' }] },
 *       die:    { row: 4, frames: 7, fps: 10 },
 *     },
 *   });
 *   hero.move(vel); hero.action('attack'); hero.update(dt); hero.draw(ctx, x, y, { flip, scale });
 *
 * Cada animación puede usar { row, frames } (fila de la hoja) o { cells: [[col,row], ...] }.
 * Las transiciones se mezclan con un fundido cruzado corto para que no se vean bruscas.
 */

const ONCE = new Set(['jump', 'land', 'attack', 'cast', 'shoot', 'hit', 'die', 'interact', 'wave', 'victory']);
const LOCO = ['idle', 'walk', 'run', 'sprint'];

export class SpriteAnimator {
  constructor(image, opts = {}) {
    this.image = image;
    this.fw = opts.frameWidth;
    this.fh = opts.frameHeight;
    this.anims = opts.anims || {};
    this.fade = opts.fade ?? 0.12;
    this.speeds = { idle: 0, walk: 1.6, run: 4.5, sprint: 7, ...(opts.speeds || {}) };
    this.speedSync = opts.speedSync ?? true;
    this.anchor = opts.anchor || { x: 0.5, y: 1 }; // pies abajo al centro
    this._listeners = {};
    this.cur = this._state(this.has('idle') ? 'idle' : Object.keys(this.anims)[0]);
    this.prev = null;
    this.mix = 1;
    this.speed = 0;
    this.base = this.cur.name;
    this.shot = null;
    this.dead = false;
  }

  has(name) { return !!this.anims[name]; }
  names() { return Object.keys(this.anims); }
  on(evt, fn) { (this._listeners[evt] ||= []).push(fn); return () => this.off(evt, fn); }
  off(evt, fn) { this._listeners[evt] = (this._listeners[evt] || []).filter((f) => f !== fn); }
  _emit(evt, d) { (this._listeners[evt] || []).forEach((f) => f(d)); }

  _cells(a) {
    if (a.cells) return a.cells;
    return Array.from({ length: a.frames }, (_, i) => [(a.col || 0) + i, a.row || 0]);
  }

  _state(name, opts = {}) {
    const a = this.anims[name];
    if (!a) return null;
    const once = opts.loop === false || (opts.loop === undefined && (a.loop === false || (a.loop === undefined && ONCE.has(name))));
    return {
      name, a, cells: this._cells(a), t: 0, once, speed: opts.speed ?? 1,
      events: (opts.events || a.events || []).map((e) => ({ ...e, fired: false })),
      done: false,
    };
  }

  _switch(st, fade) {
    if (!st) return;
    this.prev = this.cur;
    this.cur = st;
    this.mix = (fade ?? this.fade) > 0 ? 0 : 1;
    this._fadeTime = fade ?? this.fade;
  }

  _baseName() {
    if (this.base !== 'loco') return this.base;
    const tiers = LOCO.filter((n) => this.has(n));
    let pick = tiers[0];
    for (const n of tiers) if (this.speed >= this.speeds[n] * 0.75 || n === tiers[0]) pick = n;
    return pick;
  }

  move(speed) {
    if (this.dead) return this;
    this.speed = Math.max(0, speed);
    this.base = 'loco';
    if (!this.shot) {
      const n = this._baseName();
      if (n !== this.cur.name) this._switch(this._state(n));
    }
    return this;
  }

  play(name, opts = {}) {
    if (this.dead) return this;
    if (LOCO.includes(name) && this.has(name)) return this.move(this.speeds[name]);
    if (!this.has(name)) { console.warn(`[AnimKit2D] no hay animación "${name}"`); return this; }
    this.base = name;
    if (!this.shot && this.cur.name !== name) this._switch(this._state(name, opts), opts.fade);
    return this;
  }

  action(name, opts = {}) {
    if (this.dead && name !== 'die') return Promise.resolve(false);
    if (!this.has(name)) { console.warn(`[AnimKit2D] no hay animación "${name}"`); return Promise.resolve(false); }
    if (this.shot && this.shot.resolve) this.shot.resolve(false);
    const st = this._state(name, { ...opts, loop: false });
    st.then = opts.then;
    st.hold = !!opts.hold;
    this.shot = st;
    this._switch(st, opts.fade ?? 0.05);
    return new Promise((res) => { st.resolve = res; });
  }

  die(opts = {}) { const p = this.action('die', { ...opts, hold: true }); this.dead = true; return p; }

  revive() {
    this.dead = false; this.shot = null; this.base = 'loco'; this.speed = 0;
    this._switch(this._state(this._baseName()));
    return this;
  }

  _advance(st, dt) {
    let fps = st.a.fps || 10;
    if (this.speedSync && this.base === 'loco' && !this.shot && LOCO.includes(st.name) && st.name !== 'idle') {
      fps *= Math.max(0.6, Math.min(1.5, this.speed / this.speeds[st.name]));
    }
    st.t += dt * fps * st.speed;
    const n = st.cells.length;
    if (st.once && st.t >= n) { st.t = n - 0.001; st.done = true; }
  }

  update(dt) {
    dt = Math.min(dt, 0.1);
    if (this.prev) this._advance(this.prev, dt);
    this._advance(this.cur, dt);
    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + dt / Math.max(0.0001, this._fadeTime));
      if (this.mix >= 1) this.prev = null;
    }
    const s = this.cur;
    if (s.events.length) {
      const p = s.t / s.cells.length;
      for (const e of s.events) if (!e.fired && p >= e.at) { e.fired = true; this._emit('event', { name: e.name, action: s.name }); if (e.fn) e.fn(); }
    }
    if (this.shot && s === this.shot && s.done) {
      this._emit('end', { name: s.name });
      if (s.resolve) { s.resolve(true); s.resolve = null; }
      if (!s.hold) {
        this.shot = null;
        if (s.then) this.base = s.then;
        this._switch(this._state(this._baseName()));
      }
    }
    if (!this.shot && this.base === 'loco') {
      const n = this._baseName();
      if (n !== this.cur.name) this._switch(this._state(n));
    }
    return this;
  }

  _drawState(ctx, st, x, y, o, alpha) {
    if (!st || alpha <= 0) return;
    const [cx, cy] = st.cells[Math.floor(st.t) % st.cells.length];
    const sc = o.scale ?? 1;
    const w = this.fw * sc, h = this.fh * sc;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    if (o.flip) ctx.scale(-1, 1);
    ctx.drawImage(this.image, cx * this.fw, cy * this.fh, this.fw, this.fh, -w * this.anchor.x, -h * this.anchor.y, w, h);
    ctx.restore();
  }

  /** Dibuja el frame actual con su fundido. o: { scale, flip } */
  draw(ctx, x, y, o = {}) {
    // el frame anterior se desvanece detrás del actual (estela suave, sin parpadeo de transparencia)
    if (this.prev && this.mix < 1) this._drawState(ctx, this.prev, x, y, o, (1 - this.mix) * 0.7);
    this._drawState(ctx, this.cur, x, y, o, 1);
  }
}

export default SpriteAnimator;
