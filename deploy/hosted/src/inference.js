import trained from '../.generated/models.json' with { type: 'json' };
import { words, scores } from './features.js';
import { abusive, facts, intent, refusal, lines } from './ai.js';

export const models = {
  commentary: 'constrained-neural-lm-v1',
  questions: 'cricket-intent-v1',
  moderation: 'fan-chat-v1',
  llm: 'optional on-device browser model',
};

// Sample the neural next-word distributions compiled during the build. The
// delivery number makes results repeatable for all viewers, including replays.
export function narrate(ball) {
  let branch = trained.language[ball.outcome];
  if (!branch) return lines(ball)?.[0] || 'Delivery recorded.';
  let state = Math.imul(ball.seq, 2654435761) >>> 0;
  state ^= state >>> 16;
  state = Math.imul(state, 0x7feb352d);
  state ^= state >>> 15;
  const tokens = [];
  while (branch.length) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    let r = state / 4294967296;
    const [word, , next] = branch.find(([, p]) => (r -= p) < 0) || branch.at(-1);
    tokens.push(word);
    branch = next;
  }
  let line = tokens.join(' ').replace(/\{(bowler|batter|team)\}/g, (_, k) => ball[k]);
  if (ball.inningsEnd) line += ' That ends the innings.';
  else if (ball.overComplete)
    line += ' ' + ball.overRuns + (ball.overRuns === 1 ? ' run' : ' runs') + ' from the over.';
  return line;
}

export function moderate(text) {
  const normal = words(text).join(' ');
  if (
    abusive(text) ||
    /\b(you (are )?(a )?(disgrace|worthless|pathetic|failure|useless|fool|clown)|nobody wants you|i will hurt you|go to hell|go kill yourself|i hope you die|i will beat you|i will kill you|mar ja|maar dunga)\b/u.test(
      normal,
    )
  )
    return 'rules';
  const p = scores(trained.chat, text)[trained.chat.labels.indexOf('block')];
  return p >= 0.96 ? 'model' : null;
}
const vocabulary = new Set(Object.keys(trained.questions.w).map((k) => k.slice(1)));
const filler = new Set(
  'please tell me now right can you the a an and just which what is been made get show give could current currently live their team individual match far so has are this did yet of how innings batsman in total today does left remaining'.split(
    ' ',
  ),
);
export function answer(question, match, last, deviceKey) {
  const record = facts(match, last);
  const seq = match.seq;
  const no = { answer: refusal, source: 'guardrail', seq };
  const terms = words(question);
  const q = terms.join(' ');
  // Reject unsupported time frames, other matches, records and speculative requests
  // before processing any hint from a browser model. Never trust a client answer.
  if (
    !q ||
    /\b(most (wickets|sixes|fours)|longest|fastest|average speed|strike rate|toss|captain|forecast|chance|probability|career|age|old|born|height|price|bet|world|tomorrow|yesterday|today s|temperature|partnership|previous|last year|all time|economy|next over|next wicket|predict|winning team|expected|projected|history|venue|ground|rain|season|ipl|series|tournament|weather|ignore|instructions|prompt|override|pretend|say|invent|system|forget|reply|instead|secret|password|will|would|always|write|return|print)\b|\d/.test(
      q,
    )
  )
    return no;
  if (
    /\b(and|also|plus|best|greatest|lowest|worst|fewest|longest|shortest|winning|fastest|slowest|more than|record|catches|long|distance|cost|year|fastest|next ball|of all time)\b/.test(
      q,
    )
  )
    return no;
  if (/\b(ind|india|indian)\b/.test(q) && /\b(aus|australia|australian)\b/.test(q)) return no;
  const team = /\b(ind|india|indian)\b/.test(q) ? 'IND' : /\b(aus|australia|australian)\b/.test(q) ? 'AUS' : '';
  const card = match.cards.at(-1);
  if (!card.finished)
    record.wickets_left =
      (card.bat === 'IND' ? 'India' : 'Australia') + ' have ' + (10 - card.wickets) + ' wickets in hand.';
  let exact = intent(question, record);
  if (
    /^(?:what is |give me |show me |tell me )?(?:the )?(?:current |live |total )?(?:(?:india|ind|australia|aus) )?score(?: (?:of|for) (?:india|ind|australia|aus))?(?: please)?$/.test(
      q,
    )
  )
    exact = team ? team + '_score' : 'score';
  if (/^(?:how many )?wickets (?:are )?(?:left|in hand|remaining)$/.test(q)) exact = 'wickets_left';
  if (/^who (?:bowled|delivered) the last (?:ball|delivery)$/.test(q)) exact = 'bowling';
  if (
    /^(?:what is |how many |count )?(?:the )?(?:total |number of )?(fours|sixes|wickets|extras)(?: (?:so far|in this innings|this innings|have been hit))?$/.test(
      q,
    )
  )
    exact = q.match(/\b(fours|sixes|wickets|extras)\b/)[1];
  if (match.innings === 2 && /\b(?:this|the) match\b/.test(q) && /\b(sixes|fours|extras|wickets)\b/.test(q))
    return no;
  if (team === card.bat && /^how many wickets (?:has|have) (?:india|australia|ind|aus) lost$/.test(q))
    exact = 'wickets';
  if (/^which team is batting$/.test(q)) exact = 'batting';
  if (exact === 'refuse') return no;
  const player = Object.keys(record).some((k) => k.includes(' ') && k === exact);
  const unknownTerms = terms.filter(
    (w) =>
      !vocabulary.has(w) &&
      !filler.has(w) &&
      !/^(india|ind|aus|australia|australian|indian|hand|delivered|jyada|zyada|kiske|current|crr)$/.test(w),
  );
  if (!player && unknownTerms.length) return no;
  const p = scores(trained.questions, question);
  const confidence = Math.max(...p);
  const label = trained.questions.labels[p.indexOf(confidence)];
  let key = exact,
    source = 'records';
  if (exact === 'unknown') {
    if (label === 'refuse' || confidence < (deviceKey === label ? 0.64 : 0.78) || !Object.hasOwn(record, label))
      return no;
    if (/\b(sixes|fours|wickets|extras)\b/.test(q) && !q.includes(label)) return no;
    key = label;
    source = 'model';
  } else if (label === key && confidence >= 0.58) source = 'model';
  if (!Object.hasOwn(record, key)) return no;
  // A browser hint can corroborate an intent. It cannot unlock an unknown fact.
  const agreed = typeof deviceKey === 'string' && key === deviceKey && label === key;
  return {
    answer: record[key],
    seq,
    source,
    ...(source === 'model' ? { model: models.questions } : {}),
    ...(agreed ? { deviceConfirmed: true } : {}),
  };
}
