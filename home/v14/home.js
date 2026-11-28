/* Olivaw homepage, build 5 (22 Nov 2026, evening): build 4 with Pavel's notes of that evening. New in build 5: the four
   cards of "See Olivaw at work." after his reference (pictures that run off the cards, the Skill Store on blue, Learn
   more as a button whose arrow flies out and back), the head of the questions held in place while they scroll (the
   line is measured with the head in its own place), the contact rail and back to the top (rail()), the new robot on the
   phone, more room between the blocks.
   Build 4 (22 Nov 2026): build 3 brought to the frame "O.landing V1" (1111:31235) of 22 Nov and to
   Pavel's notes of that day. Figma: the hover scenes 1335:3143; the scroll line 1172:1667; the capabilities sequence:
   storyboard 1343:19099 and Pavel's description of 21 Nov; the QR scanner: "01 · Scan QR code" (1233:16474).
   New in build 4: the phone scans a QR code before the app opens (scan()); the interactive building view with the
   Live Map events coming in; nine questions that all open; the three steps under them; thirteen building systems in
   the diagram; the line comes out of nothing and runs on through the new blocks.

   What this file does
   · the page unit --pu (the page is the 1920 px frame fitted to the width of the window; the hero's rule);
   · mounts the hero, Concept Zero v6 of the Hero Lab (build 4; builds 1 to 3: v5), as the first block (it brings the page header along);
   · the blocks come in when the scroll reaches them: the notes one after another, the bars of the numbers growing
     down one after another with 0 → 450, the sentence typed out, the cards, the film;
   · on a card of "Connect, Control, Upskill" a small scene takes the place of the numeral while the pointer is on it;
   · the dashed line that the scroll draws from block to block;
   · the film player (the one of the Animate page);
   · "Three capabilities. One orchestration layer.": a stage that stays in the window while the scroll runs the
     sequence 01, 02, 03, the fold into one layer, the robots and the building systems connecting to it (flow());
   · the photo block with its status cards coming in one after another;
   · (build 3) the entrances of the lower blocks, the phone of the field service block drifting with the scroll, the
     customer quote coming in word by word, the questions (build 4: every one opens and closes), and the scroll line
     on down to the O of "Get Started!".
   Everything honours prefers-reduced-motion: the page then stands still and complete.

   Checks from the console: OlvHome.line(0.5) draws the line down to the middle of the page, OlvHome.line() gives it
   back to the scroll; OlvHome.scene('connect2', 1.2) holds a scene at that second, OlvHome.scene('connect2') lets go;
   OlvHome.blocks.stats.pause(1.2) holds the entrance of a block at that second (problem, stats, aud, brand, caps, video,
   photo, you, four, field, work, sol, live, voices, ai, deploy, faq, go, cta); OlvHome.flow(1.5) holds the capabilities stage at 1.5 heights of the window into its sequence, OlvHome.flow()
   gives it back to the scroll. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const HERE = new URL('.', doc.currentScript.src).href, MEDIA = new URL('../media/', HERE).href;
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (n, a = {}) => { const e = doc.createElementNS(NS, n); Object.keys(a).forEach((k) => e.setAttribute(k, a[k])); return e; };
  const f2 = (n) => Math.round(n * 100) / 100;
  const { gsap, ScrollTrigger } = window;
  const pg = $('.pg'), heroHost = $('[data-hero]');
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const PEN = 0.64;                                    // the scroll line is drawn down to this height of the window
  const api = window.OlvHome = { build: 13, blocks: {} };
  let pu = 1;

  /* ---------- the page unit: one pixel of the Figma frame on this screen ----------
     The page is the 1920 px frame fitted to the width of the window. A window wider than 1920 holds the page as a box
     in its middle; where the hero itself is drawn larger than one to one (a large 16 : 9 screen), the page grows with
     it. This is the rule of the hero's side margins (hero/concepts/zero-v9/concept-zero.js, layout()). */
  /* Build 8, changed in place (Pavel, 23 Nov, 16:38): the page is 10 % smaller than before, and it follows the browser's
     zoom (Ctrl + / Ctrl -, the zoom of the menu). A page fitted to the width of the window would undo every zoom (a
     zoomed window is narrower or wider in CSS pixels by just as much), so the unit is worked out for the window as it
     would be at 100 % (its width and height times the zoom) and then kept in CSS pixels, which the browser zooms:
       pu = min(fit(W, H), 0.9 × fit(W·z, H·z))
     fit() is the old rule (the frame fitted to the width; on a large 16 : 9 screen a little larger). The first term
     keeps the frame inside the window, so zooming in grows the page until it fills the window (about 111 %) and the
     narrow layout takes over below 1024 CSS pixels (about 190 % on a 1920 screen); zooming out makes it smaller, a
     box in the middle of the window. The zoom z is read as outerWidth / innerWidth (Chrome, Edge, Safari keep the
     outer width in screen pixels), snapped to the browser's zoom steps; where that is not possible (inside a frame,
     Firefox, a docked side panel) the page is fitted as before, 10 % smaller. */
  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
  function zoom() {
    let top = true;
    try { top = window.top === window; } catch (e) { top = false; }
    const o = window.outerWidth, i = window.innerWidth;
    if (!top || !o || !i) return 1;
    const z = o / i;
    if (z > 0.96 && z < 1.06) return 1;                   // the window's own border and the like
    const n = ZOOMS.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
    return Math.abs(n - z) / n < 0.05 ? n : Math.max(0.25, Math.min(5, z));
  }
  const fit = (W, H) => { const stage = Math.max(480, Math.min(H, 0.625 * W)), u = Math.min(W / 1920, stage / 1048); return Math.min(W / 1920, Math.max(1, u)); };
  function calc() {
    const W = root.clientWidth, H = window.innerHeight;
    if (!window.matchMedia(DESK).matches) return 1;
    const z = zoom();
    return Math.min(fit(W, H), (window.OLV_PU_SCALE || 0.9) * fit(W * z, H * z));   // (the checks of builds 1 to 7 set OLV_PU_SCALE = 1)
  }
  function unit() {
    pu = calc();
    body.style.setProperty('--pu', `${pu.toFixed(5)}px`);
    // where the page is a box in the middle: the empty margin on each side, and how much a full-width photo must grow
    const gut = Math.max(0, (root.clientWidth - 1920 * pu) / 2);
    body.style.setProperty('--gut', `${gut.toFixed(2)}px`);
    body.style.setProperty('--phk', gut > 0 ? (root.clientWidth / (1920 * pu)).toFixed(5) : '1');
    body.style.setProperty('--pk', pu.toFixed(5));        // build 6: the same unit as a plain number (thin lines that must not grow past 1.5 px)
    api.pu = pu; api.zoom = zoom();
    return pu;
  }
  unit();
  window.addEventListener('resize', unit);

  /* ---------- the hero ---------- */
  const zero = window.OlvConcept && window.OlvConcept.zero;
  const heroReady = (zero && heroHost ? Promise.resolve(zero.mount(heroHost, { header: 'page', next: false, unit: calc })).then(() => zero.show()) : Promise.resolve())
    .catch((e) => console.warn('hero:', e));

  // build 9: the header has its first real addresses (hero/lib/olv-nav-links.js): the logo leads home, "Product" to the Product page
  heroReady.then(() => { if (window.OlvNavLinks) window.OlvNavLinks($('[data-nav]'), { home: '../', product: '../../product/' }); });

  /* ---------- the sentence that is typed out ----------
     Every letter gets its own box at its final place and is only switched on, so no word jumps to the next line while
     it is typed. A caret runs along. For a screen reader the sentence is there once, as plain text. */
  function typer(p) {
    if (p._type) return p._type;
    const text = p.textContent.replace(/\s+/g, ' ').trim();
    const spans = [], steps = [];                      // steps: for every character, the letter's box (or null for a space)
    const walk = (node) => [...node.childNodes].forEach((n) => {
      if (n.nodeType === 1) { walk(n); return; }
      if (n.nodeType !== 3) return;
      const frag = doc.createDocumentFragment();
      for (const ch of n.textContent.replace(/\s+/g, ' ')) {
        if (ch === ' ') { frag.append(' '); steps.push({ ch, el: null }); continue; }
        const s = doc.createElement('span');
        s.className = 'c'; s.textContent = ch;
        frag.append(s); spans.push(s); steps.push({ ch, el: s });
      }
      n.replaceWith(frag);
    });
    const inner = doc.createElement('span');
    inner.setAttribute('aria-hidden', 'true');
    inner.append(...p.childNodes);
    walk(inner);
    const sr = doc.createElement('span');
    sr.className = 'sr'; sr.textContent = text;
    const caret = doc.createElement('i');
    caret.className = 'caret'; caret.setAttribute('aria-hidden', 'true');
    p.replaceChildren(sr, inner, caret);
    // the time of every character: an even pace with a short breath after a comma and a full stop
    let t = 0;
    steps.forEach((s) => { s.at = t; t += 0.021 + (s.ch === ',' ? 0.16 : s.ch === '.' ? 0.22 : 0); });
    const total = t;
    let shown = 0;                                     // how many steps are on
    const set = (time) => {
      let n = 0;
      while (n < steps.length && steps[n].at <= time) n++;
      if (time <= 0) n = 0;
      if (n === shown) return;
      for (let i = Math.min(n, shown); i < Math.max(n, shown); i++) if (steps[i].el) steps[i].el.classList.toggle('on', i < n);
      shown = n;
      let last = null;
      for (let i = n - 1; i >= 0 && !last; i--) last = steps[i].el;
      const at = last || spans[0];
      caret.style.transform = `translate(${at.offsetLeft + (last ? at.offsetWidth : 0)}px, ${at.offsetTop}px)`;
    };
    const all = (on) => { spans.forEach((s) => s.classList.toggle('on', on)); shown = on ? steps.length : 0; caret.classList.remove('on', 'run'); };
    p._type = { total, set, all, caret };
    return p._type;
  }

  /* ---------- the phone of the field service block: it scans a QR code, then the app opens (Pavel, 22 Nov) ----------
     The camera picture under the scanner's window drifts as if a hand were aiming the phone, settles with the code in
     the frame, a short flash, and the robot's profile shows. Part of the block's entrance, so it plays again whenever
     the block comes in again. */
  function scan(tl, ph, at) {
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

  /* ---------- the blocks come in ----------
     A block plays once the scroll brings its top to "start" and is set back only when it has left the window at the
     bottom again, so nothing disappears in front of the reader. */
  function reveal(el, start, build) {
    if (!el) return null;
    const tl = gsap.timeline({ paused: true });
    const reset = build(tl, el);                       // a block may hand back what else is to be set back
    ScrollTrigger.create({ trigger: el, start, onEnter: () => tl.play() });
    ScrollTrigger.create({ trigger: el, start: 'top bottom', onLeaveBack: () => { tl.pause(0, false); if (reset) reset(); } });
    api.blocks[el.dataset.block] = tl;                 // for the checks: OlvHome.blocks.stats.pause(1.2)
    return tl;
  }
  function reveals() {
    const u = pu, rise = { opacity: 0, duration: 0.7, ease: 'power2.out' };
    // the problem: the two lines of the headline, the lead, then the notes one after another
    reveal($('[data-block="problem"]'), 'top 72%', (tl, el) => {
      tl.from($$('.display span', el), { opacity: 0, y: 40 * u, duration: 0.9, ease: 'power3.out', stagger: 0.12 }, 0)
        .from($('.lead', el), { ...rise, y: 20 * u }, 0.35)
        .from($('.eyebrow--side', el), { opacity: 0, duration: 0.6, ease: 'none' }, 0.35)
        .from($$('.note', el), { opacity: 0, y: 28 * u, scale: 0.92, duration: 0.6, ease: 'back.out(1.6)', stagger: 0.4 }, 0.45);
    });
    // the numbers: the bar of each column grows down, its content follows, the first number counts up
    reveal($('[data-block="stats"]'), `top ${PEN * 100}%`, (tl, el) => {
      $$('.stat', el).forEach((s, i) => {
        const at = i * 0.3;
        tl.from($('.stat__bar', s), { scaleY: 0, duration: 1.1, ease: 'power2.inOut' }, at)
          .from($('.icobox', s), { opacity: 0, scale: 0.4, duration: 0.5, ease: 'back.out(2)' }, at + 0.2)
          .from([$('.stat__title', s), $('.stat__text', s)], { ...rise, y: 16 * u, duration: 0.6, stagger: 0.09 }, at + 0.35)
          .from($('.stat__value', s), { ...rise, y: 24 * u }, at + 0.6);
        const num = $('[data-count]', s);
        if (!num) return;
        const o = { v: 0 }, to = Number(num.dataset.count);
        tl.to(o, { v: to, duration: 1.6, ease: 'power2.out', onUpdate: () => { num.textContent = String(Math.round(o.v)); } }, at + 0.6)
          .from($('.stat__plus', s), { opacity: 0, duration: 0.3, ease: 'none' }, at + 1.9);
      });
    });
    reveal($('[data-block="aud"]'), 'top 78%', (tl, el) => {
      tl.from($$('.aud__card', el), { ...rise, y: 32 * u, stagger: 0.12 }, 0);
    });
    // the logo, then the sentence typed out, then the chips
    reveal($('[data-block="brand"]'), 'top 68%', (tl, el) => {
      const ty = typer($('[data-type]', el)), o = { t: 0 };
      ty.all(false);
      tl.from($('.brand__logo', el), { ...rise, y: 16 * u }, 0)
        .from($('.logo__o', el), { rotation: -150, svgOrigin: '55 55', duration: 1.1, ease: 'power3.out' }, 0)
        .call(() => ty.caret.classList.add('on', 'run'), null, 0.3)
        .to(o, { t: ty.total, duration: ty.total, ease: 'none', onUpdate: () => ty.set(o.t) }, 0.35)
        .call(() => ty.caret.classList.remove('run'))
        .from($$('.chip', el), { opacity: 0, scale: 0.8, y: 8 * u, duration: 0.45, ease: 'back.out(2)', stagger: 0.12 }, '>0.05')
        .call(() => ty.caret.classList.remove('on'), null, '>0.9');
      return () => ty.all(false);
    });
    reveal($('[data-block="caps"]'), 'top 76%', (tl, el) => {
      tl.from($$('.cap', el), { ...rise, y: 40 * u, duration: 0.8, ease: 'power3.out', stagger: 0.12 }, 0);
    });
    reveal($('[data-block="video"]'), 'top 74%', (tl, el) => {
      tl.from($('.player', el), { ...rise, y: 32 * u, duration: 0.9, ease: 'power3.out' }, 0)
        .from([...$('.video__intro', el).children], { ...rise, y: 16 * u, duration: 0.6, stagger: 0.08 }, 0.15)
        .from($('.eyebrow--side', el), { opacity: 0, duration: 0.6, ease: 'none' }, 0.5);
    });
    // the photo: the labels, then the status cards one after another (each with its tags), and the glass bar
    reveal($('[data-block="photo"]'), 'top 55%', (tl, el) => {
      tl.from($$('.ph__label', el), { ...rise, y: 12 * u, stagger: 0.1 }, 0)
        .from($('.ph__bar', el), { ...rise, y: 24 * u, duration: 0.8, ease: 'power3.out' }, 0.2);
      $$('[data-card]', el).forEach((card, i) => {
        const at = 0.35 + i * 0.6;
        tl.from(card, { opacity: 0, scale: 0.92, y: 16 * u, duration: 0.5, ease: 'back.out(1.6)' }, at)
          .from($$('.tag', card), { opacity: 0, x: -8 * u, duration: 0.3, ease: 'power2.out', stagger: 0.12 }, at + 0.25);
      });
    });

    // ---------- build 3: the lower half
    // build 5: from → to with the resting place written out. A from() tween reads where an element rests when it first
    // plays; a button's transform has a CSS transition, so it was read on its way back from the start and the buttons
    // of builds 3 and 4 stopped 14 to 20 px low after their entrance.
    const stag = (tl, els, at, o = {}) => {
      const v = { ...rise, y: 28 * u, duration: 0.7, ease: 'power3.out', stagger: 0.1, ...o }, from = { opacity: 0, y: v.y }, to = { opacity: 1, y: 0 };
      if (v.x != null) { from.x = v.x; to.x = 0; }
      ['opacity', 'x', 'y'].forEach((k) => delete v[k]);
      return tl.fromTo(els, from, { ...to, ...v }, at);
    };
    reveal($('[data-block="you"]'), 'top 76%', (tl, el) => {
      stag(tl, [$('.h1', el), $('.you__lead', el)], 0, { stagger: 0.15 });
      $$('.aud2', el).forEach((c, i) => {
        stag(tl, c, 0.3 + i * 0.12, { y: 40 * u, duration: 0.8 });
        tl.from($$('.aud2__list li', c), { opacity: 0, x: -10 * u, duration: 0.4, ease: 'power2.out', stagger: 0.08 }, 0.75 + i * 0.12);
      });
    });
    reveal($('[data-block="four"]'), 'top 74%', (tl, el) => {
      tl.from($('.four__head', el), { ...rise, y: 16 * u }, 0);
      $$('.four__track li', el).forEach((li, i) => {
        tl.from($('.numbox', li), { opacity: 0, scale: 0.4, duration: 0.45, ease: 'back.out(2.2)' }, 0.2 + i * 0.28)
          .from($('i', li), { scaleX: 0, duration: 0.6, ease: 'power2.inOut' }, 0.35 + i * 0.28);
      });
      stag(tl, $$('.step4', el), 0.45, { y: 40 * u, duration: 0.8, stagger: 0.12 });
    });
    reveal($('[data-block="field"]'), 'top 74%', (tl, el) => {
      const ph = $('.field__phone', el);
      stag(tl, $('.field__card', el), 0, { y: 48 * u, duration: 0.9 });
      tl.from(ph, { opacity: 0, y: 80 * u, scale: 0.94, duration: 1.1, ease: 'power3.out' }, 0.15);
      scan(tl, ph, 0.7);
      stag(tl, [$('.field__label', el), $('.h1', el), $('.field__text', el)], 0.3, { y: 20 * u, stagger: 0.12 });
      stag(tl, $$('.field__items li', el), 0.55, { x: 24 * u, y: 0, stagger: 0.18 });
      tl.from([$('.field__logo', el), $('.field__card .btn', el)], { opacity: 0, duration: 0.6, ease: 'none', stagger: 0.1 }, 0.9);
    });
    // build 5: the chip and the headline, then the four cards one after another: the card, its picture sliding in from
    // the lower right, its text and button; the skill cards come up one by one
    reveal($('[data-block="work"]'), 'top 76%', (tl, el) => {
      stag(tl, [...$('.work__head', el).children], 0, { y: 20 * u, stagger: 0.1 });
      // build 10: the AI operator comes first: the card, its text, the O, the line drawn from it, then the three events
      // one after another, as notifications arrive
      $$('.wcard', el).forEach((c, i) => {
        const at = 0.2 + i * 0.12, vis = $('.wcard__vis', c), ai = $('[data-aiops]', c);
        stag(tl, c, at, { y: 40 * u, duration: 0.8 });
        if (vis) tl.from(vis, { opacity: 0, x: 48 * u, y: 36 * u, duration: 1.1, ease: 'power3.out' }, at + 0.15);
        if (ai) {
          tl.from($('.aiops__o', ai), { opacity: 0, scale: 0.6, duration: 0.7, ease: 'back.out(1.7)' }, at + 0.3)
            .from($('.aiops__line', ai), { scaleX: 0, duration: 0.9, ease: 'power2.inOut' }, at + 0.5)
            .from($$('.anote', ai), { opacity: 0, y: 22 * u, scale: 0.94, duration: 0.6, ease: 'back.out(1.6)', stagger: 0.32 }, at + 0.7);
        }
        stag(tl, [...$('.wcard__text', c).children, $('.btn', c)], at + 0.25, { y: 14 * u, duration: 0.6, stagger: 0.07 });
        const sk = $$('.skill', c);
        if (sk.length) tl.from(sk, { opacity: 0, y: 70 * u, duration: 0.8, ease: 'back.out(1.4)', stagger: 0.12 }, at + 0.4);
      });
    });
    reveal($('[data-block="sol"]'), 'top 76%', (tl, el) => {
      stag(tl, [...$('.sol__row .sol__intro', el).children], 0, { y: 16 * u, stagger: 0.08 });
      stag(tl, $('.sol__cards', el), 0.15, { y: 48 * u, duration: 0.9 });          // build 6: the row comes in as one (its cards move on their own)
    });
    // the interactive building view: the block, its text, the line to the Live Map, the map and its events one after another
    reveal($('[data-block="live"]'), 'top 76%', (tl, el) => {
      tl.from($('.live', el), { opacity: 0, y: 40 * u, duration: 0.9, ease: 'power3.out' }, 0)
        .from($('.live__bg', el), { scale: 1.05, duration: 1.6, ease: 'power2.out' }, 0);
      stag(tl, [...$('.live__copy', el).children], 0.3, { y: 16 * u, stagger: 0.1 });
      tl.from($('.live__link line', el), { attr: { x2: 0, y2: 99.83 }, duration: 0.6, ease: 'power2.inOut' }, 0.5)
        .from($('.live__map', el), { opacity: 0, x: 24 * u, scale: 0.97, duration: 0.8, ease: 'power3.out' }, 0.6)
        .from($('.live__tag', el), { opacity: 0, scale: 0.8, duration: 0.4, ease: 'back.out(2)' }, 1.0)
        .from($$('.event', el), { opacity: 0, y: 10 * u, scale: 0.9, duration: 0.45, ease: 'back.out(1.8)', stagger: 0.55 }, 1.2)
        .from($('.live__go', el), { opacity: 0, y: 12 * u, duration: 0.5, ease: 'power2.out' }, 1.3);
    });
    reveal($('[data-block="voices"]'), 'top 72%', (tl, el) => {
      const words = $$('.w', el);
      tl.from($('.voices', el), { ...rise, y: 40 * u, duration: 0.9, ease: 'power3.out' }, 0)
        .from($('.voices__eyebrow', el), { opacity: 0, duration: 0.5, ease: 'none' }, 0.3)
        .from(words, { opacity: 0, y: 18 * u, duration: 0.5, ease: 'power2.out', stagger: 0.045 }, 0.4)
        .from($('.voices__lead figcaption', el), { ...rise, y: 10 * u, duration: 0.5 }, 0.5 + words.length * 0.045)
        .from($('.voices__rule', el), { scaleX: 0, duration: 0.9, ease: 'power2.inOut' }, 0.6 + words.length * 0.045)
        .from($$('.voices__more li', el), { ...rise, y: 16 * u, duration: 0.6, stagger: 0.12 }, 0.8 + words.length * 0.045);
    });
    reveal($('[data-block="ai"]'), 'top 76%', (tl, el) => {
      tl.from([$('.ai__chip', el), $('.h1', el)], { ...rise, y: 20 * u, stagger: 0.1 }, 0);
      $$('.ai', el).forEach((c, i) => {
        stag(tl, c, 0.2 + i * 0.09, { y: 32 * u });
        tl.from($('.icobox', c), { scale: 0.4, duration: 0.45, ease: 'back.out(2.2)' }, 0.35 + i * 0.09);
      });
      stag(tl, $('.econ', el), 0.6, { y: 32 * u, duration: 0.8 });
      stag(tl, $$('.econ__col', el), 0.85, { y: 12 * u, stagger: 0.1 });
      tl.fromTo($$('.econ__rule', el), { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: 'power2.inOut', stagger: 0.1 }, 1.05);   // build 6: the lines draw in
    });
    reveal($('[data-block="deploy"]'), 'top 76%', (tl, el) => {
      tl.from([$('.dep__chip', el), $('.h1', el)], { ...rise, y: 20 * u, stagger: 0.1 }, 0);
      stag(tl, $$('.dep', el), 0.15, { y: 36 * u, stagger: 0.12 });
      tl.from($('.dep__num b', el), { opacity: 0, scale: 0.8, transformOrigin: '0 50%', duration: 0.6, ease: 'back.out(1.8)' }, 0.45)
        .from($$('.dep__types li', el), { opacity: 0, x: -14 * u, duration: 0.4, ease: 'power2.out', stagger: 0.07 }, 0.55)
        .from($$('.dep__envs li', el), { opacity: 0, y: 10 * u, duration: 0.4, ease: 'power2.out', stagger: 0.08 }, 0.65)
        .from($$('.dep__bar', el), { scaleX: 0, duration: 0.9, ease: 'power2.out', stagger: 0.15 }, 0.75);
    });
    reveal($('[data-block="faq"]'), 'top 74%', (tl, el) => {
      stag(tl, [...$('.faq__intro', el).children], 0, { y: 16 * u, stagger: 0.1 });
      stag(tl, $$('.faq', el), 0.2, { y: 16 * u, duration: 0.5, stagger: 0.07 });
    });
    reveal($('[data-block="go"]'), 'top 80%', (tl, el) => {
      tl.from($('.go__head', el), { ...rise, y: 16 * u }, 0);
      $$('.go__steps li', el).forEach((li, i) => {
        tl.from($('.numbox', li), { opacity: 0, scale: 0.4, duration: 0.45, ease: 'back.out(2.2)' }, 0.2 + i * 0.18)
          .from($('div', li), { ...rise, y: 14 * u, duration: 0.6 }, 0.28 + i * 0.18);
      });
    });
    reveal($('[data-block="cta"]'), 'top 72%', (tl, el) => {
      stag(tl, $('.cta', el), 0, { y: 48 * u, duration: 0.9 });
      $$('.tile:not(.tile--olivaw)', el).forEach((t, i) => tl.from(t, { opacity: 0, scale: 0.3, y: 20 * u, duration: 0.55, ease: 'back.out(1.8)' }, 0.3 + [3, 0, 1, 2][i] * 0.1));
      tl.from($('.tile--olivaw', el), { opacity: 0, scale: 0.3, rotation: -120, duration: 0.8, ease: 'back.out(1.6)' }, 0.75);
      stag(tl, [$('.cta__title', el), $('.cta__sub', el), $('.cta .btn', el)], 0.6, { y: 20 * u, stagger: 0.12 });
    });
  }

  /* ---------- the small scenes of the three cards ----------
     A scene is a handful of pictures (the kit's layers, home/media/scenes/) and what this page draws on top: dashed
     lines that grow, packets that run along them, pins. Each has a short entrance and then a quiet loop for as long as
     the pointer stays on the card. */
  let sceneData = null, lineId = 0;
  const loadScenes = () => sceneData || (sceneData = fetch(`${MEDIA}scenes/scenes.json?r=1`).then((r) => { if (!r.ok) throw new Error(`scenes ${r.status}`); return r.json(); }));
  function sceneParts(host, data, name = host.dataset.scene) {
    if (host._parts) return host._parts;
    const sc = data.scenes[name], [W, H] = data.size, L = {}, resets = [];
    sc.layers.forEach((l) => {
      const im = new Image();
      im.className = 'sc__l'; im.alt = ''; im.decoding = 'async'; im.draggable = false;
      im.src = `${MEDIA}scenes/${l.file}`;
      Object.assign(im.style, { left: `${l.box[0] / W * 100}%`, top: `${l.box[1] / H * 100}%`, width: `${l.box[2] / W * 100}%`, height: `${l.box[3] / H * 100}%` });
      host.append(im); L[l.name] = im;
    });
    const svg = svgEl('svg', { class: 'sc__svg', viewBox: `0 0 ${W} ${H}` }), defs = svgEl('defs'), drawn = [];
    svg.append(defs); host.append(svg);
    // a dashed line that can be drawn from its start: the dashes lie under a mask whose own line grows
    const line = (d) => {
      const id = `olv-sc-${++lineId}`;
      const mp = svgEl('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 8 });
      const mask = svgEl('mask', { id, maskUnits: 'userSpaceOnUse', x: -20, y: -20, width: W + 40, height: H + 40 });
      mask.append(mp); defs.append(mask);
      const path = svgEl('path', { d, fill: 'none', stroke: sc.ink, 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-dasharray': sc.dash.join(' '), mask: `url(#${id})` });
      svg.append(path);
      const len = path.getTotalLength();
      mp.setAttribute('stroke-dasharray', `${f2(len)} ${f2(len + 20)}`);
      const o = { p: 0, len, path, at: (t) => path.getPointAtLength(len * Math.min(1, Math.max(0, t))) };
      o.set = (p) => { o.p = p; mp.setAttribute('stroke-dashoffset', f2(len * (1 - p))); path.style.visibility = p > 0.001 ? 'visible' : 'hidden'; };
      o.set(0);
      drawn.push(o);
      return o;
    };
    // a packet: a small dot that runs along a path (a line of the scene or any path data); back: from its end to its start
    const packet = (d, back = false) => {
      const guide = typeof d === 'string' ? svgEl('path', { d, fill: 'none', stroke: 'none' }) : d.path;
      if (typeof d === 'string') svg.append(guide);
      const len = guide.getTotalLength(), dot = svgEl('circle', { r: 2.6, fill: sc.ink, opacity: 0 });
      svg.append(dot);
      const o = { t: 0, dot };
      o.set = (t) => { o.t = t; const q = guide.getPointAtLength(len * (back ? 1 - t : t)); dot.setAttribute('cx', f2(q.x)); dot.setAttribute('cy', f2(q.y)); dot.setAttribute('opacity', t <= 0 || t >= 1 ? 0 : Math.min(1, t * 8, (1 - t) * 8)); };
      drawn.push(o);
      return o;
    };
    // back to the start: the lines undrawn, the packets gone (a timeline that is wound back does not call them)
    // and whatever a scene asked to be set back (parts that its loop shows and hides)
    const clear = () => { drawn.forEach((o) => o.set(0)); resets.forEach((f) => f()); };
    host._parts = { sc, L, svg, line, packet, clear, resets, W, H };
    return host._parts;
  }
  const draw = (l, duration, ease = 'power1.inOut') => gsap.fromTo(l, { p: 0 }, { p: 1, duration, ease, onUpdate: () => l.set(l.p) });
  const run = (k, duration, ease = 'power1.in') => gsap.fromTo(k, { t: 0 }, { t: 1, duration, ease, onUpdate: () => k.set(k.t) });
  const SCENES = {
    // Connect: packets run from the robots into the O, the O turns, the line to the door draws, the green dot switches on
    connect2({ L, line, packet, sc }, tl, loop, u) {
      const bots = [L['robot-delivery'], L['robot-cleaner'], L['robot-service']];
      const lines = ['robot-1', 'robot-2', 'robot-3'].map((n) => line(sc.lines[n])), door = line(sc.lines.door);
      const first = lines.map((l) => packet(l)), again = lines.map((l) => packet(l));
      tl.from(bots, { autoAlpha: 0, y: 10 * u, duration: 0.45, ease: 'power2.out', stagger: 0.09 }, 0)
        .from(L.door, { autoAlpha: 0, duration: 0.5, ease: 'none' }, 0.1)
        .from([L['hub-ring'], L['hub-o']], { autoAlpha: 0, scale: 0.5, duration: 0.5, ease: 'back.out(1.8)' }, 0.2);
      lines.forEach((l, i) => { tl.add(draw(l, 0.45), 0.55 + i * 0.1); tl.add(run(first[i], 0.7), 1.0 + i * 0.14); });
      tl.to(L['hub-o'], { rotation: 360, duration: 1.1, ease: 'power2.inOut' }, 1.5)
        .add(draw(door, 0.5), 2.1)
        .from(L['live-door'], { autoAlpha: 0, scale: 0, duration: 0.45, ease: 'back.out(2.5)' }, 2.55);
      again.forEach((k, i) => loop.add(run(k, 0.8), 0.5 + i * 0.5));
      loop.to(L['live-door'], { scale: 1.14, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 1.9);
    },
    // Control: the tablet appears, the robots rise one by one, the status dots pop up, the chip slides out
    control2({ L, svg, sc }, tl, loop, u) {
      const bots = [L['robot-delivery'], L['robot-service'], L['robot-cleaner']];
      const pins = ['delivery', 'cleaner', 'service'].map((n) => { const [x1, y1, x2, y2] = sc.pins[n]; const e = svgEl('line', { x1, y1, x2, y2, stroke: sc.pin, 'stroke-width': 1.5, 'stroke-linecap': 'round' }); svg.append(e); return e; });
      const dots = [L['status-delivery'], L['status-cleaner']];
      tl.from(L.tablet, { autoAlpha: 0, y: 14 * u, duration: 0.55, ease: 'power2.out' }, 0)
        .from(bots, { autoAlpha: 0, y: 16 * u, duration: 0.45, ease: 'back.out(1.6)', stagger: 0.16 }, 0.35)
        .from(pins.slice(0, 2), { autoAlpha: 0, duration: 0.25, ease: 'none', stagger: 0.18 }, 1.0)
        .from(dots, { autoAlpha: 0, scale: 0, duration: 0.4, ease: 'back.out(2.5)', stagger: 0.18 }, 1.05)
        .from(pins[2], { autoAlpha: 0, duration: 0.25, ease: 'none' }, 1.5)
        .fromTo(L.chip, { autoAlpha: 0, x: -14 * u, clipPath: 'inset(0% 100% 0% 0%)' }, { autoAlpha: 1, x: 0, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.55, ease: 'power3.out' }, 1.55);
      dots.forEach((d, i) => loop.to(d, { scale: 1.14, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 0.4 + i * 0.5));
    },
    // Upskill: the robot blinks, the skills drop in from above, packets enter the port
    upskill2({ L, svg, line, packet, sc }, tl, loop, u) {
      const skills = [L['skill-1'], L['skill-2'], L['skill-3']];
      const lines = ['skill-1', 'skill-2', 'skill-3'].map((n) => line(sc.lines[n])), trunk = line(sc.lines.trunk);
      const merge = svgEl('circle', { cx: sc.merge[0], cy: sc.merge[1], r: sc.merge[2], fill: sc.ink }), arrow = svgEl('path', { d: sc.arrow, fill: sc.ink });
      svg.append(merge, arrow);
      const lids = sc.blink.eyes.map(([cx, cy]) => { const e = svgEl('ellipse', { cx, cy, rx: sc.blink.lid[0], ry: sc.blink.lid[1], fill: sc.blink.fill }); svg.append(e); return e; });
      const way = (n) => `${sc.lines[n]}${sc.lines.trunk.replace(/^M[^LC]+/, '')}`;         // a skill's line and the trunk as one path
      const first = ['skill-1', 'skill-2', 'skill-3'].map((n) => packet(way(n))), again = ['skill-1', 'skill-2', 'skill-3'].map((n) => packet(way(n)));
      const blink = (t, at) => t.fromTo(lids, { scaleY: 0 }, { scaleY: 1, duration: 0.09, ease: 'power1.in', yoyo: true, repeat: 1, repeatDelay: 0.05, transformOrigin: '50% 0%' }, at);
      gsap.set(lids, { scaleY: 0, transformOrigin: '50% 0%' });
      tl.from(L.buddy, { autoAlpha: 0, y: 12 * u, duration: 0.5, ease: 'power2.out' }, 0);
      blink(tl, 0.55);
      tl.from(skills, { autoAlpha: 0, y: -22 * u, duration: 0.5, ease: 'back.out(1.7)', stagger: 0.12 }, 0.35);
      lines.forEach((l, i) => tl.add(draw(l, 0.4), 0.85 + i * 0.1));
      tl.from(merge, { autoAlpha: 0, scale: 0, transformOrigin: '50% 50%', duration: 0.3, ease: 'back.out(2.5)' }, 1.3)
        .add(draw(trunk, 0.3), 1.4)
        .from(arrow, { autoAlpha: 0, duration: 0.2, ease: 'none' }, 1.65);
      first.forEach((k, i) => tl.add(run(k, 0.75), 1.75 + i * 0.16));
      again.forEach((k, i) => loop.add(run(k, 0.85), 0.4 + i * 0.55));
      blink(loop, 2.1);
    },
    // Fleet control (white on blue): the hub and the robots come in, the lines draw from the hub out; then packets run
    // from each robot into the hub, and the halo answers each one
    fleet3({ L, line, packet, sc }, tl, loop, u) {
      const bots = ['robot-delivery', 'robot-service', 'robot-cleaner', 'robot-logistics'].map((n) => L[n]);
      const lines = ['robot-1', 'robot-2', 'robot-3', 'robot-4'].map((n) => line(sc.lines[n]));
      const packets = lines.map((l) => packet(l, true));
      tl.from([L.halo, L.hub], { autoAlpha: 0, scale: 0.6, transformOrigin: '50% 50%', duration: 0.5, ease: 'back.out(1.7)', stagger: 0.08 }, 0)
        .from(bots, { autoAlpha: 0, y: 10 * u, duration: 0.45, ease: 'power2.out', stagger: 0.08 }, 0.1);
      lines.forEach((l, i) => tl.add(draw(l, 0.4), 0.45 + i * 0.08));
      packets.forEach((k, i) => {
        loop.add(run(k, 0.7), 0.2 + i * 0.45);
        loop.fromTo(L.halo, { scale: 1 }, { scale: 1.12, duration: 0.18, ease: 'power1.out', yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false }, 0.9 + i * 0.45);
      });
    },
    // Building integration (white on blue): the node and its plug come in, then the door, the lift and the robot; the
    // lines draw from the node; packets run from the node to each of them in turn
    building3({ L, line, packet, sc }, tl, loop, u) {
      const ends = [L.door, L.lift, L['robot-delivery']];
      const lines = ['door', 'lift', 'robot'].map((n) => line(sc.lines[n]));
      const packets = lines.map((l) => packet(l));
      tl.from([L.node, L.icon], { autoAlpha: 0, scale: 0.5, transformOrigin: '50% 50%', duration: 0.45, ease: 'back.out(2)', stagger: 0.06 }, 0)
        .from(ends, { autoAlpha: 0, y: 10 * u, duration: 0.45, ease: 'power2.out', stagger: 0.1 }, 0.15);
      lines.forEach((l, i) => tl.add(draw(l, 0.4), 0.5 + i * 0.1));
      packets.forEach((k, i) => {
        loop.fromTo(L.icon, { scale: 1 }, { scale: 1.2, duration: 0.15, yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false }, 0.15 + i * 0.6);
        loop.add(run(k, 0.65), 0.25 + i * 0.6);
      });
    },
    // AI operations (white on blue): an issue at the robot (the amber dot) goes to the AI; one is solved automatically
    // (the green dot at the tick), the next one is handed over to the operator
    aiops3({ L, svg, line, packet, sc, resets }, tl, loop, u) {
      const lin = line(sc.lines.in), res = line(sc.lines.resolved), esc = line(sc.lines.escalated);
      const dot = (k) => { const [cx, cy, r, fill] = sc.dots[k]; const e = svgEl('circle', { cx, cy, r, fill }); svg.append(e); return e; };
      const issue = dot('issue'), solved = dot('resolved');
      const pIn = [packet(lin), packet(lin)], pRes = packet(res), pEsc = packet(esc);
      const pop = (el, at, k = 1.3) => loop.fromTo(el, { scale: 1 }, { scale: k, duration: 0.16, yoyo: true, repeat: 1, transformOrigin: '50% 50%', immediateRender: false }, at);
      gsap.set(solved, { scale: 0, transformOrigin: '50% 50%' });
      resets.push(() => gsap.set(solved, { scale: 0 }));
      tl.from(L['robot-service'], { autoAlpha: 0, y: 10 * u, duration: 0.45, ease: 'power2.out' }, 0)
        .from(issue, { scale: 0, transformOrigin: '50% 50%', duration: 0.35, ease: 'back.out(2.5)' }, 0.35)
        .add(draw(lin, 0.3), 0.5)
        .from([L.flow, L['icon-ai']], { autoAlpha: 0, scale: 0.85, transformOrigin: '50% 50%', duration: 0.45, ease: 'power2.out' }, 0.6)
        .add(draw(res, 0.45), 0.95).add(draw(esc, 0.45), 1.0)
        .from([L['icon-tick'], L['icon-user']], { autoAlpha: 0, scale: 0.6, transformOrigin: '50% 50%', duration: 0.35, ease: 'back.out(2)', stagger: 0.08 }, 1.3);
      pop(issue, 0, 1.35);
      loop.add(run(pIn[0], 0.45), 0.2);
      pop(L['icon-ai'], 0.65, 1.25);
      loop.add(run(pRes, 0.6), 0.75)
        .fromTo(solved, { scale: 0 }, { scale: 1, duration: 0.3, ease: 'back.out(2.5)', immediateRender: false }, 1.35)
        .to(solved, { scale: 0, duration: 0.25, ease: 'power1.in' }, 2.3);
      pop(issue, 2.0, 1.35);
      loop.add(run(pIn[1], 0.45), 2.2);
      pop(L['icon-ai'], 2.65, 1.25);
      loop.add(run(pEsc, 0.6), 2.75);
      pop(L['icon-user'], 3.35, 1.2);
    },
  };
  // one scene in a host: its entrance, then its loop; play() starts it from the beginning, stop() holds it
  function makeScene(host, name, data, u, reduce) {
    const parts = sceneParts(host, data, name);
    let tl, loop;
    const ctx = gsap.context(() => {
      tl = gsap.timeline({ paused: true, onComplete: () => { if (!reduce) loop.restart(); } });
      loop = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 0.9 });
      SCENES[name](parts, tl, loop, u);
    });
    const start = () => { loop.pause(0, false); tl.pause(0, false); parts.clear(); };
    return {
      parts,
      play() { start(); if (reduce) tl.progress(1, false); else tl.play(0); },
      stop() { tl.pause(); loop.pause(); },
      hold(t) { start(); tl.pause(t, false); },
      kill() { ctx.revert(); $$('.sc__svg', host).forEach((e) => e.remove()); $$('.sc__l', host).forEach((e) => e.remove()); host._parts = null; },
    };
  }
  function scenes(reduce, touch) {
    const hosts = $$('.cap [data-scene]'), live = [];
    let dead = false;
    loadScenes().then((data) => {
      if (dead) return;
      hosts.forEach((host) => {
        const name = host.dataset.scene, card = host.closest('.cap');
        if (!SCENES[name] || !card) return;
        const sc = makeScene(host, name, data, pu, reduce);
        let off = 0;
        const on = () => { clearTimeout(off); card.classList.add('is-live'); sc.play(); };
        const out = () => { card.classList.remove('is-live'); clearTimeout(off); off = setTimeout(() => sc.stop(), 320); };
        const item = { host, card, sc, on, out, st: null };
        if (touch) item.st = ScrollTrigger.create({ trigger: card, start: 'top 62%', end: 'bottom 38%', onToggle: (s) => (s.isActive ? on() : out()) });
        else { card.addEventListener('pointerenter', on); card.addEventListener('pointerleave', out); card.addEventListener('focusin', on); card.addEventListener('focusout', out); }
        live.push(item);
      });
    }).catch((e) => console.warn('scenes:', e));
    // for the checks: hold a scene at a second of its entrance, or let it go
    api.scene = (name, time) => {
      const it = live.find((x) => x.host.dataset.scene === name);
      if (!it) return false;
      if (time == null) { it.out(); return true; }
      it.card.classList.add('is-live'); it.sc.hold(time);
      return true;
    };
    return () => {
      dead = true;
      live.forEach((it) => {
        it.card.removeEventListener('pointerenter', it.on); it.card.removeEventListener('pointerleave', it.out);
        it.card.removeEventListener('focusin', it.on); it.card.removeEventListener('focusout', it.out);
        if (it.st) it.st.kill();
        it.card.classList.remove('is-live');
        it.sc.kill();
      });
    };
  }

  /* ---------- the dashed line that the scroll draws ----------
     One leading line (Electric Blue, 1.5 px, dashes 6 / 6) runs in the gaps between the blocks: from under the hero to
     the headline, on into the first bar of the numbers, from two bars as two lines that meet, from the three cards as
     three lines that meet and go on to the O of the logo, from the O on to the three cards, from there to the film, and
     from the film to the headline of "Three capabilities" (build 2).
     Build 4: the part the scroll has not reached is not shown (it stood at 20 % before), so the line comes out of
     nothing. A pen follows the scroll at 64 % of the height of the window:
     every line is drawn down to the height of the pen, with a signal dot at its end. The route is worked out from where
     the blocks really are, so it follows any width of the window. */
  function scrollLine(reduce) {
    const svg = $('[data-line]');
    if (!svg) return () => {};
    let P = [], pen = -1e6, target = -1e6, raf = 0, last = 0, held = null, dead = false;
    const place = (el) => {                              // where a block lies on the page (its layout box: a block that is still coming in counts where it will stand)
      let x = 0, y = 0;
      for (let n = el; n && n !== pg; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      return { l: x, t: y, w: el.offsetWidth, h: el.offsetHeight, r: x + el.offsetWidth, b: y + el.offsetHeight, cx: x + el.offsetWidth / 2 };
    };
    function route() {
      pg.classList.add('is-measure');                  // build 5: the head of the questions in its own place, not where it is held
      try { return way(); } finally { pg.classList.remove('is-measure'); }
    }
    function way() {
      const u = pu, W = pg.offsetWidth, pr = pg.getBoundingClientRect();
      const stats = $('.stats'), sr = stats.getBoundingClientRect();
      const bar = Math.max(1, u), railX = sr.left - pr.left + bar / 2, statTop = sr.top - pr.top, statBot = statTop + sr.height;
      const barX = (i) => railX + i * (428 + 16) * u;
      const head = place($('.display')), lead = place($('.lead')), aud = $$('.aud__card').map(place), logo = place($('.brand__logo')), caps = $$('.cap').map(place), intro = place($('.video__intro'));
      const oD = logo.w * 110 / 436, oX = logo.l + oD / 2;                // the O of the logo: its size and its middle
      const out = [], add = (d, a, b, o) => out.push({ d, a, b, ...o });
      const S = (p, q, k = 0.5) => { const dy = (q[1] - p[1]) * k; return `M${f2(p[0])} ${f2(p[1])}C${f2(p[0])} ${f2(p[1] + dy)} ${f2(q[0])} ${f2(q[1] - dy)} ${f2(q[0])} ${f2(q[1])}`; };
      const V = (p, q) => `M${f2(p[0])} ${f2(p[1])}L${f2(q[0])} ${f2(q[1])}`;
      // 1 · from under the hero to the headline
      add(S([W / 2, 24 * u], [railX, head.t - 31 * u]), 'port', 'end');
      // 2 · on from the lead into the first bar of the numbers
      add(V([railX, lead.b + 24 * u], [railX, statTop]), 'port', 'end');
      // 3 · the second and the fourth bar send a line each; they meet under the third and go on as one to the middle card
      const m1 = [barX(2), statBot + (aud[1].t - statBot) * 0.56];
      add(S([barX(1), statBot], m1), null, null); add(S([barX(3), statBot], m1), null, 'merge'); add(V(m1, [m1[0], aud[1].t]), null, 'end');
      // 4 · the three cards send a line each; they meet and go on as one to the O of the logo
      const m2 = [aud[1].cx, aud[1].b + 86 * u];
      aud.forEach((c, i) => add(i === 1 ? V([c.cx, c.b], m2) : S([c.cx, c.b], m2), 'port', i === 2 ? 'merge' : null));
      add(S(m2, [oX, logo.t - 16 * u]), null, 'end');
      // 5 · from the O on to the three cards: one line that parts in three
      const m3 = [caps[1].cx, caps[1].t - 95 * u];
      add(S([oX, logo.t + oD + 16 * u], m3), 'port', 'merge');
      caps.forEach((c, i) => add(i === 1 ? V(m3, [c.cx, c.t]) : S(m3, [c.cx, c.t]), null, 'end'));
      // 6 · from the middle card to the film
      add(S([caps[1].cx, caps[1].b], [railX, intro.t - 24 * u]), 'port', 'end');
      // 7 · from under the film to the headline of "Three capabilities": where the headline stands before the stage holds it
      const fl = $('[data-flow]');
      if (fl) {
        const player = place($('.player')), sec = place(fl), pin = $('.fl__pin', fl), bx = $('.fl__box', fl);
        const headTop = fl.dataset.mode === 'stage' ? sec.t + (pin.offsetHeight - bx.offsetHeight) / 2 : sec.t + $('.fl__head', fl).offsetTop;
        add(S([player.cx, player.b + 24 * u], [railX, headTop - 31 * u]), 'port', 'end');
      }
      // ---------- build 3: on through the lower half, down to the O of "Get Started!"
      const one = (s) => $(s), at = (s) => { const e = one(s); return e ? place(e) : null; };
      const photo = at('.s-photo'), youH = at('#h-you'), youL = at('.you__lead'), auds = $$('.aud2').map(place);
      if (photo && youH && auds.length === 3) {
        // 8 · from under the photo to the middle of "What Olivaw does for you"
        add(S([railX, photo.b + 24 * u], [W / 2, youH.t - 24 * u]), 'port', 'end');
        // 9 · from under its lead one line parts in three, to the three cards
        const m4 = [W / 2, youL.b + 40 * u];
        add(V([W / 2, youL.b + 14 * u], m4), 'port', 'merge');
        auds.forEach((c, i) => add(i === 1 ? V(m4, [c.cx, c.t]) : S(m4, [c.cx, c.t]), null, 'end'));
        // 10 · from the first card to the first step; 11 · along the track from step to step; 12 · from the last step into its card
        const boxes = $$('.four__track .numbox').map(place), steps4 = $$('.step4').map(place);
        if (boxes.length === 4 && steps4.length === 4) {
          const ty = boxes[0].t + boxes[0].h / 2;
          add(S([auds[0].cx, auds[0].b], [boxes[0].cx, boxes[0].t - 8 * u]), 'port', 'end');
          for (let i = 0; i < 3; i++) add(`M${f2(boxes[i].r + 8 * u)} ${f2(ty)}L${f2(boxes[i + 1].l - 8 * u)} ${f2(ty)}`, null, null, { span: 150 * u, delay: i * 150 * u });
          add(S([boxes[3].cx, boxes[3].b + 6 * u], [steps4[3].cx, steps4[3].t - 6 * u]), null, 'end', { span: 60 * u, delay: 450 * u });
          // 13 · from the last card to the field service card
          const fieldC = at('.field__card'), fieldL = at('.field__label');
          if (fieldC && fieldL) {
            add(S([steps4[3].cx, steps4[3].b + 16 * u], [fieldL.l + 12 * u, fieldC.t - 16 * u]), 'port', 'end');
            // 14 · from the field service card to "See Olivaw at work." (build 5: over its chip "Product preview")
            const workC = at('.work__head .chip'), works = $$('.wcard').map(place);
            add(S([W / 2, fieldC.b + 16 * u], [railX, workC.t - 16 * u]), 'port', 'end');
            // 15 · from the cards to "Our solution"
            const chip = at('.sol__row .chip');
            const workB = Math.max(...works.map((w) => w.b));
            add(S([W / 2, workB + 16 * u], [railX, chip.t - 24 * u]), 'port', 'end');
            // 16 · from under the photos to the interactive building view (over its chip), 17 · from there to the voices
            // (build 6: the cards move, so the line leaves from under the middle of the second place of the row)
            const sv = at('.sol__view'), live = at('.live'), liveChip = at('.live__chip'), voices = at('.voices');
            add(S([sv.l + (428 + 16 + 214) * u, sv.b + 14 * u], [liveChip.l + 16 * u, live.t - 14 * u]), 'port', 'end');
            add(S([W / 2, live.b + 14 * u], [voices.l + 64 * u, voices.t - 14 * u]), 'port', 'end');
            // 18 · from the voices to the chip of the AI block, 19 · from its dark panel straight down to "Plug & Play",
            // 20 · from the three cards to the questions
            const aiC = at('.ai__chip'), econ = at('.econ'), depC = at('.dep__chip'), dep = at('.deploy'), faqC = at('.faq__chip'), faqL = at('.faq__list');
            const goH = at('.go__head'), goS = $$('.go__steps li').map(place), tile = at('.tile--olivaw');
            add(S([W / 2, voices.b + 16 * u], [railX, aiC.t - 16 * u]), 'port', 'end');
            add(V([W / 2, econ.b + 16 * u], [W / 2, depC.t - 16 * u]), 'port', 'end');
            add(S([W / 2, dep.b + 16 * u], [railX, faqC.t - 16 * u]), 'port', 'end');
            // 21 · from the last question to "Get started in 3 steps."
            add(S([faqL.cx, faqL.b + 16 * u], [W / 2, goH.t - 16 * u]), 'port', 'end');
            // 22 · the three steps send a line each; they meet and go on as one into the O of "Get Started!", where every line ends
            const goB = Math.max(...goS.map((x) => x.b)), m5 = [W / 2, goB + (tile.t - goB) * 0.42];
            goS.forEach((c, i) => add(i === 1 ? V([c.cx, c.b + 16 * u], m5) : S([c.cx, c.b + 16 * u], m5), 'port', i === 2 ? 'merge' : null));
            add(V(m5, [tile.cx, tile.t - 14 * u]), null, 'merge');
          }
        }
      }
      return out;
    }
    function build() {
      if (dead) return;
      const u = pu, R = { port: 4.5 * u, end: 3 * u, merge: 5.5 * u, signal: 5.5 * u };
      svg.replaceChildren();
      const defs = svgEl('defs');
      svg.append(defs);
      P = route().map((r, i) => {
        const id = `olv-line-${i}`, mp = svgEl('path', { d: r.d, fill: 'none', stroke: '#fff', 'stroke-width': f2(12 * u) }), mask = svgEl('mask', { id, maskUnits: 'userSpaceOnUse' });
        mask.append(mp); defs.append(mask);
        const ghost = svgEl('path', { class: 'ln ln--ghost', d: r.d }), ink = svgEl('path', { class: 'ln', d: r.d, mask: `url(#${id})` });
        svg.append(ghost, ink);
        const len = ghost.getTotalLength(), bb = ghost.getBBox(), pad = 12 * u;
        Object.entries({ x: bb.x - pad, y: bb.y - pad, width: bb.width + 2 * pad, height: bb.height + 2 * pad }).forEach(([k, v]) => mask.setAttribute(k, f2(v)));
        mp.setAttribute('stroke-dasharray', `${f2(len)} ${f2(len + 2 * pad)}`);
        const N = 40, ys = [], ls = [];                       // the height of the line along its length, to find how far the pen has come
        for (let k = 0; k <= N; k++) { const l = len * k / N; ys.push(ghost.getPointAtLength(l).y); ls.push(l); }
        const a = ghost.getPointAtLength(0), b = ghost.getPointAtLength(len), dots = {};
        if (r.a) dots.a = svgEl('circle', { class: `ln-dot ln-dot--${r.a}`, cx: f2(a.x), cy: f2(a.y), r: f2(R[r.a]) });
        if (r.b) dots.b = svgEl('circle', { class: `ln-dot ln-dot--${r.b}`, cx: f2(b.x), cy: f2(b.y), r: f2(R[r.b]) });
        return { mp, ink, guide: ghost, len, ys, ls, y0: ys[0], y1: ys[N], span: r.span, delay: r.delay || 0, dots, sig: svgEl('circle', { class: 'ln-dot ln-dot--signal', r: f2(R.signal) }), p: -1 };
      });
      P.forEach((p) => svg.append(...Object.values(p.dots)));
      P.forEach((p) => svg.append(p.sig));
      paint(true);
    }
    function paint(force) {
      for (const p of P) {
        let t;
        if (p.span) t = Math.max(0, Math.min(1, (pen - p.y0 - p.delay) / p.span));   // a part that runs sideways: drawn over a stretch of the pen's way
        else if (pen <= p.y0) t = 0;
        else if (pen >= p.y1) t = 1;
        else { let i = 1; while (p.ys[i] < pen) i++; const k = (pen - p.ys[i - 1]) / ((p.ys[i] - p.ys[i - 1]) || 1); t = (p.ls[i - 1] + k * (p.ls[i] - p.ls[i - 1])) / p.len; }
        if (!force && t === p.p) continue;
        p.p = t;
        p.mp.setAttribute('stroke-dashoffset', f2(p.len * (1 - t)));
        p.ink.style.visibility = t > 0 ? 'visible' : 'hidden';
        if (p.dots.a) p.dots.a.classList.toggle('on', t > 0);
        if (p.dots.b) p.dots.b.classList.toggle('on', t >= 1);
        const run = t > 0 && t < 1 && !reduce;
        p.sig.classList.toggle('on', run);
        if (run) { const q = p.guide.getPointAtLength(p.len * t); p.sig.setAttribute('cx', f2(q.x)); p.sig.setAttribute('cy', f2(q.y)); }
      }
    }
    function frame(now) {
      raf = 0;
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
      pen += (target - pen) * (1 - Math.exp(-dt / 0.11));        // the pen follows the scroll softly
      if (Math.abs(target - pen) < 0.4) pen = target; else raf = requestAnimationFrame(frame);
      paint();
    }
    const aim = () => {
      if (reduce) { pen = target = 1e9; paint(); return; }
      target = held != null ? held * pg.offsetHeight : window.innerHeight * PEN - pg.getBoundingClientRect().top;
      if (pen < -1e5) pen = target;                              // the first time: no run-up from the top
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    };
    let again = 0;
    const rebuild = () => { cancelAnimationFrame(again); again = requestAnimationFrame(() => { build(); aim(); }); };
    const ro = new ResizeObserver(rebuild);
    ro.observe(pg);
    window.addEventListener('scroll', aim, { passive: true });
    window.addEventListener('resize', aim);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(rebuild);
    heroReady.then(rebuild);
    build(); aim();
    api.line = (share) => { held = share == null ? null : share; aim(); if (held != null) { pen = target; paint(); } return P.map((p) => f2(p.p)); };
    return () => {
      dead = true;
      ro.disconnect(); cancelAnimationFrame(raf); cancelAnimationFrame(again);
      window.removeEventListener('scroll', aim); window.removeEventListener('resize', aim);
      svg.replaceChildren();
    };
  }

  /* ---------- three capabilities, one orchestration layer ----------
     On a wide screen with motion the block is a stage: it is (1 + len) heights of the window high and its box stays in
     the window (position: sticky) while the scroll runs the sequence. Everything follows one number p, the heights of
     the window scrolled since the box began to hold (smoothed a little), so the sequence runs both ways and never ends
     half done:
       0 … steps[0]          the three segments light, the pictures still
       steps[0], [1], [2]    01, 02, 03: the text on the left changes; the matching segment turns blue and its picture plays
       merge                 the segments fold into one thin layer (CSS, from --m), the headline gives way to the next one
       connect               the O and the functions on the layer, then one by one the robots and the building systems,
                             each with its dashed thread; once all are there, small signals travel to the layer
     Narrow screens: the texts and the segments stand in one column, each segment turns blue and plays while it is in
     the middle of the screen. Reduced motion: everything stands in the page, still and complete. */
  // build 6: about 0.42 of a window between two steps (build 5: 0.65). Build 7 (Pavel, 23 Nov): the fold and the
  // connection take less scroll (0.4 and 0.73 windows; build 6: 0.62 and 1.05) and the stage is 3.6 windows high
  // (build 6: 4.2); and the scroll comes to rest only on a whole picture: when a gesture ends inside the stage, the
  // page glides on to the next one in its direction (SNAP: the start, 01, 02, 03, everything connected). So there are
  // no half-folded screens to stop on: from 03 one gesture plays the fold and the connection through to the end.
  const FLOW = { len: 2.6, steps: [0.12, 0.54, 0.96], merge: [1.32, 1.72], connect: [1.72, 2.45] };
  const SNAP = [0, 0.33, 0.75, 1.14, 2.6];
  // places in the stage box (frame pixels; the box is 1920 x 713, its top is the top of the headline)
  // build 4: the capsule is the frame's of 22 Nov (173.2 high, round ends), longer to take thirteen systems (frame: 945 wide)
  const BOX = { h: 713, frame: [828.66, 340.91, 915.75, 372.21, 32], capsule: [659, 395.87, 1177, 173.2, 86.6], thread: [656.14, 805.87, 531.27] };
  // places in the diagram (frame pixels; the diagram box is 1920 x 481): the middle line of the layer, the bus of the
  // robots, the capsule round the layer, the middles of the system chips and the edges of their rows
  // the systems: two rows of chips (seven over the layer, six under it) spread over 1127 from x 690; their widths are the
  // same numbers as the --w of the chips in the page. y: the bottom of the upper row and the top of the lower one.
  const SYS = { left: 690, width: 1127, y: [95.87, 405.07], w: [[123, 153, 128, 151, 163, 205, 137], [113, 116, 187, 172, 208, 199]] };
  const SYS_X = SYS.w.map((ws) => { const g = (SYS.width - ws.reduce((a, b) => a + b, 0)) / (ws.length - 1); let x = SYS.left; return ws.map((w) => { const c = x + w / 2; x += w + g; return c; }); });
  const DIA = { cy: 250.47, bus: 453, rx: 419, r0: 58.47, rs: 96, cap: [659, 163.87, 1177, 173.2, 86.6], sys: [...SYS_X[0].map((x) => [x, 0]), ...SYS_X[1].map((x) => [x, 1])] };
  function flow(desk, reduce) {
    const sec = $('[data-flow]');
    if (!sec) return () => {};
    const stage = desk && !reduce, narrow = !desk;
    sec.dataset.mode = stage ? 'stage' : desk ? 'plain' : 'narrow';
    sec.style.setProperty('--len', FLOW.len);
    const box = $('.fl__box', sec), steps = $$('[data-step]', sec), segs = $$('[data-seg]', sec), lines = $('[data-flow-lines]', sec), thr = $('[data-flow-threads]', sec);
    const robots = $$('[data-robot]', sec), systems = $$('[data-system]', sec), final = $('[data-final]', sec);
    const tagR = $('.fl__tag--robots', sec), tagS = $('.fl__tag--systems', sec), tagL = $('.fl__tag--layer', sec), fn = [$('.fl__o', sec), ...$$('.fl__fn li', sec)];
    const clamp = (v) => Math.max(0, Math.min(1, v)), smooth = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
    let dead = false, bu = pu, inView = false;

    // ---- the drawings
    lines.replaceChildren(); thr.replaceChildren();
    const frame = svgEl('rect', { class: 'dash dash--frame' });
    const inG = svgEl('g'), tIn = svgEl('line', { class: 'dash dash--thread fl__in', x1: BOX.thread[0], y1: BOX.thread[2], x2: BOX.thread[1], y2: BOX.thread[2] });
    inG.append(tIn); lines.append(frame, inG);
    const rect = (el, [x, y, w, h, r]) => { el.setAttribute('x', f2(x)); el.setAttribute('y', f2(y)); el.setAttribute('width', f2(w)); el.setAttribute('height', f2(h)); el.setAttribute('rx', f2(Math.min(r, h / 2))); };
    rect(frame, BOX.frame);
    if (!stage) { const cap = svgEl('rect', { class: 'dash dash--frame' }); rect(cap, DIA.cap); thr.append(cap); }   // without the fold the capsule is drawn where it stands
    // a straight dashed thread that is drawn from its start by moving its end (its dashes stay put)
    const thread = (x1, y1, x2, y2) => {
      const e = svgEl('line', { class: 'dash dash--thread', x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2) });
      thr.append(e);
      const o = { e, t: -1, pts: [[x1, y1], [x2, y2]] };
      o.set = (t) => { if (t === o.t) return; o.t = t; e.setAttribute('x2', f2(lerp(x1, x2, t))); e.setAttribute('y2', f2(lerp(y1, y2, t))); e.style.visibility = t > 0 ? 'visible' : 'hidden'; };
      return o;
    };
    const rTh = robots.map((_, i) => thread(DIA.rx, DIA.r0 + DIA.rs * i, DIA.bus, DIA.r0 + DIA.rs * i));
    const bus = thread(DIA.bus, DIA.r0, DIA.bus, DIA.r0 + DIA.rs * (robots.length - 1));
    const into = thread(DIA.bus, DIA.cy, DIA.cap[0], DIA.cy);
    const sTh = systems.map((_, i) => { const [x, row] = DIA.sys[i]; return row === 0 ? thread(x, SYS.y[0], x, DIA.cap[1] - 4) : thread(x, SYS.y[1], x, DIA.cap[1] + DIA.cap[3] + 4); });

    // ---- the pictures of the segments: built when a segment is first shown blue
    const lives = segs.map(() => null);
    let liveOn = -1, want = -1;
    const live = (k) => {
      want = k;
      if (k === liveOn) return;
      if (liveOn >= 0 && lives[liveOn]) lives[liveOn].stop();
      liveOn = -1;
      if (k < 0 || reduce) return;
      const go = () => { if (dead || want !== k) return; liveOn = k; lives[k].play(); };
      if (lives[k]) go();
      else loadScenes().then((data) => { if (dead || lives[k]) { go(); return; } const host = $('[data-live]', segs[k]); lives[k] = makeScene(host, segs[k].dataset.scene, data, bu, reduce); go(); }).catch((e) => console.warn('flow scenes:', e));
    };
    const on = (k) => segs.forEach((s, i) => gsap.to(s, { '--on': i === k ? 1 : 0, duration: reduce ? 0 : 0.5, ease: 'power2.out', overwrite: 'auto' }));

    // ---- signals: once everything is connected, small dots run along the threads into the layer
    const ways = [...robots.map((_, i) => [[DIA.rx, DIA.r0 + DIA.rs * i], [DIA.bus, DIA.r0 + DIA.rs * i], [DIA.bus, DIA.cy], [DIA.cap[0] + 20, DIA.cy]]),
      ...systems.map((_, i) => { const [x, row] = DIA.sys[i]; return row === 0 ? [[x, SYS.y[0]], [x, DIA.cap[1] + 14]] : [[x, SYS.y[1]], [x, DIA.cap[1] + DIA.cap[3] - 14]]; })];
    const at = (w, t) => {                                      // a point at share t of the length of a polyline
      const seg = w.slice(1).map((q, i) => Math.hypot(q[0] - w[i][0], q[1] - w[i][1])), L = seg.reduce((a, b) => a + b, 0);
      let d = t * L, i = 0;
      while (i < seg.length - 1 && d > seg[i]) { d -= seg[i]; i++; }
      const k = seg[i] ? d / seg[i] : 0;
      return [lerp(w[i][0], w[i + 1][0], k), lerp(w[i][1], w[i + 1][1], k)];
    };
    let sig = null;
    const signals = (run) => {
      if (!run) { if (sig) sig.pause(); return; }
      if (!sig) {
        const dots = [0, 1, 2].map(() => { const c = svgEl('circle', { class: 'fl__sig', r: 3.5, opacity: 0 }); thr.append(c); return c; });
        const order = [0, 6, 2, 13, 4, 8, 1, 15, 3, 10, 17, 5, 12, 7, 16, 9, 14, 11];   // robots and systems taking turns
        sig = gsap.timeline({ repeat: -1, paused: true });
        order.forEach((w, n) => {
          const dot = dots[n % 3], o = { t: 0 };
          sig.to(o, { t: 1, duration: 1.1, ease: 'power1.inOut', onStart: () => dot.setAttribute('opacity', 1), onComplete: () => dot.setAttribute('opacity', 0),
            onUpdate: () => { const q = at(ways[w], o.t); dot.setAttribute('cx', f2(q[0])); dot.setAttribute('cy', f2(q[1])); dot.setAttribute('opacity', Math.min(1, o.t * 6, (1 - o.t) * 6).toFixed(2)); } }, n * 0.45);
        });
      }
      if (sig.paused()) sig.play();
    };

    // ---- the static layouts: everything stands where it is
    if (!stage) {
      [...rTh, bus, into, ...sTh].forEach((t) => t.set(1));
      if (narrow && !reduce) {
        // each segment turns blue and plays while it is in the middle of the screen
        const sts = segs.map((s, i) => ScrollTrigger.create({ trigger: s, start: 'top 62%', end: 'bottom 38%', onToggle: (st) => {
          if (st.isActive) { on(i); live(i); } else if (want === i) { on(-1); live(-1); } } }));
        return () => { dead = true; sts.forEach((x) => x.kill()); live(-1); lives.forEach((l) => l && l.kill()); segs.forEach((s) => { gsap.killTweensOf(s); s.style.removeProperty('--on'); }); lines.replaceChildren(); thr.replaceChildren(); delete sec.dataset.mode; };
      }
      return () => { dead = true; lines.replaceChildren(); thr.replaceChildren(); delete sec.dataset.mode; };
    }

    // ---- the stage
    const fit = () => {                                         // the box fits a low window: its own unit, never larger than the page's
      bu = Math.min(pu, Math.max(0.3, (window.innerHeight - 100) / BOX.h));
      box.style.setProperty('--pu', `${bu.toFixed(5)}px`);
      sec.style.setProperty('--box-h', `${(BOX.h * bu).toFixed(2)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    const S = { k: -1, m: -1, c: -1 }, vis = new Map();
    const show = (el, a, tf) => {                               // opacity and transform of one part, written only when they change
      const v = `${a.toFixed(3)}|${tf}`;
      if (vis.get(el) === v) return;
      vis.set(el, v); el.style.opacity = a.toFixed(3); el.style.transform = tf;
    };
    const win = (c, from, len) => smooth(clamp((c - from) / len));
    function render(p) {
      const k = p < FLOW.steps[0] ? 0 : p < FLOW.steps[1] ? 1 : p < FLOW.steps[2] ? 2 : 3;
      const m = smooth(clamp((p - FLOW.merge[0]) / (FLOW.merge[1] - FLOW.merge[0])));
      const c = clamp((p - FLOW.connect[0]) / (FLOW.connect[1] - FLOW.connect[0]));
      if (k !== S.k) {
        S.k = k;
        steps.forEach((el, i) => { el.classList.toggle('is-on', i === k - 1); el.classList.toggle('is-past', i < k - 1); });
        tIn.classList.toggle('is-on', k >= 1);
        on(k - 1);
      }
      if (m !== S.m) {
        S.m = m;
        sec.style.setProperty('--m', m.toFixed(4));
        rect(frame, BOX.frame.map((v, i) => lerp(v, BOX.capsule[i], m)));
        inG.style.opacity = clamp(1 - m * 4).toFixed(3);
        const f = win(m, 0.55, 0.4);
        show(final, f, `translateY(${f2((1 - f) * 16 * bu)}px)`);
      }
      if (c !== S.c) {
        S.c = c;
        const o = win(c, 0, 0.07);
        show(fn[0], o, `scale(${f2(0.6 + 0.4 * o)})`);
        fn.slice(1).forEach((el, i) => { const a = win(c, 0.04 + 0.025 * i, 0.05); show(el, a, `translateX(${f2((1 - a) * 8 * bu)}px)`); });
        const tr = win(c, 0.1, 0.06); show(tagR, tr, 'none');
        robots.forEach((el, i) => { const t0 = 0.12 + 0.055 * i, a = win(c, t0, 0.07); show(el, a, `translateX(${f2((1 - a) * -24 * bu)}px)`); rTh[i].set(clamp((c - t0 - 0.05) / 0.06)); });
        bus.set(clamp((c - 0.42) / 0.08));
        into.set(clamp((c - 0.5) / 0.07));
        const tl = win(c, 0.52, 0.06); show(tagL, tl, 'none');
        const ts = win(c, 0.56, 0.06); show(tagS, ts, 'none');
        systems.forEach((el, i) => { const t0 = 0.56 + 0.026 * i, a = win(c, t0, 0.06), dy = (1 - a) * (DIA.sys[i][1] === 0 ? -16 : 16) * bu; show(el, a, `translateY(${f2(dy)}px)`); sTh[i].set(clamp((c - t0 - 0.04) / 0.05)); });
      }
      live(inView && k >= 1 && m < 0.2 ? k - 1 : -1);
      signals(inView && c >= 1);
    }
    const proxy = { p: 0 };
    let held = null;
    const snap = window.OLV_NOSNAP ? undefined : { snapTo: SNAP.map((p) => p / FLOW.len), directional: true, delay: 0.06,
      duration: { min: 0.35, max: 1.1 }, ease: 'power2.inOut', inertia: false };                    // (checks set OLV_NOSNAP to hold any moment)
    const tw = gsap.to(proxy, { p: FLOW.len, ease: 'none', onUpdate: () => { if (held == null) render(proxy.p); },
      scrollTrigger: { trigger: sec, start: 'top top', end: 'bottom bottom', scrub: 0.5, invalidateOnRefresh: true, snap } });
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; render(held == null ? proxy.p : held); });
    io.observe(sec);
    render(0);
    api.flow = (p) => { held = p == null ? null : +p; render(held == null ? proxy.p : held); return { k: S.k, m: +S.m.toFixed(3), c: +S.c.toFixed(3), live: liveOn }; };
    return () => {
      dead = true;
      tw.scrollTrigger && tw.scrollTrigger.kill(); tw.kill();
      io.disconnect(); window.removeEventListener('resize', fit);
      live(-1); if (sig) sig.kill(); lives.forEach((l) => l && l.kill());
      segs.forEach((s) => { gsap.killTweensOf(s); s.style.removeProperty('--on'); });
      steps.forEach((el) => el.classList.remove('is-on', 'is-past'));
      [final, tagR, tagS, tagL, ...fn, ...robots, ...systems].forEach((el) => { el.style.opacity = ''; el.style.transform = ''; });
      ['--m', '--len', '--box-h'].forEach((v) => sec.style.removeProperty(v)); box.style.removeProperty('--pu');
      lines.replaceChildren(); thr.replaceChildren();
      delete sec.dataset.mode; api.flow = () => null;
    };
  }

  /* ---------- the film: the player of the Animate page ---------- */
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
  // these pages do not exist yet, and the newsletter form sends nowhere
  doc.addEventListener('click', (e) => { if (e.target.closest('a[data-soon]')) e.preventDefault(); });
  doc.addEventListener('submit', (e) => { if (e.target.closest('form[data-soon]')) e.preventDefault(); });
  // "Book a demo" in the three steps glides down until "Get a demo" stands in the middle of the window (Pavel, 25 Nov);
  // the place is the button's place in the layout (offsetTop), so an entrance that is still to play does not shift it
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('[data-to-cta]'), b = doc.getElementById('get-demo');
    if (!a || !b) return;
    e.preventDefault();
    let y = 0;
    for (let n = b; n; n = n.offsetParent) y += n.offsetTop;
    window.scrollTo({ top: Math.max(0, y + b.offsetHeight / 2 - window.innerHeight / 2), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });

  /* ---------- the questions: each one opens and closes (build 4: all nine have their answers) ---------- */
  $$('[data-faq]').forEach((item) => {
    const b = $('.faq__q', item);
    b.addEventListener('click', () => { const open = !item.classList.contains('is-open'); item.classList.toggle('is-open', open); b.setAttribute('aria-expanded', String(open)); });
  });

  /* ---------- build 5: get in touch (three round glass boxes on the right edge) and back to the top ----------
     Both come in once the first screen is left behind. The three boxes lead nowhere yet (data-soon). */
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
    api.rail = check;
  })();

  /* ---------- build 6: "Built for real buildings", five cards in an endless row ----------
     The row moves on by one card every 8 s (1.2 s, eased), loops without an end, can be dragged or swiped, and holds
     still while the pointer is over it, while it has the focus or is being dragged (and 8 s after a drag). Every card is
     an interior with one robot over it: two picture layers cross-fade (0.6 s) to the next robot of the card every 4 to
     5 s, in the same place. A card never shows the robot that one of its two neighbours shows (or is about to show);
     the robots of each card are machines that do that kind of work there, and every robot appears on three cards. The
     first robots are drawn at random. Off screen, in a hidden tab and with reduced motion nothing runs (reduced motion:
     the first robots, and a drag moves the row without easing). OlvHome.sol() tells where it stands; OlvHome.sol(n)
     moves the row to card n and holds it, OlvHome.sol(null) lets it run again. */
  (function sol() {
    const view = $('[data-sol-view]');
    if (!view) return;
    const cards = $$('.sol', view), N = cards.length;
    // the robots (media/solutions/b6/robot-<id>.webp): their box on a card as shares of the card, from media6.py
    // build 7 (Pavel): the robots a little smaller, every one 0.87 of build 6, the two compact cleaners 03 and 07 (big eyes,
    // green) 0.78 and 0.77, so that they match the others; each scaled about the foot of its body on the floor line
    const BOX = { '01': [30.991, 33.86, 37.803, 38.741], '02': [33.074, 31.366, 34.71, 40.995], '03': [31.421, 40.604, 37.275, 31.987], '04': [31.714, 28.22, 37.059, 44.333], '05': [36.568, 27.051, 26.913, 45.591], '06': [27.956, 32.958, 42.406, 39.497], '07': [30.859, 42.651, 38.282, 29.559] };
    // per card: cleaning robots where floors are cleaned, delivery and logistics robots where things are carried
    const LIST = [['01', '03', '06', '05', '02'], ['07', '03', '01', '05'], ['04', '05', '01', '06'], ['02', '04', '03', '07'], ['04', '02', '07', '06']];
    // build 13 (Pavel, 26 Nov, 15:44): faster still, a card every 4.5 s (build 12: 6 s), the move 0.85 s; the first move comes
    // 1.2 s after the row is in the window (it waited a whole step before)
    const STEP = 4.5, MOVE = 0.85, FIRST = 1.2, mmR = window.matchMedia(REDUCE);
    const C = cards.map((el, i) => ({ el, list: LIST[i % LIST.length], bots: $$('.sol__bot', el), on: 0, id: null, next: null, t: 0 }));
    const src = (id) => `${MEDIA}solutions/b6/robot-${id}.webp`;
    const place = (img, id) => { const b = BOX[id]; Object.assign(img.style, { left: `${b[0]}%`, top: `${b[1]}%`, width: `${b[2]}%`, height: `${b[3]}%` }); };
    // build 7: a robot is not shown twice in the row at the same time if its cards allow it (else at least never on two
    // neighbouring cards)
    const near = (i, r) => C.filter((c, j) => j !== i && Math.min((j - i + N) % N, (i - j + N) % N) <= r).flatMap((c) => [c.id, c.next]);
    const pick = (i) => {
      const own = C[i].list.filter((id) => id !== C[i].id);
      for (const r of [2, 1]) { const ok = own.filter((id) => !near(i, r).includes(id)); if (ok.length) return ok[Math.floor(Math.random() * ok.length)]; }
      return own[Math.floor(Math.random() * own.length)];
    };
    // the first robots, at random, no two neighbours alike
    C.forEach((c, i) => { c.id = pick(i); const img = c.bots[0]; place(img, c.id); img.src = src(c.id); c.t = 3 + Math.random() * 1.2 + i * 0.3; });   // build 8 (Pavel, 18:40): a little faster, every 3 to 3.8 s (was 4 to 5)
    const swap = (i) => {
      const c = C[i], id = pick(i);
      if (!id) return;
      c.next = id;
      const img = c.bots[1 - c.on], old = c.bots[c.on];
      const go = () => { img.onload = null; place(img, id); img.classList.add('is-on'); old.classList.remove('is-on'); c.on = 1 - c.on; c.id = id; c.next = null; };
      place(img, id);
      if (img.getAttribute('src') === src(id) && img.complete) go();
      else { img.onload = go; img.onerror = () => { c.next = null; }; img.src = src(id); }
    };
    // ---- the row
    let pos = 0, tw = null, hold = 0, held = null, inView = false, dragging = false, over = false, focus = false, last = performance.now();
    const step = () => cards[0].offsetWidth + 16 * pu;      // card + gap (16 frame px; 16 px on a narrow screen, where pu is 1)
    let paint = () => {
      cards.forEach((el, i) => {
        let k = ((i - pos) % N + N) % N;                  // 0 … N
        if (k >= N - 1) k -= N;                            // -1 … N-1: a card that leaves on the left waits there
        el.style.setProperty('--slot', k.toFixed(4));
        el.style.opacity = k < 0 ? Math.max(0, 1 + k).toFixed(3) : '';
        el.style.visibility = k <= -1 ? 'hidden' : '';
      });
    };
    const to = (target, d = MOVE) => {
      if (tw) tw.kill();
      if (mmR.matches || !gsap) { pos = target; paint(); return; }
      const o = { p: pos };
      tw = gsap.to(o, { p: target, duration: d, ease: 'power2.inOut', onUpdate: () => { pos = o.p; paint(); }, onComplete: () => { tw = null; } });
    };
    const busy = () => dragging || over || focus || held != null;
    // one clock for the row and the robots (setTimeout steps, not frames: nothing runs off screen or in a hidden tab)
    const tick = () => {
      const now = performance.now(), dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      if (!inView || doc.hidden || mmR.matches) return;
      if (!busy()) { hold += dt; if (hold >= STEP && !tw) { hold = 0; to(Math.round(pos) + 1); } }
      C.forEach((c, i) => { c.t -= dt; if (c.t <= 0 && !c.next) { c.t = 3 + Math.random() * 0.8; swap(i); } });
    };
    setInterval(tick, 250);
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !inView) hold = Math.max(hold, STEP - FIRST); inView = e.isIntersecting; last = performance.now(); }).observe(view);
    doc.addEventListener('visibilitychange', () => { last = performance.now(); });
    // build 13: the row stops for a pointer that really moves over it, not for one the page scrolls under (it stood still
    // while the reader scrolled with the mouse resting on the cards)
    view.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) over = true; });
    view.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { over = false; hold = 0; } });
    view.addEventListener('focusin', () => { focus = true; });
    view.addEventListener('focusout', () => { focus = false; hold = 0; });
    // ---- drag and swipe: the row follows the pointer; on release it settles on the nearest card (a flick goes one on)
    let x0 = 0, p0 = 0, vx = 0, xl = 0, tl0 = 0, sx = 0, sy = 0, axis = null;
    view.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      dragging = true; axis = e.pointerType === 'mouse' ? 'x' : null; sx = x0 = xl = e.clientX; sy = e.clientY; p0 = pos; vx = 0; tl0 = performance.now();
      if (tw) { tw.kill(); tw = null; }
      if (axis) { view.setPointerCapture(e.pointerId); view.classList.add('is-drag'); }
    });
    view.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (!axis) {                                       // touch: a vertical move is the page's scroll
        const dx = Math.abs(e.clientX - sx), dy = Math.abs(e.clientY - sy);
        if (dx < 6 && dy < 6) return;
        if (dy > dx) { dragging = false; return; }
        axis = 'x'; view.setPointerCapture(e.pointerId); view.classList.add('is-drag');
      }
      const now = performance.now(), w = step();
      vx = (e.clientX - xl) / Math.max(1, now - tl0); xl = e.clientX; tl0 = now;
      pos = p0 - (e.clientX - x0) / w; paint();
    });
    const up = () => {
      if (!dragging) return;
      dragging = false; view.classList.remove('is-drag'); hold = 0;
      if (axis !== 'x') return;
      // a short quick swipe goes one card on; a longer drag settles on the nearest card
      const moved = pos - p0, fast = Math.abs(vx) > 0.35 && Math.abs(moved) < 0.5;
      to(fast ? Math.round(p0) + (Math.sign(moved) || -Math.sign(vx)) : Math.round(pos), 0.6);
    };
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
    view.addEventListener('dragstart', (e) => e.preventDefault());
    // build 7: the indicator under "Discover solutions" (Pavel's reference): one dot per card, the card in the first place long
    const dots = $$('[data-sol-dots] button');
    let shown = -1;
    const mark = () => {
      const k = ((Math.round(pos) % N) + N) % N;
      if (k === shown) return;
      shown = k;
      dots.forEach((d, i) => { d.classList.toggle('is-on', i === k); if (i === k) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    };
    dots.forEach((d, i) => d.addEventListener('click', () => {
      let dd = ((i - Math.round(pos)) % N + N) % N;
      if (dd > N / 2) dd -= N;
      hold = 0; to(Math.round(pos) + dd);
    }));
    const paint0 = paint;
    paint = () => { paint0(); mark(); };
    paint();
    api.sol = (n) => {
      if (n === null) held = null;
      else if (n !== undefined) { held = +n; if (tw) tw.kill(); tw = null; pos = held; paint(); }
      return { pos: f2(pos), robots: C.map((c) => c.id), slots: cards.map((el) => +(+el.style.getPropertyValue('--slot')).toFixed(2)) };
    };
  })();

  /* ---------- the customer quote: one box per word, for its entrance (the text stays one sentence for a reader) ---------- */
  $$('[data-words]').forEach((p) => {
    const walk = (n) => [...n.childNodes].forEach((c) => {
      if (c.nodeType === 1) { if (c.classList.contains('q')) c.classList.add('w'); else walk(c); return; }
      if (c.nodeType !== 3) return;
      const frag = doc.createDocumentFragment();
      c.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.append(part); return; }
        const w = doc.createElement('span'); w.className = 'w'; w.textContent = part; frag.append(w);
      });
      c.replaceWith(frag);
    });
    walk(p);
  });
  $$('[data-player]').forEach(player);
  const builds = $('[data-builds]');
  if (builds && window.OLV_HOME) {
    builds.innerHTML = window.OLV_HOME.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
  }

  /* ---------- set up for the screen at hand ---------- */
  if (!gsap || !ScrollTrigger) return;                 // without the library the page stands still and complete
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add({ desk: DESK, narrow: NARROW, reduce: REDUCE }, (c) => {
    const { desk, reduce } = c.conditions;
    body.dataset.mode = desk ? 'desk' : 'narrow';
    unit();
    const type = $('[data-type]');
    const offFlow = flow(desk, reduce);
    const ph = $('.field__phone');
    if (reduce) { if (type && type._type) type._type.all(true); if (ph) ph.classList.add('is-app'); } else reveals();
    const offScenes = scenes(reduce, window.matchMedia('(hover: none)').matches);
    const offLine = desk ? scrollLine(reduce) : () => {};
    // build 10: the signals on the AI operator's line and the ring of its O run only while the card is in the window
    const aiops = $('[data-aiops]');
    const aiSt = aiops && !reduce ? ScrollTrigger.create({ trigger: aiops, start: 'top bottom', end: 'bottom top', onToggle: (st) => aiops.classList.toggle('is-live', st.isActive) }) : null;
    const phone = ph;
    const drift = desk && !reduce && phone ? gsap.fromTo(phone, { yPercent: 4 }, { yPercent: -4, ease: 'none', scrollTrigger: { trigger: '.s-field', start: 'top bottom', end: 'bottom top', scrub: 0.6 } }) : null;
    heroReady.then(() => ScrollTrigger.refresh());
    return () => { if (aiSt) { aiSt.kill(); aiops.classList.remove('is-live'); } offScenes(); offLine(); offFlow(); if (ph) ph.classList.remove('is-app'); if (drift) { if (drift.scrollTrigger) drift.scrollTrigger.kill(); drift.kill(); gsap.set(phone, { clearProps: 'transform' }); } if (type && type._type) type._type.all(true); };
  });
})();
