/* <olv-nav-2> — the landing header as it stands in the Figma component nav/mega-menu on 17 Nov 2026
   (instance 1049:27604 in the frame "D01 · Hero ZERO", 1755 × 80).

   It is <olv-nav> (olv-nav.js, which stays as it is for the concepts built with it) with the bar of the new
   component: the same menu, the same panels, the same keyboard and pointer behaviour, the same events and API.
   Load olv-nav.js first; this file builds on its element.

   What is different in the bar:
   · the six items have no fill (the bar is clear glass in Figma: white at 0 % with a blur, nothing to see on a sky);
   · the sixth item reads "Technology" (it was "Company"). In the Hero Lab its panel still holds the working links of
     the lab and the versions; its id for open() stays "company";
   · on the right: two round boxes with icons (icon-box 48, tint-blue: search-01 and globe-02 of the icon set),
     "Login" as an outline button (button, outline-navy, size M) and "Book a demo" (the blue button with the white
     circle). They are a picture of the real header: they lead nowhere in the prototype;
   · the logo is the one of the component (168.95 × 40.53), in the brand colours.

   <olv-nav-2></olv-nav-2>        the host is a block 1755 u × 80 u; the page places it
   el.opened · el.open(id) · el.close() · event "olv-nav": as <olv-nav>

   --u is one pixel of the 1920 frame; the element reads it from where it sits (1px without it). Live text is Roboto
   (the component in Figma sets "Book a Demo" in Commissioner Bold and in title case; here it is Roboto Bold in
   sentence case, as all copy). */
(() => {
  if (customElements.get('olv-nav-2')) return;
  const Base = customElements.get('olv-nav');
  if (!Base) { console.warn('olv-nav-2: load olv-nav.js first'); return; }

  // the logo of the component: the ring in two parts and the letters l, i, v, a, w (168.95 × 40.53)
  const LOGO = `<svg viewBox="0 0 168.95 40.53" role="img" aria-label="Olivaw"><g fill="currentColor">
    <path d="M35.99 8.01C38.5 11.35 39.98 15.5 39.98 19.99C39.98 31.03 31.03 39.98 19.99 39.98C15.5 39.98 11.35 38.5 8.01 35.99L9.6 34.4C11.85 32.15 15.36 31.97 18.52 32.34C19 32.4 19.49 32.43 19.99 32.43C26.86 32.43 32.43 26.86 32.43 19.99C32.43 19.49 32.4 19 32.34 18.52C31.97 15.36 32.15 11.85 34.4 9.6L35.99 8.01Z"/>
    <path transform="translate(46.23 3.43)" d="M0 36.55L0 0L7.55 0L7.55 36.55L0 36.55Z"/>
    <path transform="translate(59.8 2.07)" d="M0.55 37.92L0.55 12.2L8.1 12.2L8.1 37.92L0.55 37.92ZM4.32 8.26C2.97 8.26 1.92 7.88 1.15 7.11C0.38 6.31 0 5.31 0 4.1C0 2.9 0.38 1.92 1.15 1.15C1.92 0.38 2.97 0 4.32 0C5.64 0 6.68 0.4 7.44 1.2C8.24 1.97 8.65 2.95 8.65 4.16C8.65 5.36 8.24 6.35 7.44 7.11C6.68 7.88 5.64 8.26 4.32 8.26Z"/>
    <path transform="translate(71.88 14.27)" d="M9.74 25.72L0 0L8.1 0L14.01 18.11L19.86 0L27.91 0L18.11 25.72L9.74 25.72Z"/>
    <path transform="translate(100.39 13.72)" d="M9.41 26.81C7.66 26.81 6.06 26.52 4.6 25.94C3.17 25.35 2.04 24.48 1.2 23.31C0.4 22.14 0 20.72 0 19.04C0 17.29 0.42 15.89 1.26 14.83C2.1 13.73 3.23 12.91 4.65 12.37C6.07 11.78 7.66 11.38 9.41 11.16L17.67 10.18C17.42 8.79 16.78 7.79 15.76 7.17C14.74 6.55 13.55 6.24 12.2 6.24C11.07 6.24 9.87 6.44 8.59 6.84C7.35 7.24 5.89 7.92 4.21 8.86L1.86 3.39C3.5 2.26 5.25 1.42 7.11 0.88C8.97 0.29 10.83 0 12.69 0C16.78 0 19.9 0.88 22.05 2.63C24.24 4.34 25.33 7 25.33 10.61L25.33 26.26L18.17 26.26L18.17 23.36C17.11 24.6 15.89 25.5 14.5 26.04C13.15 26.56 11.45 26.81 9.41 26.81ZM11.71 21.01C12.99 21.01 14.06 20.77 14.94 20.3C15.85 19.83 16.54 19.19 17.02 18.38C17.53 17.58 17.78 16.72 17.78 15.81L17.78 15.05L11.93 15.81C10.51 16 9.45 16.31 8.75 16.74C8.06 17.14 7.71 17.76 7.71 18.6C7.71 19.41 8.04 20.01 8.7 20.41C9.39 20.81 10.4 21.01 11.71 21.01Z"/>
    <path transform="translate(126.27 14.27)" d="M8.86 25.72L0 0L8.1 0L12.86 16.47L18 0L24.62 0L29.77 16.47L34.64 0L42.68 0L33.76 25.72L26.37 25.72L21.39 9.63L16.25 25.72L8.86 25.72Z"/>
    <path class="accent" d="M19.99 0C24.49 0 28.64 1.48 31.98 3.99L30.38 5.58C28.14 7.83 24.62 8.01 21.47 7.64C20.98 7.58 20.49 7.55 19.99 7.55C13.12 7.55 7.55 13.12 7.55 19.99C7.55 20.49 7.58 20.98 7.64 21.47C8.01 24.62 7.83 28.14 5.58 30.38L3.99 31.98C1.48 28.64 0 24.49 0 19.99C0 8.95 8.95 0 19.99 0Z"/>
  </g></svg>`;
  // search-01 and globe-02 of the icon set: 24 box, stroke 1.5, round ends
  const ICON = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const SEARCH = ICON('<path d="M19 11C19 6.58 15.42 3 11 3C6.58 3 3 6.58 3 11C3 15.42 6.58 19 11 19C15.42 19 19 15.42 19 11Z"/><path d="M17 17L21 21"/>');
  const GLOBE = ICON('<path d="M12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22Z"/><path d="M8 12C8 18 12 22 12 22C12 22 16 18 16 12C16 6 12 2 12 2C12 2 8 6 8 12Z"/><path d="M21 15L3 15M21 9L3 9"/>');
  const ATOM = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#fff"/><path d="M13 10C13 10 19 14.42 19 16C19 17.58 13 22 13 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const CSS = `
    .logo { height: calc(40.53 * var(--n)); width: calc(168.95 * var(--n)); }
    .logo svg { width: 100%; height: 100%; }
    /* the items of the new component have no fill and no glass of their own */
    .item { background: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; }
    /* the right end of the bar: two icon boxes, Login, Book a demo (48 high, 16 apart; the two boxes 4 apart) */
    .tools { flex: none; display: flex; align-items: center; gap: calc(16 * var(--n)); }
    .boxes { display: flex; gap: calc(4 * var(--n)); }
    .box { width: calc(48 * var(--n)); height: calc(48 * var(--n)); border-radius: 50%; display: grid; place-items: center; background: var(--olv-alpha-blue-12, rgba(0, 108, 245, .12)); }
    .box svg { display: block; width: calc(24 * var(--n)); height: calc(24 * var(--n)); }
    .enter { height: calc(48 * var(--n)); padding: 0 calc(24 * var(--n)); border-radius: calc(24 * var(--n)); display: inline-flex; align-items: center;
      box-shadow: inset 0 0 0 max(1px, calc(1 * var(--n))) currentColor; font-weight: 600; font-size: calc(14 * var(--n)); line-height: calc(16 * var(--n)); white-space: nowrap; }
    /* 162 wide in the component (its label is a little wider there); the label stands left, the circle right */
    .demo { box-sizing: border-box; min-width: calc(162 * var(--n)); height: calc(48 * var(--n)); padding: 0 calc(8 * var(--n)) 0 calc(16 * var(--n)); border-radius: calc(24 * var(--n));
      display: inline-flex; align-items: center; justify-content: space-between; gap: calc(8 * var(--n));
      background: var(--olv-electric-blue, #006CF5); color: #fff; font-weight: 700; font-size: calc(16 * var(--n)); line-height: calc(30 * var(--n)); white-space: nowrap; }
    .demo svg { display: block; width: calc(32 * var(--n)); height: calc(32 * var(--n)); color: var(--olv-electric-blue, #006CF5); }
    /* narrow hosts: the lab stays reachable; the boxes and Login step back first, then the blue button */
    @container (max-width: 900px) { .boxes, .enter { display: none; } }
    @container (max-width: 400px) { .demo { display: none; } }
  `;

  class OlvNav2 extends Base {
    _build() {
      super._build();
      const root = this.shadowRoot;
      root.querySelector('style').insertAdjacentHTML('afterend', `<style>${CSS}</style>`);
      root.querySelector('.logo').innerHTML = LOGO;
      // the sixth item: "Technology" in the new component (its panel keeps the id "company")
      const last = root.querySelector('.item[data-menu="company"]'), panel = root.querySelector('.panel[data-menu="company"]');
      if (last && last.firstChild) last.firstChild.nodeValue = 'Technology';
      if (panel) panel.setAttribute('aria-label', 'Technology');
      const login = root.querySelector('.login');
      if (login) {
        login.insertAdjacentHTML('afterend', `<span class="tools"><span class="boxes" aria-hidden="true"><span class="box">${SEARCH}</span><span class="box">${GLOBE}</span></span>`
          + `<span class="enter">Login</span><span class="demo">Book a demo ${ATOM}</span></span>`);
        login.remove();
      }
    }
  }
  customElements.define('olv-nav-2', OlvNav2);
})();
