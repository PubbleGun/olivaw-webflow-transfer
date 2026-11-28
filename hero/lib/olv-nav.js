/* <olv-nav> — the landing header with the mega menu (15 Nov 2026).
   Figma "Olivaw Design Vibe 01": component set nav/mega-menu (516:1136), as used in the frame 933:12289.
   A bar 1755 × 80 with the logo, six items and Login; a panel opens under the bar when an item is hovered or
   gets keyboard focus (in Figma: MOUSE_ENTER changes the variant). Open, the whole header is one white card.

   The first five panels are a picture of the real site menu: their entries lead nowhere in the prototype.
   The sixth, Company, holds the working links of the Hero Lab instead of the company pages: the concepts (Zero,
   A and B), the assets and the versions, so a concept can be looked at without any lab controls on it.

   <olv-nav></olv-nav>            the host is a block 1755 u × 80 u; the page places it (fixed, absolute…)
   --olv-nav-item: <colour>       the fill of the six items (default Light Surface at 80 %, with a blur behind);
                                  Concept Zero sets Pavel's #EBF0F6 at 50 %
   plate="none" | "glass"         what lies behind the closed bar: nothing (default) or the faint glass of the
                                  Figma component (white 14 % with a blur)
   el.opened                      id of the open panel or null
   el.open(id) · el.close()       product, solutions, partners, integrations, resources, company
   event "olv-nav"                bubbles; detail.open is the id of the panel that is open now, or null

   --u is one pixel of the 1920 frame; the element reads it from where it sits (1px without it).
   The items are glass (a light tint at 80 % with a 14 px blur), so the sphere or the page shows through them.
   Live text is Roboto. The promo cards are pictures exported from Figma at 520 × 360 with their text
   (a Geologica headline baked into a picture, as the brand rules ask): nav/promo-*.webp.
   Reduced motion: the panel opens without a transition. */
(() => {
  if (customElements.get('olv-nav')) return;
  const HERE = new URL('nav/', document.currentScript.src).href;
  const REV = '1';

  const MENU = [
    { id: 'product', label: 'Product', cols: [
      ['Platform', [['Olivaw Platform', 'One console for every robot, any maker'], ['AI Operator', 'Watches the fleet, flags what matters'], ['Skill Store', 'New skills for the robots you have'], ['Field Service', 'Fix it on site, or file the ticket']]],
      ['Run it your way', [['O.cloud', 'Olivaw, hosted for you'], ['O.box', 'On site, next to lifts and doors'], ['O.ops', 'We run operations with you']]],
    ], promo: ['See it on your fleet', 'A short call: your robots, your sites, the platform live.', 'Book a demo'] },
    { id: 'solutions', label: 'Solutions', cols: [
      ['By industry', [['Healthcare', 'Hospitals and care homes'], ['Airports', 'Terminals, gates and stations'], ['Hospitality', 'Hotels and serviced living'], ['Retail', 'Stores and shopping centres'], ['Logistics & Warehousing', 'Goods across floors and buildings']]],
      ['By use case', [['Cleaning', 'Every brand, one schedule'], ['Delivery', 'From the lobby to the ward'], ['Inspection & security', 'Patrols, checks and alerts'], ['Humanoids', 'The next wave, same fleet', 'New']]],
    ], promo: ['What is one platform worth?', 'Enter your robots and sites. See the hours you get back.', 'Calculate your savings'] },
    { id: 'partners', label: 'Partners', cols: [
      ['Partner with Olivaw', [['Robot manufacturers', 'Integrate once, work in any building'], ['Integrators & distributors', 'Sell, deploy and run mixed fleets'], ['Technology partners', 'Your building system as a skill']]],
      ['Program', [['Partner program', 'From first call to first joint customer'], ['Supported robots', 'Every robot that runs on Olivaw']]],
    ], promo: ['Build the robot economy with us', 'Robot makers, integrators and building-tech companies on one platform.', 'Become a partner'] },
    { id: 'integrations', label: 'Integrations', cols: [
      ['Building integrations', [['Lifts', 'Call, board and leave the car'], ['Doors & gates', 'Open for the right robot'], ['Access control', 'Badges and permissions for robots']]],
      ['Signals & systems', [['Alarms', 'Clear the way when it matters'], ['Building systems', 'BMS, sensors and webhooks']]],
    ], promo: ['Robots that ride the lifts', 'Connect the building once. Every robot benefits.', 'See how it works'] },
    { id: 'resources', label: 'Resources', cols: [
      ['Knowledge', [['Insights', 'Notes from real deployments'], ['Case studies', 'Robots at work in real buildings'], ['Whitepapers & reports', 'Deep dives for decision makers'], ['Newsletter', 'Product and partner news']]],
      ['Developers', [['API & webhooks', 'Fleets, missions, incidents, events'], ['SDK', 'Connect robots, publish skills'], ['MCP server', 'Your AI agents, safely connected'], ['Integration guides', 'Robots and buildings, step by step']]],
    ], promo: ['Building something for robots?', 'Early access to the API, SDK and MCP server, with a direct line to our engineers.', 'Get early access'] },
    // the company pages of the real menu; shown only where the Hero Lab is not around
    { id: 'company', label: 'Company', cols: [
      ['Company', [['About us', 'Why we build Olivaw'], ['Team', 'The people behind Olivaw'], ['Careers', 'Help robots find their way']]],
      ['Trust & contact', [['Security & Trust', 'Your fleet, your data, your rules'], ['Contact', 'Sales, partners and press']]],
    ] },
  ];

  // Hero Lab links for the Company panel: [title, line, hash]
  const LAB = [
    ['Hero Lab', [['Concept Zero', 'The new Concept B: sky, glass tablet, threads to the robots', 'concept-zero'], ['Concept A', 'Split screen: the building opens as the page scrolls', 'concept-a'], ['Concept B', 'Carousel: three buildings, the robots in front', 'concept-b']]],
    ['Assets', [['All assets', 'Every ready picture to download', 'assets'], ['Sphere', 'Live settings, palettes and export', 'sphere'], ['Tablet', 'Views, variants and files', 'tablet']]],
  ];

  const LOGO = '<svg viewBox="0 0 436 111" role="img" aria-label="Olivaw"><g fill="currentColor"><path d="M353.402 109L333.754 44.36H351.994L363.514 87.496L376.57 44.36H394.042L406.522 87.496L418.042 44.36H435.514L415.866 109H397.114L384.954 67.4L372.154 109H353.402Z"/><path d="M287.86 110.92C283.508 110.92 279.626 110.088 276.212 108.424C272.799 106.76 270.111 104.392 268.148 101.32C266.186 98.2054 265.204 94.4934 265.204 90.1841C265.204 86.5147 266.122 83.2507 267.956 80.3921C269.791 77.5334 272.564 75.1867 276.276 73.3521C280.031 71.4747 284.767 70.2161 290.484 69.576C296.244 68.8934 303.028 68.936 310.836 69.704L311.028 81.6081C306.378 80.8401 302.26 80.4774 298.676 80.5201C295.135 80.5627 292.148 80.9254 289.716 81.6081C287.327 82.2907 285.514 83.2934 284.276 84.6161C283.039 85.896 282.42 87.4534 282.42 89.288C282.42 91.8054 283.359 93.7467 285.236 95.1121C287.114 96.4347 289.652 97.0961 292.852 97.0961C295.626 97.0961 298.122 96.6054 300.34 95.6241C302.559 94.6427 304.33 93.2134 305.652 91.3361C306.975 89.4587 307.636 87.1761 307.636 84.4881V69.0001C307.636 66.4827 307.103 64.2854 306.036 62.4081C305.012 60.4881 303.391 59.0161 301.172 57.9921C298.954 56.9254 296.052 56.3921 292.468 56.3921C289.14 56.3921 285.812 56.9041 282.484 57.9281C279.199 58.9094 276.191 60.4241 273.46 62.472L268.532 49.416C272.671 46.7707 277.066 44.8507 281.716 43.6561C286.367 42.4187 290.911 41.8 295.348 41.8C301.407 41.8 306.698 42.7601 311.22 44.6801C315.743 46.6001 319.242 49.5654 321.716 53.576C324.234 57.544 325.492 62.6001 325.492 68.7441V109H309.236V101.896C307.103 104.797 304.18 107.037 300.468 108.616C296.756 110.152 292.554 110.92 287.86 110.92Z"/><path d="M215.175 109L191.879 44.36H212.039L227.143 92.872H224.903L239.687 44.36H259.399L236.807 109H215.175Z"/><path d="M162.812 109V44.3601H181.5V109H162.812ZM172.156 32.7982C169.426 32.7982 167.069 31.9565 165.087 30.2733C163.104 28.5526 162.113 26.2709 162.113 23.4281C162.113 20.5479 163.104 18.2662 165.087 16.5829C167.069 14.8623 169.426 14.002 172.156 14.002C174.887 14.002 177.243 14.8623 179.226 16.5829C181.208 18.2662 182.2 20.5479 182.2 23.4281C182.2 26.2709 181.208 28.5526 179.226 30.2733C177.243 31.9565 174.887 32.7982 172.156 32.7982Z"/><path d="M125.937 109V16.84H144.625V109H125.937Z"/><path d="M99.0236 22.0273C105.916 31.215 110 42.6304 110 55C110 85.3756 85.3756 110 55 110C42.6304 110 31.215 105.916 22.0273 99.0236L27.2516 93.7993C32.9415 88.1094 41.8101 87.5986 49.7633 88.8214C51.4705 89.0838 53.2193 89.22 55 89.22C73.8991 89.22 89.22 73.8991 89.22 55C89.22 53.2193 89.0838 51.4705 88.8214 49.7633C87.5986 41.8101 88.1094 32.9415 93.7993 27.2516L99.0236 22.0273Z"/></g><path class="accent" d="M55 0C67.3692 1.74473e-05 78.7845 4.08378 87.972 10.9758L82.7473 16.2004C77.0577 21.8901 68.1894 22.4012 60.2364 21.1786C58.5293 20.9162 56.7806 20.78 55 20.78C36.1009 20.78 20.7801 36.1009 20.78 55C20.78 56.7806 20.9162 58.5293 21.1786 60.2364C22.4012 68.1894 21.8901 77.0577 16.2004 82.7473L10.9751 87.9727C4.08307 78.7851 1.74453e-05 67.3692 0 55C9.13942e-05 24.6245 24.6245 2.28513e-05 55 0Z"/></svg>';
  const CHEV = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
  const ATOM = '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#fff"/><path d="M13 10C13 10 19 14.42 19 16C19 17.58 13 22 13 22" fill="none" stroke="#006CF5" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const CSS = `
    :host { --n: var(--u, 1px); display: block; position: relative; width: calc(1755 * var(--n)); height: calc(80 * var(--n));
      font-family: var(--olv-font, 'Roboto', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif); color: var(--olv-dark-navy, #071426);
      -webkit-font-smoothing: antialiased; container-type: inline-size; }
    :host([hidden]) { display: none; }
    * { box-sizing: border-box; }
    button { font: inherit; color: inherit; }
    p, ul, h3 { margin: 0; padding: 0; }

    /* the card: nothing (or faint glass) when closed, a white panel when open */
    .card { position: absolute; left: 0; top: 0; width: 100%; height: calc(80 * var(--n)); overflow: hidden; border-radius: calc(40 * var(--n));
      background: rgba(255, 255, 255, 0); box-shadow: 0 calc(4 * var(--n)) calc(40 * var(--n)) rgba(91, 125, 161, 0);
      transition: height .32s cubic-bezier(.16, 1, .3, 1), background-color .2s ease-out, box-shadow .2s ease-out; }
    .card::before { content: ""; position: absolute; left: 0; top: 0; width: 100%; height: calc(80 * var(--n)); border-radius: calc(40 * var(--n));
      background: rgba(255, 255, 255, .14); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); opacity: 0; transition: opacity .2s ease-out; pointer-events: none; }
    :host([plate="glass"]) .card::before { opacity: 1; }
    :host([data-open]) .card { background: #fff; box-shadow: 0 calc(4 * var(--n)) calc(40 * var(--n)) rgba(91, 125, 161, .1); }
    :host([data-open]) .card::before { opacity: 0; }

    /* the bar */
    .bar { position: relative; height: calc(80 * var(--n)); padding: calc(16 * var(--n)); display: flex; align-items: center; justify-content: space-between; }
    .logo { display: block; height: calc(41 * var(--n)); flex: none; }
    .logo svg { display: block; height: 100%; width: auto; color: var(--olv-dark-navy, #071426); }
    .logo .accent { fill: var(--olv-electric-blue, #006CF5); }
    .items { display: flex; gap: calc(24 * var(--n)); list-style: none; }
    .item { appearance: none; border: 0; cursor: pointer; height: calc(44 * var(--n)); padding: 0 calc(16 * var(--n)); border-radius: calc(22 * var(--n));
      display: inline-flex; align-items: center; gap: calc(4 * var(--n)); white-space: nowrap;
      /* glass, as the islands of the Olivaw interfaces: a light tint that lets the page through, with a blur */
      background: var(--olv-nav-item, rgba(238, 242, 246, .8)); -webkit-backdrop-filter: blur(14px) saturate(1.3); backdrop-filter: blur(14px) saturate(1.3);
      font-weight: 600; font-size: calc(16 * var(--n)); line-height: calc(20 * var(--n)); transition: background-color .16s ease-out, color .16s ease-out; }
    .item svg { width: calc(16 * var(--n)); height: calc(16 * var(--n)); flex: none; transition: transform .2s ease-out; }
    .item[aria-expanded="true"] { background: var(--olv-alpha-blue-12, rgba(0, 108, 245, .12)); color: var(--olv-electric-blue, #006CF5); }
    .item[aria-expanded="true"] svg { transform: rotate(180deg); }
    .item:focus-visible, a:focus-visible { outline: 2px solid var(--olv-electric-blue, #006CF5); outline-offset: 2px; }
    .login { flex: none; height: calc(48 * var(--n)); padding: 0 calc(8 * var(--n)) 0 calc(16 * var(--n)); border-radius: calc(24 * var(--n)); display: inline-flex; align-items: center; gap: calc(8 * var(--n));
      background: var(--olv-electric-blue, #006CF5); color: #fff; font-weight: 700; font-size: calc(16 * var(--n)); line-height: calc(30 * var(--n)); white-space: nowrap; }
    .login svg { width: calc(32 * var(--n)); height: calc(32 * var(--n)); }

    /* the panels */
    .panel { position: absolute; left: 0; top: calc(80 * var(--n)); width: 100%; padding: calc(16 * var(--n)) calc(24 * var(--n)) calc(24 * var(--n));
      display: flex; gap: calc(40 * var(--n)); align-items: flex-start; opacity: 0; visibility: hidden; transition: opacity .18s ease-out, visibility 0s .18s; }
    .panel.is-on { opacity: 1; visibility: visible; transition: opacity .22s ease-out .06s, visibility 0s; }
    .cols { flex: 1 1 0; min-width: 0; display: flex; gap: calc(24 * var(--n)); }
    .col { flex: 1 1 0; min-width: 0; display: grid; gap: calc(4 * var(--n)); align-content: start; }
    .col h3 { padding: calc(8 * var(--n)) 0 calc(8 * var(--n)) calc(16 * var(--n)); font-weight: 600; font-size: calc(12 * var(--n)); line-height: calc(16 * var(--n));
      letter-spacing: .06em; text-transform: uppercase; color: var(--olv-slate-600, #4F5C6E); }
    .col ul { list-style: none; display: grid; gap: calc(4 * var(--n)); }
    .link { display: grid; gap: calc(4 * var(--n)); padding: calc(12 * var(--n)) calc(16 * var(--n)); border-radius: calc(16 * var(--n)); color: inherit; text-decoration: none;
      transition: background-color .16s ease-out; }
    .link:hover { background: var(--olv-alpha-blue-8, rgba(0, 108, 245, .08)); }
    .link b { display: flex; align-items: center; gap: calc(8 * var(--n)); font-weight: 600; font-size: calc(16 * var(--n)); line-height: calc(24 * var(--n)); }
    .link span { font-weight: 400; font-size: calc(14 * var(--n)); line-height: calc(16 * var(--n)); color: var(--olv-slate-600, #4F5C6E); }
    .link i { font-style: normal; padding: calc(2 * var(--n)) calc(8 * var(--n)); border-radius: calc(10 * var(--n)); background: var(--olv-alpha-blue-12, rgba(0, 108, 245, .12));
      color: var(--olv-electric-blue, #006CF5); font-weight: 600; font-size: calc(12 * var(--n)); line-height: calc(16 * var(--n)); }
    a.link[aria-current="page"] { background: var(--olv-alpha-blue-8, rgba(0, 108, 245, .08)); }
    a.link[aria-current="page"] b { color: var(--olv-electric-blue, #006CF5); }
    .promo { flex: none; display: block; width: calc(520 * var(--n)); height: calc(360 * var(--n)); border-radius: calc(16 * var(--n)); object-fit: cover; }

    /* Company in the Hero Lab: the versions take the place of the promo card */
    .side { flex: none; width: calc(520 * var(--n)); min-height: calc(360 * var(--n)); padding: calc(8 * var(--n)) calc(24 * var(--n)) calc(24 * var(--n)); border-radius: calc(16 * var(--n));
      background: var(--olv-light-surface, #EEF2F6); display: grid; gap: calc(4 * var(--n)); align-content: start; }
    .side h3 { padding: calc(8 * var(--n)) 0; font-weight: 600; font-size: calc(12 * var(--n)); line-height: calc(16 * var(--n)); letter-spacing: .06em; text-transform: uppercase; color: var(--olv-slate-600, #4F5C6E); }
    .ver { display: grid; grid-template-columns: calc(120 * var(--n)) 1fr; align-items: center; gap: calc(4 * var(--n)) calc(16 * var(--n)); padding: calc(12 * var(--n)) 0; }
    .ver + .ver { box-shadow: 0 -1px 0 var(--olv-alpha-blue-12, rgba(0, 108, 245, .12)); }
    .ver b { font-weight: 600; font-size: calc(16 * var(--n)); line-height: calc(24 * var(--n)); }
    .ver div { display: flex; flex-wrap: wrap; gap: calc(4 * var(--n)); }
    .ver a { height: calc(32 * var(--n)); min-width: calc(44 * var(--n)); padding: 0 calc(12 * var(--n)); border-radius: calc(16 * var(--n)); display: inline-flex; align-items: center; justify-content: center;
      background: #fff; color: inherit; text-decoration: none; font-weight: 600; font-size: calc(13 * var(--n)); line-height: calc(16 * var(--n)); font-variant-numeric: tabular-nums; }
    .ver a:hover { background: var(--olv-alpha-blue-12, rgba(0, 108, 245, .12)); }
    .ver a[aria-current="true"] { background: var(--olv-electric-blue, #006CF5); color: #fff; }
    .ver p { grid-column: 1 / -1; font-weight: 400; font-size: calc(14 * var(--n)); line-height: calc(20 * var(--n)); color: var(--olv-slate-600, #4F5C6E); }

    /* narrow hosts: the lab stays reachable, the picture of the site menu steps back */
    @container (max-width: 900px) {
      .items li:not(:last-child) { display: none; }
      .panel { flex-direction: column; gap: calc(16 * var(--n)); }
      .cols { flex-direction: column; width: 100%; flex: none; }
      .promo { display: none; }
      .side { width: 100%; min-height: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .card, .card::before, .item, .item svg, .panel, .panel.is-on, .link { transition: none; }
    }
  `;

  class OlvNav extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._open = null;
      this._by = '';
      this._timer = 0;
    }

    connectedCallback() {
      if (!this._built) { this._build(); this._built = true; }
      this._onHash = () => { this.close(); this._paintLab(); };
      this._onDown = (e) => { if (this._open && !e.composedPath().includes(this)) this.close(); };
      this._onResize = () => { if (this._open) this._size(); };
      addEventListener('hashchange', this._onHash);
      addEventListener('pointerdown', this._onDown, true);
      addEventListener('resize', this._onResize);
    }
    disconnectedCallback() {
      removeEventListener('hashchange', this._onHash);
      removeEventListener('pointerdown', this._onDown, true);
      removeEventListener('resize', this._onResize);
      clearTimeout(this._timer);
    }

    get opened() { return this._open; }

    /** open the panel of one item: product, solutions, partners, integrations, resources, company */
    open(id, by = 'api') {
      if (!MENU.some((m) => m.id === id)) return;
      clearTimeout(this._timer);
      this._by = by;
      if (this._open === id) return;
      this._open = id;
      this.setAttribute('data-open', id);
      this._$$('.item').forEach((b) => b.setAttribute('aria-expanded', String(b.dataset.menu === id)));
      this._$$('.panel').forEach((p) => { const on = p.dataset.menu === id; p.classList.toggle('is-on', on); p.inert = !on; });
      this._size();
      this._say();
    }

    close() {
      clearTimeout(this._timer);
      if (!this._open) return;
      this._open = null;
      this.removeAttribute('data-open');
      this._$$('.item').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      this._$$('.panel').forEach((p) => { p.classList.remove('is-on'); p.inert = true; });
      this._$('.card').style.height = '';
      this._say();
    }

    _$(s) { return this.shadowRoot.querySelector(s); }
    _$$(s) { return [...this.shadowRoot.querySelectorAll(s)]; }
    _say() { this.dispatchEvent(new CustomEvent('olv-nav', { bubbles: true, composed: true, detail: { open: this._open } })); }
    _size() {
      const p = this._$(`.panel[data-menu="${this._open}"]`), bar = this._$('.bar');
      if (p) this._$('.card').style.height = `${bar.offsetHeight + p.offsetHeight}px`;
    }
    _later() { clearTimeout(this._timer); this._timer = setTimeout(() => this.close(), 160); }

    _build() {
      const lab = !!window.OLV_HERO;
      const link = ([title, line, badge]) => `<li><div class="link"><b>${esc(title)}${badge ? `<i>${esc(badge)}</i>` : ''}</b><span>${esc(line)}</span></div></li>`;
      const col = ([label, links]) => `<div class="col"><h3>${esc(label)}</h3><ul>${links.map(link).join('')}</ul></div>`;
      const labCol = ([label, links]) => `<div class="col"><h3>${esc(label)}</h3><ul>${links.map(([title, line, hash]) =>
        `<li><a class="link" href="#${hash}" data-lab="${hash}"><b>${esc(title)}</b><span>${esc(line)}</span></a></li>`).join('')}</ul></div>`;
      const panel = (m) => {
        const company = m.id === 'company' && lab;
        return `<div class="panel" id="olv-nav-${m.id}" data-menu="${m.id}" role="region" aria-label="${esc(m.label)}" inert>
          <div class="cols">${company ? LAB.map(labCol).join('') : m.cols.map(col).join('')}</div>
          ${company ? '<div class="side" data-side></div>'
    : m.promo ? `<img class="promo" src="${HERE}promo-${m.id}.webp?r=${REV}" width="520" height="360" decoding="async" alt="${esc(`${m.promo[0]}. ${m.promo[1]} ${m.promo[2]}.`)}">` : ''}
        </div>`;
      };
      this.shadowRoot.innerHTML = `<style>${CSS}</style>
        <div class="card" data-card>
          <nav class="bar" aria-label="Olivaw">
            <span class="logo">${LOGO}</span>
            <ul class="items">${MENU.map((m) => `<li><button class="item" type="button" data-menu="${m.id}" aria-expanded="false" aria-controls="olv-nav-${m.id}">${esc(m.label)}${CHEV}</button></li>`).join('')}</ul>
            <span class="login">Login ${ATOM}</span>
          </nav>
          ${MENU.map(panel).join('')}
        </div>`;
      this._paintLab();

      const card = this._$('.card');
      // the pointer: an item opens its panel as soon as the mouse is over it; leaving the card closes it
      this._$$('.item').forEach((b) => {
        b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.open(b.dataset.menu, 'hover'); });
        b.addEventListener('click', () => {
          if (this._open === b.dataset.menu && this._by !== 'hover') this.close();
          else this.open(b.dataset.menu, 'press');
        });
        b.addEventListener('focus', () => { if (b.matches(':focus-visible')) this.open(b.dataset.menu, 'focus'); });
      });
      card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && this._open) this._later(); });
      card.addEventListener('pointerenter', () => clearTimeout(this._timer));
      // the keyboard: arrows walk the items, down goes into a panel that has links, Escape closes
      this.shadowRoot.addEventListener('keydown', (e) => {
        const items = this._$$('.item'), at = items.indexOf(this.shadowRoot.activeElement);
        if (e.key === 'Escape' && this._open) {
          const b = this._$(`.item[data-menu="${this._open}"]`);
          this.close(); b.focus(); e.stopPropagation();
        } else if (at >= 0 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
          e.preventDefault();
          items[(at + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length].focus();
        } else if (at >= 0 && e.key === 'ArrowDown') {
          e.preventDefault();
          this.open(items[at].dataset.menu, 'press');
          const first = this._$(`.panel[data-menu="${this._open}"] a`);
          if (first) first.focus();
        }
      });
      this.shadowRoot.addEventListener('focusout', (e) => {
        if (this._open && e.relatedTarget && !this.shadowRoot.contains(e.relatedTarget)) this.close();
      });
    }

    // Company in the Hero Lab: which view is open, and the versions of the concepts
    _paintLab() {
      const side = this._$('[data-side]');
      if (!side) return;
      const CFG = window.OLV_HERO, q = new URLSearchParams(location.search), view = location.hash.slice(1) || 'assets';
      this._$$('[data-lab]').forEach((a) => { if (a.dataset.lab === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
      // id: the concept's key in OLV_HERO and the end of its view's name; key: the query key of its version (?z=1, ?a=4, ?b=2)
      const row = (id, title, key = id) => {
        const list = CFG[id] || [];
        if (!list.length) return '';
        const cur = list.find((x) => String(x.v) === String(q.get(key))) || list[0];
        const href = (x) => { const p = new URLSearchParams(q); if (x === list[0]) p.delete(key); else p.set(key, x.v); const s = p.toString(); return `${location.pathname}${s ? `?${s}` : ''}#concept-${id}`; };
        const shown = view === `concept-${id}`;
        return `<div class="ver"><b>${title}</b><div>${list.map((x) =>
          `<a href="${esc(href(x))}" title="${esc(`v${x.v} · ${x.date} · ${x.note}`)}"${x === cur && shown ? ' aria-current="true"' : ''}>v${esc(x.v)}</a>`).join('')}</div>
          <p>${shown ? `Open now: v${esc(cur.v)} · ${esc(cur.date)}${cur === list[0] ? ', the newest' : `, an older version (the newest is v${esc(list[0].v)})`}` : `Newest: v${esc(list[0].v)} · ${esc(list[0].date)}`}</p></div>`;
      };
      side.innerHTML = `<h3>Versions</h3>${row('zero', 'Concept Zero', 'z')}${row('a', 'Concept A')}${row('b', 'Concept B')}`;
    }
  }
  customElements.define('olv-nav', OlvNav);
})();
