/* Concept Zero v10 (28 Nov 2026): v9 with the header of 28 Nov, <olv-nav-6> (five items: Product, Industries, Partners,
   Integrations, Company). Nothing else changed; the homepage from build 14 mounts it.

 Concept Zero · v9 (25 Nov 2026): v8 with the new copy of the homepage frame (label, headline, a lead of three lines);
   the accent of the headline may be a list. Everything else as in v8.
   Concept Zero · v8 (23 Nov 2026, afternoon): v7 with interface v6 (notifications clearly faster, pale green and pale
   red cards that show) and the interface's clock 1.0. Concept Zero · v7 (23 Nov 2026): v6 with interface v5 (faster notifications, pale green and pale red cards) and
   threads never thicker than 1.5 px. Concept Zero · v6 (22 Nov 2026): v5 with the new forklift of the homepage frame of 22 Nov (a new picture in both
   layers, a larger box; its thread ends above its new top point). Its own media folder holds only the forklift;
   media.json sends every other picture to v3's folder ("from"). The header is <olv-nav-5> in v8 (hero/lib/olv-nav-5.js, on <olv-nav-4>): the
   header of the frame of 22 Nov, where the second item reads "Industries". What follows is the description of v5.

   Concept Zero · v5 (21 Nov 2026) — the hero of Pavel's homepage frame 1111:31235 "O.landing V1" (its first block,
   1111:32414 "D01 · Hero ZERO COn0 336", 1920 x 1048), built and animated: a ring of three buildings on a sky, six
   robots in front, the wide glass tablet with the live interface, the light line, six dashed signal threads from the
   tablet to the robots and a seventh to the door of the building in focus, with a small notification beside that door.

   v5 is v4 after Pavel's notes of 21 Nov: the line "Fleet Solutions for:" and the name of the building are gone, only
   the indicator stays, on the left margin, thinner and smaller; the buildings at the sides are a fifth smaller and
   stand further out. From the frame: it is 1048 high (the logo strip 31 higher), the copy is Roboto (label 24 / 32,
   headline Bold 64 / 68, lead Medium 24 / 34), the button is the navy one with the green circle, the grid has 80 px
   margins. The margins now follow the width of the window (80 at 1920), as the homepage under the hero does.
   The module also serves as the first block of the homepage (home/): ctx.header "page" keeps the header for the whole
   page, ctx.next false leaves out the note under the stage. The pictures are those of v3 (config.json, "media").

   window.OlvConcept.zero = { mount(host, ctx), show(), hide() }; the Hero Lab page calls them.
   ctx (from hero.js) = { ui: { script, tag, attrs } | null, … }: only the interface is taken from it.

   Order of the buildings, their names, their doors, the start, timing, copy, the three slots of the ring, the two
   looks of a building, the robots of the row, the marks, the tablet and the threads: config.json next to this file.
   The pictures and the box of each of them on the frame: media.json in the folder config.json names as "media"
   (v3's; written by source/hero-lab/tools/zero_v3_media.py). The tablet's sizes and its projection: ../../tablet/glass/v3/poses.json.
   PLACE below holds the places measured on the frame that belong to no list.

   What changed against v2 (see NOTES.md): the layout of the new frame (a new sky, a new and smaller office, every
   box moved, the light line under the buildings, the tablet and the threads above the robots); the cut-out of a
   building at a side is fully opaque and only paler; "Fleet Solutions for:" above a larger name; the headline in
   Geologica as in the frame; notifications a little faster; signals travel both ways on the threads; the thread to
   the door and the notification beside it.

   The hero is one screen. The three buildings are a ring: the one in focus stands in the middle, the two others
   wait at the sides, smaller and paler. One eased move brings the next one in. It moves by itself every few seconds,
   with the two arrow buttons, with the three marks, with a horizontal swipe or trackpad gesture, and with the arrow
   keys while the hero has the focus. The robots, the tablet, the threads and the copy stay where they are.

   How the pictures lie on the page (as in the frame):
   - a building is two pictures of the same pixel size in exactly the same box: the whole picture laid over the page
     with "multiply" (its white ground adds nothing, its reflection stays), and the cut-out building on top. Both get
     the same box and the same transform in the same frame, so they stay on each other pixel for pixel while they
     move. In focus: multiply at 100 %, cut-out at 75 %; at a side: multiply at 60 %, cut-out at 100 %. Pavel's image
     settings are part of the cut-out files, so there is no filter here.
     Each of the two exists at two sizes (one laid out at the size of the centre slot, one at the size of a side
     slot), so a building is drawn one to one where it rests and nothing has to be drawn again during a move.
   - a robot is two pictures in exactly the same box: the whole picture with "multiply" at 75 %, the cut-out on top.
   A blended picture reaches only what is painted in the same stacking context. So the background, the light line,
   the buildings and the robots are all children of the stage and no wrapper around them has a transform, an opacity,
   a filter, a z-index or "isolation".

   Shared parts from hero/lib/: <olv-nav-3>, the header of the frame with its menu (olv-nav-3.js, built on
   olv-nav-2.js and olv-nav.js), and <olv-logos>, the logo strip. This file places them and listens to the header:
   while one of its panels is open the ring does not move by itself.

   Setups, all inside gsap.matchMedia():
   desk    (≥ 1024 px wide, landscape): one stage, every part placed on the frame.
   narrow  (< 1024 px wide, or portrait): the copy, the tablet, the scene, the name with the marks and the arrows
           follow each other; the threads run from the tablet down to the robots and the door.
   reduce  (prefers-reduced-motion): no automatic move, a short fade instead of a slide; the threads stand still,
           nothing travels on them, no drawing in, no notification at the door. */
(() => {
  const SRC = (document.currentScript && document.currentScript.src) || '';
  const HERE = SRC.replace(/[^/]*$/, ''), REV = SRC.includes('?') ? SRC.slice(SRC.indexOf('?')) : '';

  /* ---------------------------------------------------------------- places, measured on the frame (1920 x 1048)
     in pixels of the frame, from its left and its top edge. One frame pixel ("u") is the smaller of window width /
     1920 and stage height / 1048; the frame stands in the middle of a wider window ("ox").
     The upper group (header, copy, tablet, light line) keeps these places on every screen. The lower group (the
     horizon of the background, buildings, robots, marks, pager, logo strip) is measured up from the bottom of
     the stage: on a higher window it moves down by what the stage is higher than 1048 frame pixels, and
     the threads between the two groups get longer. */
  const FRAME = [1920, 1048];
  // Heights only: across the page the header, the copy, the marks and the arrows stand on the margins of the grid
  // (config.json, "grid"), not on their x of the frame (the frame has them at 84, 77.15 and 1832.97).
  const PLACE = {
    nav: { y: 30.1, h: 80, pad: 28 },                // v8 (23 Nov, Pavel): <olv-nav-5>, 28 inside the plate (was 16);                 // <olv-nav-3>: its top and height; "pad" is the space inside the bar before the logo and after the last button
    copy: 198.08,                                    // top of the label's line box (32 high); headline, lead and button follow (519 wide)
    pager: { top: 918.68, bottom: 966.68 },          // the two arrows (48, 16 apart); the marks stand on their middle line, on the left margin
    logos: 960.1,                                    // top of the logo strip, 88 high: it ends on the bottom edge of the frame
    band: 600,                                       // the part of the stage that takes hover and swipe starts here
  };
  // under 1024 px: frame pixels across the screen and the frame x in its middle; the scene block shows the frame from
  // "top" to "bottom"; text and thread sizes follow the width of the screen between "small" and "full"
  const NARROW = { fit: 1840, mid: 1004, top: 580, bottom: 1010, small: 0.6, full: 900,
    // the header on a narrow screen: "unit" of its size (the style sheet). A bar wider than "wide" shows all six
    // items, which take "need" units of bar (logo 169, items 866, buttons 377, its padding 32 and two gaps of 28).
    nav: { unit: 0.7, wide: 900, need: 1500 } };
  const LUT = 96;                                    // points kept along every thread

  // the arrows of the pager: arrow-left-01 and arrow-right-01 of the icon set (24 box, stroke 1.5)
  const CHEV = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d < 0 ? 'M15 6C15 6 9 10.42 9 12C9 13.57 15 18 15 18' : 'M9 6C9 6 15 10.42 15 12C15 13.57 9 18 9 18'}"/></svg>`;

  const clamp = (x) => Math.min(1, Math.max(0, x));
  const mix = (a, b, k) => a + (b - a) * k;
  const mod = (a, n) => ((a % n) + n) % n;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const attrs = (o) => Object.entries(o || {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('');
  const px = (v) => `${+v.toFixed(3)}px`;
  const f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);

  const LIB = new URL('../../lib/', HERE).href;                   // hero/lib/: the shared parts, also when another page (home/) mounts the hero
  const loaded = {};
  const script = (src) => loaded[src] || (loaded[src] = new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = () => ok(); s.onerror = () => no(new Error(`cannot load ${src}`));
    document.head.append(s);
  }));
  // a shared part of hero/lib/: the page loads it; if a page did not, the concept does
  const part = (tag, src) => (customElements.get(tag) ? Promise.resolve() : script(src).catch((e) => console.warn(e)));

  let host, ctx, CFG, T, B, N, BOTS, MEDIA, MDIR = `${HERE}media/`, POSE = null, mm = null, uid = 0;
  let mode = '', reduced = false, shown = false, inView = true, el = {}, G = null;
  const S = { pos: 0, target: 0, fade: 1, tween: null, timer: 0, hover: false, focus: false, menu: false, away: false, cur: -1, name: null, by: '' };
  // the threads: 'wait' until the pictures are in, 'drawing' while they draw in, 'on' after that. t is their own
  // clock (seconds): it runs only while the hero is looked at; held: a still at a given time (for checks).
  // door: the thread to the door belongs to building i; t0 is the time of the clock at which it came to that door;
  // a is how much of it shows (it fades out while the ring moves); kind is what the notification says now
  const TH = { state: 'wait', ready: false, tl: null, geo: [], t: 0, last: 0, ticking: false, held: false, door: { i: 0, t0: 0, a: 1, kind: '', vis: false } };

  /* ================================================================ markup */
  const ui = () => {
    const u = {}, tag = 'olv-fleet-ui-6', t = CFG.tablet;                     // v8: interface v6, its own tag
    return `<${tag}${attrs({ ...(u.attrs || {}), variant: t.ui || 'c', speed: String(t.speed || 1) })}></${tag}>`;
  };
  // a picture: from the media folder (config.json, "media"), or from the folder its entry in media.json names ("from":
  // v6 has only the new forklift of its own and reads every other picture from v3's folder)
  const file = (name) => { const f = MEDIA && MEDIA[name] && MEDIA[name].from; return `${f ? new URL(f, MDIR).href : MDIR}${name}${REV}`; };
  // the word of the headline that is set in Electric Blue (copy.accent), the first time it appears
  // v9: copy.accent may be a list (the frame of 25 Nov colours "robot operations", which the line break splits)
  const accent = (line) => [].concat(CFG.copy.accent || []).map(esc).filter(Boolean)
    .reduce((l, w) => (l.includes(w) ? l.replace(w, `<span class="cz__accent">${w}</span>`) : l), line);

  /* The round corners of the screen. A rounded clip on the turned screen itself makes the browser draw the whole
     interface through a small in-between picture, and it comes out blurred (Chrome 153). So the clip is the outline
     of the screen as it lies on the canvas, on a box that is not turned: a ring of points in per cent of the canvas. */
  function screenOutline() {
    const P = POSE, x0 = P.margin, y0 = P.margin, x1 = x0 + P.screen[0], y1 = y0 + P.screen[1], r = P.screenRadius, pts = [];
    [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]].forEach(([cx, cy, from]) => {
      for (let i = 0; i <= 8; i++) {
        const a = (from + i * 90 / 8) * Math.PI / 180, dx = cx + r * Math.cos(a) - P.frame[0] / 2, dy = cy + r * Math.sin(a) - P.frame[1] / 2;
        pts.push(`${((P.canvas[0] / 2 + P.m[0] * dx + P.m[2] * dy) / P.canvas[0] * 100).toFixed(3)}% ${((P.canvas[1] / 2 + P.m[1] * dx + P.m[3] * dy) / P.canvas[1] * 100).toFixed(3)}%`);
      }
    });
    return `polygon(${pts.join(', ')})`;
  }

  function build(m, start) {
    mode = m;
    const c = CFG.copy, first = B[start], full = CFG.robots.full, id = `cz${++uid}`, th = CFG.threads;
    host.classList.remove('concept');
    host.classList.add('cz');
    host.dataset.mode = m;
    host.style.setProperty('--mark', `${T.mark}s`);
    // a building: the whole picture and the cut-out, each at two sizes (S: laid out for a side slot, L: for the centre)
    const bld = (b, i) => ['full', 'cut'].map((layer) => ['S', 'L'].map((size) => {
      const named = layer === 'cut' && size === 'L';
      return `<img class="cz__bld" data-bld="${i}" data-layer="${layer}" data-size="${size}" src="${file(b[layer])}" width="${b.size[0]}" height="${b.size[1]}" alt="${named ? esc(b.alt) : ''}"${named ? '' : ' aria-hidden="true"'} decoding="async" draggable="false" style="${layer === 'full' ? 'mix-blend-mode:multiply;' : ''}opacity:0">`;
    }).join('')).join('');
    const bot = (r) => `<img class="cz__bot" data-bot="${esc(r.id)}" data-layer="full" src="${file(`robot-${r.id}-full.webp`)}" width="${r._size[0]}" height="${r._size[1]}" alt="" decoding="async" draggable="false" style="mix-blend-mode:${esc(full.blend)};opacity:${+full.opacity}">`
      + `<img class="cz__bot" data-bot="${esc(r.id)}" data-layer="cut" src="${file(`robot-${r.id}-cut.webp`)}" width="${r._size[0]}" height="${r._size[1]}" alt="" decoding="async" draggable="false">`;
    const n = th.list.map((_, i) => i);
    // a thread: its dashed line, the ball on the plate with its ring, one signal (a ball and the small one that goes
    // in front of it), the ring and the ball at the far end
    const thread = (t, i) => `<g class="cz__thread" data-thread="${i}"${t.door ? ' data-kind="door"' : ''}>
          <path class="cz__thread-line" data-line="${i}" mask="url(#${id}-m${i})"/>
          <circle class="cz__ring" data-pring="${i}"/><circle class="cz__ball" data-port="${i}"/>
          <g data-sigs="${i}"><circle class="cz__ball" data-sig="${i}"/><circle class="cz__ball" data-small="${i}"/></g>
          <circle class="cz__ring" data-ring="${i}"/><circle class="cz__ball" data-end="${i}"/>
        </g>`;
    host.innerHTML = `${ctx.header === false ? '' : '<olv-nav-6 class="cz__nav" data-nav></olv-nav-6>'}
    <section class="cz__stage" data-stage tabindex="0" role="region" aria-roledescription="carousel" aria-label="${esc(c.aria.carousel)}">
      <img class="cz__bg" data-bg src="${file('background.webp')}" width="${MEDIA['background.webp'].size[0]}" height="${MEDIA['background.webp'].size[1]}" alt="" decoding="async" fetchpriority="high" draggable="false">
      <img class="cz__line" data-glow src="${file('light-line.svg')}" width="${MEDIA['light-line.svg'].size[0]}" height="${MEDIA['light-line.svg'].size[1]}" alt="" aria-hidden="true" decoding="async" draggable="false">
      <olv-logos class="cz__logos" data-logos${CFG.logos && CFG.logos.speed > 0 ? ` speed="${+CFG.logos.speed}"` : ''}></olv-logos>
      ${B.map(bld).join('')}
      <div class="cz__band" data-band></div>
      <div class="cz__bots" data-bots role="img" aria-label="${esc(c.aria.robots)}">${BOTS.map(bot).join('')}</div>
      <div class="cz__flow cz__place" data-place>
        <div class="cz__marks" data-marks>${B.map((b, i) => `<button type="button" class="cz__mark" data-mark="${i}" aria-label="${esc(b.name)}"${i === start ? ' aria-current="true"' : ''}><i></i></button>`).join('')}</div>
        <p class="cz__sr" data-place-text aria-live="off" aria-atomic="true"><span data-name>${esc(first.name)}</span></p>
      </div>
      <div class="cz__flow cz__pager" data-ctrl>
        <button type="button" class="cz__arrow" data-step="-1" aria-label="${esc(c.aria.prev)}">${CHEV(-1)}</button>
        <button type="button" class="cz__arrow" data-step="1" aria-label="${esc(c.aria.next)}">${CHEV(1)}</button>
      </div>
      <div class="cz__flow cz__copy" data-copy>
        <p class="cz__label">${esc(c.label)}</p>
        <h2 class="cz__title">${c.headline.map((l) => accent(esc(l))).join('<br>')}</h2>
        <p class="cz__lead">${c.lead.map((l) => `<span>${esc(l)} </span>`).join('')}</p>
        <button type="button" class="cz__btn" data-cta><span>${esc(c.cta)}</span><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 17.5 17.5 6.5M9 6.5h8.5V15"/></svg></i></button>
      </div>
      <div class="cz__flow cz__device" data-device role="img" aria-label="${esc(c.aria.tablet)}">
        <img class="cz__shadow" data-shadow src="${file('tablet-shadow.webp')}" alt="" aria-hidden="true" decoding="async" draggable="false">
        <img class="cz__plate" src="${file('tablet-frame.svg')}" alt="" aria-hidden="true" decoding="async" draggable="false">
        <div class="cz__cut" style="clip-path:${screenOutline()}"><div class="cz__gt" data-gt><div class="cz__gt-in"><div class="cz__screen" data-screen>${ui()}</div></div></div></div>
      </div>
      <svg class="cz__threads" data-threads aria-hidden="true" focusable="false">
        <defs>${n.map((i) => `<mask id="${id}-m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="1" height="1"><path data-reveal="${i}" fill="none" stroke="#fff" stroke-linecap="round"/></mask>`).join('')}</defs>
        ${th.list.map(thread).join('')}
      </svg>
      <div class="cz__door" data-door aria-hidden="true"><i></i><span data-door-text></span></div>
    </section>
    ${ctx.next === false ? '' : `<section class="cz__next" aria-label="${esc(c.next)}"><p class="cz__next-note">${esc(c.nextNote)}</p><p class="cz__next-line">${esc(c.next)}</p></section>`}`;
    const q = (s) => host.querySelector(s), qa = (s) => [...host.querySelectorAll(s)];
    const pic = (i, layer, size) => q(`[data-bld="${i}"][data-layer="${layer}"][data-size="${size}"]`);
    el = {
      nav: q('[data-nav]'), stage: q('[data-stage]'), bg: q('[data-bg]'), copy: q('[data-copy]'), band: q('[data-band]'),
      bld: B.map((_, i) => ({ S: { full: pic(i, 'full', 'S'), cut: pic(i, 'cut', 'S') }, L: { full: pic(i, 'full', 'L'), cut: pic(i, 'cut', 'L') } })),
      bot: BOTS.map((r) => qa(`[data-bot="${r.id}"]`)), glow: q('[data-glow]'),
      device: q('[data-device]'), gt: q('[data-gt]'),
      threads: q('[data-threads]'), thread: qa('[data-thread]'), line: qa('[data-line]'), reveal: qa('[data-reveal]'), mask: qa('mask'),
      port: qa('[data-port]'), pring: qa('[data-pring]'), end: qa('[data-end]'), ring: qa('[data-ring]'), sigs: qa('[data-sigs]'), sig: qa('[data-sig]'), small: qa('[data-small]'),
      door: q('[data-door]'), doorText: q('[data-door-text]'),
      place: q('[data-place]'), placeText: q('[data-place-text]'), name: q('[data-name]'),
      marks: q('[data-marks]'), mark: qa('[data-mark]'), ctrl: q('[data-ctrl]'), arrows: qa('[data-step]'), logos: q('[data-logos]'),
    };
    // the marks, the tablet and its screen take their numbers from config.json, media.json and poses.json
    const M = CFG.marks, P = POSE, sh = MEDIA['tablet-shadow.webp'], cm = sh.canvas_margin;
    [['--mark-w', M.w], ['--mark-h', M.h], ['--mark-d', M.d], ['--mark-gap', M.gap], ['--mark-rest', M.rest]].forEach(([p, v]) => el.place.style.setProperty(p, v));
    [['--fw', P.frame[0]], ['--fh', P.frame[1]], ['--m', P.margin], ['--sw', P.screen[0]], ['--sh', P.screen[1]], ['--sr', P.screenRadius], ['--pose', P.css],
      ['--ratio', `${P.canvas[0]} / ${P.canvas[1]}`],
      ['--shx', `${f2(-cm / P.canvas[0] * 100)}%`], ['--shy', `${f2(-cm / P.canvas[1] * 100)}%`],
      ['--shw', `${f2((P.canvas[0] + 2 * cm) / P.canvas[0] * 100)}%`], ['--shh', `${f2((P.canvas[1] + 2 * cm) / P.canvas[1] * 100)}%`]].forEach(([p, v]) => el.device.style.setProperty(p, v));
    S.cur = -1;
  }

  /* ================================================================ where things are */
  function layout() {
    if (!el.stage) return;
    const W = el.stage.clientWidth;
    if (!W) return;
    const set = (n, o) => Object.assign(n.style, o);
    const flow = [el.copy, el.device, el.place, el.ctrl];
    const tb = MEDIA['tablet-frame.svg'].frame_box, lb = MEDIA['light-line.svg'].frame_box;
    let u, ox, H, low, tab, ts, side;
    if (mode === 'desk') {
      H = el.stage.clientHeight;
      u = Math.min(W / FRAME[0], H / FRAME[1]);
      if (typeof ctx.unit === 'function') u = Math.min(u, ctx.unit());   // v8 (23 Nov): the page's unit (10 % smaller, follows the browser's zoom) caps the scene
      ox = (W - FRAME[0] * u) / 2;
      low = H - FRAME[1] * u;                                        // the lower group moves down by what the stage is higher than the frame
      ts = u;
      host.style.setProperty('--u', `${u}px`); host.style.setProperty('--ox', `${ox}px`);
      const X = (x) => ox + x * u, YB = (y) => y * u + low;
      // The grid: the header, the copy, the marks and the arrows stand on the side margins of the page. The page is
      // the 1920 frame fitted to the width of the window, so the margin is 80 px at 1920 and gets smaller with a
      // smaller window, as everything on the homepage under the hero does. A window wider than 1920 holds the page as
      // a box in its middle; where the frame itself is drawn larger than one to one (a large 16 : 9 screen), the page
      // and its margins grow with it. On a window wider than the frame the scene stands in the middle and these parts
      // still keep to the edges of the page.
      const gr = CFG.grid || {}, base = gr.width || FRAME[0], g = Math.max(1, u), box = typeof ctx.unit === 'function' ? Math.min(W, base * ctx.unit()) : Math.min(W, base * g), sx = el.stage.getBoundingClientRect().left;   // v8: with the page's unit the page box is 1920 of its units
      side = (W - box) / 2 + (gr.margin == null ? 80 : gr.margin) * box / base;
      // the header is a fixed bar: its logo begins and its last button ends "pad" inside it, so the bar reaches that far into the margins
      if (el.nav) {
        el.nav.style.removeProperty('--u');                          // (the narrow layout may have set its own)
        set(el.nav, { left: px(sx + side - PLACE.nav.pad * u), width: px(W - 2 * side + 2 * PLACE.nav.pad * u) });
      }
      set(el.copy, { left: px(side), top: px(PLACE.copy * u) });
      // the scene keeps its place on the frame, which stands in the middle of a wider window
      set(el.device, { left: px(X(tb[0])), top: px(tb[1] * u), width: px(tb[2] * u), height: px(tb[3] * u) });
      tab = { x: X(tb[0]), y: tb[1] * u, kf: u };
      set(el.place, { left: px(side), top: px(YB(PLACE.pager.top)), height: px((PLACE.pager.bottom - PLACE.pager.top) * u) });
      set(el.ctrl, { right: px(side), bottom: px(H - YB(PLACE.pager.bottom)) });
      set(el.logos, { top: px(YB(PLACE.logos)) });
      const top = Math.max(0, YB(PLACE.band));
      set(el.band, { top: px(top), height: px(H - top), minHeight: '' });
    } else {
      // narrow: the scene is a block in the flow; the frame is fitted across it so that all six robots show
      u = W / NARROW.fit; ox = W / 2 - NARROW.mid * u;
      ts = Math.max(NARROW.small, Math.min(1, W / NARROW.full));
      host.style.setProperty('--u', `${u}px`); host.style.setProperty('--ox', '0px');
      host.style.setProperty('--t', `${ts}px`); host.style.setProperty('--stage', `${W}px`);   // --stage: the width of the stage, for the size of the headline
      flow.forEach((n) => set(n, { left: '', top: '', right: '', bottom: '', width: '', height: '' }));
      // the header: the style sheet places it on the narrow margins at 0.7 of its size. Where the bar shows all six
      // items (926 to 1075 px of screen) they need more room than there is at that size: there it gets as much
      // smaller as it takes (0.6 at least), so that "Book a demo" still ends on the margin
      const nb = NARROW.nav, pad = 2 * PLACE.nav.pad, room = W - 2 * el.copy.offsetLeft;
      let n = nb.unit;
      if (room + pad * n > nb.wide) {
        n = Math.min(nb.unit, room / (nb.need - pad));
        if (room + pad * n <= nb.wide) n = (nb.wide - 0.5 - room) / pad;   // (three pixels of screen width where the smaller bar would show one item again: there it keeps one item, half a pixel under that width)
      }
      if (el.nav) {
        set(el.nav, { left: '', width: '' });
        if (n < nb.unit) el.nav.style.setProperty('--u', `${n.toFixed(4)}px`); else el.nav.style.removeProperty('--u');
      }
      set(el.logos, { top: '' });
      // the scene block is at least as high as the part of the frame it shows; on a screen higher than the hero it takes
      // what is left (the style sheet lets its row grow), with more sky above the building and longer threads
      set(el.band, { top: '', height: '', minHeight: px((NARROW.bottom - NARROW.top) * u) });
      H = el.stage.clientHeight;
      low = el.band.offsetTop + el.band.offsetHeight - NARROW.bottom * u;
      tab = { x: el.device.offsetLeft, y: el.device.offsetTop, kf: el.device.offsetWidth / tb[2] };
      side = el.copy.offsetLeft;                                     // the margin of the narrow layout (24 px, from the style sheet)
    }
    tab.k = tab.kf * tb[2] / POSE.canvas[0];                         // screen pixels per pixel of the tablet's canvas
    G = { u, ox, W, H, low, tab, ts, side, X: (x) => ox + x * u, Y: (y) => y * u + low };
    // the notification at the door follows the size of the frame, but its label never gets smaller than 11 px
    el.door.style.setProperty('--d', `${Math.max(0.8, ts).toFixed(4)}px`);
    // the tablet: its plate and its screen are laid out at the size of the canvas and scaled; the light line keeps
    // its place beside the tablet
    el.gt.style.setProperty('--k', tab.k.toFixed(6));
    set(el.glow, { left: px(tab.x + (lb[0] - tb[0]) * tab.kf), top: px(tab.y + (lb[1] - tb[1]) * tab.kf), width: px(lb[2] * tab.kf), height: px(lb[3] * tab.kf) });
    // the background covers the stage; its horizon stays with the lower group. At 16 : 9 it is exactly the frame's box.
    const mb = MEDIA['background.webp'], bg = mb.frame_box, hz = bg[1] + (mb.horizon_row + 0.5) * bg[3] / mb.size[1];
    const cx = G.X(bg[0] + bg[2] / 2), cy = G.Y(hz), halfW = bg[2] / 2 * u, up = (hz - bg[1]) * u, down = (bg[1] + bg[3] - hz) * u;
    const k = Math.max(1, cx / halfW, (W - cx) / halfW, cy / up, (H - cy) / down);
    set(el.bg, { left: px(cx - halfW * k), top: px(cy - up * k), width: px(bg[2] * u * k), height: px(bg[3] * u * k) });
    // buildings: the large pictures have the size of the centre slot, the small ones the size of the side slot the
    // building is on, with their edges on whole device pixels: there they are drawn one to one and stay sharp.
    // render() moves and scales them from that box. The two layers of a size get the same box.
    const dpr = window.devicePixelRatio || 1, snap = (v) => Math.round(v * dpr) / dpr;
    const home = (b, d) => { const at = slot(b, d), x = snap(at.x), y = snap(at.y); return { at, x, y, w: snap(at.x + at.w) - x, h: snap(at.y + at.h) - y }; };
    B.forEach((b, i) => {
      b._home = { L: home(b, 0), left: home(b, -1), right: home(b, 1), S: null };
      ['full', 'cut'].forEach((layer) => set(el.bld[i].L[layer], { width: px(b._home.L.w), height: px(b._home.L.h) }));
    });
    // robots: both pictures of a robot get exactly the same box
    BOTS.forEach((r, i) => {
      const bx = r._box, o = { left: px(G.X(bx[0])), top: px(G.Y(bx[1])), width: px(bx[2] * u), height: px(bx[3] * u) };
      el.bot[i].forEach((im) => set(im, o));
      r._top = [G.X(bx[0] + r.top[0] * bx[2]), G.Y(bx[1] + r.top[1] * bx[3])];
    });
    render();
    lines();
    header();
  }

  function tone() {
    if (!el.nav || mode !== 'desk' || !document.querySelector('[data-nav-dark]')) { if (el.nav && S.tone) { S.tone = false; el.nav.removeAttribute('tone'); } return; }
    const r = el.nav.getBoundingClientRect(), u = G ? G.u : 1, y = (PLACE.nav.y + PLACE.nav.h / 2) * u;   // where the bar rests (it may be sliding in)
    let dark = 0;
    for (const f of [0.08, 0.45, 0.88]) {
      const stack = document.elementsFromPoint(r.left + r.width * f, y);
      const under = stack.find((e) => e !== el.nav && !el.nav.contains(e) && !e.closest('.rail, .ck'));
      if (under && under.closest('[data-nav-dark]')) dark++;
    }
    const on = dark >= 2;
    if (on !== !!S.tone) { S.tone = on; if (on) el.nav.setAttribute('tone', 'dark'); else el.nav.removeAttribute('tone'); }
  }

  // The header stays in place while the stage lies under it. Once the stage has scrolled away from under it, it steps
  // back, so it never lies over the next block; it returns with the stage.
  function header() {
    if (!el.nav || !el.stage || !G) return;
    if (ctx.header === 'page') {
      // the header of a whole page (home/): over the hero it is bare; further down it lies on its glass plate, steps
      // back while the page moves down and returns as soon as it moves up
      const y = window.scrollY || 0, down = y > (S.lastY || 0) + 2, up = y < (S.lastY || 0) - 2, past = mode === 'desk' && el.stage.getBoundingClientRect().bottom < (PLACE.nav.y + PLACE.nav.h) * G.u;
      S.lastY = y;
      const plate = y > 8, away = past ? (down ? true : up ? false : !!S.away) : false;
      if (plate !== S.plate) { S.plate = plate; if (plate) el.nav.setAttribute('plate', 'glass'); else el.nav.removeAttribute('plate'); }
      // v8 (23 Nov, Pavel): over a dark block of the page ([data-nav-dark]) the header turns white. Three points along
      // the middle of the bar (the logo, the items, the tools); two of them over dark is enough.
      tone();
      if (el.nav.opened) return;                                     // an open panel keeps the header
      if (away !== S.away) { S.away = away; el.nav.classList.toggle('is-away', away); el.nav.inert = away; }
      return;
    }
    const away = mode === 'desk' && el.stage.getBoundingClientRect().bottom < (PLACE.nav.y + PLACE.nav.h) * G.u;
    if (away === S.away) return;
    S.away = away;
    el.nav.classList.toggle('is-away', away);
    el.nav.inert = away;
    if (away && typeof el.nav.close === 'function') el.nav.close();
  }

  /* ================================================================ the ring of buildings
     A building at ring distance d from the focus (0: in focus, +1: the neighbour on the right, −1: on the left) is
     placed between the slots: its scale, the height of its ground line and the x of its middle change evenly from
     the centre slot to the side slot. Past a side slot it keeps moving outward and fades, which is how the third
     building goes round behind the edge of the screen.
     The centre slot is a place on the frame. A side slot is a place at the edge of the stage: "hide" of the width of
     the building itself (the solid part of its cut-out) lies past that edge, on any window and for any building
     ("over" adds frame pixels to that).
     With k = 1 in the centre and 0 at a side, the opacity of each layer changes evenly with k between the two looks
     of config.json. */
  const index = () => mod(Math.round(S.target), N);

  // the box of building b on the stage at ring distance d, and k: how much it is in focus (1 in the centre, 0 at a side)
  function slot(b, d) {
    const sl = CFG.carousel.slots, a = Math.abs(d), t = clamp(a), side = d < 0 ? sl.left : sl.right, k = 1 - t, f = b.focus || {};
    const s = mix(sl.centre.scale, side.scale, t) * b.scale * mix(1, f.scale || 1, k) * G.u;        // px per picture pixel
    // the middle of the picture when the building rests in the side slot: its body reaches "over" past the edge of the stage
    const ss = side.scale * b.scale * G.u, body = b._body, over = (side.over || 0) * G.u + (side.hide || 0) * body[2] * ss;
    const rest = (d < 0 ? -over - body[0] * ss : G.W + over - (body[0] + body[2]) * ss) + b.size[0] * ss / 2;
    return { k, a, w: b.size[0] * s, h: b.size[1] * s,
      x: mix(G.X(sl.centre.x), rest, a) + (f.dx || 0) * k * G.u - b.size[0] * s / 2,                 // past a side slot it keeps moving outward
      y: G.Y(mix(sl.centre.horizon, side.horizon, t) + (f.dy || 0) * k) - b.horizon * s };
  }

  function render() {
    if (!G) return;
    const lk = CFG.carousel.looks;
    B.forEach((b, i) => {
      const d = mod(i - S.pos + N / 2, N) - N / 2, r = slot(b, d);  // d: −N/2 … N/2
      const edge = N > 2 ? clamp((N / 2 - r.a) / 0.3) : 1;         // the picture that changes sides does so unseen
      const large = clamp(r.k / (lk.sharp || 0.25));               // the share of the large pictures
      // the small pictures are laid out for the side the building is on. They change over while they are not seen:
      // in the centre (only the large ones show there) or behind the edge of the screen.
      const side = d < 0 ? b._home.left : b._home.right;
      if (b._home.S !== side) {
        b._home.S = side;
        ['full', 'cut'].forEach((layer) => { const st = el.bld[i].S[layer].style; st.width = px(side.w); st.height = px(side.h); });
      }
      ['full', 'cut'].forEach((layer) => {
        // the large picture lies over the small one: together they show exactly the opacity of the look
        const want = mix(lk.side[layer], lk.focus[layer], r.k) * edge * S.fade, aL = want * large, aS = aL >= 1 ? 0 : (want - aL) / (1 - aL);
        [['L', aL], ['S', aS]].forEach(([size, alpha]) => {
          // a picture is moved and scaled from its own slot, where it lies on whole pixels: it arrives there exactly,
          // without a last small step
          const node = el.bld[i][size][layer], h = b._home[size];
          node.style.transform = `translate3d(${(h.x + r.x - h.at.x).toFixed(3)}px, ${(h.y + r.y - h.at.y).toFixed(3)}px, 0) scale(${(r.w / h.at.w).toFixed(5)}, ${(r.h / h.at.h).toFixed(5)})`;
          node.style.opacity = alpha.toFixed(3);
        });
      });
    });
  }

  // The building in focus is named on the left, under the line "Fleet Solutions for:", and marked beside its name.
  // Line and name are the one live region of the carousel: a change made by the visitor is said politely; an
  // automatic change is not said at all, so the page does not talk every few seconds (carousel.announce in
  // config.json: "visitor", or "all" to say every change).
  function current(i, by, instant) {
    const { gsap } = window, b = B[i], same = i === S.cur;
    S.cur = i;
    el.stage.dataset.focus = b.id;
    el.bld.forEach((n, k) => n.L.cut.setAttribute('aria-hidden', k === i ? 'false' : 'true'));
    el.mark.forEach((n, k) => { if (k === i) n.setAttribute('aria-current', 'true'); else n.removeAttribute('aria-current'); });
    if (same && !instant) return;
    const quiet = instant || (by === 'auto' && CFG.carousel.announce !== 'all');
    el.placeText.setAttribute('aria-live', quiet ? 'off' : 'polite');                  // set before the text changes, so it is in force when it does
    el.name.textContent = b.name;                                    // (not shown: the line a screen reader gets)
  }

  // d steps round the ring (1: the next building, −1: the one before): one eased move; with reduced motion a short fade.
  // The thread to the door lets go of its building when the move begins and finds the door of the new one when it ends.
  function go(d, by) {
    const { gsap } = window;
    S.by = by || 'auto';
    if (d) {
      S.target = Math.round(S.target) + d;
      if (S.tween) S.tween.kill();
      doorOff();
      if (reduced) {
        S.tween = gsap.timeline({ onComplete: () => { S.tween = null; render(); } })
          .to(S, { fade: 0, duration: T.fade * 0.6, ease: 'power1.in', onUpdate: render })
          .add(() => { S.pos = S.target = mod(S.target, N); render(); doorOn(); })
          .to(S, { fade: 1, duration: T.fade, ease: 'power1.out', onUpdate: render });
      } else {
        S.fade = 1;
        S.tween = gsap.to(S, { pos: S.target, duration: T.move * (1 + 0.3 * (Math.abs(d) - 1)), ease: T.ease, onUpdate: render, onComplete: () => { S.pos = S.target = mod(S.target, N); S.tween = null; render(); doorOn(); arm(); } });
      }
      current(index(), S.by);
    }
    arm(true);
  }
  // a mark brings its building into focus by the shortest way round the ring
  const goTo = (i, by) => go(mod(i - index() + N / 2, N) - N / 2, by);

  // the automatic move: only while the hero is on screen, the tab is open, the pointer is not over the band and no
  // panel of the header is open. A countdown that is running goes on; a move starts a fresh one. An automatic step
  // never overtakes a move that is still on its way (a machine too slow for it): the end of that move starts the
  // next countdown.
  function arm(fresh) {
    const ok = !(reduced || !shown || !inView || document.hidden || S.hover || S.focus || S.menu || !(T.auto > 0));
    if (S.timer && ok && !fresh) return;
    clearTimeout(S.timer); S.timer = 0;
    if (ok) S.timer = setTimeout(() => { S.timer = 0; if (!(S.tween && S.tween.isActive())) go(1, 'auto'); }, T.auto * 1000);
  }

  /* ================================================================ signal threads
     Drawn for wherever the tablet, the robots and the door stand: on the 16 : 9 frame the six threads to the robots
     follow the rule of Signal threads v1 (hero/assets/signal-threads/), on a higher window or on a narrow screen the
     same rule gives longer or shorter ones.
     A thread starts at a ball on the edge line of the plate and ends at a ball above its robot (the last thread: at a
     ball in the door of the building in focus). It is one cubic curve: it leaves at a right angle to the edge and
     arrives straight down. Its line is dashed (round caps), starts and stops a little before the balls and holds a
     whole number of dashes.
     What moves, both ways: one signal (a ball with a small one in front of it) is on a thread at a time. It travels
     down, fades into the ball at the far end, which answers with a ring; after a wait the answer travels up and the
     ball on the plate rings; after another wait the next one sets off. The dashes drift with the signal and turn
     round softly during the waits. Everything is a function of one clock (TH.t), so a still at any second can be held.
     Nothing runs while the hero is off screen, in a hidden tab or with reduced motion. */
  const cubic = (p, t) => {
    const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
    return [a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0], a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1]];
  };
  // the piece of a cubic between two parameters, as a cubic
  function piece(p, t0, t1) {
    const cut = (q, t) => {
      const l = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const a = l(q[0], q[1]), b = l(q[1], q[2]), c = l(q[2], q[3]), d = l(a, b), e = l(b, c), f = l(d, e);
      return [[q[0], a, d, f], [f, e, c, q[3]]];
    };
    const left = cut(p, t1)[0];
    return t0 > 0 ? cut(left, t0 / t1)[1] : left;
  }
  // a point of the plate (pixels of its own plane, from its top left corner) on the stage
  function platePoint(x, y) {
    const P = POSE, dx = x - P.frame[0] / 2, dy = y - P.frame[1] / 2, t = G.tab;
    return [t.x + (P.canvas[0] / 2 + P.m[0] * dx + P.m[2] * dy) * t.k, t.y + (P.canvas[1] / 2 + P.m[1] * dx + P.m[3] * dy) * t.k];
  }
  // the x on the edge line along the bottom of the plate (its own plane) that stands at stage x
  function plateX(x) {
    const P = POSE, t = G.tab, dy = P.frame[1] / 2 - P.edge / 2;
    const dx = ((x - t.x) / t.k - P.canvas[0] / 2 - P.m[2] * dy) / P.m[0];
    return Math.min(P.frame[0] - P.radius - 40, Math.max(P.radius + 40, dx + P.frame[0] / 2));
  }
  // the place at distance d along thread g (pixels from its start)
  function along(g, d, out) {
    const f = Math.min(1, Math.max(0, d / g.len)) * LUT, j = Math.min(LUT - 1, Math.floor(f)), w = f - j, t = g.lut;
    out[0] = t[2 * j] + (t[2 * j + 2] - t[2 * j]) * w; out[1] = t[2 * j + 1] + (t[2 * j + 3] - t[2 * j + 1]) * w;
    return out;
  }

  function lines() {
    if (!G || !el.threads) return;
    const th = CFG.threads, P = POSE, u = G.u, ts = G.ts, inset = P.edge / 2, rr = P.radius - inset;
    if (TH.state === 'drawing' && TH.tl) TH.tl.progress(1);        // a resize while the threads draw in: they are simply there
    el.mask.forEach((m) => { m.setAttribute('width', G.W); m.setAttribute('height', G.H); });
    TH.geo = th.list.map((item, i) => {
      // on a narrow screen a thread may have its own port and handles (config.json, "narrow")
      let c = mode === 'narrow' && item.narrow ? { ...item, corner: null, ...item.narrow } : item, e, wait = c.wait || [th.wait.robot, th.wait.tablet], endDia = th.balls.end;
      if (item.door) {
        // the thread to the door of the building in focus: it ends right at the door; on a narrow screen it leaves the
        // plate straight above it
        const b = B[TH.door.i], d = b && b.door, h = b && b._home && b._home.L;
        el.thread[i].style.display = d && h ? '' : 'none';
        if (!d || !h) return null;
        e = [h.x + d.at[0] / b.size[0] * h.w, h.y + d.at[1] / b.size[1] * h.h];
        c = { ...item, k: d.k || item.k, port: mode === 'narrow' || d.port == null ? plateX(e[0]) : d.port };
        wait = [th.door.open, th.wait.tablet]; endDia = th.door.end;
      } else {
        const bot = BOTS.find((r) => r.id === c.robot);
        e = [bot._top[0] + (c.dx || 0) * u, bot._top[1] - th.above * u];
      }
      // where it leaves the plate, and in which direction
      let s, out = [0, 1];
      if (c.corner != null) {
        const a = c.corner * Math.PI / 180;
        s = platePoint(P.radius - rr * Math.cos(a), P.frame[1] - P.radius + rr * Math.sin(a));
        const tx = P.m[0] * Math.sin(a) + P.m[2] * Math.cos(a), ty = P.m[1] * Math.sin(a) + P.m[3] * Math.cos(a), n = Math.hypot(tx, ty);
        out = [-ty / n, tx / n];
        if (out[1] < 0) out = [-out[0], -out[1]];
      } else s = platePoint(c.port, P.frame[1] - inset);
      const drop = e[1] - s[1], reach = c.corner != null ? Math.hypot(e[0] - s[0], e[1] - s[1]) : drop;
      const p = [s, [s[0] + out[0] * c.k[0] * reach, s[1] + out[1] * c.k[0] * reach], [e[0], e[1] - c.k[1] * drop], e];
      // even steps along the curve
      const fine = 4 * LUT, raw = new Float32Array(2 * (fine + 1)), cum = new Float32Array(fine + 1);
      for (let j = 0; j <= fine; j++) {
        const q = cubic(p, j / fine);
        raw[2 * j] = q[0]; raw[2 * j + 1] = q[1];
        if (j) cum[j] = cum[j - 1] + Math.hypot(q[0] - raw[2 * j - 2], q[1] - raw[2 * j - 1]);
      }
      const len = cum[fine], tAt = (d) => { let j = 1; while (j < fine && cum[j] < d) j++; return (j - 1 + (d - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1)) / fine; };
      const lut = new Float32Array(2 * (LUT + 1));
      for (let j = 0; j <= LUT; j++) { const q = cubic(p, tAt(len * j / LUT)); lut[2 * j] = q[0]; lut[2 * j + 1] = q[1]; }
      // the dashed part: from just after the ball on the tablet to just before the ball at the far end, in whole dashes
      const d0 = (th.balls.port / 2 + th.clear) * ts, d1 = len - (endDia / 2 + th.clear) * ts, dash = th.line.dash * ts;
      const count = Math.max(2, Math.round((d1 - d0 + th.line.gap * ts) / (dash + th.line.gap * ts))), gap = Math.max(0.5, (d1 - d0 - count * dash) / (count - 1));
      const part = piece(p, tAt(d0), tAt(d1));
      const d = `M${f2(part[0][0])} ${f2(part[0][1])}C${part.slice(1).map((q) => `${f2(q[0])} ${f2(q[1])}`).join(' ')}`;
      const line = el.line[i];
      line.setAttribute('d', d);
      line.style.strokeWidth = px(Math.min(th.line.width, th.line.width * ts));   // v7: never thicker than 1.5 px (2 px on a 2560 screen in v6)
      line.style.strokeDasharray = `${f2(dash)} ${f2(gap)}`;
      if (el.reveal[i].isConnected) { el.reveal[i].setAttribute('d', d); el.reveal[i].style.strokeWidth = px((th.line.width + 6) * ts); }
      const put = (node, at, dia) => { node.setAttribute('cx', f2(at[0])); node.setAttribute('cy', f2(at[1])); node.setAttribute('r', f2(dia / 2 * ts)); };
      put(el.port[i], s, th.balls.port); put(el.end[i], e, endDia);
      [[el.ring[i], e], [el.pring[i], s]].forEach(([ring, at]) => { ring.setAttribute('cx', f2(at[0])); ring.setAttribute('cy', f2(at[1])); ring.style.strokeWidth = px(Math.min(th.line.width, th.line.width * ts)); });
      el.sig[i].setAttribute('r', f2(th.balls.signal / 2 * ts));
      el.small[i].setAttribute('r', f2(th.balls.small / 2 * ts));
      // its timetable: T seconds down, wr at the far end, T up, wt at the tablet; tau0 is where in it the clock starts
      const v = th.speed * ts, T1 = len / v, sg = c.signal || [0.5, 'down'];
      const tau0 = item.door ? Math.max(0, T1 - th.door.lead) : (sg[1] === 'up' ? T1 + wait[0] + (1 - sg[0]) * T1 : sg[0] * T1);
      return { len, lut, s, e, period: dash + gap, lineLen: d1 - d0, v, T: T1, wr: wait[0], wt: wait[1], P: 2 * T1 + wait[0] + wait[1], tau0,
        endR: endDia / 2 * ts, portR: th.balls.port / 2 * ts, door: !!item.door, ring: null, pring: null };
    });
    doorPlace();
    paint();
  }

  // Where the signal of thread g is at second t of its clock: tau is the place in its timetable, d the distance of
  // the ball from the tablet (−1 while it waits at an end), dir the way it travels, off the drift of the dashes
  // (seconds of flow towards the far end: it grows on the way down, falls on the way up, and turns softly in between)
  const PH = { tau: 0, d: -1, dir: 0, off: 0, a: 0, b: 0, c: 0 };
  function phase(g, t) {
    const tau = mod(t + g.tau0, g.P), a = g.T, b = a + g.wr, c = b + g.T;
    PH.tau = tau; PH.a = a; PH.b = b; PH.c = c;
    if (tau < a) { PH.d = tau * g.v; PH.dir = 1; PH.off = tau; }
    else if (tau < b) { PH.d = -1; PH.dir = 0; PH.off = a + g.wr / Math.PI * Math.sin(Math.PI * (tau - a) / g.wr); }
    else if (tau < c) { PH.d = g.len - (tau - b) * g.v; PH.dir = -1; PH.off = a - (tau - b); }
    else { PH.d = -1; PH.dir = 0; PH.off = -g.wt / Math.PI * Math.sin(Math.PI * (tau - c) / g.wt); }
    return PH;
  }
  // how many signals have reached the far end (at: 'a') or the tablet (at: 'c') of thread g between second 0 and t
  const arrivals = (g, t, at) => { const x = at === 'a' ? g.T : 2 * g.T + g.wr, n = (s) => Math.floor((s + g.tau0 - x) / g.P) + 1; return Math.max(0, n(t) - n(0)); };

  // everything that depends on the threads' clock
  function paint() {
    if (!G) return;
    const th = CFG.threads, ts = G.ts, q = [0, 0], fade = th.fade * ts, ahead = th.smallAhead * ts, pl = th.pulse.length;
    const show = (node, g, d) => {
      if (d < 0 || d > g.len) { node.style.opacity = 0; return; }
      along(g, d, q);
      node.setAttribute('cx', f1(q[0])); node.setAttribute('cy', f1(q[1]));
      node.style.opacity = Math.min(1, d / fade, (g.len - d) / fade).toFixed(2);
    };
    // a ball answers a signal that has arrived: a ring opens and fades, the ball swells and settles
    const ring = (node, ball, g, key, r0, grow, swell, p) => {
      if (p >= 0 && p < 1) {
        const k = 1 - (1 - p) * (1 - p);
        node.setAttribute('r', f2(r0 * mix(1, grow, k))); node.style.opacity = (0.9 * (1 - p)).toFixed(2);
        ball.setAttribute('r', f2(r0 * mix(swell, 1, k)));
        g[key] = true;
      } else if (g[key] !== false) { node.style.opacity = 0; ball.setAttribute('r', f2(r0)); g[key] = false; }
    };
    TH.geo.forEach((g, i) => {
      if (!g) return;
      const ph = phase(g, g.door ? TH.t - TH.door.t0 : TH.t);
      el.line[i].style.strokeDashoffset = th.flow ? f2(-mod(ph.off * th.flow * ts, g.period)) : '0';
      if (ph.d < 0) { el.sig[i].style.opacity = 0; el.small[i].style.opacity = 0; }
      else { show(el.sig[i], g, ph.d); show(el.small[i], g, ph.d + ph.dir * ahead); }
      ring(el.ring[i], el.end[i], g, 'ring', g.endR, th.pulse.grow, 1.5, ph.tau >= ph.a ? (ph.tau - ph.a) / pl : -1);
      ring(el.pring[i], el.port[i], g, 'pring', g.portR, th.pulse.growPort || 2.2, 1.25, ph.tau >= ph.c ? (ph.tau - ph.c) / pl : -1);
      if (g.door) {
        el.thread[i].style.opacity = TH.door.a.toFixed(3);
        note(ph.tau - ph.a, ph.tau - ph.b);
      }
    });
  }

  /* ---------------------------------------------------------------- the door
     The small notification beside the door of the building in focus. x1 is the time since the signal reached the
     door, x2 the time since the answer left it: it says "Door opens" for a moment from the first, "Door closes" for
     a moment from the second. It comes in with a small rise and goes out upwards. */
  function note(x1, x2) {
    const D = CFG.threads.door, n = el.door, life = D.show;
    if (!n) return;
    const closes = x2 >= 0 && x2 < life, opens = !closes && x1 >= 0 && x1 < life, kind = reduced ? '' : closes ? 'closes' : opens ? 'opens' : '';
    if (kind !== TH.door.kind) {
      TH.door.kind = kind;
      if (kind) { el.doorText.textContent = CFG.copy.door[kind]; n.dataset.kind = kind; }
    }
    if (!kind) { if (TH.door.vis) { n.style.opacity = 0; n.style.visibility = 'hidden'; TH.door.vis = false; } return; }   // hidden, so its blur costs nothing while it is away
    const x = closes ? x2 : x1, i = clamp(x / D.in), o = clamp((life - x) / D.out), e = 1 - (1 - i) * (1 - i) * (1 - i), rise = D.rise * G.ts;
    n.style.opacity = (e * o * TH.door.a).toFixed(3);
    n.style.transform = `translate3d(0, ${((1 - e) * rise - (1 - o) * rise * 0.5).toFixed(2)}px, 0) scale(${mix(0.96, 1, e).toFixed(4)})`;
    if (!TH.door.vis) { n.style.visibility = 'visible'; TH.door.vis = true; }
  }
  // where the notification stands: beside the end of the thread to the door, on the side the building's "door.note" names
  function doorPlace() {
    const n = el.door, g = TH.geo.find((x) => x && x.door), b = B[TH.door.i], d = b && b.door;
    if (!n) return;
    if (!g || !d) { n.style.display = 'none'; return; }
    const at = d.note || {}, side = at.side === 'left' ? 'left' : 'right', ts = G.ts;
    n.style.display = '';
    n.dataset.side = side;
    n.style.left = px(g.e[0] + (side === 'left' ? -1 : 1) * (at.dx == null ? 18 : at.dx) * ts);
    n.style.top = px(g.e[1] + (at.dy || 0) * ts);
  }
  const doorPaint = () => { if (!TH.ticking) paint(); };
  // the ring starts to move: the thread and the notification let go
  function doorOff() {
    const { gsap } = window;
    gsap.killTweensOf(TH.door);
    gsap.to(TH.door, { a: 0, duration: 0.15, ease: 'power1.in', onUpdate: doorPaint });
  }
  // the ring has arrived (now: at once, for stills): the thread finds the door of the building in focus and its
  // timetable starts again, with the signal a moment away from the door
  function doorOn(now) {
    const { gsap } = window;
    gsap.killTweensOf(TH.door);
    Object.assign(TH.door, { i: index(), t0: TH.t, kind: '', a: now ? 1 : 0 });
    lines();
    if (!now) gsap.to(TH.door, { a: 1, duration: 0.35, ease: 'power1.out', onUpdate: doorPaint });
  }

  function tick() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - TH.last) / 1000));
    TH.last = now;
    TH.t += dt;
    paint();
  }

  // start or stop the clock of the threads: it runs only while the threads are on, the hero is on screen and the tab
  // is open. Stopped, the picture stays as it is.
  function pump() {
    const { gsap } = window, run = TH.state === 'on' && !reduced && !TH.held && shown && inView && !document.hidden;
    if (run === TH.ticking || !gsap) return;
    TH.ticking = run;
    if (run) { TH.last = performance.now(); gsap.ticker.add(tick); } else gsap.ticker.remove(tick);
  }

  // the threads appear once the pictures are in: with motion they draw in from the tablet, one after the other
  function threads() {
    if (TH.state !== 'wait' || !TH.ready || !G || !el.threads) return;
    const { gsap } = window, th = CFG.threads;
    const done = () => {
      el.line.forEach((p) => p.removeAttribute('mask'));
      el.mask.forEach((m) => m.remove());
      el.threads.dataset.state = TH.state = 'on'; TH.tl = null;
      pump();
    };
    if (reduced) { done(); return; }
    if (!shown || !inView || document.hidden) return;            // they draw in when the hero is looked at
    el.threads.dataset.state = TH.state = 'drawing';
    TH.tl = gsap.timeline({ onComplete: done });
    TH.geo.forEach((g, i) => {
      if (!g) return;
      const at = i * th.draw.stagger, m = el.reveal[i], n = g.lineLen + 8;
      m.style.strokeDasharray = `${f1(n)} ${f1(n + 40)}`; m.style.strokeDashoffset = f1(n);
      TH.tl.fromTo(el.port[i], { opacity: 0 }, { opacity: 1, duration: 0.2, ease: 'power1.out' }, at)
        .to(m, { strokeDashoffset: 0, duration: th.draw.length, ease: 'power2.inOut' }, at)
        .fromTo(el.end[i], { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' }, at + th.draw.length - 0.15)
        .fromTo(el.sigs[i], { opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' }, at + th.draw.length * 0.6);
    });
  }

  /* ================================================================ setup */
  function setup(c) {
    const { gsap } = window;
    reduced = !!c.conditions.reduce;
    S.pos = S.target = Math.max(0, B.findIndex((b) => b.id === CFG.carousel.start)); S.fade = 1;
    G = null;
    build(c.conditions.desk ? 'desk' : 'narrow', S.pos);              // the start building is named and marked in the first markup
    S.hover = S.focus = S.menu = S.away = false; S.by = '';
    Object.assign(TH, { state: 'wait', ready: false, tl: null, geo: [], t: 0, last: 0, ticking: false, held: false, door: { i: S.pos, t0: 0, a: 1, kind: '', vis: false } });
    el.threads.dataset.state = 'wait';
    current(index(), '', true);

    const off = [], on = (node, type, fn, opt) => { node.addEventListener(type, fn, opt); off.push(() => node.removeEventListener(type, fn, opt)); };
    let alive = true;
    const ro = new ResizeObserver(() => layout());
    ro.observe(el.stage);
    const io = new IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; arm(); threads(); pump(); });
    io.observe(el.stage);
    // the threads wait for the pictures
    const imgs = [el.bg, ...el.bld.flatMap((b) => [b.L.full, b.L.cut, b.S.full, b.S.cut]), ...el.bot.flat()];
    Promise.all(imgs.map((im) => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}))).then(() => { if (!alive) return; TH.ready = true; threads(); });
    // the header: while one of its panels is open the ring waits
    on(host, 'olv-nav', (e) => { S.menu = !!(e.detail && e.detail.open); arm(); });

    // arrows, marks, keys
    el.arrows.forEach((b) => on(b, 'click', () => go(+b.dataset.step, 'button')));
    el.mark.forEach((b) => on(b, 'click', () => goTo(+b.dataset.mark, 'mark')));
    on(el.stage, 'keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') { go(1, 'key'); e.preventDefault(); } else if (e.key === 'ArrowLeft') { go(-1, 'key'); e.preventDefault(); }
    });
    on(el.stage, 'focusin', (e) => { S.focus = e.target !== el.stage; arm(); });        // a focused button holds the ring still
    on(el.stage, 'focusout', () => { S.focus = false; arm(); });
    // the pointer over the lower part of the stage (the scene, the row, the logo strip) holds it still
    const over = (e) => (e.pointerType === 'mouse' || !e.pointerType);
    [el.band, el.place, el.ctrl, el.logos].forEach((n) => {
      on(n, 'pointerenter', (e) => { if (over(e)) { S.hover = true; arm(); } });
      on(n, 'pointerleave', (e) => { if (over(e)) { S.hover = false; arm(); } });
    });
    // swipe
    let drag = null;
    on(el.band, 'pointerdown', (e) => { if (e.isPrimary && e.button === 0) drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
    on(window, 'pointerup', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag = null;
      if (Math.abs(dx) >= T.swipe && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1, 'swipe');
    });
    on(window, 'pointercancel', () => { drag = null; });
    // trackpad: a sideways gesture is one step; an up-down gesture stays the page scroll
    let acc = 0, lock = 0, last = 0;
    on(el.band, 'wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const now = performance.now();
      if (now - last > 220) acc = 0;
      last = now;
      if (now < lock) { lock = Math.max(lock, now + 160); return; }               // the tail of the same gesture
      acc += e.deltaX;
      if (Math.abs(acc) >= 60) { go(acc > 0 ? 1 : -1, 'wheel'); acc = 0; lock = now + T.move * 1000; }
    }, { passive: false });
    on(document, 'visibilitychange', () => { arm(); threads(); pump(); });

    // the header follows the stage (see header())
    on(window, 'scroll', header, { passive: true });
    // The stage never scrolls inside itself: the style sheet cuts it with "overflow: clip". In a browser that does
    // not know "clip" the box can still be scrolled by a script or by the browser; such a scroll is taken back.
    on(el.stage, 'scroll', () => { if (el.stage.scrollTop || el.stage.scrollLeft) el.stage.scrollTo(0, 0); }, { passive: true });

    layout();
    arm(); threads();
    return () => {                                                // matchMedia: leave this setup clean
      alive = false;
      clearTimeout(S.timer); S.timer = 0;
      [S.tween, TH.tl].forEach((t) => { if (t) t.kill(); });
      S.tween = TH.tl = null;
      gsap.ticker.remove(tick); TH.ticking = false;
      gsap.killTweensOf([TH.door]);
      off.forEach((f) => f()); ro.disconnect(); io.disconnect();
      G = null; el = {};
      host.innerHTML = '';
    };
  }

  async function mount(h, c) {
    host = h; ctx = c || {};
    const json = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); });
    CFG = await json(`${HERE}config.json${REV}`);
    MDIR = new URL(CFG.media || 'media/', HERE).href;               // the pictures: this version's own folder, or the one config.json names
    const media = await json(`${MDIR}media.json${REV}`);
    MEDIA = media.files;
    T = CFG.timing; B = CFG.buildings; N = B.length;
    // the body of a building: the solid part of its cut-out, in picture pixels (left, top, width, height)
    B.forEach((b) => { b._body = (MEDIA[b.cut] && MEDIA[b.cut].body) || [0, 0, b.size[0], b.size[1]]; });
    // the robots of the row that have both pictures: their box on the frame and the size of the pictures
    BOTS = CFG.robots.row.map((r) => { const m = MEDIA[`robot-${r.id}-cut.webp`]; return m && MEDIA[`robot-${r.id}-full.webp`] ? { ...r, top: r.top || [0.5, 0.25], _box: m.frame_box, _size: m.size } : null; }).filter(Boolean);
    // a thread needs its robot; the thread to the door needs a building with a door
    CFG.threads.list = CFG.threads.list.filter((t) => (t.door ? B.some((b) => b.door) : BOTS.some((r) => r.id === t.robot)));
    // the interface: v7 always takes interface v5 (its own tag, so the Hero Lab's v4 does not stand in for it)
    const uiTag = 'olv-fleet-ui-6';                                           // v8: interface v6
    const uiScript = customElements.get(uiTag) ? null : `${HERE}../../interface/v6/olv-fleet-ui.js?r=1`;
    const wait = [
      // the glass tablet: its sizes and its projection (a parallel one: a 2D matrix)
      json(new URL(CFG.tablet.poses, HERE).href + REV).then((p) => {
        POSE = { frame: p.frame.size, radius: p.frame.radius, margin: p.frame.margin, edge: p.frame.edge, screen: p.screen.size, screenRadius: p.screen.radius,
          canvas: p.canvas.size, css: p.pose.css, m: p.pose.matrix };
      }),
      window.gsap ? Promise.resolve() : script(`${LIB}vendor/gsap/gsap.min.js`),
      ctx.header === false ? Promise.resolve() : part('olv-nav', `${LIB}olv-nav.js`).then(() => part('olv-nav-2', `${LIB}olv-nav-2.js?r=1`)).then(() => part('olv-nav-3', `${LIB}olv-nav-3.js?r=1`)).then(() => part('olv-nav-4', `${LIB}olv-nav-4.js?r=1`)).then(() => part('olv-nav-5', `${LIB}olv-nav-5.js?r=1`)).then(() => part('olv-nav-6', `${LIB}olv-nav-6.js?r=3`)),
      part('olv-logos', `${LIB}olv-logos.js?r=2`),
    ];
    if (uiScript) wait.push(script(uiScript).catch((e) => console.warn(e)));
    await Promise.all(wait);
    mm = window.gsap.matchMedia();
    mm.add({ desk: '(min-width: 1024px) and (orientation: landscape)', narrow: '(max-width: 1023.98px), (orientation: portrait)', reduce: '(prefers-reduced-motion: reduce)' }, setup);
  }
  function show() {
    shown = true;
    layout();
    if (el.stage) { const r = el.stage.getBoundingClientRect(); inView = r.bottom > 0 && r.top < innerHeight; }   // the observer reports a little later
    arm(); threads(); pump();
  }
  function hide() { shown = false; clearTimeout(S.timer); S.timer = 0; pump(); }

  // For the checks and for stills: step(±1) is one move, to(n) brings building n into focus as its mark does,
  // seek(1.5) holds the ring between two buildings (0 is the first building of config.json; the automatic move stops
  // until the next step; on a whole number the thread to the door stands at that building's door), threads(2.5) holds
  // the threads at that second of their clock (the door's timetable then starts at second 0) and threads() lets them
  // run again, state() tells where things are.
  function seek(pos) {
    if (S.tween) { S.tween.kill(); S.tween = null; }
    clearTimeout(S.timer); S.timer = 0;
    S.pos = +pos || 0; S.target = Math.round(S.pos); S.fade = 1;
    render();
    current(index(), 'api', true);
    if (Math.abs(S.pos - Math.round(S.pos)) < 1e-6) doorOn(true);
    else { window.gsap.killTweensOf(TH.door); TH.door.a = 0; paint(); }
  }
  function hold(t) {
    if (t == null) { TH.held = false; pump(); return; }
    if (TH.state === 'drawing' && TH.tl) TH.tl.progress(1);
    TH.held = true; pump();
    TH.t = Math.max(0, +t || 0); TH.door.t0 = 0;
    paint();
  }
  (window.OlvConcept = window.OlvConcept || {}).zero = {
    mount, show, hide, seek, step: (d) => go(d < 0 ? -1 : 1, 'api'), to: (i) => goTo(mod(+i || 0, N), 'api'), threads: hold,
    state: () => ({
      version: CFG && CFG.version, focus: B[index()].id, pos: S.pos, by: S.by, auto: !!S.timer, mode, reduced,
      name: el.name ? el.name.textContent : '',
      mark: el.mark ? el.mark.findIndex((n) => n.getAttribute('aria-current') === 'true') : -1,
      menu: S.menu, away: S.away, frame: G ? { u: G.u, ox: G.ox, low: G.low, ts: G.ts, side: +G.side.toFixed(2), tablet: G.tab } : null,
      threads: { state: TH.state, running: TH.ticking, held: TH.held, t: +TH.t.toFixed(2),
        lengths: TH.geo.map((g) => (g ? +g.len.toFixed(1) : null)), periods: TH.geo.map((g) => (g ? +g.P.toFixed(2) : null)),
        // each signal now: which way it goes (1 down, −1 up, 0 waiting at an end) and how far from the tablet (share of the thread)
        signals: TH.geo.map((g) => { if (!g) return null; const ph = phase(g, g.door ? TH.t - TH.door.t0 : TH.t); return { dir: ph.dir, at: ph.d < 0 ? null : +(ph.d / g.len).toFixed(3) }; }),
        arrived: TH.geo.reduce((n, g) => (g && !g.door ? { down: n.down + arrivals(g, TH.t, 'a'), up: n.up + arrivals(g, TH.t, 'c') } : n), { down: 0, up: 0 }),
        ends: TH.geo.map((g) => (g ? [+g.s[0].toFixed(1), +g.s[1].toFixed(1), +g.e[0].toFixed(1), +g.e[1].toFixed(1)] : null)),
        door: { building: B[TH.door.i] ? B[TH.door.i].id : '', shows: +TH.door.a.toFixed(2), note: TH.door.kind, text: TH.door.kind && el.doorText ? el.doorText.textContent : '' } },
    }),
  };
})();
