import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createAI } from '../src/ai.js';
import { createApp } from '../src/server.js';

export async function running(options = {}) {
  const app = await createApp({ auto: false, file: ':memory:', ai: createAI({}), redisUrl: '', ...options });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  return { ...app, url: 'http://127.0.0.1:' + app.server.address().port };
}
export async function until(condition, ms = 3000) {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() >= end) throw Error('Timeout waiting for ' + condition);
    await delay(10);
  }
}
export function connect(url, since = 0) {
  const socket = new WebSocket(url.replace(/^http/, 'ws') + '/ws?matchId=demo&since=' + since);
  const events = [],
    received = [];
  socket.on('message', (raw) => {
    const event = JSON.parse(raw);
    events.push(event);
    if (event.type === 'ball') received.push({ seq: event.seq, at: Date.now(), stamp: event.timestamp });
  });
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Timed out connecting to the hub')), 15000);
    socket.on('message', (raw) => {
      const msg = JSON.parse(raw);
      if (msg.type === 'snapshot') {
        clearTimeout(timer);
        resolve(msg.match.seq);
      }
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
  return { socket, events, received, ready };
}
