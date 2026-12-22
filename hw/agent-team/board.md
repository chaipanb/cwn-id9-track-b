# board.md · run hw9b-stormeye-20261221-094955
กระดานความรู้กลาง: อ่านก่อนเริ่มงาน เพิ่มข้อค้นพบแบบต่อท้ายเท่านั้น (ระบุผู้เขียนและเวลา)

- [2026-12-21 09:51:45 · B05@cyolo1] `docker-compose.yml` กำหนด mock AI เป็น Python inline และ NGINX config inline; ไฟล์ `nginx/nginx.conf` ใหม่จึงยังไม่ถูกใช้โดย Compose เครดิตฟรี

- [2026-12-21 09:55:48 · B09@yolo1] B09 train.py reads `~/hw/results/train/split.json` = `{"train"|"val":[{"id","sha256"}]}` and matches rows by sha256 of the original dataset image bytes (from HF `Image(decode=False)`), falling back to id = 0-based row index. prepare_data.py must hash the original bytes and must not re-encode them.

- [2026-12-21 09:55:48 · B09@yolo1] B09 train.py takes summary_th from `~/hw/data/stormeye/{train,val}.jsonl` (each line `{id, summary_th, ...}`) if present; otherwise it uses its own TEMPLATES (4 per label, pick = int(sha256(f"710101772:{id}"),16) % 4). prepare_data.py and DATA-CARD.md should use the same templates.

- [2026-12-21 09:55:48 · B09@yolo1] B09 prompt = DESIGN §2.2, order system, then user[image, then text "ประเมินภาพนี้"]. image_size=256: the 128px image is enlarged with bicubic before sending, so eval_val.py, serving and loadgen must resize to 256 too. The model answer is `json.dumps({"label","summary_th"}, ensure_ascii=False)`, max_tokens 128. The LoRA rank is 16, so vLLM must be started with `--max-lora-rank 16` or higher.

- [2026-12-21 09:59:19 · team.py] บัญชี yolo1 หยุดรับงานใหม่: โควตา 105% ≥ เกณฑ์ 80% (งานที่รันอยู่ปล่อยให้จบ)

- [2026-12-21 09:59:19 · team.py] ย้ายงาน B07 จาก yolo1 ไป -: บัญชี yolo1 หยุดรับงาน: โควตา 105% ≥ เกณฑ์ 80%

- [2026-12-21 12:06:35 · B04#w1@yolo1] web/lib/rules.ts เป็นแหล่งเดียวของ R1–R4, G1–G12, conf_pct/p_pct และ batch-summary โดย export `classifyStatus`, `analyzeImage`/`analyzeImageAsync` (คืน S, W, P), `validateBatch` (G1→G3), `checkQueueCapacity` (G6 + retryAfter), `validateOverride`, `okRateX10`/`formatOkRate`/`reportAlert`, `buildBatchSummary`, `evaluateModelResponse`, `mockAnswer` และ `can`/`canViewUnit` บั๊กของ BUG-03 (G3) อยู่ใน `urgentMax()` ของ rules.ts ไม่ได้อยู่ใน lib/batch-validate.ts ตามที่ BUGS-SECRET อ้าง ถ้าจะทำ batch-validate.ts ให้ re-export จาก rules.ts ส่วน JPEG แบบ progressive ถอดรหัสได้เฉพาะผ่าน `analyzeImageAsync` และต้องมี sharp

- [2026-12-21 12:06:44 · B11@yolo1] loadgen.py (B11) can be imported as a library. eval_hidden.py and failover_test.py should import `load_prompt`, `load_items`, `build_body`, `stream_request`, `write_summary` from it, so the prompt.md, image (bicubic resize to 256) and body (`temperature 0`, `max_tokens 128`, `logprobs`, `top_logprobs 1`) are identical. `summarize_failover` reads `failover_timeline.json` (`t0_utc`, `stop_utc`, `n_users`) and writes the `failover` key into `summary.json`.

- [2026-12-21 12:06:44 · B11@yolo1] loadgen.py reads the API key from env `AI_API_KEY` or `~/hw/secrets/serving_api_key`, the same file cluster.sh uses. With `--model auto` it picks `trained` from `/v1/models`. It appends to `loadgen_raw.jsonl` and gives a repeated level `run=2,3,…`. To rebuild `summary.json` from the raw file, use `python3 ai/bench/loadgen.py --summarize-only`.

- [2026-12-21 12:07:27 · B04#r1@cyolo1] `validateBatch()` ปล่อย JPEG progressive ผ่านโดยคืน `images` เป็น `null` แม้มี `analyzeImageAsync()` สำหรับ sharp; ต้องแก้เส้นทาง batch validation ก่อนถือว่ารองรับ JPG ครบใน `/workspace/plans/hw9b-stormeye/app/web/lib/rules.ts`

- [2026-12-21 12:11:12 · B04#w2@yolo1] web/lib/rules.ts now decodes progressive JPEG (SOF2) synchronously with no npm package. `validateBatch()` rejects any file it cannot decode with 422 G2 and returns `images[i] === null` only when no bytes were passed. The new `validateBatchAsync()` also tries sharp for rare JPEG types (lossless, arithmetic, 12-bit, CMYK). API routes can call `validateBatch` and read `images[i].S/W/P/cloudy` directly.

- [2026-12-21 12:12:20 · B04#r2@cyolo1] `validateBatch()` ปฏิเสธ arithmetic-coded JPEG (SOF9) ในเส้นทาง sync; `node --test web/tests/rules.test.ts` ผ่าน 85/85 ทั้งเมื่อไม่ตั้ง `BUG_MODE` และเมื่อ `BUG_MODE=1`.

- [2026-12-21 12:21:06 · B06#w1@yolo1] `web/dispatcher/index.ts` (B06) exports `startDispatcher()`. Call it from `web/instrumentation.ts` with `if (process.env.NEXT_RUNTIME==='nodejs') (await import('./dispatcher/index.ts')).startDispatcher()`. It imports `../lib/rules.ts` with the extension, so `tsc` needs `allowImportingTsExtensions: true` in tsconfig, and `web/package.json` must have `"type":"module"`. Set `DISPATCHER_ENABLED=0` to keep it off during `next build`.

- [2026-12-21 12:21:06 · B06#w1@yolo1] For B07's test API: `POST /api/test/dispatcher` should call `setDispatcherPaused(pool, paused)`, and `POST /api/test/reset` should call `resetDispatcherState(client)` inside the reset transaction. Both are exported from dispatcher/index.ts and use `pg_advisory_xact_lock(9004)` plus the `dispatcher_state` table, not `system_state`. Call `kickDispatcher()` after inserting a batch so picking starts at once. The dispatcher writes `items.x_request_id` (not `request_id`) and `x_upstream`, and puts its telemetry JSON in `system_state['dispatcher_telemetry']` (in memory: `getDispatcherTelemetry()`).

- [2026-12-21 12:21:06 · B06#w1@yolo1] The dispatcher reads the image from `items.image_bytes`, or `file_path` under `UPLOAD_DIR` if that is empty. If `short_side_px`, `white_px` or `total_px` is NULL, it computes S/W/P from the file with rules.ts. It reads the prompt from `$PROMPT_FILE`, then `results/train/prompt.md`, then `~/hw/results/train/prompt.md`, and uses the DESIGN §2.2 prompt if none exists. image_size comes from `AI_IMAGE_SIZE`, then `train-config.json`, defaulting to 256 in gpu mode and off in mock mode. The resize needs sharp; without it the original image is sent.

- [2026-12-21 12:21:06 · B06#w1@yolo1] The mock in `docker-compose.yml` (inline Python, B05) still has no `poison`/`fail2`. V10 will fail until the mock returns 500 for `poison`, and 500 for `fail2` when `X-Item-Attempt` ≤ 2. Non-ASCII file names are sent in `X-Item-Filename` percent-encoded, so the mock should `unquote` them first.

- [2026-12-21 13:18:10 · B07@yolo1] B07 API routes are compatible with B06: `kickDispatcher()` wakes workers through `globalThis.__stormeyeDispatcherWake`, the same set the dispatcher uses; `/api/test/reset` and `/api/test/dispatcher` write `dispatcher_state` under `pg_advisory_xact_lock(9004)` directly. The test API needs `ENABLE_TEST_API=1` (otherwise 404) and `X-Test-Key` = env `TEST_KEY` (default `hw-test-key`).

- [2026-12-21 13:18:10 · B07@yolo1] B07 dynamic routes in Next 15 must type the context as `{ params: Promise<{ id: string }> }` only. Using the union `| { id: string }` makes the `next build` type check fail with TS2344.

- [2026-12-21 13:22:07 · B12@cyolo1] B12 จัด Playwright cases ให้รันแบบ serial เพราะแต่ละกรณี reset ฐานข้อมูลทดสอบร่วมกัน; fixtures และ GIF จะถูกสร้างเมื่อรัน suite

- [2026-12-21 13:27:30 · B08@yolo1] B08 UI pages call B07's route handlers directly (they import `GET` from `app/api/**/route.ts` and pass a `NextRequest` carrying the session cookie), so they use the same SQL and RBAC as the API. A user without access is redirected 307 to `/login?denied=<path>`, and a user who isn't logged in goes to `/login?next=<path>`. The CSS is embedded in a `<style>` tag inside `layout.tsx`, so no CSS loader or postcss setup is needed.

- [2026-12-21 13:27:30 · B08@yolo1] `web/` still has no `package.json`, `tsconfig.json` or `next.config` (the B01 scaffold is missing). B13 needs to add them and must not include `.css` files (TS 6 fails on side-effect imports). build-stamp reads the commit from env `GIT_COMMIT`, `COMMIT_SHA`, `SOURCE_COMMIT` or `BUILD_COMMIT` and shows `nogit` if none is set. In gpu mode it reads the instance id from `VAST_INSTANCE_ID` or `VAST_CONTAINERLABEL`, so compose and `run_gpu.sh` should pass these in.

- [2026-12-21 13:27:30 · B08@yolo1] B08 `data-original-status` falls back to `status` when `original_status` is NULL and the status is final. The send button `submit-send` is disabled until hydration finishes, so Playwright's click waits on its own. `login-error`, `submit-error` and `override-error` are always in the DOM but `hidden` until there is an error.

- [2026-12-21 13:55:14 · B13@cyolo1] B13 ใช้ `ensureReady()` ก่อนเริ่ม Dispatcher และต้องไม่ให้ NGINX retry HTTP 500 เพราะจะทำให้จำนวน attempt ของ fail2 คลาดเคลื่อน; พอร์ต 3430/8080 ถูก Compose project อื่นใช้งาน จึงทดสอบ B13 แยกที่ 3431/8081
