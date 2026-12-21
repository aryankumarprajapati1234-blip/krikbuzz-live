# Krikbuzz Live | Local test record

Run on 21 December 2026 with Node 24.24.0 and a fresh npm ci installation of source revision 9e9b959. The database was created from the included schema. Tests below were run on loopback. Network and deployment latency will differ.

| Check | Local observation |
| --- | --- |
| Automated checks | 14 passed, 0 failed |
| One process | 50 sockets × 5 deliveries, 250 received with zero missing or duplicate deliveries |
| Delivery latency | 20 ms p95 and 21 ms maximum in the clean run. An earlier development run measured 58 ms maximum. |
| Interval between balls | Maximum 2,467 ms in the five-ball sample |
| Reconnect | Three missed balls in order, followed by the next live ball |
| Long replay | 520 ordered deliveries after the cursor, including a concurrent append |
| Two processes | Redis 6.2.14, 50 sockets across two separate Node processes, 250 ordered deliveries, 16 ms maximum in the clean run |
| Producer recovery | One process exited and the survivor delivered the next two balls in sequence |
| Browser | Desktop plus 320, 390 and 480 px frames. Checked live synchronisation, scorecard, commentary and top-scorer lookup. |
| Inference | Local mock server checked the provider request path, valid and invalid outputs, chat decisions and highlight selection. A stalled response left the feed running. |

The single-process latency test uses an isolated in-memory SQLite database. The two-process test uses a temporary file shared by both processes and a faster 700 ms clock for this test only. The delay measurement starts at the server timestamp before persistence and ends at receipt of each WebSocket message. It excludes UI paint time. Standalone production uses a local file and a 2,400 ms target interval.

No public URL was provisioned. There was no live provider key. Browser speech, actual notification delivery, a full offline browser restart, and the Docker Compose deployment were not exercised. The static asset test checks every URL in the offline cache list. The two-process test uses direct connections without Nginx.

## Clean run output

```text
✔ health, match lookup, input validation, auth roles and revocation (1889.772775ms)
✔ atomic duplicate protection, first wide lock, settlement, leaderboard and WebSocket update (888.843443ms)
✔ rate limit, live chat, blocked abuse, persistent fan, prediction and delivery after restart (555.61061ms)
✔ hundreds of missed balls and a concurrent delivery are replayed in order (230.415543ms)
✔ ask uses stored player totals and refuses unknown, future and injected questions (49.082014ms)
✔ LLM integration uses constrained choices, rejects made-up output, moderates and summarizes (464.668244ms)
✔ a stalled commentary model cannot delay a live ball (32.367714ms)
✔ PWA shell, local fonts, manifest and icons all resolve without authorization (88.980001ms)
✔ bucket edges and adjacent points (1.490545ms)
✔ extras lock the over without advancing legal balls (6.635851ms)
✔ all out, successful chase on an extra, new round and strictly increasing seq (1.959331ms)
✔ 20 overs per side and a tie (14.668135ms)
✔ independent score, wicket, batter and bowler totals reconcile for 2,000 deliveries (111.805407ms)
✔ a free hit carries through a wide and prevents a bowled dismissal (0.536718ms)
ℹ tests 14
ℹ suites 0
ℹ pass 14
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 4776.149043
{
  "test": "loopback",
  "clients": 50,
  "ballsPerClient": 5,
  "deliveries": 250,
  "missing": 0,
  "duplicates": 0,
  "p95ms": 20,
  "maxMs": 21,
  "maxFanSpreadMs": 14,
  "maxIntervalMs": 2467
}
PASS: replayed 3 missed deliveries in order and received the next live delivery.
PASS: 2 processes, 50 sockets, 250 ordered deliveries, 7 Redis signals, max 16 ms.
PASS: remaining process kept producing after the first exited.

```
