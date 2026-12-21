import { createAI } from '../src/ai.js';
import { deliver, fresh } from '../src/cricket.js';

let diagnostics;
const ai = createAI(process.env, (status, ms) => {
  diagnostics = { status, ms };
});
if (!ai.enabled) {
  console.error('AI is off. Check AI_URL and AI_MODEL in your .env file.');
  process.exitCode = 1;
} else {
  const results = {};
  async function check(label, operation) {
    diagnostics = { status: 'Rule or fallback', ms: 0 };
    const pass = await operation();
    const reason =
      !pass && diagnostics.status === 'JSON received'
        ? 'Model decision or format mismatch'
        : diagnostics.status;
    results[label] = { pass, ms: diagnostics.ms, status: reason };
  }
  const { match, ball } = deliver(fresh(), '4');
  let line;
  await check('commentary', async () => {
    line = await ai.commentary(ball);
    return !!line;
  });
  await check('topScorer', async () => {
    const a = await ai.answer('Who is the top scorer?', match, { ...ball, commentary: line });
    return a.source === 'model';
  });
  await check('positiveChat', async () => (await ai.moderate('Lovely boundary!')) === 'model');
  await check(
    'negativeChat',
    async () => (await ai.moderate('You are a disgrace and nobody here wants you.')) === 'block',
  );
  let end = match;
  for (let i = 0; i < 10; i++) end = deliver(end, 'W').match;
  await check('highlights', async () => (await ai.summary(end)).source === 'model');
  console.table(results);
  if (Object.values(results).some((r) => !r.pass)) {
    process.exitCode = 1;
    if (Object.values(results).some((r) => r.status === 'ECONNREFUSED')) {
      console.error(
        'Cannot reach the AI server. Keep llama-server running in a separate terminal, check its port and retry.',
      );
    } else console.error('Check failed rows above. Run the provider check while the website is stopped.');
  }
}
