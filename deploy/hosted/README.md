# Krikbuzz Live • public demo

[Open the match](https://krikbuzz-live-aryan.sappytitan8192.chatgpt.site) · [Health](https://krikbuzz-live-aryan.sappytitan8192.chatgpt.site/api/health) · [Match and model metadata](https://krikbuzz-live-aryan.sappytitan8192.chatgpt.site/api/matches/demo)

This folder reproduces the Worker serving the public URL. It has its own client, lockfile, database migration and tests. The top-level Node app remains a separate deployment option with a configurable chat-completions provider and optional Redis. Changes to GitHub do not publish to the live site automatically.

## Reproduce on Windows

Use Node.js 24 or later. From the repository root run the following in PowerShell.

```powershell
Set-Location deploy/hosted
npm.cmd ci
npm.cmd run setup
npm.cmd test
npm.cmd run dev
```

Run setup only once per new local database. Open [the local match](http://127.0.0.1:5173/) in a browser. The local database starts with a new simulation. It has no access to hosted users, scores or chat. The dev server is local. The placeholder DB identifier in `wrangler.json` cannot access production.

On macOS/Linux use `npm` in place of `npm.cmd`. There is no API key or .env requirement for this version. The build creates the model parameters under `.generated` and a single self-contained Worker in `dist/server/index.js`. A managed hosting manifest or database credentials are specific to the deployment and excluded here. For independent hosting use a Worker with WebSocket upgrades and a D1 binding named `DB`. Apply the SQL migration once before the first request.

**Testing accounts.** Open the scorecard and Ask as a guest. To try fan features, create a disposable account with a unique email and a fresh 8–128 character password. Anyone can read posted chat and see leaderboard display names. The public demo has no shared admin credentials. Account creation always assigns fan. The admin route checks the role in D1.

## What runs on this link

- The match data, sessions, chat and picks live in D1. The server stores six simulated T20 games in a fixed order as arrays of outcomes plus the match clock and any admin advances. Each delivery has an immutable position in the sequence. On demand the server reconstructs the selected round. Score updates continue every 2.4 seconds even after all tabs have closed. This design intentionally repeats fixtures and has no permanent row per repeated delivery. See the root Node application for a per-ball SQLite log.
- A WebSocket replays deliveries after the supplied cursor, emits a snapshot and streams new deliveries. Chat and admin advances are polled through D1. The browser can also recover via HTTP when WebSockets fail. Every ball, including a wide or no-ball, advances the cursor. Only legal balls advance the overs display.
- Three small task-specific models train at build time from synthetic examples in `scripts/examples.mjs`. No user conversations enter training. `scripts/train.mjs` fits two softmax classifiers on word and word-pair features and a 20-unit feed-forward next-word model conditioned on the outcome and two prior tokens. The build precomputes its probabilities for legal word sequences. The Worker uses a repeatable per-sequence sample and substitutes player names, team and end-of-over facts from the ball. Only validated cricket sentences can be emitted. There is no external model request on the score path.
- Ask maps supported questions to a fact ID. Intent rules, a vocabulary check, a confidence threshold and the current record restrict which facts can be returned. The answer text and numbers come from the match record. The chat classifier supplements direct abuse rules. The moderation API can still miss slang or flag an innocent message. The small training set limits paraphrase coverage.
- An optional on-device LLM uses the [browser Prompt API](https://developer.chrome.com/docs/ai/prompt-api) when available. The button in Ask appears only on compatible devices. Activation is voluntary and may download a model. It can choose a factual commentary ending, suggest an intent and pre-screen chat. A browser cannot authorize a post or supply a statistic. Missing support or a failed session leaves server inference active.
- There is **no always-on server LLM** at this URL. The embedded models are small. The browser LLM is optional. The Node version supports a separate LLM such as Qwen through llama.cpp. Innings highlights on the Worker are calculated from records. Wicket notifications require an open tab. Offline scorecards show the last saved state.

## Verification on 26 December 2026

The production Worker and an independent clean build from this directory produced the same SHA-256 digest.

```text
ab1594db8c33c3ddac75bd5b94b8e986bc569dac471995c04e79de79ed4d1767
```

- Six Worker test groups passed, including constrained commentary, known and unknown questions, moderation, roles, picks and replay. The browser LLM API uses a test double in automated tests. A compatible physical device is still needed for an actual LLM inference check.
- The public endpoint returned model metadata for 50 recent balls, identical replay text, English and Hinglish answers, refusals for weather and injected scores and a classifier-based HTTP 422 response.
- A remote sample using the repository fan-out test with the test environment's HTTPS proxy checked 50 concurrent connections over five common live deliveries. All 250 arrived with no gaps or duplicates. P95 was 360 ms, maximum 363 ms, maximum fan spread 346 ms and ball interval 2,400 ms. Reconnection returned four missed deliveries and resumed live play. These are measurements of one sample, not a service guarantee.
- To run that test from the main repository directory with its dependencies installed, use `node tests/fanout.js https://krikbuzz-live-aryan.sappytitan8192.chatgpt.site 5`. For a reproducible hash from this directory after building, use `Get-FileHash dist/server/index.js -Algorithm SHA256`. Use LF line endings.

## Walkthrough

For a dropped connection at sequence 105, resume with `/ws?matchId=demo&since=105`. If 108 is current, the first three balls have sequence 106, 107 and 108. Then a snapshot confirms 108 and the next ball is 109. A gap causes the client to reconnect at its last contiguous sequence. A repeated cursor is discarded.

At 100,000 fans, polling D1 per socket and sending full scorecards would put major pressure on the database and outgoing bandwidth. Use one match publisher, shared pub/sub, sharded socket gateways and compact deltas. Persist an ordered event log, keep a short replay cache, bound slow-client queues and test at increasing loads. This deployment has only been tested at 50 connections.
