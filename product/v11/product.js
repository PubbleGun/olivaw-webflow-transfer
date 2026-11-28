/* Olivaw Product page, build 5 (25 Nov 2026; builds 1 to 3: 24 Nov, build 4: 25 Nov): what moves on the page.

   Build 5 (Pavel, 25 Nov, 18:54): the views of the dashboard and the Fleet ROI are glass cards of the page with live
   content; they come in with their content: the rows of the tables, the days of the calendar week by week, the bars
   growing, the cost split filling, the two lines of the cumulative cost drawn.

   Build 4 (Pavel, 25 Nov, 17:41): the hero's frame as large as the window allows (the tablet in two hands grows with the
   screen, the copy closer to the header); the platform stage changes its state with one gesture and the page stays
   (before: a whole window of scroll a state, nine turns of the wheel for three states on a large screen), and by itself
   while the reader stays; two screens of proof after the promise; three blocks of the Industries page after security,
   with their motion; the first step "Book a demo" glides to the "Get a demo" button.

   The page stands on the system of homepage build 8 (Pavel's reference): the same page unit (10 % smaller than the
   frame, following the browser's zoom), the same entrances (a block plays when the scroll brings it in and is set back
   when it has left the window at the bottom), the same film player, contact buttons and cookie box. No scroll line.

   · the header: <olv-nav-5>, placed by the page: bare over the first screen, on a glass plate further down, away on
     the way down and back on the way up, white over a dark block; its "Product" and logo are real links
     (hero/lib/olv-nav-links.js);
   · the hero fills the window and stays; the rest of the page is a sheet with a rounded top that slides over it (as on
     the Brand page); once the sheet covers it, the hero is hidden so that nothing is drawn under the sheet;
   · the hero: the copy comes in, the tablet in two hands rises into its place;
   · "One platform": the head scrolls away, then the stage comes to rest in the window and one gesture changes its
     state (plat()): the same platform shows the live map, all sites, the Skill Store;
   · the proof: the views come in, their outlines on the whole screen follow, one view after the other is pointed out;
   · plan, roll out and run; the AI operator; the workflow: as on the Industries page (industries/v3/industries.js);
   · the phone of the second path scans a QR code, then the profile opens (the homepage's scan);
   · the promise becomes the proof: the dashed line draws, the Olivaw badge comes in and sends a ring now and then, a
     green dot circles it, green signals travel from the promise to the proof, the bars fill (only while it is in view);
   · security: the layers stack up from the device to the user, the dashed brace draws, the four compliance cards follow.
   Everything honours prefers-reduced-motion: the page then stands still and complete.

   Checks from the console: OlvProduct.plat() tells the state of the stage, OlvProduct.plat(2) goes to a state;
   OlvProduct.blocks.grow.pause(1.2) holds the entrance of a block at that second (hero, op, video, grow, plat, prof,
   prom, dash, roi, sec, ops, ai, flow, go, cta); OlvProduct.pu and OlvProduct.zoom tell the page unit and the browser's
   zoom, OlvProduct.hu the hero's. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const { gsap, ScrollTrigger } = window;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvProduct = { build: 11, blocks: {} };
  let pu = 1;

  /* ---------- the page unit: one pixel of the frame on this screen (the rule of homepage build 8, home.js) ---------- */
  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  function zoom() {
    let top = true;
    try { top = window.top === window; } catch (e) { top = false; }
    const o = window.outerWidth, i = window.innerWidth;
    if (!top || !o || !i) return 1;
    const z = o / i;
    if (z > 0.96 && z < 1.06) return 1;
    const n = ZOOMS.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
    return Math.abs(n - z) / n < 0.05 ? n : Math.max(0.25, Math.min(5, z));
  }
  const fit = (W, H) => { const stage = Math.max(480, Math.min(H, 0.625 * W)), u = Math.min(W / 1920, stage / 1048); return Math.min(W / 1920, Math.max(1, u)); };
  function calc() {
    const W = root.clientWidth, H = window.innerHeight;
    if (!window.matchMedia(DESK).matches) return 1;
    const z = zoom();
    return Math.min(fit(W, H), (window.OLV_PU_SCALE || 0.9) * fit(W * z, H * z));
  }
  const heroIn = $('.p-hero__in');
  function unit() {
    pu = calc();
    body.style.setProperty('--pu', `${pu.toFixed(5)}px`);
    body.style.setProperty('--pv', `${(pu * 0.9).toFixed(5)}px`);   // build 7: the views of the proof screens, 10 % smaller
    body.style.setProperty('--pk', pu.toFixed(5));
    const gut = Math.max(0, (root.clientWidth - 1920 * pu) / 2);
    body.style.setProperty('--gut', `${gut.toFixed(2)}px`);
    body.style.setProperty('--phk', gut > 0 ? (root.clientWidth / (1920 * pu)).toFixed(5) : '1');
    api.pu = pu; api.zoom = zoom();
    // the hero: the frame's 1920 x 980 picture stands at the bottom of the window, as large as the window allows (build
    // 4: before, never larger than the page unit, which left a large space above it on a large screen), with the copy
    // kept on the page margin (--hx)
    if (heroIn) {
      if (window.matchMedia(DESK).matches) {
        const hu = Math.min(root.clientWidth / 1920, window.innerHeight / 980);
        heroIn.style.setProperty('--pu', `${hu.toFixed(5)}px`);
        heroIn.style.setProperty('--hx', `${(80 * (pu - hu)).toFixed(2)}px`);
        api.hu = hu;
      } else { heroIn.style.removeProperty('--pu'); heroIn.style.removeProperty('--hx'); api.hu = null; }
    }
    brace();
    return pu;
  }
  /* the dashed brace beside the security layers: drawn for the size it has (the homepage's dashed line: 1 px, 6 on 6) */
  function brace() {
    const b = $('.sec__brace'), path = b && $('path', b);
    if (!path) return;
    const w = b.clientWidth, h = b.clientHeight;
    if (!w || !h) return;
    $('svg', b).setAttribute('viewBox', `0 0 ${w} ${h}`);
    const x0 = 12 * pu, x1 = 26 * pu, r = 12 * pu, y0 = 8 * pu, y1 = h - 8 * pu, ym = Math.round(h / 2) + 0.5;
    const f = (v) => v.toFixed(2);
    path.setAttribute('d', `M${f(x0)} ${f(y0)}H${f(x1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(y0 + r)}V${f(y1 - r)}A${f(r)} ${f(r)} 0 0 1 ${f(x1 - r)} ${f(y1)}H${f(x0)}M${f(x1)} ${ym}H${f(w)}`);
    path.style.strokeDasharray = `${f(6 * pu)} ${f(6 * pu)}`;
  }
  unit();
  window.addEventListener('resize', unit);

  /* ---------- the header ---------- */
  const nav = $('[data-nav]');
  (function header() {
    if (!nav) return;
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { home: '../../home/', product: './' });
    let last = window.scrollY, away = false, plate = null, tone = null;
    // white over a dark block: three points under the middle of the bar where it rests; two of them over dark is enough
    const dark = () => {
      const r = nav.getBoundingClientRect(), y = (30.1 + 40) * pu;
      let n = 0;
      for (const f of [0.08, 0.45, 0.88]) {
        const under = doc.elementsFromPoint(r.left + r.width * f, y).find((e) => e !== nav && !e.closest('.rail, .rail__top, .ck'));
        if (under && under.closest('[data-nav-dark]')) n++;
      }
      return n >= 2;
    };
    const check = () => {
      const y = window.scrollY, desk = window.matchMedia(DESK).matches;
      const p = desk && y > 8;
      if (p !== plate) { plate = p; if (p) nav.setAttribute('plate', 'glass'); else nav.removeAttribute('plate'); }
      const past = y > window.innerHeight * 0.5, down = y > last + 2, up = y < last - 2;
      const a = desk && past && !nav.opened ? (down ? true : up ? false : away) : false;
      if (a !== away) { away = a; nav.classList.toggle('is-away', a); }
      last = y;
      const d = desk ? dark() : true;                  // narrow: the header rests on the blue hero
      if (d !== tone) { tone = d; if (d) nav.setAttribute('tone', 'dark'); else nav.removeAttribute('tone'); }
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    api.header = check;
  })();

  /* ---------- the blocks come in (as on the homepage) ---------- */
  function reveal(el, start, build) {
    if (!el) return null;
    const tl = gsap.timeline({ paused: true });
    const reset = build(tl, el);
    ScrollTrigger.create({ trigger: el, start, onEnter: () => tl.play() });
    ScrollTrigger.create({ trigger: el, start: 'top bottom', onLeaveBack: () => { tl.pause(0, false); if (reset) reset(); } });
    api.blocks[el.dataset.block] = tl;
    return tl;
  }
  // from below into its place; the resting place is written out (a CSS transition on a button would mislead from())
  const rise = (tl, els, at, v = {}) => {
    const { y = 24 * pu, duration = 0.7, stagger = 0.1, ease = 'power2.out', scale } = v;
    const list = [].concat(els).filter(Boolean);
    if (list.length) tl.fromTo(list, { opacity: 0, y, ...(scale ? { scale } : {}) }, { opacity: 1, y: 0, ...(scale ? { scale: 1 } : {}), duration, ease, stagger }, at);
    return tl;
  };
  // a dot that runs along a path of an SVG (from its start to its end, or back) (the Industries page's)
  const run = (tl, dot, path, at, dur, back = false) => {
    if (!dot || !path) return;
    const len = path.getTotalLength(), o = { t: 0 };
    const put = () => { const p = path.getPointAtLength((back ? 1 - o.t : o.t) * len); dot.setAttribute('cx', p.x.toFixed(1)); dot.setAttribute('cy', p.y.toFixed(1)); };
    tl.set(dot, { opacity: 1 }, at)
      .fromTo(o, { t: 0 }, { t: 1, duration: dur, ease: 'power1.inOut', onUpdate: put, onStart: put }, at)
      .set(dot, { opacity: 0 }, at + dur);
  };
  // something that plays in a loop only while its block is in the window
  const live = (el, onOff, offs) => {
    if (!el) return;
    const st = ScrollTrigger.create({ trigger: el, start: 'top bottom', end: 'bottom top', onToggle: (s) => onOff(s.isActive) });
    onOff(st.isActive);
    offs.push(() => { st.kill(); onOff(false); });
  };
  function scan(tl, ph, at) {                          // the homepage's phone: aim, flash, the profile opens (no longer used: build 3, 25 Nov)
    if (!ph) return;
    const cam = $('[data-cam]', ph), app = $('[data-app]', ph), flash = $('[data-flash]', ph), scanner = $('[data-scan]', ph);
    tl.fromTo(cam, { xPercent: 7, yPercent: 7, scale: 1.06 }, { xPercent: -2.4, yPercent: -1.5, scale: 1.02, duration: 1.5, ease: 'sine.inOut' }, at)
      .to(cam, { xPercent: 0.8, yPercent: 0.6, scale: 1, duration: 0.8, ease: 'sine.inOut' })
      .to(cam, { xPercent: 0, yPercent: 0, duration: 0.5, ease: 'sine.out' })
      .to(flash, { opacity: 0.92, duration: 0.09, ease: 'power1.in' }, '+=0.3')
      .set(app, { opacity: 1 })
      .set(scanner, { visibility: 'hidden' })
      .to(flash, { opacity: 0, duration: 0.6, ease: 'power2.out' });
  }
  function reveals() {
    const u = pu, offs = [];
    // the hero plays at once
    const hero = $('[data-block="hero"]');
    if (hero) {
      const tl = gsap.timeline({ delay: 0.15 });
      api.blocks.hero = tl;
      rise(tl, [$('.p-hero__eyebrow', hero), $('.p-hero__title', hero), $('.p-hero__text', hero)], 0, { y: 32 * u, duration: 0.9, stagger: 0.12, ease: 'power3.out' });
      rise(tl, $$('.p-hero__btns .btn', hero), 0.5, { y: 20 * u });
      // the tablet in two hands comes up from below into its place (its render ends at the hero's lower edge, so it does not float)
      tl.fromTo($('.p-hero__hands', hero), { opacity: 0, y: 70 * u }, { opacity: 1, y: 0, duration: 1.3, ease: 'power3.out' }, 0.2);
      rise(tl, $('.p-hero__note', hero), 1.0, { y: 14 * u, duration: 0.6 });
    }
    reveal($('[data-block="op"]'), 'top 86%', (tl, el) => { rise(tl, $$('.ex', el), 0, { y: 32 * u, stagger: 0.14, duration: 0.8 }); });
    reveal($('[data-block="video"]'), 'top 72%', (tl, el) => {
      rise(tl, [$('.chip', el), $('.h2', el), $('.body', el), $('.btn', el)], 0, { y: 20 * u, stagger: 0.09 });
      tl.fromTo($('.eyebrow--side', el), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none' }, 0.3)
        .fromTo($('.player', el), { opacity: 0, y: 48 * u, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 1, ease: 'power3.out' }, 0.15);
    });
    reveal($('[data-block="grow"]'), 'top 70%', (tl, el) => {
      const notes = $$('.gw', el), bar = $('.gw__bar i', el);
      rise(tl, [$('.p-grow__label', el), $('.p-grow__title', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      rise(tl, $('.p-grow__text', el), 0.3, { y: 20 * u });
      rise(tl, $('.p-grow__card .btn', el), 0.45, { y: 16 * u });
      tl.fromTo($('.p-grow__phone', el), { opacity: 0, y: 90 * u }, { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out' }, 0.1)
        .fromTo(notes, { opacity: 0, scale: 0.86, y: 18 * u }, { opacity: 1, scale: 1, y: 0, duration: 0.6, ease: 'back.out(1.6)', stagger: 0.2 }, 0.75)
        .fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: 'power2.out' }, 1.05);
      // afterwards the cards float, each at its own pace
      const floats = notes.map((n, i) => gsap.to(n, { y: (i % 2 ? 7 : -7) * u, duration: 3 + i * 0.45, ease: 'sine.inOut', yoyo: true, repeat: -1, paused: true }));
      tl.eventCallback('onComplete', () => floats.forEach((f) => f.play()));
      offs.push(() => floats.forEach((f) => f.kill()));
      return () => floats.forEach((f) => f.pause(0));
    });
    reveal($('[data-block="plat"]'), 'top 72%', (tl, el) => {
      tl.fromTo($$('.display span', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.12 }, 0)
        .fromTo($('.eyebrow--side', el), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none' }, 0.35)
        .fromTo($('.p-plat__frame', el), { opacity: 0, y: 56 * u }, { opacity: 1, y: 0, duration: 1.1, ease: 'power3.out' }, 0.3)
        .fromTo($('.p-plat__states', el), { opacity: 0, x: -24 * u }, { opacity: 1, x: 0, duration: 0.9, ease: 'power2.out' }, 0.45);
      rise(tl, $$('.ptab', el), 0.8, { y: 12 * u, stagger: 0.07, duration: 0.5 });
    });
    reveal($('[data-block="prof"]'), 'top 72%', (tl, el) => {
      rise(tl, [$('.chip', el), $('.h1', el), $('.p-head__text', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      $$('[data-path]', el).forEach((path, k) => {
        const at = 0.35 + k * 0.5;
        tl.fromTo(path, { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, at)
          .fromTo($('.path__phone', path), { y: 70 * u }, { y: 0, duration: 1, ease: 'power3.out' }, at + 0.1);
        rise(tl, $('.path__label', path), at + 0.2, { y: 12 * u, duration: 0.5 });
        tl.fromTo($$('.step, .path__link', path), { opacity: 0, x: -18 * u }, { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out', stagger: 0.13 }, at + 0.35);
      });
    });
    // the second path's phone scans in a loop (Pavel, 25 Nov: only the scanning, no app screen after it): the camera
    // drifts and the line runs (CSS), only while the phone is in the window
    $$('[data-phone]').forEach((ph) => {
      const st = ScrollTrigger.create({ trigger: ph, start: 'top bottom', end: 'bottom top', onToggle: (x) => ph.classList.toggle('is-live', x.isActive) });
      ph.classList.toggle('is-live', st.isActive);
      offs.push(() => { st.kill(); ph.classList.remove('is-live'); });
    });
    reveal($('[data-block="prom"]'), 'top 72%', (tl, el) => {
      rise(tl, [$('.h1', el), $('.p-head__text', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      rise(tl, $('.prom__card--promise', el), 0.4, { y: 36 * u, duration: 0.8 });
      rise(tl, $$('.prom__card--promise .metric', el), 0.65, { y: 12 * u, stagger: 0.12, duration: 0.5 });
      tl.fromTo($('.prom__dash--in', el), { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: 'power2.inOut' }, 1.0)
        .fromTo($('.prom__hub', el), { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.75, ease: 'back.out(1.6)' }, 1.3)
        .fromTo($('.prom__dash--out', el), { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: 'power2.inOut' }, 1.6)
        .fromTo($('.prom__note', el), { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'none' }, 1.8);
      rise(tl, $('.prom__card--proof', el), 1.9, { y: 36 * u, duration: 0.8 });
      rise(tl, $$('.prom__card--proof .metric', el), 2.15, { y: 12 * u, stagger: 0.12, duration: 0.5 });
      tl.fromTo($$('.prom__card--proof .metric b', el), { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: 'power2.out', stagger: 0.18 }, 2.3);
    });
    // the signals, the orbit and the rings of the promise move only while the block is in the window
    const prom = $('.prom');
    if (prom) {
      const st = ScrollTrigger.create({ trigger: prom, start: 'top bottom', end: 'bottom top', onToggle: (s) => prom.classList.toggle('is-live', s.isActive) });
      prom.classList.toggle('is-live', st.isActive);
      offs.push(() => { st.kill(); prom.classList.remove('is-live'); });
    }
    reveal($('[data-block="sec"]'), 'top 72%', (tl, el) => {
      const layers = $$('.layer', el).reverse();        // from the device up to the user: built in, layer by layer
      rise(tl, $('.h1', el), 0, { y: 28 * u, duration: 0.8 });
      rise(tl, $$('.sec__label', el), 0.3, { y: 10 * u, stagger: 0.1, duration: 0.5 });
      tl.fromTo(layers, { opacity: 0, y: 36 * u }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', stagger: 0.11 }, 0.45)
        .fromTo($('.sec__brace', el), { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.9, ease: 'power2.inOut' }, 1.15)
        .fromTo($$('.comp__card', el), { opacity: 0, x: 28 * u }, { opacity: 1, x: 0, duration: 0.7, ease: 'power3.out', stagger: 0.12 }, 1.45);
    });
    // the proof: the views come in, the whole screen beside them, then the outlines on it one by one; while the screen
    // is in the window one view after the other is pointed out (its tile and its outline, 2.6 s each), and a view under
    // the pointer or the keyboard points out its own (the round waits while one is held)
    $$('[data-proof]').forEach((el) => {
      const tiles = $$('.pw', el), marks = $$('.mark', el);
      let k = -1, timer = 0, on = false, held = -1;
      const hot = (i) => { tiles.forEach((t, j) => t.classList.toggle('is-hot', j === i)); marks.forEach((m, j) => m.classList.toggle('is-hot', j === i)); };
      const next = () => { clearTimeout(timer); if (!on || held >= 0) return; k = (k + 1) % tiles.length; hot(k); timer = setTimeout(next, 2600); };
      reveal(el, 'top 72%', (tl) => {
        rise(tl, tiles, 0, { y: 36 * u, stagger: 0.12, duration: 0.8 });
        // build 5: the content of each view comes in after its card
        tiles.forEach((t, i) => {
          const at = 0.35 + i * 0.12;
          const rows = $$('tbody tr', t), days = $$('.pw-day', t), stacks = $$('.pw-bar__stack', t), fills = $$('.pw-split b', t), lines = $$('.pw-line', t);
          if (rows.length) tl.fromTo(rows, { opacity: 0, y: 10 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.12 }, at);
          if (days.length) tl.fromTo(days, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.3, ease: 'power2.out', stagger: 0.004 }, at);
          if (stacks.length) tl.fromTo(stacks, { scaleY: 0 }, { scaleY: 1, duration: 0.7, ease: 'power3.out', stagger: 0.05 }, at + 0.1);
          if (fills.length) tl.fromTo(fills, { scaleX: 0 }, { scaleX: 1, duration: 0.8, ease: 'power2.out', stagger: 0.12 }, at + 0.3);
          lines.forEach((l, k) => { const len = l.getTotalLength(); tl.fromTo(l, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.3, ease: 'power2.inOut', clearProps: 'strokeDasharray,strokeDashoffset' }, at + 0.2 + k * 0.25); });
          const soft = $$('.pw-area, .pw-lease, .pw-lease__dot, .pw-lease__t', t);
          if (soft.length) tl.fromTo(soft, { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none', stagger: 0.1 }, at + 0.9);
        });
        tl.fromTo($('.proof__whole', el), { opacity: 0, y: 28 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.15);
        rise(tl, [$('.proof__label', el), $('.proof__text', el)], 0.4, { y: 12 * u, stagger: 0.1, duration: 0.6 });
        tl.fromTo(marks, { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.55, ease: 'power3.out', stagger: 0.16 }, 0.6)
          .call(() => { on = true; next(); }, [], 0.6 + 0.16 * marks.length + 0.4);
        return () => { on = false; clearTimeout(timer); k = -1; hot(-1); };
      });
      live(el, (v) => { if (!v) { on = false; clearTimeout(timer); } else if (api.blocks[el.dataset.block] && api.blocks[el.dataset.block].progress() === 1) { on = true; next(); } }, offs);
      tiles.forEach((t, i) => {
        const enter = () => { held = i; clearTimeout(timer); hot(i); }, leave = () => { held = -1; k = i; timer = setTimeout(next, 1800); };
        t.addEventListener('pointerenter', enter); t.addEventListener('pointerleave', leave);
        t.addEventListener('focus', enter); t.addEventListener('blur', leave);
        offs.push(() => { t.removeEventListener('pointerenter', enter); t.removeEventListener('pointerleave', leave); t.removeEventListener('focus', enter); t.removeEventListener('blur', leave); });
      });
    });
    reveal($('[data-block="ops"]'), 'top 74%', (tl, el) => {
      rise(tl, [$('.h1', el), $('.i-head__lead', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      rise(tl, $('.who .eyebrow', el), 0.3, { y: 10 * u, duration: 0.5 });
      tl.fromTo($$('.who__chip, .who__more', el), { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.8)', stagger: 0.08 }, 0.4)
        .fromTo($$('.phase', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.18 }, 0.55)
        .fromTo($$('.i-arrow', el), { opacity: 0, x: -12 * u }, { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out', stagger: 0.18 }, 0.85)
        .fromTo($$('.phase__bar i', el), { '--grow': 0 }, { '--grow': 1, duration: 1.1, ease: 'power2.out', stagger: 0.2 }, 1.35)
        .fromTo($('.ops__key', el), { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'none' }, 1.6);
    });
    reveal($('[data-block="ai"]'), 'top 74%', (tl, el) => {
      rise(tl, [$('.h1', el), $('.i-head__lead', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      tl.fromTo($('.eyebrow--side', el), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none' }, 0.35)
        .fromTo($$('.step4', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.2 }, 0.45)
        .fromTo($$('.step4 .numbox', el), { scale: 0.5 }, { scale: 1, duration: 0.5, ease: 'back.out(2)', stagger: 0.2 }, 0.65)
        .fromTo($$('.step4__txt', el), { opacity: 0, y: 14 * u }, { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out', stagger: 0.2 }, 0.8)
        .fromTo($$('.i-arrow', el), { opacity: 0, x: -12 * u }, { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out', stagger: 0.2 }, 0.75);
    });
    const steps = $('.steps4');
    live(steps, (on) => steps && steps.classList.toggle('is-live', on), offs);
    reveal($('[data-block="flow"]'), 'top 72%', (tl, el) => {
      rise(tl, [$('.eyebrow', el), $('.h1', el)], 0, { y: 24 * u, stagger: 0.1, duration: 0.7 });
      tl.fromTo($('.flow', el), { opacity: 0, y: 50 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.15)
        .fromTo([$('.fevent', el), $('.fnode--listen', el), $('.fnode--ai', el), $('.fnode--fix', el), $('.fdone', el), $('.fnode--esc', el)],
          { opacity: 0, y: 20 * u }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', stagger: 0.14 }, 0.45)
        .fromTo($$('.fl-l, .fl-joint, .fl-port', el), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none', stagger: 0.03 }, 0.7)
        .fromTo($$('.res', el), { opacity: 0, y: 16 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'back.out(1.6)', stagger: 0.08 }, 1.0)
        .fromTo($$('.ch', el), { opacity: 0, x: -16 * u }, { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out', stagger: 0.08 }, 1.25)
        .fromTo($$('.flabel, .ch-who', el), { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'none' }, 1.5);
    });
    // the workflow runs: once resolved and logged, once escalated to the team (only while it is in the window)
    const flow = $('[data-flow]');
    if (flow) {
      const svg = $('.flow__lines', flow), P = (k) => $(`[data-p="${k}"]`, svg), N = (k) => $(`[data-n="${k}"]`, flow);
      const dotA = $('[data-sig="a"]', svg), dotW = $('[data-sig="w"]', svg), dotG = $('[data-sig="g"]', svg);
      const rs = $$('[data-sig-set="r"] circle', svg), cs = $$('[data-sig-set="c"] circle', svg), res = $$('.res', flow), chs = $$('.ch', flow);
      const hit = (els) => [].concat(els).forEach((e) => { if (!e) return; e.classList.remove('is-hit'); void e.offsetWidth; e.classList.add('is-hit'); });
      const all = () => [N('event'), N('listen'), N('ai'), N('fix'), N('done'), N('esc'), ...res, ...chs];
      const loop = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 0.4 });
      const cycle = (t, ok) => {
        loop.call(hit, [N('event')], t);
        run(loop, dotW, P('event'), t + 0.1, 0.7);
        loop.call(hit, [N('listen')], t + 0.8);
        run(loop, dotA, P('in'), t + 1.0, 0.45);
        loop.call(hit, [N('ai')], t + 1.45);
        rs.forEach((d, k) => run(loop, d, P(`r${k}`), t + 1.6 + k * 0.08, 0.4));
        loop.call(hit, [res], t + 2.05);
        rs.forEach((d, k) => run(loop, d, P(`r${k}`), t + 2.3 + k * 0.08, 0.4, true));
        run(loop, dotA, P('out'), t + 2.95, 0.45);
        loop.call(hit, [N('fix')], t + 3.4);
        if (ok) {
          run(loop, dotG, P('ok'), t + 3.8, 0.7);
          loop.call(hit, [N('done')], t + 4.5);
        } else {
          run(loop, dotW, P('no'), t + 3.8, 0.6);
          loop.call(hit, [N('esc')], t + 4.4);
          cs.forEach((d, k) => run(loop, d, P(`c${k}`), t + 4.6 + k * 0.1, 0.45));
          loop.call(hit, [chs], t + 5.15);
        }
        loop.call(() => all().forEach((e) => e && e.classList.remove('is-hit')), [], t + 6.0);
      };
      cycle(0, true);
      cycle(6.4, false);
      live(flow, (on) => { if (on) loop.play(); else loop.pause(); }, offs);
      offs.push(() => { loop.pause(0); all().forEach((e) => e && e.classList.remove('is-hit')); gsap.set([dotA, dotW, dotG, ...rs, ...cs], { opacity: 0 }); });
    }
    reveal($('[data-block="go"]'), 'top 78%', (tl, el) => {
      rise(tl, $('.go__head', el), 0, { y: 20 * u });
      rise(tl, $$('.go__steps li', el), 0.2, { y: 24 * u, stagger: 0.14 });
    });
    reveal($('[data-block="cta"]'), 'top 70%', (tl, el) => {
      tl.fromTo($('.cta', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
        .fromTo($$('.tile', el), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.8)', stagger: 0.08 }, 0.3);
      rise(tl, [$('.cta__title', el), $('.cta__sub', el), $('.cta .btn', el)], 0.55, { y: 20 * u, stagger: 0.1 });
    });
    return () => offs.forEach((f) => f());
  }

  /* ---------- one platform: the stage, one gesture a state (build 4) ----------
     The stage is one window high. Scrolled into, it comes to rest whole in the window (the page glides the last bit when
     a gesture finds the stage within 60 % of a window), and from then on one gesture changes its state while the page
     stays: a turn of the wheel, a flick of a touchpad, a swipe, ArrowDown, PageDown or Space to the next state, the
     opposite to the one before. After the last state the next gesture scrolls on, before the first one it scrolls back.
     The gesture rules are those of Concept A (hero/concepts/a-v5, "one gesture, one screen"): every gesture gives one
     step; a gesture that begins while the stage is busy (a change, a glide, a quarter of a second after it) is dropped
     with all of its tail, so the long tail of a touchpad flick never takes two steps.
     While the reader stays and does nothing, the states change by themselves, every 7 s, up to the last one; a gesture,
     a tab or the keyboard on the stage holds them for 15 s. A tab goes to its state. A window too low for the stage,
     narrow screens and reduced motion get the three states one under another. */
  const STATES = $$('.pstate').map((s) => s.id);
  const T = { pause: 0.16, noise: 4, push: 12, busy: 0.25, change: 0.7, glide: 0.8, near: 0.6, auto: 7, quiet: 15 };
  function plat(desk, reduce) {
    const sec = $('[data-plat]');
    if (!sec) return () => {};
    const track = $('.p-plat__track', sec), states = $$('.pstate', sec), shots = $$('[data-screen]', sec), tabs = $$('[data-tab]', sec);
    const N = states.length;
    let cur = -1;
    const show = (i) => {
      i = Math.max(0, Math.min(N - 1, i));
      if (i === cur) return false;
      cur = i;
      states.forEach((s, k) => s.classList.toggle('is-on', k === i));
      shots.forEach((s, k) => s.classList.toggle('is-on', k === i));
      tabs.forEach((t, k) => { t.classList.toggle('is-on', k === i); if (k === i) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
      return true;
    };
    const stage = desk && !reduce && window.innerHeight >= 700 * pu;
    sec.dataset.mode = stage ? 'stage' : 'flow';
    const top = () => track.getBoundingClientRect().top + window.scrollY;
    if (!stage) {
      api.plat = (i) => { if (i != null) states[Math.max(0, Math.min(N - 1, +i))].scrollIntoView({ block: 'start' }); return { mode: sec.dataset.mode, state: -1 }; };
      api.goState = (i, smooth = true) => states[Math.max(0, Math.min(N - 1, i))].scrollIntoView({ behavior: smooth && !reduce ? 'smooth' : 'auto', block: 'start' });
      states.forEach((s) => s.classList.add('is-on'));
      return () => { states.forEach((s, k) => s.classList.toggle('is-on', k === 0)); delete sec.dataset.mode; };
    }
    show(0);
    const now = () => performance.now();
    const C = { moving: false, still: 0, done: 0, tween: null, lag: 1e9, blocked: 0, beat: 0, key: '',
      wheel: { id: 0, dir: 0, ts: -1e9, t0: 0, sum: 0, used: -1, own: false, sig: 0, h: [], s: [], peak: 0, tail: false },
      touch: { x: 0, y: 0, own: null, done: false } };
    let autoT = 0, chose = -Infinity, seen = false, held = false;
    const busy = () => C.moving || now() < C.still;
    const settle = (t) => { C.done = now(); C.still = C.done + t * 1000; };
    // what a gesture in that direction does from where the page is: 1 the next state, -1 the one before, 'glide' to rest
    // the stage whole in the window, 0 nothing (the browser scrolls)
    const want = (dir) => {
      const y = window.scrollY, S = top(), H = window.innerHeight;
      if (Math.abs(y - S) <= 2) return dir > 0 ? (cur < N - 1 ? 1 : 0) : (cur > 0 ? -1 : 0);
      if (dir > 0 && y < S && y >= S - T.near * H) return 'glide';
      if (dir < 0 && y > S && y <= S + T.near * H) return 'glide';
      return 0;
    };
    const halt = () => { if (C.tween) C.tween.kill(); C.tween = null; if (C.moving) { C.moving = false; C.done = now(); } };
    function glide(then) {
      const y1 = top(), o = { v: window.scrollY };
      halt();
      if (Math.abs(o.v - y1) < 2) { window.scrollTo(0, y1); if (then != null) show(then); settle(T.busy); look(); return; }
      let set = o.v;
      C.moving = true;
      C.tween = gsap.to(o, { v: y1, duration: T.glide, ease: 'power2.inOut',
        onUpdate: () => {
          if (Math.abs(window.scrollY - set) > 3) { halt(); return; }       // the scrollbar or a page search took over
          window.scrollTo(0, o.v); set = window.scrollY;
        },
        onComplete: () => { window.scrollTo(0, y1); C.tween = null; C.moving = false; if (then != null) show(then); settle(T.busy); look(); } });
      if (then != null) show(then);
    }
    function act(k) {
      if (k === 'glide') { glide(); return true; }
      if (k === 1 || k === -1) { show(cur + k); settle(T.change); chose = now(); arm(); return true; }
      return false;
    }
    const step = (dir) => (busy() ? true : act(want(dir)));
    // a wheel event: which gesture it belongs to, and whether the stage takes it (true: the browser does not scroll)
    // the page was busy for a while (a long task): that time is not counted as silence between wheel events. The beat
    // runs on every frame (GSAP's ticker); a gap of more than 2 s is a hidden tab, not a busy page
    function beat() { const t = now(), g = t - C.beat; if (g > 60 && g < 2000) C.blocked += g - 20; C.beat = t; }
    function wheel(e) {
      const w = C.wheel, t = now(), ts = e.timeStamp > 0 ? e.timeStamp : t;
      const d = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? window.innerHeight : 1), a = Math.abs(d), dir = d > 0 ? 1 : d < 0 ? -1 : 0;
      beat();
      if (t - ts < C.lag) C.lag = t - ts;
      const dt = ts - w.ts, quiet = !w.dir || dt - C.blocked > T.pause * 1000, big = a >= T.noise, turn = big && dir === -w.dir;
      C.blocked = 0;
      if (!dir) { if (!quiet) w.ts = ts; return w.own; }
      if (!quiet && turn && ts - w.sig < 60) return w.own;               // one event against the stream: the wheel bounced
      let begin = quiet || turn ? ts : -1;
      if (begin < 0) {                                                  // a new flick on top of a tail that has died down?
        w.h.push([ts, a, Math.max(1, dt)]);
        while (w.h.length > 1 && ts - w.h[0][0] > 400) w.h.shift();
        while (w.s.length && ts - w.s[0][0] > 300) w.s.shift();
        let travel = 0, time = 0;
        for (let i = w.h.length - 1; i >= 0 && time < 150; i--) { travel += w.h[i][1]; time += w.h[i][2]; }
        const fast = travel / Math.max(time, 48), low = w.s.reduce((m, x) => (!m || x[1] < m[1] ? x : m), null);
        if (fast < 0.6 * w.peak) w.tail = true;
        if (big && low && (w.tail || low[1] < 0.15) && fast > 1.8 * low[1] && fast - low[1] > 0.25) begin = low[0];
        else { w.s.push([ts, fast]); if (fast > w.peak) w.peak = fast; }
      }
      if (begin >= 0) { w.id++; w.dir = dir; w.sum = 0; w.t0 = begin + C.lag; w.h = [[ts, a, 24]]; w.s = [[ts, a / 24]]; w.peak = a / 24; w.tail = false; }
      w.ts = ts;
      if (big && dir === w.dir) w.sig = ts;
      if (w.used === w.id) return w.own;                                // it has had its answer: its tail changes nothing
      w.sum += dir === w.dir ? a : -a;
      if (busy() || w.t0 < Math.max(C.done, C.still)) { w.used = w.id; w.own = true; return true; }   // begun while busy: dropped
      const k = want(w.dir);
      if (!k) { w.own = false; return false; }                          // nothing for the stage to do: the browser scrolls
      w.own = true;
      if (w.sum >= T.push) { w.used = w.id; act(k); }
      return true;
    }
    const onWheel = (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || (nav && nav.opened)) return;    // a pinch, a sideways swipe, the menu
      if (wheel(e)) e.preventDefault();
    };
    const tc = C.touch;
    const onTouchStart = (e) => { const p = e.touches[0]; tc.x = p.clientX; tc.y = p.clientY; tc.own = null; tc.done = false; };
    const onTouchMove = (e) => {
      const p = e.touches[0], dx = p.clientX - tc.x, dy = p.clientY - tc.y;
      if (tc.own === null) {                                            // the first move of a touch decides for all of it
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        tc.own = Math.abs(dy) > Math.abs(dx) && (busy() || !!want(dy < 0 ? 1 : -1));
      }
      if (!tc.own) return;
      e.preventDefault();
      if (!tc.done && Math.abs(dy) > 28) { tc.done = true; step(dy < 0 ? 1 : -1); }
    };
    const onKey = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const space = e.key === ' ' || e.code === 'Space';
      const dir = e.key === 'ArrowDown' || e.key === 'PageDown' || (space && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' || (space && e.shiftKey) ? -1 : 0;
      if (!dir) return;
      const at = e.target;
      if (at && at.closest && (at.closest('input, textarea, select, [contenteditable]') || (space && at.closest('button, a[href], summary, [role="button"], [tabindex]')))) return;
      if (nav && nav.opened) return;
      if (e.repeat) { if (C.key === e.code) e.preventDefault(); return; }   // a held key is one gesture
      if (!busy() && !want(dir)) return;
      e.preventDefault();
      C.key = e.code;
      step(dir);
    };
    const onKeyUp = (e) => { if (e.code === C.key) C.key = ''; };
    // by themselves while the reader stays: every 7 s, up to the last state; 15 s after the reader's own choice
    function arm() {
      clearTimeout(autoT);
      if (!seen || cur >= N - 1) return;
      autoT = setTimeout(() => {
        if (seen && !held && !document.hidden && !busy() && now() - chose > T.quiet * 1000 && cur < N - 1) { show(cur + 1); settle(T.change); }
        arm();
      }, T.auto * 1000);
    }
    function look() {                                                   // is the stage in the window, whole or nearly?
      const s = Math.abs(window.scrollY - top()) < window.innerHeight * 0.12;
      if (s !== seen) { seen = s; arm(); }
    }
    const press = (e) => {
      const t = e.target.closest('[data-tab]');
      if (!t) return;
      chose = now();
      if (Math.abs(window.scrollY - top()) > 2) glide(+t.dataset.tab);
      else { show(+t.dataset.tab); settle(T.change); arm(); }
    };
    const hold = (v) => () => { held = v; if (!v) arm(); };
    const onFocusIn = hold(true), onFocusOut = hold(false);
    api.plat = (i) => { if (i != null) { halt(); window.scrollTo(0, top()); show(+i); chose = -Infinity; seen = false; look(); } return { mode: sec.dataset.mode, state: cur, busy: busy(), seen }; };
    api.goState = (i, smooth = true) => { chose = now(); if (smooth && !reduce) glide(i); else { halt(); window.scrollTo(0, top()); show(i); look(); } };
    gsap.ticker.add(beat);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('scroll', look, { passive: true });
    sec.addEventListener('click', press);
    sec.addEventListener('focusin', onFocusIn);
    sec.addEventListener('focusout', onFocusOut);
    look();
    return () => {
      halt(); clearTimeout(autoT); gsap.ticker.remove(beat);
      window.removeEventListener('wheel', onWheel); window.removeEventListener('touchstart', onTouchStart); window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('scroll', look);
      sec.removeEventListener('click', press); sec.removeEventListener('focusin', onFocusIn); sec.removeEventListener('focusout', onFocusOut);
      delete sec.dataset.mode; show(0);
    };
  }

  /* ---------- the film: the player of the Animate page (the homepage's code) ---------- */
  function player(box) {
    const v = $('video', box), big = $('.player__big', box), tog = $('.player__bar [data-p="toggle"]', box), seek = $('[data-p="seek"]', box);
    const time = $('.player__time', box), mute = $('[data-p="mute"]', box), full = $('[data-p="full"]', box);
    const ico = (n) => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
    const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const touch = window.matchMedia('(hover: none)').matches;
    const fsEl = () => doc.fullscreenElement || doc.webkitFullscreenElement;
    let idle = 0, scrubbing = false;
    const playing = () => !v.paused && !v.ended;
    const wake = () => { box.classList.remove('is-idle'); clearTimeout(idle); if (playing()) idle = setTimeout(() => box.classList.add('is-idle'), 2200); };
    const sync = () => {
      const on = playing();
      box.classList.toggle('is-playing', on);
      tog.innerHTML = ico(on ? 'pause' : 'play');
      tog.setAttribute('aria-label', on ? 'Pause' : 'Play');
      big.setAttribute('aria-label', v.ended ? 'Play the film again' : 'Play the film');
    };
    const tick = () => {
      const d = v.duration || 0;
      if (!scrubbing) seek.value = d ? Math.round((v.currentTime / d) * 1000) : 0;
      seek.style.setProperty('--p', `${seek.value / 10}%`);
      seek.setAttribute('aria-valuetext', `${fmt(v.currentTime)} of ${fmt(d)}`);
      time.textContent = d ? `${fmt(v.currentTime)} / ${fmt(d)}` : fmt(v.currentTime);
    };
    const setMute = () => { mute.innerHTML = ico(v.muted ? 'volume-off' : 'volume-high'); mute.setAttribute('aria-label', v.muted ? 'Turn the sound on' : 'Mute'); };
    const toggle = () => { if (playing()) v.pause(); else v.play().catch(() => {}); };
    let toBar = false;                                 // "Watch the video" was pressed: the focus goes to the bar once it shows
    v.addEventListener('play', () => { box.classList.add('is-started'); sync(); wake(); if (toBar) { toBar = false; tog.focus({ preventScroll: true }); } });
    v.addEventListener('pause', () => { sync(); wake(); });
    v.addEventListener('ended', () => { sync(); wake(); });
    v.addEventListener('timeupdate', tick);
    v.addEventListener('loadedmetadata', tick);
    v.addEventListener('volumechange', setMute);
    v.addEventListener('click', () => { if (touch && playing() && box.classList.contains('is-idle')) { wake(); return; } toggle(); });
    big.addEventListener('click', toggle);
    tog.addEventListener('click', toggle);
    mute.addEventListener('click', () => { v.muted = !v.muted; });
    full.addEventListener('click', async () => {
      try {
        if (fsEl() === box) { await (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen()); return; }
        if (box.requestFullscreen) await box.requestFullscreen();
        else if (box.webkitRequestFullscreen) box.webkitRequestFullscreen();
        else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();      // iPhone: the system player
      } catch (e) { console.warn('full screen:', e); }
    });
    box.addEventListener('pointermove', wake);
    box.addEventListener('pointerleave', () => { if (playing()) { clearTimeout(idle); box.classList.add('is-idle'); } });
    box.addEventListener('focusin', wake);
    seek.addEventListener('input', () => { scrubbing = true; const d = v.duration || 0; if (d) v.currentTime = (seek.value / 1000) * d; seek.style.setProperty('--p', `${seek.value / 10}%`); wake(); });
    seek.addEventListener('change', () => { scrubbing = false; });
    box.addEventListener('keydown', (e) => {
      if (e.target === seek || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + (e.key === 'ArrowRight' ? 5 : -5))); wake(); }
      else if (e.key === 'm' || e.key === 'M') { v.muted = !v.muted; wake(); }
    });
    // a film that has scrolled out of the window stops
    new IntersectionObserver(([en]) => { if (!en.isIntersecting && playing() && fsEl() !== box) v.pause(); }, { threshold: 0.05 }).observe(box);
    $$('[data-film-play]').forEach((b) => b.addEventListener('click', () => { toBar = true; v.play().catch(() => { toBar = false; }); }));
    sync(); tick(); setMute();
  }
  /* ---------- small things ---------- */
  // pages that do not exist yet
  doc.addEventListener('click', (e) => { if (e.target.closest('a[data-soon]')) e.preventDefault(); });
  doc.addEventListener('submit', (e) => { if (e.target.closest('form[data-soon]')) e.preventDefault(); });
  // the first step, "Book a demo", glides to the "Get a demo" button and stops with it in the middle of the window
  // (Pavel, 25 Nov; before the general rule below, which would put the button at the top)
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('[data-to-cta]'), b = doc.getElementById('get-demo');
    if (!a || !b) return;
    e.preventDefault(); e.stopImmediatePropagation();
    let y = 0; for (let n = b; n; n = n.offsetParent) y += n.offsetTop;
    window.scrollTo({ top: Math.max(0, y + b.offsetHeight / 2 - window.innerHeight / 2), behavior: window.matchMedia(REDUCE).matches ? 'auto' : 'smooth' });
  }, true);
  // a link to a part of this page glides there; the three states of the stage have their own places
  let hashed = false;
  const toHash = (hash, smooth) => {
    const id = (hash || '').replace('#', '');
    if (!id) return false;
    // "#platform" is the stage with its first picture: stopping a little above it would glide there anyway
    const k = id === 'platform' ? 0 : STATES.indexOf(id);
    if (k >= 0 && api.goState) { api.goState(k, smooth); return true; }
    const el = doc.getElementById(id);
    if (!el) return false;
    el.scrollIntoView({ behavior: smooth && !window.matchMedia(REDUCE).matches ? 'smooth' : 'auto', block: 'start' });
    return true;
  };
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.hasAttribute('data-soon') || a.getAttribute('href') === '#') return;
    if (toHash(a.getAttribute('href'), true)) { e.preventDefault(); history.replaceState(null, '', a.getAttribute('href')); }
  });
  window.addEventListener('hashchange', () => toHash(location.hash, true));
  // the contact buttons and back to the top come in once the first screen is left behind (the homepage's rail)
  (function rail() {
    const r = $('[data-rail]'), top = $('[data-top]');
    if (!r && !top) return;
    let on = null;
    const check = () => {
      const v = window.scrollY > window.innerHeight * 0.6;
      if (v === on) return;
      on = v;
      if (r) r.classList.toggle('is-on', v);
      if (top) top.classList.toggle('is-on', v);
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    if (top) top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: window.matchMedia(REDUCE).matches ? 'auto' : 'smooth' }));
  })();
  // the strip of the working site: the builds of this page
  const builds = $('[data-builds]');
  if (builds && window.OLV_PRODUCT) {
    builds.innerHTML = window.OLV_PRODUCT.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
  }
  const box = $('[data-player]');
  if (box) player(box);

  /* ---------- set up for the screen at hand ---------- */
  if (!gsap || !ScrollTrigger) return;                 // without the library the page stands still and complete
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add({ desk: DESK, narrow: NARROW, reduce: REDUCE }, (c) => {
    const { desk, reduce } = c.conditions;
    body.dataset.mode = desk ? 'desk' : 'narrow';
    unit();
    const offPlat = plat(desk, reduce);
    let offSheet = () => {};
    const hero = $('[data-hero]'), sheet = $('[data-sheet]');
    if (desk && !reduce && hero && sheet) {
      const st = ScrollTrigger.create({ trigger: sheet, start: 'top top', end: 'max', onToggle: (s) => { hero.style.visibility = s.isActive ? 'hidden' : ''; } });
      offSheet = () => { st.kill(); hero.style.visibility = ''; };
    }
    brace();
    const phones = $$('[data-phone]');
    let offReveals = () => {};
    if (!reduce) offReveals = reveals();                 // with reduced motion the scanner stands still (25 Nov: it no longer turns into the app)
    ScrollTrigger.refresh();
    /* a link from another page: once, and again after the load, because the browser then goes to the element with
       that id by itself, and the three states of the stage are all in one place */
    if (location.hash && !hashed) {
      hashed = true;
      const again = () => toHash(location.hash, false);
      requestAnimationFrame(again);
      if (doc.readyState !== 'complete') window.addEventListener('load', () => { again(); setTimeout(again, 300); }, { once: true });
    }
    return () => { offReveals(); offPlat(); offSheet(); phones.forEach((p) => p.classList.remove('is-app')); };
  });
})();
