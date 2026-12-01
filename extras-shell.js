// One reusable pop-up panel ("sheet") plus small drawing helpers shared by the new shop features.
import { createOverlay, esc, t } from './dom.js';
import { watchSVG } from './watch-art.js';

export function ensureCss() {
  if (document.querySelector('link[data-wx-css]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = './extras.css';
  link.dataset.wxCss = '1';
  document.head.append(link);
}

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

// Watch picture or its drawing; a broken photo falls back to the drawing.
export function art(w, alt = '') {
  const box = el('div', 'wx-art');
  if (w && w.image) {
    const img = new Image();
    img.src = w.image;
    img.alt = alt;
    img.loading = 'lazy';
    img.addEventListener('error', () => { box.innerHTML = watchSVG(w); }, { once: true });
    box.append(img);
  } else if (w) {
    box.innerHTML = watchSVG(w);
  }
  return box;
}

export const caseMm = (w) => {
  const m = /(\d{2}(?:\.\d)?)/.exec(String((w && w.caseSize) || ''));
  const n = m ? Number(m[1]) : 38;
  return n >= 20 && n <= 55 ? n : 38;
};

export const stars = (n) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);

let sheetApi = null;
export function sheet() {
  if (sheetApi) return sheetApi;
  const backdrop = el('div', 'wx-backdrop');
  backdrop.hidden = true;
  const dialog = el('div', 'wx-sheet');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'wxSheetTitle');
  dialog.tabIndex = -1;
  const head = el('div', 'wx-sheet__head');
  const title = el('h2', 'wx-sheet__title');
  title.id = 'wxSheetTitle';
  const close = el('button', 'wx-icon-btn');
  close.type = 'button';
  close.innerHTML = '<span aria-hidden="true">&times;</span>';
  close.setAttribute('aria-label', t('x.close'));
  head.append(title, close);
  const body = el('div', 'wx-sheet__body');
  dialog.append(head, body);
  backdrop.append(dialog);
  document.body.append(backdrop);

  let onClose = null;
  const overlay = createOverlay(backdrop, dialog, { onClose: () => { const fn = onClose; onClose = null; if (fn) fn(); } });
  close.addEventListener('click', () => overlay.close());

  sheetApi = {
    open(heading, content, { wide = false, focus, closed } = {}) {
      if (overlay.isOpen()) { onClose = null; overlay.close(); }
      title.textContent = heading;
      dialog.classList.toggle('is-wide', wide);
      body.replaceChildren();
      if (typeof content === 'string') body.innerHTML = content; else if (content) body.append(content);
      onClose = closed || null;
      overlay.open(focus || close);
    },
    close: () => overlay.close(),
    isOpen: overlay.isOpen,
    body,
  };
  return sheetApi;
}

export const safeText = (s) => esc(s);
