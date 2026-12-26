import { deliveries, position, stamp, scoreAt, board } from './clock.js';
import { chats } from './fans.js';
import { check } from './fans.js';

export function parseSeq(value) {
  if (value == null) return 0;
  check(/^\d+$/.test(value) && Number.isSafeInteger(+value), 400, 'Invalid sequence.');
  return +value;
}
export function streamBalls(c, since, to) {
  const iter = deliveries(c, since, to),
    encode = new TextEncoder();
  let separator = '{"balls":[';
  return new Response(
    new ReadableStream({
      pull(controller) {
        let buf = '';
        for (let i = 0; i < 96; i++) {
          const b = iter.next();
          if (b.done) {
            controller.enqueue(encode.encode(buf + (separator === ',' ? '' : separator) + ']}'));
            controller.close();
            return;
          }
          buf += separator + JSON.stringify(b.value);
          separator = ',';
        }
        controller.enqueue(encode.encode(buf));
      },
      cancel() {
        iter.return();
      },
    }),
    { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
  );
}
export async function openStream(req, url, db, c) {
  check(req.headers.get('Upgrade')?.toLowerCase() === 'websocket', 426, 'Use a WebSocket connection.');
  check(url.searchParams.get('matchId') === 'demo', 404, 'Unknown match.');
  let seq = parseSeq(url.searchParams.get('since'));
  const msg = await db.prepare('SELECT COALESCE(MAX(id),0) AS id FROM messages').first();
  let lastChat = msg.id;
  const initial = position(c);
  check(seq <= initial, 400, 'Sequence is ahead of the match.');
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  let timer,
    poll,
    active = true,
    count = 0;
  function stop() {
    active = false;
    clearTimeout(timer);
    clearTimeout(poll);
  }
  function close(code, reason) {
    stop();
    try {
      server.close(code, reason);
    } catch {}
  }
  const send = (x) => {
    if (active) server.send(JSON.stringify(x));
  };
  server.addEventListener('close', stop);
  server.addEventListener('error', stop);
  server.addEventListener('message', () => close(1008, 'Receive only'));
  function live() {
    if (!active) return;
    try {
      const high = position(c);
      while (seq < high) {
        const data = scoreAt(c, ++seq);
        const b = data.balls.at(-1);
        send({ ...b, match: data.match });
        if (b.inningsEnd) send({ type: 'summary', summaries: data.summaries });
        if (b.overComplete || b.inningsEnd || data.balls.length === 1) {
          board(db, data)
            .then((leaderboard) => send({ type: 'leaderboard', round: b.round, leaderboard }))
            .catch(() => {});
        }
      }
      timer = setTimeout(live, Math.max(10, stamp(c, seq + 1) - Date.now() + 2));
    } catch {
      close(1011, 'Replay from the last delivery');
    }
  }
  const replay = deliveries(c, seq, initial);
  function page() {
    if (!active) return;
    try {
      for (let n = 0; n < 64; n++) {
        const b = replay.next();
        if (b.done) {
          send({ type: 'snapshot', match: scoreAt(c, seq).match });
          live();
          pollEvents();
          return;
        }
        send(b.value);
        seq = b.value.seq;
      }
      timer = setTimeout(page, 12);
    } catch {
      close(1011, 'Reconnect to continue replay');
    }
  }
  async function pollEvents() {
    if (!active) return;
    try {
      // Cross-isolate messages and admin advances are persisted before broadcast.
      const [recent, change] = await db.batch([
        db
          .prepare(
            'SELECT m.id,f.name,f.id AS userId,m.txt AS text,m.sent AS time FROM messages m JOIN fans f ON f.id=m.fan WHERE m.id>? ORDER BY m.id LIMIT 60',
          )
          .bind(lastChat),
        db.prepare('SELECT shifts FROM clock WHERE id=1'),
      ]);
      for (const message of recent.results) {
        send({ type: 'chat', message });
        lastChat = message.id;
      }
      const shifts = JSON.parse(change.results[0].shifts);
      if (shifts.length > c.shifts.length) {
        c.shifts = shifts;
        clearTimeout(timer);
        live();
      }
      if (++count > 180) return close(1000, 'Refresh stream from last delivery');
      if (active) poll = setTimeout(pollEvents, 950);
    } catch {
      close(1011, 'Reconnect from last delivery');
    }
  }
  timer = setTimeout(page, 1);
  return new Response(null, { status: 101, webSocket: client });
}
