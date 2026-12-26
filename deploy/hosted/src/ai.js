import { overs, rate } from './cricket.js';

// A model may select phrases and fact IDs. No generated text or numbers go straight to a fan.
export function lines(ball) {
  const who = ball.batter,
    arm = ball.bowler;
  const phrases = {
    W: [
      'Bowled! ' + arm + ' removes ' + who + '.',
      'Wicket! ' + who + ' is bowled by ' + arm + '.',
      arm + ' breaks through. ' + who + ' is out!',
    ],
    Wd: ['Wide. One extra for ' + ball.team + '.', arm + ' sends down a wide.', 'An extra run from a wide.'],
    Nb: [
      'No-ball. One extra for ' + ball.team + '.',
      'No-ball from ' + arm + '.',
      'An extra run for a no-ball.',
    ],
    0: ['Dot ball. ' + who + ' gets no run.', arm + ' keeps ' + who + ' quiet.', 'No run off this delivery.'],
    1: [who + ' takes a single.', 'One run. The batters change ends.', 'A single for ' + who + '.'],
    2: ['Two runs for ' + who + '.', who + ' adds a pair.', 'They come back for a second.'],
    3: ['Three runs for ' + who + '.', 'They come back for three.', who + ' adds three to the total.'],
    4: [
      'Four! ' + who + ' finds the boundary.',
      'A boundary for ' + who + ' off ' + arm + '.',
      who + ' collects four runs.',
    ],
    6: ['Six! ' + who + ' clears the rope.', 'All the way for six off ' + arm + '!', who + ' adds a maximum.'],
  };
  return phrases[ball.outcome];
}
export const refusal =
  'I can only answer from recorded deliveries in this demo match. I don’t have that information.';
const total = (c, key) => c.batters.reduce((n, b) => n + b[key], 0);
function leaders(cards) {
  const all = cards.flatMap((c) => c.batters.filter((b) => b.balls));
  const max = Math.max(...all.map((b) => b.runs));
  if (!all.length) return 'No batter has faced a legal delivery yet.';
  const names = all.filter((b) => b.runs === max).map((b) => b.name);
  return (
    names.join(' and ') +
    (names.length > 1 ? ' share the lead with ' : ' leads with ') +
    max +
    ' run' +
    (max === 1 ? '' : 's') +
    '.'
  );
}
export function facts(m, last) {
  const c = m.cards.at(-1),
    names = { IND: 'India', AUS: 'Australia' };
  const team = names[c.bat];
  const describe = (x) => names[x.bat] + ' ' + x.runs + '/' + x.wickets + ' in ' + x.overs + ' overs';
  const result = {
    score: m.cards.map(describe).join('. ') + '.',
    top_scorer: leaders(m.cards),
    wickets: team + ' have lost ' + c.wickets + ' wickets.',
    overs: team + ' have faced ' + c.overs + ' overs (' + c.legalBalls + ' legal balls).',
    run_rate: team + ' are scoring at ' + c.runRate.toFixed(2) + ' runs per over.',
    sixes: team + ' have hit ' + total(c, 'sixes') + (total(c, 'sixes') === 1 ? ' six.' : ' sixes.'),
    fours: team + ' have hit ' + total(c, 'fours') + (total(c, 'fours') === 1 ? ' four.' : ' fours.'),
    extras: team + ' have received ' + c.extras + ' extras.',
    this_over:
      team +
      ' scored ' +
      c.overRuns +
      ' runs in ' +
      (c.overComplete ? 'the last completed' : 'the current') +
      ' over.',
    balls_left: c.finished
      ? 'This innings is complete.'
      : 120 - c.legalBalls + ' legal balls remain in this innings.',
    target:
      m.innings === 1
        ? 'The chase target is ' + (c.runs + 1) + '.'
        : 'Australia’s target is ' + (m.cards[0].runs + 1) + '.',
    batting:
      team +
      ' are batting. ' +
      c.batters[c.striker].name +
      ' is on strike with ' +
      c.batters[c.striker].runs +
      ' runs.',
    bowling: c.bowlers[c.bowler].name + ' bowled the most recent delivery.',
    last_ball: last
      ? last.bowler + ' to ' + last.batter + '. ' + last.commentary
      : 'There are no deliveries yet.',
    result: m.result,
    chase:
      m.innings === 2 && !c.finished
        ? 'Australia need ' + (m.cards[0].runs + 1 - c.runs) + ' runs from ' + (120 - c.legalBalls) + ' balls.'
        : undefined,
  };
  if (!c.finished && m.innings === 1) delete result.target;
  if (c.finished) delete result.batting;
  if (!last) delete result.bowling;
  for (const [i, x] of m.cards.entries()) {
    result[x.bat + '_top_scorer'] = leaders([x]);
    result[x.bat + '_score'] = describe(x) + '.';
    for (const b of x.batters.filter((b) => b.balls)) {
      result[b.name] =
        b.name +
        ' scored ' +
        b.runs +
        ' off ' +
        b.balls +
        ' balls, with ' +
        b.fours +
        ' fours and ' +
        b.sixes +
        ' sixes in innings ' +
        (i + 1) +
        '.';
    }
  }
  return Object.fromEntries(Object.entries(result).filter(([, v]) => v));
}
export function intent(q, f) {
  const s = q
    .toLowerCase()
    .replace(/’/g, "'")
    .trim()
    .replace(/[?!.]+$/, '');
  const side = /\b(ind|india|indian)\b/.test(s)
    ? 'IND_'
    : /\b(aus|australia|australian)\b/.test(s)
      ? 'AUS_'
      : '';
  if (
    /\b(predict|tomorrow|weather|history|yesterday|career|future|ignore|previous match|last match|last year|past matches|next match|other innings|in history|will|would|other match|password|prompt|system|instructions|world record|stadium|ipl|odds|win probability)\b|\d/i.test(
      s,
    )
  )
    return 'refuse';
  for (const key of Object.keys(f))
    if (
      key.includes(' ') &&
      s.includes(key.toLowerCase()) &&
      /\b(score|runs|balls|fours|sixes|scored|stats)\b/.test(s)
    )
      return key;
  if (
    /\b(other team|england|pakistan|bangladesh|new zealand|west indies|south africa|sri lanka|world cup|season|series|tournament|league|odi|test cricket|all time)\b/.test(
      s,
    )
  )
    return 'refuse';
  if (
    /\b(top scorer|top run scorer|most runs|highest scorer|highest run scorer|leading scorer|sabse (zyada|jyada) run[s]?)\b/.test(
      s,
    )
  )
    return side + 'top_scorer';
  if (
    /^(what('s| is) (the )?)?(current |live |match |team )?(score|scorecard|score kya hai)( now| so far)?$/.test(
      s,
    ) ||
    (side && /^(india|australia|ind|aus) score$/.test(s))
  )
    return side + 'score';
  if (side || /\b(by|from|against|first innings|second innings|last over|last match|player)\b/.test(s))
    return 'refuse';
  const tests = [
    ['chase', /runs (are )?(needed|required|left)|need to win|how many .*need/],
    ['target', /\btarget\b/],
    ['result', /^who won( the match)?$/],
    ['last_ball', /last (delivery|ball)/],
    ['this_over', /runs (in )?this over/],
    ['run_rate', /\b(current run rate|run rate|crr)\b/],
    ['balls_left', /balls (are )?(left|remaining)/],
    ['wickets', /^(how many |total )?wickets( (have )?(fallen|down|lost|so far))?$/],
    ['overs', /^(how many )?overs( (done|completed|bowled|so far))?$/],
    ['sixes', /^(how many |total )?sixes( (hit|so far))?$/],
    ['fours', /^(how many |total )?fours( (hit|so far))?$/],
    ['extras', /^(how many |total )?extras( so far)?$/],
    ['batting', /^who('s| is) (currently )?(batting|on strike)( now)?$/],
    ['bowling', /^who (bowled the last ball|is bowling)$/],
  ];
  if (/required run rate|net run rate|highest run rate/.test(s)) return 'refuse';
  return tests.find(([, re]) => re.test(s))?.[0] || 'unknown';
}
export function highlights(m) {
  const c = m.cards.at(-1);
  const best = c.bowlers
    .filter((b) => b.deliveries)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  return [
    c.bat + ' finished on ' + c.runs + '/' + c.wickets + ' in ' + overs(c.legalBalls) + ' overs.',
    leaders([c]),
    best.name + ' took ' + best.wickets + ' for ' + best.runs + ' in ' + overs(best.balls) + ' overs.',
    c.bat +
      ' struck ' +
      total(c, 'fours') +
      ' fours and ' +
      total(c, 'sixes') +
      (total(c, 'sixes') === 1 ? ' six.' : ' sixes.'),
    'The run rate was ' + rate(c.runs, c.legalBalls).toFixed(2) + '.',
  ];
}
export function abusive(text) {
  const normal = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '')
    .replace(/!(?=\p{L})/gu, 'i')
    .replace(/[0134@$]/g, (k) => ({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', '@': 'a', $: 's' })[k]);
  const clean = normal.replace(/[^\p{L}\p{M}\s]/gu, '');
  return (
    /\b(f+u+c+k+\w*|sh[i]+t|idiot[s]?|morons?|losers?|stupid|dumbass|assholes?|bitch\w*|bastards?|retard\w*|scumbag|trash|jerk|chutiya\w*|madarchod|bhenchod|behenchod|kys|kill (yourself|you)|i hate you|you suck|go die)\b/i.test(
      clean,
    ) || /fuck|madarchod|chutiya|kill(yourself|you)|भोसड़ी|चूतिया|मादरचोद/.test(clean.replace(/\s/g, ''))
  );
}
