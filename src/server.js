import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createAI } from './ai.js';
import { view } from './cricket.js';
import { openStore } from './store.js';
import { createHub, sequence } from './hub.js';
import { credentials, hashPassword, verify, identify, session, requireUser, check } from './auth.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const modules = fileURLToPath(new URL('../node_modules/', import.meta.url));

export async function createApp({
  file = process.env.DB_PATH || 'data/krikbuzz.sqlite',
  interval = 2400,
  ai = createAI(),
  auto = true,
  redisUrl = process.env.REDIS_URL,
  channel = process.env.REDIS_CHANNEL,
} = {}) {
  const app = express(),
    server = createServer(app);
  const store = openStore(file, interval),
    { db } = store;
  const hub = await createHub(server, store, redisUrl, channel);
  let closed = false;
  function step(options) {
    const result = store.tick(options);
    if (!result) return;
    const { match, ball } = result;
    hub.wake();
    // Start inference only after the transaction and immediate fan-out.
    if (ai.enabled)
      ai.commentary(ball)
        .then((line) => {
          if (!closed && line) {
            store.comment(ball.seq, line);
            hub.wake();
          }
        })
        .catch(() => console.warn('Commentary fallback used.'));
    if (ball.inningsEnd)
      ai.summary(match)
        .then((summary) => {
          if (!closed) {
            store.summarize(match, summary);
            hub.wake();
          }
        })
        .catch(() => console.warn('Summary unavailable.'));
    return store.ball(ball.seq);
  }
  const timer = auto ? setInterval(() => step(), 80) : null;
  if (auto) step();
  const auth = requireUser(db);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
    );
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'no-referrer');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '8kb' }));
  const attempts = new Map();
  function quota(prefix, key, max) {
    const now = Date.now(),
      k = prefix + ':' + key;
    const window = attempts.get(k);
    if (!window || window.end <= now) attempts.set(k, { n: 1, end: now + 60000 });
    else check(++window.n <= max, 429, 'Too many requests. Try again in a minute.');
    if (attempts.size > 1000) for (const [id, item] of attempts) if (item.end <= now) attempts.delete(id);
  }
  app.get('/api/health', (_, res) => res.json({ status: 'ok' }));
  app.post(['/api/auth/signup', '/api/auth/login'], async (req, res) => {
    const signup = req.path.endsWith('signup');
    const { email, name, password } = credentials(req.body, signup);
    quota('account', email, 12);
    quota('auth', req.ip, 240);
    let user;
    if (signup) {
      const encoded = await hashPassword(password);
      user = db
        .prepare('INSERT OR IGNORE INTO users(email,name,password) VALUES(?,?,?) RETURNING *')
        .get(email, name, encoded);
      check(user, 409, 'An account with that email already exists.');
    } else {
      user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
      check(await verify(password, user?.password), 401, 'Incorrect email or password.');
    }
    res.status(signup ? 201 : 200).json(session(db, user));
  });
  app.post('/api/auth/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE hash=?').run(identify(req));
    res.sendStatus(204);
  });
  app.get('/api/auth/me', auth, (req, res) => res.json({ user: req.user }));
  const path = '/api/matches/:id';
  app.param('id', (req, res, next, id) => {
    check(id === 'demo', 404, 'Match not found.');
    next();
  });
  app.get('/api/matches', (_, res) => res.json({ matches: [view(store.state())] }));
  app.get(path, (_, res) => {
    const m = store.state();
    res.json({
      match: view(m),
      balls: store.recent(m.seq),
      chat: store.history(),
      leaderboard: store.standings(m.round),
      summaries: store.summaries(m.round),
      aiConfigured: ai.enabled,
    });
  });
  app.get(path + '/balls', (req, res) => {
    const since = sequence(req.query.since);
    check(since >= 0, 400, 'since must be a non-negative integer.');
    // Stream an unbounded catch-up in bounded pages using a fixed upper watermark.
    const high = store.state().seq;
    let cursor = since,
      first = true;
    res.type('json').write('{"balls":[');
    const write = () => {
      if (res.destroyed) return;
      if (cursor >= high) return res.end(']}');
      const rows = store.since(cursor, Math.min(256, high - cursor));
      if (!rows.length) return res.end(']}');
      const page = (first ? '' : ',') + JSON.stringify(rows).slice(1, -1);
      cursor = rows.at(-1).seq;
      first = false;
      if (res.write(page)) setImmediate(write);
      else res.once('drain', write);
    };
    write();
  });
  app.get(path + '/predictions', auth, (req, res) =>
    res.json({ predictions: store.mine(req.user.id, store.state().round) }),
  );
  app.post(path + '/predictions', auth, (req, res) =>
    res.status(201).json({ prediction: store.predict(req.user.id, req.body) }),
  );
  app.get(path + '/leaderboard', (_, res) => res.json({ leaderboard: store.standings(store.state().round) }));
  app.get(path + '/chat', (_, res) => res.json({ messages: store.history() }));
  app.post(path + '/chat', auth, async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    check(text && text.length <= 280, 400, 'Write 1 to 280 characters.');
    store.checkRate(req.user.id);
    quota('moderate', req.user.id, 50);
    const status = await ai.moderate(text);
    check(status !== 'block', 422, 'Please keep fan chat respectful.');
    check(status !== 'unavailable', 503, 'Moderation is unavailable. Please try again.');
    const message = store.chat(req.user.id, text, status);
    hub.wake();
    res.status(201).json({ message });
  });
  app.post(path + '/ask', async (req, res) => {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    check(question && question.length <= 240, 400, 'Ask a question up to 240 characters.');
    quota('ask', req.ip, 60);
    const m = store.state();
    res.json(await ai.answer(question, m, store.ball(m.seq)));
  });
  app.post(path + '/simulate', auth, (req, res) => {
    check(req.user.role === 'admin', 403, 'Admin access required.');
    quota('simulate', req.user.id, 30);
    res.json({ ball: step({ forced: true }) });
  });
  app.use('/api', (_, res) => res.status(404).json({ error: 'Unknown route.' }));
  app.get('/manrope.woff2', (_, res) =>
    res.sendFile(modules + '@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
  );
  app.get('/barlow.woff2', (_, res) =>
    res.sendFile(modules + '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2'),
  );
  app.use(express.static(root, { dotfiles: 'deny' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status || 500;
    if (status === 500) console.error(err.message);
    res
      .status(status)
      .json({
        error:
          err.type === 'entity.parse.failed'
            ? 'Invalid JSON.'
            : status === 500
              ? 'Server error. Please retry.'
              : err.message,
      });
  });
  function close() {
    closed = true;
    clearInterval(timer);
    hub.close();
    return new Promise((done) =>
      server.close(() => {
        db.close();
        done();
      }),
    );
  }
  return { server, store, step, close };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await createApp();
  const port = Number(process.env.PORT || 3000);
  app.server.listen(port, '0.0.0.0', () =>
    console.log('Krikbuzz Live • http://localhost:' + app.server.address().port),
  );
  for (const sig of ['SIGINT', 'SIGTERM'])
    process.once(sig, async () => {
      await app.close();
      process.exit(0);
    });
}
