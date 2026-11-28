/* Olivaw Industries page, build 3 (25 Nov 2026; builds 1 and 2 the same day): what moves on the page.

   Build 3 (Pavel's notes of 17:41): the industries as buttons under the drawing, which also change by themselves every
   7 seconds while the switcher is in the window (not while the pointer or the focus is on it, not for 15 seconds after
   a choice of one's own, never with reduced motion); "Book a demo" in the three steps glides to "Get a demo".

   Build 2 (Pavel's notes of 15:45): the hero of the frame of that afternoon (its call to action, the floor-stack drawing,
   which rises into place), no bar under the six buildings, the new heads; "Industries" is marked in the header.

   The page stands on the system of homepage build 10: the same page unit (10 % smaller than the frame, following the
   browser's zoom), the same entrances (a block plays when the scroll brings it in and is set back when it has left the
   window at the bottom), the same contact buttons and cookie box. No scroll line. The hero and the sheet are the
   Product page's (product/v3/product.js).

   · the header: <olv-nav-5>, placed by the page (bare over the hero, glass further down, away on the way down, back on
     the way up, white over a dark block); its logo, "Product" and "Industries" are real links (hero/lib/olv-nav-links.js);
   · the hero fills the window and stays; the rest of the page is a sheet that slides over it; the drawing rises in;
   · "From airports to offices": the blue line runs from its dot through the six buildings, which come in as it reaches
     them; then a signal travels along it (only while the block is in the window);
   · the four phases come in one after another, the bars fill (remote operator against automatic workflows);
   · the four steps of the AI operator come in; its step sends a ring now and then;
   · the workflow: an event comes in, the AI operator asks the robots, lifts and doors, building systems, manuals and
     data, the error auto-resolution acts; one run ends resolved and logged, the next is escalated to the team by its
     channels (a loop, only while the diagram is in the window);
   · the switcher: one industry at a time; the arrows, the keyboard (left, right), a swipe, the chips and buildings of
     the first block and the addresses #airports, #healthcare, #hospitality, #retail, #logistics, #offices pick one; the
     drawing is drawn in from the side the reader goes to, its places, the chips and the four workflows follow.
   Everything honours prefers-reduced-motion: the page then stands still and complete (the switcher changes at once).

   Checks from the console: OlvIndustries.go(2) shows an industry, OlvIndustries.now() tells which;
   OlvIndustries.blocks.flow.pause(1.2) holds the entrance of a block at that second (hero, span, ops, ai, flow, sw, go,
   cta); OlvIndustries.pu and OlvIndustries.zoom tell the page unit and the browser's zoom. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const { gsap, ScrollTrigger } = window;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvIndustries = { build: 9, blocks: {} };
  const reduced = () => window.matchMedia(REDUCE).matches;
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
  const heroIn = $('.i-hero__in');
  function unit() {
    pu = calc();
    body.style.setProperty('--pu', `${pu.toFixed(5)}px`);
    body.style.setProperty('--pk', pu.toFixed(5));
    const gut = Math.max(0, (root.clientWidth - 1920 * pu) / 2);
    body.style.setProperty('--gut', `${gut.toFixed(2)}px`);
    body.style.setProperty('--phk', gut > 0 ? (root.clientWidth / (1920 * pu)).toFixed(5) : '1');
    api.pu = pu; api.zoom = zoom();
    // the hero: the frame's 1920 x 980 picture stands at the bottom of the window; a window too low for it gets the
    // picture smaller (its own unit), with the copy kept on the page margin (--hx)
    if (heroIn) {
      if (window.matchMedia(DESK).matches) {
        const hu = Math.min(pu, window.innerHeight / 980);
        heroIn.style.setProperty('--pu', `${hu.toFixed(5)}px`);
        heroIn.style.setProperty('--hx', `${(80 * (pu - hu)).toFixed(2)}px`);
        api.hu = hu;
      } else { heroIn.style.removeProperty('--pu'); heroIn.style.removeProperty('--hx'); api.hu = null; }
    }
    return pu;
  }
  unit();
  window.addEventListener('resize', unit);

  /* ---------- the header ---------- */
  const nav = $('[data-nav]');
  (function header() {
    if (!nav) return;
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { home: '../../home/', product: '../../product/', industries: './' });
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

  /* ---------- the switcher: one industry at a time ---------- */
  const sw = $('[data-sw]');
  const arts = $$('.sw__art'), panes = $$('.sw__pane'), IDS = panes.map((p) => p.id), count = $('[data-count]'), tabs = $$('[data-go]');
  let cur = 0, busy = null;
  /* 26 Nov (Pavel, changed in place): the chips of the industry shown light up one after another, LIT ms each, and the
     place of the same thing on the drawing (data-n: lift, doors, fire, robots ...) turns blue with its chip */
  const LIT = 1000;                                  // build 7 (Pavel, 15:44): twice as calm (was 500)
  let litT = 0, litK = -1, litOn = false;
  function lit() {
    clearTimeout(litT);
    if (!sw) return;
    $$('.sw__chip.is-lit, .snode.is-lit', sw).forEach((e) => e.classList.remove('is-lit'));
    const pane = panes[cur];
    if (!pane || !litOn || reduced() || document.hidden) { litK = -1; return; }
    const chips = $$('.sw__chip', pane);
    if (!chips.length) return;
    litK = (litK + 1) % chips.length;
    const c = chips[litK], ks = (c.dataset.n || '').split(' ').filter(Boolean);
    c.classList.add('is-lit');
    $$('.snode', pane).forEach((n) => n.classList.toggle('is-lit', ks.includes(n.dataset.n)));
    litT = setTimeout(lit, LIT);
  }
  document.addEventListener('visibilitychange', () => lit());
  api.lit = () => ({ on: litOn, k: litK, chip: litK >= 0 && panes[cur] ? $$('.sw__chip', panes[cur])[litK].textContent : null, nodes: $$('.snode.is-lit', sw || document).map((n) => n.dataset.n) });
  function enter(tl, scope, at, u) {               // the places on the drawing, the chips, the name and the cards come in
    tl.fromTo($$('.sw__orch-title', scope), { opacity: 0, y: 14 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, at)
      .fromTo($$('.sw__chip', scope), { opacity: 0, y: 10 * u }, { opacity: 1, y: 0, duration: 0.4, ease: 'power2.out', stagger: 0.035 }, at + 0.1)
      .fromTo($$('.sw__name', scope), { opacity: 0, x: -16 * u }, { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out' }, at + 0.05)
      .fromTo($$('.wcard2', scope), { opacity: 0, y: 28 * u }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out', stagger: 0.08 }, at + 0.15)
      .fromTo($$('.snode', scope), { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.8)', stagger: 0.08 }, at + 0.35);
    return tl;
  }
  function go(i, dir = 1, animate = true) {
    if (!sw || !panes.length) return;
    i = ((i % panes.length) + panes.length) % panes.length;
    if (i === cur) return;
    if (busy) { busy.progress(1); busy = null; }
    const prev = cur;
    cur = i;
    if (count) count.textContent = String(i + 1).padStart(2, '0');
    litK = -1; lit();
    tabs.forEach((t, k) => { t.classList.toggle('is-on', k === i); if (k === i) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    arm();
    const oldArt = arts[prev], newArt = arts[i], oldPane = panes[prev], newPane = panes[i];
    newPane.hidden = false;
    newArt.classList.add('is-on');
    if (!animate || !gsap || reduced()) {
      oldPane.hidden = true;
      oldArt.classList.remove('is-on');
      return;
    }
    const u = pu;
    gsap.set(newPane, { opacity: 1 });
    const tl = gsap.timeline({ onComplete: () => { busy = null; } });
    busy = tl;
    tl.to(oldArt, { opacity: 0, duration: 0.3, ease: 'power1.out', onComplete: () => { oldArt.classList.remove('is-on'); gsap.set(oldArt, { clearProps: 'opacity' }); } }, 0)
      .to(oldPane, { opacity: 0, duration: 0.22, ease: 'power1.out', onComplete: () => { oldPane.hidden = true; gsap.set(oldPane, { clearProps: 'opacity' }); } }, 0)
      .fromTo(newArt, { opacity: 1, clipPath: dir > 0 ? 'inset(0% 100% 0% 0%)' : 'inset(0% 0% 0% 100%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.1, ease: 'power2.inOut', clearProps: 'clipPath' }, 0.12);
    enter(tl, newPane, 0.28, u);
  }
  api.go = (i) => go(i, i >= cur ? 1 : -1);
  /* the industries change by themselves (Pavel, 25 Nov): every AUTO seconds while the switcher is in the window, the
     tab is shown, nothing points at it or has the focus in it, and the reader has not chosen one in the last 15 s */
  const AUTO = 5000, QUIET = 10000;                 // build 7 (Pavel, 15:44): the industries change sooner (were 7 s and 15 s)
  let autoT = 0, seen = false, held = false, chose = -Infinity;
  function arm() {
    clearTimeout(autoT);
    if (!sw || !seen || reduced()) return;
    autoT = setTimeout(() => {
      if (seen && !held && !document.hidden && !reduced() && performance.now() - chose > QUIET) go(cur + 1, 1);
      else arm();
    }, AUTO);
  }
  const choose = () => { chose = performance.now(); };
  api.auto = () => ({ seen, held, quietFor: Math.max(0, Math.round((QUIET - (performance.now() - chose)) / 1000)) });
  api.now = () => IDS[cur];
  if (sw) {
    $$('[data-step]', sw).forEach((b) => b.addEventListener('click', () => { const d = Number(b.dataset.step); choose(); go(cur + d, d); }));
    tabs.forEach((t) => t.addEventListener('click', () => { const k = Number(t.dataset.go); choose(); go(k, k >= cur ? 1 : -1); }));
    // build 7: the industries stop only for a pointer that really moves over the buttons, the arrows, the chips or the cards
    // (a mouse resting anywhere on the wide block, or one the page scrolled under, kept them from changing at all)
    sw.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) held = !!e.target.closest('.sw__tab, .sw__btn, .sw__orch, .wcard2'); });
    sw.addEventListener('pointerleave', () => { held = false; arm(); });
    sw.addEventListener('focusin', () => { held = true; });
    sw.addEventListener('focusout', () => { held = sw.matches(':hover'); arm(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) arm(); });
    sw.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); choose(); go(cur + 1, 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); choose(); go(cur - 1, -1); }
    });
    let x0 = null;
    sw.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    sw.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) { choose(); go(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); }
    }, { passive: true });
  }

  /* ---------- by use case (build 6): one use case at a time (Pavel's spec of 26 Nov, 14:19) ----------
     The tabs and the arrows change the panel's title, text and features, the robot and its status card, which cross-fade
     (at once with reduced motion); the arrow keys and a swipe in the block do the same. No change by itself. */
  const uc = $('[data-uc]');
  const ucSlides = $$('.uc__slide'), UC = ucSlides.map((x) => x.id), ucTabs = $$('[data-uc-go]');
  let ucCur = 0, ucBusy = null;
  function ucGo(i, animate = true) {
    if (!uc || !ucSlides.length) return;
    i = ((i % ucSlides.length) + ucSlides.length) % ucSlides.length;
    if (i === ucCur) return;
    if (ucBusy) { ucBusy.progress(1); ucBusy = null; }
    const old = ucSlides[ucCur], neu = ucSlides[i];
    ucCur = i;
    ucTabs.forEach((t, k) => { t.classList.toggle('is-on', k === i); if (k === i) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    neu.classList.add('is-on');
    if (!animate || !gsap || reduced()) { old.classList.remove('is-on'); return; }
    const u = pu;
    const tl = gsap.timeline({ onComplete: () => { ucBusy = null; } });
    ucBusy = tl;
    tl.to(old, { opacity: 0, duration: 0.28, ease: 'power1.out', onComplete: () => { old.classList.remove('is-on'); gsap.set(old, { clearProps: 'opacity' }); } }, 0)
      .fromTo(neu, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: 'power1.out', clearProps: 'opacity' }, 0.08)
      .fromTo($$('.uc__name, .uc__text', neu), { opacity: 0, y: 12 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.05, clearProps: 'all' }, 0.12)
      .fromTo($$('.uc__feat', neu), { opacity: 0, y: 14 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.06, clearProps: 'all' }, 0.2)
      .fromTo($$('.uc__robot', neu), { opacity: 0, x: 24 * u }, { opacity: 1, x: 0, duration: 0.6, ease: 'power3.out', clearProps: 'all' }, 0.1)
      .fromTo($$('.uc__status', neu), { opacity: 0, y: 10 * u }, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', clearProps: 'all' }, 0.3)
      .fromTo($$('.uc__bar i', neu), { scaleX: 0, transformOrigin: '0 50%' }, { scaleX: 1, duration: 0.8, ease: 'power2.out', clearProps: 'all' }, 0.4);
  }
  api.uc = (i) => (i === undefined ? UC[ucCur] : ucGo(typeof i === 'string' ? UC.indexOf(i) : i));
  /* build 7 (Pavel, 15:44): the use cases change by themselves too, every UC_AUTO ms while the block is in the window and
     the tab is shown, not while a pointer moves over the panel, the tabs, the arrows or the card, nor with the focus in
     the block, and not for UC_QUIET ms after the reader's own choice; never with reduced motion */
  const UC_AUTO = 6000, UC_QUIET = 10000;
  let ucT = 0, ucSeen = false, ucHeld = false, ucChose = -Infinity;
  function ucArm() {
    clearTimeout(ucT);
    if (!uc || !ucSeen || reduced()) return;
    ucT = setTimeout(() => {
      if (ucSeen && !ucHeld && !document.hidden && !reduced() && performance.now() - ucChose > UC_QUIET) ucGo(ucCur + 1);
      ucArm();
    }, UC_AUTO);
  }
  const ucChoose = () => { ucChose = performance.now(); ucArm(); };
  api.ucAuto = () => ({ seen: ucSeen, held: ucHeld, quietFor: Math.max(0, Math.round((UC_QUIET - (performance.now() - ucChose)) / 1000)) });
  if (uc) {
    $$('[data-uc-step]', uc).forEach((b) => b.addEventListener('click', () => { ucGo(ucCur + Number(b.dataset.ucStep)); ucChoose(); }));
    ucTabs.forEach((t) => t.addEventListener('click', () => { ucGo(Number(t.dataset.ucGo)); ucChoose(); }));
    uc.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) ucHeld = !!e.target.closest('.uc__copy, .uc__tabs, .uc__pager, .uc__status'); });
    uc.addEventListener('pointerleave', () => { ucHeld = false; });
    uc.addEventListener('focusin', () => { ucHeld = true; });
    uc.addEventListener('focusout', () => { ucHeld = uc.matches(':hover'); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) ucArm(); });
    uc.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); ucGo(ucCur + 1); ucChoose(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); ucGo(ucCur - 1); ucChoose(); }
    });
    let x0 = null;
    uc.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    uc.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) { ucGo(ucCur + (dx < 0 ? 1 : -1)); ucChoose(); }
    }, { passive: true });
  }

  /* ---------- the blocks come in (as on the homepage) ---------- */
  /* ---------- typed text (build 5: the homepage's typing, home/v11/home.js, unchanged) ----------
     Every letter gets its own box at its final place and is only switched on, so no word jumps to the next line while
     it is typed. A caret runs along. For a screen reader the text is there once, as plain text. */
  function typer(p) {
    if (p._type) return p._type;
    const text = p.textContent.replace(/\s+/g, ' ').trim();
    const spans = [], steps = [];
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
    let t = 0;
    steps.forEach((s) => { s.at = t; t += 0.021 + (s.ch === ',' ? 0.16 : s.ch === '.' ? 0.22 : 0); });
    const total = t;
    let shown = 0;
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

  function reveal(el, start, build) {
    if (!el) return null;
    const tl = gsap.timeline({ paused: true });
    const reset = build(tl, el);
    ScrollTrigger.create({ trigger: el, start, onEnter: () => tl.play() });
    ScrollTrigger.create({ trigger: el, start: 'top bottom', onLeaveBack: () => { tl.pause(0, false); if (reset) reset(); } });
    api.blocks[el.dataset.block] = tl;
    return tl;
  }
  // from below into its place; the resting place is written out
  const rise = (tl, els, at, v = {}) => {
    const { y = 24 * pu, duration = 0.7, stagger = 0.1, ease = 'power2.out', scale } = v;
    const list = [].concat(els).filter(Boolean);
    if (list.length) tl.fromTo(list, { opacity: 0, y, ...(scale ? { scale } : {}) }, { opacity: 1, y: 0, ...(scale ? { scale: 1 } : {}), duration, ease, stagger }, at);
    return tl;
  };
  // a dot that runs along a path of an SVG (from its start to its end, or back)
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

  function reveals() {
    const u = pu, offs = [];
    // the hero plays at once: the copy, the call to action, and the drawing is uncovered from the floor below upwards
    const hero = $('[data-block="hero"]');
    if (hero) {
      const tl = gsap.timeline({ delay: 0.15 });
      api.blocks.hero = tl;
      rise(tl, [$('.i-hero__eyebrow', hero), $('.i-hero__title', hero), $('.i-hero__text', hero)], 0, { y: 32 * u, duration: 0.9, stagger: 0.12, ease: 'power3.out' });
      rise(tl, [$('.i-hero__ask', hero), $('.i-hero__cta .btn', hero)], 0.5, { y: 20 * u, stagger: 0.12 });
      tl.fromTo($('.i-hero__art', hero), { opacity: 0, y: 40 * u, clipPath: 'inset(100% 0% 0% 0%)' }, { opacity: 0.5, y: 0, clipPath: 'inset(0% 0% 0% 0%)', duration: 2.2, ease: 'power2.inOut', clearProps: 'clipPath' }, 0.2);
    }
    // from airports to offices: the line runs from its dot, the buildings come in as it reaches them; once the
    // line is drawn, a signal travels along it, behind the buildings (only while the block is in the window)
    const spanEl = $('[data-span]');
    let spanDrawn = false, spanSeen = false, sig = null;
    if (spanEl) {
      sig = gsap.timeline({ paused: true, repeat: -1, repeatDelay: 1.2 });
      run(sig, $('.span__sig', spanEl), $('[data-span-path]', spanEl), 0, 7);
      const go2 = () => { if (spanDrawn && spanSeen) sig.play(); else sig.pause(); };
      live(spanEl, (on) => { spanSeen = on; go2(); }, offs);
      offs.push(() => { sig.pause(0); gsap.set($('.span__sig', spanEl), { opacity: 0 }); });
      api.spanSignal = sig;
      reveal($('[data-block="span"]'), 'top 76%', (tl, el) => {
        const path = $('[data-span-path]', el), mask = $('[data-span-mask]', el), len = mask ? mask.getTotalLength() : 0;   // build 4: the dashed line is drawn through its mask
        tl.fromTo($$('.display span', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.12 }, 0)
          .fromTo($('.eyebrow--side', el), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none' }, 0.35)
;
        if (mask) tl.fromTo(mask, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 2.6, ease: 'power1.inOut' }, 0.45);
        tl.fromTo($$('.span__b', el), { opacity: 0, y: 30 * u, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'back.out(1.4)', stagger: 0.38 }, 0.55);
        tl.call(() => { spanDrawn = true; go2(); }, [], 3.1);
        return () => { spanDrawn = false; go2(); sig.pause(0); };
      });
    }
    // why it matters (build 5): the overline and the small title come in, then the two paragraphs are typed out one
    // after the other, as the homepage's sentence about Olivaw
    reveal($('[data-block="why"]'), 'top 68%', (tl, el) => {
      const tys = $$('[data-type]', el).map(typer);
      tys.forEach((ty) => ty.all(false));
      rise(tl, [$('.i-why__eyebrow', el), ...$$('.i-why__title span', el)], 0, { y: 20 * u, stagger: 0.12, duration: 0.8, ease: 'power3.out' });
      let at = 0.35;
      tys.forEach((ty, i) => {
        const o = { t: 0 };
        tl.call(() => ty.caret.classList.add('on', 'run'), null, at)
          .to(o, { t: ty.total, duration: ty.total, ease: 'none', onUpdate: () => ty.set(o.t) }, at)
          .call(() => ty.caret.classList.remove(i < tys.length - 1 ? 'on' : 'run'), null, at + ty.total);
        at += ty.total + 0.35;
      });
      tl.call(() => tys[tys.length - 1].caret.classList.remove('on'), null, at + 0.9);
      return () => tys.forEach((ty) => ty.all(false));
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
    // the switcher comes in with the industry it shows (all its panes are set; only one is shown)
    reveal($('[data-block="sw"]'), 'top 72%', (tl, el) => {
      tl.fromTo($$('.sw__title span', el), { opacity: 0, y: 36 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.12 }, 0)
        .fromTo($('.sw__arts', el), { clipPath: 'inset(0% 100% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.5, ease: 'power2.inOut', clearProps: 'clipPath' }, 0.2);
      enter(tl, el, 0.5, u);
      rise(tl, $('.sw__pager', el), 0.9, { y: 12 * u, duration: 0.5 });
      rise(tl, $$('.sw__tab', el), 0.8, { y: 12 * u, duration: 0.45, stagger: 0.05 });
    });
    live(sw, (on) => { if (sw) sw.classList.toggle('is-live', on); seen = on; arm(); litOn = on; litK = -1; lit(); }, offs);
    if (uc) { live(uc, (on) => { ucSeen = on; ucArm(); }, offs); offs.push(() => { ucSeen = false; ucArm(); }); }
    offs.push(() => { litOn = false; lit(); });
    // build 6: by use case: the headline line by line, the lead, the stage, then the panel's content, the robot and its card
    reveal($('[data-block="uc"]'), 'top 72%', (tl, el) => {
      tl.fromTo($$('.uc__title span', el), { opacity: 0, y: 36 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.12 }, 0);
      rise(tl, $('.uc__lead', el), 0.2, { y: 20 * u });
      tl.fromTo($('.uc__stage', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0.3);
      const on = $('.uc__slide.is-on', el) || el;
      rise(tl, $$('.uc__name, .uc__text, .uc__feat', on), 0.7, { y: 16 * u, duration: 0.5, stagger: 0.06 });
      tl.fromTo($$('.uc__robot', on), { opacity: 0, x: 24 * u }, { opacity: 1, x: 0, duration: 0.7, ease: 'power3.out' }, 0.8)
        .fromTo($$('.uc__status', on), { opacity: 0, y: 12 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }, 1.05)
        .fromTo($$('.uc__bar i', on), { scaleX: 0, transformOrigin: '0 50%' }, { scaleX: 1, duration: 0.8, ease: 'power2.out' }, 1.2);
      rise(tl, $$('.uc__tab', el), 0.6, { y: 12 * u, duration: 0.45, stagger: 0.05 });
      rise(tl, $('.uc__pager', el), 0.8, { y: 12 * u, duration: 0.5 });
    });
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

  /* ---------- small things ---------- */
  // pages that do not exist yet
  doc.addEventListener('click', (e) => { if (e.target.closest('a[data-soon]')) e.preventDefault(); });
  // "Book a demo" in the three steps glides down until "Get a demo" stands in the middle of the window (as on the homepage)
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('[data-to-cta]'), b = doc.getElementById('get-demo');
    if (!a || !b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    let y = 0;
    for (let n = b; n; n = n.offsetParent) y += n.offsetTop;
    window.scrollTo({ top: Math.max(0, y + b.offsetHeight / 2 - window.innerHeight / 2), behavior: reduced() ? 'auto' : 'smooth' });
  }, true);
  // a link to a part of this page glides there; an industry (#airports …) is shown in the switcher
  let hashed = false;
  const toHash = (hash, smooth) => {
    const id = (hash || '').replace('#', '');
    if (!id) return false;
    const k = IDS.indexOf(id), q = UC.indexOf(id);             // an industry (#airports …) or a use case (#cleaning …)
    const el = k >= 0 ? sw : q >= 0 ? uc : doc.getElementById(id);
    if (!el) return false;
    if (k >= 0) go(k, k >= cur ? 1 : -1, smooth);
    if (q >= 0) ucGo(q, smooth);
    el.scrollIntoView({ behavior: smooth && !reduced() ? 'smooth' : 'auto', block: 'start' });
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
    if (top) top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }));
  })();
  // the strip of the working site: the builds of this page
  const builds = $('[data-builds]');
  if (builds && window.OLV_INDUSTRIES) {
    builds.innerHTML = window.OLV_INDUSTRIES.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
  }

  /* ---------- set up for the screen at hand ---------- */
  if (!gsap || !ScrollTrigger) return;                 // without the library the page stands still and complete
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add({ desk: DESK, narrow: NARROW, reduce: REDUCE }, (c) => {
    const { desk, reduce } = c.conditions;
    body.dataset.mode = desk ? 'desk' : 'narrow';
    unit();
    let offSheet = () => {};
    const hero = $('[data-hero]'), sheet = $('[data-sheet]');
    if (desk && !reduce && hero && sheet) {
      const st = ScrollTrigger.create({ trigger: sheet, start: 'top top', end: 'max', onToggle: (s) => { hero.style.visibility = s.isActive ? 'hidden' : ''; } });
      offSheet = () => { st.kill(); hero.style.visibility = ''; };
    }
    let offReveals = () => {};
    if (!reduce) offReveals = reveals();
    ScrollTrigger.refresh();
    /* a link from another page (#healthcare …): once, and again after the load, because the browser cannot go to an
       industry that is not shown */
    if (location.hash && !hashed) {
      hashed = true;
      const again = () => toHash(location.hash, false);
      requestAnimationFrame(again);
      if (doc.readyState !== 'complete') window.addEventListener('load', () => { again(); setTimeout(again, 300); }, { once: true });
    }
    return () => { offReveals(); offSheet(); };
  });
})();
