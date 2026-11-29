/* Olivaw Partners page, build 3 (27 Nov 2026, Pavel's notes of 15:45; build 2's script with the robot makers' panel): what moves on the page.

   The page stands on the system of homepage build 13 and the Company page (company/v1/company.js, copied): the same
   page unit, header, hero with the sheet sliding over it, entrances (a block plays when the scroll brings it in and is set
   back when it has left the window at the bottom), contact buttons and cookie box.

   · the hero: the copy rises in, the picture of Olivaw between its partners comes in node by node; its dotted lines drift
     and a signal travels each of them, only while the hero is in the window (never with reduced motion);
   · "Four ways": one option open at a time (a press on another opens it);
   · the robot stage: the robots of different makers fade one into the next every 1.3 s while the stage is in the window
     and the tab is shown; with reduced motion one robot stands still;
   · the lines of the technology partners' photo drift only while it is in the window.
   Everything honours prefers-reduced-motion: the page then stands still and complete.

   Checks from the console: OlvPartners.blocks.ways.pause(0.8) holds an entrance at that second; OlvPartners.robot()
   tells which robot stands on the stage, OlvPartners.robot(2) shows the third; OlvPartners.way(1) opens the second option. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const { gsap, ScrollTrigger } = window;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvPartners = { build: 5, blocks: {} };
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
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { home: '../../home/', product: '../../product/', industries: '../../industries/', current: 'partners' });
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
      if (a !== away) { away = a; nav.classList.toggle('is-away', a); }
      last = y;
      const d = desk ? dark() : true;
      if (d !== tone) { tone = d; if (d) nav.setAttribute('tone', 'dark'); else nav.removeAttribute('tone'); }
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    api.header = check;
  })();

  /* ---------- the hero's lines and signals, the photo's lines: only while they are in the window ---------- */
  const hero = $('[data-hero]'), eco = $('.eco'), tp = $('.tp');
  const still = (el, on) => { if (!el) return; el.classList.toggle('is-still', on); };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => es.forEach((e) => {
      const off = !e.isIntersecting || reduced();
      still(e.target, off);
      if (e.target === hero && eco && eco.pauseAnimations) { if (off) eco.pauseAnimations(); else eco.unpauseAnimations(); }
    })).observe(hero);
    if (tp) new IntersectionObserver((es) => es.forEach((e) => still(tp, !e.isIntersecting))).observe(tp);
    const cmpEl = $('.cmp');                       // 29 Nov: the flowing dashes of "With Olivaw" run only in the window
    if (cmpEl) new IntersectionObserver((es) => es.forEach((e) => still(cmpEl, !e.isIntersecting || reduced()))).observe(cmpEl);
  }
  if (eco && eco.pauseAnimations && reduced()) eco.pauseAnimations();

  /* ---------- the carousel of robots (channel partners): moves only while it is in the window; its pictures are fetched shortly before ---------- */
  const fleet = $('.fl');
  if (fleet && 'IntersectionObserver' in window) {
    new IntersectionObserver((es) => es.forEach((e) => still(fleet, !e.isIntersecting || reduced()))).observe(fleet);
    new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { $$('img', fleet).forEach((i) => { i.loading = 'eager'; }); o.disconnect(); } }, { rootMargin: '2400px 0px' }).observe(fleet);
  }

  /* ---------- four ways: one option open at a time ---------- */
  const ways = $$('[data-way]');
  const way = (k) => {
    if (k == null) return ways.findIndex((w) => w.classList.contains('is-on'));
    ways.forEach((w, i) => { const on = i === k; w.classList.toggle('is-on', on); $('.way__head', w).setAttribute('aria-expanded', on ? 'true' : 'false'); });
    return k;
  };
  ways.forEach((w, i) => $('.way__head', w).addEventListener('click', () => way(i)));
  api.way = way;

  /* ---------- the robot stage: one robot after another, a plain cross-fade every 1.3 s ---------- */
  const stageEl = $('[data-stage]'), robots = $$('[data-robot]'), names = $$('[data-robot-name]');
  let cur = 0, timer = 0, seen = false;
  const robot = (k) => {
    if (k == null) return cur;
    cur = ((k % robots.length) + robots.length) % robots.length;
    robots.forEach((r, i) => r.classList.toggle('is-on', i === cur));
    names.forEach((n, i) => n.classList.toggle('is-on', i === cur));
    const next = robots[(cur + 1) % robots.length];          // the next picture is fetched before it is needed
    const img = next && $('img', next); if (img && img.loading === 'lazy') img.loading = 'eager';
    return cur;
  };
  const run = () => {
    clearInterval(timer); timer = 0;
    if (seen && !doc.hidden && !reduced() && robots.length > 1) timer = setInterval(() => robot(cur + 1), 1300);
  };
  if (stageEl && 'IntersectionObserver' in window) new IntersectionObserver((es) => es.forEach((e) => { seen = e.isIntersecting; run(); })).observe(stageEl);
  doc.addEventListener('visibilitychange', run);
  api.robot = robot;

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

  function reveals() {
    const u = pu;
    const h = $('[data-block="hero"]');
    if (h) {
      const tl = gsap.timeline();
      rise(tl, $$('.i-hero__eyebrow, .i-hero__title, .i-hero__text', h), 0.1, { y: 28 * u, stagger: 0.1, duration: 0.9, ease: 'power3.out' });
      rise(tl, $('.i-hero__cta .btn', h), 0.55, { y: 16 * u });
      tl.fromTo($('.eco__core', h), { opacity: 0, scale: 0.8, transformOrigin: '50% 50%' }, { opacity: 1, scale: 1, duration: 1.1, ease: 'power3.out' }, 0.2)
        .fromTo($$('.eco__node', h), { opacity: 0 }, { opacity: 1, duration: 0.7, stagger: 0.18 }, 0.55)
        .fromTo($$('.eco__line, .eco__orbit, .eco__dot', h), { opacity: 0 }, { opacity: 1, duration: 0.9, stagger: 0.08 }, 0.7);
      api.blocks.hero = tl;
    }
    reveal($('[data-block="glance"]'), 'top 75%', (tl, el) => {
      rise(tl, $('.sh', el), 0, { y: 16 * u });
      tl.fromTo($$('.gl__item--a, .gl__item--b', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12 }, 0.1);
      tl.fromTo($('.gl__hub', el), { opacity: 0, y: 20 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0.35);   // the pill between the two rows
      tl.fromTo($$('.gl__stub', el), { opacity: 0 }, { opacity: 1, duration: 0.6, stagger: 0.08 }, 0.6);
      tl.fromTo($$('.gl__item--c, .gl__item--d', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12 }, 0.7);
    });
    reveal($('[data-block="cmp"]'), 'top 80%', (tl, el) => {      // 29 Nov: without / with Olivaw
      tl.fromTo($$('.cmp__card', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.14 }, 0);
      tl.fromTo($('.cmp__card--with .cmp__hub', el), { opacity: 0, scaleX: 0.9, transformOrigin: '50% 50%' }, { opacity: 1, scaleX: 1, duration: 0.8, ease: 'power3.out' }, 0.5);
    });
    $$('.pp').forEach((el) => reveal(el, 'top 75%', (tl) => {
      rise(tl, $('.eyebrow', el), 0, { y: 10 * u });
      lines(tl, $$('.pp__title span', el), 0.05);
      rise(tl, $('.pp__lead', el), 0.3, { y: 16 * u });
      const pic = $('.mk, .fl', el);
      if (pic) tl.fromTo(pic, { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.35);
      rise(tl, $$('.mk__panel, .fl__note, .fl__brand', el), 0.6, { y: 18 * u });
      rise(tl, $$('.mk__feat', el), 0.8, { y: 14 * u, stagger: 0.1 });
      rise(tl, $$('.fl__view', el), 0.7, { y: 24 * u, stagger: 0.12 });
    }));
    reveal($('.bcs'), 'top 90%', (tl, el) => rise(tl, $$('.bc', el), 0, { y: 18 * u, stagger: 0.1 }));
    reveal($('[data-block="ways"]'), 'top 75%', (tl, el) => {
      rise(tl, $('.sh', el), 0, { y: 16 * u });
      rise(tl, $$('.way', el), 0.2, { y: 18 * u, stagger: 0.08 });
      tl.fromTo($('.st', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.1);
    });
    $$('.ob, .de').forEach((el) => reveal(el, 'top 75%', (tl) => {
      rise(tl, $(':scope > .sh', el), 0, { y: 16 * u });
      rise(tl, $$(':scope > .sps .sp', el), 0.15, { y: 20 * u, stagger: 0.15 });
    }));
    $$('.ob__row, .rl, .de > .gc, .ob > .cc, .de > .cc, .de > .eb').forEach((el) => reveal(el, 'top 88%', (tl) => rise(tl, el.children.length > 1 && !el.matches('.cc') ? [...el.children] : el, 0, { y: 16 * u, stagger: 0.08 })));
    reveal($('[data-block="tp"]'), 'top 75%', (tl, el) => {
      rise(tl, $$('.tp__head > *', el), 0.1, { y: 18 * u, stagger: 0.1 });
      tl.fromTo($('.tp__pic', el), { opacity: 0, y: 32 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0.3);
      rise(tl, $$('.tp__chip', el), 0.9, { y: 8 * u, stagger: 0.15 });
      rise(tl, $$('.tp__in-label, .ts__step', el), 0.45, { y: 18 * u, stagger: 0.12 });
    });
    $$('.tp__get, .tp .cc').forEach((el) => reveal(el, 'top 90%', (tl) => rise(tl, el, 0, { y: 16 * u })));
    reveal($('[data-block="go"]'), 'top 78%', (tl, el) => {
      rise(tl, $('.go__head', el), 0, { y: 20 * u });
      rise(tl, $$('.go__steps li', el), 0.2, { y: 24 * u, stagger: 0.14 });
    });
    reveal($('[data-block="cta"]'), 'top 70%', (tl, el) => {
      tl.fromTo($('.cta', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
        .fromTo($$('.tile', el), { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.5, ease: 'back.out(1.8)', stagger: 0.08 }, 0.3);
      rise(tl, [$('.cta__title', el), $('.cta__sub', el), $('.cta .btn', el)], 0.55, { y: 20 * u, stagger: 0.1 });
    });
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
    window.scrollTo({ top: Math.max(0, y - 140 * pu), behavior: smooth && !reduced() ? 'smooth' : 'auto' });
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
  if (builds && window.OLV_PARTNERS) {
    builds.innerHTML = window.OLV_PARTNERS.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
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
    if (!reduce) reveals();
    ScrollTrigger.refresh();
    landing();
    return () => { offSheet(); };
  });
})();
