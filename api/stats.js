// Public shop numbers: watch views, "collectors watching" counts and published reviews.
//
// GET  /api/stats                         public → { views: {id: n}, watchers: {id: n}, reviews: [...] }
// POST /api/stats { id, event }           public, event = view | watch | unwatch (limited per visitor)
// PUT  /api/stats { reviews: [...] }      admin only, replaces the published reviews
const { db, dbReady, send, readBody, clientIp, isAdmin, underLimit } = require('./_lib');

const VIEWS = 'bw:views';
const WATCHERS = 'bw:watchers';
const REVIEWS = 'bw:reviews';
const PER_HOUR = 200;

const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function toMap(result) {
  const out = {};
  if (Array.isArray(result)) {
    for (let i = 0; i + 1 < result.length; i += 2) out[result[i]] = Math.max(0, Number(result[i + 1]) || 0);
  } else if (result && typeof result === 'object') {
    Object.keys(result).forEach((k) => { out[k] = Math.max(0, Number(result[k]) || 0); });
  }
  return out;
}

function cleanReviews(list) {
  return (Array.isArray(list) ? list : []).slice(0, 40).map((r) => ({
    id: clean(r && r.id, 24) || Math.random().toString(36).slice(2, 10),
    name: clean(r && r.name, 60),
    city: clean(r && r.city, 60),
    watch: clean(r && r.watch, 100),
    rating: Math.min(5, Math.max(1, Math.round(Number(r && r.rating)) || 5)),
    text: clean(r && r.text, 600),
    date: clean(r && r.date, 10),
  })).filter((r) => r.name && r.text);
}

module.exports = async (req, res) => {
  if (!dbReady()) return send(res, 503, { ok: false, error: 'db_not_configured' });
  try {
    if (req.method === 'GET') {
      const [views, watchers, reviews] = await Promise.all([
        db(['HGETALL', VIEWS]), db(['HGETALL', WATCHERS]), db(['GET', REVIEWS]),
      ]);
      let list = [];
      try { list = cleanReviews(JSON.parse(reviews || '[]')); } catch { list = []; }
      return send(res, 200, { ok: true, views: toMap(views), watchers: toMap(watchers), reviews: list });
    }

    if (req.method === 'POST') {
      const body = readBody(req);
      const id = clean(body.id, 40).toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(id)) return send(res, 400, { ok: false, error: 'bad_id' });
      if (!(await underLimit(`bw:st:${clientIp(req)}`, PER_HOUR, 3600))) return send(res, 429, { ok: false, error: 'too_many' });
      if (body.event === 'view') await db(['HINCRBY', VIEWS, id, 1]);
      else if (body.event === 'watch') await db(['HINCRBY', WATCHERS, id, 1]);
      else if (body.event === 'unwatch') {
        const n = await db(['HINCRBY', WATCHERS, id, -1]);
        if (Number(n) < 0) await db(['HSET', WATCHERS, id, 0]);
      } else return send(res, 400, { ok: false, error: 'bad_event' });
      return send(res, 200, { ok: true });
    }

    if (req.method === 'PUT') {
      if (!isAdmin(req)) return send(res, 401, { ok: false, error: 'unauthorized' });
      const reviews = cleanReviews(readBody(req).reviews);
      await db(['SET', REVIEWS, JSON.stringify(reviews)]);
      return send(res, 200, { ok: true, reviews });
    }

    return send(res, 405, { ok: false, error: 'method_not_allowed' });
  } catch {
    return send(res, 500, { ok: false, error: 'server_error' });
  }
};
