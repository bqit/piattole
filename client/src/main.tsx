import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/jersey-10/400.css';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/700.css';
import './design/tokens.css';
import './styles.css';
import { App } from './App.tsx';
import { installTranslator } from './i18n.ts';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
installTranslator();

// Niente tooltip del browser al passaggio del mouse: il testo del title diventa un'etichetta per gli screen reader.
function stripTitle(el: Element): void {
  const t = el.getAttribute('title');
  if (t === null) return;
  if (t && !el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', t);
  el.removeAttribute('title');
}
document.querySelectorAll('[title]').forEach(stripTitle);
new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === 'attributes' && m.target instanceof Element) stripTitle(m.target);
    m.addedNodes.forEach((n) => {
      if (!(n instanceof Element)) return;
      stripTitle(n);
      n.querySelectorAll('[title]').forEach(stripTitle);
    });
  }
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
