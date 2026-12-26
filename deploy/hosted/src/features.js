export function words(text) {
  return (
    text
      .toLowerCase()
      .normalize('NFKC')
      .replace(/['’]s\b/g, ' is')
      .replace(/['’]re\b/g, ' are')
      .replace(/\b(\w)\1{2,}/g, '$1$1')
      .match(/[\p{L}\p{M}\p{N}]+/gu) || []
  );
}
export function features(text) {
  const w = words(text);
  return [...new Set([...w, ...w.slice(1).map((t, i) => w[i] + ' ' + t)])];
}
export function softmax(scores) {
  const top = Math.max(...scores);
  const vals = scores.map((s) => Math.exp(s - top)),
    sum = vals.reduce((a, b) => a + b, 0);
  return vals.map((x) => x / sum);
}
export function scores(model, text) {
  const sums = [...model.bias];
  for (const k of features(text)) {
    const row = model.w['$' + k];
    if (row) for (let j = 0; j < row.length; j++) sums[j] += row[j];
  }
  return softmax(sums);
}
