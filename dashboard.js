// Admin sales dashboard: stock & sales numbers, most-viewed watches, waiting buyer alerts,
// and a bulk price change for a whole group.
import { $, t, toast } from './dom.js';
import { el, sheet } from './extras-shell.js';

const TIERS = ['all', 'daily', 'collector', 'vault', 'neo', 'other'];
const DAY = 86400000;

function waNumber(contact) {
  let d = String(contact || '').replace(/\D/g, '');
  if (d.length < 7) return '';
  if (d.startsWith('0')) d = `234${d.slice(1)}`;
  return d;
}

export function initDashboard(ctx) {
  const { getWatches, getStats, fmtPrice, replaceWatches, backend, isAdmin, onAuthLost, openWatch } = ctx;
  let alerts = [];

  const anchor = $('addWatchBtn');
  const btn = el('button', 'btn btn--outline btn--sm', t('x.dash.open'));
  btn.type = 'button';
  if (anchor) anchor.after(btn);

  async function loadAlerts() {
    if (!isAdmin() || !backend.hasDatabase()) { alerts = []; return alerts; }
    try {
      const items = await backend.loadInbox();
      alerts = items.filter((i) => i.kind === 'alert' && !i.done);
    } catch (err) {
      if (err && err.code === 'AUTH') onAuthLost();
    }
    return alerts;
  }

  function tile(label, value, sub) {
    const d = el('div', 'wx-tile');
    d.append(el('span', 'wx-tile__label', label), el('strong', 'wx-tile__value', value));
    if (sub) d.append(el('span', 'wx-tile__sub', sub));
    return d;
  }

  function build() {
    const list = getWatches();
    const stats = getStats();
    const by = (s) => list.filter((w) => w.status === s);
    const sum = (arr) => arr.reduce((n, w) => n + (Number(w.priceNgn) || 0), 0);
    const sold = by('sold');
    const days = sold.filter((w) => w.soldAt).map((w) => Math.max(0, (new Date(w.soldAt) - new Date(w.listedAt)) / DAY));
    const avgDays = days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null;
    const totalViews = Object.values(stats.views || {}).reduce((a, b) => a + (Number(b) || 0), 0);

    const wrap = el('div', 'wx-stack');
    const tiles = el('div', 'wx-tiles');
    tiles.append(
      tile(t('x.dash.available'), String(by('available').length), fmtPrice(sum(by('available')))),
      tile(t('x.dash.hold'), String(by('hold').length), fmtPrice(sum(by('hold')))),
      tile(t('x.dash.sold'), String(sold.length), fmtPrice(sum(sold))),
      tile(t('x.dash.days'), avgDays == null ? '–' : t('x.dash.daysValue', { n: avgDays }), t('x.dash.daysSub')),
      tile(t('x.dash.views'), String(totalViews), t('x.dash.viewsSub')),
      tile(t('x.dash.alerts'), String(alerts.length), t('x.dash.alertsSub')),
    );
    wrap.append(tiles);

    /* most viewed */
    const top = [...list].sort((a, b) => (stats.views[b.id] || 0) - (stats.views[a.id] || 0)).slice(0, 6);
    const topBox = el('section', 'wx-block');
    topBox.append(el('h3', 'section-title', t('x.dash.top')));
    const ol = el('ol', 'wx-rank');
    top.forEach((w) => {
      const li = el('li');
      const b = el('button', 'wx-rank__name', `${w.brand} ${w.model}`);
      b.type = 'button';
      b.dataset.wxOpen = w.id;
      li.append(b, el('span', 'wx-muted', t('x.dash.rankLine', { views: stats.views[w.id] || 0, watching: stats.watchers[w.id] || 0 })));
      ol.append(li);
    });
    topBox.append(ol);
    wrap.append(topBox);

    /* waiting alerts */
    const alBox = el('section', 'wx-block');
    alBox.append(el('h3', 'section-title', t('x.dash.alertTitle')));
    if (!backend.hasDatabase()) alBox.append(el('p', 'wx-muted', t('x.dash.alertsLive')));
    else if (!alerts.length) alBox.append(el('p', 'wx-muted', t('x.dash.noAlerts')));
    alerts.forEach((a) => {
      const w = list.find((x) => x.id === a.watchId);
      const row = el('div', 'wx-alert');
      const info = el('div');
      info.append(el('strong', '', a.title || t('x.dash.unknown')), el('span', 'wx-muted', `${a.contact} · ${w ? `${t(`status.${w.status}`)} · ${fmtPrice(w.priceNgn)}` : ''}`));
      const actions = el('div', 'wx-row');
      const num = waNumber(a.contact);
      if (num && w) {
        const link = el('a', 'btn btn--wa btn--sm', t('x.dash.notify'));
        link.href = `https://wa.me/${num}?text=${encodeURIComponent(t('x.dash.notifyText', { name: `${w.brand} ${w.model}`, status: t(`status.${w.status}`), price: fmtPrice(w.priceNgn), link: `${location.origin}${location.pathname}#watch=${w.id}` }))}`;
        link.target = '_blank';
        link.rel = 'noopener';
        actions.append(link);
      }
      const done = el('button', 'btn btn--ghost btn--sm', t('x.dash.handled'));
      done.type = 'button';
      done.addEventListener('click', async () => {
        done.disabled = true;
        try { await backend.markInbox(a.id, true); alerts = alerts.filter((x) => x.id !== a.id); row.remove(); } catch (err) { if (err && err.code === 'AUTH') onAuthLost(); done.disabled = false; toast(t('x.adm.failed')); }
      });
      actions.append(done);
      row.append(info, actions);
      alBox.append(row);
    });
    wrap.append(alBox);

    /* bulk price change */
    const bulk = el('form', 'wx-block wx-stack');
    bulk.noValidate = true;
    bulk.innerHTML = `
      <h3 class="section-title"></h3>
      <div class="wx-grid2">
        <label class="wx-field"><span></span><select name="tier">${TIERS.map((k) => `<option value="${k}"></option>`).join('')}</select></label>
        <label class="wx-field"><span></span><input type="number" name="pct" min="-50" max="100" step="0.5" value="5" inputmode="decimal"></label>
      </div>
      <label class="wx-check"><input type="checkbox" name="soldToo"><span></span></label>
      <p class="wx-muted" data-role="preview"></p>
      <button type="submit" class="btn btn--primary btn--sm"></button>`;
    bulk.querySelector('h3').textContent = t('x.dash.bulk');
    const spans = bulk.querySelectorAll('.wx-field > span');
    spans[0].textContent = t('x.dash.bulkGroup');
    spans[1].textContent = t('x.dash.bulkPct');
    bulk.querySelector('.wx-check span').textContent = t('x.dash.bulkSold');
    bulk.querySelectorAll('option').forEach((o) => { o.textContent = o.value === 'all' ? t('x.dash.bulkAll') : t(`tier.${o.value}`); });
    const submit = bulk.querySelector('button');
    let armed = false;
    const targets = () => {
      const tier = bulk.tier.value;
      return getWatches().filter((w) => (tier === 'all' || w.tier === tier) && (bulk.soldToo.checked || w.status !== 'sold'));
    };
    const pct = () => Math.min(100, Math.max(-50, Number(bulk.pct.value) || 0));
    const syncPreview = () => {
      armed = false;
      const n = targets().length;
      bulk.querySelector('[data-role="preview"]').textContent = t('x.dash.bulkPreview', { n, pct: pct() });
      submit.textContent = t('x.dash.bulkApply');
      submit.disabled = !n || !pct();
    };
    bulk.addEventListener('input', syncPreview);
    bulk.addEventListener('change', syncPreview);
    bulk.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!armed) { armed = true; submit.textContent = t('x.dash.bulkSure'); return; }
      const ids = new Set(targets().map((w) => w.id));
      const factor = 1 + pct() / 100;
      submit.disabled = true;
      await replaceWatches(getWatches().map((w) => (ids.has(w.id)
        ? { ...w, priceNgn: Math.max(10000, Math.round((w.priceNgn * factor) / 10000) * 10000) } : w)));
      toast(t('x.dash.bulkDone', { n: ids.size }));
      refreshOpen();
    });
    syncPreview();
    wrap.append(bulk);

    wrap.addEventListener('click', (e) => {
      const o = e.target.closest('[data-wx-open]');
      if (o) { sheet().close(); openWatch(o.dataset.wxOpen); }
    });
    return wrap;
  }

  let open = false;
  function refreshOpen() {
    if (open && sheet().isOpen()) sheet().open(t('x.dash.title'), build(), { wide: true, closed: () => { open = false; } });
  }

  btn.addEventListener('click', async () => {
    btn.disabled = true;
    await loadAlerts();
    btn.disabled = false;
    open = true;
    sheet().open(t('x.dash.title'), build(), { wide: true, closed: () => { open = false; } });
  });

  return {
    setAdmin(on) { btn.hidden = !on; if (on) loadAlerts(); },
    alertsFor: (id) => alerts.filter((a) => a.watchId === id).length,
  };
}
