// Admin-only box inside the watch panel: Watch of the Week, gallery photos, check readings, history log.
import { $, t, toast, esc } from './dom.js';
import { el } from './extras-shell.js';

export function initWatchAdmin(ctx) {
  const { findWatch, patchWatch, replaceWatches, getWatches, uploadPhoto, checkImageLink, CHECK_KEYS, getCurrent, onChanged, onAuthLost } = ctx;
  const tools = $('adminTools');
  if (!tools) return { fill() {} };

  const box = el('div', 'wx-admin');
  tools.append(box);
  box.innerHTML = `
    <h3 class="section-title" data-title="x.adm.title"></h3>
    <button type="button" class="btn btn--outline btn--sm" data-a="feature"></button>

    <h4 class="wx-admin__h" data-title="x.adm.gallery"></h4>
    <div class="wx-admin__thumbs"></div>
    <div class="wx-row">
      <label class="btn btn--ghost btn--sm" tabindex="0"><span data-title="x.adm.upload"></span><input type="file" accept="image/*" multiple class="sr-only" data-a="file"></label>
    </div>
    <form class="wx-row" data-a="linkForm">
      <label class="sr-only" for="wxGalleryLink" data-title="x.adm.link"></label>
      <input id="wxGalleryLink" class="wx-input" type="url" maxlength="800" data-a="link">
      <button type="submit" class="btn btn--ghost btn--sm" data-title="x.adm.addLink"></button>
    </form>

    <h4 class="wx-admin__h" data-title="x.adm.checks"></h4>
    <form class="wx-grid2" data-a="checksForm">
      ${CHECK_KEYS.map((k) => `<label class="wx-field"><span data-title="x.checks.${k}"></span><input type="text" maxlength="40" data-check="${k}" placeholder="${esc(t(`x.checksHint.${k}`))}"></label>`).join('')}
      <button type="submit" class="btn btn--primary btn--sm wx-span2" data-title="x.adm.saveChecks"></button>
    </form>

    <h4 class="wx-admin__h" data-title="x.adm.log"></h4>
    <ol class="wx-timeline wx-timeline--edit"></ol>
    <form class="wx-grid2" data-a="logForm">
      <label class="wx-field"><span data-title="x.adm.logDate"></span><input type="date" data-a="logDate"></label>
      <label class="wx-field"><span data-title="x.adm.logText"></span><input type="text" maxlength="160" data-a="logText"></label>
      <button type="submit" class="btn btn--ghost btn--sm wx-span2" data-title="x.adm.logAdd"></button>
    </form>
    <p class="wx-status" aria-live="polite" data-a="status"></p>`;
  box.querySelectorAll('[data-title]').forEach((n) => { n.textContent = t(n.dataset.title); });
  const q = (s) => box.querySelector(s);
  q('[data-a="link"]').placeholder = t('x.adm.linkPh');
  const status = (key, v) => { q('[data-a="status"]').textContent = key ? t(key, v) : ''; };
  const cur = () => { const id = getCurrent(); return id && findWatch(id); };

  async function save(patch, doneKey) {
    const w = cur();
    if (!w) return;
    try {
      await patchWatch(w.id, patch);
      status(doneKey);
      onChanged();
    } catch (err) {
      if (err && err.code === 'AUTH') onAuthLost();
      status('x.adm.failed');
    }
  }

  q('[data-a="feature"]').addEventListener('click', async () => {
    const w = cur();
    if (!w) return;
    const makeIt = !w.featured;
    await replaceWatches(getWatches().map((x) => ({ ...x, featured: makeIt ? x.id === w.id : (x.id === w.id ? false : x.featured) })));
    status(makeIt ? 'x.adm.featured' : 'x.adm.unfeatured');
    onChanged();
  });

  /* gallery */
  async function addGallery(urls) {
    const w = cur();
    if (!w || !urls.length) return;
    const gallery = [...(w.gallery || []), ...urls].slice(0, 8);
    await save({ gallery }, 'x.adm.galleryAdded');
  }
  const file = q('[data-a="file"]');
  file.closest('label').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } });
  file.addEventListener('change', async (e) => {
    const files = [...e.target.files].slice(0, 8);
    e.target.value = '';
    if (!files.length) return;
    status('x.adm.uploading');
    const urls = [];
    for (const f of files) {
      try { urls.push(await uploadPhoto(f)); } catch (err) { if (err && err.code === 'AUTH') { onAuthLost(); return; } }
    }
    if (!urls.length) { status('x.adm.failed'); return; }
    await addGallery(urls);
  });
  q('[data-a="linkForm"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = q('[data-a="link"]');
    const raw = input.value.trim();
    if (!raw) { input.focus(); return; }
    status('tools.linkChecking');
    try {
      const url = await checkImageLink(raw);
      input.value = '';
      await addGallery([url]);
    } catch {
      status('tools.linkBad');
    }
  });
  q('.wx-admin__thumbs').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-remove]');
    const w = cur();
    if (!b || !w) return;
    const gallery = (w.gallery || []).filter((_, i) => i !== Number(b.dataset.remove));
    await save({ gallery }, 'x.adm.galleryRemoved');
  });

  /* checks */
  q('[data-a="checksForm"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const checks = {};
    box.querySelectorAll('[data-check]').forEach((i) => { if (i.value.trim()) checks[i.dataset.check] = i.value.trim().slice(0, 40); });
    await save({ checks }, 'x.adm.checksSaved');
  });

  /* log */
  q('[data-a="logForm"]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const w = cur();
    const text = q('[data-a="logText"]').value.trim();
    if (!w) return;
    if (!text) { q('[data-a="logText"]').focus(); return; }
    const date = q('[data-a="logDate"]').value || new Date().toISOString().slice(0, 10);
    await save({ log: [...(w.log || []), { date, text: text.slice(0, 160) }].slice(-20) }, 'x.adm.logAdded');
    q('[data-a="logText"]').value = '';
  });
  q('.wx-timeline--edit').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-log]');
    const w = cur();
    if (!b || !w) return;
    await save({ log: (w.log || []).filter((_, i) => i !== Number(b.dataset.log)) }, 'x.adm.logRemoved');
  });

  function fill(w) {
    q('[data-a="feature"]').textContent = t(w.featured ? 'x.adm.unfeature' : 'x.adm.feature');
    q('.wx-admin__thumbs').replaceChildren(...(w.gallery || []).map((src, i) => {
      const fig = el('div', 'wx-admin__thumb');
      const img = new Image();
      img.src = src;
      img.alt = '';
      const rm = el('button', 'wx-icon-btn wx-icon-btn--sm');
      rm.type = 'button';
      rm.dataset.remove = String(i);
      rm.setAttribute('aria-label', t('x.adm.removePhoto', { n: i + 1 }));
      rm.innerHTML = '<span aria-hidden="true">&times;</span>';
      fig.append(img, rm);
      return fig;
    }));
    if (!(w.gallery || []).length) q('.wx-admin__thumbs').append(el('p', 'wx-muted', t('x.adm.noGallery')));
    box.querySelectorAll('[data-check]').forEach((i) => { i.value = (w.checks || {})[i.dataset.check] || ''; });
    q('.wx-timeline--edit').replaceChildren(...(w.log || []).map((entry, i) => {
      const li = el('li');
      const rm = el('button', 'wx-icon-btn wx-icon-btn--sm');
      rm.type = 'button';
      rm.dataset.log = String(i);
      rm.setAttribute('aria-label', t('x.adm.logRemove'));
      rm.innerHTML = '<span aria-hidden="true">&times;</span>';
      li.append(el('time', '', entry.date || ''), el('span', '', entry.text), rm);
      return li;
    }));
  }

  return { fill };
}
