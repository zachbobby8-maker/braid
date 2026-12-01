// Customer reviews: buyers send one in (it lands in Messages for checking), admins publish or remove.
import { $, t, toast } from './dom.js';
import { el, sheet, stars } from './extras-shell.js';

export function initReviews(ctx) {
  const { backend, getStats, isAdmin, chatLinks, onAuthLost } = ctx;

  const section = el('section', 'wrap wx-reviews');
  section.setAttribute('aria-labelledby', 'wxReviewsTitle');
  section.innerHTML = `
    <div class="wx-reviews__head">
      <div>
        <p class="wx-eyebrow" data-title="x.rev.eyebrow"></p>
        <h2 class="wx-reviews__title" id="wxReviewsTitle" data-title="x.rev.title"></h2>
        <p class="wx-muted" data-role="summary"></p>
      </div>
      <div class="wx-row">
        <button type="button" class="btn btn--outline btn--sm" data-r="write" data-title="x.rev.write"></button>
        <button type="button" class="btn btn--primary btn--sm" data-r="add" data-title="x.rev.add" hidden></button>
      </div>
    </div>
    <div class="wx-reviews__list"></div>
    <p class="wx-reviews__empty" data-title="x.rev.empty" hidden></p>`;
  section.querySelectorAll('[data-title]').forEach((n) => { n.textContent = t(n.dataset.title); });
  const anchor = $('brandBoardList')?.closest('section') || $('brandBoardList')?.parentElement;
  if (anchor) anchor.after(section);
  else (document.querySelector('footer') || document.body).before(section);

  const list = section.querySelector('.wx-reviews__list');
  const q = (s) => section.querySelector(s);

  function render() {
    const reviews = getStats().reviews || [];
    q('[data-r="add"]').hidden = !isAdmin();
    q('.wx-reviews__empty').hidden = reviews.length > 0;
    const avg = reviews.length ? reviews.reduce((s, r) => s + (Number(r.rating) || 5), 0) / reviews.length : 0;
    q('[data-role="summary"]').textContent = reviews.length ? t('x.rev.summary', { avg: avg.toFixed(1), n: reviews.length }) : '';
    list.replaceChildren(...reviews.map((r) => {
      const card = el('article', 'wx-review');
      const rate = el('p', 'wx-review__stars', stars(Number(r.rating) || 5));
      rate.setAttribute('aria-label', t('x.rev.rating', { n: r.rating }));
      const quote = el('blockquote', 'wx-review__text', r.text);
      const who = el('p', 'wx-review__who');
      who.append(el('strong', '', r.name), el('span', '', [r.city, r.watch].filter(Boolean).join(' · ')));
      card.append(rate, quote, who);
      if (isAdmin()) {
        const rm = el('button', 'btn btn--ghost btn--sm', t('x.rev.remove'));
        rm.type = 'button';
        rm.dataset.remove = r.id;
        card.append(rm);
      }
      return card;
    }));
  }

  async function publish(next) {
    try {
      getStats().reviews = await backend.saveReviews(next);
      render();
      return true;
    } catch (err) {
      if (err && err.code === 'AUTH') onAuthLost();
      toast(t('x.rev.saveFailed'));
      return false;
    }
  }

  list.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b || !isAdmin()) return;
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = t('x.rev.removeSure'); return; }
    if (await publish((getStats().reviews || []).filter((r) => r.id !== b.dataset.remove))) toast(t('x.rev.removed'));
  });

  function openForm(asAdmin) {
    const form = el('form', 'wx-stack');
    form.noValidate = true;
    form.innerHTML = `
      <p class="wx-muted" data-title="${asAdmin ? 'x.rev.adminNote' : 'x.rev.buyerNote'}"></p>
      <label class="wx-field"><span data-title="x.rev.name"></span><input type="text" maxlength="60" name="name" autocomplete="name" required></label>
      <div class="wx-grid2">
        <label class="wx-field"><span data-title="x.rev.city"></span><input type="text" maxlength="60" name="city"></label>
        <label class="wx-field"><span data-title="x.rev.watch"></span><input type="text" maxlength="100" name="watch"></label>
      </div>
      <fieldset class="wx-field wx-rating"><legend data-title="x.rev.ratingLabel"></legend>
        <div class="wx-rating__row">${[5, 4, 3, 2, 1].map((n) => `<label><input type="radio" name="rating" value="${n}" ${n === 5 ? 'checked' : ''}><span>${stars(n)}</span></label>`).join('')}</div>
      </fieldset>
      <label class="wx-field"><span data-title="x.rev.text"></span><textarea name="text" maxlength="600" rows="4" required></textarea></label>
      ${asAdmin ? '' : '<label class="wx-field"><span data-title="x.rev.contact"></span><input type="text" maxlength="120" name="contact"></label>'}
      <button type="submit" class="btn btn--primary" data-title="${asAdmin ? 'x.rev.publish' : 'x.rev.send'}"></button>
      <p class="wx-status" aria-live="polite"></p>`;
    form.querySelectorAll('[data-title]').forEach((n) => { n.textContent = t(n.dataset.title); });
    const statusEl = form.querySelector('.wx-status');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      const review = {
        id: Math.random().toString(36).slice(2, 10),
        name: String(d.name || '').trim(), city: String(d.city || '').trim(), watch: String(d.watch || '').trim(),
        rating: Number(d.rating) || 5, text: String(d.text || '').trim(), date: new Date().toISOString().slice(0, 10),
      };
      if (!review.name || review.text.length < 10) { statusEl.textContent = t('x.rev.need'); return; }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      if (asAdmin) {
        if (await publish([review, ...(getStats().reviews || [])].slice(0, 40))) { sheet().close(); toast(t('x.rev.published')); }
        btn.disabled = false;
        return;
      }
      const text = t('x.rev.message', { name: review.name, city: review.city || '–', watch: review.watch || '–', rating: review.rating, text: review.text });
      const r = await backend.sendInbox({ kind: 'review', ticket: `RV-${Math.floor(1000 + Math.random() * 9000)}`, title: review.name, contact: String(d.contact || '').trim(), text });
      btn.disabled = false;
      if (r.saved) { sheet().close(); toast(t('x.rev.thanks')); return; }
      statusEl.textContent = t('x.rev.chat');
      const win = window.open(chatLinks(text).wa, '_blank');
      if (!win) toast(t('toast.popup'));
    });
    sheet().open(t(asAdmin ? 'x.rev.add' : 'x.rev.write'), form, { focus: form.querySelector('input[name="name"]') });
  }

  q('[data-r="write"]').addEventListener('click', () => openForm(false));
  q('[data-r="add"]').addEventListener('click', () => openForm(true));

  render();
  return { render };
}
