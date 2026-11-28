/* Olivaw pages without a build of their own (26 Nov 2026): the placeholders of the menu, the contact page and the
   sitemap. Written by hand; the pages themselves are written by source/pages/tools/pages.py.
   · the page unit --pu (the rule of homepage build 8 and the Product and Industries pages);
   · the header <olv-nav-5>: its links (OlvNavLinks with the root of the site from <body data-root>), the glass plate once
     the page scrolls, white over a dark block ([data-nav-dark]), away while scrolling down, back when scrolling up;
   · the contact form: required fields, a work email, the consent; it is not connected to anything yet, so a complete
     form is not sent anywhere and the page says so (nothing leaves the browser, nothing is stored).
   OlvPage.pu, OlvPage.header(), OlvPage.form() for checks. */
(() => {
  const doc = document, root = doc.documentElement, body = doc.body;
  const DESK = '(min-width: 1024px) and (orientation: landscape)', REDUCE = '(prefers-reduced-motion: reduce)';
  const api = window.OlvPage = { pu: 1 };

  /* ---------- the page unit ---------- */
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
  const fit = (W, H) => { const st = Math.max(480, Math.min(H, 0.625 * W)), u = Math.min(W / 1920, st / 1048); return Math.min(W / 1920, Math.max(1, u)); };
  function unit() {
    const W = root.clientWidth, H = window.innerHeight;
    let pu = 1;
    if (window.matchMedia(DESK).matches) { const z = zoom(); pu = Math.min(fit(W, H), (window.OLV_PU_SCALE || 0.9) * fit(W * z, H * z)); }
    api.pu = pu;
    body.style.setProperty('--pu', `${pu.toFixed(5)}px`);
  }
  unit();
  window.addEventListener('resize', unit);

  /* ---------- the header ---------- */
  const nav = doc.querySelector('[data-nav]');
  if (nav) {
    if (window.OlvNavLinks) window.OlvNavLinks(nav, { root: body.dataset.root || '../', current: body.dataset.current || '' });
    let last = window.scrollY, away = false, plate = null, tone = null;
    const dark = () => {
      const r = nav.getBoundingClientRect(), y = (30.1 + 40) * api.pu;
      let n = 0;
      for (const f of [0.08, 0.45, 0.88]) {
        const under = doc.elementsFromPoint(r.left + r.width * f, y).find((e) => e !== nav && !e.closest('.ck'));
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
      const d = dark();
      if (d !== tone) { tone = d; if (d) nav.setAttribute('tone', 'dark'); else nav.removeAttribute('tone'); }
    };
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    check();
    api.header = check;
  }

  // links and forms of the shared footer that lead nowhere yet (YouTube, the newsletter) stay where they are
  doc.addEventListener('click', (e) => { const a = e.target.closest('a[data-soon]'); if (a) e.preventDefault(); });
  doc.querySelectorAll('form[data-soon]').forEach((f) => f.addEventListener('submit', (e) => e.preventDefault()));

  /* ---------- the contact form ---------- */
  const form = doc.querySelector('[data-form]');
  if (form) {
    const said = form.querySelector('[data-said]');
    const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const say = (field, text) => {
      const box = field.closest('.field, .consent'), err = box && box.querySelector('.field__err');
      if (box) { if (text) box.setAttribute('data-bad', ''); else box.removeAttribute('data-bad'); }
      if (err) err.textContent = text || '';
      field.setAttribute('aria-invalid', text ? 'true' : 'false');
    };
    const test = (field) => {
      if (field.type === 'checkbox') return field.required && !field.checked ? 'Please agree, so that we may answer you.' : '';
      const v = field.value.trim();
      if (field.required && !v) return 'Please fill in this field.';
      if (field.type === 'email' && v && !MAIL.test(v)) return 'Please enter a valid email address.';
      return '';
    };
    const fields = () => [...form.querySelectorAll('input[required], select[required], input[type="email"]')];
    form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') say(e.target, test(e.target)); if (said) said.textContent = ''; });
    form.addEventListener('change', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') say(e.target, test(e.target)); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      let first = null;
      fields().forEach((f) => { const t = test(f); say(f, t); if (t && !first) first = f; });
      if (first) {
        if (said) said.textContent = '';
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: 'center', behavior: window.matchMedia(REDUCE).matches ? 'auto' : 'smooth' });
        return;
      }
      // complete; there is no service behind the form yet: nothing is sent and nothing is kept
      if (said) said.textContent = 'Thank you. This form is not connected yet, so nothing was sent. Please write to info@olivaw.eu in the meantime.';
    });
    api.form = () => ({ bad: fields().filter((f) => f.getAttribute('aria-invalid') === 'true').map((f) => f.name), said: said ? said.textContent : '' });
  }
})();
