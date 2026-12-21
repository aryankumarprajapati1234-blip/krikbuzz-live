import assert from 'node:assert/strict';
import { running, connect, until } from './helpers.js';

const local = process.argv[2] ? null : await running({ auto: true });
const url = (local?.url || process.argv[2]).replace(/\/$/, '');
const sample = Number(process.argv[3] || 5);
const sockets = [];
try {
  assert(Number.isInteger(sample) && sample > 0);
  const { match } = await (await fetch(url + '/api/matches/demo')).json();
  for (let i = 0; i < 50; i++) sockets.push(connect(url, match.seq));
  const baseline = Math.max(...(await Promise.all(sockets.map((s) => s.ready))));
  await until(
    () => sockets.every((s) => s.received.some((b) => b.seq >= baseline + sample)),
    sample * 3500 + 3000,
  );
  const expected = Array.from({ length: sample }, (_, i) => baseline + i + 1);
  const delays = [];
  for (const client of sockets) {
    const seen = client.received.filter((b) => b.seq > baseline && b.seq <= baseline + sample);
    assert.deepEqual(
      seen.map((b) => b.seq),
      expected,
    );
    for (const b of seen) delays.push(b.at - b.stamp);
  }
  const spreads = expected.map((seq) => {
    const times = sockets.map((s) => s.received.find((b) => b.seq === seq).at);
    return Math.max(...times) - Math.min(...times);
  });
  const stamps = expected.map((seq) => sockets[0].received.find((b) => b.seq === seq).stamp);
  const gaps = stamps.slice(1).map((t, i) => t - stamps[i]);
  delays.sort((a, b) => a - b);
  console.log(
    JSON.stringify(
      {
        test: local ? 'loopback' : 'remote',
        clients: 50,
        ballsPerClient: sample,
        deliveries: delays.length,
        missing: 0,
        duplicates: 0,
        p95ms: delays[Math.ceil(delays.length * 0.95) - 1],
        maxMs: delays.at(-1),
        maxFanSpreadMs: Math.max(...spreads),
        maxIntervalMs: Math.max(0, ...gaps),
      },
      null,
      2,
    ),
  );
  assert(Math.max(0, ...gaps) <= 3000, 'Simulator took over three seconds');
  assert(
    delays[0] >= 0 && delays.at(-1) < 1000,
    'Latency outside target. Check clock synchronization for remote tests.',
  );
  const last = baseline + sample;
  const from = Math.max(0, last - 3);
  sockets.pop().socket.terminate();
  const resumed = connect(url, from);
  sockets.push(resumed);
  const watermark = await resumed.ready;
  await until(() => resumed.received.some((b) => b.seq > watermark), 5000);
  assert.deepEqual(
    resumed.received.map((b) => b.seq),
    Array.from({ length: resumed.received.at(-1).seq - from }, (_, i) => i + from + 1),
  );
  console.log(
    'PASS: replayed ' +
      (watermark - from) +
      ' missed deliveries in order and received the next live delivery.',
  );
} finally {
  for (const client of sockets) client.socket.terminate();
  if (local) await local.close();
}
