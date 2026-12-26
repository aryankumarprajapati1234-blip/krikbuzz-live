export const BUCKETS = ['0-5', '6-10', '11+'];
export const SQUADS = {
  IND: [
    'Aarav Sharma',
    'Vihaan Gill',
    'Ishaan Rao',
    'Arjun Mehta',
    'Dev Patel',
    'Rohan Nair',
    'Karan Das',
    'Kabir Singh',
    'Yash Malik',
    'Aman Khan',
    'Ravi Yadav',
  ],
  AUS: [
    'Jack Harper',
    'Noah Ward',
    'Ethan Reid',
    'Liam Wilson',
    'Max Taylor',
    'Oliver Gray',
    'Finn Scott',
    'Ryan Cole',
    'Ben Morris',
    'Luke Bell',
    'Josh King',
  ],
};
export const OVERS = 20;
export const bucket = (runs) => BUCKETS[runs < 6 ? 0 : runs <= 10 ? 1 : 2];
export const points = (pick, runs) =>
  [10, 3, 0][Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(bucket(runs)))];
export const overs = (balls) => Math.floor(balls / 6) + '.' + (balls % 6);
export const rate = (runs, balls) => (balls ? Number(((6 * runs) / balls).toFixed(2)) : 0);
export function fresh(round = 1, seq = 0) {
  return { id: 'demo', title: 'India vs Australia', format: 'T20', round, seq, innings: 1, cards: [card(1)] };
}
function card(innings) {
  const [bat, bowl] = innings === 1 ? ['IND', 'AUS'] : ['AUS', 'IND'];
  return {
    bat,
    bowl,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    freeHit: false,
    overs: '0.0',
    runRate: 0,
    striker: 0,
    nonStriker: 1,
    bowler: 0,
    overRuns: 0,
    thisOver: [],
    finished: false,
    batters: SQUADS[bat].map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false })),
    bowlers: SQUADS[bowl]
      .slice(-5)
      .reverse()
      .map((name) => ({ name, runs: 0, balls: 0, wickets: 0, deliveries: 0 })),
  };
}
export function nextPrediction(m) {
  const c = m.cards.at(-1);
  // A wide or no-ball also locks an over, even with no legal ball yet.
  const started = c.thisOver.length > 0 && !c.overComplete;
  const over = Math.floor(c.legalBalls / 6) + (started ? 2 : 1);
  if (!c.finished && over <= OVERS) return { round: m.round, innings: m.innings, over };
  if (m.innings === 1) return { round: m.round, innings: 2, over: 1 };
  return null;
}
export function draw(random = Math.random) {
  const r = random();
  return r < 0.025
    ? 'Wd'
    : r < 0.04
      ? 'Nb'
      : r < 0.087
        ? 'W'
        : r < 0.39
          ? '0'
          : r < 0.73
            ? '1'
            : r < 0.827
              ? '2'
              : r < 0.834
                ? '3'
                : r < 0.95
                  ? '4'
                  : '6';
}
export function deliver(previous, outcome = draw(), time = Date.now(), clone = true) {
  let m = clone ? structuredClone(previous) : previous;
  if (m.cards.at(-1).finished) {
    if (m.innings === 2) m = fresh(m.round + 1, m.seq);
    else {
      m.innings = 2;
      m.cards.push(card(2));
    }
  }
  const c = m.cards.at(-1);
  if (c.overComplete) {
    c.thisOver = [];
    c.overRuns = 0;
  }
  const over = Math.floor(c.legalBalls / 6) + 1;
  c.bowler = (over - 1) % 5;
  const striker = c.batters[c.striker],
    bowler = c.bowlers[c.bowler];
  // Only bowled dismissals are simulated. A free hit survives an illegal delivery.
  const freeHit = Boolean(c.freeHit);
  if (freeHit && outcome === 'W') outcome = '0';
  const legal = !['Wd', 'Nb'].includes(outcome),
    wicket = outcome === 'W';
  c.freeHit = outcome === 'Nb' || (freeHit && !legal);
  const batRuns = legal && !wicket ? Number(outcome) : 0;
  const runs = legal ? batRuns : 1;
  const label = over - 1 + '.' + ((c.legalBalls % 6) + 1);
  const swap = () => {
    [c.striker, c.nonStriker] = [c.nonStriker, c.striker];
  };
  c.runs += runs;
  c.overRuns += runs;
  c.thisOver.push(outcome);
  bowler.runs += runs;
  bowler.deliveries++;
  if (legal) {
    c.legalBalls++;
    bowler.balls++;
    striker.balls++;
    striker.runs += batRuns;
    if (batRuns === 4) striker.fours++;
    if (batRuns === 6) striker.sixes++;
    if (wicket) {
      c.wickets++;
      bowler.wickets++;
      striker.out = true;
      if (c.wickets < 10) c.striker = c.wickets + 1;
    } else if (batRuns % 2) swap();
  } else c.extras++;
  c.overs = overs(c.legalBalls);
  c.runRate = rate(c.runs, c.legalBalls);
  c.overComplete = legal && c.legalBalls % 6 === 0;
  const target = m.innings === 2 ? m.cards[0].runs + 1 : null;
  c.finished = c.wickets === 10 || c.legalBalls === OVERS * 6 || (target !== null && c.runs >= target);
  if (c.overComplete && !c.finished) swap();
  if (c.finished && target !== null) {
    const margin = target - 1 - c.runs;
    m.result =
      margin === 0
        ? 'Match tied'
        : margin > 0
          ? 'India won by ' + margin + ' run' + (margin === 1 ? '' : 's')
          : 'Australia won by ' + (10 - c.wickets) + ' wicket' + (c.wickets === 9 ? '' : 's');
  }
  m.seq++;
  m.updatedAt = time;
  const ball = {
    type: 'ball',
    matchId: m.id,
    seq: m.seq,
    round: m.round,
    innings: m.innings,
    over,
    ballInOver: c.thisOver.length,
    freeHit,
    label,
    outcome,
    legal,
    runs,
    batRuns,
    wicket,
    team: c.bat,
    batter: striker.name,
    bowler: bowler.name,
    overRuns: c.overRuns,
    overComplete: c.overComplete,
    inningsEnd: c.finished,
    score: { runs: c.runs, wickets: c.wickets, legalBalls: c.legalBalls, overs: c.overs, runRate: c.runRate },
    timestamp: time,
  };
  return { match: m, ball };
}
export const view = (m) => {
  const c = m.cards.at(-1);
  return {
    ...m,
    runs: c.runs,
    wickets: c.wickets,
    overs: c.overs,
    runRate: c.runRate,
    legalBalls: c.legalBalls,
    over: Math.floor(c.legalBalls / 6) + (c.overComplete ? 0 : 1),
    nextPrediction: nextPrediction(m),
  };
};
