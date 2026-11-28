/* <olv-nav-4> — the landing header as it stands in the Figma component nav/mega-menu on 22 Nov 2026
   (instance 1111:32616 in the homepage frame "O.landing V1" 1111:31235, 1785 × 80).

   It is <olv-nav-3> (olv-nav-3.js, which stays as it is for Concept Zero v3 to v5) with one word changed: the second
   item of the bar now reads "Industries" where it read "Solutions". Its panel is the same ("By industry", "By use
   case"), and so is everything else: the bar, the other items, keyboard and pointer, the events and the API (its
   id for open() stays "solutions"). Load olv-nav.js, olv-nav-2.js and olv-nav-3.js first.

   <olv-nav-4></olv-nav-4>        the host is a block 1755 u × 80 u; the page places it */
(() => {
  if (customElements.get('olv-nav-4')) return;
  const Base = customElements.get('olv-nav-3');
  if (!Base) { console.warn('olv-nav-4: load olv-nav.js, olv-nav-2.js and olv-nav-3.js first'); return; }
  const LABEL = 'Industries';

  class OlvNav4 extends Base {
    _build() {
      super._build();
      const root = this.shadowRoot;
      const item = root.querySelector('.item[data-menu="solutions"]'), panel = root.querySelector('.panel[data-menu="solutions"]');
      if (item) {
        const word = [...item.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        if (word) word.textContent = LABEL;
      }
      if (panel) panel.setAttribute('aria-label', LABEL);
    }
  }
  customElements.define('olv-nav-4', OlvNav4);
})();
