FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && mkdir -p /app/data && chown node:node /app/data
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
COPY --chown=node:node tests ./tests
USER node
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/krikbuzz.sqlite
EXPOSE 3000
HEALTHCHECK --interval=20s --timeout=4s CMD ["node","-e","fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node","src/server.js"]
