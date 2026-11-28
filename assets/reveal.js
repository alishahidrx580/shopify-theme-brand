/**
 * Reveal-on-scroll module.
 *
 * Replaces the React `Reveal` component (src/components/Reveal.tsx).
 * Observes any element with `data-reveal` and applies the `.in` class when
 * it enters the viewport, triggering the CSS transition defined in
 * critical.css (`[data-reveal]` -> `[data-reveal].in`).
 *
 * The hidden state is gated behind `html.reveal-ready`, which this file adds
 * only after marking everything already on screen as `.in`. Two consequences
 * worth keeping in mind before changing any of it:
 *   - nothing above the fold is ever hidden, so LCP is untouched;
 *   - if this script does not run, nothing is hidden and the page is simply
 *     static. It can never leave content invisible.
 *
 * Honours `prefers-reduced-motion: reduce` and Shopify's editor designMode by
 * short-circuiting the observer and applying `.in` immediately, so editors
 * never see blank sections.
 *
 * Optional per-element settings via data attributes:
 *   data-reveal-delay="120"   (milliseconds before applying .in)
 */
(function () {
  'use strict';

  const SELECTOR = '[data-reveal]';

  // The class that switches the hidden state on. critical.css hides
  // `[data-reveal]:not(.in)` only under `html.reveal-ready`, so until this is
  // set nothing on the page is hidden - which is what makes a failed or absent
  // script harmless rather than a blank page.
  const GATE = 'reveal-ready';

  // Generous at the bottom: an element a little below the fold counts as on
  // screen, because it would be there before any reveal could finish anyway.
  function inViewport(el) {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return true; // nothing to show; never hide it
    return r.bottom > 0 && r.top < (window.innerHeight || 0) + 80;
  }

  function showImmediately() {
    document.querySelectorAll(SELECTOR).forEach((el) => el.classList.add('in'));
  }

  function init() {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const inDesignMode = window.Shopify && window.Shopify.designMode === true;

    if (prefersReducedMotion || inDesignMode || !('IntersectionObserver' in window)) {
      showImmediately();
      observeNew();
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          const delay = parseInt(el.getAttribute('data-reveal-delay') || '0', 10);
          if (delay > 0) {
            setTimeout(() => el.classList.add('in'), delay);
          } else {
            el.classList.add('in');
          }
          observer.unobserve(el);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -60px 0px' }
    );

    // Everything already on screen is marked `.in` BEFORE the gate class goes
    // on, so it is never hidden for even one frame. That is what keeps the
    // Largest Contentful Paint element - which on some templates sits inside a
    // `data-reveal` wrapper - out of the animation entirely. Both steps happen
    // in this one synchronous block, so the browser cannot paint between them.
    const all = document.querySelectorAll(SELECTOR);
    all.forEach((el) => {
      if (inViewport(el)) el.classList.add('in');
    });
    document.documentElement.classList.add(GATE);

    all.forEach((el) => {
      if (!el.classList.contains('in')) observer.observe(el);
    });

    // Pick up elements added later (cart drawer line items, AJAX'd product grids, etc.)
    observeNew(observer);
  }

  function observeNew(observer) {
    if (!('MutationObserver' in window)) return;
    const mo = new MutationObserver((mutations) => {
      mutations.forEach((m) => {
        m.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          const take = (el) => {
            // Already on screen: show it now. Waiting for the observer's first
            // callback would flash it hidden for a frame, which is what an
            // AJAX'd collection grid would do on every filter change.
            if (!observer || inViewport(el)) {
              el.classList.add('in');
              return;
            }
            observer.observe(el);
          };
          if (node.matches && node.matches(SELECTOR)) take(node);
          if (node.querySelectorAll) node.querySelectorAll(SELECTOR).forEach(take);
        });
      });
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Re-observe when the theme editor injects/swaps sections.
  document.addEventListener('shopify:section:load', init);
  document.addEventListener('shopify:section:select', () => {
    document.querySelectorAll(SELECTOR).forEach((el) => el.classList.add('in'));
  });
})();
