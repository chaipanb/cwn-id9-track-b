# StormEye B13 integration and smoke report

Date: 2026-12-21 (Asia/Bangkok)

## Changes included

- Added the Next.js 15 production scaffold (`package.json`, `tsconfig.json`, `next.config.ts`, `Dockerfile`) and enabled standalone output.
- Added `web/instrumentation.ts`; it runs DB migrate/seed before starting the Outbox Dispatcher, avoiding startup races against an empty database.
- Added the deterministic mock API in `mock-ai.py`, shared by both mock replicas. It returns `500` for `poison` and for `fail2` on attempts 1–2; attempt 3 succeeds.
- Updated Compose NGINX to authenticate with the local mock key, log upstream addresses, and retry transport failures. HTTP 500 remains visible to the dispatcher so dispatcher retry counts stay correct.
- Added the Playwright package/config, fixed absolute fixture handling, and made G10 wait until its submitted items finish before reading the report.

## Results

| Check | Result |
|---|---|
| Next.js Docker build | Passed (`next build`, standalone image built) |
| PostgreSQL + web + NGINX + both mock replicas | Started and healthy in isolated B13 Compose project |
| Health endpoint | `GET http://127.0.0.1:3431/api/health` → HTTP 200, `{"status":"ok"}` |
| Unit tests | `node --test web/tests/rules.test.ts` → 85 passed, 0 failed |
| Playwright | `tc.spec.js` → 36 passed, 0 failed (includes R1–R4 boundaries, batch-summary, G1–G12) |
| Retry/poison | `fail2` succeeded on attempt 3; `poison` ended ERROR on attempt 3 |
| Failover | Stopped `mock-ai-1`; a newly submitted item completed `OK` through surviving `mock-ai-0` (`8001`); replica was restarted afterward |
| NGINX access log | `logs/nginx_access.log` contains responses from both `:8001` and `:8002` |
| Browser evidence | 36 GIF files generated under `evidence/gif/` |

## Port constraint

The host's standard ports 3430 and 8080 were already allocated by a separate Compose project (`hw9a-sitegate`). I left that project untouched. The B13 stack was built and run with an isolated project name and temporary port override: web `3431:3430`, NGINX `8081:8080`. Thus the service checks above passed on the isolated ports; the exact host mapping `127.0.0.1:3430` could not be validated in this shared environment. The default mappings remain 3430/8080 in `docker-compose.yml` for an available host.

Reproduce the isolated run from this directory with:

```sh
docker compose -f docker-compose.yml -f compose.smoke.override.yml -p stormeye-hw9b up -d --build
cd test
BASE_URL=http://127.0.0.1:3431 npm run e2e
cd ..
BASE_URL=http://127.0.0.1:3431 node test/failover-smoke.cjs
```

The local Compose credentials are test-only defaults; no real secrets are included.
