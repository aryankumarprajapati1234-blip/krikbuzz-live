import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fresh, deliver, nextPrediction, points, bucket, BUCKETS } from './cricket.js';
import { lines } from './ai.js';
import { check } from './auth.js';

export function openStore(file, interval = 2400) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'));
  db.prepare("INSERT OR IGNORE INTO matches VALUES('demo',?,?)").run(JSON.stringify(fresh()), Date.now());
  const query = (sql) => db.prepare(sql);
  const read = query("SELECT state FROM matches WHERE id='demo'");
  const state = () => JSON.parse(read.get().state);
  function atomic(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = work();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const record = query('INSERT INTO events(kind,ref) VALUES(?,?)');
  const append = query('INSERT INTO balls VALUES(?,?,?,?,?,?,?,?)');
  const decode = (row) =>
    row && { ...JSON.parse(row.data), commentary: row.commentary, commentarySource: row.source };
  const ball = (seq) => decode(query('SELECT * FROM balls WHERE seq=?').get(seq));
  const since = (seq, limit = -1) =>
    query('SELECT * FROM balls WHERE seq>? ORDER BY seq LIMIT ?').all(seq, limit).map(decode);
  const recent = (seq, limit = 50) =>
    query('SELECT * FROM balls WHERE seq<=? ORDER BY seq DESC LIMIT ?').all(seq, limit).map(decode);
  const standings = (round) =>
    query(`SELECT u.id AS userId,u.name,SUM(p.points) AS points,COUNT(*) AS played,
      SUM(p.points=10) AS correct FROM predictions p JOIN users u ON u.id=p.user
      WHERE p.round=? AND p.match='demo' AND p.points IS NOT NULL GROUP BY u.id
      ORDER BY points DESC, correct DESC,u.id ASC`)
      .all(round)
      .map((x, i) => ({ ...x, rank: i + 1 }));
  const settle = query(`UPDATE predictions SET points=?,actual=?
      WHERE match='demo' AND round=? AND innings=? AND over=? AND bucket=? AND points IS NULL`);
  const due = query("SELECT due FROM matches WHERE id='demo'");
  function tick({ forced = false, outcome, now = Date.now() } = {}) {
    if (!forced && due.get().due > now) return null;
    return atomic(() => {
      // Recheck inside the write lock so two clocks can share one database.
      if (!forced && due.get().due > now) return null;
      const { match, ball: b } = deliver(state(), outcome, now);
      const line = lines(b)[b.seq % 3];
      append.run(b.seq, 'demo', b.round, b.innings, b.over, JSON.stringify(b), line, 'template');
      query("UPDATE matches SET state=?,due=? WHERE id='demo'").run(JSON.stringify(match), now + interval);
      if (b.overComplete || b.inningsEnd) {
        for (const pick of BUCKETS)
          settle.run(points(pick, b.overRuns), bucket(b.overRuns), b.round, b.innings, b.over, pick);
        if (b.inningsEnd)
          query(`DELETE FROM predictions WHERE round=? AND innings=? AND points IS NULL`).run(
            b.round,
            b.innings,
          );
      }
      record.run('ball', b.seq);
      if (b.seq % 500 === 0) db.exec('DELETE FROM events WHERE id<(SELECT MAX(id)-10000 FROM events)');
      return { match, ball: b };
    });
  }
  function predict(user, body) {
    const { over, innings, bucket, round } = body || {};
    check(
      Number.isInteger(over) &&
        over > 0 &&
        over <= 20 &&
        [1, 2].includes(innings) &&
        BUCKETS.includes(bucket),
      400,
      'Invalid innings, over or bucket.',
    );
    return atomic(() => {
      const m = state(),
        next = nextPrediction(m);
      check(
        next && next.over === over && next.innings === innings && (round === undefined || round === m.round),
        409,
        'That over is locked. Try the next one.',
      );
      const result = query("INSERT OR IGNORE INTO predictions VALUES(?,'demo',?,?,?,?,NULL,NULL)").run(
        user,
        m.round,
        innings,
        over,
        bucket,
      );
      check(result.changes === 1, 409, 'You have already predicted this over.');
      return { ...next, bucket };
    });
  }
  const mine = (user, round) =>
    query(
      'SELECT round,innings,over,bucket,points,actual FROM predictions WHERE user=? AND round=? ORDER BY innings DESC,over DESC',
    ).all(user, round);
  const chatSql =
    'SELECT c.id,c.user AS userId,u.name,c.text,c.time FROM chat c JOIN users u ON u.id=c.user ';
  const message = (id) => query(chatSql + 'WHERE c.id=?').get(id);
  const history = () =>
    query(chatSql + 'ORDER BY c.id DESC LIMIT 60')
      .all()
      .reverse();
  function checkRate(user) {
    check(
      query('SELECT COUNT(*) n FROM chat WHERE user=? AND time>?').get(user, Date.now() - 10000).n < 5,
      429,
      'Five messages in 10 seconds. Wait a moment.',
    );
  }
  const chat = (user, text, source) =>
    atomic(() => {
      checkRate(user);
      const { lastInsertRowid: id } = query(
        "INSERT INTO chat(match,user,text,time,moderation) VALUES('demo',?,?,?,?)",
      ).run(user, text, Date.now(), source);
      record.run('chat', id);
      return message(id);
    });
  function comment(seq, line) {
    atomic(() => {
      query("UPDATE balls SET commentary=?,source='model' WHERE seq=?").run(line, seq);
      record.run('commentary', seq);
    });
  }
  function summarize(m, summary) {
    atomic(() => {
      query("INSERT OR REPLACE INTO summaries VALUES('demo',?,?,?,?)").run(
        m.round,
        m.innings,
        JSON.stringify(summary.highlights),
        summary.source,
      );
      record.run('summary', m.seq);
    });
  }
  const summaries = (round) =>
    query('SELECT * FROM summaries WHERE round=? ORDER BY innings')
      .all(round)
      .map((x) => ({ ...x, highlights: JSON.parse(x.highlights) }));
  const cursor = () => query('SELECT COALESCE(MAX(id),0) id FROM events').get().id;
  const poll = query('SELECT * FROM events WHERE id>? ORDER BY id');
  return {
    db,
    state,
    ball,
    since,
    recent,
    tick,
    predict,
    mine,
    standings,
    chat,
    message,
    history,
    checkRate,
    comment,
    summarize,
    summaries,
    cursor,
    events: (n) => poll.all(n),
  };
}
