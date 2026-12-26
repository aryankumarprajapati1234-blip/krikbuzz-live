# Build from the repository root. Only the Node port is exposed.
FROM node:24-trixie-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libgomp1 \
    && rm -rf /var/lib/apt/lists/*

FROM base AS runtime
RUN test "$(uname -m)" = x86_64 && mkdir -p /opt/qwen \
    && curl -fSL --retry 3 -o /tmp/llama.tar.gz \
      https://github.com/ggml-org/llama.cpp/releases/download/b13572/llama-b13572-bin-ubuntu-x64.tar.gz \
    && echo "f86fafd1f059342e6fa4e390c18207a338206e1d2af9dbafbc904c6f7f7ca95b  /tmp/llama.tar.gz" | sha256sum -c - \
    && tar --strip-components=1 -xzf /tmp/llama.tar.gz -C /opt/qwen \
    && rm /tmp/llama.tar.gz
RUN curl -fSL --retry 3 -o /opt/qwen/qwen.gguf \
      https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf \
    && echo "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  /opt/qwen/qwen.gguf" | sha256sum -c -

FROM base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && mkdir -p /app/data && chown node:node /app/data
COPY --from=runtime /opt/qwen /opt/qwen
COPY src ./src
COPY public ./public
COPY tests ./tests
COPY deploy/qwen/start.sh ./start.sh
USER node
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/krikbuzz.sqlite
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=6s --start-period=120s --retries=3 \
  CMD curl -fsS --max-time 4 "http://127.0.0.1:${PORT}/api/health" || exit 1
ENTRYPOINT ["/bin/bash", "/app/start.sh"]
