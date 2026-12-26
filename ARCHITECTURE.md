# Krikbuzz Live architecture

The demo follows one match, `demo`, through successive T20 games. Each game gets a new `round`. The delivery cursor `seq` keeps increasing across innings, rounds and restarts.

## Public Worker deployment

[Source and reproduction](deploy/hosted/README.md) · [Public demo](https://krikbuzz-live-aryan.sappytitan8192.chatgpt.site)

```mermaid
flowchart TD
  Client["Fan browser"] -->|Bearer or guest| API["Worker API"]
  Client -->|Last sequence| Stream["WebSocket session"]
  API --> DB[("D1")]
  Stream -->|Read clock and chat| DB
  DB --> Ledger["Reconstruct round from outcomes and clock"]
  Ledger --> Stats["Scorecard and verified facts"]
  Stats --> API
  Ledger --> Words["Constrained cricket language model"]
  Words --> Stream
  Stream -->|Replay, snapshot, live| Client
  API --> Classify["Intent and abuse classifiers"]
  Client -.-> Local["Optional device LLM"]
```

The Worker reads a persisted epoch, six ordered arrays of match outcomes and admin clock changes. It maps the absolute sequence to a game and delivery offset. Every site visitor sees the same sequence. `clock` records outcomes once per fixture. The Worker derives repeated rounds rather than writing a row on every tick. `fans` contains salted PBKDF2 verifiers and roles. `sessions` contains token digests and expiry times. `picks` has a unique (fan, round, innings, over) key. `messages` is indexed by fan and time. See the [D1 schema](deploy/hosted/drizzle/0000_krikbuzz.sql).

The next over is checked against the current round and its first delivery deadline in the insert. Scoring is computed from the completed over totals when the board is read. The server checks chat limits in a conditional insert. A browser hint cannot override a refused question or a moderation rejection. All displayed numbers come from the reconstructed match. The Worker uses small models with a finite vocabulary. It cannot answer arbitrary questions. Its main scale costs are per-connection polling and repeated full snapshots.

## Node and SQLite delivery path

```mermaid
flowchart TD
  Timer["Simulator clock"] --> Engine["Cricket rules"]
  Engine --> Store["SQLite transaction"]
  API["Express API"] --> Store
  Store --> Log["Committed event log"]
  Log --> Hub["WebSocket hub"]
  Log --> Redis["Optional Redis wake-up"]
  Redis --> Peer["Second hub"]
  Peer --> Log
  Hub --> Fan["Browser"]
  Fan --> API
  Engine -.-> AI["Commentary after commit"]
  AI --> Store
```

A process checks the next delivery time every 80 ms. Under `BEGIN IMMEDIATE` it checks the due time again, applies the rules and writes the ball, the match snapshot, any settled predictions, the next due time and the event record together. The clock targets 2,400 ms between deliveries. An authenticated administrator can advance one additional delivery.

After the commit, the local hub emits the update. Other processes receive a Redis wake-up and read the shared event log in order. Each hub also checks the log every 350 ms to recover missed signals. The initial Redis connection is required only when Redis is configured.

## Reconnect

```mermaid
sequenceDiagram
  participant F as Fan
  participant H as Hub
  participant D as SQLite
  F->>H: Connect with matchId demo and since 78
  H->>D: Read deliveries after 78 in order
  D-->>H: Return 79 through 83
  H-->>F: Replay 79 through 83
  H->>D: Check latest committed sequence
  D-->>H: Delivery 84 also arrived
  H-->>F: Replay 84 and send snapshot
  H-->>F: Deliver live ball 85
```

The hub skips live ball dispatch to a replaying socket. It sends pages of up to 128 deliveries, checks for newer commits, then switches the socket to live mode synchronously. The client ignores duplicate sequences and reconnects on gaps. The durable replay endpoint also returns all balls after the requested cursor. The UI keeps a bounded recent feed and the latest public scorecard for offline use.

## Stored data

| Table | Key | Purpose |
| --- | --- | --- |
| `users` | `id`, unique `email` | Name, salted password hash and role. |
| `sessions` | `hash` | Opaque token digest, associated user and expiry. |
| `matches` | `id` | Current JSON scorecard state and time of the next delivery. |
| `balls` | `seq` | Immutable delivery measurements plus replaceable commentary and its source. |
| `predictions` | `match, round, innings, over, user` | A single pick with the settled bucket and points. |
| `chat` | `id` | Accepted message, author, match, moderation path and timestamp. |
| `summaries` | `match, round, innings` | Three stored highlights and their source. |
| `events` | `id` | Ordered event kind and reference used to wake connected clients. |

The schema in [src/schema.sql](src/schema.sql) is authoritative. SQLite WAL keeps the database local. The two-process setup shares one physical database on a single host.

## Consistency and AI

- A wide or no-ball starts an over for prediction locking. Only legal balls advance the over count. A composite primary key prevents duplicate picks. The write transaction checks the open window before insertion.
- Each ball gets an immediate factual line. An asynchronous model call can combine verified phrases from that ball. The server rejects any line outside the allowed combinations. The later commentary update retains the original sequence.
- The Q&A service computes facts from the stored snapshot. The model selects a fact key. The application returns the matching server-generated answer or a refusal. Ambiguous wording may still lead to selection of the wrong fact.
- Blocked chat returns HTTP 422. With AI enabled, an unavailable moderator returns 503. The rolling ten-second limit is checked again inside the insertion transaction to avoid simultaneous submissions exceeding five accepted messages.

## Trade-offs

A single Node deployment and SQLite keep setup small. Synchronous database access can block the event loop under heavy writes. Full scorecards simplify clients but consume bandwidth. Many simultaneous fans would require smaller updates, sharded socket gateways, a shared transactional database, durable message distribution and bounded replay queues. The current load test covers 50 sockets. See [measured results](docs/Test-Results.md).

Retain the SQLite directory on a persistent volume across restarts. The delivery table grows continuously. Monitor disk space, provider limits and latency. A sleeping process interrupts the simulator.
