#!/usr/bin/env bash
# One CPU model and one copy of the API share the loopback network.
set -euo pipefail
export PORT="${PORT:-3000}"
export DB_PATH="${DB_PATH:-/app/data/krikbuzz.sqlite}"
export AI_MODEL=krikbuzz
export AI_URL=http://127.0.0.1:18080/v1/chat/completions
unset AI_KEY REDIS_URL
if [[ "$PORT" == 18080 ]]; then echo "Port 18080 is reserved for Qwen." >&2; exit 1; fi
model_dir="${MODEL_DIR:-/opt/qwen}"
web_pid=""
llm_pid=""
cleanup() {
  trap - EXIT TERM INT
  if [[ -n "$web_pid" ]]; then kill -TERM "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$llm_pid" ]]; then kill -TERM "$llm_pid" 2>/dev/null || true; fi
  wait || true
}
trap cleanup EXIT
trap 'exit 0' TERM INT

"$model_dir/llama-server" -m "$model_dir/qwen.gguf" --alias "$AI_MODEL" \
  --host 127.0.0.1 --port 18080 -c 1536 -np 1 -t 2 -tb 2 -b 128 -ub 64 \
  --no-warmup --no-repack --no-webui > /dev/null &
llm_pid=$!
for ((i=0; i<120; i++)); do
  kill -0 "$llm_pid" 2>/dev/null || { echo "Model process stopped." >&2; exit 1; }
  if curl --fail --silent --max-time 2 http://127.0.0.1:18080/health > /dev/null; then break; fi
  sleep 1
done
if (( i == 120 )); then echo "Model start timed out." >&2; exit 1; fi
if [[ "${1:-}" == "--check" ]]; then
  node tests/provider.js
  exit 0
fi
node src/server.js &
web_pid=$!
# Let the container policy recover both processes together after an unexpected exit.
wait -n "$llm_pid" "$web_pid" || true
echo "A process stopped unexpectedly. Inspect the container logs." >&2
exit 1
