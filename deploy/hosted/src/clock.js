import { deliver, fresh, view, bucket, points } from './cricket.js';
import { highlights } from './ai.js';
import { narrate, models } from './inference.js';
export const INTERVAL = 2400;
// D1 holds complete simulated games as ordered outcomes, plus an origin and
// any admin advances. Rebuilding a card never needs to traverse idle days.
export function generate() {
  const sets = [];
  for (let i = 0; i < 6; i++) {
    let m = fresh();
    const game = [];
    while (!m.result) {
      const d = deliver(m, undefined, 0, false);
      m = d.match;
      game.push(d.ball.outcome);
    }
    sets.push(game);
  }
  return sets;
}
export async function readClock(db) {
  const read = () => db.prepare('SELECT epoch,fixtures,shifts FROM clock WHERE id=1').first();
  let row = await read();
  if (!row) {
    const games = generate();
    await db
      .prepare("INSERT OR IGNORE INTO clock(id,epoch,fixtures,shifts) VALUES(1,?,?,'[]')")
      .bind(Date.now() - INTERVAL * 43, JSON.stringify(games))
      .run();
    row = await read();
  }
  const games = JSON.parse(row.fixtures);
  return {
    epoch: row.epoch,
    games,
    period: games.reduce((t, g) => t + g.length, 0),
    shifts: JSON.parse(row.shifts),
  };
}
export function position(c, now = Date.now()) {
  const pivot = c.shifts.at(-1) || [1, c.epoch];
  return pivot[0] + Math.max(0, Math.floor((now - pivot[1]) / INTERVAL));
}
export function stamp(c, seq) {
  const anchor = c.shifts.findLast((a) => a[0] <= seq) || [1, c.epoch];
  return anchor[1] + (seq - anchor[0]) * INTERVAL;
}
function fixture(c, seq) {
  const n = Math.floor((seq - 1) / c.period);
  let base = n * c.period;
  for (let i = 0; i < c.games.length; i++) {
    const game = c.games[i];
    if (seq <= base + game.length) return { game, base, round: n * c.games.length + i + 1 };
    base += game.length;
  }
}
function advance(c, game, base, m) {
  const d = deliver(m, game[m.seq - base], stamp(c, m.seq + 1), false);
  const b = d.ball;
  b.commentary = narrate(b);
  b.commentarySource = 'model';
  b.commentaryModel = models.commentary;
  return d;
}
// Sequential replay preserves wide/no-ball sequences and legal-ball labels across innings.
export function* deliveries(c, from, to) {
  if (from >= to) return;
  let s = from + 1;
  while (s <= to) {
    const { game, base, round } = fixture(c, s);
    let m = fresh(round, base);
    while (m.seq < Math.min(base + game.length, to)) {
      const d = advance(c, game, base, m);
      m = d.match;
      if (m.seq >= s) yield d.ball;
    }
    s = m.seq + 1;
  }
}
export function scoreAt(c, seq = position(c)) {
  const { game, base, round } = fixture(c, seq);
  let m = fresh(round, base);
  const balls = [],
    summaries = [],
    settled = new Map();
  while (m.seq < seq) {
    const { match, ball } = advance(c, game, base, m);
    m = match;
    balls.push(ball);
    if (ball.overComplete || ball.inningsEnd)
      settled.set(ball.innings + '-' + ball.over, bucket(ball.overRuns));
    if (ball.inningsEnd)
      summaries.push({ round, innings: m.innings, source: 'records', highlights: highlights(m).slice(0, 3) });
  }
  return { match: view(m), balls, summaries, settled };
}
export function computePicks(data, rows) {
  return rows.map((row) => {
    const actual = data.settled.get(row.innings + '-' + row.over) ?? null;
    return {
      ...row,
      actual,
      points: actual === null ? null : points(row.bucket, actual === '0-5' ? 0 : actual === '6-10' ? 6 : 11),
    };
  });
}
export async function board(db, data) {
  const { results } = await db
    .prepare(
      'SELECT f.id AS userId,f.name,p.innings,p.over_no AS "over",p.bucket FROM picks p JOIN fans f ON f.id=p.fan WHERE p.round=?',
    )
    .bind(data.match.round)
    .all();
  const scores = new Map();
  for (const p of computePicks(data, results)) {
    if (p.points === null) continue;
    const item = scores.get(p.userId) ?? { userId: p.userId, name: p.name, points: 0, played: 0, correct: 0 };
    item.points += p.points;
    item.played++;
    if (p.points === 10) item.correct++;
    scores.set(item.userId, item);
  }
  return [...scores.values()]
    .sort((a, b) => b.points - a.points || b.correct - a.correct || a.userId - b.userId)
    .map((x, i) => ({ ...x, rank: i + 1 }));
}
