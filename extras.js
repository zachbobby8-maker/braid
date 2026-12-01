// Starts the extra shop features and gives main.js a few simple hooks.
// main.js loads this file on demand, so a missing or old copy can never stop the vault from opening.
import { t, toast } from './dom.js';
import * as backend from './backend.js';
import { ensureCss } from './extras-shell.js';
import { initBuyerTools } from './buyer-tools.js';
import { initWatchExtras } from './watch-extras.js';
import { initReviews } from './reviews.js';
import { initConcierge } from './concierge.js';
import { initDashboard } from './dashboard.js';

function attempt(name, fn, fallback = {}) {
  try { return fn(); } catch (err) { console.error(`[braid] ${name} could not start`, err); return fallback; }
}

export function initExtras(ctx) {
  ensureCss();
  const stats = { views: {}, watchers: {}, reviews: [] };
  const shared = { ...ctx, backend, getStats: () => stats };

  const buyer = attempt('shortlist', () => initBuyerTools(shared));
  const panel = attempt('watch panel extras', () => initWatchExtras({ ...shared, buyer }));
  const reviews = attempt('reviews', () => initReviews(shared));
  attempt('concierge', () => initConcierge(shared));
  const dash = attempt('dashboard', () => initDashboard(shared));

  async function loadStats() {
    const s = await backend.loadStats();
    stats.views = s.views || {};
    stats.watchers = s.watchers || {};
    stats.reviews = Array.isArray(s.reviews) ? s.reviews : [];
    reviews.render?.();
    ctx.rerender();
  }

  return {
    afterRender(grid) { buyer.decorate?.(grid); buyer.refresh?.(); },
    onOpen(w) { buyer.viewed?.(w); panel.open?.(w); },
    refreshPanel() { panel.refresh?.(); },
    setAdmin(on) { dash.setAdmin?.(on); reviews.render?.(); },
    async onLoaded() {
      await buyer.load?.();
      buyer.openFromHash?.();
      loadStats().catch(() => {});
    },
    // Tells the admin when a change matters to buyers who asked for an alert.
    onWatchChanged(before, after) {
      if (!before || !after || !ctx.isAdmin()) return;
      const dropped = Number(after.priceNgn) < Number(before.priceNgn);
      const back = after.status === 'available' && before.status !== 'available';
      const n = dash.alertsFor ? dash.alertsFor(after.id) : 0;
      if ((dropped || back) && n) setTimeout(() => toast(t('x.dash.alertNudge', { n })), 1200);
    },
  };
}
