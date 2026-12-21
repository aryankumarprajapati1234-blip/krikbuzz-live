import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fresh, deliver, nextPrediction, points, bucket, rate, overs } from '../src/cricket.js';

test('bucket edges and adjacent points', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 20].map(bucket), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  assert.deepEqual(
    ['0-5', '6-10', '11+'].map((p) => points(p, 11)),
    [0, 3, 10],
  );
  assert.deepEqual(
    ['0-5', '6-10', '11+'].map((p) => points(p, 5)),
    [10, 3, 0],
  );
});
test('extras lock the over without advancing legal balls', () => {
  let m = fresh();
  assert.equal(nextPrediction(m).over, 1);
  m = deliver(m, 'Wd').match;
  assert.equal(nextPrediction(m).over, 2);
  assert.equal(m.cards[0].legalBalls, 0);
  for (const v of ['Nb', '1', '4', '0', 'W', '6', '2']) m = deliver(m, v).match;
  const c = m.cards[0];
  assert.deepEqual(
    [c.runs, c.wickets, c.overs, c.extras, c.runRate, c.thisOver.length, c.striker],
    [15, 1, '1.0', 2, 15, 8, 0],
  );
  assert.equal(nextPrediction(m).over, 2);
  m = deliver(m, 'Nb').match;
  assert.equal(nextPrediction(m).over, 3);
  assert.equal(m.cards[0].overRuns, 1);
  assert.equal(m.cards[0].overs, '1.0');
  assert.equal(rate(27, 15), 10.8);
  assert.equal(overs(15), '2.3');
});
test('all out, successful chase on an extra, new round and strictly increasing seq', () => {
  let m = fresh();
  for (let i = 0; i < 10; i++) m = deliver(m, 'W').match;
  assert.equal(m.cards[0].finished, true);
  assert.deepEqual(nextPrediction(m), { round: 1, innings: 2, over: 1 });
  m = deliver(m, 'Wd').match;
  assert.equal(m.result, 'Australia won by 10 wickets');
  assert.equal(nextPrediction(m), null);
  m = deliver(m, '4').match;
  assert.deepEqual([m.seq, m.round, m.innings, m.cards[0].runs], [12, 2, 1, 4]);
});
test('20 overs per side and a tie', () => {
  let m = fresh();
  for (let i = 0; i < 240; i++) m = deliver(m, '1').match;
  assert.equal(m.result, 'Match tied');
  assert.equal(m.cards[1].overs, '20.0');
});
test('independent score, wicket, batter and bowler totals reconcile for 2,000 deliveries', () => {
  let m = fresh(),
    index = '',
    runs = 0,
    legal = 0,
    wickets = 0;
  const sequence = [
    '0',
    '6',
    '1',
    'Wd',
    '2',
    '0',
    'Nb',
    '1',
    '4',
    'W',
    '0',
    '3',
    '2',
    '0',
    '1',
    'Nb',
    '1',
    '0',
    '1',
  ];
  for (let i = 0; i < 2000; i++) {
    const v = sequence[i % sequence.length];
    const { match, ball } = deliver(m, v);
    m = match;
    if (index !== m.round + '-' + m.innings) {
      index = m.round + '-' + m.innings;
      runs = legal = wickets = 0;
    }
    const c = m.cards.at(-1);
    const extra = v === 'Wd' || v === 'Nb';
    runs += extra ? 1 : Number(v) || 0;
    if (!extra) legal++;
    if (v === 'W') wickets++;
    assert.equal(ball.seq, i + 1);
    assert.equal(c.runs, runs);
    assert.equal(c.wickets, wickets);
    assert.equal(c.legalBalls, legal);
    assert.equal(
      c.batters.reduce((a, b) => a + b.runs, c.extras),
      runs,
    );
    assert.equal(
      c.bowlers.reduce((a, b) => a + b.runs, 0),
      runs,
    );
    assert.equal(
      c.bowlers.reduce((a, b) => a + b.wickets, 0),
      wickets,
    );
    assert.equal(
      c.batters.reduce((a, b) => a + b.balls, 0),
      legal,
    );
    assert.equal(c.runRate, legal ? Number(((runs * 6) / legal).toFixed(2)) : 0);
  }
});
test('a free hit carries through a wide and prevents a bowled dismissal', () => {
  let m = deliver(fresh(), 'Nb').match;
  m = deliver(m, 'Wd').match;
  const free = deliver(m, 'W');
  assert.equal(free.ball.freeHit, true);
  assert.equal(free.ball.wicket, false);
  assert.equal(free.match.cards[0].wickets, 0);
  assert.equal(free.match.cards[0].legalBalls, 1);
  assert.equal(deliver(free.match, 'W').ball.wicket, true);
});
