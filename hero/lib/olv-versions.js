/* olv-versions.js — the builds of a page, out of sight (Pavel, 28 Nov 2026: "below the footer there is an extra strip
   with version 1, version 2, version 3; put a small letter V there instead, and the versions show on hover. They must be
   hidden. That is important.")

   A page keeps its strip of the working site (<footer class="lab" data-lab>: what this build is, its builds, links). This
   script takes the strip out of the page's flow and puts a small "V" at the end of the footer's bottom row (the row with
   the legal links); pointing at it, focusing it or pressing it opens a small card above it with the strip's content and a
   link to every page's builds (versions/). Escape, a press elsewhere or leaving the card closes it. Without a site
   footer the "V" sits in the page's bottom right corner. Nothing else on the page changes.

   Load it after the page's own script (which fills [data-builds]); it is safe on a page without a strip. */
(() => {
  const me = document.currentScript;
  const ROOT = me ? new URL('../../', me.src).href : '';
  const CSS = `
    .olv-v { position: relative; display: inline-flex; align-items: center; margin-left: 16px; font: 400 13px/1.4 Roboto, system-ui, sans-serif; }
    .olv-v--free { position: fixed; right: 12px; bottom: 12px; z-index: 30; margin: 0; }
    .olv-v__btn { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 50%;
      background: transparent; color: rgba(255, 255, 255, .45); font: 600 11px/1 Roboto, system-ui, sans-serif; letter-spacing: .02em;
      cursor: pointer; transition: color .2s ease-out, background-color .2s ease-out; }
    .olv-v--free .olv-v__btn { color: rgba(7, 20, 38, .35); }
    .olv-v__btn:hover, .olv-v[data-open] .olv-v__btn { color: #fff; background: rgba(255, 255, 255, .14); }
    .olv-v--free .olv-v__btn:hover, .olv-v--free[data-open] .olv-v__btn { color: #071426; background: rgba(7, 20, 38, .08); }
    .olv-v__btn:focus-visible { outline: 2px solid #B8ECAC; outline-offset: 2px; }
    .olv-v__card { position: absolute; right: -8px; bottom: calc(100% + 8px); z-index: 40; width: min(520px, calc(100vw - 32px));
      padding: 16px 20px 18px; border-radius: 16px; background: #fff; color: #4A5A70; text-align: left;
      box-shadow: 0 16px 48px rgba(7, 20, 38, .24); opacity: 0; visibility: hidden; transform: translateY(6px);
      transition: opacity .18s ease-out, transform .18s ease-out, visibility 0s linear .18s; }
    .olv-v__card::after { content: ''; position: absolute; left: 0; right: 0; top: 100%; height: 10px; }
    .olv-v[data-open] .olv-v__card { opacity: 1; visibility: visible; transform: none; transition-delay: 0s; }
    .olv-v__card p { margin: 0 0 10px; }
    .olv-v__card b { font-weight: 600; color: #071426; }
    .olv-v__card nav { display: flex; flex-wrap: wrap; gap: 4px 14px; }
    .olv-v__card nav span { display: contents; }
    .olv-v__card a { color: #006CF5; text-decoration: none; }
    .olv-v__card a:hover { text-decoration: underline; text-underline-offset: 3px; }
    .olv-v__card a[aria-current] { color: #071426; font-weight: 600; }
    .olv-v__all { display: inline-block; margin-top: 12px; font-weight: 500; }
    @media (prefers-reduced-motion: reduce) { .olv-v__card { transition: none; transform: none; } }
  `;

  function mount() {
    const lab = document.querySelector('[data-lab]');
    if (!lab || lab.dataset.v) return;
    lab.dataset.v = '';
    const st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    const box = document.createElement('div');
    box.className = 'olv-v';
    box.innerHTML = '<button class="olv-v__btn" type="button" aria-expanded="false" aria-label="Versions of this page">V</button>'
      + '<div class="olv-v__card" role="dialog" aria-label="Versions of this page"></div>';
    const btn = box.firstChild, card = box.lastChild;
    while (lab.firstChild) card.appendChild(lab.firstChild);
    if (ROOT) {
      const all = document.createElement('a');
      all.className = 'olv-v__all';
      all.href = ROOT + 'versions/';
      all.textContent = 'Every page and its versions';
      card.appendChild(all);
    }
    lab.hidden = true;
    lab.style.display = 'none';

    const row = document.querySelector('.ft .ft__bottom .ft__meta') || document.querySelector('.ft .ft__bottom');
    if (row) row.appendChild(box);
    else { box.classList.add('olv-v--free'); document.body.appendChild(box); }

    let shut = 0;
    const open = (on) => {
      clearTimeout(shut);
      box.toggleAttribute('data-open', on);
      btn.setAttribute('aria-expanded', String(on));
    };
    box.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') open(true); });
    box.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') shut = setTimeout(() => open(false), 220); });
    btn.addEventListener('click', () => open(!box.hasAttribute('data-open')));
    box.addEventListener('focusin', () => open(true));
    box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget)) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.hasAttribute('data-open')) { open(false); btn.focus(); } });
    document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) open(false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
