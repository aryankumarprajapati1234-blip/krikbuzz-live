# Krikbuzz Live with Qwen on one server

This optional deployment profile is for the existing krikbuzz-live project. Run commands from the repository root. You need an always-on Linux x86-64 host, persistent storage and WebSocket support. A separate hosting account or an authorised college server is required to obtain a public link.

Plan for at least two CPU cores and preferably 4 GB RAM for a first test. Check actual usage under load. The model alone used about 1.2 GiB in one local test with weight repacking disabled. The Docker build fetches about 1.1 GB of model weights and verifies both downloads. Allow extra space for the image, build cache and growing SQLite database. Keep one instance and monitor free disk through the evaluation period.

## Option A • A host that builds a Dockerfile

Connect the public GitHub repository, select main and choose Docker. Use these settings.

| Setting | Value |
| --- | --- |
| Build context | Repository root |
| Dockerfile | deploy/qwen/Dockerfile |
| Start command | Leave empty to use the image entrypoint |
| HTTP port | 3000 or the platform-provided PORT |
| Health path | /api/health |
| Persistent disk | /app/data, writable by the node user (UID 1000) |
| Instances | One, with sleeping disabled |
| HTTPS | Use the host's HTTPS domain for the app and WebSocket traffic |

Do not upload your laptop's .env. The script sets AI_URL and AI_MODEL inside the container. Qwen listens on the container's loopback address on port 18080. Do not publish that port. No external model key is used. If a platform mounts the disk read-only or as root without write permission, have its administrator grant UID 1000 access or select a writable persistent mount and set DB_PATH to a file inside it.

## Option B • An authorised Linux server with Docker Compose

If you have already pushed these deployment files, clone the repo on the server.

```sh
git clone https://github.com/aryankumarprajapati1234-blip/krikbuzz-live.git
cd krikbuzz-live
docker compose -f deploy/qwen/compose.yaml build
docker compose -f deploy/qwen/compose.yaml run --rm live --check
```

The five provider rows should pass. To start the app on the server's loopback port, use the following commands.

```sh
docker compose -f deploy/qwen/compose.yaml up -d
docker compose -f deploy/qwen/compose.yaml logs --tail 30 live
curl -fsS http://127.0.0.1:3000/api/health
```

The first launch takes time. Wait for the server to start before checking health. If the server already has an HTTPS proxy, forward both HTTP and WebSocket upgrades to 127.0.0.1 on port 3000. Set a proxy idle timeout longer than the 20-second heartbeat.

If you control a public domain and ports 80 and 443 are free, you can use the included Caddy configuration instead. Point the hostname at this server and allow inbound TCP 80 and 443. Replace the example value with your actual hostname, without https or a path.

```sh
export SITE_DOMAIN=match.example.org
docker compose -f deploy/qwen/compose.yaml -f deploy/qwen/https.yaml up -d
curl -fsS "https://$SITE_DOMAIN/api/health"
```

Keep the same Compose project name and persistent volume when updating. Avoid deleting volumes. Back up SQLite consistently before any migration. The root compose.yaml is a separate two-process Redis demo.

## Check before submission

1. Use an incognito browser with your laptop's local Node and llama-server processes stopped. Open the public HTTPS root URL, then check /api/health and two consecutive score updates.
2. Test sign-up, sign-in, fan chat and a match question. Check /api/matches/demo for completed balls with commentarySource equal to model. The latest ball can still show a template while inference runs. On slow CPUs, some deliveries can remain on templates. Investigate the rate under sustained traffic before claiming every ball has model commentary.
3. Restart the hosted app and confirm the delivery sequence continues and the same user can still sign in.
4. Run the following from Windows PowerShell in the project directory, using only the address of your deployment. Check time synchronisation on both machines.

```powershell
npm.cmd run load -- https://match.example.org 10
```

Record the actual public results and any limitations in the root README. The application URL is the HTTPS root, without /api/health.

## Verification and AI assistance

OpenAI Codex prepared this optional profile for revision 7b8e521. The startup script was exercised directly on Linux with Node 24 and the specified llama.cpp build and Qwen model. All five model checks passed. A separate run with 50 loopback WebSocket clients delivered 250 messages with zero misses or duplicates. Maximum latency was 25 ms. Reconnect replayed three missed deliveries, and an application restart continued the sequence from 15 to 16. The project test suite passed all 14 tests. Compose and Caddy configuration were validated. The container image build, actual certificate issuance, deployed storage, ongoing model coverage and public load test still require verification.

## References

- [Qwen2.5 1.5B Instruct GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF)
- [llama.cpp b13572](https://github.com/ggml-org/llama.cpp/releases/tag/b13572)
- [Docker volumes](https://docs.docker.com/engine/storage/volumes/)
- [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)
