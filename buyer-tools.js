// Buyer shortlist tools: save (heart) with "collectors watching", compare up to 3 watches,
// recently viewed / saved strip, and sharing a direct link to one watch.
import { $, t, toast, kvGet, kvSet } from './dom.js';
import { el, art, sheet } from './extras-shell.js';

const KEYS = { saved: 'bw.saved', recent: 'bw.recent' };
const MAX_COMPARE = 3;
const HEART = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.2 3 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.6 0 5.7 3.7 4.2 7.2C19.5 16.4 12 21 12 21z"/></svg>';
const CONDITIONS = ['box', 'unpolished', 'serviced', 'originalDial'];

export function initBuyerTools(ctx) {
  const { getWatches, findWatch, openWatch, formatPrice, backend, getStats, copyText } = ctx;
  let saved = [];
  let recent = [];
  let compare = [];
  let tab = 'recent';

  /* ---------- shortlist strip (recently viewed / saved) ---------- */
  const strip = el('section', 'wx-strip');
  strip.setAttribute('aria-labelledby', 'wxStripTitle');
  strip.hidden = true;
  strip.innerHTML = `
    <div class="wx-strip__head">
      <h2 class="wx-strip__title" id="wxStripTitle"></h2>
      <div class="wx-tabs" role="group">
        <button type="button" class="wx-tab" data-tab="recent"></button>
        <button type="button" class="wx-tab" data-tab="saved"></button>
      </div>
    </div>
    <div class="wx-strip__row"></div>
    <p class="wx-strip__empty" hidden></p>`;
  const grid = $('grid');
  grid.before(strip);
  strip.querySelector('#wxStripTitle').textContent = t('x.strip.title');
  const row = strip.querySelector('.wx-strip__row');
  const emptyNote = strip.querySelector('.wx-strip__empty');

  function renderStrip() {
    const ids = tab === 'saved' ? saved : recent;
    const list = ids.map(findWatch).filter(Boolean);
    strip.hidden = !recent.length && !saved.length;
    strip.querySelectorAll('.wx-tab').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
      b.textContent = t(b.dataset.tab === 'saved' ? 'x.strip.saved' : 'x.strip.recent', { n: b.dataset.tab === 'saved' ? saved.length : recent.length });
    });
    row.replaceChildren(...list.map((w) => {
      const b = el('button', 'wx-mini');
      b.type = 'button';
      b.dataset.wxOpen = w.id;
      b.setAttribute('aria-label', t('card.openLabel', { name: `${w.brand} ${w.model}` }));
      const info = el('span', 'wx-mini__info');
      info.append(el('strong', '', `${w.brand} ${w.model}`), el('span', '', formatPrice(w.priceNgn)));
      b.append(art(w), info);
      return b;
    }));
    emptyNote.hidden = list.length > 0;
    emptyNote.textContent = t(tab === 'saved' ? 'x.strip.noSaved' : 'x.strip.noRecent');
  }

  strip.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { tab = tb.dataset.tab; renderStrip(); return; }
    const open = e.target.closest('[data-wx-open]');
    if (open) openWatch(open.dataset.wxOpen);
  });

  /* ---------- hearts and compare toggles on each card ---------- */
  function decorate(root) {
    const stats = getStats();
    root.querySelectorAll('.card[data-id]').forEach((card) => {
      const id = card.dataset.id;
      const top = card.querySelector('.card__top');
      if (!top || top.querySelector('.wx-card-tools')) return;
      const w = findWatch(id);
      const name = w ? `${w.brand} ${w.model}` : id;
      const tools = el('div', 'wx-card-tools');
      const heart = el('button', `wx-heart${saved.includes(id) ? ' is-on' : ''}`);
      heart.type = 'button';
      heart.dataset.wxSave = id;
      heart.setAttribute('aria-pressed', String(saved.includes(id)));
      heart.setAttribute('aria-label', t(saved.includes(id) ? 'x.unsaveLabel' : 'x.saveLabel', { name }));
      heart.innerHTML = HEART;
      const cmp = el('button', `wx-cmp${compare.includes(id) ? ' is-on' : ''}`, t('x.compare'));
      cmp.type = 'button';
      cmp.dataset.wxCompare = id;
      cmp.setAttribute('aria-pressed', String(compare.includes(id)));
      tools.append(heart, cmp);
      top.append(tools);
      const n = Number(stats.watchers[id]) || 0;
      if (n > 0) {
        const body = card.querySelector('.card__body');
        if (body) body.append(el('p', 'wx-watching', t(n === 1 ? 'x.watchingOne' : 'x.watching', { n })));
      }
    });
  }

  async function toggleSave(id) {
    const on = !saved.includes(id);
    saved = on ? [id, ...saved].slice(0, 40) : saved.filter((x) => x !== id);
    const stats = getStats();
    stats.watchers[id] = Math.max(0, (Number(stats.watchers[id]) || 0) + (on ? 1 : -1));
    await kvSet(KEYS.saved, saved);
    backend.trackStat(id, on ? 'watch' : 'unwatch');
    toast(t(on ? 'x.savedToast' : 'x.unsavedToast'));
    ctx.rerender();
    renderStrip();
  }

  function toggleCompare(id) {
    if (compare.includes(id)) compare = compare.filter((x) => x !== id);
    else if (compare.length >= MAX_COMPARE) { toast(t('x.compareMax', { n: MAX_COMPARE })); return; }
    else compare.push(id);
    ctx.rerender();
    renderBar();
  }

  document.addEventListener('click', (e) => {
    const s = e.target.closest('[data-wx-save]');
    if (s) { e.stopPropagation(); toggleSave(s.dataset.wxSave); return; }
    const c = e.target.closest('[data-wx-compare]');
    if (c) { e.stopPropagation(); toggleCompare(c.dataset.wxCompare); }
  }, true);

  /* ---------- compare bar and table ---------- */
  const bar = el('div', 'wx-cbar');
  bar.hidden = true;
  const barText = el('span', 'wx-cbar__text');
  const barGo = el('button', 'btn btn--primary btn--sm', t('x.compareGo'));
  barGo.type = 'button';
  const barClear = el('button', 'btn btn--ghost btn--sm', t('x.compareClear'));
  barClear.type = 'button';
  bar.append(barText, barGo, barClear);
  document.body.append(bar);

  function renderBar() {
    compare = compare.filter((id) => findWatch(id));
    bar.hidden = compare.length === 0;
    barText.textContent = t('x.compareCount', { n: compare.length });
    barGo.disabled = compare.length < 2;
  }
  barClear.addEventListener('click', () => { compare = []; ctx.rerender(); renderBar(); });
  barGo.addEventListener('click', openCompare);

  function openCompare() {
    const list = compare.map(findWatch).filter(Boolean);
    if (list.length < 2) return;
    const table = el('table', 'wx-table');
    const head = el('tr');
    head.append(el('th', '', ''));
    list.forEach((w) => {
      const th = el('th');
      const b = el('button', 'wx-table__open');
      b.type = 'button';
      b.dataset.wxOpen = w.id;
      b.append(art(w), el('span', '', `${w.brand} ${w.model}`));
      th.append(b);
      head.append(th);
    });
    const thead = el('thead');
    thead.append(head);
    const tbody = el('tbody');
    const rows = [
      ['x.cmp.price', (w) => formatPrice(w.priceNgn)],
      ['x.cmp.status', (w) => t(`status.${w.status}`)],
      ['x.cmp.year', (w) => String(w.year)],
      ['x.cmp.ref', (w) => w.ref],
      ['x.cmp.movement', (w) => w.movement],
      ['x.cmp.caliber', (w) => w.caliber],
      ['x.cmp.case', (w) => w.caseSize],
      ['x.cmp.rate', (w) => w.rate],
      ['x.cmp.type', (w) => t(`kind.${w.kind}`)],
      ...CONDITIONS.map((c) => [`tag.${c}`, (w) => t((w.conditions || []).includes(c) ? 'matrix.yes' : 'matrix.no')]),
    ];
    rows.forEach(([key, fn]) => {
      const tr = el('tr');
      tr.append(el('th', '', t(key)));
      list.forEach((w) => tr.append(el('td', '', fn(w) || '–')));
      tbody.append(tr);
    });
    table.append(thead, tbody);
    const wrap = el('div', 'wx-table-wrap');
    wrap.append(table);
    wrap.addEventListener('click', (e) => {
      const o = e.target.closest('[data-wx-open]');
      if (o) { sheet().close(); openWatch(o.dataset.wxOpen); }
    });
    sheet().open(t('x.compareTitle'), wrap, { wide: true });
  }

  /* ---------- recently viewed, view counts, sharing ---------- */
  const seenThisVisit = new Set();
  async function viewed(w) {
    recent = [w.id, ...recent.filter((x) => x !== w.id)].slice(0, 10);
    kvSet(KEYS.recent, recent);
    renderStrip();
    if (!seenThisVisit.has(w.id)) {
      seenThisVisit.add(w.id);
      const stats = getStats();
      stats.views[w.id] = (Number(stats.views[w.id]) || 0) + 1;
      backend.trackStat(w.id, 'view');
    }
  }

  const linkFor = (w) => `${location.origin}${location.pathname}#watch=${encodeURIComponent(w.id)}`;

  async function share(w) {
    const url = linkFor(w);
    const text = t('x.share.text', { name: `${w.brand} ${w.model}`, year: w.year, price: formatPrice(w.priceNgn) });
    if (navigator.share) {
      try { await navigator.share({ title: `${w.brand} ${w.model}`, text, url }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    const box = el('div', 'wx-stack');
    const preview = el('div', 'wx-share-card');
    const info = el('div');
    info.append(el('strong', '', `${w.brand} ${w.model}`), el('p', 'wx-muted', `${w.year} · ${formatPrice(w.priceNgn)}`));
    preview.append(art(w, `${w.brand} ${w.model}`), info);
    const actions = el('div', 'wx-row');
    const wa = el('a', 'btn btn--wa', t('x.share.wa'));
    wa.href = `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;
    wa.target = '_blank';
    wa.rel = 'noopener';
    const copy = el('button', 'btn btn--outline', t('x.share.copy'));
    copy.type = 'button';
    copy.addEventListener('click', async () => toast(t((await copyText(`${text}\n${url}`)) ? 'x.share.copied' : 'toast.copyFailed')));
    actions.append(wa, copy);
    box.append(preview, actions);
    sheet().open(t('x.share.title'), box);
  }

  function openFromHash() {
    const m = /^#watch=([^&]+)/.exec(location.hash);
    if (!m) return;
    const id = decodeURIComponent(m[1]);
    if (findWatch(id)) openWatch(id);
  }
  window.addEventListener('hashchange', openFromHash);

  async function load() {
    const [s, r] = await Promise.all([kvGet(KEYS.saved), kvGet(KEYS.recent)]);
    saved = Array.isArray(s) ? s.filter((x) => typeof x === 'string') : [];
    recent = Array.isArray(r) ? r.filter((x) => typeof x === 'string') : [];
    if (!recent.length && saved.length) tab = 'saved';
    renderStrip();
    ctx.rerender();
  }

  return {
    decorate,
    viewed,
    share,
    load,
    openFromHash,
    refresh() { renderStrip(); renderBar(); },
  };
}
