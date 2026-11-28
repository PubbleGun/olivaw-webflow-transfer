/* <olv-nav-3> — the landing header as it stands in the Figma component nav/mega-menu on 18 Nov 2026
   (instance 1106:28312 in the frame "D01 · Hero ZERO COn0 336", 1755 × 80).

   It is <olv-nav-2> (olv-nav-2.js, which stays as it is for Concept Zero v2) with the items in the order the
   component has now: "Technology" stands before "Resources" (it was the last item). Nothing else differs: the same
   bar, the same panels, the same keyboard and pointer behaviour, the same events and API. In the Hero Lab the panel
   of "Technology" still holds the working links of the lab and the versions; its id for open() stays "company".
   On a narrow host the one item that stays is still "Technology" (the lab), not the last one.
   Load olv-nav.js and olv-nav-2.js first; this file builds on their elements.

   <olv-nav-3></olv-nav-3>        the host is a block 1755 u × 80 u; the page places it */
(() => {
  if (customElements.get('olv-nav-3')) return;
  const Base = customElements.get('olv-nav-2');
  if (!Base) { console.warn('olv-nav-3: load olv-nav.js and olv-nav-2.js first'); return; }

  // narrow hosts keep one item: the one whose panel holds the lab (in <olv-nav> that is the last item; here it is
  // "Technology", which is no longer the last)
  const CSS = `
    @container (max-width: 900px) {
      .items li:last-child:not(.lab) { display: none; }
      .items li.lab { display: block; }
    }
  `;

  class OlvNav3 extends Base {
    _build() {
      super._build();
      // the list item of "Technology" moves in front of the one of "Resources": tab order and arrow keys follow
      const root = this.shadowRoot;
      const tech = root.querySelector('.item[data-menu="company"]'), res = root.querySelector('.item[data-menu="resources"]');
      const a = tech && tech.closest('li'), b = res && res.closest('li');
      if (a && b && a.parentNode === b.parentNode) {
        b.parentNode.insertBefore(a, b);
        a.classList.add('lab');
        [...root.querySelectorAll('style')].pop().insertAdjacentHTML('afterend', `<style>${CSS}</style>`);
      }
    }
  }
  customElements.define('olv-nav-3', OlvNav3);
})();
