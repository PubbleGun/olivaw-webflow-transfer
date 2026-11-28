/* <olv-nav-6> — the landing header with the menu of 28 Nov 2026 (Pavel: "the top menu changed").

   It is <olv-nav-5> (olv-nav-5.js, which stays as it is for every build published before) with the bar of the Figma
   component nav/mega-menu as it stands now (636:2139): five items, Product · Industries · Partners · Integrations ·
   Company.
   · "Resources" leaves the bar (its pages stay in the footer); its item and its panel are removed, so tab order and the
     arrow keys skip it;
   · the item that read "Technology" reads "Company" again: its panel holds the company pages (About us, Team, Careers,
     Security & Trust, Contact), and the item leads to the Company page (hero/lib/olv-nav-links.js, r=9);
   · the item of the page one is on is drawn with an outline (Pavel: "on the page of a section its button is outlined,
     so we know where we are"): a 1 px line in the colour of the text (white on a dark hero, navy on a light part), no
     fill. An open panel still shows its own pill on the item that opened it.
   Load olv-nav.js, olv-nav-2.js, olv-nav-3.js, olv-nav-4.js and olv-nav-5.js first.

   <olv-nav-6 tone="dark"></olv-nav-6>   the host is the same block as <olv-nav-5> (1779 u × 80 u); the page places it */
(() => {
  if (customElements.get('olv-nav-6')) return;
  const Base = customElements.get('olv-nav-5');
  if (!Base) { console.warn('olv-nav-6: load olv-nav.js to olv-nav-5.js first'); return; }
  const CSS = `
    :host .item[data-current] { background: transparent !important; box-shadow: inset 0 0 0 1px currentColor; }
    :host .item[data-current][aria-expanded="true"] { box-shadow: none; }
  `;

  class OlvNav6 extends Base {
    _build() {
      super._build();
      const root = this.shadowRoot;
      // Resources: out of the bar, with its panel
      const res = root.querySelector('.item[data-menu="resources"]');
      if (res && res.closest('li')) res.closest('li').remove();
      const rp = root.querySelector('.panel[data-menu="resources"]');
      if (rp) rp.remove();
      // "Technology" reads "Company"
      const co = root.querySelector('.item[data-menu="company"]'), cp = root.querySelector('.panel[data-menu="company"]');
      if (co) {
        const word = [...co.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        if (word) word.textContent = 'Company';
      }
      if (cp) cp.setAttribute('aria-label', 'Company');
      const st = document.createElement('style');
      st.textContent = CSS;
      root.appendChild(st);
    }
  }
  customElements.define('olv-nav-6', OlvNav6);
})();
