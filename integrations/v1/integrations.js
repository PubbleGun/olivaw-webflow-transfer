/* Olivaw Integrations page, build 1 (28 Nov 2026): what moves on the page. The Partners page's script (partners/v4), copied:
   the same page unit, header, hero with the sheet sliding over it, entrances (a block plays when the scroll brings it in
   and is set back when it has left the window at the bottom), contact buttons and cookie box.

   · the pictures with system labels ([data-live]: the hero's drawing, the lift photo, the door, the plan, the alarm, the
     building's flow, the tools, the lift ride) run on CSS loops; they pause while out of the window and in hidden tabs
     (class is-still) and stand still and complete with reduced motion;
   · the plan's robot (SVG) pauses with them.

   Checks from the console: OlvIntegrations.blocks.lifts.pause(0.8) holds an entrance at that second. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const { gsap, ScrollTrigger } = window;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvIntegrations = { build: 1, blocks: {} };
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
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { home: '../../home/', product: '../../product/', industries: '../../industries/', current: 'integrations' });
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

  /* ---------- the live pictures: their loops run only while they are in the window and the tab is shown ---------- */
  const hero = $('[data-hero]');
  const lives = $$('[data-live]'), seen = new Map();
  const apply = (el) => {
    const off = !seen.get(el) || doc.hidden || reduced();
    el.classList.toggle('is-still', off);
    $$('svg', el).forEach((svg) => { if (svg.pauseAnimations && svg.ownerSVGElement == null) { if (off) svg.pauseAnimations(); else svg.unpauseAnimations(); } });
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { seen.set(e.target, e.isIntersecting); apply(e.target); }), { rootMargin: '0px 0px -8% 0px' });
    lives.forEach((el) => { seen.set(el, false); apply(el); io.observe(el); });
  } else lives.forEach((el) => seen.set(el, true));
  doc.addEventListener('visibilitychange', () => lives.forEach(apply));


  /* ---------- skills (28 Nov, 19:18, Pavel): the three cards turn blue in turn while the block is in the window ---------- */
  const sks = $$('.sk');
  if (sks.length && !reduced()) {
    let k = 0, timer = null;
    const show = (i) => sks.forEach((c, j) => c.classList.toggle('sk--blue', j === i));
    const run = (on) => {
      clearInterval(timer); timer = null;
      if (on && !doc.hidden) timer = setInterval(() => { k = (k + 1) % sks.length; show(k); }, 2000);
    };
    if ('IntersectionObserver' in window) {
      let inView = false;
      new IntersectionObserver((es) => es.forEach((e) => { inView = e.isIntersecting; run(inView); }), { rootMargin: '0px 0px -10% 0px' }).observe(sks[0].parentElement);
      doc.addEventListener('visibilitychange', () => run(inView));
    }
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

  function reveals() {
    const u = pu;
    const h = $('[data-block="hero"]');
    if (h) {
      const tl = gsap.timeline();
      rise(tl, $$('.i-hero__eyebrow, .i-hero__title, .p-hero__sub, .i-hero__text', h), 0.1, { y: 28 * u, stagger: 0.1, duration: 0.9, ease: 'power3.out' });
      rise(tl, $$('.i-hero__cta > *', h), 0.55, { y: 16 * u, stagger: 0.08 });
      tl.fromTo($('.hc', h), { opacity: 0, y: 30 * u }, { opacity: 1, y: 0, duration: 1.2, ease: 'power3.out' }, 0.25);
      api.blocks.hero = tl;
    }
    const heads = (tl, el) => {
      rise(tl, $$('.eyebrow', el).slice(0, 1), 0, { y: 10 * u });
      lines(tl, $$('.sh__title span', el), 0.05);
      rise(tl, $$('.ov__lead, .ov__stat, .rb__lead, .sks__lead, .sc__lead, .fx__lead', el), 0.3, { y: 16 * u, stagger: 0.08 });
    };
    reveal($('[data-block="overview"]'), 'top 75%', (tl, el) => {
      heads(tl, el);
      tl.fromTo($$('.ot', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.08 }, 0.3);
    });
    reveal($('[data-block="robots"]'), 'top 75%', (tl, el) => {
      heads(tl, el);
      tl.fromTo($('.rs', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.3);
      rise(tl, $$('.rs__robot', el), 0.55, { y: 30 * u, stagger: 0.09 });
      rise(tl, $$('.tagc', el), 0.9, { y: 10 * u, stagger: 0.1 });
      rise(tl, $$('.rb__foot .pt, .rb__foot .ww', el), 0.9, { y: 14 * u, stagger: 0.08 });
    });
    $$('.fx').forEach((el) => reveal(el, 'top 72%', (tl) => {
      heads(tl, el);
      tl.fromTo($('.fx__vis', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.1);
      rise(tl, $$('.fx__text .pt, .fx__text .ww, .fx__text .p-link, .fx__band', el), 0.5, { y: 14 * u, stagger: 0.08 });
    }));
    reveal($('[data-block="ride"]'), 'top 72%', (tl, el) => {
      tl.fromTo($('.lr__card', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0);
      heads(tl, el);
      rise(tl, $$('.rd, .lr__note', el), 0.5, { y: 14 * u, stagger: 0.07 });
    });
    reveal($('[data-block="alarms"]'), 'top 72%', (tl, el) => {
      tl.fromTo($('.al__in', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0);
      heads(tl, el);
      rise(tl, $$('.al__text .pt, .al__text .ww, .al__alarm', el), 0.5, { y: 14 * u, stagger: 0.08 });
    });
    reveal($('[data-block="skills"]'), 'top 75%', (tl, el) => {
      heads(tl, el);
      tl.fromTo($$('.sk', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.12 }, 0.3);
    });
    reveal($('[data-block="ready"]'), 'top 75%', (tl, el) => {
      heads(tl, el);
      tl.fromTo($$('.sc__tile', el), { opacity: 0, y: 40 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.1 }, 0.3);
      rise(tl, $$('.lb', el), 0.8, { y: 12 * u, stagger: 0.1 });
      rise(tl, $('.sc__note', el), 1, { y: 10 * u });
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
  if (builds && window.OLV_INTEGRATIONS) {
    builds.innerHTML = window.OLV_INTEGRATIONS.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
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
