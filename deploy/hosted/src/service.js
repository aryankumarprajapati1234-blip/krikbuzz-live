import { BUCKETS } from './cricket.js';
import { models, answer, moderate } from './inference.js';
import { readClock, position, scoreAt, stamp, board, computePicks, deliveries } from './clock.js';
import { check, account, identify, chats, postChat } from './fans.js';
import { parseSeq, openStream, streamBalls } from './socket.js';

const ASSETS = ASSET_DATA;
const response = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
function asset(path) {
  const key = path === '/' ? '/index.html' : path;
  if (!Object.hasOwn(ASSETS, key)) return new Response('Not found', { status: 404 });
  const [type, data] = ASSETS[key];
  return new Response(
    Uint8Array.from(atob(data), (x) => x.charCodeAt(0)),
    {
      headers: {
        'Content-Type': type,
        'Cache-Control': path.endsWith('.woff2') ? 'public,max-age=604800' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; connect-src 'self' wss: ws:; frame-ancestors 'self'; base-uri 'none'; object-src 'none'",
      },
    },
  );
}
const limited = new Map();
function rate(key, max) {
  const now = Date.now(),
    prior = limited.get(key);
  if (!prior || now >= prior.end) limited.set(key, { n: 1, end: now + 60000 });
  else check(++prior.n <= max, 429, 'Please try again in a minute.');
  if (limited.size > 2000) for (const [k, v] of limited) if (now >= v.end) limited.delete(k);
}
async function body(req) {
  check(+req.headers.get('content-length') <= 8192, 413, 'Request too large.');
  const reader = req.body?.getReader();
  check(reader, 400, 'Send a JSON body.');
  const decoder = new TextDecoder();
  let text = '',
    bytes = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    bytes += part.value.length;
    check(bytes <= 8192, 413, 'Request too large.');
    text += decoder.decode(part.value, { stream: true });
  }
  let b;
  try {
    b = JSON.parse(text + decoder.decode());
  } catch {}
  check(b && typeof b === 'object' && !Array.isArray(b), 400, 'Invalid JSON.');
  return b;
}
async function handle(req, db) {
  const url = new URL(req.url);
  const path = url.pathname,
    post = req.method === 'POST',
    get = req.method === 'GET';
  if (path === '/api/health' && get) return response({ status: 'ok' });
  if (path === '/ws') return openStream(req, url, db, await readClock(db));
  if (!path.startsWith('/api/')) return asset(path);
  const b = post && path != '/api/auth/logout' && !path.endsWith('/simulate') ? await body(req) : {};
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  if (post && (path === '/api/auth/signup' || path === '/api/auth/login')) {
    rate('access' + ip, 120);
    const create = path.endsWith('/signup');
    return response(await account(db, b, create), create ? 201 : 200);
  }
  if (path === '/api/auth/me' && get) return response({ user: (await identify(db, req)).user });
  if (path === '/api/auth/logout' && post) {
    const { key } = await identify(db, req);
    await db.prepare('DELETE FROM sessions WHERE digest=?').bind(key).run();
    return new Response(null, { status: 204 });
  }
  const root = '/api/matches/demo';
  check(path === root || path.startsWith(root + '/') || path === '/api/matches', 404, 'Unknown match.');
  const part = path.slice(root.length);
  if (part === '/chat') {
    if (get) return response({ messages: await chats(db) });
    if (post) {
      const { user } = await identify(db, req);
      const text = typeof b.text === 'string' ? b.text.trim() : '';
      check(text && text.length <= 280, 400, 'Write 1 to 280 characters.');
      const blockedBy = moderate(text);
      if (blockedBy) return response({ error: 'Please keep fan chat respectful.', blockedBy }, 422);
      return response({ ...(await postChat(db, user, text)), moderation: models.moderation }, 201);
    }
  }
  const c = await readClock(db);
  const current = position(c);
  if (get && part === '/balls') return streamBalls(c, parseSeq(url.searchParams.get('since')), current);
  const data = scoreAt(c, current);
  const { match, balls, summaries } = data;
  if (get && path === '/api/matches') return response({ matches: [match] });
  if (get && !part) {
    const [chat, leaderboard] = await Promise.all([chats(db), board(db, data)]);
    return response({
      match,
      balls: balls.slice(-50).reverse(),
      summaries,
      chat,
      leaderboard,
      aiConfigured: true,
      models,
    });
  }
  if (get && part === '/leaderboard') return response({ leaderboard: await board(db, data) });
  if (get && part === '/sync') {
    const since = parseSeq(url.searchParams.get('since')),
      msg = parseSeq(url.searchParams.get('msg'));
    const updates = Array.from(deliveries(c, since, Math.min(current, since + 128)));
    const messages = await chats(db, msg);
    return response({ match, updates, messages, summaries, leaderboard: await board(db, data) });
  }
  if (post && part === '/ask') {
    rate('query' + ip, 120);
    const q = typeof b.question === 'string' ? b.question.trim() : '';
    check(q && q.length <= 240, 400, 'Ask a question up to 240 characters.');
    return response(answer(q, match, balls.at(-1), b.deviceIntent));
  }
  if (part === '/predictions') {
    const { user } = await identify(db, req);
    if (get) {
      const { results } = await db
        .prepare(
          'SELECT round,innings,over_no AS "over",bucket FROM picks WHERE fan=? AND round=? ORDER BY innings DESC,over_no DESC',
        )
        .bind(user.id, match.round)
        .all();
      return response({ predictions: computePicks(data, results) });
    }
    if (post) {
      const next = match.nextPrediction;
      check(
        Number.isInteger(b.over) &&
          b.over > 0 &&
          b.over <= 20 &&
          [1, 2].includes(b.innings) &&
          BUCKETS.includes(b.bucket),
        400,
        'Invalid innings, over or bucket.',
      );
      const locked = 'That over is locked. Try the next one.';
      check(
        next &&
          next.over === b.over &&
          next.innings === b.innings &&
          (b.round === undefined || b.round === match.round),
        409,
        locked,
      );
      const upcoming = Array.from(deliveries(c, current, current + 24)).find(
        (x) => x.round === match.round && x.over === b.over && x.innings === b.innings,
      );
      const deadline = stamp(c, upcoming?.seq ?? current + 1);
      const inserted = await db
        .prepare(
          "INSERT OR IGNORE INTO picks(fan,round,innings,over_no,bucket) SELECT ?,?,?,?,? WHERE (julianday('now')-2440587.5)*86400000 < ? AND (SELECT shifts FROM clock WHERE id=1)=? RETURNING fan",
        )
        .bind(user.id, match.round, b.innings, b.over, b.bucket, deadline, JSON.stringify(c.shifts))
        .first();
      check(inserted, 409, 'Already picked or over locked.');
      return response({ prediction: { ...next, bucket: b.bucket } }, 201);
    }
  }
  if (post && part === '/simulate') {
    const { user } = await identify(db, req);
    check(user.role === 'admin', 403, 'Admin access required.');
    rate('admin' + user.id, 20);
    const now = Date.now(),
      seq = position(c, now) + 1,
      before = JSON.stringify(c.shifts);
    c.shifts.push([seq, now]);
    const updated = await db
      .prepare('UPDATE clock SET shifts=? WHERE id=1 AND shifts=? RETURNING id')
      .bind(JSON.stringify(c.shifts), before)
      .first();
    check(updated, 409, 'Match changed. Try again.');
    return response({ ball: scoreAt(c, seq).balls.at(-1) });
  }
  return response({ error: 'Unknown route.' }, 404);
}
export default {
  async fetch(req, env) {
    try {
      return await handle(req, env.DB);
    } catch (err) {
      if (err.status) return response({ error: err.message }, err.status);
      console.error('Match service error', err.name, err.message?.split('\n')[0]?.slice(0, 140));
      return response({ error: 'Match service is temporarily unavailable.' }, 503);
    }
  },
};
