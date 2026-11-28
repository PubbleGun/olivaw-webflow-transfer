/* Olivaw homepage, build 6 (23 Nov 2026): cookie consent (Oliver's slide 4).

   A small box at the bottom left: no backdrop, nothing behind it is blocked, the page scrolls and works as before.
   Three choices of the same size and weight: "Reject all", "Accept necessary" (marked as the default) and "Accept
   all"; "Customize preferences" opens the categories in the same box. Consent comes only from a click on one of these
   buttons, never from scrolling or from closing. The choice is kept in this browser (localStorage "olv-consent"), and
   "Cookies" in the footer (any element with data-cookie-prefs) opens the preferences again.

   Necessary is always on. Analytics and marketing are off until chosen. This site loads no analytics or marketing tool
   today; one added later must be written as <script type="text/plain" data-consent="analytics" data-src="…">
   (or with its code inside): this file turns it into a running script only once that category is allowed.
   window.OlvConsent: get() → the stored choice or null, open() opens the preferences, reset() forgets the choice. */
(() => {
  const KEY = 'olv-consent', VERSION = 1, doc = document;
  const CATS = [
    { id: 'necessary', name: 'Necessary', always: true,
      text: 'Keep the site working and remember the choice you make here. They cannot be switched off.' },
    { id: 'analytics', name: 'Analytics',
      text: 'Help us understand how the site is used, so that we can improve it. Used only if you allow them.' },
    { id: 'marketing', name: 'Marketing',
      text: 'Help us measure our campaigns and show relevant content on other sites. Used only if you allow them.' },
  ];
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && v.v === VERSION ? v : null; } catch (e) { return null; } };
  const write = (c) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* private mode: the choice holds for this visit */ } };
  let state = read(), box = null, last = null;

  // scripts that wait for a category
  const run = () => {
    if (!state) return;
    doc.querySelectorAll('script[type="text/plain"][data-consent]').forEach((s) => {
      if (!state[s.dataset.consent]) return;
      const n = doc.createElement('script');
      if (s.dataset.src) n.src = s.dataset.src; else n.textContent = s.textContent;
      s.replaceWith(n);
    });
  };

  const save = (analytics, marketing) => {
    state = { v: VERSION, necessary: true, analytics: !!analytics, marketing: !!marketing, date: new Date().toISOString() };
    write(state);
    close();
    run();
    doc.dispatchEvent(new CustomEvent('olv-consent', { detail: state }));
  };

  const h = (tag, cls, html) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  function build() {
    box = h('section', 'ck');
    box.setAttribute('aria-labelledby', 'ck-title');
    box.setAttribute('aria-describedby', 'ck-text');
    const priv = (doc.querySelector('[data-privacy-link]') || {}).href || 'privacy.html';
    box.innerHTML = `
      <div class="ck__main">
        <h2 class="ck__title" id="ck-title">Cookies on this site</h2>
        <p class="ck__text" id="ck-text">We use necessary cookies to make this site work. Analytics and marketing cookies are used only if you allow them. You can change your choice at any time under Cookies at the foot of the page. <a href="${priv}">Privacy policy</a></p>
      </div>
      <div class="ck__prefs" id="ck-prefs" hidden>
        <h2 class="ck__title" id="ck-prefs-title">Cookie preferences</h2>
        <p class="ck__text">Choose which cookies this site may use. Necessary cookies are always on.</p>
        <ul class="ck__cats">${CATS.map((c) => `
          <li class="ck__cat">
            <div class="ck__row"><span class="ck__name" id="ck-n-${c.id}">${c.name}</span>${c.always
              ? '<span class="ck__always">Always active</span>'
              : `<label class="ck__switch"><input type="checkbox" role="switch" data-cat="${c.id}" aria-labelledby="ck-n-${c.id}"><i aria-hidden="true"></i></label>`}</div>
            <p class="ck__desc">${c.text}</p>
          </li>`).join('')}
        </ul>
      </div>
      <div class="ck__btns">
        <button type="button" class="ck__btn" data-ck="reject">Reject all</button>
        <button type="button" class="ck__btn ck__btn--main" data-ck="necessary">Accept necessary</button>
        <button type="button" class="ck__btn ck__btn--save" data-ck="save" hidden>Save preferences</button>
        <button type="button" class="ck__btn" data-ck="all">Accept all</button>
      </div>
      <button type="button" class="ck__more" data-ck="customize" aria-expanded="false" aria-controls="ck-prefs">Customize preferences</button>`;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ck]');
      if (!b) return;
      const k = b.dataset.ck, sw = (id) => { const i = box.querySelector(`[data-cat="${id}"]`); return !!(i && i.checked); };
      if (k === 'reject' || k === 'necessary') save(false, false);
      else if (k === 'all') save(true, true);
      else if (k === 'save') save(sw('analytics'), sw('marketing'));
      else if (k === 'customize') prefs(true);
    });
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (box.classList.contains('is-prefs') && !box.dataset.direct) { prefs(false); return; }
      if (state) close();                                // with a choice already made, Escape only closes the box
    });
    doc.body.append(box);
  }

  function prefs(on) {
    box.classList.toggle('is-prefs', on);
    box.querySelector('.ck__main').hidden = on;
    box.querySelector('#ck-prefs').hidden = !on;
    box.querySelector('[data-ck="necessary"]').hidden = on;
    box.querySelector('[data-ck="save"]').hidden = !on;
    const more = box.querySelector('[data-ck="customize"]');
    more.hidden = on; more.setAttribute('aria-expanded', String(on));
    box.setAttribute('aria-labelledby', on ? 'ck-prefs-title' : 'ck-title');
    box.querySelectorAll('[data-cat]').forEach((i) => { i.checked = !!(state && state[i.dataset.cat]); });
    (on ? box.querySelector('#ck-prefs-title') : box.querySelector('#ck-title')).setAttribute('tabindex', '-1');
    if (on) box.querySelector('#ck-prefs-title').focus({ preventScroll: true });
  }

  function open(direct) {
    if (!box) build();
    last = doc.activeElement;
    box.dataset.direct = direct ? '1' : '';
    prefs(!!direct);
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('is-on'));
  }

  function close() {
    if (!box) return;
    box.classList.remove('is-on');
    box.hidden = true;
    if (last && last.focus && box.dataset.direct) last.focus({ preventScroll: true });
  }

  doc.addEventListener('click', (e) => {
    const t = e.target.closest('[data-cookie-prefs]');
    if (!t) return;
    e.preventDefault();
    open(true);
  });

  window.OlvConsent = { get: () => state, open: () => open(true), reset: () => { try { localStorage.removeItem(KEY); } catch (e) { /* */ } state = null; open(false); } };
  run();
  if (!state) open(false);
})();
