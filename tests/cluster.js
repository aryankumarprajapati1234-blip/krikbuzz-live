import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createClient } from 'redis';
import { running, connect, until } from './helpers.js';

if (process.argv[2] === 'worker') {
  const app = await running({
    auto: true,
    interval: 700,
    file: process.env.TEST_DB,
    redisUrl: process.env.REDIS_URL,
    channel: process.env.TEST_CHANNEL,
  });
  process.on('message', async (msg) => {
    if (msg === 'stop') {
      await app.close();
      process.exit(0);
    }
  });
  process.send(app.url);
} else {
  const url = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
  const dir = mkdtempSync(join(tmpdir(), 'krik-cluster-')),
    channel = 'test:' + randomUUID();
  const spy = createClient({ url, socket: { reconnectStrategy: false } });
  const workers = [],
    fans = [];
  let signals = 0;
  async function start() {
    const worker = fork(new URL(import.meta.url), ['worker'], {
      env: { ...process.env, TEST_DB: join(dir, 'match.sqlite'), TEST_CHANNEL: channel, REDIS_URL: url },
    });
    workers.push(worker);
    const timeout = AbortSignal.timeout(15000);
    const [address] = await once(worker, 'message', { signal: timeout });
    return address;
  }
  const stop = async (worker) => {
    if (worker.exitCode !== null) return;
    const exit = once(worker, 'exit');
    worker.send('stop');
    await exit;
  };
  try {
    await spy.connect();
    await spy.subscribe(channel, () => signals++);
    const a = await start(),
      b = await start();
    for (let i = 0; i < 50; i++) fans.push(connect(i % 2 ? a : b));
    const baseline = Math.max(...(await Promise.all(fans.map((s) => s.ready))));
    await until(() => fans.every((f) => f.received.at(-1)?.seq >= baseline + 5), 7000);
    assert(signals >= 5, 'Expected Redis publication for every delivery');
    const times = [];
    for (const f of fans) {
      const seen = f.received.filter((r) => r.seq > baseline).slice(0, 5);
      assert.deepEqual(
        seen.map((r) => r.seq),
        Array.from({ length: 5 }, (_, i) => baseline + 1 + i),
      );
      for (const r of seen) times.push(r.at - r.stamp);
      for (let i = 1; i < seen.length; i++)
        assert(seen[i].stamp - seen[i - 1].stamp >= 700, 'Duplicate producer');
    }
    assert(Math.max(...times) < 1000, 'Cluster delivery over 1 second');
    console.log(
      'PASS: 2 processes, 50 sockets, 250 ordered deliveries, ' +
        signals +
        ' Redis signals, max ' +
        Math.max(...times) +
        ' ms.',
    );
    await stop(workers[0]);
    const survivor = fans[0];
    const last = survivor.received.at(-1).seq;
    await until(() => survivor.received.at(-1)?.seq >= last + 2, 3500);
    assert.deepEqual(
      survivor.received.slice(-2).map((r) => r.seq),
      [last + 1, last + 2],
    );
    console.log('PASS: remaining process kept producing after the first exited.');
  } finally {
    for (const f of fans) f.socket.terminate();
    await Promise.all(workers.map(stop));
    if (spy.isOpen) spy.destroy();
    rmSync(dir, { recursive: true, force: true });
  }
}
