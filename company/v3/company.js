/* Olivaw Company page, build 1 (26 Nov 2026): what moves on the page.

   The page stands on the system of homepage build 13 and the Industries page (industries/v7/industries.js): the same
   page unit (10 % smaller than the frame, following the browser's zoom), the same header, the hero that stays while
   the rest of the page slides over it as a sheet, the same entrances (a block plays when the scroll brings it in and is
   set back when it has left the window at the bottom), the same contact buttons and cookie box. No scroll line.

   · the hero: the copy and the button rise in, the mark of the logo comes in with its orbits (which turn slowly, only
     while the hero is in the window; never with reduced motion);
   · about us: the headline line by line, the short text, the statement, the two links;
   · the founders: the three portraits one after another, then their names; the logos of the strip one after another;
   · the investors: the cards, then the logos of the advisors; a winning team; join the team;
   · the longread: the chapter heads, each paragraph with its year, the Zeroth Law, the facts;
   · links to a part of the page (#team, #name, #join …) glide there; a link from another page lands on its part.
   Everything honours prefers-reduced-motion: the page then stands still and complete.

   Checks from the console: OlvCompany.blocks.team.pause(0.8) holds the entrance of a block at that second (hero, intro,
   team, xp, iv, wt, jt, lr, go, cta); OlvCompany.pu and OlvCompany.zoom tell the page unit and the browser's zoom. */
(() => {
  'use strict';
  const doc = document, root = doc.documentElement, body = doc.body;
  const $ = (s, r = doc) => r.querySelector(s), $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const { gsap, ScrollTrigger } = window;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', NARROW = '(max-width: 1023.98px), (orientation: portrait)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvCompany = { build: 3, blocks: {} };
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
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { home: '../../home/', product: '../../product/', industries: '../../industries/', current: 'company' });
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

  /* ---------- the orbits of the hero turn only while the hero is in the window ---------- */
  const hero = $('[data-hero]');
  if (hero && 'IntersectionObserver' in window) {
    new IntersectionObserver((es) => es.forEach((e) => hero.classList.toggle('is-still', !e.isIntersecting))).observe(hero);
  }

  /* ---------- the blocks come in (as on the homepage) ---------- */
  function reveal(el, start, build) {
    if (!el) return null;
    const tl = gsap.timeline({ paused: true });
    build(tl, el);
    ScrollTrigger.create({ trigger: el, start, onEnter: () => tl.play() });
    ScrollTrigger.create({ trigger: el, start: 'top bottom', onLeaveBack: () => tl.pause(0, false) });
    api.blocks[el.dataset.block] = tl;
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
    // the hero plays once the page is there
    const h = $('[data-block="hero"]');
    if (h) {
      const tl = gsap.timeline();
      // build 2: the whole word comes up, then the line under it
      tl.fromTo($('.c-word', h), { opacity: 0, y: 40 * u, scale: 0.97, transformOrigin: '50% 50%' }, { opacity: 1, y: 0, scale: 1, duration: 1.3, ease: 'power3.out' }, 0.1);
      rise(tl, $('.c-word__line', h), 0.55, { y: 18 * u, duration: 0.8 });
      api.blocks.hero = tl;
    }
    reveal($('[data-block="intro"]'), 'top 72%', (tl, el) => {
      lines(tl, $$('.c-intro__title span', el), 0);
      rise(tl, $$('.c-intro__statement p', el), 0.3, { y: 24 * u, stagger: 0.15, duration: 0.8 });
      rise(tl, $('.c-intro__why', el), 0.7, { y: 12 * u, duration: 0.5 });
    });
    reveal($('[data-block="team"]'), 'top 75%', (tl, el) => {
      rise(tl, $$('.c-team__head > *', el), 0, { y: 20 * u, stagger: 0.12 });
      tl.fromTo($$('.fd__pic', el), { opacity: 0, y: 48 * u, clipPath: 'inset(12% 0% 0% 0% round 32px)' }, { opacity: 1, y: 0, clipPath: 'inset(0% 0% 0% 0% round 32px)', duration: 1, ease: 'power3.out', stagger: 0.14, clearProps: 'clipPath' }, 0.15);
      rise(tl, $$('.fd__name, .fd__role, .fd__bio', el), 0.6, { y: 12 * u, stagger: 0.05, duration: 0.5 });
    });
    reveal($('[data-block="xp"]'), 'top 82%', (tl, el) => {
      tl.fromTo(el, { opacity: 0, y: 32 * u }, { opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }, 0);
      rise(tl, $$('.xp__label', el), 0.2, { y: 10 * u, stagger: 0.15, duration: 0.5 });
      rise(tl, $$('.xp__logos li', el), 0.3, { y: 12 * u, stagger: 0.05, duration: 0.5 });
    });
    reveal($('[data-block="iv"]'), 'top 75%', (tl, el) => {
      rise(tl, $$('.iv__top > :not(.eyebrow--side), .iv__line', el), 0, { y: 20 * u, stagger: 0.12 });
      rise(tl, $$('.iv__eyebrow', el), 0.15, { y: 10 * u, stagger: 0.3, duration: 0.5 });
      tl.fromTo($$('.iv__card', el), { opacity: 0, y: 32 * u, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: 'power3.out', stagger: 0.07 }, 0.2);
      rise(tl, $$('.iv__adv', el), 0.7, { y: 16 * u, stagger: 0.05, duration: 0.5 });
      rise(tl, $('.iv__note', el), 1.1, { y: 8 * u, duration: 0.4 });
    });
    reveal($('[data-block="wt"]'), 'top 75%', (tl, el) => {
      rise(tl, $('.eyebrow', el), 0, { y: 10 * u });
      lines(tl, $('.wt__title', el), 0.05);
      rise(tl, $$('.wt__text, .wt__strong, .wt__links', el), 0.3, { y: 18 * u, stagger: 0.1 });
      tl.fromTo($('.wt__pic', el), { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 1, ease: 'power3.out' }, 0.2);
    });
    $$('[data-block="jt"]').forEach((jt) => reveal(jt, 'top 80%', (tl, el) => {
      tl.fromTo(el, { opacity: 0, y: 48 * u }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' }, 0)
        .fromTo($('.jt__o', el), { opacity: 0, rotate: -40 }, { opacity: 1, rotate: 0, duration: 1.4, ease: 'power3.out' }, 0.2);
      rise(tl, $$('.jt__title, .jt__text, .jt__btns .btn', el), 0.3, { y: 18 * u, stagger: 0.1 });
    }));
    // the longread: every part of it comes in on its own
    $$('[data-block="lr"] .lr__top').forEach((el) => reveal(el, 'top 78%', (tl) => {
      lines(tl, $('.display', el), 0);
      rise(tl, $$('.c-side, .lr__years', el), 0.25, { y: 14 * u });
    }));
    $$('[data-block="lr"] .lr__row').forEach((el) => reveal(el, 'top 82%', (tl) => {
      const k = $('.lr__key, .lr__logo', el);
      if (k) rise(tl, k.children, 0, { y: 16 * u, stagger: 0.1 });
      const p = $('.lr__p', el);
      if (p) rise(tl, p, 0.1, { y: 24 * u, duration: 0.9 });
      const c = $('.lr__card', el);
      if (c) {
        tl.fromTo(c, { opacity: 0, y: 40 * u, clipPath: 'inset(0% 100% 0% 0% round 24px)' }, { opacity: 1, y: 0, clipPath: 'inset(0% 0% 0% 0% round 24px)', duration: 1.1, ease: 'power3.inOut', clearProps: 'clipPath' }, 0.05);
        rise(tl, c.children, 0.6, { y: 16 * u, stagger: 0.12 });
      }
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
  if (builds && window.OLV_COMPANY) {
    builds.innerHTML = window.OLV_COMPANY.map((b) => `<a href="../v${b.v}/"${b.v === api.build ? ' aria-current="page"' : ''} title="${b.date}">Build ${b.v}</a>`).join('');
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
