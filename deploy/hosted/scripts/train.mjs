import { questions, chat, calls } from './examples.mjs';
import { features, softmax, scores } from '../src/features.js';
import { mkdir, writeFile } from 'node:fs/promises';
// Deterministic build-time training. Batch order and initial weights use a fixed seed.
let seed = 48271;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const vector = (n, f = () => 0) => Array.from({ length: n }, f);
function shuffle(rows) {
  for (let i = rows.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rows[i], rows[j]] = [rows[j], rows[i]];
  }
}
function classifier(data) {
  const labels = Object.keys(data),
    n = labels.length;
  const rows = labels.flatMap((label, y) => data[label].split('|').map((text) => ({ text, y })));
  const model = { labels, bias: vector(n), w: {} };
  for (const { text } of rows) for (const k of features(text)) model.w['$' + k] ??= vector(n);
  for (let epoch = 0; epoch < 65; epoch++) {
    shuffle(rows);
    for (const { text, y } of rows) {
      const p = scores(model, text),
        keys = features(text);
      const step = 0.35 / (1 + epoch / 40);
      for (let j = 0; j < n; j++) {
        const delta = step * (Number(j === y) - p[j]);
        model.bias[j] += delta * 0.14;
        for (const k of keys) model.w['$' + k][j] = model.w['$' + k][j] * 0.99994 + delta;
      }
    }
  }
  return model;
}
// A small feed-forward language model. The hidden layer sums embeddings for
// outcome and two previous tokens. Backpropagation minimizes next-token loss.
function languageModel() {
  const examples = [],
    vocab = new Set();
  for (const [tag, lines] of Object.entries(calls))
    for (const line of lines) {
      const w = ['<s>', '<s>', ...line.split(' '), '</s>'];
      for (let i = 2; i < w.length; i++) {
        examples.push({ context: [tag, 'p:' + w[i - 2], 'q:' + w[i - 1]], word: w[i] });
        vocab.add(w[i]);
      }
    }
  const words = [...vocab],
    dim = 20,
    emb = {},
    init = () => vector(dim, () => 0.15 * (random() - 0.5));
  const out = words.map(init);
  for (const { context } of examples) for (const key of context) emb[key] ??= init();
  function predict(context) {
    const hidden = vector(dim, (_, k) =>
      Math.tanh(emb[context[0]][k] + emb[context[1]][k] + emb[context[2]][k]),
    );
    const logits = out.map((row) => {
      let s = 0;
      for (let k = 0; k < dim; k++) s += row[k] * hidden[k];
      return s;
    });
    return { hidden, probs: softmax(logits) };
  }
  for (let epoch = 0; epoch < 55; epoch++) {
    shuffle(examples);
    for (const { context, word } of examples) {
      const { hidden, probs } = predict(context);
      const grad = vector(dim),
        step = 0.12 / (1 + epoch / 38);
      for (let j = 0; j < out.length; j++) {
        const diff = step * (Number(words[j] === word) - probs[j]);
        for (let k = 0; k < dim; k++) {
          grad[k] += diff * out[j][k];
          out[j][k] += diff * hidden[k];
        }
      }
      for (const key of context)
        for (let k = 0; k < dim; k++) emb[key][k] += grad[k] * (1 - hidden[k] * hidden[k]);
    }
  }
  // Compile the finite valid prefixes to distributions once. No GPU or
  // network request is needed on the delivery path, even during a replay.
  function compile(tag, lines, a = '<s>', b = '<s>') {
    if (!lines[0].length) return [];
    const next = [...new Set(lines.map((x) => x[0]))];
    const { probs } = predict([tag, 'p:' + a, 'q:' + b]);
    const weights = next.map((w) => probs[words.indexOf(w)] ** 0.7),
      sum = weights.reduce((a, b) => a + b, 0);
    return next.map((w, i) => [
      w,
      weights[i] / sum,
      compile(
        tag,
        lines.filter((x) => x[0] === w).map((x) => x.slice(1)),
        b,
        w,
      ),
    ]);
  }
  return Object.fromEntries(
    Object.entries(calls).map(([tag, lines]) => [
      tag,
      compile(
        tag,
        lines.map((line) => line.split(' ')),
      ),
    ]),
  );
}
const models = { questions: classifier(questions), chat: classifier(chat), language: languageModel() };
await mkdir('.generated', { recursive: true });
await writeFile(
  '.generated/models.json',
  JSON.stringify(models, (_, x) => (typeof x === 'number' ? +x.toFixed(6) : x)),
);
