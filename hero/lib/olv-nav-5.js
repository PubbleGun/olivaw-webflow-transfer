/* <olv-nav-5> — the landing header of the homepage, build 8 (23 Nov 2026, after Pavel's notes of 18:38).

   It is <olv-nav-4> (olv-nav-4.js, which stays as it is for Concept Zero v6 and v7) with four changes:
   · more room inside the plate: 28 before the logo and after "Book a demo" (was 16), and the open panel 12 wider on
     each side to match; the page places the host 12 further out on each side (Concept Zero v8: PLACE.nav.pad 28);
   · hover on the tools of the bar: the two round boxes (search, language) turn a stronger blue, Login fills navy,
     "Book a demo" turns a lighter blue and its arrow steps forward; keyboard focus shows a ring;
   · the promo card of an open panel reacts: the picture lifts and zooms slightly, its button ("See how it works" and
     the others, baked into the picture) lights up with a ring;
   · tone="dark": over a dark block of the page (the page tells which: [data-nav-dark]) the logo, the items and the
     tools turn white on a dark glass plate. An open panel keeps its white card and dark text. Concept Zero v8 sets the
     attribute from what lies under the header; a page without it keeps the light header.
   Load olv-nav.js, olv-nav-2.js, olv-nav-3.js and olv-nav-4.js first.

   26 Nov 2026: the globe opens a language panel (Oliver's countries, not clickable yet).

   <olv-nav-5 tone="dark"></olv-nav-5>   the host is a block 1779 u × 80 u (24 wider than <olv-nav-4>); the page places it */
(() => {
  if (customElements.get('olv-nav-5')) return;
  const Base = customElements.get('olv-nav-4');
  if (!Base) { console.warn('olv-nav-5: load olv-nav.js, olv-nav-2.js, olv-nav-3.js and olv-nav-4.js first'); return; }
  // the button baked into each promo picture (520 × 360): left 40, top 272, 48 high; its width
  const PROMO_BTN = { product: 155, solutions: 226, partners: 194, integrations: 188, resources: 183 };
  // 26 Nov (Pavel, Oliver's list): the countries of the language panel, each in its own language with its languages; the
  // entries are not links yet (the site has one language so far). "BeNeLux" is its three countries; Switzerland once.
  const LANDS = [
    ['Deutschland', ['Deutsch']], ['Österreich', ['Deutsch']], ['Schweiz', ['Deutsch', 'Français', 'Italiano']],
    ['België · Belgique', ['Nederlands', 'Français']], ['Nederland', ['Nederlands']], ['Luxembourg', ['Français', 'Deutsch']],
    ['Danmark', ['Dansk']], ['Sverige', ['Svenska']], ['Norge', ['Norsk']], ['Suomi', ['Suomi']],
    ['Polska', ['Polski']], ['France', ['Français']], ['Italia', ['Italiano']], ['España', ['Español']], ['Portugal', ['Português']],
    ['Česká republika', ['Čeština']], ['Slovenija', ['Slovenščina']], ['United Kingdom', ['English']], ['Ireland', ['English']],
  ];
  const CSS = `
    .bar { padding-left: calc(28 * var(--n)); padding-right: calc(28 * var(--n)); }
    .panel { padding-left: calc(36 * var(--n)); padding-right: calc(36 * var(--n)); }

    /* the tools: hover and focus */
    .box, .enter, .demo { cursor: pointer; transition: background-color .2s ease-out, color .2s ease-out, box-shadow .2s ease-out; }
    .box { color: var(--olv-dark-navy, #071426); }
    .box:hover { background: rgba(0, 108, 245, .24); color: var(--olv-electric-blue, #006CF5); }
    .enter:hover { background: var(--olv-dark-navy, #071426); color: #fff; box-shadow: inset 0 0 0 max(1px, calc(1 * var(--n))) var(--olv-dark-navy, #071426); }
    .demo:hover { background: #2B86FF; }
    .demo svg { transition: transform .25s cubic-bezier(.22, .61, .36, 1); }
    .demo:hover svg { transform: translateX(calc(3 * var(--n))); }
    .box:focus-visible, .enter:focus-visible, .demo:focus-visible, .promo-card:focus-visible { outline: 2px solid var(--olv-electric-blue, #006CF5); outline-offset: 2px; }

    /* the promo card of a panel */
    .promo-card { position: relative; flex: none; display: block; width: calc(520 * var(--n)); height: calc(360 * var(--n)); border-radius: calc(16 * var(--n)); overflow: hidden;
      cursor: pointer; isolation: isolate; transition: transform .35s cubic-bezier(.22, .61, .36, 1), box-shadow .35s ease-out; }
    .promo-card .promo { width: 100%; height: 100%; border-radius: 0; transition: transform .8s cubic-bezier(.22, .61, .36, 1), filter .4s ease-out; }
    .promo-card i { position: absolute; left: calc(40 * var(--n)); top: calc(272 * var(--n)); width: calc(var(--bw) * var(--n)); height: calc(48 * var(--n)); border-radius: calc(24 * var(--n));
      background: rgba(255, 255, 255, 0); box-shadow: 0 0 0 0 rgba(184, 236, 172, 0); pointer-events: none;
      /* 26 Nov: the light zooms with the picture (same scale, same centre: the card's middle), so it stays on the baked
         button; before, the picture's button moved under a light that stood still and the button looked doubled */
      transform-origin: calc(220 * var(--n)) calc(-92 * var(--n)); transition: background-color .25s ease-out, box-shadow .3s ease-out, transform .8s cubic-bezier(.22, .61, .36, 1); }
    .promo-card:hover { transform: translateY(calc(-2 * var(--n))); box-shadow: 0 calc(12 * var(--n)) calc(32 * var(--n)) rgba(7, 20, 38, .18); }
    .promo-card:hover .promo { transform: scale(1.025); filter: brightness(1.05); }
    .promo-card:hover i { transform: scale(1.025); background: rgba(255, 255, 255, .22); box-shadow: 0 0 0 calc(3 * var(--n)) rgba(184, 236, 172, .55); }
    @container (max-width: 900px) { .promo-card { display: none; } }

    /* tone="dark": over a dark block, while no panel is open */
    .logo svg, .item, .box, .enter { transition: color .3s ease-out, background-color .3s ease-out, box-shadow .3s ease-out; }
    .card::before { transition: opacity .2s ease-out, background-color .3s ease-out; }
    :host([tone="dark"]:not([data-open])) .card::before { background: rgba(7, 20, 38, .42); }
    :host([tone="dark"]:not([data-open])) .logo svg { color: #fff; }
    :host([tone="dark"]:not([data-open])) .item { color: #fff; }
    :host([tone="dark"]:not([data-open])) .box { background: rgba(255, 255, 255, .14); color: #fff; }
    :host([tone="dark"]:not([data-open])) .box:hover { background: rgba(255, 255, 255, .26); }
    :host([tone="dark"]:not([data-open])) .enter { color: #fff; box-shadow: inset 0 0 0 max(1px, calc(1 * var(--n))) rgba(255, 255, 255, .7); }
    :host([tone="dark"]:not([data-open])) .enter:hover { background: #fff; color: var(--olv-dark-navy, #071426); box-shadow: inset 0 0 0 max(1px, calc(1 * var(--n))) #fff; }
    @media (prefers-reduced-motion: reduce) { .promo-card, .promo-card .promo, .promo-card i, .demo svg { transition: none; } }

    /* 26 Nov: the language panel (the globe in the bar), in the manner of a country picker: the region, then every
       country in its own language with its languages under it; not clickable yet */
    .panel[data-menu="lang"] { display: block; }
    .lang h3 { padding: calc(8 * var(--n)) 0 calc(16 * var(--n)) calc(16 * var(--n)); font-weight: 600; font-size: calc(20 * var(--n)); line-height: calc(28 * var(--n)); color: var(--olv-dark-navy, #071426); }
    .lang ul { list-style: none; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: calc(4 * var(--n)) calc(16 * var(--n)); }
    .lang li { display: grid; gap: calc(4 * var(--n)); padding: calc(12 * var(--n)) calc(16 * var(--n)); border-radius: calc(16 * var(--n)); cursor: default; }
    .lang b { font-weight: 600; font-size: calc(16 * var(--n)); line-height: calc(24 * var(--n)); }
    .lang span { display: flex; flex-wrap: wrap; gap: calc(4 * var(--n)) calc(16 * var(--n)); font-weight: 500; font-size: calc(13 * var(--n)); line-height: calc(16 * var(--n)); color: var(--olv-slate-600, #4F5C6E); }
    .box[aria-expanded="true"] { background: var(--olv-electric-blue, #006CF5); color: #fff; }
    @container (max-width: 900px) { .lang ul { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  `;
  class OlvNav5 extends Base {
    /* 26 Nov: the language panel opens as an item's panel does (the card grows under the bar, it closes the same ways) */
    _openLang() {
      clearTimeout(this._timer);
      this._by = 'api';
      this._open = 'lang';
      this.setAttribute('data-open', 'lang');
      this._$$('.item').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      this._$$('.panel').forEach((p) => { const on = p.dataset.menu === 'lang'; p.classList.toggle('is-on', on); p.inert = !on; });
      this._size();
      this._say();
    }
    _build() {
      super._build();
      const root = this.shadowRoot;
      [...root.querySelectorAll('style')].pop().insertAdjacentHTML('afterend', `<style>${CSS}</style>`);
      // the tools take the keyboard focus (they lead nowhere yet in the prototype)
      root.querySelectorAll('.box, .enter, .demo').forEach((b) => b.setAttribute('tabindex', '0'));
      const boxes = root.querySelector('.boxes');
      if (boxes) boxes.removeAttribute('aria-hidden');
      const [s, g] = root.querySelectorAll('.box');
      if (s) s.setAttribute('aria-label', 'Search');
      if (g) {
        g.setAttribute('aria-label', 'Language and region');
        g.setAttribute('role', 'button');
        g.setAttribute('aria-expanded', 'false');
        g.setAttribute('aria-controls', 'olv-nav-lang');
        const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        root.querySelector('.card').insertAdjacentHTML('beforeend', `<div class="panel" id="olv-nav-lang" data-menu="lang" role="region" aria-label="Language and region" inert>
          <div class="lang"><h3>Europe</h3><ul>${LANDS.map(([land, langs]) => `<li aria-disabled="true"><b>${esc(land)}</b><span>${langs.map((l) => `<em>${esc(l)}</em>`).join('')}</span></li>`).join('')}</ul></div></div>`);
        root.querySelectorAll('.lang em').forEach((e) => { e.style.fontStyle = 'normal'; });
        const toggle = () => { if (this._open === 'lang') this.close(); else this._openLang(); };
        g.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
        this.addEventListener('olv-nav', () => g.setAttribute('aria-expanded', String(this._open === 'lang')));
      }
      // each promo picture in a card with a light over its button
      root.querySelectorAll('.panel img.promo').forEach((img) => {
        const id = (img.closest('.panel') || {}).dataset ? img.closest('.panel').dataset.menu : '';
        const card = document.createElement('span');
        card.className = 'promo-card';
        card.style.setProperty('--bw', PROMO_BTN[id] || 180);
        img.replaceWith(card);
        card.append(img, document.createElement('i'));
      });
    }
  }
  customElements.define('olv-nav-5', OlvNav5);
})();
