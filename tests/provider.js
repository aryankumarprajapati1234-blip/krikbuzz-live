import { createAI } from '../src/ai.js';
import { deliver, fresh } from '../src/cricket.js';

const ai = createAI();
if (!ai.enabled) {
  console.error('AI is off. Set AI_URL, AI_MODEL and your provider key in .env. See README.md.');
  process.exitCode = 1;
} else {
  const { match, ball } = deliver(fresh(), '4');
  const line = await ai.commentary(ball);
  const answer = await ai.answer('Who is the top scorer?', match, { ...ball, commentary: line });
  const allowed = await ai.moderate('Lovely boundary!');
  const blocked = await ai.moderate('You are a disgrace and nobody here wants you.');
  let end = match;
  for (let i = 0; i < 10; i++) end = deliver(end, 'W').match;
  const summary = await ai.summary(end);
  const results = {
    commentary: !!line,
    topScorer: answer.source === 'model',
    positiveChat: allowed === 'model',
    negativeChat: blocked === 'block',
    highlights: summary.source === 'model',
  };
  console.table(results);
  if (Object.values(results).includes(false)) {
    console.error(
      'At least one provider check failed. Check credentials, quota, model access, JSON support and response time.',
    );
    process.exitCode = 1;
  }
}
