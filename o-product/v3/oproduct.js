/* Olivaw O.product page (build 3, 28 Nov: the hero's cards turn into an island at the bottom), build 1 (27 Nov 2026, Pavel's brief and draft "Olivaw oProduct"): what moves on the page.

   The page stands on the system of homepage build 13 and the Partners page (partners/v3/partners.js, copied): the same
   page unit, header, hero with the sheet sliding over it, entrances (a block plays when the scroll brings it in and is set
   back when it has left the window at the bottom), contact buttons and cookie box.

   · the hero: the copy rises in, the O. of the products and the five products come in; the dotted lines drift and a
     signal travels each of them, only while the hero is in the window (never with reduced motion);
   · the switch under the hero stays at the top (under the header; at the very top when the header has gone) and marks
     the product whose part is in the window; a press glides to that part;
   · O.ai: the AI Operator's card sends a ring now and then; the workflow (the Product page's) runs: once resolved and
     logged, once escalated to the team, only while it is in the window;
   · O.box, O.cloud, O.sim: the wires of the pictures drift and carry a signal, the SIM cards float, only in the window.
   Everything honours prefers-reduced-motion: the page then stands still and complete.

   Checks from the console: OlvOProduct.blocks.ops.pause(0.8) holds an entrance at that second; OlvOProduct.active()
   tells the product the switch marks. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const { gsap, ScrollTrigger } = window;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvOProduct = { build: 3, blocks: {} };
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
    // the hero: the frame's 1920 x 980 stands at the bottom of the window; a window too low for it gets it smaller
    if (heroIn) {
      if (window.matchMedia(DESK).matches) {
        const hu = Math.min(pu, window.innerHeight / 980);
        heroIn.style.setProperty('--pu', `${hu.toFixed(5)}px`);
        heroIn.style.setProperty('--hx', `${(80 * (pu - hu)).toFixed(2)}px`);
      } else { heroIn.style.removeProperty('--pu'); heroIn.style.removeProperty('--hx'); }
    }
    return pu;
  }
  unit();
  window.addEventListener('resize', unit);

  /* ---------- the header (the Industries page's) ---------- */
  const nav = $('[data-nav]');
  (function header() {
    if (!nav) return;
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { home: '../../home/', product: '../../product/', industries: '../../industries/', current: 'product' });
    let last = window.scrollY, away = false, plate = null, tone = null;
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
      if (a !== away) { away = a; nav.classList.toggle('is-away', a); body.classList.toggle('is-nav-away', a); }
      last = y;
      const d = desk ? dark() : true;
      if (d !== tone) { tone = d; if (d) nav.setAttribute('tone', 'dark'); else nav.removeAttribute('tone'); }
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    api.header = check;
  })();

  /* ---------- what moves only while it is in the window: the hero's lines and signals, the modules' wires and cards ---------- */
  const hero = $('[data-hero]');
  const still = (el, on) => {
    if (!el) return;
    el.classList.toggle('is-still', on);
    $$('svg', el).forEach((s) => { if (s.pauseAnimations && $('animateMotion', s)) { if (on) s.pauseAnimations(); else s.unpauseAnimations(); } });
  };
  const watched = [hero, ...$$('.pm')].filter(Boolean);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => still(e.target, !e.isIntersecting || reduced())));
    watched.forEach((el) => io.observe(el));
  }
  if (reduced()) watched.forEach((el) => still(el, true));

  /* ---------- the switch: marks the product whose part is in the window ---------- */
  const sw = $$('[data-psw]'), parts = sw.map((a) => doc.getElementById(a.dataset.psw)).filter(Boolean);
  let on = null;
  const mark = () => {
    const y = window.innerHeight * 0.42;
    let cur = null;
    parts.forEach((p) => { const r = p.getBoundingClientRect(); if (r.top <= y) cur = p.id; });
    const last = parts[parts.length - 1];
    if (last && last.getBoundingClientRect().bottom < y * 0.5) cur = null;
    if (cur === on) return;
    on = cur;
    sw.forEach((a) => { const m = a.dataset.psw === cur; a.classList.toggle('is-on', m); if (m) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); });
  };
  window.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('resize', mark);
  mark();
  api.active = () => on;

  /* ---------- build 3: the hero's cards turn into the island at the bottom once the sheet covers them (and back) ---------- */
  const cards = $('[data-oxp]'), sheetEl = $('[data-sheet]'), island = $('[data-psw-bar]');
  if (cards && island) {
    const items = $$('.psw__a', island), inner = $('.psw__in', island);
    const cardOf = (a) => $(`[data-oxc="${a.dataset.psw}"]`, cards);
    let docked = null, anim = null;
    const from = (a) => {                                  // where an island item would sit on its card: offset and scale
      const c = cardOf(a);
      if (!c) return { x: 0, y: 0, scale: 1 };
      const r = a.getBoundingClientRect(), q = c.getBoundingClientRect();
      return { x: q.left + q.width / 2 - (r.left + r.width / 2), y: q.top + q.height / 2 - (r.top + r.height / 2), scale: Math.min(1.8, q.width / r.width) };
    };
    const set = (on) => {
      if (on === docked) return;
      docked = on;
      if (anim) { anim.progress(1); anim.kill(); anim = null; }
      const flip = gsap && !reduced() && window.matchMedia(DESK).matches;
      if (on) {
        body.classList.add('is-docked');
        if (flip) {
          anim = gsap.timeline()
            .fromTo(inner, { backgroundColor: 'rgba(255,255,255,0)', boxShadow: '0 0 0 rgba(7,20,38,0)' }, { backgroundColor: 'rgba(255,255,255,.78)', boxShadow: '0 18px 44px rgba(7,20,38,.18)', duration: 0.5, ease: 'power2.out', clearProps: 'backgroundColor,boxShadow' }, 0.25)
            .fromTo(items, { x: (i, a) => from(a).x, y: (i, a) => from(a).y, scale: (i, a) => from(a).scale, opacity: 0.4 },
              { x: 0, y: 0, scale: 1, opacity: 1, duration: 0.75, ease: 'power3.inOut', stagger: 0.04, clearProps: 'transform,opacity' }, 0);
        }
      } else if (flip) {
        anim = gsap.timeline({ onComplete: () => { body.classList.remove('is-docked'); gsap.set(items, { clearProps: 'all' }); gsap.set(inner, { clearProps: 'all' }); } })
          .to(inner, { backgroundColor: 'rgba(255,255,255,0)', boxShadow: '0 0 0 rgba(7,20,38,0)', duration: 0.3 }, 0)
          .to(items, { x: (i, a) => from(a).x, y: (i, a) => from(a).y, scale: (i, a) => from(a).scale, opacity: 0, duration: 0.55, ease: 'power3.inOut', stagger: 0.03 }, 0);
      } else body.classList.remove('is-docked');
    };
    const check = () => {
      const c = cards.getBoundingClientRect(), t = sheetEl ? sheetEl.getBoundingClientRect().top : Infinity;
      set(t < c.bottom - 8 || c.bottom < 0);
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    api.docked = () => docked;
  }

  /* ---------- the blocks come in (as on the homepage) ---------- */
  function reveal(el, start, build) {
    if (!el) return null;
    const tl = gsap.timeline({ paused: true });
    build(tl, el);
    ScrollTrigger.create({ trigger: el, start, onEnter: () => tl.play() });
    ScrollTrigger.create({ trigger: el, start: 'top bottom', onLeaveBack: () => tl.pause(0, false) });
    if (el.dataset.block) api.blocks[el.dataset.block] = tl;
    return tl;
  }
  const rise = (tl, els, at, v = {}) => {
    const { y = 24 * pu, duration = 0.7, stagger = 0.1, ease = 'power2.out' } = v;
    const list = [].concat(els).filter(Boolean);
    if (list.length) tl.fromTo(list, { opacity: 0, y }, { opacity: 1, y: 0, duration, ease, stagger }, at);
    return tl;
  };
  const lines = (tl, els, at) => tl.fromTo(els, { opacity: 0, y: 36 * pu }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.12 }, at);

  // a dot that runs along a path of an SVG (from its start to its end, or back) (the Product page's)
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
    const h = $('[data-block="hero"]');
    if (h) {
      const tl = gsap.timeline();
      // build 2: the title, the words, the O on its orbit, the name under it, the five pills
      rise(tl, $$('.ox-hero__h, .ox-hero__lead, .ox-hero__aside', h), 0.1, { y: 28 * u, stagger: 0.1, duration: 0.9, ease: 'power3.out' });
      rise(tl, $$('.i-hero__cta .btn', h), 0.55, { y: 16 * u, stagger: 0.08 });
      tl.fromTo($('.hx__o', h), { opacity: 0, scale: 0.86, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, duration: 1.2, ease: 'power3.out' }, 0.15)
        .fromTo($$('.hx__orbit, .hx__dot', h), { opacity: 0 }, { opacity: 1, duration: 0.9, stagger: 0.06 }, 0.6)
        .fromTo($('.ox-hero__name', h), { opacity: 0, y: 14 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.7)
        .fromTo($$('.oxc__a', h), { opacity: 0, y: 14 * u }, { opacity: 1, y: 0, duration: 0.6, ease: 'back.out(1.6)', stagger: 0.08 }, 0.85);
      api.blocks.hero = tl;
    }
    const psw = $('[data-psw-bar]');
    reveal($('[data-block="ops"]'), 'top 74%', (tl, el) => {
      rise(tl, [$('.ps__tile', el), $('.ps__title', el), $('.ps__lead', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      rise(tl, $('.who .eyebrow', el), 0.3, { y: 10 * u, duration: 0.5 });
      tl.fromTo($$('.who__chip, .who__more', el), { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.8)', stagger: 0.08 }, 0.4)
        .fromTo($('.tl', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0.5)
        .fromTo($$('.tl__node', el), { scale: 0.5 }, { scale: 1, duration: 0.5, ease: 'back.out(2)', stagger: 0.16 }, 0.8)
        .fromTo($$('.tl__n, .tl__title, .tl__text', el), { opacity: 0, y: 12 * u }, { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out', stagger: 0.04 }, 0.85)
        .fromTo($$('.tl__ind i', el), { '--grow': 0 }, { '--grow': 1, duration: 1.1, ease: 'power2.out', stagger: 0.12 }, 1.3)
        .fromTo($$('.tl__ind span', el), { opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'none', stagger: 0.06 }, 1.2);
    });
    reveal($('[data-block="ai"]'), 'top 74%', (tl, el) => {
      rise(tl, [$('.ps__tile', el), $('.ps__title', el), $('.ps__lead', el)], 0, { y: 28 * u, stagger: 0.12, duration: 0.8 });
      tl.fromTo($('.eyebrow--side', el), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'none' }, 0.35)
        .fromTo($$('.ai4__step', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.2 }, 0.45)
        .fromTo($$('.ai4__num', el), { scale: 0.5 }, { scale: 1, duration: 0.5, ease: 'back.out(2)', stagger: 0.2 }, 0.65)
        .fromTo($$('.ai4__arrow', el), { opacity: 0, x: -12 * u }, { opacity: 1, x: 0, duration: 0.5, ease: 'power2.out', stagger: 0.2 }, 0.75);
    });
    const ai4 = $('.ai4');
    live(ai4, (v) => ai4 && ai4.classList.toggle('is-live', v), offs);
    reveal($('[data-block="flow"]'), 'top 72%', (tl, el) => {
      rise(tl, [$('.eyebrow', el), $('.ps__title', el)], 0, { y: 24 * u, stagger: 0.1, duration: 0.7 });
      tl.fromTo($('.board', el), { opacity: 0, y: 50 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.15)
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
      live(flow, (v) => { if (v) loop.play(); else loop.pause(); }, offs);
      offs.push(() => { loop.pause(0); all().forEach((e) => e && e.classList.remove('is-hit')); gsap.set([dotA, dotW, dotG, ...rs, ...cs], { opacity: 0 }); });
    }
    $$('.pm').forEach((el) => reveal(el, 'top 74%', (tl) => {
      const card = $('.pm__card', el), vis = $('.pm__vis', el);     // 28 Nov: the O.cloud part has neither card nor picture box (GSAP warned of a missing target)
      if (card) tl.fromTo(card, { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0);
      rise(tl, $$('.pm__brand > *, .pm__title span, .pm__lead, .pm__cta', el), 0.25, { y: 20 * u, stagger: 0.08 });
      if (vis) tl.fromTo(vis, { opacity: 0, scale: 0.97 }, { opacity: 1, scale: 1, duration: 1, ease: 'power3.out' }, 0.3);
      rise(tl, $$('.vnode, .vchip, .vb__hub, .vc__cloud3, .cn, .vs__title', el), 0.6, { y: 18 * u, stagger: 0.08 });
      rise(tl, $$('.pm__col', el), 0.7, { y: 18 * u, stagger: 0.1 });
    }));
    reveal($('[data-block="go"]'), 'top 78%', (tl, el) => {
      rise(tl, $('.go__head', el), 0, { y: 20 * u });
      rise(tl, $$('.go__steps li', el), 0.2, { y: 24 * u, stagger: 0.14 });
    });
    reveal($('[data-block="cta"]'), 'top 70%', (tl, el) => {
      tl.fromTo($('.cta', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
        .fromTo($$('.tile', el), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.8)', stagger: 0.08 }, 0.3);
      rise(tl, [$('.cta__title', el), $('.cta__sub', el), $('.cta .btn', el)], 0.55, { y: 20 * u, stagger: 0.1 });
    });
    return offs;
  }

  /* ---------- small things ---------- */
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
  // a link to a part of this page glides there (with room for the header above it)
  const toHash = (hash, smooth) => {
    const id = (hash || '').replace('#', '');
    const el = id && doc.getElementById(id);
    if (!el) return false;
    let y = 0;
    for (let n = el; n; n = n.offsetParent) y += n.offsetTop;
    window.scrollTo({ top: Math.max(0, y - (window.matchMedia(DESK).matches ? 220 * pu : 72)), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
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
  if (builds && window.OLV_OPRODUCT) {
    builds.innerHTML = window.OLV_OPRODUCT.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
  }

  /* ---------- set up for the screen at hand ---------- */
  let hashed = false;
  const landing = () => {
    if (!location.hash || hashed) return;
    hashed = true;
    const again = () => toHash(location.hash, false);
    requestAnimationFrame(again);
    if (doc.readyState !== 'complete') window.addEventListener('load', () => { again(); setTimeout(again, 300); }, { once: true });
  };
  if (!gsap || !ScrollTrigger) { landing(); return; }   // without the library the page stands still and complete
  gsap.registerPlugin(ScrollTrigger);
  gsap.matchMedia().add({ desk: DESK, narrow: NARROW, reduce: REDUCE }, (c) => {
    const { desk, reduce } = c.conditions;
    body.dataset.mode = desk ? 'desk' : 'narrow';
    unit();
    let offSheet = () => {};
    const sheet = $('[data-sheet]');
    if (desk && !reduce && hero && sheet) {
      const st = ScrollTrigger.create({ trigger: sheet, start: 'top top', end: 'max', onToggle: (s) => { hero.style.visibility = s.isActive ? 'hidden' : ''; } });
      offSheet = () => { st.kill(); hero.style.visibility = ''; };
    }
    const offs = reduce ? [] : reveals();
    ScrollTrigger.refresh();
    landing();
    return () => { offSheet(); offs.forEach((f) => f()); };
  });
})();
