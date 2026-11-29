/* OlvDemo — "Book a demo" and the other short requests as one popup (28 Nov 2026, Pavel 19:18: "Book a demo should be
   minimal: name, email, company. A popup: the screen turns blue, half transparent, a large popup on top with 'Book a demo'
   on the left and a small form on the right, with a clear button 'Send request'").

   Loaded on every page by hero/lib/olv-nav-links.js (it adds this script once), so the published builds get it too.

   · A press on a link to the contact page (…/contact/, no hash) opens the popup instead of the page, for the header's
     "Book a demo" too (its link is inside the header's shadow root: the press is read from composedPath()). The topic comes
     from the link's words: demo or call → Book a demo; sales; partner; support; press; anything else → Write to us. A link
     that says only "Contact" still opens the contact page. Any element with data-olv-request="<topic>" opens it as well.
     A press with Ctrl, Cmd, Shift or the middle button still opens the page (a new tab is the visitor's choice).
   · The form: name, work email, company (a message for the topics that need one), the consent of the contact page.
     There is no service behind it yet: a complete form says plainly that nothing was sent, and gives the e-mail of the
     imprint. Nothing leaves the browser, nothing is kept.
   · <dialog> with showModal(): the page behind is inert, Escape and a press on the blue backdrop close it, focus comes back
     to the link. The page does not scroll while it is open. Reduced motion: no movement, a short fade only.
   · Narrow screens: a sheet over the whole screen, the title above the form.
   · [data-olv-form="<topic>"] on a page (the contact pages) gets the same form in place, without the popup.

   window.OlvDemo = { open(topic), close(), mount(el, topic), topics } */
(() => {
  if (window.OlvDemo) return;
  const doc = document;
  const REDUCE = '(prefers-reduced-motion: reduce)';
  const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const EMAIL = 'info@olivaw.eu';            // the imprint (home/v14/imprint.html)
  const PHONE = '+49 30 4397920113';         // the imprint
  const HOME = 'home/v14/';                  // the newest homepage build: its privacy page (keep in step with NEWEST in olv-nav-links.js)
  const me = doc.currentScript;
  const ROOT = (() => {
    const r = doc.body && doc.body.dataset.root;
    if (r) return new URL(r, location.href).href;
    try { return new URL('../../', me.src).href; } catch (e) { return new URL('/', location.href).href; }
  })();

  const TOPICS = {
    demo: { title: 'Book a demo', lead: 'See Olivaw with your robots and your building. Tell us a little about your site and we’ll shape the demo around it.' },
    sales: { title: 'Contact sales', lead: 'Tell us about your sites and your robots, and we’ll find the right start with you.', msg: ['Message', false, 'What would you like to talk about?'] },
    partners: { title: 'Partner with Olivaw', lead: 'For robot makers, integrators and distributors. From first call to first joint customer.', msg: ['Message', false, 'Your robots, your market, your plans'] },
    support: { title: 'Support', lead: 'Questions about Olivaw, your robots or your sites? Tell us what happened.', msg: ['How can we help?', true, 'Robot, site and what happened'] },
    press: { title: 'Press contact', lead: 'Press and media requests about Olivaw.', msg: ['Your request', true, 'Outlet, topic and deadline'] },
    contact: { title: 'Write to us', lead: 'Anything else about Olivaw.', msg: ['Message', true, 'Your message'] },
  };
  const NOTE = 'A person from our team replies — no automated sequence.';
  const SAID = 'Thank you. This form is not connected yet, so nothing was sent. Please write to <a href="mailto:' + EMAIL + '">' + EMAIL + '</a> in the meantime.';

  // Hugeicons (MIT), stroke rounded, as in the sprite of the pages
  const ICO = {
    arrow: '<path d="M9 6.65032C9 6.65032 15.9383 6.10759 16.9154 7.08463C17.8924 8.06167 17.3496 15 17.3496 15M16.5 7.5L6.5 17.5" stroke-linecap="round" stroke-linejoin="round"/>',
    mail: '<path d="M2 6L8.91302 9.91697C11.4616 11.361 12.5384 11.361 15.087 9.91697L22 6" stroke-linejoin="round"/><path d="M2.01577 13.4756C2.08114 16.5412 2.11383 18.0739 3.24496 19.2094C4.37608 20.3448 5.95033 20.3843 9.09883 20.4634C11.0393 20.5122 12.9607 20.5122 14.9012 20.4634C18.0497 20.3843 19.6239 20.3448 20.7551 19.2094C21.8862 18.0739 21.9189 16.5412 21.9842 13.4756C22.0053 12.4899 22.0053 11.5101 21.9842 10.5244C21.9189 7.45886 21.8862 5.92609 20.7551 4.79066C19.6239 3.65523 18.0497 3.61568 14.9012 3.53657C12.9607 3.48781 11.0393 3.48781 9.09882 3.53656C5.95033 3.61566 4.37608 3.65521 3.24495 4.79065C2.11382 5.92608 2.08114 7.45885 2.01576 10.5244C1.99474 11.5101 1.99475 12.4899 2.01577 13.4756Z" stroke-linejoin="round"/>',
    call: '<path d="M8.04253 9.89057L8.32962 9.54607C9.13196 8.58326 9.53312 8.10186 9.67708 7.56536C9.79932 7.10976 9.79165 6.62904 9.65494 6.17757C9.49394 5.64593 9.07762 5.17757 8.24498 4.24085C7.64122 3.56162 7.33933 3.222 6.97835 3.09096C6.67272 2.98002 6.33952 2.97023 6.0279 3.06303C5.65985 3.17264 5.33854 3.49395 4.69593 4.13656L3.87514 4.95736C3.42449 5.408 3.19917 5.63332 3.08405 5.94695C2.96892 6.26057 2.99192 6.54106 3.03791 7.10204C3.64253 14.477 9.52318 20.3577 16.8981 20.9623C17.4591 21.0083 17.7396 21.0313 18.0532 20.9161C18.3669 20.801 18.5922 20.5757 19.0428 20.125L19.8636 19.3043C20.5062 18.6616 20.8275 18.3403 20.9371 17.9723C21.03 17.6607 21.0202 17.3275 20.9092 17.0218C20.7782 16.6608 20.4386 16.359 19.7593 15.7552C18.8226 14.9226 18.3542 14.5062 17.8226 14.3452C17.3711 14.2085 16.8904 14.2009 16.4348 14.3231C15.8983 14.4671 15.4169 14.8682 14.4541 15.6706L14.1096 15.9577C11.2048 14.9894 9.00786 12.7866 8.04253 9.89057Z" stroke-linejoin="round"/>',
    close: '<path d="M18 6L6 18M6 6L18 18" stroke-linecap="round" stroke-linejoin="round"/>',
    tick: '<path d="M5 14L8.5 17.5L19 6.5" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  const ico = (n, c = '') => `<svg class="orq-ico ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${ICO[n]}</svg>`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const CSS = `
.orq-ico { display: block; flex: none; width: 24px; height: 24px; }
.orq { display: grid; gap: 18px; margin: 0; font-family: Roboto, system-ui, sans-serif; color: #071426; }
.orq__f { display: grid; gap: 8px; min-width: 0; }
.orq__f label { font-weight: 600; font-size: 14px; line-height: 16px; color: #071426; }
.orq__f label i { font-style: normal; font-weight: 400; color: #5B6B80; }
.orq__f input, .orq__f textarea { width: 100%; box-sizing: border-box; height: 52px; padding: 0 16px; border: 0; border-radius: 12px; background: #fff;
  box-shadow: inset 0 0 0 1px rgba(7, 20, 38, .12); font: 400 16px/24px Roboto, system-ui, sans-serif; color: #071426; transition: box-shadow .15s; }
.orq__f textarea { height: 96px; padding: 14px 16px; resize: vertical; min-height: 72px; max-height: 240px; }
.orq__f input::placeholder, .orq__f textarea::placeholder { color: #8391A3; opacity: 1; }
.orq__f input:hover, .orq__f textarea:hover { box-shadow: inset 0 0 0 1px rgba(7, 20, 38, .28); }
.orq__f input:focus-visible, .orq__f textarea:focus-visible { outline: none; box-shadow: inset 0 0 0 2px #006CF5; }
.orq [data-bad] input, .orq [data-bad] textarea { box-shadow: inset 0 0 0 2px #D92D20; }
.orq__err { margin: 0; font-weight: 500; font-size: 13px; line-height: 16px; color: #D92D20; }
.orq__err:empty { display: none; }
.orq__ok { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 4px 12px; align-items: start; font-size: 13px; line-height: 18px; color: #5B6B80; }
.orq__ok input { width: 20px; height: 20px; margin: 0; accent-color: #006CF5; cursor: pointer; }
.orq__ok label { cursor: pointer; }
.orq__ok a { color: #006CF5; }
.orq__ok .orq__err { grid-column: 2; }
.orq__send { display: inline-flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%; height: 56px; margin-top: 4px; padding: 0 8px 0 28px; border: 0;
  border-radius: 999px; background: #006CF5; color: #fff; font: 500 17px/24px Roboto, system-ui, sans-serif; cursor: pointer; transition: background .2s; }
.orq__send i { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: #fff; color: #006CF5; transition: transform .25s cubic-bezier(.2, .8, .2, 1); }
.orq__send i .orq-ico { width: 20px; height: 20px; }
.orq__send:hover { background: #0057C7; }
.orq__send:hover i { transform: rotate(45deg); }
.orq__send:focus-visible { outline: 2px solid #006CF5; outline-offset: 3px; }
.orq__said { display: flex; gap: 12px; margin: 0; padding: 14px 16px; border-radius: 16px; background: #fff; box-shadow: inset 0 0 0 1px rgba(0, 108, 245, .25);
  font-size: 14px; line-height: 20px; color: #071426; }
.orq__said:empty { display: none; }
.orq__said .orq-ico { width: 20px; height: 20px; color: #006CF5; }
.orq__said a { color: #006CF5; font-weight: 500; }

html.od-open { overflow: hidden; }
.od { box-sizing: border-box; width: min(1120px, calc(100vw - 48px)); max-width: none; max-height: calc(100dvh - 48px); margin: auto; padding: 0; border: 0;
  border-radius: 32px; background: #fff; color: #071426; box-shadow: 0 40px 120px rgba(7, 20, 38, .28); overflow: hidden;
  opacity: 0; transform: translateY(24px) scale(.985); transition: opacity .26s ease, transform .4s cubic-bezier(.2, .8, .2, 1); }
.od.is-on { opacity: 1; transform: none; }
.od::backdrop { background: rgba(0, 108, 245, 0); -webkit-backdrop-filter: blur(0); backdrop-filter: blur(0); transition: background .3s ease, backdrop-filter .3s ease; }
.od.is-on::backdrop { background: rgba(0, 108, 245, .55); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.od__in { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 480px; max-height: calc(100dvh - 48px); overflow: auto; overscroll-behavior: contain; }
.od__logo { position: absolute; top: 36px; left: 36px; z-index: 1; display: block; width: 98px; color: #071426; }
.od__logo svg { display: block; width: 100%; height: auto; }
.od__side { box-sizing: border-box; display: flex; flex-direction: column; min-height: 668px; padding: 176px 56px 48px 64px; }
.od__t { margin: 0; max-width: 9em; font: 300 64px/68px Roboto, system-ui, sans-serif; letter-spacing: -.64px; color: #071426; }
.od__t span { color: #006CF5; }
.od__lead { margin: 24px 0 0; max-width: 26em; font-weight: 400; font-size: 20px; line-height: 30px; color: #5B6B80; }
.od__direct { display: grid; gap: 12px; margin: auto 0 0; padding: 48px 0 0; list-style: none; }
.od__direct a { display: inline-flex; align-items: center; gap: 12px; font-weight: 500; font-size: 16px; line-height: 24px; color: #071426; text-decoration: none; }
.od__direct a:hover { color: #006CF5; }
.od__direct .orq-ico { width: 20px; height: 20px; color: #006CF5; }
.od__note { margin: 20px 0 0; font-size: 14px; line-height: 20px; color: #5B6B80; }
.od__main { display: flex; flex-direction: column; margin: 16px; padding: 28px 40px 40px; border-radius: 24px; background: #EEF2F6; }
.od__h { margin: 0 0 48px; text-align: center; font: 500 16px/24px Roboto, system-ui, sans-serif; color: #006CF5; }
.od__main .orq { flex: 1 1 auto; display: flex; flex-direction: column; }
.od__main .orq__ok { margin-top: auto; padding-top: 12px; }
.od__x { position: absolute; top: 20px; right: 20px; z-index: 1; display: grid; place-items: center; width: 48px; height: 48px; padding: 0; border: 0; border-radius: 50%;
  background: #fff; color: #071426; box-shadow: 0 0 0 1px rgba(7, 20, 38, .1); cursor: pointer; transition: background .2s, color .2s; }
.od__x:hover { background: #071426; color: #fff; }
.od__x:focus-visible { outline: 2px solid #006CF5; outline-offset: 2px; }
@media (max-width: 960px) {
  .od__in { grid-template-columns: minmax(0, 1fr) 420px; }
  .od__logo { top: 32px; left: 32px; }
  .od__side { padding: 150px 32px 40px 40px; }
  .od__t { font-size: 48px; line-height: 52px; }
}
@media (max-width: 760px) {
  .od { width: 100vw; height: 100dvh; max-height: 100dvh; margin: 0; border-radius: 0; transform: translateY(32px); }
  .od__in { display: block; height: 100dvh; max-height: 100dvh; }
  .od__logo { top: 20px; left: 20px; width: 88px; }
  .od__side { min-height: 0; padding: 88px 20px 8px; }
  .od__t { font-size: 40px; line-height: 44px; letter-spacing: -.4px; }
  .od__lead { margin-top: 12px; font-size: 17px; line-height: 25px; }
  .od__direct, .od__note { display: none; }
  .od__main { display: block; margin: 16px 12px 24px; padding: 20px 20px 24px; }
  .od__h { margin-bottom: 28px; }
  .od__main .orq { display: grid; }
  .od__main .orq__ok { margin-top: 0; padding-top: 0; }
  .od__main .od__direct { display: grid; padding-top: 24px; }
  .od__x { position: fixed; top: 12px; right: 12px; }
}
@media (min-width: 761px) { .od__main .od__direct { display: none; } }
@media (prefers-reduced-motion: reduce) {
  .od, .od::backdrop { transition-duration: .15s; transform: none; }
  .orq__send i { transition: none; }
}`;

  const style = () => {
    if (doc.getElementById('olv-demo-css')) return;
    const s = doc.createElement('style'); s.id = 'olv-demo-css'; s.textContent = CSS; doc.head.appendChild(s);
  };

  let uid = 0;
  const formHtml = (topic) => {
    const t = TOPICS[topic] || TOPICS.demo, n = `orq${++uid}`;
    const f = (name, label, type, ph, auto, req = true) => `<div class="orq__f"><label for="${n}-${name}">${esc(label)}${req ? '' : ' <i>(optional)</i>'}</label>`
      + (type === 'area' ? `<textarea id="${n}-${name}" name="${name}" placeholder="${esc(ph)}"${req ? ' required' : ''}></textarea>`
        : `<input id="${n}-${name}" name="${name}" type="${type}" placeholder="${esc(ph)}" autocomplete="${auto}"${req ? ' required' : ''}>`)
      + '<p class="orq__err" aria-live="polite"></p></div>';
    return `<form class="orq" novalidate data-topic="${topic}" aria-label="${esc(t.title)}">`
      + f('name', 'Name', 'text', 'Your name', 'name')
      + f('email', 'Work email', 'email', 'name@company.com', 'email')
      + f('company', 'Company', 'text', 'Company name', 'organization')
      + (t.msg ? f('message', t.msg[0], 'area', t.msg[2], 'off', t.msg[1]) : '')
      + `<div class="orq__ok"><input id="${n}-ok" name="consent" type="checkbox" required><label for="${n}-ok">I agree that Olivaw may contact me about this request. See our <a href="${ROOT}${HOME}privacy.html">privacy policy</a>.</label><p class="orq__err" aria-live="polite"></p></div>`
      + `<button class="orq__send" type="submit"><span>Send request</span><i aria-hidden="true">${ico('arrow')}</i></button>`
      + '<p class="orq__said" role="status" aria-live="polite"></p></form>';
  };
  const LOGO = '<svg viewBox="0 0 436 111" aria-hidden="true" focusable="false"><g fill="currentColor"><path d="M353.402 109L333.754 44.36H351.994L363.514 87.496L376.57 44.36H394.042L406.522 87.496L418.042 44.36H435.514L415.866 109H397.114L384.954 67.4L372.154 109H353.402Z"/><path d="M287.86 110.92C283.508 110.92 279.626 110.088 276.212 108.424C272.799 106.76 270.111 104.392 268.148 101.32C266.186 98.2054 265.204 94.4934 265.204 90.1841C265.204 86.5147 266.122 83.2507 267.956 80.3921C269.791 77.5334 272.564 75.1867 276.276 73.3521C280.031 71.4747 284.767 70.2161 290.484 69.576C296.244 68.8934 303.028 68.936 310.836 69.704L311.028 81.6081C306.378 80.8401 302.26 80.4774 298.676 80.5201C295.135 80.5627 292.148 80.9254 289.716 81.6081C287.327 82.2907 285.514 83.2934 284.276 84.6161C283.039 85.896 282.42 87.4534 282.42 89.288C282.42 91.8054 283.359 93.7467 285.236 95.1121C287.114 96.4347 289.652 97.0961 292.852 97.0961C295.626 97.0961 298.122 96.6054 300.34 95.6241C302.559 94.6427 304.33 93.2134 305.652 91.3361C306.975 89.4587 307.636 87.1761 307.636 84.4881V69.0001C307.636 66.4827 307.103 64.2854 306.036 62.4081C305.012 60.4881 303.391 59.0161 301.172 57.9921C298.954 56.9254 296.052 56.3921 292.468 56.3921C289.14 56.3921 285.812 56.9041 282.484 57.9281C279.199 58.9094 276.191 60.4241 273.46 62.472L268.532 49.416C272.671 46.7707 277.066 44.8507 281.716 43.6561C286.367 42.4187 290.911 41.8 295.348 41.8C301.407 41.8 306.698 42.7601 311.22 44.6801C315.743 46.6001 319.242 49.5654 321.716 53.576C324.234 57.544 325.492 62.6001 325.492 68.7441V109H309.236V101.896C307.103 104.797 304.18 107.037 300.468 108.616C296.756 110.152 292.554 110.92 287.86 110.92Z"/><path d="M215.175 109L191.879 44.36H212.039L227.143 92.872H224.903L239.687 44.36H259.399L236.807 109H215.175Z"/><path d="M162.812 109V44.3601H181.5V109H162.812ZM172.156 32.7982C169.426 32.7982 167.069 31.9565 165.087 30.2733C163.104 28.5526 162.113 26.2709 162.113 23.4281C162.113 20.5479 163.104 18.2662 165.087 16.5829C167.069 14.8623 169.426 14.002 172.156 14.002C174.887 14.002 177.243 14.8623 179.226 16.5829C181.208 18.2662 182.2 20.5479 182.2 23.4281C182.2 26.2709 181.208 28.5526 179.226 30.2733C177.243 31.9565 174.887 32.7982 172.156 32.7982Z"/><path d="M125.937 109V16.84H144.625V109H125.937Z"/><path d="M99.0236 22.0273C105.916 31.215 110 42.6304 110 55C110 85.3756 85.3756 110 55 110C42.6304 110 31.215 105.916 22.0273 99.0236L27.2516 93.7993C32.9415 88.1094 41.8101 87.5986 49.7633 88.8214C51.4705 89.0838 53.2193 89.22 55 89.22C73.8991 89.22 89.22 73.8991 89.22 55C89.22 53.2193 89.0838 51.4705 88.8214 49.7633C87.5986 41.8101 88.1094 32.9415 93.7993 27.2516L99.0236 22.0273Z"/></g><path class="accent" d="M55 0C67.3692 1.74473e-05 78.7845 4.08378 87.972 10.9758L82.7473 16.2004C77.0577 21.8901 68.1894 22.4012 60.2364 21.1786C58.5293 20.9162 56.7806 20.78 55 20.78C36.1009 20.78 20.7801 36.1009 20.78 55C20.78 56.7806 20.9162 58.5293 21.1786 60.2364C22.4012 68.1894 21.8901 77.0577 16.2004 82.7473L10.9751 87.9727C4.08307 78.7851 1.74453e-05 67.3692 0 55C9.13942e-05 24.6245 24.6245 2.28513e-05 55 0Z"/></svg>';
  const direct = `<ul class="od__direct"><li><a href="mailto:${EMAIL}">${ico('mail')}${EMAIL}</a></li><li><a href="tel:${PHONE.replace(/\s/g, '')}">${ico('call')}${PHONE}</a></li></ul>`;

  const wire = (form) => {
    const said = form.querySelector('.orq__said');
    const say = (field, text) => {
      const box = field.closest('.orq__f, .orq__ok'), err = box && box.querySelector('.orq__err');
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
    const fields = () => [...form.querySelectorAll('input, textarea')];
    form.addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') say(e.target, test(e.target)); said.innerHTML = ''; });
    form.addEventListener('change', (e) => { if (e.target.getAttribute('aria-invalid') === 'true') say(e.target, test(e.target)); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      let first = null;
      fields().forEach((f) => { const t = test(f); say(f, t); if (t && !first) first = f; });
      if (first) { said.innerHTML = ''; first.focus(); return; }
      // complete; there is no service behind the form yet: nothing is sent and nothing is kept
      said.innerHTML = ico('tick') + '<span>' + SAID + '</span>';
    });
  };

  const mount = (el, topic) => {
    style();
    el.innerHTML = formHtml(TOPICS[topic] ? topic : 'contact');
    wire(el.querySelector('form'));
  };

  let dlg = null, back = null;
  const build = () => {
    style();
    dlg = doc.createElement('dialog');
    dlg.className = 'od';
    dlg.setAttribute('aria-labelledby', 'od-t');
    dlg.innerHTML = '<div class="od__in">' + `<span class="od__logo">${LOGO}</span>` + '<div class="od__side"><h2 class="od__t" id="od-t"></h2><p class="od__lead"></p>' + direct
      + `<p class="od__note">${NOTE}</p></div><div class="od__main"></div></div>`
      + `<button class="od__x" type="button" aria-label="Close">${ico('close')}</button>`;
    doc.body.appendChild(dlg);
    dlg.querySelector('.od__x').addEventListener('click', () => close());
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });       // the blue backdrop
  };
  const open = (topic = 'demo') => {
    if (!TOPICS[topic]) topic = 'contact';
    if (!dlg) build();
    const t = TOPICS[topic];
    const words = t.title.split(' ');
    dlg.querySelector('.od__t').innerHTML = words.length > 1 ? esc(words.slice(0, -1).join(' ')) + ' <span>' + esc(words[words.length - 1]) + '</span>' : esc(t.title);
    dlg.querySelector('.od__lead').textContent = t.lead;
    const main = dlg.querySelector('.od__main');
    main.innerHTML = '<h3 class="od__h">Quick form</h3>' + formHtml(topic) + direct;
    wire(main.querySelector('form'));
    back = doc.activeElement;
    if (!dlg.open) {
      doc.documentElement.classList.add('od-open');
      try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
      requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add('is-on')));
    }
    const first = main.querySelector('input');
    if (window.matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
    else dlg.focus({ preventScroll: true });
    dlg.querySelector('.od__in').scrollTop = 0;
  };
  const close = () => {
    if (!dlg || !dlg.open) return;
    dlg.classList.remove('is-on');
    const done = () => {
      try { dlg.close(); } catch (e) { dlg.removeAttribute('open'); }
      doc.documentElement.classList.remove('od-open');
      if (back && back.focus) try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ }
    };
    setTimeout(done, window.matchMedia(REDUCE).matches ? 120 : 240);
  };

  // the words of a link → its topic; null: the link opens the contact page itself
  const topicOf = (text) => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (/^contact( us)?$/i.test(t)) return null;
    if (/demo|book a call/i.test(t)) return 'demo';
    if (/sales|use case/i.test(t)) return 'sales';
    if (/partner/i.test(t)) return 'partners';
    if (/support/i.test(t)) return 'support';
    if (/press/i.test(t)) return 'press';
    return 'contact';
  };
  // the element a press lands on → its topic, or null (not ours: the press does what it always did)
  const trigger = (path) => {
    if (dlg && path.includes(dlg)) return null;
    const own = path.find((n) => n.nodeType === 1 && n.hasAttribute && n.hasAttribute('data-olv-request'));
    if (own) return own.getAttribute('data-olv-request') || 'demo';
    // a link, or the header's items that act as links (role="link" with data-href, see olv-nav-links.js)
    const a = path.find((n) => n.nodeType === 1 && ((n.tagName === 'A' && n.href) || (n.getAttribute && n.getAttribute('role') === 'link' && n.dataset && n.dataset.href)));
    if (!a || a.target === '_blank') return null;
    let u;
    try { u = new URL(a.tagName === 'A' ? a.href : a.dataset.href, location.href); } catch (err) { return null; }
    if (u.origin !== location.origin || !/\/contact\/(index\.html)?$/.test(u.pathname) || (u.hash && u.hash !== '#demo')) return null;
    return u.hash === '#demo' ? 'demo' : topicOf(a.getAttribute('aria-label') || a.textContent || '');
  };
  // capture: before the header's own handlers, which would open the page
  doc.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const topic = trigger(e.composedPath());
    if (!topic) return;
    e.preventDefault();
    e.stopPropagation();
    open(topic);
  }, true);
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.defaultPrevented) return;
    const path = e.composedPath();
    if (path[0] && path[0].tagName === 'A') return;      // a real link: Enter makes a click, handled above
    const topic = trigger(path);
    if (!topic) return;
    e.preventDefault();
    e.stopPropagation();
    open(topic);
  }, true);

  const init = () => doc.querySelectorAll('[data-olv-form]').forEach((el) => mount(el, el.getAttribute('data-olv-form')));
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();

  window.OlvDemo = { open, close, mount, topics: Object.keys(TOPICS) };
})();
