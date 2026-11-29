/* <olv-nav-6> — the landing header with the menu of 28 Nov 2026 (Pavel: "the top menu changed").

   It is <olv-nav-5> (olv-nav-5.js, which stays as it is for every build published before) with the bar of the Figma
   component nav/mega-menu as it stands now (636:2139): five items, Product · Industries · Partners · Integrations ·
   Company.
   · "Resources" leaves the bar (its pages stay in the footer); its item and its panel are removed, so tab order and the
     arrow keys skip it;
   · the item that read "Technology" reads "Company" again: its panel holds the company pages (About us, Team, Careers,
     Security & Trust, Contact), and the item leads to the Company page (hero/lib/olv-nav-links.js, r=9);
   · the item of the page one is on is drawn with an outline (Pavel: "on the page of a section its button is outlined,
     so we know where we are"): a 1 px line in the colour of the text (white on a dark hero, navy on a light part), no
     fill. An open panel still shows its own pill on the item that opened it.
   Load olv-nav.js, olv-nav-2.js, olv-nav-3.js, olv-nav-4.js and olv-nav-5.js first.

   29 Nov (Pavel, launch next week), the same element, in place:
   · "Company" leaves the bar and its panel goes with it (the Company pages stay in the footer); on a narrow host no item
     of the bar is shown any more (the header keeps the logo, Login and Book a demo);
   · the Partners panel has no "Program" column (Partner program and Supported robots are not part of the launch);
   · the Product panel's "Run it your way" lists all five products: O.cloud, O.box, O.ops, O.ai, O.sim;
   · the promo cards of Product, Industries and Partners have new pictures (nav/promo2-*.webp, 1040 × 720) and a live
     button: the green button alone reacts on hover (a little larger, the soft green's hover tone, no outline); the
     picture does not zoom, it only darkens a little;
   · the globe opens a small menu with the two languages of the launch (English, Deutsch) with a flag and a tick on the
     chosen one. The big Europe panel of <olv-nav-5> is still in the code (`_openLang()`), only not wired to the globe.
     The choice is kept in localStorage 'olv-lang', set as the page's lang attribute and sent as the event 'olv-lang'
     ({ lang }); there are no German texts on the site yet.

   <olv-nav-6 tone="dark"></olv-nav-6>   the host is the same block as <olv-nav-5> (1779 u × 80 u); the page places it */
(() => {
  if (customElements.get('olv-nav-6')) return;
  const Base = customElements.get('olv-nav-5');
  if (!Base) { console.warn('olv-nav-6: load olv-nav.js to olv-nav-5.js first'); return; }
  const HERE = new URL('nav/', document.currentScript.src).href;
  const NEWPIC = { product: 'promo3-product.webp', solutions: 'promo2-solutions.webp', partners: 'promo2-partners.webp' };
  const BTN = { product: ['Book a demo', 0], solutions: ['Calculate your savings', 0], partners: ['Become a partner', 0], integrations: ['See how it works', 188] };
  const ARROW = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5"/></svg>';
  const CHECK = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>';
  const FLAGS = {
    en: '<svg viewBox="0 0 24 24" aria-hidden="true"><clipPath id="fl-en"><circle cx="12" cy="12" r="12"/></clipPath><g clip-path="url(#fl-en)"><rect width="24" height="24" fill="#1F3F8F"/><path d="M0 0 24 24M24 0 0 24" stroke="#fff" stroke-width="5"/><path d="M0 0 24 24M24 0 0 24" stroke="#C43148" stroke-width="2"/><path d="M12 0v24M0 12h24" stroke="#fff" stroke-width="8"/><path d="M12 0v24M0 12h24" stroke="#C43148" stroke-width="4.5"/></g></svg>',
    de: '<svg viewBox="0 0 24 24" aria-hidden="true"><clipPath id="fl-de"><circle cx="12" cy="12" r="12"/></clipPath><g clip-path="url(#fl-de)"><rect width="24" height="8" fill="#111"/><rect y="8" width="24" height="8" fill="#D8261E"/><rect y="16" width="24" height="8" fill="#F5C400"/></g></svg>',
  };
  const LANGS = [['en', 'English'], ['de', 'Deutsch']];
  const CSS = `
    /* 29 Nov: the narrow header keeps no items; the open panel of an item stays reachable by the footer */
    @container (max-width: 900px) { .items { display: none; } }

    /* the promo card: only the button reacts */
    .promo-card:hover { transform: none; box-shadow: none; }
    .promo-card:hover .promo { transform: none; filter: brightness(.93); }
    .promo-card i { display: none; }
    .pbtn { position: absolute; left: calc(40 * var(--n)); top: calc(272 * var(--n)); height: calc(48 * var(--n)); box-sizing: border-box; padding: 0 calc(8 * var(--n)) 0 calc(24 * var(--n));
      border-radius: calc(24 * var(--n)); display: inline-flex; align-items: center; justify-content: space-between; gap: calc(16 * var(--n)); white-space: nowrap;
      background: var(--olv-soft-green, #B8ECAC); color: var(--olv-dark-navy, #071426); font-weight: 700; font-size: calc(16 * var(--n)); line-height: calc(24 * var(--n));
      transform-origin: left center; transition: transform .22s cubic-bezier(.22, .61, .36, 1), background-color .2s ease-out; pointer-events: none; }
    .pbtn b { display: grid; place-items: center; width: calc(32 * var(--n)); height: calc(32 * var(--n)); border-radius: 50%; background: var(--olv-dark-navy, #071426); color: #fff; }
    .pbtn svg { width: calc(16 * var(--n)); height: calc(16 * var(--n)); }
    .promo-card:hover .pbtn, .promo-card:focus-visible .pbtn { background: #AADBA1; transform: scale(1.04); }
    @media (prefers-reduced-motion: reduce) { .pbtn { transition: none; } .promo-card:hover .pbtn { transform: none; } }

    /* the language menu: two languages, a flag and a tick */
    .lmenu { position: absolute; z-index: 5; top: calc(96 * var(--n)); right: calc(28 * var(--n)); min-width: calc(184 * var(--n)); padding: calc(8 * var(--n)); margin: 0; list-style: none; border-radius: calc(20 * var(--n));
      background: #fff; box-shadow: 0 calc(12 * var(--n)) calc(32 * var(--n)) rgba(7, 20, 38, .18), inset 0 0 0 max(1px, calc(1 * var(--n))) rgba(0, 108, 245, .12);
      opacity: 0; visibility: hidden; transform: translateY(calc(-4 * var(--n))); transition: opacity .16s ease-out, transform .2s ease-out, visibility 0s linear .2s; }
    :host([data-lmenu]) .lmenu { opacity: 1; visibility: visible; transform: none; transition: opacity .16s ease-out, transform .2s ease-out, visibility 0s; }
    .lmenu button { width: 100%; display: flex; align-items: center; gap: calc(12 * var(--n)); padding: calc(10 * var(--n)) calc(12 * var(--n)); border: 0; border-radius: calc(14 * var(--n)); background: transparent;
      color: var(--olv-dark-navy, #071426); font: inherit; font-weight: 500; font-size: calc(16 * var(--n)); line-height: calc(24 * var(--n)); text-align: left; cursor: pointer; }
    .lmenu button:hover, .lmenu button:focus-visible { background: var(--olv-alpha-blue-8, rgba(0, 108, 245, .08)); outline: none; }
    .lmenu button[aria-checked="true"] { font-weight: 600; }
    .lmenu .fl { flex: none; width: calc(24 * var(--n)); height: calc(24 * var(--n)); border-radius: 50%; box-shadow: 0 0 0 max(1px, calc(1 * var(--n))) rgba(7, 20, 38, .12); }
    .lmenu .fl svg { display: block; width: 100%; height: 100%; }
    .lmenu .ck { margin-left: auto; width: calc(18 * var(--n)); height: calc(18 * var(--n)); color: var(--olv-electric-blue, #006CF5); opacity: 0; }
    .lmenu button[aria-checked="true"] .ck { opacity: 1; }
    @media (prefers-reduced-motion: reduce) { .lmenu { transition: none; transform: none; } }

    /* 29 Nov (Pavel): Product's second column holds two columns of rows (O.ai, O.ops, O.box | O.cloud, O.sim) */
    .col--run { flex: 2 1 0; }
    .col--run ul { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(3, auto); grid-auto-flow: column; column-gap: calc(24 * var(--n)); }
    .panel[data-menu="partners"] .col { flex: 1 1 0; }

    :host .item[data-current] { background: transparent !important; box-shadow: inset 0 0 0 1px currentColor; }
    :host .item[data-current][aria-expanded="true"] { box-shadow: none; }
  `;

  class OlvNav6 extends Base {
    _build() {
      super._build();
      const root = this.shadowRoot;
      // Resources: out of the bar, with its panel
      const res = root.querySelector('.item[data-menu="resources"]');
      if (res && res.closest('li')) res.closest('li').remove();
      const rp = root.querySelector('.panel[data-menu="resources"]');
      if (rp) rp.remove();
      // 29 Nov: Company out of the bar; the Partners panel without its Program column; the Product panel with all five products
      const cmp = root.querySelector('.item[data-menu="company"]');
      if (cmp && cmp.closest('li')) cmp.closest('li').remove();
      const cpp = root.querySelector('.panel[data-menu="company"]');
      if (cpp) cpp.remove();
      const pcols = root.querySelectorAll('.panel[data-menu="partners"] .col');
      if (pcols[1]) pcols[1].remove();
      const runCol = root.querySelectorAll('.panel[data-menu="product"] .col')[1];
      if (runCol) {
        const ul = runCol.querySelector('ul');
        [['O.ai', 'Handles routine issues for you'], ['O.sim', 'SIM and eSIM connectivity for robots']].forEach(([t, l]) => {
          ul.insertAdjacentHTML('beforeend', `<li><div class="link"><b>${t}</b><span>${l}</span></div></li>`);
        });
        // 29 Nov (Pavel): the order O.ai, O.ops, O.box, O.cloud, O.sim, in two columns (3 + 2 rows)
        const by = {};
        ul.querySelectorAll('li').forEach((li) => { const b = li.querySelector('b'); if (b && b.firstChild) by[b.firstChild.textContent.trim()] = li; });
        ['O.ai', 'O.ops', 'O.box', 'O.cloud', 'O.sim'].forEach((k) => { if (by[k]) ul.appendChild(by[k]); });
        runCol.classList.add('col--run');
      }
      // 29 Nov (Pavel): the Partners panel in two columns: the three partner groups, and three parts of the page
      const pcs = root.querySelector('.panel[data-menu="partners"] .cols');
      if (pcs && !pcs.querySelector('.col--more')) {
        const rows = [['Without and with Olivaw', 'One shared layer, not one-off integrations'], ['How partnering works', 'From first call to live robots in three steps'], ['Distribute &amp; earn', 'Sell robots and earn on every skill']];
        pcs.insertAdjacentHTML('beforeend', `<div class="col col--more"><h3>How it works</h3><ul>${rows.map(([t, l]) => `<li><div class="link"><b>${t}</b><span>${l}</span></div></li>`).join('')}</ul></div>`);
      }
      // new pictures and a live button on the promo cards
      root.querySelectorAll('.promo-card').forEach((card) => {
        const id = (card.closest('.panel') || {}).dataset ? card.closest('.panel').dataset.menu : '';
        const img = card.querySelector('img.promo');
        if (img && NEWPIC[id]) img.src = HERE + NEWPIC[id] + '?r=1';
        const b = BTN[id];
        if (!b) return;
        const btn = document.createElement('span');
        btn.className = 'pbtn';
        if (b[1]) btn.style.width = `calc(${b[1]} * var(--n))`;
        btn.innerHTML = `${b[0]}<b>${ARROW}</b>`;
        card.appendChild(btn);
      });
      // the globe: a small language menu instead of the big panel
      const globe0 = root.querySelectorAll('.box')[1];
      if (globe0) {
        const globe = globe0.cloneNode(true);
        globe0.replaceWith(globe);
        globe.setAttribute('aria-haspopup', 'menu');
        globe.setAttribute('aria-expanded', 'false');
        globe.removeAttribute('aria-controls');
        const menu = document.createElement('ul');
        menu.className = 'lmenu';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Language');
        let cur = 'en';
        try { cur = localStorage.getItem('olv-lang') || 'en'; } catch (e) { /* default */ }
        if (!LANGS.some(([c]) => c === cur)) cur = 'en';
        menu.innerHTML = LANGS.map(([c, n]) => `<li role="none"><button type="button" role="menuitemradio" data-lang="${c}" aria-checked="${c === cur}"><span class="fl">${FLAGS[c]}</span>${n}<span class="ck">${CHECK}</span></button></li>`).join('');
        root.appendChild(menu);   // beside the card, not in it: the card clips what hangs below the bar
        const set = (on) => {
          if (on) { const h = this.getBoundingClientRect(), g = globe.getBoundingClientRect(); menu.style.right = `${h.right - g.right}px`; menu.style.top = `${g.bottom - h.top + 8}px`; }
          this.toggleAttribute('data-lmenu', on); globe.setAttribute('aria-expanded', String(on)); };
        this._langSet = set;
        globe.addEventListener('click', (e) => { e.stopPropagation(); const on = !this.hasAttribute('data-lmenu'); if (on && this.opened) this.close(); set(on); });
        globe.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); globe.click(); } else if (e.key === 'Escape') set(false); });
        menu.addEventListener('click', (e) => {
          const b = e.target.closest('button[data-lang]');
          if (!b) return;
          menu.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
          const lang = b.dataset.lang;
          try { localStorage.setItem('olv-lang', lang); } catch (err) { /* not kept */ }
          document.documentElement.lang = lang;
          this.dispatchEvent(new CustomEvent('olv-lang', { bubbles: true, composed: true, detail: { lang } }));
          set(false);
        });
        menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { set(false); globe.focus(); } });
        document.addEventListener('pointerdown', (e) => { if (this.hasAttribute('data-lmenu') && !e.composedPath().includes(this)) set(false); });
        this.addEventListener('olv-nav', (e) => { if (e.detail && e.detail.open) set(false); });
        document.documentElement.lang = cur;
      }
      // "Technology" reads "Company"
      const co = root.querySelector('.item[data-menu="company"]'), cp = root.querySelector('.panel[data-menu="company"]');
      if (co) {
        const word = [...co.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        if (word) word.textContent = 'Company';
      }
      if (cp) cp.setAttribute('aria-label', 'Company');
      const st = document.createElement('style');
      st.textContent = CSS;
      root.appendChild(st);
    }
  }
  customElements.define('olv-nav-6', OlvNav6);
})();
