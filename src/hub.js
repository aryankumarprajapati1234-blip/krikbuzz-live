import { WebSocketServer, WebSocket } from 'ws';
import { view } from './cricket.js';

export function sequence(text) {
  return text === null || text === undefined
    ? 0
    : typeof text === 'string' && /^\d+$/.test(text) && Number.isSafeInteger(+text)
      ? +text
      : -1;
}

export async function createHub(server, store, redisUrl, channel = 'krikbuzz:demo') {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  let cursor = store.cursor(),
    publisher,
    subscriber;
  const send = (socket, encoded) => {
    if (socket.readyState !== WebSocket.OPEN) return false;
    if (socket.bufferedAmount > 2_000_000) {
      socket.close(1013, 'Reconnect to replay');
      return false;
    }
    socket.send(encoded);
    return true;
  };
  function broadcast(event) {
    const encoded = JSON.stringify(event);
    for (const ws of wss.clients) {
      if (event.type === 'ball') {
        if (ws.replaying || ws.seq >= event.seq) continue;
        if (ws.seq + 1 !== event.seq) {
          replay(ws);
          continue;
        }
        ws.seq = event.seq;
      }
      send(ws, encoded);
    }
  }
  function replay(ws) {
    ws.replaying = true;
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 512000) {
      setTimeout(() => replay(ws), 30).unref();
      return;
    }
    const page = store.since(ws.seq, 128);
    for (const b of page) {
      if (!send(ws, JSON.stringify(b))) return;
      ws.seq = b.seq;
    }
    if (page.length === 128) return setImmediate(() => replay(ws));
    const match = store.state();
    if (match.seq > ws.seq) return setImmediate(() => replay(ws));
    // No await between the final high-water check and joining live dispatch.
    ws.replaying = false;
    send(ws, JSON.stringify({ type: 'snapshot', match: view(match) }));
  }
  server.on('upgrade', (req, socket, head) => {
    const reject = () => socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    let url;
    try {
      url = new URL(req.url, 'http://local');
    } catch {
      return reject();
    }
    const since = sequence(url.searchParams.get('since'));
    if (
      url.pathname !== '/ws' ||
      url.searchParams.get('matchId') !== 'demo' ||
      since < 0 ||
      since > store.state().seq
    )
      return reject();
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.seq = since;
      ws.alive = true;
      ws.on('error', () => ws.terminate());
      ws.on('pong', () => {
        ws.alive = true;
      });
      ws.on('message', () => ws.close(1008, 'Receive only'));
      replay(ws);
    });
  });

  // A Redis message is just a wake-up. The durable log determines order across workers.
  function drain() {
    for (const e of store.events(cursor)) {
      if (!wss.clients.size) {
        cursor = e.id;
        continue;
      }
      if (e.kind === 'ball') {
        const b = store.ball(e.ref),
          m = store.state();
        broadcast({ ...b, ...(m.seq === b.seq ? { match: view(m) } : {}) });
        if (b.overComplete || b.inningsEnd || (b.over === 1 && b.ballInOver === 1))
          broadcast({ type: 'leaderboard', round: b.round, leaderboard: store.standings(b.round) });
      } else if (e.kind === 'chat') broadcast({ type: 'chat', message: store.message(e.ref) });
      else if (e.kind === 'commentary') {
        const b = store.ball(e.ref);
        broadcast({
          type: 'commentary',
          seq: b.seq,
          commentary: b.commentary,
          commentarySource: b.commentarySource,
        });
      } else if (e.kind === 'summary')
        broadcast({ type: 'summary', summaries: store.summaries(store.state().round) });
      cursor = e.id;
    }
  }
  function wake() {
    drain();
    if (publisher?.isReady) publisher.publish(channel, 'update').catch(() => {});
  }
  if (redisUrl) {
    const { createClient } = await import('redis');
    publisher = createClient({ url: redisUrl, disableOfflineQueue: true });
    subscriber = publisher.duplicate();
    for (const c of [publisher, subscriber])
      c.on('error', () => console.warn('Redis unavailable, using event polling.'));
    await Promise.all([publisher.connect(), subscriber.connect()]);
    await subscriber.subscribe(channel, drain);
  }
  const fallback = setInterval(drain, 350);
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  function close() {
    clearInterval(ping);
    clearInterval(fallback);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
    if (subscriber?.isOpen) subscriber.destroy();
    if (publisher?.isOpen) publisher.destroy();
  }
  return { wake, close };
}
