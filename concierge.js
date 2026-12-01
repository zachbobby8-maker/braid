// Watch concierge: buyers ask in plain words ("dress watch under ₦5m") and get matching watches
// from the real stock. Uses AI inside the platform preview; on the live site a built-in matcher answers.
import { t } from './dom.js';
import { el, art, caseMm, sheet } from './extras-shell.js';

const AI_MODEL_ID = 'dc2db118-7888-466a-a8d1-bf9d96bab4b6'; // DeepSeek V4 Flash Instant
const SUGGESTIONS = ['x.ai.s1', 'x.ai.s2', 'x.ai.s3', 'x.ai.s4'];

function parseBudget(q, usdRate) {
  const m = /(?:under|below|less than|max(?:imum)?|up to|budget(?: of)?|<)\s*(\$|₦|n|usd|ngn)?\s*([\d][\d.,]*)\s*(m|mil|million|k|thousand)?/i.exec(q)
    || /(\$|₦)\s*([\d][\d.,]*)\s*(m|mil|million|k|thousand)?/i.exec(q);
  if (!m) return 0;
  let n = Number(String(m[2]).replace(/,/g, '')) || 0;
  const unit = (m[3] || '').toLowerCase();
  if (unit.startsWith('m')) n *= 1e6;
  else if (unit.startsWith('k') || unit.startsWith('t')) n *= 1e3;
  const usd = /\$|usd|dollar/i.test(m[1] || '') || /\bdollars?\b|\busd\b/i.test(q);
  return usd ? n * usdRate : n;
}

function localMatch(query, watches, usdRate) {
  const q = query.toLowerCase();
  const budget = parseBudget(query, usdRate);
  const pool = watches.filter((w) => w.status !== 'sold' && (!budget || w.priceNgn <= budget));
  const scored = pool.map((w) => {
    let s = 0;
    if (q.includes(String(w.brand).toLowerCase())) s += 5;
    String(w.model).toLowerCase().split(/\s+/).forEach((word) => { if (word.length > 3 && q.includes(word)) s += 2; });
    if (/vintage|old|retro/.test(q) && w.kind === 'vintage') s += 3;
    if (/classic/.test(q) && w.kind === 'classic') s += 3;
    if (/modern|new|recent/.test(q) && w.kind === 'normal') s += 3;
    if (/small|slim|thin|petite|lady|women/.test(q) && caseMm(w) <= 37) s += 3;
    if (/big|large|bold|chunky/.test(q) && caseMm(w) >= 40) s += 3;
    if (/daily|every ?day|beater|first/.test(q) && w.tier === 'daily') s += 3;
    if (/invest|grail|rare|anchor/.test(q) && w.tier === 'vault') s += 3;
    if (/dress|formal|wedding|suit/.test(q) && caseMm(w) <= 38) s += 2;
    if (/dive|diver|sport|water/.test(q) && /sub|sea|dive|marine|aqua|fifty|pelagos|planet|black bay/i.test(`${w.model} ${(w.highlights || []).join(' ')}`)) s += 3;
    if (/chrono/.test(q) && /chrono|daytona|speedmaster|carrera|el primero/i.test(w.model)) s += 3;
    if (/automatic/.test(q) && /auto/i.test(w.movement)) s += 1;
    if (w.status === 'available') s += 1;
    return { w, s };
  });
  const any = scored.some((x) => x.s > 1);
  const picks = scored.filter((x) => !any || x.s > 1).sort((a, b) => b.s - a.s || a.w.priceNgn - b.w.priceNgn).slice(0, 3).map((x) => x.w);
  let reply;
  if (!picks.length) reply = t(budget ? 'x.ai.noneBudget' : 'x.ai.none');
  else reply = t(budget ? 'x.ai.foundBudget' : 'x.ai.found', { n: picks.length });
  return { reply, picks };
}

async function aiMatch(query, watches, history) {
  const stock = watches.filter((w) => w.status !== 'sold').slice(0, 40).map((w) => ({
    id: w.id, brand: w.brand, model: w.model, year: w.year, priceNgn: w.priceNgn, type: w.kind, group: w.tier,
    caseSize: w.caseSize, movement: w.movement, status: w.status,
  }));
  const result = await window.miniappsAI.callModel({
    modelId: AI_MODEL_ID,
    timeoutMs: 30000,
    messages: [
      { role: 'system', content: `You are the friendly watch concierge of Braid Watches, a vintage luxury watch shop in Nigeria. Prices are in Naira. Recommend ONLY watches from this stock list (JSON): ${JSON.stringify(stock)}. Reply with JSON only: {"reply":"one or two short friendly sentences","ids":["up to 3 stock ids"]}. If nothing fits, say so kindly and suggest the closest options. Never invent watches, prices or guarantees.` },
      ...history.slice(-4),
      { role: 'user', content: query },
    ],
  });
  const text = window.miniappsAI.extractText(result) || '';
  const json = /\{[\s\S]*\}/.exec(text);
  const data = json ? JSON.parse(json[0]) : null;
  if (!data || typeof data.reply !== 'string') throw new Error('bad_reply');
  const picks = (Array.isArray(data.ids) ? data.ids : []).map((id) => watches.find((w) => w.id === id)).filter(Boolean).slice(0, 3);
  return { reply: data.reply.slice(0, 500), picks };
}

export function initConcierge(ctx) {
  const { getWatches, openWatch, formatPrice, usdRate } = ctx;
  const history = [];

  const fab = el('button', 'wx-fab');
  fab.type = 'button';
  fab.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h8M8 14h5m-9 6l2.5-3H18a3 3 0 003-3V7a3 3 0 00-3-3H6a3 3 0 00-3 3v7a3 3 0 001 2.2V20z"/></svg>';
  fab.setAttribute('aria-label', t('x.ai.fab'));
  const label = el('span', '', t('x.ai.fab'));
  fab.append(label);
  document.body.append(fab);

  const box = el('div', 'wx-chat');
  const log = el('div', 'wx-chat__log');
  log.setAttribute('aria-live', 'polite');
  const chips = el('div', 'wx-chat__chips');
  SUGGESTIONS.forEach((k) => {
    const c = el('button', 'wx-chip', t(k));
    c.type = 'button';
    c.addEventListener('click', () => ask(t(k)));
    chips.append(c);
  });
  const form = el('form', 'wx-chat__form');
  const input = el('input', 'wx-input');
  input.type = 'text';
  input.maxLength = 300;
  input.placeholder = t('x.ai.placeholder');
  input.setAttribute('aria-label', t('x.ai.placeholder'));
  const send = el('button', 'btn btn--primary btn--sm', t('x.ai.send'));
  send.type = 'submit';
  form.append(input, send);
  box.append(log, chips, form);

  function bubble(who, text, picks = []) {
    const b = el('div', `wx-msg wx-msg--${who}`);
    b.append(el('p', '', text));
    if (picks.length) {
      const row = el('div', 'wx-msg__picks');
      picks.forEach((w) => {
        const p = el('button', 'wx-mini');
        p.type = 'button';
        p.dataset.wxOpen = w.id;
        const info = el('span', 'wx-mini__info');
        info.append(el('strong', '', `${w.brand} ${w.model}`), el('span', '', `${w.year} · ${formatPrice(w.priceNgn)}`));
        p.append(art(w), info);
        row.append(p);
      });
      b.append(row);
    }
    log.append(b);
    log.scrollTop = log.scrollHeight;
    return b;
  }
  bubble('shop', t('x.ai.hello'));

  log.addEventListener('click', (e) => {
    const o = e.target.closest('[data-wx-open]');
    if (o) { sheet().close(); openWatch(o.dataset.wxOpen); }
  });

  let busy = false;
  async function ask(text) {
    const query = String(text || '').trim();
    if (!query || busy) return;
    busy = true;
    send.disabled = true;
    input.value = '';
    chips.hidden = true;
    bubble('me', query);
    const wait = bubble('shop', t('x.ai.thinking'));
    wait.classList.add('is-wait');
    const watches = getWatches();
    let answer;
    try {
      answer = window.miniappsAI?.callModel ? await aiMatch(query, watches, history) : localMatch(query, watches, usdRate);
    } catch {
      answer = localMatch(query, watches, usdRate);
    }
    wait.remove();
    bubble('shop', answer.reply, answer.picks);
    history.push({ role: 'user', content: query }, { role: 'assistant', content: answer.reply });
    busy = false;
    send.disabled = false;
    input.focus();
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });

  fab.addEventListener('click', () => sheet().open(t('x.ai.title'), box, { focus: input }));
  return { open: () => fab.click() };
}
