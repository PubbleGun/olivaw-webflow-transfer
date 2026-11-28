/* <olv-device> — a rendered tablet body with a live screen.

   The body is a transparent picture (a Blender render). The screen is ordinary page content: whatever is put
   inside the element is laid out on a fixed artboard (1600 × 1040) and fitted onto the glass with a CSS matrix3d
   computed from the four screen corners that the render wrote next to the pictures. So the interface stays live
   HTML, sharp at every size, in the tilted view, in the front view and at every step of the turn between them.

   Two ways to use it:

   <olv-device src="tablet/v2/a/views.json" view="tilt" screen="on"><img src="…" alt="…"></olv-device>
     src      views.json of one tablet: { tilt: { img, size: [w, h], screen: [[x, y] × 4: TL, TR, BR, BL], artboard, glass_radius }, front: { … } }
     view     "tilt" or "front"

   <olv-device turn="tablet/v2/a/turn/turn.json" progress="0">…</olv-device>
     turn     turn.json of a frame sequence: { size, steps, artboard, glass_radius, frames: [{ img, screen }] } — frame 0 is
              the tilted pose, the last frame the front view; all frames share one size and the centre of the device
     progress 0 … 1, also el.progress = 0.4: the frame shown (the page scrubs it with the scroll)

   screen   "on" (default) or "off": the bare glass
   sheen    "on": a soft light across the glass, above the interface (the CSS variable --olv-device-sheen holds
            the gradient). Off by default, so the earlier tablets look as they did
   Event "olv-device" { view, model, size } once a view is on screen; in turn mode { turn: true, loaded, total }
   after the first frame and again when all frames are in. The shadow under the body is the CSS variable
   --olv-device-shadow (a filter), so it can be tuned or switched off from outside. */
(() => {
  // the 3×3 matrix that maps the unit artboard corners onto four points (8 equations, Gauss-Jordan)
  function homography(src, dst) {
    const A = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let piv = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      [A[c], A[piv]] = [A[piv], A[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
      }
    }
    return A.map((row, i) => row[8] / row[i]);   // a b c d e f g h
  }

  class OlvDevice extends HTMLElement {
    static get observedAttributes() { return ['src', 'view', 'turn', 'progress']; }

    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        :host { display: block; position: relative; }
        .frame { position: relative; width: 100%; opacity: 0; transition: opacity .2s ease-out; }
        .frame.is-on { opacity: 1; }
        .body { display: block; width: 100%; height: auto; user-select: none; -webkit-user-drag: none;
                filter: var(--olv-device-shadow, drop-shadow(14px 26px 30px rgba(74, 96, 143, .26)) drop-shadow(3px 6px 8px rgba(74, 96, 143, .16))); }
        canvas.body { height: 100%; }
        [hidden] { display: none; }
        .screen { position: absolute; left: 0; top: 0; transform-origin: 0 0; overflow: hidden; backface-visibility: hidden; }
        :host([screen="off"]) ::slotted(*) { visibility: hidden; }
        .sheen { position: absolute; inset: 0; pointer-events: none; display: none;
                 background: var(--olv-device-sheen,
                   linear-gradient(112deg, rgba(255, 255, 255, .42) 0%, rgba(255, 255, 255, .16) 20%, rgba(255, 255, 255, 0) 46%),
                   linear-gradient(292deg, rgba(7, 20, 38, .08) 0%, rgba(7, 20, 38, 0) 40%)); }
        :host([sheen="on"]) .sheen { display: block; }
        ::slotted(*) { display: block; width: 100%; height: 100%; }
        @media (prefers-reduced-motion: reduce) { .frame { transition: none; } }
      </style>
      <div class="frame"><img class="body" alt="" decoding="async"><canvas class="body" hidden></canvas><div class="screen"><slot></slot><div class="sheen"></div></div></div>`;
      this._frame = root.querySelector('.frame');
      this._body = root.querySelector('img.body');
      this._canvas = root.querySelector('canvas.body');
      this._screen = root.querySelector('.screen');
      this._views = null; this._base = ''; this._turn = null; this._p = 0;
    }

    connectedCallback() {
      this._ro = new ResizeObserver(() => this._fit()); this._ro.observe(this._frame);
      if (this.hasAttribute('progress')) this._p = Math.min(1, Math.max(0, +this.getAttribute('progress') || 0));
      if (this.getAttribute('turn')) this._loadTurn(); else if (this.getAttribute('src')) this._load();
    }
    disconnectedCallback() { this._ro && this._ro.disconnect(); }
    attributeChangedCallback(name, old, v) {
      if (old === v || !this.isConnected) return;
      if (name === 'progress') this.progress = +v || 0;
      else if (name === 'turn') { if (v) this._loadTurn(); }
      else if (this.getAttribute('turn')) return;          // a sequence is on: views are not used
      else if (name === 'src') this._load(); else this._show();
    }

    get view() { return this.getAttribute('view') === 'front' ? 'front' : 'tilt'; }
    get model() { return (this._turn && this._turn._model) || (this._views && this._views._model); }
    get progress() { return this._p; }
    set progress(p) { this._p = Math.min(1, Math.max(0, +p || 0)); this._paint(); }

    _layout(v) {
      this._frame.style.aspectRatio = `${v.size[0]} / ${v.size[1]}`;
      this._screen.style.width = `${v.artboard[0]}px`; this._screen.style.height = `${v.artboard[1]}px`;
      this._screen.style.borderRadius = `${v.glass_radius || 0}px`;
    }

    /* ---------- one picture per view ---------- */
    async _load() {
      const src = this.getAttribute('src'), url = new URL(src, document.baseURI);
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status}`);
        const views = await res.json();
        if (this.getAttribute('src') !== src) return;   // a newer request is on its way
        this._views = views; this._base = url;
        this._show();
      } catch (e) { console.warn('olv-device: cannot load', src, e); }
    }

    _show() {
      const v = this._views && this._views[this.view];
      if (!v) return;
      const url = new URL(v.img, this._base).href, token = (this._token = (this._token || 0) + 1);
      const next = new Image();
      next.onload = () => {
        if (token !== this._token) return;
        this._v = v;
        this._body.src = url;
        this._layout(v);
        this._fit();
        this._frame.classList.add('is-on');
        this.dispatchEvent(new CustomEvent('olv-device', { detail: { view: this.view, model: this.model, size: v.size } }));
      };
      next.src = url;
    }

    /* ---------- the turn: a frame sequence ---------- */
    async _loadTurn() {
      const src = this.getAttribute('turn'), url = new URL(src, document.baseURI);
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status}`);
        const t = await res.json();
        if (this.getAttribute('turn') !== src) return;
        const turn = this._turn = { ...t, images: new Array(t.frames.length), shown: -1 };
        this._body.hidden = true; this._canvas.hidden = false;
        this._layout(t);
        const load = (i) => new Promise((done) => {
          const im = new Image();
          im.onload = () => { turn.images[i] = im; done(); };
          im.onerror = () => done();
          im.src = new URL(t.frames[i].img, url).href;
        });
        const total = t.frames.length, first = this._index();
        await load(first);
        if (this._turn !== turn) return;
        this._paint();
        this._frame.classList.add('is-on');
        this.dispatchEvent(new CustomEvent('olv-device', { detail: { turn: true, loaded: 1, total, model: this.model, size: t.size } }));
        // the rest, from the frame on screen outwards, a few at a time
        const order = [];
        for (let d = 1; d < total; d++) { if (first + d < total) order.push(first + d); if (first - d >= 0) order.push(first - d); }
        while (order.length) {
          await Promise.all(order.splice(0, 4).map(load));
          if (this._turn !== turn) return;
          this._paint();
        }
        this.dispatchEvent(new CustomEvent('olv-device', { detail: { turn: true, loaded: total, total, model: this.model, size: t.size } }));
      } catch (e) { console.warn('olv-device: cannot load', src, e); }
    }

    _index() { return this._turn ? Math.round(this._p * this._turn.steps) : 0; }

    _paint() {
      const t = this._turn;
      if (!t) return;
      let i = this._index();
      if (!t.images[i]) {                               // not loaded yet: the nearest frame that is
        let best = -1;
        for (let d = 1; d < t.images.length && best < 0; d++) best = t.images[i - d] ? i - d : t.images[i + d] ? i + d : -1;
        if (best < 0) return;
        i = best;
      }
      if (i === t.shown) return;
      const im = t.images[i], c = this._canvas;
      if (c.width !== im.naturalWidth || c.height !== im.naturalHeight) { c.width = im.naturalWidth; c.height = im.naturalHeight; }
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(im, 0, 0);
      t.shown = i;
      this._v = { size: t.size, artboard: t.artboard, screen: t.frames[i].screen };
      this._fit();
    }

    _fit() {
      const v = this._v, w = this._frame.clientWidth;
      if (!v || !w) return;
      const k = w / v.size[0], [aw, ah] = v.artboard;
      const h = homography([[0, 0], [aw, 0], [aw, ah], [0, ah]], v.screen.map(([x, y]) => [x * k, y * k]));
      if (!h) return;
      const [a, b, c, d, e, f, g, i] = h;
      this._screen.style.transform = `matrix3d(${a},${d},0,${g}, ${b},${e},0,${i}, 0,0,1,0, ${c},${f},0,1)`;
    }
  }

  if (!customElements.get('olv-device')) customElements.define('olv-device', OlvDevice);
})();
