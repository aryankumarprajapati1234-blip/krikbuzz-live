# Krikbuzz Live

Live T20 match centre for the AccioJob Round 2 build. India and Australia play on a loop with fictional squads. The app serves the UI, API, and WebSocket on one port. All predictions are for leaderboard points only.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the delivery flow, replay sequence, data model and trade-offs.

## Public deployment

[Live Krikbuzz match](https://krikbuzz-live-aryan.sappytitan8192.chatgpt.site) · [Deployed Worker source, local setup and test record](deploy/hosted/README.md)

For the exact public build start in **deploy/hosted**. The Worker uses Cloudflare D1, WebSockets and three compact trained models. A compatible browser can opt into its own LLM. The live server runs without a hosted LLM key. The repository root is the Node + SQLite implementation with optional Redis and Qwen. The two targets share the match contract and use separate stores. The instructions below for Node, Redis and provider keys apply to the root implementation.

| Public sample on 26 Dec 2026 | Result |
| --- | --- |
| 50 concurrent WebSocket clients, 5 live deliveries each | All 250 delivered, maximum 363 ms in this sample |
| Reconnect | Four missed deliveries arrived in order, then live play resumed |
| Ask and moderation | English and Hinglish answers, guardrail refusals and HTTP 422 verified |
| Browser LLM | Optional. Integration tested with a mock. Real device inference still needs confirmation. |

## Node feature status

| Area | Evidence and remaining work |
| --- | --- |
| Accounts, roles, simulation, scorecard, replay, prediction locking and chat | Implemented. Local automated checks passed. |
| WebSocket distribution | Verified locally with 50 clients and separately with two Redis-connected processes on one host. For a separate public Worker measurement see above. |
| AI commentary, answers, moderation and highlights | Model integration tested using a mock provider. Real inference requires configuration, sufficient quota and an end-to-end provider check. |
| Mobile and offline support | Three phone layouts reviewed. App-shell files checked. Offline restart, voice and notification delivery require device testing. |
| Hosted availability | The repository contains deployment configuration. No public runtime is bundled with the source. |

## Test logins

**Guest.** Open the app to view the score and ask questions without credentials.

**Fan.** Select Sign in, then Create an account. Use a unique test address and a fresh password of 8–128 characters. Sign out and sign in again with the same details to verify login. Registration is immediate. There is no shared public password. A fan receives HTTP 403 on the admin simulation route.

**Admin.** For a local test, create a fan account first. The operator can run `npm run promote -- your-email@example.com` on that same local database and sign in again. Public code contains no privileged login.

## AI usage log

| Date | Activity | Scope and verification |
| --- | --- | --- |
| 21 Dec 2026 | Development assistance | OpenAI Codex generated the initial implementation, including the Node server, UI, SQL, WebSocket logic, model integration, tests and deployment files. It ran local tests and browser checks and drafted documentation. The original commits retain the Codex author. |
| 21 Dec 2026 | Submission preparation | Codex prepared the architecture document, test-account instructions, status table and upload guide. It did not publish the app or submit the entry. |
| 26 Dec 2026 | AI-assisted hosting and verification | Codex adapted the app for Workers and D1, prepared synthetic training data and model code, added an opt-in browser model, published the demo, ran tests and drafted documentation. |
| Runtime | Optional chat-completions provider | The application sends simulated delivery facts, questions or chat text for the relevant feature. Automated integration tests used a local mock. Without credentials, the demo uses deterministic fallbacks. |

## Run locally

Install Node.js 24 or later. Clone the repository, open the folder containing `package.json` in VS Code and run these commands in its terminal.

```sh
node --version
npm ci
npm start
```

Open [localhost:3000](http://localhost:3000). If Windows PowerShell blocks `npm.ps1`, use `npm.cmd ci` and `npm.cmd start`. The server creates its SQLite database under `data/`. Ctrl+C stops the server. You can restart without losing the sequence number. The frontend is served by Node, so open the server URL.

- **Watch** the score and recent balls as a guest. Click **Scorecard** for individual totals and **Highlights only** for wickets and boundaries.
- **Sign in → New here? Create an account** to post in chat or pick an over. Sign-up always assigns the fan role. The password needs 8–128 characters.
- **Ask the match** accepts questions such as “Who is the top scorer?”, “What is the current score?”, “How many sixes?” or “What is the run rate?”. The sparkle shortcut on phones jumps to the question box.
- **Install and cache** by loading the site once on localhost or HTTPS. After the service worker installs, the app shell and the last public scorecard work offline. Chat and predictions need the server. The microphone uses the browser’s speech recognition where available. Browser notifications require permission and an open match tab. This build does not send background Web Push to a closed browser.

## Enable a chat-completions model for Node

Without credentials the UI explicitly labels its local mode. It uses templates, stored facts and a basic chat filter. Full AI evaluation needs a working model. The included provider check makes up to five inference requests with synthetic data. The running simulator can make about 25 commentary calls per minute even when nobody is watching. Check quota and costs before enabling a paid service.

1. Copy `.env.example` to `.env`. In Windows PowerShell run `Copy-Item .env.example .env`.
2. For the Groq example, set `AI_KEY` on the server and confirm your account supports `AI_MODEL`. Other compatible servers can use their full chat-completions URL and model ID. Keep all secrets outside Git and browser code.
3. Run `npm run check:ai`. All five rows should be true. Restart `npm start` after changing configuration.
4. Look for the sparkle beside approved commentary, and check `commentarySource` in replay responses. If the provider hits its quota, times out or returns invalid JSON, the existing line stays in the feed. A configured but unreachable moderator returns HTTP 503 for unclassified messages.
5. With a hosted provider, submitted questions, chat text and simulated match facts may be sent to it for inference. Account emails, passwords and tokens stay on the application server or client as appropriate.

See the [Groq API reference](https://console.groq.com/docs/api-reference), [compatibility settings](https://console.groq.com/docs/openai) and [model catalogue](https://console.groq.com/docs/models). The included tests use a local mock and never need a key. Real provider output and quotas need separate verification.

## Test and demonstrate

| Command | What it checks |
| --- | --- |
| `npm test` | Match accounting, HTTP contract, permissions, duplicate picks, scoring, WebSocket ordering, chat limits, restarts, static assets, mock inference and refusal cases. |
| `npm run load` | Starts a temporary server, checks 50 sockets over five live balls, then reconnects one client. Takes roughly 15 seconds. |
| `npm run load -- https://YOUR-HOST 10` | Reads the deployed demo with 50 sockets for ten balls. Use the root URL of your own deployment. Keep clocks synchronized because timestamps originate on the server. |
| `npm run test:cluster` | Starts two isolated Node processes with a shared temporary database. Requires a running Redis at `REDIS_URL` or `redis://127.0.0.1:6379`. The test reads exported environment variables. |
| `npm run check:ai` | Checks real provider commentary, Q&A, two moderation decisions and a three-point summary. Requires provider configuration. |
| `npm run promote -- your-email@example.com` | Promotes an existing user using local database access. Use only for an account you control. Refresh the session display by signing in again. |

Read [the Hinglish walkthrough](docs/Krikbuzz-Walkthrough.md) for the interview and [the measured results](docs/Test-Results.md) for scope and limits.

## Hosting

Use an always-on Node web service with a persistent local volume, HTTPS and WebSocket upgrades. A sleeping service cannot guarantee continuous deliveries. No public instance is included in this archive.

1. Deploy the contents of this directory. Use Node 24+, build command `npm ci` and start command `npm start`. The app listens on `0.0.0.0` and honours the host’s `PORT`. Set the health path to `/api/health`.
2. Mount a writable persistent volume, for example at `/data`. Set `DB_PATH=/data/krikbuzz.sqlite`. Configure the AI variables in the server’s secret settings. Leave `REDIS_URL` empty for one instance.
3. Route both HTTP and `/ws` through the same hostname. Set proxy idle timeout above the 20-second heartbeat. For Docker, build with `docker build -t krikbuzz .` and run `docker run --rm -p 3000:3000 -v krikbuzz-data:/app/data krikbuzz`. Supply provider settings at runtime if enabled.
4. Check the health response, then run the 50-client test against your own HTTPS URL. Verify sign-up and chat from two browser sessions. Restart the service and ensure the delivery sequence continues.
5. Keep `.env`, `data` and personal information out of your submission. Share only the intended live URL and source repository.

### Optional two-process demo

`docker compose up --build` starts Redis, Nginx and two Node instances on one machine at port 3000. Stop a standalone server on that port first. Both processes must share the same local SQLite directory and Redis channel. A database write lock and persisted next-due time let either process produce the next ball. Pub/sub wakes the other process. The database event log and a 350 ms poll cover lost wake-ups. A process with a configured Redis URL needs an initial Redis connection.

This demonstrates two workers on a single host. SQLite WAL requires a local shared filesystem. Independent hosts need a shared database with transactional locking and an ordered event stream. The simulator stores every ball indefinitely, so allocate storage and plan archival. For larger traffic, limit chat fan-out, shard sockets across processes, bound per-client queues, and send score deltas instead of full cards on every delivery.

## API reference

Public read routes and Q&A accept guests. Send `Content-Type: application/json` on writes. Protected requests require `Authorization: Bearer TOKEN`. All paths below are relative to the same host. The one supported match ID is `demo`.

| Route | Request and response |
| --- | --- |
| `GET /api/health` | `{"status":"ok"}` |
| `POST /api/auth/signup` | `{email,password,name}` → 201 with `{token,user}` |
| `POST /api/auth/login` | `{email,password}` → 200 with `{token,user}` |
| `GET /api/auth/me`, `POST /api/auth/logout` | Read current account or revoke this session. |
| `GET /api/matches` | `{matches:[…]}` including score, sequence and `nextPrediction`. |
| `GET /api/matches/demo` | Match, newest 50 balls, chat, leaderboard, summaries and AI configuration flag. |
| `GET /api/matches/demo/balls?since=16` | `{balls:[…]}` with every stored delivery after 16 in ascending order. |
| `WS /ws?matchId=demo&since=16` | Ordered missed `ball` events, a `snapshot`, then live events. Also sends `commentary`, `chat`, `leaderboard` and `summary`. Process ball sequences only for `type === "ball"`. |
| `POST /api/matches/demo/predictions` | Authenticated. Send `{innings,over,bucket}`. Optional `round` protects against requests delayed across match resets. Use `nextPrediction` and a string bucket of `0-5`, `6-10` or `11+`. |
| `GET /api/matches/demo/predictions` | Authenticated fan’s picks for this round. |
| `GET /api/matches/demo/leaderboard` | `{leaderboard:[…]}` ordered by points, exact picks, then user ID. |
| `POST /api/matches/demo/chat` | Authenticated. `{text}`, up to 280 characters. HTTP 422 for abuse, 429 for more than five accepted messages per rolling ten seconds. |
| `GET /api/matches/demo/chat` | Latest 60 accepted messages in chronological order. |
| `POST /api/matches/demo/ask` | `{question}` → `{answer,source,seq}` with a delivery watermark. |
| `POST /api/matches/demo/simulate` | Admin only. Advances one random delivery. No client-controlled outcome. |

Auth uses salted scrypt password hashes and randomly generated opaque tokens. Only a digest of the token is persisted. Sessions expire in seven days. The current role is read from the database on protected requests. The UI stores its bearer token locally, so deploy on a dedicated origin and sign out on shared computers.

## Rules and code map

- Innings and prediction overs are one-based. At `3.2`, the current over is 4. The next open prediction is over 5. At `4.0`, over 5 is still open until its first delivery, even if that delivery is a wide.
- `seq` counts every delivery across innings, restarts and rounds. `round` changes after each match. Predictions and leaderboard totals are scoped to that round.
- A wide or no-ball adds one extra without advancing legal balls. A no-ball sets a free hit. Only bowled wickets are simulated. Byes, run-outs, rain rules and super overs are outside this simulation. The second innings stops on a successful chase, ten wickets or 120 legal deliveries.
- An exact prediction earns 10 points, an adjacent range 3 and the opposite range 0. A shortened final over settles on actual runs. An over that never starts is void. The leaderboard resets when a new round begins.
- `src/cricket.js` owns the rules. `src/store.js` and `src/schema.sql` persist state. `src/hub.js` handles replay and distribution. `src/auth.js` and `src/server.js` handle authentication and HTTP. `src/ai.js` builds the restricted model inputs and validates outputs. `public/` contains the responsive browser client and service worker.
- The fonts are served locally from Fontsource dependencies. The SVG icons are provided under the included Lucide license.
