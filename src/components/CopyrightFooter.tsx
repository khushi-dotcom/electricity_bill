import React, { useEffect, useRef } from 'react';

const ATTRIBUTION_TEXT = '\u00A9 2026 \u00B7 Made by Caroline Khushi';

function buildShadowContent(shadow: ShadowRoot) {
  shadow.textContent = '';

  const style = document.createElement('style');
  style.textContent = `
    :host {
      display: block !important;
      visibility: visible !important;
      opacity: 1 !important;
      pointer-events: auto !important;
      user-select: none;
    }
    .ck-bar {
      display: flex !important;
      align-items: center;
      justify-content: center;
      padding: 16px 24px;
      border-top: 1px solid #e2e8f0;
      color: #64748b;
      font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 0.01em;
      text-align: center;
    }
  `;

  const bar = document.createElement('div');
  bar.className = 'ck-bar';
  bar.textContent = ATTRIBUTION_TEXT;

  shadow.appendChild(style);
  shadow.appendChild(bar);
}

export default function CopyrightFooter() {
  const anchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;

    const mountHost = (): HTMLElement => {
      const host = document.createElement('footer');
      host.setAttribute('aria-label', 'Copyright');
      host.style.setProperty('display', 'block', 'important');
      host.style.setProperty('visibility', 'visible', 'important');
      host.style.setProperty('opacity', '1', 'important');
      const shadow = host.attachShadow({ mode: 'closed' });
      buildShadowContent(shadow);
      anchor.replaceChildren(host);
      return host;
    };

    let hostEl = mountHost();

    const enforceVisibility = () => {
      if (!anchor.isConnected) return;

      if (!hostEl.isConnected || hostEl.parentElement !== anchor) {
        hostEl = mountHost();
        return;
      }

      const computed = window.getComputedStyle(hostEl);
      if (
        computed.display === 'none' ||
        computed.visibility === 'hidden' ||
        parseFloat(computed.opacity) < 0.9 ||
        hostEl.hidden
      ) {
        hostEl.hidden = false;
        hostEl.removeAttribute('class');
        hostEl.style.setProperty('display', 'block', 'important');
        hostEl.style.setProperty('visibility', 'visible', 'important');
        hostEl.style.setProperty('opacity', '1', 'important');
      }
    };

    const parentEl = anchor.parentElement;
    const observer = new MutationObserver(() => {
      if (parentEl && !anchor.isConnected) {
        parentEl.appendChild(anchor);
      }
      enforceVisibility();
    });

    if (parentEl) {
      observer.observe(parentEl, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class', 'hidden'],
      });
    }

    const intervalId = window.setInterval(enforceVisibility, 2500);

    return () => {
      observer.disconnect();
      window.clearInterval(intervalId);
    };
  }, []);

  return <div ref={anchorRef} className="mt-auto w-full" />;
}
