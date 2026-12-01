// Extra sections inside the watch panel: photo gallery (swipe), verified checks, service history,
// share, price-drop / back-in-stock alerts, wrist-size preview and payment plan.
// Admins also get: Watch of the Week, gallery photos, check readings and history entries.
import { $, t, toast } from './dom.js';
import { el, caseMm } from './extras-shell.js';
import { uploadPhoto, checkImageLink } from './ai-photos.js';
import { initWatchAdmin } from './watch-admin.js';

const CHECK_KEYS = ['rate', 'amplitude', 'beatError', 'water', 'serial', 'papers'];
const PLAN_DEPOSITS = [30, 40, 50];
const PLAN_MONTHS = [2, 3, 6];

export function initWatchExtras(ctx) {
  const { findWatch, formatPrice, fmtPrice, backend, chatLinks, buyer } = ctx;
  let current = null;
  let photoIndex = 0;

  const section = $('drawerNotes')?.closest('section');
  if (!section) throw new Error('watch panel not found');
  const root = el('div', 'wx-panel');
  section.after(root);
  root.innerHTML = `
    <div class="wx-gallery" hidden><div class="wx-gallery__row" role="group"></div><p class="wx-gallery__hint"></p></div>
    <div class="wx-row wx-panel__actions">
      <button type="button" class="btn btn--outline btn--sm" data-wx="share"></button>
      <button type="button" class="btn btn--ghost btn--sm" data-wx="save"></button>
    </div>
    <section class="wx-block" data-part="checks" hidden><h3 class="section-title" data-title="x.checks.title"></h3><ul class="wx-checks"></ul></section>
    <section class="wx-block" data-part="log" hidden><h3 class="section-title" data-title="x.log.title"></h3><ol class="wx-timeline"></ol></section>
    <details class="wx-fold" data-part="wrist">
      <summary data-title="x.wrist.title"></summary>
      <div class="wx-fold__body">
        <label class="wx-field"><span data-title="x.wrist.label"></span><input type="number" inputmode="decimal" min="12" max="24" step="0.5" value="17" data-input="wrist"></label>
        <div class="wx-wrist" aria-hidden="true"></div>
        <p class="wx-verdict" aria-live="polite"></p>
      </div>
    </details>
    <details class="wx-fold" data-part="plan">
      <summary data-title="x.plan.title"></summary>
      <div class="wx-fold__body">
        <div class="wx-grid2">
          <label class="wx-field"><span data-title="x.plan.deposit"></span><select data-input="deposit"></select></label>
          <label class="wx-field"><span data-title="x.plan.months"></span><select data-input="months"></select></label>
        </div>
        <dl class="wx-plan"></dl>
        <p class="wx-muted" data-title="x.plan.note"></p>
        <button type="button" class="btn btn--outline btn--sm" data-wx="plan"></button>
      </div>
    </details>
    <details class="wx-fold" data-part="alert">
      <summary data-title="x.alert.title"></summary>
      <form class="wx-fold__body" data-form="alert" novalidate>
        <p class="wx-muted" data-role="alertWhy"></p>
        <label class="wx-field"><span data-title="x.alert.contact"></span><input type="text" autocomplete="tel" maxlength="120" data-input="alertContact"></label>
        <button type="submit" class="btn btn--primary btn--sm" data-title="x.alert.submit"></button>
        <p class="wx-status" aria-live="polite" data-role="alertStatus"></p>
      </form>
    </details>`;

  root.querySelectorAll('[data-title]').forEach((n) => { n.textContent = t(n.dataset.title); });
  const q = (s) => root.querySelector(s);
  q('[data-wx="share"]').textContent = t('x.share.button');
  q('[data-wx="plan"]').textContent = t('x.plan.add');
  q('[data-input="deposit"]').innerHTML = PLAN_DEPOSITS.map((d) => `<option value="${d}">${d}%</option>`).join('');
  q('[data-input="months"]').innerHTML = PLAN_MONTHS.map((m) => `<option value="${m}">${t('x.plan.monthsOpt', { n: m })}</option>`).join('');
  q('[data-input="months"]').value = '3';
  q('[data-input="alertContact"]').placeholder = t('x.alert.placeholder');

  /* ---------- gallery ---------- */
  const photosOf = (w) => [w.image, ...(w.gallery || [])].filter(Boolean);

  function showPhoto(i) {
    const w = current && findWatch(current);
    if (!w) return;
    const list = photosOf(w);
    if (!list.length) return;
    photoIndex = (i + list.length) % list.length;
    const img = new Image();
    img.src = list[photoIndex];
    img.alt = `${w.brand} ${w.model}`;
    $('drawerArt').replaceChildren(img);
    q('.wx-gallery__row').querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-pressed', String(n === photoIndex)));
  }

  function renderGallery(w) {
    const list = photosOf(w);
    const box = q('.wx-gallery');
    box.hidden = list.length < 2;
    q('.wx-gallery__hint').textContent = t('x.gallery.hint', { n: list.length });
    q('.wx-gallery__row').replaceChildren(...list.map((src, i) => {
      const b = el('button', 'wx-thumb');
      b.type = 'button';
      b.dataset.photo = String(i);
      b.setAttribute('aria-label', t('x.gallery.show', { n: i + 1 }));
      b.setAttribute('aria-pressed', String(i === 0));
      const img = new Image();
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      b.append(img);
      return b;
    }));
  }
  q('.wx-gallery__row').addEventListener('click', (e) => {
    const b = e.target.closest('[data-photo]');
    if (b) showPhoto(Number(b.dataset.photo));
  });

  let startX = null;
  const art = $('drawerArt');
  art.addEventListener('pointerdown', (e) => { startX = e.clientX; });
  art.addEventListener('pointerup', (e) => {
    if (startX == null) return;
    const dx = e.clientX - startX;
    startX = null;
    const w = current && findWatch(current);
    if (!w || photosOf(w).length < 2 || Math.abs(dx) < 40) return;
    showPhoto(photoIndex + (dx < 0 ? 1 : -1));
  });

  /* ---------- checks and history ---------- */
  function renderChecks(w) {
    const checks = w.checks || {};
    const keys = CHECK_KEYS.filter((k) => checks[k]);
    q('[data-part="checks"]').hidden = !keys.length;
    q('.wx-checks').replaceChildren(...keys.map((k) => {
      const li = el('li');
      li.append(el('span', 'wx-checks__tick', '✓'), el('span', '', t(`x.checks.${k}`)), el('strong', '', checks[k]));
      li.firstChild.setAttribute('aria-hidden', 'true');
      return li;
    }));
    const log = [...(w.log || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    q('[data-part="log"]').hidden = !log.length;
    q('.wx-timeline').replaceChildren(...log.map((e) => {
      const li = el('li');
      li.append(el('time', '', e.date || ''), el('span', '', e.text));
      return li;
    }));
  }

  /* ---------- wrist preview ---------- */
  function renderWrist() {
    const w = current && findWatch(current);
    if (!w) return;
    const cm = Math.min(24, Math.max(12, Number(q('[data-input="wrist"]').value) || 17));
    const wristMm = cm * 10 * 0.33; // visible top width of a wrist
    const dia = caseMm(w);
    const lug = dia * 1.2;
    const scale = 3.2;
    const W = 300;
    const H = 230;
    const ww = wristMm * scale;
    const r = (dia / 2) * scale;
    const lugH = lug * scale;
    const cx = W / 2;
    const cy = H / 2;
    const square = /tank|square|rect/i.test(`${w.model} ${w.visual?.shape || ''}`);
    const caseShape = square
      ? `<rect x="${cx - r * 0.8}" y="${cy - r}" width="${r * 1.6}" height="${r * 2}" rx="6" class="wx-wrist__case"/>`
      : `<circle cx="${cx}" cy="${cy}" r="${r}" class="wx-wrist__case"/>`;
    q('.wx-wrist').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img">
      <rect x="${cx - ww / 2}" y="0" width="${ww}" height="${H}" rx="${ww / 2.4}" class="wx-wrist__arm"/>
      <rect x="${cx - r * 0.55}" y="${cy - lugH / 2 - 30}" width="${r * 1.1}" height="${lugH + 60}" rx="6" class="wx-wrist__strap"/>
      ${caseShape}<circle cx="${cx}" cy="${cy}" r="${Math.max(2, r * 0.82)}" class="wx-wrist__dial"/>
    </svg>`;
    const ratio = lug / wristMm;
    const key = ratio < 0.78 ? 'x.wrist.neat' : ratio <= 0.95 ? 'x.wrist.bold' : 'x.wrist.over';
    q('.wx-verdict').textContent = t(key, { mm: dia });
  }
  q('[data-input="wrist"]').addEventListener('input', renderWrist);

  /* ---------- payment plan ---------- */
  function planNumbers(w) {
    const dep = Number(q('[data-input="deposit"]').value) || 30;
    const months = Number(q('[data-input="months"]').value) || 3;
    const price = Number(w.priceNgn) || 0;
    const deposit = Math.round((price * dep) / 100);
    const monthly = Math.ceil((price - deposit) / months / 1000) * 1000;
    return { dep, months, deposit, monthly, price };
  }
  function renderPlan() {
    const w = current && findWatch(current);
    if (!w) return;
    const p = planNumbers(w);
    const rows = [
      [t('x.plan.today'), formatPrice(p.deposit)],
      [t('x.plan.each', { n: p.months }), formatPrice(p.monthly)],
      [t('x.plan.total'), formatPrice(p.deposit + p.monthly * p.months)],
    ];
    q('.wx-plan').replaceChildren(...rows.flatMap(([a, b]) => [el('dt', '', a), el('dd', '', b)]));
  }
  q('[data-input="deposit"]').addEventListener('change', renderPlan);
  q('[data-input="months"]').addEventListener('change', renderPlan);
  q('[data-wx="plan"]').addEventListener('click', () => {
    const w = current && findWatch(current);
    if (!w) return;
    const p = planNumbers(w);
    const line = t('x.plan.line', { dep: p.dep, deposit: fmtPrice(p.deposit), months: p.months, monthly: fmtPrice(p.monthly) });
    const note = $('buyerNote');
    if (!note) return;
    if ($('handoffForm')) $('handoffForm').hidden = false;
    if ($('handoffResult')) $('handoffResult').hidden = true;
    note.value = note.value.includes(line) ? note.value : [note.value.trim(), line].filter(Boolean).join('\n');
    note.scrollIntoView({ block: 'center', behavior: 'smooth' });
    note.focus({ preventScroll: true });
    toast(t('x.plan.added'));
  });

  /* ---------- alerts ---------- */
  q('[data-form="alert"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const w = current && findWatch(current);
    const input = q('[data-input="alertContact"]');
    const status = q('[data-role="alertStatus"]');
    const contact = input.value.trim();
    if (!w) return;
    if (contact.length < 5) { status.textContent = t('x.alert.need'); input.focus(); return; }
    const want = w.status === 'available' ? t('x.alert.wantDrop') : t('x.alert.wantBack');
    const ticket = `AL-${Math.floor(1000 + Math.random() * 9000)}`;
    const text = t('x.alert.message', { want, name: `${w.brand} ${w.model}`, price: fmtPrice(w.priceNgn), contact, ticket });
    const btn = e.submitter || q('[data-form="alert"] button');
    btn.disabled = true;
    status.textContent = t('x.alert.sending');
    const r = await backend.sendInbox({ kind: 'alert', ticket, title: `${w.brand} ${w.model}`, contact, watchId: w.id, text });
    btn.disabled = false;
    if (r.saved) {
      status.textContent = t('x.alert.done');
      input.value = '';
    } else {
      status.textContent = t('x.alert.chat');
      const win = window.open(chatLinks(text).wa, '_blank');
      if (!win) toast(t('toast.popup'));
    }
  });

  q('[data-wx="share"]').addEventListener('click', () => { const w = current && findWatch(current); if (w) buyer.share(w); });
  q('[data-wx="save"]').addEventListener('click', () => {
    if (current) document.querySelector(`[data-wx-save="${CSS.escape(current)}"]`)?.click();
    setTimeout(syncSave, 50);
  });
  function syncSave() {
    const heart = current && document.querySelector(`[data-wx-save="${CSS.escape(current)}"]`);
    const b = q('[data-wx="save"]');
    b.hidden = !heart;
    b.textContent = t(heart && heart.classList.contains('is-on') ? 'x.savedBtn' : 'x.saveBtn');
  }

  const admin = initWatchAdmin({ ...ctx, uploadPhoto, checkImageLink, CHECK_KEYS, getCurrent: () => current, onChanged: () => fill() });

  function fill() {
    const w = current && findWatch(current);
    if (!w) return;
    renderGallery(w);
    renderChecks(w);
    renderWrist();
    renderPlan();
    q('[data-role="alertWhy"]').textContent = t(w.status === 'available' ? 'x.alert.whyDrop' : 'x.alert.whyBack');
    syncSave();
    admin.fill(w);
  }

  return {
    open(w) {
      const changed = current !== w.id;
      current = w.id;
      if (changed) {
        photoIndex = 0;
        q('[data-role="alertStatus"]').textContent = '';
        root.querySelectorAll('details').forEach((d) => { d.open = false; });
      }
      fill();
    },
    refresh: fill,
  };
}
