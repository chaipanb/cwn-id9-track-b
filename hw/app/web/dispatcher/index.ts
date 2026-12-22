/**
 * StormEye · Outbox Dispatcher (B06)
 *
 * Runs as a background loop inside the `web` process (no extra service). Start it from the
 * Next.js instrumentation hook:
 *
 *   // web/instrumentation.ts
 *   export async function register() {
 *     if (process.env.NEXT_RUNTIME === 'nodejs') {
 *       const { startDispatcher } = await import('./dispatcher/index.ts');
 *       startDispatcher();
 *     }
 *   }
 *
 * It can also run on its own: `node web/dispatcher/index.ts` (Node ≥ 22.18 strips types).
 *
 * What it does (DESIGN.md §2–§3):
 *  - G4 · picks 1 row per short transaction under pg_advisory_xact_lock(9004) with
 *    FOR UPDATE SKIP LOCKED. Retries that are due go first and do not count for G4. Otherwise
 *    the first pick follows 4 urgent : 1 normal (chooseNextKind in rules.ts). The first pick
 *    gets dispatch_seq = dispatcher_state.next_seq + 1 (data-seq starts at 1 and goes up by 1
 *    across the whole system). Pause and resume use dispatcher_state.paused.
 *  - 4 workers call the model at the same time: POST {AI_BASE_URL}/v1/chat/completions in
 *    OpenAI chat format, with the image as base64, temperature 0, max_tokens 128,
 *    logprobs true and top_logprobs 1. The prompt is the one in results/train/prompt.md (B09).
 *  - G5 · a call fails when HTTP ≠ 200, it takes more than 60 s (counted until the body is fully
 *    read), the connection fails, or the JSON cannot be parsed, the label is wrong or the label
 *    logprobs are missing. After a failure: attempts < 3 → QUEUED again (dispatch_seq kept,
 *    next_attempt_at = now + 1 s). attempts = 3 → ERROR with answer = null. There is no 4th try.
 *    A lease of 90 s covers a worker that dies: an expired PROCESSING row counts as 1 failure.
 *  - conf_pct/p_pct come from the logprobs of the label value tokens (evaluateModelResponse).
 *    The status comes from classifyStatus (R1–R4, G7) with S/W/P from the real source image
 *    (before any resize).
 *  - It stores X-Request-Id / X-Upstream as received. An X-Upstream with several addresses
 *    separated by commas ("a, b", NGINX failover) is also handled: in upstream_stats the last
 *    address counts as the responder and the addresses before it are set to last_ok = false.
 *  - Telemetry: getDispatcherTelemetry() in memory, plus system_state['dispatcher_telemetry'] (JSON).
 */
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Pool, PoolClient } from 'pg';
import {
  analyzeImageAsync,
  afterFailure,
  chooseNextKind,
  classifyStatus,
  evaluateModelResponse,
  nextUrgentStreak,
  ATTEMPT_TIMEOUT_MS,
  MAX_ATTEMPTS,
} from '../lib/rules.ts';
import type { EvaluatedResponse, FinalStatus, RuleStatus } from '../lib/rules.ts';

// ───────────────────────────── constants ─────────────────────────────

/** Advisory lock shared with POST /api/test/dispatcher and /api/test/reset (DESIGN §3.2). */
export const PICK_LOCK_KEY = 9004;
export const DEFAULT_WORKERS = 4;
export const LEASE_SECONDS = 90;
export const RETRY_DELAY_MS = 1_000;
export const MAX_TOKENS = 128;
const IDLE_MS = 400;
const ERROR_BACKOFF_MS = 2_000;
const TELEMETRY_EVERY_MS = 5_000;

/** The single prompt (DESIGN §2.2 = SYSTEM_PROMPT/USER_TEXT in ai/train/train.py of B09). Used only when prompt.md is missing. */
export const DEFAULT_SYSTEM_PROMPT =
  'คุณประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ ตอบเป็น JSON 1 ก้อนเท่านั้น ' +
  'ช่องเรียงตามนี้ {"label": "damaged" หรือ "undamaged", "summary_th": "สรุปภาษาไทย 1 ประโยค"} ' +
  'damaged = อาคารเสียหายหรือน้ำท่วม · undamaged = อาคารไม่เสียหาย ห้ามพิมพ์ตัวเลขความมั่นใจ';
export const DEFAULT_USER_TEXT = 'ประเมินภาพนี้';

// ───────────────────────────── types ─────────────────────────────

export interface PromptSpec {
  system: string;
  userText: string;
  /** path of prompt.md, or 'builtin' */
  source: string;
  /** sha256 of (system + "\n" + userText), same formula as train-config.json of B09 */
  sha256: string;
}

export interface DispatcherConfig {
  mode: string;
  databaseUrl: string | undefined;
  baseUrl: string;
  apiKey: string;
  model: string;
  workers: number;
  idleMs: number;
  timeoutMs: number;
  retryDelayMs: number;
  leaseSeconds: number;
  /** resize the image sent to the model to N×N (bicubic) · null = send the original file */
  imageSize: number | null;
  uploadDir: string;
  prompt: PromptSpec;
}

export interface StartOptions extends Partial<Omit<DispatcherConfig, 'prompt'>> {
  pool?: Pool;
  prompt?: PromptSpec;
}

interface ClaimedItem {
  id: string;
  batch_id: string;
  file_name: string;
  file_path: string;
  mime_type: string;
  urgent: boolean;
  attempts: number;
  dispatch_seq: string;
  short_side_px: number | null;
  white_px: number | null;
  total_px: string | number | null;
  first_pick: boolean;
}

interface Geometry {
  S: number;
  W: number;
  P: number;
  width: number | null;
  height: number | null;
  /** true when computed now from the file (not read from the row) */
  computed: boolean;
}

export interface CallResult {
  status: number;
  requestId: string | null;
  upstream: string | null;
  body: string | null;
  latencyMs: number;
  error: string | null;
}

export interface DispatcherTelemetry {
  running: boolean;
  startedAt: string | null;
  mode: string;
  baseUrl: string;
  model: string;
  workers: number;
  inFlight: number;
  picked: number;
  firstPicks: number;
  retryPicks: number;
  succeeded: number;
  retried: number;
  errored: number;
  leaseExpired: number;
  lastSeq: number | null;
  lastPickAt: string | null;
  lastResultAt: string | null;
  lastError: string | null;
  avgLatencyMs: number | null;
  promptSource: string;
  promptSha256: string;
  imageSize: number | null;
  upstreams: Record<string, { responses: number; lastOk: boolean; lastAt: string }>;
}

// ───────────────────────────── config ─────────────────────────────

function envInt(name: string): number | null {
  const v = process.env[name];
  if (v === undefined || v.trim() === '') return null;
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function resultsDirs(): string[] {
  const dirs: string[] = [];
  if (process.env.HW_RESULTS_DIR) dirs.push(process.env.HW_RESULTS_DIR);
  const cwd = process.cwd();
  dirs.push(resolve(cwd, 'results'), resolve(cwd, '..', 'results'), resolve(cwd, '..', '..', 'results'));
  dirs.push('/app/results', resolve(homedir(), 'hw', 'results'));
  return [...new Set(dirs)];
}

/**
 * Read the system prompt and user text from prompt.md. Same formats that loadgen.py (B11) accepts:
 *  1) a fenced ```json block that holds a body / {"messages": [...]} with a system message and a user text part
 *  2) the DESIGN §2.2 strings appear in the file verbatim
 */
export function parsePromptMarkdown(text: string): { system: string; userText: string } | null {
  const fence = /```[a-zA-Z]*[ \t]*\n([\s\S]*?)```/g;
  for (let m = fence.exec(text); m; m = fence.exec(text)) {
    let obj: unknown;
    try {
      obj = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const msgs = (obj as { messages?: unknown })?.messages;
    if (!Array.isArray(msgs)) continue;
    const sys = msgs.find((x) => x && x.role === 'system')?.content;
    const user = msgs.find((x) => x && x.role === 'user')?.content;
    let userText: unknown = null;
    if (Array.isArray(user)) userText = user.find((p) => p && p.type === 'text')?.text;
    else if (typeof user === 'string') userText = user;
    if (typeof sys === 'string' && typeof userText === 'string') return { system: sys, userText };
  }
  if (text.includes(DEFAULT_SYSTEM_PROMPT) && text.includes(DEFAULT_USER_TEXT)) {
    return { system: DEFAULT_SYSTEM_PROMPT, userText: DEFAULT_USER_TEXT };
  }
  return null;
}

export function loadPrompt(): PromptSpec {
  const candidates: string[] = [];
  if (process.env.PROMPT_FILE) candidates.push(process.env.PROMPT_FILE);
  for (const d of resultsDirs()) candidates.push(resolve(d, 'train', 'prompt.md'));
  for (const file of candidates) {
    try {
      if (!existsSync(file)) continue;
      const parsed = parsePromptMarkdown(readFileSync(file, 'utf8'));
      if (parsed) return { ...parsed, source: file, sha256: sha256(parsed.system + '\n' + parsed.userText) };
      report('prompt', `${file} has no prompt in a known format · using the built-in DESIGN §2.2 prompt`);
    } catch (e) {
      report(`prompt ${file}`, e);
    }
  }
  return {
    system: DEFAULT_SYSTEM_PROMPT,
    userText: DEFAULT_USER_TEXT,
    source: 'builtin',
    sha256: sha256(DEFAULT_SYSTEM_PROMPT + '\n' + DEFAULT_USER_TEXT),
  };
}

/** image_size: env AI_IMAGE_SIZE (0 = off) → train-config.json of B09 → gpu mode 256 · mock mode off */
export function loadImageSize(mode: string): number | null {
  const env = envInt('AI_IMAGE_SIZE');
  if (env !== null) return env > 0 ? env : null;
  for (const d of resultsDirs()) {
    const file = resolve(d, 'train', 'train-config.json');
    try {
      if (!existsSync(file)) continue;
      const v = Number((JSON.parse(readFileSync(file, 'utf8')) as { image_size?: unknown }).image_size);
      if (Number.isInteger(v) && v > 0) return v;
    } catch (e) {
      report(`train-config ${file}`, e);
    }
  }
  return mode === 'gpu' ? 256 : null;
}

export function loadConfig(overrides: StartOptions = {}): DispatcherConfig {
  const mode = overrides.mode ?? process.env.AI_MODE ?? 'mock';
  return {
    mode,
    databaseUrl: overrides.databaseUrl ?? process.env.DATABASE_URL,
    baseUrl: (overrides.baseUrl ?? process.env.AI_BASE_URL ?? 'http://nginx:8080').replace(/\/+$/, ''),
    apiKey: overrides.apiKey ?? process.env.AI_API_KEY ?? '',
    model: overrides.model ?? process.env.AI_MODEL ?? 'stormeye',
    workers: Math.max(1, overrides.workers ?? envInt('DISPATCHER_WORKERS') ?? DEFAULT_WORKERS),
    idleMs: Math.max(20, overrides.idleMs ?? envInt('DISPATCHER_IDLE_MS') ?? IDLE_MS),
    timeoutMs: overrides.timeoutMs ?? ATTEMPT_TIMEOUT_MS,
    retryDelayMs: overrides.retryDelayMs ?? RETRY_DELAY_MS,
    leaseSeconds: overrides.leaseSeconds ?? LEASE_SECONDS,
    imageSize: overrides.imageSize !== undefined ? overrides.imageSize : loadImageSize(mode),
    uploadDir: overrides.uploadDir ?? process.env.UPLOAD_DIR ?? resolve(process.cwd(), 'uploads'),
    prompt: overrides.prompt ?? loadPrompt(),
  };
}

// ───────────────────────────── helpers ─────────────────────────────

function report(action: string, error: unknown) {
  console.error(`[dispatcher] ${action}:`, error instanceof Error ? error.message : error);
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function tx<T>(pool: Pool, work: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await work(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Split X-Upstream ("a", "a, b", or "a, b : c" across NGINX upstream groups) into addresses. The last one is the responder. */
export function splitUpstreams(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(/\s*,\s*|\s+:\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== '' && s !== '-');
}

/** HTTP header values must be visible ASCII. Non-ASCII file names are sent percent-encoded (p<nn> stays readable). */
export function headerSafe(value: string): string {
  return /^[\x20-\x7e]*$/.test(value) ? value : encodeURIComponent(value);
}

// ───────────────────────────── state (pause / reset) ─────────────────────────────

const ENSURE_STATE_SQL = 'INSERT INTO dispatcher_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING';

/** Used by POST /api/test/dispatcher: writes dispatcher_state.paused under the same lock as picking. */
export async function setDispatcherPaused(pool: Pool, paused: boolean): Promise<void> {
  await tx(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [PICK_LOCK_KEY]);
    await c.query(ENSURE_STATE_SQL);
    await c.query('UPDATE dispatcher_state SET paused = $1, updated_at = now() WHERE id = 1', [paused]);
  });
  kickDispatcher();
}

/**
 * For POST /api/test/reset (call it inside the reset transaction, after the items are deleted):
 * paused = false · urgent_streak = 0 · next_seq = 0 (the first item picked gets data-seq 1).
 */
export async function resetDispatcherState(c: PoolClient): Promise<void> {
  await c.query('SELECT pg_advisory_xact_lock($1)', [PICK_LOCK_KEY]);
  await c.query(ENSURE_STATE_SQL);
  await c.query('UPDATE dispatcher_state SET paused = false, next_seq = 0, urgent_streak = 0, updated_at = now() WHERE id = 1');
}

export async function readDispatcherState(pool: Pool): Promise<{ paused: boolean; nextSeq: number; urgentStreak: number }> {
  const { rows } = await pool.query('SELECT paused, next_seq, urgent_streak FROM dispatcher_state WHERE id = 1');
  const r = rows[0];
  return r
    ? { paused: r.paused, nextSeq: Number(r.next_seq), urgentStreak: Number(r.urgent_streak) }
    : { paused: false, nextSeq: 0, urgentStreak: 0 };
}

// ───────────────────────────── G4 · picking ─────────────────────────────

const CLAIM_COLS = `id, batch_id, file_name, file_path, mime_type, urgent, attempts, dispatch_seq,
                    short_side_px, white_px, total_px`;

/** PROCESSING rows whose lease has run out (the worker died) count as 1 failure under G5. Run inside the pick lock. */
async function recoverExpiredLeases(c: PoolClient, retryDelayMs: number): Promise<number> {
  const { rowCount: toError } = await c.query(
    `UPDATE items SET status = 'ERROR', original_status = COALESCE(original_status, 'ERROR'),
            label = NULL, conf_pct = NULL, p_pct = NULL, summary_th = NULL, summary_len = NULL,
            lease_until = NULL, completed_at = now(),
            error_message = 'lease expired (worker stopped) · attempt ' || attempts || '/${MAX_ATTEMPTS}'
      WHERE status = 'PROCESSING' AND lease_until < now() AND attempts >= ${MAX_ATTEMPTS}`,
  );
  const { rowCount: toRetry } = await c.query(
    `UPDATE items SET status = 'QUEUED', lease_until = NULL,
            next_attempt_at = now() + make_interval(secs => $1::double precision / 1000),
            error_message = 'lease expired (worker stopped) · attempt ' || attempts || '/${MAX_ATTEMPTS}'
      WHERE status = 'PROCESSING' AND lease_until < now() AND attempts < ${MAX_ATTEMPTS}`,
    [retryDelayMs],
  );
  return (toError ?? 0) + (toRetry ?? 0);
}

/**
 * Pick 1 row per DESIGN §3.2 inside a short transaction. Returns null when paused or the queue is empty.
 * Picking is serialized by pg_advisory_xact_lock(9004), so dispatch_seq goes up by exactly 1.
 */
export async function claimNext(pool: Pool, cfg: Pick<DispatcherConfig, 'leaseSeconds' | 'retryDelayMs'>): Promise<ClaimedItem | null> {
  return tx(pool, async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [PICK_LOCK_KEY]);
    let st = (await c.query('SELECT paused, next_seq, urgent_streak FROM dispatcher_state WHERE id = 1 FOR UPDATE')).rows[0];
    if (!st) {
      await c.query(ENSURE_STATE_SQL);
      st = (await c.query('SELECT paused, next_seq, urgent_streak FROM dispatcher_state WHERE id = 1 FOR UPDATE')).rows[0];
    }
    if (st.paused) return null;

    const expired = await recoverExpiredLeases(c, cfg.retryDelayMs);
    if (expired) telemetry.leaseExpired += expired;

    // (1) due retries first (already have data-seq) · not counted in G4
    let row: ClaimedItem | undefined = (
      await c.query(
        `SELECT ${CLAIM_COLS} FROM items
          WHERE status = 'QUEUED' AND dispatch_seq IS NOT NULL AND next_attempt_at <= now()
          ORDER BY dispatch_seq ASC LIMIT 1 FOR UPDATE SKIP LOCKED`,
      )
    ).rows[0];
    let firstPick = false;
    let seq: number | null = null;

    if (!row) {
      // (2) first pick · 4 urgent : 1 normal
      const w = (
        await c.query(
          `SELECT EXISTS (SELECT 1 FROM items WHERE status = 'QUEUED' AND dispatch_seq IS NULL AND urgent) AS urgent_waiting,
                  EXISTS (SELECT 1 FROM items WHERE status = 'QUEUED' AND dispatch_seq IS NULL AND NOT urgent) AS normal_waiting`,
        )
      ).rows[0];
      const streak = Number(st.urgent_streak);
      const kind = chooseNextKind({ urgentWaiting: w.urgent_waiting, normalWaiting: w.normal_waiting, urgentStreak: streak });
      if (!kind) return null;
      row = (
        await c.query(
          `SELECT ${CLAIM_COLS} FROM items
            WHERE status = 'QUEUED' AND dispatch_seq IS NULL AND urgent = $1
            ORDER BY enqueue_order ASC LIMIT 1 FOR UPDATE SKIP LOCKED`,
          [kind === 'urgent'],
        )
      ).rows[0];
      if (!row) return null;
      seq = Number(st.next_seq) + 1;
      firstPick = true;
      await c.query('UPDATE dispatcher_state SET next_seq = $1, urgent_streak = $2, updated_at = now() WHERE id = 1', [
        seq,
        nextUrgentStreak(streak, kind),
      ]);
    }

    const upd = await c.query(
      `UPDATE items SET status = 'PROCESSING', attempts = attempts + 1,
              dispatch_seq = COALESCE(dispatch_seq, $2::bigint),
              lease_until = now() + make_interval(secs => $3::int)
        WHERE id = $1 RETURNING attempts, dispatch_seq`,
      [row.id, seq, cfg.leaseSeconds],
    );
    return { ...row, attempts: upd.rows[0].attempts, dispatch_seq: String(upd.rows[0].dispatch_seq), first_pick: firstPick };
  });
}

// ───────────────────────────── image ─────────────────────────────

async function loadImageBytes(pool: Pool, item: ClaimedItem, uploadDir: string): Promise<Buffer> {
  const { rows } = await pool.query('SELECT image_bytes FROM items WHERE id = $1', [item.id]);
  const stored = rows[0]?.image_bytes as Buffer | null | undefined;
  if (stored && stored.length > 0) return stored;
  const p = item.file_path;
  const candidates = isAbsolute(p) ? [p] : [resolve(uploadDir, p), resolve(process.cwd(), p)];
  let last: unknown = null;
  for (const f of candidates) {
    try {
      return await readFile(f);
    } catch (e) {
      last = e;
    }
  }
  throw new Error(`image file not found (${p}): ${errText(last)}`);
}

/** S/W/P from the source file (before resizing): use the values computed at upload, or compute them now if any is missing. */
async function geometryOf(item: ClaimedItem, bytes: Buffer): Promise<Geometry> {
  if (item.short_side_px != null && item.white_px != null && item.total_px != null) {
    return { S: Number(item.short_side_px), W: Number(item.white_px), P: Number(item.total_px), width: null, height: null, computed: false };
  }
  const info = await analyzeImageAsync(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  return { S: info.S, W: info.W, P: info.P, width: info.width, height: info.height, computed: true };
}

let sharpLoader: Promise<any | null> | null = null;
function loadSharp(): Promise<any | null> {
  if (!sharpLoader) {
    const name = 'sharp';
    sharpLoader = import(/* webpackIgnore: true */ /* turbopackIgnore: true */ name)
      .then((m: any) => m.default ?? m)
      .catch(() => {
        report('image', 'sharp is not installed · the image is sent at its original size');
        return null;
      });
  }
  return sharpLoader;
}

/** data URL of the image for the model · enlarged to image_size×image_size with bicubic when set (same as training/eval) */
export async function imageDataUrl(bytes: Buffer, mime: string, imageSize: number | null): Promise<string> {
  let out = bytes;
  let type = mime === 'image/png' ? 'image/png' : 'image/jpeg';
  if (imageSize) {
    const sharp = await loadSharp();
    if (sharp) {
      try {
        const img = sharp(bytes);
        const meta = await img.metadata();
        if (meta.width !== imageSize || meta.height !== imageSize) {
          out = await img.removeAlpha().toColourspace('srgb').resize(imageSize, imageSize, { fit: 'fill', kernel: 'cubic' }).png().toBuffer();
          type = 'image/png';
        }
      } catch (e) {
        report('image resize', e);
      }
    }
  }
  return `data:${type};base64,${out.toString('base64')}`;
}

// ───────────────────────────── model call ─────────────────────────────

export function buildRequestBody(cfg: Pick<DispatcherConfig, 'model' | 'prompt'>, dataUrl: string) {
  return {
    model: cfg.model,
    temperature: 0,
    max_tokens: MAX_TOKENS,
    logprobs: true,
    top_logprobs: 1,
    stream: false,
    messages: [
      { role: 'system', content: cfg.prompt.system },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUrl } },
          { type: 'text', text: cfg.prompt.userText },
        ],
      },
    ],
  };
}

/** 1 call · timeout counted until the body is fully read · network error/timeout → status 0 */
export async function callModel(
  cfg: Pick<DispatcherConfig, 'baseUrl' | 'apiKey' | 'timeoutMs'>,
  item: Pick<ClaimedItem, 'id' | 'file_name' | 'attempts'>,
  body: unknown,
): Promise<CallResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
  const t0 = performance.now();
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Item-Id': item.id,
      'X-Item-Filename': headerSafe(item.file_name),
      'X-Item-Attempt': String(item.attempts),
    };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const res = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    return {
      status: res.status,
      requestId: res.headers.get('x-request-id'),
      upstream: res.headers.get('x-upstream'),
      body: text,
      latencyMs: Math.round(performance.now() - t0),
      error: res.status === 200 ? null : `HTTP ${res.status}`,
    };
  } catch (e) {
    const timedOut = ctrl.signal.aborted;
    const cause = (e as { cause?: unknown })?.cause;
    return {
      status: 0,
      requestId: null,
      upstream: null,
      body: null,
      latencyMs: Math.round(performance.now() - t0),
      error: timedOut ? `timeout > ${cfg.timeoutMs} ms` : `connect: ${errText(cause ?? e)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

// ───────────────────────────── G5 · saving results ─────────────────────────────

function rawResponse(call: CallResult | null, item: ClaimedItem, cfg: DispatcherConfig, ev: EvaluatedResponse | null, error: string | null) {
  return {
    text: ev?.text ?? null,
    logprobs: ev?.logprobs ?? null,
    completion_tokens: ev?.completion_tokens ?? null,
    http_status: call?.status ?? null,
    latency_ms: call?.latencyMs ?? null,
    attempt: item.attempts,
    x_request_id: call?.requestId ?? null,
    x_upstream: call?.upstream ?? null,
    model: cfg.model,
    mode: cfg.mode,
    prompt_sha256: cfg.prompt.sha256,
    error,
    body_excerpt: ev || !call?.body ? null : call.body.slice(0, 500),
  };
}

function geomParams(g: Geometry | null) {
  if (!g) return [null, null, null, null, null, null];
  const wPct = g.P > 0 ? Math.round((g.W * 100 * 10_000) / g.P) / 10_000 : null;
  return [g.S, g.W, g.P, wPct, g.width, g.height];
}

async function saveSuccess(pool: Pool, item: ClaimedItem, cfg: DispatcherConfig, call: CallResult, ev: EvaluatedResponse, geom: Geometry): Promise<RuleStatus | null> {
  const status = classifyStatus({ pPct: ev.p_pct, S: geom.S, W: geom.W, P: geom.P });
  const [S, W, P, wPct, width, height] = geomParams(geom);
  const { rowCount } = await pool.query(
    `UPDATE items SET status = $3, original_status = COALESCE(original_status, $3),
            label = $4, conf_pct = $5, p_pct = $6, summary_th = $7, summary_len = $8,
            raw_text = $9, logprobs = $10::jsonb, raw_response = $11::jsonb,
            x_upstream = COALESCE($12, x_upstream), x_request_id = COALESCE($13, x_request_id),
            short_side_px = COALESCE(short_side_px, $14), white_px = COALESCE(white_px, $15), total_px = COALESCE(total_px, $16),
            s = COALESCE(s, $14), w_pct = COALESCE(w_pct, $17),
            width_px = COALESCE(width_px, $18), height_px = COALESCE(height_px, $19),
            error_message = NULL, lease_until = NULL, completed_at = now()
      WHERE id = $1 AND status = 'PROCESSING' AND attempts = $2`,
    [
      item.id, item.attempts, status,
      ev.label, ev.conf_pct, ev.p_pct, ev.summary_th, ev.answer.summary_len,
      ev.text, JSON.stringify(ev.logprobs), JSON.stringify(rawResponse(call, item, cfg, ev, null)),
      call.upstream, call.requestId,
      S, W, P, wPct, width, height,
    ],
  );
  return rowCount ? status : null;
}

/** Returns 'RETRY' | 'ERROR' as applied, or null when the row is no longer ours (reset / lease taken over). */
async function saveFailure(pool: Pool, item: ClaimedItem, cfg: DispatcherConfig, call: CallResult | null, error: string, geom: Geometry | null): Promise<'RETRY' | 'ERROR' | null> {
  const next = afterFailure(item.attempts);
  const raw = JSON.stringify(rawResponse(call, item, cfg, null, error));
  const msg = `attempt ${item.attempts}/${MAX_ATTEMPTS}: ${error}`.slice(0, 1000);
  const [S, W, P, wPct, width, height] = geomParams(geom);
  const common = `x_upstream = COALESCE($3, x_upstream), x_request_id = COALESCE($4, x_request_id),
                  raw_response = $5::jsonb, error_message = $6, lease_until = NULL,
                  short_side_px = COALESCE(short_side_px, $7), white_px = COALESCE(white_px, $8), total_px = COALESCE(total_px, $9),
                  s = COALESCE(s, $7), w_pct = COALESCE(w_pct, $10),
                  width_px = COALESCE(width_px, $11), height_px = COALESCE(height_px, $12)`;
  const params = [item.id, item.attempts, call?.upstream ?? null, call?.requestId ?? null, raw, msg, S, W, P, wPct, width, height];
  const { rowCount } =
    next === 'RETRY'
      ? await pool.query(
          `UPDATE items SET status = 'QUEUED', ${common},
                  next_attempt_at = now() + make_interval(secs => $13::double precision / 1000)
            WHERE id = $1 AND status = 'PROCESSING' AND attempts = $2`,
          [...params, cfg.retryDelayMs],
        )
      : await pool.query(
          `UPDATE items SET status = 'ERROR', original_status = COALESCE(original_status, 'ERROR'),
                  label = NULL, conf_pct = NULL, p_pct = NULL, summary_th = NULL, summary_len = NULL,
                  raw_text = NULL, logprobs = NULL, ${common}, completed_at = now()
            WHERE id = $1 AND status = 'PROCESSING' AND attempts = $2`,
          params,
        );
  return rowCount ? next : null;
}

/** upstream_stats: the last address = the responder (response_count + 1, last_ok from the result) · the addresses before it → last_ok = false */
export async function recordUpstreams(pool: Pool | PoolClient, upstreamHeader: string | null, httpStatus: number, ok: boolean): Promise<void> {
  const addrs = splitUpstreams(upstreamHeader);
  if (addrs.length === 0) return;
  // 502/504 come from NGINX itself (no upstream answered) → no response counted
  const responded = httpStatus > 0 && httpStatus !== 502 && httpStatus !== 504;
  const sql = `INSERT INTO upstream_stats (upstream, response_count, last_ok, last_response_at, last_attempt_at)
               VALUES ($1, $2::int, $3, CASE WHEN $2::int > 0 THEN now() END, now())
               ON CONFLICT (upstream) DO UPDATE SET
                 response_count = upstream_stats.response_count + EXCLUDED.response_count,
                 last_ok = EXCLUDED.last_ok,
                 last_response_at = COALESCE(EXCLUDED.last_response_at, upstream_stats.last_response_at),
                 last_attempt_at = now()`;
  const now = new Date().toISOString();
  for (let i = 0; i < addrs.length; i++) {
    const last = i === addrs.length - 1;
    const count = last && responded ? 1 : 0;
    const lastOk = last ? ok : false;
    await pool.query(sql, [addrs[i], count, lastOk]);
    const t = telemetry.upstreams[addrs[i]] ?? { responses: 0, lastOk, lastAt: now };
    telemetry.upstreams[addrs[i]] = { responses: t.responses + count, lastOk, lastAt: now };
  }
}

/** Process 1 claimed row from start to end: image → model → result/retry. Exported for tests. */
export async function processItem(pool: Pool, cfg: DispatcherConfig, item: ClaimedItem): Promise<'OK' | 'RETRY' | 'ERROR' | 'LOST'> {
  let geom: Geometry | null = null;
  let call: CallResult | null = null;
  let failure: string;
  try {
    const bytes = await loadImageBytes(pool, item, cfg.uploadDir);
    geom = await geometryOf(item, bytes);
    const dataUrl = await imageDataUrl(bytes, item.mime_type, cfg.imageSize);
    call = await callModel(cfg, item, buildRequestBody(cfg, dataUrl));
    if (call.status === 200) {
      const ev = evaluateModelResponse(call.body ?? '');
      if (ev) {
        const st = await saveSuccess(pool, item, cfg, call, ev, geom);
        if (st) await recordUpstreams(pool, call.upstream, call.status, true);
        telemetry.lastResultAt = new Date().toISOString();
        if (st) telemetry.succeeded++;
        return st ? 'OK' : 'LOST';
      }
      failure = 'invalid model answer (JSON/label/logprobs) · answer = null';
    } else {
      failure = call.error ?? `HTTP ${call.status}`;
    }
  } catch (e) {
    failure = `dispatcher: ${errText(e)}`;
  }
  const applied = await saveFailure(pool, item, cfg, call, failure, geom);
  if (applied && call) await recordUpstreams(pool, call.upstream, call.status, false);
  telemetry.lastError = `${item.file_name} · ${failure}`;
  telemetry.lastResultAt = new Date().toISOString();
  if (applied === 'RETRY') telemetry.retried++;
  if (applied === 'ERROR') telemetry.errored++;
  return applied ?? 'LOST';
}

// ───────────────────────────── loop / lifecycle ─────────────────────────────

const telemetry: DispatcherTelemetry = {
  running: false,
  startedAt: null,
  mode: '',
  baseUrl: '',
  model: '',
  workers: 0,
  inFlight: 0,
  picked: 0,
  firstPicks: 0,
  retryPicks: 0,
  succeeded: 0,
  retried: 0,
  errored: 0,
  leaseExpired: 0,
  lastSeq: null,
  lastPickAt: null,
  lastResultAt: null,
  lastError: null,
  avgLatencyMs: null,
  promptSource: '',
  promptSha256: '',
  imageSize: null,
  upstreams: {},
};
let latencySum = 0;
let latencyN = 0;

export function getDispatcherTelemetry(): DispatcherTelemetry {
  return { ...telemetry, upstreams: { ...telemetry.upstreams } };
}

export interface DispatcherHandle {
  config: DispatcherConfig;
  pool: Pool;
  stop: () => Promise<void>;
  /** resolves when the queue has no QUEUED/PROCESSING rows (for tests/scripts) */
  drain: (timeoutMs?: number) => Promise<boolean>;
}

type GlobalSlot = { __stormeyeDispatcher?: DispatcherHandle; __stormeyeDispatcherWake?: Set<() => void> };
const G = globalThis as unknown as GlobalSlot;
const wakers: Set<() => void> = (G.__stormeyeDispatcherWake ??= new Set());

/** Wake idle workers right away (call after INSERTing a new batch or resuming) */
export function kickDispatcher(): void {
  for (const w of [...wakers]) w();
}

function idleWait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    const finish = () => {
      clearTimeout(t);
      wakers.delete(finish);
      signal.removeEventListener('abort', finish);
      done();
    };
    const t = setTimeout(finish, ms);
    wakers.add(finish);
    signal.addEventListener('abort', finish, { once: true });
  });
}

async function workerLoop(n: number, pool: Pool, cfg: DispatcherConfig, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    let item: ClaimedItem | null;
    try {
      item = await claimNext(pool, cfg);
    } catch (e) {
      telemetry.lastError = `pick: ${errText(e)}`;
      report(`worker ${n} pick`, e);
      await idleWait(ERROR_BACKOFF_MS, signal);
      continue;
    }
    if (!item) {
      await idleWait(cfg.idleMs, signal);
      continue;
    }
    telemetry.picked++;
    if (item.first_pick) telemetry.firstPicks++;
    else telemetry.retryPicks++;
    telemetry.lastSeq = Math.max(telemetry.lastSeq ?? 0, Number(item.dispatch_seq));
    telemetry.lastPickAt = new Date().toISOString();
    telemetry.inFlight++;
    const t0 = performance.now();
    try {
      await processItem(pool, cfg, item);
    } catch (e) {
      // e.g. the DB dropped while saving → the row stays PROCESSING until the lease expires (counts as 1 failure)
      telemetry.lastError = `save ${item.id}: ${errText(e)}`;
      report(`worker ${n} item ${item.id}`, e);
    } finally {
      telemetry.inFlight--;
      latencySum += performance.now() - t0;
      latencyN++;
      telemetry.avgLatencyMs = Math.round(latencySum / latencyN);
    }
  }
}

async function telemetryLoop(pool: Pool, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    try {
      await pool.query(
        `INSERT INTO system_state (key, value, updated_at) VALUES ('dispatcher_telemetry', $1, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [JSON.stringify(getDispatcherTelemetry())],
      );
    } catch {
      /* the table may not exist yet while migrating · try again next round */
    }
    await idleWait(TELEMETRY_EVERY_MS, signal).catch(() => {});
  }
}

/**
 * Start the dispatcher (idempotent per process · survives Next.js dev hot reload).
 * Set DISPATCHER_ENABLED=0 to turn it off (e.g. while running next build).
 */
export function startDispatcher(opts: StartOptions = {}): DispatcherHandle | null {
  if (G.__stormeyeDispatcher) return G.__stormeyeDispatcher;
  if (process.env.DISPATCHER_ENABLED === '0' && !opts.pool) return null;
  const cfg = loadConfig(opts);
  const ownPool = !opts.pool;
  const pool =
    opts.pool ??
    new pg.Pool({ connectionString: cfg.databaseUrl, max: cfg.workers + 3, connectionTimeoutMillis: 5_000 });
  if (ownPool) pool.on('error', (e) => report('database pool', e));

  const ctrl = new AbortController();
  Object.assign(telemetry, {
    running: true,
    startedAt: new Date().toISOString(),
    mode: cfg.mode,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    workers: cfg.workers,
    promptSource: cfg.prompt.source,
    promptSha256: cfg.prompt.sha256,
    imageSize: cfg.imageSize,
  });
  console.log(
    `[dispatcher] start · mode=${cfg.mode} · ${cfg.baseUrl} · model=${cfg.model} · workers=${cfg.workers}` +
      ` · prompt=${cfg.prompt.source} (${cfg.prompt.sha256.slice(0, 12)}) · image_size=${cfg.imageSize ?? 'original'}`,
  );

  const loops = [
    ...Array.from({ length: cfg.workers }, (_, i) => workerLoop(i + 1, pool, cfg, ctrl.signal)),
    telemetryLoop(pool, ctrl.signal),
  ];

  const handle: DispatcherHandle = {
    config: cfg,
    pool,
    async stop() {
      ctrl.abort();
      await Promise.allSettled(loops);
      telemetry.running = false;
      if (G.__stormeyeDispatcher === handle) delete G.__stormeyeDispatcher;
      if (ownPool) await pool.end().catch(() => {});
    },
    async drain(timeoutMs = 120_000) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        const { rows } = await pool.query(`SELECT count(*)::int AS n FROM items WHERE status IN ('QUEUED', 'PROCESSING')`);
        if (rows[0].n === 0) return true;
        await new Promise((r) => setTimeout(r, 100));
      }
      return false;
    },
  };
  G.__stormeyeDispatcher = handle;
  return handle;
}

export async function stopDispatcher(): Promise<void> {
  await G.__stormeyeDispatcher?.stop();
}

export type { FinalStatus };

// Run directly: node web/dispatcher/index.ts
try {
  if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const h = startDispatcher();
    const bye = () => void h?.stop().then(() => process.exit(0));
    process.once('SIGINT', bye);
    process.once('SIGTERM', bye);
  }
} catch {
  /* bundled by Next.js: import.meta.url is not a file → not run directly */
}
