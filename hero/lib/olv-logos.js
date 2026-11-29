/* <olv-logos> — the partner logo strip of the Olivaw hero (15 Nov 2026).
   Figma "Olivaw Design Vibe 01", frame 930:12061, logos/set-2 (933:12190): eight logos in slate at 50 %, 106 px
   apart, on a band 88 px high. The strip floats from right to left without end.

   <olv-logos></olv-logos>                 full width of its parent, 88 u high; the logos float on whatever is behind
   band="on"                               a light band behind the logos (off by default: Pavel, 15 Nov 2026)
   speed="40"                              u per second (default 40: one loop in about 44 s)

   --u is one pixel of the 1920 frame; the element reads it from where it sits (1px without it).
   One transform moves the whole strip (CSS animation on the compositor). It stops when the strip is off screen
   and does not move at all when the system asks for reduced motion.
   Pictures: logos/*.svg are the vector logos as exported from Figma; keenon, robotise and schindler are bitmaps
   there, so they are PNGs in the same slate (made from the tiles on the O.Assets page). */
(() => {
  if (customElements.get('olv-logos')) return;
  const HERE = new URL('logos/', document.currentScript.src).href;
  const REV = '2';
  // name, file, width and height in the 1920 frame
  const LOGOS = [
    ['Pudu Robotics', 'pudu.svg', 138.71, 36.8],
    ['Gausium', 'gausium.svg', 128.14, 36.8],
    ['Keenon Robotics', 'keenon.png', 130.84, 36.8],
    ['Robotise', 'robotise.png', 146.75, 29.9],
    ['LionsBot', 'lionsbot.png', 122.7, 36.8],
    ['CenoBots', 'cenobots.png', 156, 22],
    ['Schindler', 'schindler.png', 96.05, 88],
    ['KONE', 'kone.svg', 80, 40.48],
    ['TK Elevator', 'tk-elevator.svg', 80, 35.04],
    ['Otis', 'otis.svg', 104, 32.37],
  ];
  const GAP = 106;
  const LOOP = LOGOS.reduce((n, l) => n + l[2] + GAP, 0);   // one full set, in u
  const START = 128;                                         // where the first logo stands at the start, as in the frame

  const CSS = `
    :host { display: block; position: relative; height: calc(88 * var(--u, 1px)); overflow: hidden; contain: layout paint;
      --olv-logos-band: rgba(255, 255, 255, .6); }
    :host([hidden]) { display: none; }
    .band { position: absolute; inset: 0; background: var(--olv-logos-band); display: none; }
    :host([band="on"]) .band { display: block; }
    .probe { position: absolute; left: 0; top: 0; width: calc(1000 * var(--u, 1px)); height: 0; visibility: hidden; pointer-events: none; }
    .track { position: absolute; top: 0; left: calc(${(START - LOOP).toFixed(2)} * var(--u, 1px)); height: 100%; display: flex; opacity: .5;
      will-change: transform; animation: run var(--dur, 44s) linear infinite; }
    .set { flex: none; display: flex; align-items: center; margin: 0; padding: 0; list-style: none; }
    .set li { flex: none; display: block; margin-right: calc(${GAP} * var(--u, 1px)); }
    .set img { display: block; }
    @keyframes run { to { transform: translate3d(calc(${(-LOOP).toFixed(2)} * var(--u, 1px)), 0, 0); } }
    :host([data-idle]) .track { animation-play-state: paused; }
    @media (prefers-reduced-motion: reduce) { .track { animation: none; } }
  `;

  class OlvLogos extends HTMLElement {
    static get observedAttributes() { return ['speed']; }
    constructor() {
      super();
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><div class="band"></div><div class="track" data-track></div><i class="probe" data-probe></i>`;
      this._sets = 0;
    }
    connectedCallback() {
      this._speed();
      this._fill();
      this._ro = new ResizeObserver(() => this._fill());
      this._ro.observe(this);
      // off screen the strip stands still
      this._io = new IntersectionObserver(([e]) => this.toggleAttribute('data-idle', !e.isIntersecting));
      this._io.observe(this);
    }
    disconnectedCallback() {
      if (this._ro) this._ro.disconnect();
      if (this._io) this._io.disconnect();
    }
    attributeChangedCallback() { this._speed(); }
    _speed() {
      const v = parseFloat(this.getAttribute('speed'));
      this.style.setProperty('--dur', `${(LOOP / (v > 0 ? v : 40)).toFixed(2)}s`);
    }
    // as many sets as the width needs: the strip starts one set to the left and moves one more set left
    _fill() {
      const u = this.shadowRoot.querySelector('[data-probe]').getBoundingClientRect().width / 1000 || 1;   // --u in px, whatever it is made of
      const n = Math.max(3, Math.ceil(this.clientWidth / (LOOP * u) + 2));
      if (n === this._sets) return;
      this._sets = n;
      const item = ([name, file, w, h], real) =>
        `<li${real ? '' : ' aria-hidden="true"'}><img src="${HERE}${file}?r=${REV}" alt="${real ? name : ''}" decoding="async" draggable="false" style="width:calc(${w} * var(--u, 1px));height:calc(${h} * var(--u, 1px))"></li>`;
      // the list is read once: the first set carries the names, the copies are hidden from screen readers
      this.shadowRoot.querySelector('[data-track]').innerHTML = Array.from({ length: n }, (_, i) =>
        `<ul class="set"${i === 0 ? ' aria-label="Partners"' : ' aria-hidden="true"'}>${LOGOS.map((l) => item(l, i === 0)).join('')}</ul>`).join('');
    }
    /** names of the logos in the strip, in order */
    get names() { return LOGOS.map((l) => l[0]); }
    /** length of one loop in u */
    get loop() { return LOOP; }
  }
  customElements.define('olv-logos', OlvLogos);
})();
