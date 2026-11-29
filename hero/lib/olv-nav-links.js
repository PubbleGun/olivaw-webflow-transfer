/* OlvNavLinks(nav, { home, product, industries, root, current }) — real addresses for the landing header (24 Nov 2026;
   Industries 25 Nov; every other entry, the promo cards, search, Login and Book a demo 26 Nov).

   The header (<olv-nav-5> and the elements it is built on) is a picture of the menu: its entries lead nowhere, because
   the pages did not exist. The Product page is the first that does. A page that has it calls this once for its header:

     OlvNavLinks(document.querySelector('olv-nav-5'), { home: '../../home/', product: '../../product/' });

   · the logo leads home;
   · "Product" in the bar opens the Product page on a press (its panel still opens on hover and on keyboard focus);
   · in the Product panel "Olivaw Platform", "Skill Store" and "Field Service" lead to their parts of that page;
   · the item of the page one is on is marked (25 Nov, Pavel): a page that gives its own address as './' (product or
     industries), or names it in `current`, gets that item drawn as an open item is (a light pill, blue or white);
   · "Industries" in the bar opens the Industries page (25 Nov), and its panel's industries open that industry there
     (#healthcare, #airports, #hospitality, #retail, #logistics). A page that does not name it gets it next to the Product
     page or the homepage (../../industries/), so the published builds of both lead there without a change of their own.
   Nothing in the header elements themselves changes: the published versions that use them stay as they are. The
   function waits for the element to be defined and built, and is safe to call for a header that is not there.

   26 Nov, evening (Pavel, 15:44):
   · a page that gives only its root (the site pages: placeholders, contact, sitemap) gets the logo, "Product",
     "Industries" and their panels too (they were dead there: one could not leave such a page through the header);
   · "Technology" leads to its own page (technology/; its panel keeps the company pages);
   · search is not a page: the round search button slides out a field of the header's height (a pill) to its left;
   · a page opened from the header has the pointer resting on the header: no panel opens by itself until the pointer
     really moves (a press, the keyboard and focus still open panels);
   · links to home/, product/ and industries/ go straight to the newest build (NEWEST), without the redirect page in
     between, and a page is fetched ahead when the pointer rests on its link (the protected site decrypts it once).

   27 Nov, 16:49 (Pavel: "when a page opens, the header's items are dark on the dark hero at first"):
   · the header takes no part in the cross-fade between two pages: the old page hides its header the moment it is left
     (pageswap), so its dark items (over a light part, or on an open white panel) never fade over the new page's blue hero;
   · over a dark hero ([data-hero][data-nav-dark], until the sheet reaches the header) the header stays white: a page's
     check by hit-testing can be blind while the cross-fade runs (it then sees no hero and asked for dark items), so a
     removal of tone="dark" there is ignored, and the page checks again once the cross-fade is over and on load.

   28 Nov (Pavel: the working version of every page):
   · <olv-nav-6> (five items): "Company" leads to the Company page; the other headers keep their "Technology" page;
   · the Product panel's AI Operator and O.ops lead to the O.product page (#o-ai, #o-ops), where those parts now live;
   · the Integrations panel leads to the parts of the Integrations page (#lifts, #doors-gates, #access-control, #alarms,
     #building-systems); its old addresses are short pages that open them;
   · NEWEST: the new builds of every page and the Integrations page.

   28 Nov, evening (Pavel, 19:18): "Book a demo" opens a short form as a popup on every page: this script adds
   hero/lib/olv-demo.js once (the published builds of every page load this script, so they get it too). */
(() => {
  const me = document.currentScript;
  if (!me || window.OlvDemo || document.querySelector('script[data-olv-demo]')) return;
  const s = document.createElement('script');
  s.src = new URL('olv-demo.js?r=2', me.src).href;
  s.setAttribute('data-olv-demo', '');
  (document.head || document.documentElement).appendChild(s);
})();
(() => {
  /* 26 Nov 2026 (Pavel): every entry of the header leads somewhere. Pages that have no design yet are placeholders
     ("No design yet"); the addresses are from the root of the site, which the function finds from the addresses a page
     gives (links.root, or the folder above home/, product/ or industries/). A page can also give `root` itself. */
  const MORE = {
    product: { 'AI Operator': 'o-product/#o-ai', 'O.cloud': 'o-product/#o-cloud', 'O.box': 'o-product/#o-box', 'O.ops': 'o-product/#o-ops', 'O.ai': 'o-product/#o-ai', 'O.sim': 'o-product/#o-sim' },
    solutions: { Cleaning: 'industries/#cleaning', Delivery: 'industries/#delivery', 'Inspection & security': 'industries/#inspection-security', Humanoids: 'industries/#humanoids' },
    partners: { 'Robot manufacturers': 'partners/#robot-makers', 'Integrators & distributors': 'partners/#channel-partners',
      'Technology partners': 'partners/#technology-partners', 'Without and with Olivaw': 'partners/#with-olivaw', 'How partnering works': 'partners/#oem-onboarding', 'Distribute & earn': 'partners/#distribute-and-earn' },
    integrations: { Lifts: 'integrations/#lifts', 'Doors & gates': 'integrations/#doors-gates', 'Access control': 'integrations/#access-control',
      Alarms: 'integrations/#alarms', 'Building systems': 'integrations/#building-systems' },
    resources: { Insights: 'resources/insights/', 'Case studies': 'resources/case-studies/', 'Whitepapers & reports': 'resources/whitepapers-reports/',
      Newsletter: 'resources/newsletter/', 'API & webhooks': 'developers/api-webhooks/', SDK: 'developers/sdk/', 'MCP server': 'developers/mcp-server/',
      'Integration guides': 'developers/integration-guides/' },
    company: { 'About us': 'company/#about-us', Team: 'company/#team', Careers: 'company/careers/', 'Security & Trust': 'company/security-trust/', Contact: 'contact/' },
  };
  const BAR = { partners: 'partners/', integrations: 'integrations/', company: 'technology/', resources: 'resources/' };
  const PROMO = { product: 'contact/', solutions: 'product/#fleet-roi', partners: 'contact/partners/', integrations: 'integrations/', resources: 'developers/' };
  // the newest build of each page that has builds; keep in step with home/builds.js, product/builds.js and
  // industries/builds.js, company/builds.js, partners/builds.js, o-product/builds.js and integrations/builds.js (source/pages/checks/crawl.py checks it)
  const NEWEST = { home: 'home/v14/', product: 'product/v11/', industries: 'industries/v9/', company: 'company/v3/', partners: 'partners/v5/', 'o-product': 'o-product/v3/', integrations: 'integrations/v1/' };   // 28 Nov: the working version of every page, the Integrations page
  const rootOf = (l) => l.root
    || [['home', l.home], ['product', l.product], ['industries', l.industries]].map(([k, v]) => (v && new RegExp(`${k}/$`).test(v) ? v.replace(new RegExp(`${k}/$`), '') : null)).find((v) => v !== null)
    || null;
  const PARTS = { 'Olivaw Platform': '#platform', 'Skill Store': '#skill-store', 'Field Service': '#profile' };
  const INDUSTRIES = { Healthcare: '#healthcare', Airports: '#airports', Hospitality: '#hospitality', Retail: '#retail', 'Logistics & Warehousing': '#logistics' };
  const industries = (links) => links.industries
    || (links.product && links.product !== './' && /product\/$/.test(links.product) ? links.product.replace(/product\/$/, 'industries/') : null)
    || (links.home && /home\/$/.test(links.home) ? links.home.replace(/home\/$/, 'industries/') : null);

  // an address of home/, product/ or industries/ (the redirect pages) → the newest build of that page, its hash kept
  let ROOT = null;
  const fresh = (href) => {
    if (!ROOT || !href) return href;
    let u;
    try { u = new URL(href, location.href); } catch (e) { return href; }
    if (u.origin !== location.origin || u.search) return href;              // ?v=N is the redirect page's own business
    for (const [k, v] of Object.entries(NEWEST)) {
      const shim = ROOT.pathname + k + '/';
      if (u.pathname === shim || u.pathname === shim + 'index.html') { u.pathname = ROOT.pathname + v; return u.href; }
    }
    return href;
  };
  // fetch a page ahead (once) while the pointer rests on its link: the protected site's worker decrypts it, and the
  // browser keeps the encrypted file for the moment the page is opened
  const warmed = new Set();
  const warm = (href) => {
    try {
      const u = new URL(href, location.href);
      u.hash = '';
      if (u.origin !== location.origin || /\.(webp|png|jpe?g|svg|mp4|pdf|zip)$/i.test(u.pathname) || u.href === location.href.split('#')[0] || warmed.has(u.href)) return;
      warmed.add(u.href);
      fetch(u.href, { credentials: 'same-origin' }).catch(() => {});
    } catch (e) { /* nothing to warm */ }
  };
  const asLink = (el, href, label) => {
    if (!el || el.dataset.href) return;
    href = fresh(href);
    el.dataset.href = href;
    el.setAttribute('role', 'link');
    el.setAttribute('tabindex', '0');
    if (label) el.setAttribute('aria-label', label);
    el.style.cursor = 'pointer';
    const go = () => { window.location.href = href; };
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    el.addEventListener('pointerenter', () => warm(href));
    el.addEventListener('focus', () => warm(href));
  };

  // a new page opened from the header: the pointer rests where it was, over the header. Its hover opens no panel until
  // the pointer really moves (a move of zero, as browsers send after a page change, does not count)
  let still = true;
  const moved = (e) => { if (e.movementX || e.movementY) { still = false; window.removeEventListener('pointermove', moved, true); } };
  window.addEventListener('pointermove', moved, true);

  // search: a field of the header's height slides out of the round button to its left (Pavel, 26 Nov: "why a page for
  // search?"); nothing is searched yet, the field only takes the words
  const SEARCH_CSS = `
    .boxes { position: relative; }
    .boxes > .box:first-of-type { position: relative; z-index: 2; }
    .srch { position: absolute; z-index: 1; top: 0; right: calc(52 * var(--n)); box-sizing: border-box; width: calc(48 * var(--n)); height: calc(48 * var(--n)); margin: 0;
      display: flex; align-items: center; border-radius: calc(24 * var(--n)); background: #fff; box-shadow: inset 0 0 0 max(1px, calc(1 * var(--n))) rgba(0, 108, 245, .3);
      opacity: 0; visibility: hidden; pointer-events: none;
      transition: width .4s cubic-bezier(.16, 1, .3, 1), opacity .2s ease-out, visibility 0s linear .4s; }
    :host([data-search]) .srch { width: calc(300 * var(--n)); opacity: 1; visibility: visible; pointer-events: auto;
      transition: width .4s cubic-bezier(.16, 1, .3, 1), opacity .15s ease-out, visibility 0s; }
    .srch input { flex: 1; min-width: 0; height: 100%; margin: 0; padding: 0 calc(58 * var(--n)) 0 calc(20 * var(--n)); border: 0; border-radius: inherit;
      background: transparent; outline: none; font: inherit; font-size: calc(16 * var(--n)); line-height: calc(24 * var(--n)); color: var(--olv-dark-navy, #071426); }
    .srch input::placeholder { color: rgba(7, 20, 38, .5); }
    .srch input::-webkit-search-cancel-button { -webkit-appearance: none; display: none; }
    .srch:focus-within { box-shadow: inset 0 0 0 max(1px, calc(1.5 * var(--n))) var(--olv-electric-blue, #006CF5); }
    @media (prefers-reduced-motion: reduce) { .srch, :host([data-search]) .srch { transition: none; } }`;
  function search(nav, r) {
    const box = r.querySelector('.boxes > .box');
    if (!box || box.dataset.search !== undefined) return;
    box.dataset.search = '';
    const st = document.createElement('style');
    st.textContent = SEARCH_CSS;
    r.appendChild(st);
    const form = document.createElement('form');
    form.className = 'srch';
    form.id = 'olv-nav-search';
    form.setAttribute('role', 'search');
    form.innerHTML = '<input type="search" name="q" placeholder="Search" aria-label="Search the site" autocomplete="off" enterkeyhint="search">';
    box.parentNode.insertBefore(form, box);
    const input = form.querySelector('input');
    box.setAttribute('role', 'button');
    box.setAttribute('tabindex', '0');
    box.setAttribute('aria-label', 'Search');
    box.setAttribute('aria-controls', 'olv-nav-search');
    box.setAttribute('aria-expanded', 'false');
    box.style.cursor = 'pointer';
    const set = (on) => {
      nav.toggleAttribute('data-search', on);
      box.setAttribute('aria-expanded', String(on));
      if (on) { if (nav.opened) nav.close(); setTimeout(() => input.focus({ preventScroll: true }), 80); }
    };
    const toggle = () => {
      const on = nav.hasAttribute('data-search');
      if (on && input.value.trim()) form.requestSubmit();
      else set(!on);
    };
    box.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    form.addEventListener('submit', (e) => { e.preventDefault(); });         // no search behind it yet
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); input.value = ''; set(false); box.focus(); } });
    document.addEventListener('pointerdown', (e) => { if (nav.hasAttribute('data-search') && !e.composedPath().includes(nav) && !input.value.trim()) set(false); });
    nav.addEventListener('olv-nav', (e) => { if (e.detail && e.detail.open && nav.hasAttribute('data-search')) set(false); });
  }

  function wire(nav, links) {
    const r = nav.shadowRoot;
    if (!r || !r.querySelector('.bar')) return false;
    // the panel of the item under a pointer that has not moved since the page opened stays shut
    if (!r.querySelector('[data-still]')) {
      const mark = document.createElement('i');
      mark.dataset.still = '';
      mark.hidden = true;
      r.appendChild(mark);
      r.addEventListener('pointerenter', (e) => { if (still && e.target.classList && e.target.classList.contains('item')) e.stopPropagation(); }, true);
      if (still && nav.opened && nav._by === 'hover') nav.close();
    }
    if (links.home) asLink(r.querySelector('.logo'), links.home, 'Olivaw: to the homepage');
    if (links.product) {
      const item = r.querySelector('.item[data-menu="product"]');
      if (item && !item.dataset.href) {
        const to = fresh(links.product);
        item.dataset.href = to;
        // a press goes to the page; before the element's own handler, which would only toggle the panel
        item.addEventListener('click', (e) => { e.stopImmediatePropagation(); window.location.href = to; }, true);
        item.addEventListener('pointerenter', () => warm(to));
      }
      r.querySelectorAll('.panel[data-menu="product"] .link').forEach((row) => {
        const b = row.querySelector('b'), part = b && PARTS[b.firstChild && b.firstChild.textContent.trim()];
        if (part) asLink(row, links.product + part);
      });
    }
    const current = links.current || (links.industries === './' ? 'solutions' : links.product === './' ? 'product' : '');
    if (current && !r.querySelector('style[data-current]')) {
      const st = document.createElement('style');
      st.dataset.current = '';
      st.textContent = '.item[data-current] { background: var(--olv-alpha-blue-12, rgba(0, 108, 245, .12)); color: var(--olv-electric-blue, #006CF5); }'
        + ':host([tone="dark"]:not([data-open])) .item[data-current] { background: rgba(255, 255, 255, .18); color: #fff; }';
      r.appendChild(st);
      const it = r.querySelector(`.item[data-menu="${current === 'industries' ? 'solutions' : current}"]`);
      if (it) { it.dataset.current = ''; it.setAttribute('aria-current', 'page'); }
    }
    const ind = industries(links);
    if (ind) {
      const item = r.querySelector('.item[data-menu="solutions"]');
      if (item && !item.dataset.href) {
        const to = fresh(ind);
        item.dataset.href = to;
        item.addEventListener('click', (e) => { e.stopImmediatePropagation(); window.location.href = to; }, true);
        item.addEventListener('pointerenter', () => warm(to));
      }
      r.querySelectorAll('.panel[data-menu="solutions"] .link').forEach((row) => {
        const b = row.querySelector('b'), part = b && INDUSTRIES[b.firstChild && b.firstChild.textContent.trim()];
        if (part) asLink(row, ind + part);
      });
    }
    // 26 Nov: everything else (see MORE, BAR, PROMO above); a link into the page one is on stays on it
    const root = rootOf(links);
    if (root !== null && !r.querySelector('[data-wired]')) {
      const at = (path) => {
        if (links.product === './' && path.startsWith('product/#')) return path.slice(8);
        if (links.industries === './' && path.startsWith('industries/#')) return path.slice(11);
        return root + path;
      };
      Object.entries(MORE).forEach(([menu, map]) => r.querySelectorAll(`.panel[data-menu="${menu}"] .link`).forEach((row) => {
        const b = row.querySelector('b'), path = b && map[b.firstChild && b.firstChild.textContent.trim()];
        if (path) asLink(row, at(path));
      }));
      // 28 Nov: in <olv-nav-6> the last item is "Company" again and leads to the Company page (it was "Technology")
      const bar = nav.localName === 'olv-nav-6' ? { ...BAR, company: 'company/' } : BAR;
      Object.entries(bar).forEach(([menu, path]) => {
        const item = r.querySelector(`.item[data-menu="${menu}"]`);
        if (item && !item.dataset.href) {
          const to = fresh(at(path));
          item.dataset.href = to;
          item.addEventListener('click', (e) => { e.stopImmediatePropagation(); window.location.href = to; }, true);
          item.addEventListener('pointerenter', () => warm(to));
        }
      });
      Object.entries(PROMO).forEach(([menu, path]) => {
        const card = r.querySelector(`.panel[data-menu="${menu}"] .promo-card`) || r.querySelector(`.panel[data-menu="${menu}"] .promo`);
        if (card) asLink(card, at(path));
      });
      search(nav, r);
      asLink(r.querySelector('.enter'), at('login/'), 'Login');
      asLink(r.querySelector('.demo'), at('contact/'), 'Book a demo');
      const mark = document.createElement('i');
      mark.dataset.wired = '';
      mark.hidden = true;
      r.appendChild(mark);
    }
    return true;
  }

  // the links of the page itself (buttons, footer): a press skips the redirect pages too (the address in the page stays
  // as it is: a new tab or a copied link still goes through the redirect page), and a page is fetched ahead
  let pageDone = false;
  function page() {
    if (pageDone || !ROOT) return;
    pageDone = true;
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const h = a.getAttribute('href');
      if (!h || h[0] === '#' || /^(mailto|tel|javascript):/i.test(h)) return;
      const f = fresh(h);
      if (f === h) return;
      e.preventDefault();
      window.location.href = f;
    });
    document.addEventListener('pointerover', (e) => {
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (a && !a.hasAttribute('download') && a.getAttribute('href')[0] !== '#') warm(a.href);
    }, { passive: true });
  }

  // the header and the cross-fade between pages (27 Nov, 16:49, Pavel)
  function steady(nav) {
    if (!nav || nav.dataset.steady) return;
    nav.dataset.steady = '';
    window.addEventListener('pageswap', (e) => { if (e.viewTransition) nav.style.visibility = 'hidden'; });
    window.addEventListener('pageshow', () => { nav.style.visibility = ''; });
    const hero = document.querySelector('[data-hero][data-nav-dark]'), sheet = document.querySelector('[data-sheet]');
    if (!hero) return;
    const overHero = () => {
      const r = nav.getBoundingClientRect(), y = r.top + Math.min(r.height, 120) / 2, h = hero.getBoundingClientRect();
      if (!r.height || y < h.top || y > h.bottom || getComputedStyle(hero).visibility === 'hidden') return false;
      return !sheet || sheet.getBoundingClientRect().top > y;
    };
    const again = () => window.dispatchEvent(new Event('scroll'));
    // a blocked removal leaves the page believing its header is dark-on-light: it checks again a moment later, when it
    // can see the hero, and so agrees with the header again before the scroll takes it over a light part
    let later = 0;
    const remove = nav.removeAttribute.bind(nav);
    nav.removeAttribute = (name) => {
      if (name === 'tone' && overHero()) {
        if (!later) later = setTimeout(() => { later = 0; again(); setTimeout(again, 350); }, 150);
        return;
      }
      remove(name);
    };
    if (overHero() && !nav.hasAttribute('tone')) nav.setAttribute('tone', 'dark');
    window.addEventListener('pagereveal', (e) => { if (e.viewTransition) e.viewTransition.finished.then(again, again); });
    window.addEventListener('load', () => { again(); setTimeout(again, 400); }, { once: true });
  }

  // Webflow (28 Nov 2026): the pages live at /, /product, /industries, … — no builds, no redirect pages
  if (window.OLV_WF) Object.keys(NEWEST).forEach((k) => { delete NEWEST[k]; });
  const wfLinks = (l) => ({ root: '/', home: '/', product: l.product === './' ? './' : '/product/',
    industries: l.industries === './' ? './' : '/industries/', ...(l.current ? { current: l.current } : {}) });
  window.OlvNavLinks = (nav, links = {}) => {
    if (window.OLV_WF) links = wfLinks(links);
    const root = rootOf(links);
    if (root !== null) {
      // a page that gives only the root (the site pages) gets the homepage, the Product and the Industries page from it
      links = Object.assign({ home: root + 'home/', product: root + 'product/' }, links);
      try { ROOT = new URL(root || './', location.href); } catch (e) { ROOT = null; }
      page();
    }
    if (!nav) return;
    steady(nav);
    const tryIt = (n) => { if (!wire(nav, links) && n > 0) setTimeout(() => tryIt(n - 1), 120); };
    if (customElements.get(nav.localName)) tryIt(20);
    else customElements.whenDefined(nav.localName).then(() => tryIt(20));
  };
})();
