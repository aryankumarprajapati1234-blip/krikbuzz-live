import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { readClock, position, scoreAt, deliveries, stamp } from '../src/clock.js';
import worker from '../dist/server/index.js';
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('drizzle/0000_krikbuzz.sql', 'utf8').replaceAll('--> statement-breakpoint', ''));
const DB = {
  prepare(sql) {
    const stmt = db.prepare(sql);
    let args = [];
    return {
      bind(...a) {
        args = a;
        return this;
      },
      async first() {
        return stmt.get(...args);
      },
      async run() {
        return stmt.run(...args);
      },
      async all() {
        return { results: stmt.all(...args) };
      },
    };
  },
};
const api = async (route, data, token, status = 200) => {
  const res = await worker.fetch(
    new Request('https://test.invalid/api/' + route, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      method: data ? 'POST' : 'GET',
      body: data ? JSON.stringify(data) : undefined,
    }),
    { DB },
  );
  assert.equal(res.status, status, route);
  return res.status === 204 ? null : res.json();
};
const root = 'matches/demo';
test('live score, ordered replay, repeated rounds, idle recovery and asks', async () => {
  assert.equal((await api('health')).status, 'ok');
  const c = await readClock(DB),
    current = position(c);
  const data = await api(root);
  assert.equal(data.match.seq, current);
  assert.equal((await api(root + '/balls?since=' + current)).balls.length, 0);
  assert.deepEqual(
    (await api(root + '/balls?since=' + (current - 5))).balls.map((x) => x.seq),
    Array.from({ length: 5 }, (_, i) => current - 4 + i),
  );
  const crossing = [...deliveries(c, c.period - 4, c.period + 5)];
  assert.equal(crossing.length, 9);
  assert.equal(crossing.at(-1).round, 7);
  for (const b of crossing) assert.deepEqual(scoreAt(c, b.seq).balls.at(-1), b);
  assert.equal(position(c, stamp(c, 1000000)), 1000000);
  assert.match((await api(root + '/ask', { question: 'Who is the top scorer?' })).answer, /runs?/);
  assert.equal((await api(root + '/ask', { question: 'Who will win?' })).source, 'guardrail');
});
test('roles, one pick per over, settlement, five chat posts, expiry', async () => {
  const body = { email: 'test@example.org', password: crypto.randomUUID(), name: 'Demo', role: 'admin' };
  const a = await api('auth/signup', body, null, 201);
  assert.equal(a.user.role, 'fan');
  await api('auth/signup', body, null, 409);
  const { token } = await api('auth/login', body);
  await api(root + '/simulate', {}, token, 403);
  const next = (await api(root)).match.nextPrediction;
  const p = { ...next, bucket: '0-5' };
  await api(root + '/predictions', p, token, 201);
  await api(root + '/predictions', p, token, 409);
  db.exec('UPDATE clock SET epoch=epoch-40000');
  assert.equal((await api(root + '/leaderboard')).leaderboard[0].played, 1);
  await api(root + '/chat', { text: 'You are a disgrace and nobody here wants you.' }, token, 422);
  for (let i = 0; i < 5; i++) await api(root + '/chat', { text: 'Lovely boundary!' }, token, 201);
  await api(root + '/chat', { text: 'Great!' }, token, 429);
  assert.equal((await api(root + '/chat')).messages.length, 5);
  await api('auth/logout', {}, token, 204);
  await api('auth/me', null, token, 401);
});
