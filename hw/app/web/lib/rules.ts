/**
 * StormEye · แหล่งเดียวของกติกาทั้งหมดของเว็บ
 *
 *  - R1–R4 + G7      : classifyStatus()
 *  - conf_pct/p_pct  : confPctFromLogprobs() · pPctFrom() · evaluateModelResponse()
 *  - S / W / P (R3·R4): analyzeImage() (PNG + JPEG baseline/progressive ถอดรหัสเองจากไฟล์จริง ไม่พึ่ง npm)
 *  - G1 G2 G3        : validateBatch() และตัวย่อย
 *  - G4 G5           : chooseNextKind() · afterFailure()
 *  - G6              : checkQueueCapacity() · retryAfterSeconds()
 *  - G8              : validateOverride()
 *  - G9 G10 G11      : okRateX10() · formatOkRate() · reportAlert() · reportCsv()
 *  - G12             : can() · canViewUnit()
 *  - batch-summary   : buildBatchSummary()
 *  - mock            : mockPctFromName() · mockAnswer()
 *
 * ทุกค่าขอบเทียบด้วยจำนวนเต็ม · ตัวอักษรนับเป็น Unicode code point หลังตัดช่องว่างหัวท้าย
 * ไฟล์นี้ไม่ import โมดูลใดแบบ static จึงใช้ได้ทั้งฝั่ง server และ client
 */

// ───────────────────────────── ค่าตั้งต้น / ตัวเลือก ─────────────────────────────

export interface RuleOptions {
  /** ปกติอ่านจาก env BUG_MODE ตอนโหลดโมดูล · ใส่เองได้ในการทดสอบ */
  bugMode?: boolean;
}

function readEnvFlag(): boolean {
  try {
    return typeof process !== 'undefined' && process.env?.BUG_MODE === '1';
  } catch {
    return false;
  }
}

export const BUG_MODE: boolean = readEnvFlag();

function mode(opts?: RuleOptions): boolean {
  return opts?.bugMode ?? BUG_MODE;
}

// ───────────────────────────── สถานะ / G7 ─────────────────────────────

export type RuleStatus = 'OK' | 'WARN' | 'ALERT' | 'INVALID';
export type FinalStatus = RuleStatus | 'ERROR';
export type ItemStatus = 'QUEUED' | 'PROCESSING' | FinalStatus;

export const RULE_STATUSES: readonly RuleStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID'];
export const FINAL_STATUSES: readonly FinalStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];
export const ITEM_STATUSES: readonly ItemStatus[] = ['QUEUED', 'PROCESSING', 'OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];

/** G7: INVALID > ALERT > WARN > OK */
export const STATUS_PRIORITY: Readonly<Record<RuleStatus, number>> = { OK: 1, WARN: 2, ALERT: 3, INVALID: 4 };

export function mostSevere(statuses: readonly RuleStatus[]): RuleStatus {
  let best: RuleStatus = 'OK';
  for (const s of statuses) if (STATUS_PRIORITY[s] > STATUS_PRIORITY[best]) best = s;
  return best;
}

export function isFinalStatus(s: string): s is FinalStatus {
  return (FINAL_STATUSES as readonly string[]).includes(s);
}

// ───────────────────────────── R1–R4 ─────────────────────────────

export const R1_WARN_MIN = 40;
export const R1_ALERT_MIN = 70;
export const R2_MIN = 35;
export const R2_MAX = 65;
export const R3_CLOUD_PCT = 60;
export const CLOUD_RGB_MIN = 230;
export const R4_MIN_SHORT_SIDE = 100;

export interface RuleLimits {
  warnMin: number;
  alertMin: number;
  r2Min: number;
  r2Max: number;
  cloudPct: number;
  minShortSide: number;
}

export function ruleLimits(opts?: RuleOptions): RuleLimits {
  const b = mode(opts);
  return {
    warnMin: R1_WARN_MIN,
    alertMin: b ? R1_ALERT_MIN + 1 : R1_ALERT_MIN,
    r2Min: R2_MIN,
    r2Max: R2_MAX,
    cloudPct: R3_CLOUD_PCT,
    minShortSide: b ? R4_MIN_SHORT_SIDE - 1 : R4_MIN_SHORT_SIDE,
  };
}

/** R1: p < 40 → OK · 40–69 → WARN · ≥ 70 → ALERT */
export function ruleR1(pPct: number, opts?: RuleOptions): RuleStatus {
  const L = ruleLimits(opts);
  if (pPct >= L.alertMin) return 'ALERT';
  if (pPct >= L.warnMin) return 'WARN';
  return 'OK';
}

/** R2: 35 ≤ p ≤ 65 → อย่างน้อย WARN */
export function ruleR2(pPct: number): RuleStatus | null {
  return pPct >= R2_MIN && pPct <= R2_MAX ? 'WARN' : null;
}

/** R3: เมฆบังเมื่อ W × 100 > 60 × P (จำนวนเต็มล้วน) */
export function isCloudy(W: number, P: number): boolean {
  return W * 100 > R3_CLOUD_PCT * P;
}
export function ruleR3(W: number, P: number): RuleStatus | null {
  return isCloudy(W, P) ? 'INVALID' : null;
}

/** R4: S < 100 → INVALID */
export function ruleR4(S: number, opts?: RuleOptions): RuleStatus | null {
  return S < ruleLimits(opts).minShortSide ? 'INVALID' : null;
}

export interface ClassifyInput {
  /** ความน่าจะเป็นว่าเสียหาย 0–100 (จำนวนเต็ม) */
  pPct: number;
  /** ด้านสั้นของภาพ (px) */
  S: number;
  /** จำนวนพิกเซลเมฆ */
  W: number;
  /** จำนวนพิกเซลทั้งภาพ */
  P: number;
}

export interface Classification {
  status: RuleStatus;
  /** กติกาที่เข้าเงื่อนไข (ใช้แสดงเหตุผล) */
  matched: Array<'R1' | 'R2' | 'R3' | 'R4'>;
}

/** คิดทุกกติกาแล้วเลือกสถานะที่สำคัญที่สุดตาม G7 */
export function classifyDetailed(input: ClassifyInput, opts?: RuleOptions): Classification {
  const p = Math.trunc(input.pPct);
  const cands: Array<[RuleStatus, 'R1' | 'R2' | 'R3' | 'R4']> = [];
  const r1 = ruleR1(p, opts);
  cands.push([r1, 'R1']);
  const r2 = ruleR2(p);
  if (r2) cands.push([r2, 'R2']);
  const r3 = ruleR3(input.W, input.P);
  if (r3) cands.push([r3, 'R3']);
  const r4 = ruleR4(input.S, opts);
  if (r4) cands.push([r4, 'R4']);
  const status = mostSevere(cands.map((c) => c[0]));
  const matched = cands.filter((c) => c[0] === status).map((c) => c[1]);
  return { status, matched };
}

export function classifyStatus(input: ClassifyInput, opts?: RuleOptions): RuleStatus {
  return classifyDetailed(input, opts).status;
}

// ───────────────────────────── conf_pct / p_pct / คำตอบของโมเดล ─────────────────────────────

export type Label = 'damaged' | 'undamaged';
export const LABELS: readonly Label[] = ['damaged', 'undamaged'];

export interface TokenLogprob {
  token: string;
  logprob: number;
}

/** conf_pct = ⌊exp(Σ logprob) × 100⌋ จำกัด 0–100 · คำนวณไม่ได้ → null */
export function confPctFromLogprobs(logprobs: readonly number[]): number | null {
  if (logprobs.length === 0) return null;
  let sum = 0;
  for (const lp of logprobs) {
    if (typeof lp !== 'number' || Number.isNaN(lp)) return null;
    sum += lp;
  }
  const v = Math.floor(Math.exp(sum) * 100);
  if (!Number.isFinite(v)) return sum > 0 ? 100 : 0;
  return Math.min(100, Math.max(0, v));
}

/** p_pct = conf_pct (damaged) · 100 − conf_pct (undamaged) */
export function pPctFrom(label: Label, confPct: number): number {
  return label === 'damaged' ? confPct : 100 - confPct;
}

/** จำนวน Unicode code point หลังตัดช่องว่างหัวท้าย */
export function codePointLength(s: string): number {
  return Array.from(s.trim()).length;
}
export const summaryLen = codePointLength;

/**
 * เลือก token ที่ซ้อนทับช่วงของ "ค่า" ของช่อง label ในข้อความที่ต่อจาก token ทั้งหมด
 * (token ที่คร่อมเครื่องหมายคำพูดนับด้วย) · ไม่พบ → null
 */
export function labelValueTokens(content: readonly TokenLogprob[] | null | undefined): TokenLogprob[] | null {
  if (!Array.isArray(content) || content.length === 0) return null;
  const spans: Array<[number, number]> = [];
  let text = '';
  for (const t of content) {
    const tok = typeof t?.token === 'string' ? t.token : '';
    spans.push([text.length, text.length + tok.length]);
    text += tok;
  }
  const m = /"label"\s*:\s*"([^"]*)"/.exec(text);
  if (!m) return null;
  const colon = m[0].indexOf(':');
  const vs = m.index + m[0].indexOf('"', colon) + 1;
  const ve = vs + m[1].length;
  if (ve <= vs) return null;
  const out: TokenLogprob[] = [];
  content.forEach((t, i) => {
    const [s, e] = spans[i];
    if (s < ve && e > vs) out.push({ token: t.token, logprob: t.logprob });
  });
  return out.length ? out : null;
}

export interface ParsedModelText {
  label: Label;
  summary_th: string;
}

/** แปลง message.content (ตัดข้อความก่อน { ตัวแรกและหลัง } ตัวสุดท้าย) */
export function parseModelText(text: unknown): ParsedModelText | null {
  if (typeof text !== 'string') return null;
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(text.slice(a, b + 1));
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  if (o.label !== 'damaged' && o.label !== 'undamaged') return null;
  if (typeof o.summary_th !== 'string') return null;
  return { label: o.label, summary_th: o.summary_th };
}

export interface Answer {
  label: Label;
  p_pct: number;
  summary_len: number;
}

export interface EvaluatedResponse {
  answer: Answer;
  conf_pct: number;
  p_pct: number;
  label: Label;
  summary_th: string;
  /** raw.text */
  text: string;
  /** raw.logprobs = token ของค่า label ตามลำดับ */
  logprobs: TokenLogprob[];
  completion_tokens: number | null;
}

/**
 * รับ body ของ /v1/chat/completions (object หรือ string) → ผลที่ใช้ได้ หรือ null (answer = null → ล้มเหลวตาม G5)
 */
export function evaluateModelResponse(body: unknown): EvaluatedResponse | null {
  let b: unknown = body;
  if (typeof b === 'string') {
    try {
      b = JSON.parse(b);
    } catch {
      return null;
    }
  }
  if (!b || typeof b !== 'object') return null;
  const choice = (b as { choices?: unknown[] }).choices?.[0] as
    | { message?: { content?: unknown }; logprobs?: { content?: TokenLogprob[] } }
    | undefined;
  if (!choice) return null;
  const text = choice.message?.content;
  const parsed = parseModelText(text);
  if (!parsed) return null;
  const toks = labelValueTokens(choice.logprobs?.content);
  if (!toks) return null;
  const conf = confPctFromLogprobs(toks.map((t) => t.logprob));
  if (conf === null) return null;
  const p = pPctFrom(parsed.label, conf);
  const usage = (b as { usage?: { completion_tokens?: unknown } }).usage;
  return {
    answer: { label: parsed.label, p_pct: p, summary_len: codePointLength(parsed.summary_th) },
    conf_pct: conf,
    p_pct: p,
    label: parsed.label,
    summary_th: parsed.summary_th,
    text: text as string,
    logprobs: toks,
    completion_tokens: typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : null,
  };
}

// ───────────────────────────── โหมดจำลอง ─────────────────────────────

export const MOCK_DEFAULT_PCT = 10;

/** ชื่อไฟล์ p<p_pct> (มีข้อความต่อท้ายได้) · แบบอื่น → 10 */
export function mockPctFromName(name: string): number {
  const base = String(name ?? '').split(/[\\/]/).pop() ?? '';
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const m = /p(\d{1,3})(?!\d)/i.exec(stem);
  if (m) {
    const v = parseInt(m[1], 10);
    if (v <= 100) return v;
  }
  return MOCK_DEFAULT_PCT;
}

export function mockAnswer(name: string): ParsedModelText & { p_pct: number; conf_pct: number } {
  const p = mockPctFromName(name);
  const label: Label = p >= 50 ? 'damaged' : 'undamaged';
  return { label, p_pct: p, conf_pct: label === 'damaged' ? p : 100 - p, summary_th: `สรุปจำลอง p${p}` };
}

// ───────────────────────────── ภาพ: S / W / P ─────────────────────────────

export type ImageFormat = 'png' | 'jpeg';

export interface ImageInfo {
  format: ImageFormat;
  width: number;
  height: number;
  /** ด้านสั้น */
  S: number;
  /** จำนวนพิกเซลเมฆ (R,G,B ≥ 230) */
  W: number;
  /** width × height */
  P: number;
  cloudy: boolean;
}

export class ImageDecodeError extends Error {
  unsupported: boolean;
  constructor(message: string, unsupported = false) {
    super(message);
    this.name = 'ImageDecodeError';
    this.unsupported = unsupported;
  }
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function detectImageType(bytes: Uint8Array): ImageFormat | null {
  if (bytes.length >= 8 && PNG_SIG.every((v, i) => bytes[i] === v)) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return null;
}

type PixelSink = (r: number, g: number, b: number) => void;

/** อ่าน S W P จากไบต์ของไฟล์ภาพจริง (sync) */
export function analyzeImage(bytes: Uint8Array): ImageInfo {
  const fmt = detectImageType(bytes);
  if (!fmt) throw new ImageDecodeError('ไม่ใช่ไฟล์ JPG หรือ PNG');
  let W = 0;
  const sink: PixelSink = (r, g, b) => {
    if (r >= CLOUD_RGB_MIN && g >= CLOUD_RGB_MIN && b >= CLOUD_RGB_MIN) W++;
  };
  const dim = fmt === 'png' ? decodePng(bytes, sink) : decodeJpeg(bytes, sink);
  return makeInfo(fmt, dim.width, dim.height, W);
}

function makeInfo(format: ImageFormat, width: number, height: number, W: number): ImageInfo {
  const P = width * height;
  return { format, width, height, S: Math.min(width, height), W, P, cloudy: isCloudy(W, P) };
}

/**
 * แบบ async: ถ้าตัวถอดรหัสในไฟล์นี้ไม่รองรับ (JPEG lossless/arithmetic/12 บิต/CMYK ซึ่งพบน้อยมาก)
 * และมี sharp ติดตั้ง จะใช้ sharp ตามวิธีใน DESIGN (removeAlpha → srgb → raw) · ไม่มี sharp → โยน ImageDecodeError
 */
export async function analyzeImageAsync(bytes: Uint8Array): Promise<ImageInfo> {
  try {
    return analyzeImage(bytes);
  } catch (e) {
    if (!(e instanceof ImageDecodeError) || !e.unsupported) throw e;
    const fmt = detectImageType(bytes) as ImageFormat;
    let sharp: ((b: Uint8Array) => any) | null = null;
    try {
      const modName = 'sharp';
      const mod: any = await import(/* webpackIgnore: true */ modName);
      sharp = mod.default ?? mod;
    } catch {
      throw e;
    }
    try {
      const { data, info } = await sharp!(bytes).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
      const ch: number = info.channels;
      let W = 0;
      for (let i = 0; i + 2 < data.length; i += ch) {
        if (data[i] >= CLOUD_RGB_MIN && data[i + 1] >= CLOUD_RGB_MIN && data[i + 2] >= CLOUD_RGB_MIN) W++;
      }
      return makeInfo(fmt, info.width, info.height, W);
    } catch {
      throw new ImageDecodeError('ถอดรหัสภาพไม่ได้');
    }
  }
}

function inflate(data: Uint8Array): Uint8Array {
  const proc: any = typeof process !== 'undefined' ? process : undefined;
  const zlib = proc?.getBuiltinModule?.('node:zlib') ?? proc?.getBuiltinModule?.('zlib');
  if (!zlib) throw new ImageDecodeError('ต้องรันบน Node.js ≥ 22.3 เพื่อถอดรหัส PNG', true);
  try {
    return new Uint8Array(zlib.inflateSync(data));
  } catch {
    throw new ImageDecodeError('ข้อมูล PNG เสีย');
  }
}

// ---- PNG ----

function u32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
}

const ADAM7: ReadonlyArray<[number, number, number, number]> = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];

function decodePng(b: Uint8Array, sink: PixelSink): { width: number; height: number } {
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let ctype = -1;
  let interlace = 0;
  let palette: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let idatLen = 0;
  let sawEnd = false;
  while (pos + 8 <= b.length) {
    const len = u32(b, pos);
    const type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
    const start = pos + 8;
    const end = start + len;
    if (end + 4 > b.length) throw new ImageDecodeError('ไฟล์ PNG ไม่ครบ');
    if (type === 'IHDR') {
      width = u32(b, start);
      height = u32(b, start + 4);
      depth = b[start + 8];
      ctype = b[start + 9];
      interlace = b[start + 12];
    } else if (type === 'PLTE') {
      palette = b.subarray(start, end);
    } else if (type === 'IDAT') {
      idat.push(b.subarray(start, end));
      idatLen += len;
    } else if (type === 'IEND') {
      sawEnd = true;
      break;
    }
    pos = end + 4;
  }
  if (!width || !height || ctype < 0) throw new ImageDecodeError('PNG ไม่มี IHDR');
  if (!idatLen) throw new ImageDecodeError('PNG ไม่มีข้อมูลภาพ');
  if (!sawEnd && pos < b.length) throw new ImageDecodeError('ไฟล์ PNG ไม่ครบ');
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype];
  if (!channels) throw new ImageDecodeError('ชนิดสี PNG ไม่ถูกต้อง');
  const okDepth =
    (ctype === 0 && [1, 2, 4, 8, 16].includes(depth)) ||
    (ctype === 3 && [1, 2, 4, 8].includes(depth)) ||
    ([2, 4, 6].includes(ctype) && [8, 16].includes(depth));
  if (!okDepth) throw new ImageDecodeError('ความลึกบิต PNG ไม่ถูกต้อง');
  if (ctype === 3 && !palette) throw new ImageDecodeError('PNG ไม่มี palette');

  const joined = new Uint8Array(idatLen);
  let o = 0;
  for (const c of idat) {
    joined.set(c, o);
    o += c.length;
  }
  const raw = inflate(joined);
  const bitsPP = channels * depth;
  const bpp = Math.max(1, bitsPP >> 3);
  const maxV = (1 << depth) - 1;

  const sample = (row: Uint8Array, rs: number, x: number, c: number): number => {
    if (depth === 8) return row[rs + x * channels + c];
    if (depth === 16) return row[rs + (x * channels + c) * 2];
    const bit = x * depth;
    return (row[rs + (bit >> 3)] >> (8 - depth - (bit & 7))) & maxV;
  };
  const emitRow = (row: Uint8Array, rs: number, w: number) => {
    for (let x = 0; x < w; x++) {
      if (ctype === 3) {
        const i = sample(row, rs, x, 0) * 3;
        if (i + 2 >= palette!.length) throw new ImageDecodeError('ดัชนี palette เกิน');
        sink(palette![i], palette![i + 1], palette![i + 2]);
      } else if (ctype === 0 || ctype === 4) {
        let v = sample(row, rs, x, 0);
        if (depth < 8) v = Math.round((v * 255) / maxV);
        sink(v, v, v);
      } else {
        sink(sample(row, rs, x, 0), sample(row, rs, x, 1), sample(row, rs, x, 2));
      }
    }
  };

  let rp = 0;
  const pass = (w: number, h: number) => {
    if (w === 0 || h === 0) return;
    const rowBytes = Math.ceil((w * bitsPP) / 8);
    const need = h * (rowBytes + 1);
    if (rp + need > raw.length) throw new ImageDecodeError('ข้อมูล PNG ไม่ครบ');
    let prev = new Uint8Array(rowBytes);
    let cur = new Uint8Array(rowBytes);
    for (let y = 0; y < h; y++) {
      const f = raw[rp++];
      for (let i = 0; i < rowBytes; i++) {
        const x = raw[rp + i];
        const a = i >= bpp ? cur[i - bpp] : 0;
        const up = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        let v: number;
        switch (f) {
          case 0: v = x; break;
          case 1: v = x + a; break;
          case 2: v = x + up; break;
          case 3: v = x + ((a + up) >> 1); break;
          case 4: {
            const p = a + up - c;
            const pa = Math.abs(p - a);
            const pb = Math.abs(p - up);
            const pc = Math.abs(p - c);
            v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
            break;
          }
          default:
            throw new ImageDecodeError('ตัวกรองแถว PNG ไม่ถูกต้อง');
        }
        cur[i] = v & 0xff;
      }
      rp += rowBytes;
      emitRow(cur, 0, w);
      const t = prev;
      prev = cur;
      cur = t;
    }
  };

  if (interlace === 0) {
    pass(width, height);
  } else if (interlace === 1) {
    for (const [x0, y0, dx, dy] of ADAM7) {
      pass(Math.ceil((width - x0) / dx) > 0 ? Math.ceil((width - x0) / dx) : 0, Math.ceil((height - y0) / dy) > 0 ? Math.ceil((height - y0) / dy) : 0);
    }
  } else {
    throw new ImageDecodeError('รูปแบบ interlace ของ PNG ไม่ถูกต้อง');
  }
  return { width, height };
}

// ---- JPEG (baseline / extended sequential Huffman 8 บิต) ----

const ZIGZAG = new Int32Array([
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55,
  62, 63,
]);

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function descale(x: number, n: number): number {
  return Math.floor((x + 2 ** (n - 1)) / 2 ** n);
}

/** IDCT จำนวนเต็มแบบ islow ของ libjpeg (jidctint.c) · ใช้กับ coef ที่ dequantize แล้ว (ตำแหน่งธรรมชาติ) */
function idctIslow(inp: Float64Array, ws: Float64Array, out: Uint8Array, base: number, stride: number): void {
  const CB = 13;
  const P1 = 2;
  const pass = (get: (k: number) => number, put: (k: number, v: number) => void, shift: number) => {
    let z2 = get(2);
    let z3 = get(6);
    let z1 = (z2 + z3) * 4433;
    const t2 = z1 + z3 * -15137;
    const t3 = z1 + z2 * 6270;
    z2 = get(0);
    z3 = get(4);
    const e0 = (z2 + z3) * 8192;
    const e1 = (z2 - z3) * 8192;
    const t10 = e0 + t3;
    const t13 = e0 - t3;
    const t11 = e1 + t2;
    const t12 = e1 - t2;
    let o0 = get(7);
    let o1 = get(5);
    let o2 = get(3);
    let o3 = get(1);
    z1 = o0 + o3;
    z2 = o1 + o2;
    z3 = o0 + o2;
    let z4 = o1 + o3;
    const z5 = (z3 + z4) * 9633;
    o0 *= 2446;
    o1 *= 16819;
    o2 *= 25172;
    o3 *= 12299;
    z1 *= -7373;
    z2 *= -20995;
    z3 = z3 * -16069 + z5;
    z4 = z4 * -3196 + z5;
    o0 += z1 + z3;
    o1 += z2 + z4;
    o2 += z2 + z3;
    o3 += z1 + z4;
    put(0, descale(t10 + o3, shift));
    put(7, descale(t10 - o3, shift));
    put(1, descale(t11 + o2, shift));
    put(6, descale(t11 - o2, shift));
    put(2, descale(t12 + o1, shift));
    put(5, descale(t12 - o1, shift));
    put(3, descale(t13 + o0, shift));
    put(4, descale(t13 - o0, shift));
  };
  for (let c = 0; c < 8; c++) {
    if (inp[8 + c] === 0 && inp[16 + c] === 0 && inp[24 + c] === 0 && inp[32 + c] === 0 && inp[40 + c] === 0 && inp[48 + c] === 0 && inp[56 + c] === 0) {
      const dc = inp[c] * 4;
      for (let r = 0; r < 8; r++) ws[r * 8 + c] = dc;
      continue;
    }
    pass((k) => inp[k * 8 + c], (k, v) => { ws[k * 8 + c] = v; }, CB - P1);
  }
  for (let r = 0; r < 8; r++) {
    const o = base + r * stride;
    pass((k) => ws[r * 8 + k], (k, v) => { out[o + k] = clampByte(v + 128); }, CB + P1 + 3);
  }
}

/** ขยายช่องสีให้เต็มขนาดภาพ · 2:1 ใช้ fancy upsampling แบบ libjpeg (jdsample.c) · สัดส่วนอื่นใช้ค่าซ้ำ */
function upsample(c: JComp, width: number, height: number, hmax: number, vmax: number): Uint8Array {
  const cw = Math.ceil((width * c.h) / hmax);
  const ch = Math.ceil((height * c.v) / vmax);
  const fx = hmax / c.h;
  const fy = vmax / c.v;
  const src = c.plane;
  const sw = c.planeW;
  const out = new Uint8Array(width * height);
  if (fx === 1 && fy === 1) {
    for (let y = 0; y < height; y++) out.set(src.subarray(y * sw, y * sw + width), y * width);
    return out;
  }
  const fancyH = fx === 2 && cw > 1;
  if ((fx === 2 || fx === 1) && (fy === 2 || fy === 1) && (fancyH || fx === 1)) {
    const rowW = cw * fx;
    const tmp = new Uint8Array(rowW);
    const colsum = new Int32Array(cw);
    for (let y = 0; y < height; y++) {
      const iy = fy === 2 ? y >> 1 : y;
      if (fy === 2) {
        const nb = (y & 1) === 0 ? Math.max(0, iy - 1) : Math.min(ch - 1, iy + 1);
        const r0 = iy * sw;
        const r1 = nb * sw;
        for (let x = 0; x < cw; x++) colsum[x] = src[r0 + x] * 3 + src[r1 + x];
        if (fx === 2) {
          // h2v2_fancy_upsample
          tmp[0] = (colsum[0] * 4 + 8) >> 4;
          tmp[1] = (colsum[0] * 3 + colsum[1] + 7) >> 4;
          for (let x = 1; x < cw - 1; x++) {
            tmp[2 * x] = (colsum[x] * 3 + colsum[x - 1] + 8) >> 4;
            tmp[2 * x + 1] = (colsum[x] * 3 + colsum[x + 1] + 7) >> 4;
          }
          const L = cw - 1;
          tmp[2 * L] = (colsum[L] * 3 + colsum[L - 1] + 8) >> 4;
          tmp[2 * L + 1] = (colsum[L] * 4 + 7) >> 4;
        } else {
          // h1v2_fancy_upsample
          const bias = (y & 1) === 0 ? 1 : 2;
          for (let x = 0; x < cw; x++) tmp[x] = (colsum[x] + bias) >> 2;
        }
      } else {
        // h2v1_fancy_upsample
        const r0 = iy * sw;
        tmp[0] = src[r0];
        tmp[1] = (src[r0] * 3 + src[r0 + 1] + 2) >> 2;
        for (let x = 1; x < cw - 1; x++) {
          const v = src[r0 + x] * 3;
          tmp[2 * x] = (v + src[r0 + x - 1] + 1) >> 2;
          tmp[2 * x + 1] = (v + src[r0 + x + 1] + 2) >> 2;
        }
        const L = cw - 1;
        tmp[2 * L] = (src[r0 + L] * 3 + src[r0 + L - 1] + 1) >> 2;
        tmp[2 * L + 1] = src[r0 + L];
      }
      out.set(tmp.subarray(0, width), y * width);
    }
    return out;
  }
  for (let y = 0; y < height; y++) {
    const r = Math.floor(y / fy) * sw;
    for (let x = 0; x < width; x++) out[y * width + x] = src[r + Math.floor(x / fx)];
  }
  return out;
}

interface Huff {
  maxcode: Int32Array;
  mincode: Int32Array;
  valptr: Int32Array;
  values: Uint8Array;
}

function buildHuff(counts: Uint8Array, values: Uint8Array): Huff {
  const maxcode = new Int32Array(17).fill(-1);
  const mincode = new Int32Array(17);
  const valptr = new Int32Array(17);
  let code = 0;
  let k = 0;
  for (let l = 1; l <= 16; l++) {
    const n = counts[l - 1];
    valptr[l] = k;
    mincode[l] = code;
    code += n;
    k += n;
    maxcode[l] = n ? code - 1 : -1;
    code <<= 1;
  }
  return { maxcode, mincode, valptr, values };
}

interface JComp {
  id: number;
  h: number;
  v: number;
  tq: number;
  /** จำนวนบล็อกที่มีข้อมูลจริงของช่องนี้ (ใช้กับ scan แบบช่องเดียว) */
  blocksPerLine: number;
  blocksPerCol: number;
  /** จำนวนบล็อกรวม padding ให้เต็ม MCU */
  bw: number;
  bh: number;
  /** ค่าสัมประสิทธิ์ DCT (ตำแหน่งธรรมชาติ ยังไม่ dequantize) 64 ค่าต่อบล็อก */
  coefs: Int16Array;
  /** ตาราง quantization (ตำแหน่งธรรมชาติ) ที่ล็อกไว้ตอน scan แรกของช่องนี้ */
  q: Int32Array | null;
  planeW: number;
  plane: Uint8Array;
  pred: number;
  td: number;
  ta: number;
}

interface ScanParams {
  progressive: boolean;
  ss: number;
  se: number;
  ah: number;
  al: number;
}

/**
 * ถอดรหัส JPEG แบบ Huffman 8 บิต ทั้ง baseline/extended (SOF0/SOF1) และ progressive (SOF2)
 * เก็บสัมประสิทธิ์ครบทุก scan ก่อน แล้วค่อย IDCT → upsample → RGB ตามขั้นตอนของ libjpeg
 */
function decodeJpeg(b: Uint8Array, sink: PixelSink): { width: number; height: number } {
  const qt: Array<Int32Array | undefined> = [];
  const dcT: Array<Huff | undefined> = [];
  const acT: Array<Huff | undefined> = [];
  let comps: JComp[] = [];
  let width = 0;
  let height = 0;
  let hmax = 1;
  let vmax = 1;
  let mcusX = 0;
  let mcusY = 0;
  let restart = 0;
  let adobe: number | null = null;
  let jfif = false;
  let progressive = false;
  let pos = 2;
  let frameSeen = false;
  let scanned = false;

  const len16 = (o: number) => (b[o] << 8) | b[o + 1];

  while (pos < b.length) {
    if (b[pos] !== 0xff) {
      pos++;
      continue;
    }
    const marker = b[pos + 1];
    if (marker === 0xff) {
      pos++;
      continue;
    }
    pos += 2;
    if (marker === 0xd9) break; // EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    if (pos + 2 > b.length) break;
    const L = len16(pos);
    const s = pos + 2;
    const e = pos + L;
    if (L < 2 || e > b.length) throw new ImageDecodeError('ไฟล์ JPG ไม่ครบ');
    switch (marker) {
      case 0xe0:
        if (b[s] === 0x4a && b[s + 1] === 0x46 && b[s + 2] === 0x49 && b[s + 3] === 0x46) jfif = true;
        break;
      case 0xee:
        if (b[s] === 0x41 && b[s + 1] === 0x64 && b[s + 2] === 0x6f && b[s + 3] === 0x62 && b[s + 4] === 0x65) adobe = b[s + 11];
        break;
      case 0xdb: {
        let p = s;
        while (p < e) {
          const pq = b[p] >> 4;
          const tq = b[p] & 15;
          p++;
          const t = new Int32Array(64);
          for (let i = 0; i < 64; i++) t[ZIGZAG[i]] = pq ? len16(p + i * 2) : b[p + i];
          p += pq ? 128 : 64;
          qt[tq] = t;
        }
        break;
      }
      case 0xc4: {
        let p = s;
        while (p < e) {
          const tc = b[p] >> 4;
          const th = b[p] & 15;
          const counts = b.subarray(p + 1, p + 17);
          let total = 0;
          for (let i = 0; i < 16; i++) total += counts[i];
          const values = b.subarray(p + 17, p + 17 + total);
          (tc === 0 ? dcT : acT)[th] = buildHuff(counts, values);
          p += 17 + total;
        }
        break;
      }
      case 0xdd:
        restart = len16(s);
        break;
      case 0xc0:
      case 0xc1:
      case 0xc2: {
        if (frameSeen) throw new ImageDecodeError('JPG มี SOF ซ้ำ');
        if (b[s] !== 8) throw new ImageDecodeError('รองรับ JPG 8 บิตเท่านั้น', true);
        progressive = marker === 0xc2;
        height = len16(s + 1);
        width = len16(s + 3);
        const nc = b[s + 5];
        if (!width || !height) throw new ImageDecodeError('ขนาด JPG ไม่ถูกต้อง', true);
        if (nc !== 1 && nc !== 3) throw new ImageDecodeError('รองรับ JPG 1 หรือ 3 ช่องสี', true);
        comps = [];
        for (let i = 0; i < nc; i++) {
          const q = s + 6 + i * 3;
          const h = b[q + 1] >> 4;
          const v = b[q + 1] & 15;
          if (h < 1 || h > 4 || v < 1 || v > 4) throw new ImageDecodeError('ค่า sampling ของ JPG ไม่ถูกต้อง');
          comps.push({
            id: b[q], h, v, tq: b[q + 2], blocksPerLine: 0, blocksPerCol: 0, bw: 0, bh: 0,
            coefs: new Int16Array(0), q: null, planeW: 0, plane: new Uint8Array(0), pred: 0, td: 0, ta: 0,
          });
        }
        hmax = Math.max(...comps.map((c) => c.h));
        vmax = Math.max(...comps.map((c) => c.v));
        mcusX = Math.ceil(width / (8 * hmax));
        mcusY = Math.ceil(height / (8 * vmax));
        for (const c of comps) {
          c.blocksPerLine = Math.ceil(Math.ceil((width * c.h) / hmax) / 8);
          c.blocksPerCol = Math.ceil(Math.ceil((height * c.v) / vmax) / 8);
          c.bw = mcusX * c.h;
          c.bh = mcusY * c.v;
          c.coefs = new Int16Array(c.bw * c.bh * 64);
          c.planeW = c.bw * 8;
        }
        frameSeen = true;
        break;
      }
      case 0xc3: case 0xc5: case 0xc6: case 0xc7:
      case 0xc9: case 0xca: case 0xcb: case 0xcd: case 0xce: case 0xcf:
        throw new ImageDecodeError('ยังไม่รองรับ JPG ชนิดนี้ (lossless/hierarchical/arithmetic)', true);
      case 0xda: {
        if (!frameSeen) throw new ImageDecodeError('JPG ไม่มี SOF');
        const ns = b[s];
        if (ns < 1 || ns > comps.length) throw new ImageDecodeError('SOS ของ JPG ไม่ถูกต้อง');
        const sc: JComp[] = [];
        for (let i = 0; i < ns; i++) {
          const cid = b[s + 1 + i * 2];
          const c = comps.find((x) => x.id === cid);
          if (!c) throw new ImageDecodeError('JPG อ้างช่องสีที่ไม่มี');
          c.td = b[s + 2 + i * 2] >> 4;
          c.ta = b[s + 2 + i * 2] & 15;
          if (!c.q) {
            const t = qt[c.tq];
            if (!t) throw new ImageDecodeError('JPG ไม่มีตาราง Quantization');
            c.q = t.slice();
          }
          sc.push(c);
        }
        const p = s + 1 + ns * 2;
        const sp: ScanParams = progressive
          ? { progressive: true, ss: b[p], se: b[p + 1], ah: b[p + 2] >> 4, al: b[p + 2] & 15 }
          : { progressive: false, ss: 0, se: 63, ah: 0, al: 0 };
        if (sp.progressive) {
          if (sp.se > 63 || sp.ss > sp.se || sp.al > 13 || (sp.ss === 0 && sp.se !== 0) || (sp.ss > 0 && ns !== 1)) {
            throw new ImageDecodeError('พารามิเตอร์ scan ของ JPG progressive ไม่ถูกต้อง');
          }
        }
        pos = decodeScan(b, e, sc, sp, dcT, acT, restart, mcusX, mcusY);
        scanned = true;
        continue;
      }
      default:
        break;
    }
    pos = e;
  }
  if (!frameSeen || !scanned) throw new ImageDecodeError('JPG ไม่มีข้อมูลภาพ');

  // IDCT ทุกบล็อก (ช่องที่ไม่มี scan เลยถือว่าเสีย)
  const inp = new Float64Array(64);
  const ws = new Float64Array(64);
  for (const c of comps) {
    if (!c.q) throw new ImageDecodeError('JPG ขาดข้อมูลบางช่องสี');
    c.plane = new Uint8Array(c.planeW * c.bh * 8);
    const q = c.q;
    for (let by = 0; by < c.bh; by++) {
      for (let bx = 0; bx < c.bw; bx++) {
        const o = (by * c.bw + bx) * 64;
        for (let i = 0; i < 64; i++) inp[i] = c.coefs[o + i] * q[i];
        idctIslow(inp, ws, c.plane, by * 8 * c.planeW + bx * 8, c.planeW);
      }
    }
    c.coefs = new Int16Array(0);
  }

  const rgbDirect = comps.length === 3 && (adobe === 0 || (!jfif && adobe === null && comps[0].id === 0x52 && comps[1].id === 0x47 && comps[2].id === 0x42));
  const full = comps.map((c) => upsample(c, width, height, hmax, vmax));
  const n = width * height;
  if (comps.length === 1) {
    const g = full[0];
    for (let i = 0; i < n; i++) sink(g[i], g[i], g[i]);
  } else {
    const [a, bb, cc] = full;
    for (let i = 0; i < n; i++) {
      if (rgbDirect) sink(a[i], bb[i], cc[i]);
      else {
        // แปลง YCbCr → RGB แบบจุดตรึง 16 บิตเหมือน libjpeg (jdcolor.c)
        const y = a[i];
        const cb = bb[i] - 128;
        const cr = cc[i] - 128;
        sink(
          clampByte(y + ((91881 * cr + 32768) >> 16)),
          clampByte(y + ((-22554 * cb - 46802 * cr + 32768) >> 16)),
          clampByte(y + ((116130 * cb + 32768) >> 16)),
        );
      }
    }
  }
  return { width, height };
}

/** ถอดรหัส 1 scan ลง coefs ของแต่ละช่อง (baseline หรือ progressive: DC first/refine, AC first/refine) */
function decodeScan(
  b: Uint8Array,
  start: number,
  sc: JComp[],
  sp: ScanParams,
  dcT: Array<Huff | undefined>,
  acT: Array<Huff | undefined>,
  restart: number,
  mcusX: number,
  mcusY: number,
): number {
  let pos = start;
  let bitBuf = 0;
  let bitCnt = 0;
  let eobrun = 0;
  const readBit = (): number => {
    if (bitCnt === 0) {
      if (pos >= b.length) throw new ImageDecodeError('ข้อมูล JPG ไม่ครบ');
      let byte = b[pos];
      if (byte === 0xff) {
        const nx = b[pos + 1];
        if (nx === 0x00) pos += 2;
        else byte = 0; // เจอ marker: เติม 0
      } else pos++;
      bitBuf = byte;
      bitCnt = 8;
    }
    bitCnt--;
    return (bitBuf >> bitCnt) & 1;
  };
  const receive = (n: number): number => {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 1) | readBit();
    return v;
  };
  const extend = (v: number, n: number): number => (n === 0 ? 0 : v < 1 << (n - 1) ? v - (1 << n) + 1 : v);
  const decodeHuff = (h: Huff): number => {
    let code = 0;
    for (let l = 1; l <= 16; l++) {
      code = (code << 1) | readBit();
      if (h.maxcode[l] >= 0 && code <= h.maxcode[l]) return h.values[h.valptr[l] + code - h.mincode[l]];
    }
    throw new ImageDecodeError('รหัส Huffman ของ JPG เสีย');
  };
  const needDc = (c: JComp): Huff => {
    const t = dcT[c.td];
    if (!t) throw new ImageDecodeError('JPG ไม่มีตาราง Huffman');
    return t;
  };
  const needAc = (c: JComp): Huff => {
    const t = acT[c.ta];
    if (!t) throw new ImageDecodeError('JPG ไม่มีตาราง Huffman');
    return t;
  };

  const { ss, se, ah, al } = sp;
  const p1 = 1 << al;
  const m1 = -1 << al;

  // baseline: DC + AC ใน scan เดียว
  const baseline = (c: JComp, blk: Int16Array, o: number) => {
    const dc = needDc(c);
    const ac = needAc(c);
    const t = decodeHuff(dc);
    c.pred += t === 0 ? 0 : extend(receive(t), t);
    blk[o] = c.pred;
    let k = 1;
    while (k < 64) {
      const rs = decodeHuff(ac);
      const sz = rs & 15;
      const r = rs >> 4;
      if (sz === 0) {
        if (r === 15) {
          k += 16;
          continue;
        }
        break;
      }
      k += r;
      if (k > 63) break;
      blk[o + ZIGZAG[k]] = extend(receive(sz), sz);
      k++;
    }
  };
  const dcFirst = (c: JComp, blk: Int16Array, o: number) => {
    const t = decodeHuff(needDc(c));
    c.pred += t === 0 ? 0 : extend(receive(t), t);
    blk[o] = c.pred * p1;
  };
  const dcRefine = (_c: JComp, blk: Int16Array, o: number) => {
    if (readBit()) blk[o] |= p1;
  };
  const acFirst = (c: JComp, blk: Int16Array, o: number) => {
    if (eobrun > 0) {
      eobrun--;
      return;
    }
    const ac = needAc(c);
    for (let k = ss; k <= se; k++) {
      const rs = decodeHuff(ac);
      const sz = rs & 15;
      const r = rs >> 4;
      if (sz === 0) {
        if (r < 15) {
          eobrun = (1 << r) - 1;
          if (r) eobrun += receive(r);
          break;
        }
        k += 15;
        continue;
      }
      k += r;
      if (k > 63) break;
      blk[o + ZIGZAG[k]] = extend(receive(sz), sz) * p1;
    }
  };
  // ตาม decode_mcu_AC_refine ของ libjpeg (jdphuff.c)
  const acRefine = (c: JComp, blk: Int16Array, o: number) => {
    let k = ss;
    if (eobrun === 0) {
      const ac = needAc(c);
      for (; k <= se; k++) {
        const rs = decodeHuff(ac);
        let r = rs >> 4;
        let sz = rs & 15;
        if (sz) {
          if (sz !== 1) throw new ImageDecodeError('ข้อมูล JPG progressive เสีย');
          sz = readBit() ? p1 : m1;
        } else if (r !== 15) {
          eobrun = 1 << r;
          if (r) eobrun += receive(r);
          break;
        }
        do {
          const at = o + ZIGZAG[k];
          const v = blk[at];
          if (v !== 0) {
            if (readBit() && (v & p1) === 0) blk[at] = v >= 0 ? v + p1 : v + m1;
          } else {
            if (--r < 0) break;
          }
          k++;
        } while (k <= se);
        if (sz && k <= 63) blk[o + ZIGZAG[k]] = sz;
      }
    }
    if (eobrun > 0) {
      for (; k <= se; k++) {
        const at = o + ZIGZAG[k];
        const v = blk[at];
        if (v !== 0 && readBit() && (v & p1) === 0) blk[at] = v >= 0 ? v + p1 : v + m1;
      }
      eobrun--;
    }
  };

  const fn = !sp.progressive ? baseline : ss === 0 ? (ah === 0 ? dcFirst : dcRefine) : ah === 0 ? acFirst : acRefine;
  const run = (c: JComp, row: number, col: number) => {
    if (row >= c.bh || col >= c.bw) return;
    fn(c, c.coefs, (row * c.bw + col) * 64);
  };

  const single = sc.length === 1;
  const total = single ? sc[0].blocksPerLine * sc[0].blocksPerCol : mcusX * mcusY;
  for (const c of sc) c.pred = 0;
  for (let m = 0; m < total; m++) {
    if (restart && m > 0 && m % restart === 0) {
      bitCnt = 0;
      while (pos + 1 < b.length && !(b[pos] === 0xff && b[pos + 1] >= 0xd0 && b[pos + 1] <= 0xd7)) pos++;
      if (pos + 1 < b.length) pos += 2;
      for (const c of sc) c.pred = 0;
      eobrun = 0;
    }
    if (single) {
      const c = sc[0];
      run(c, Math.floor(m / c.blocksPerLine), m % c.blocksPerLine);
    } else {
      const my = Math.floor(m / mcusX);
      const mx = m % mcusX;
      for (const c of sc) {
        for (let v = 0; v < c.v; v++) for (let h = 0; h < c.h; h++) run(c, my * c.v + v, mx * c.h + h);
      }
    }
  }
  // ไปยัง marker ถัดไป (ข้าม byte stuffing และ RST)
  while (pos + 1 < b.length) {
    if (b[pos] === 0xff && b[pos + 1] !== 0x00 && !(b[pos + 1] >= 0xd0 && b[pos + 1] <= 0xd7) && b[pos + 1] !== 0xff) break;
    pos++;
  }
  return pos;
}

// ───────────────────────────── G1 G2 G3 ─────────────────────────────

export const BATCH_MIN = 1;
export const BATCH_MAX = 30;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const TEXT_MIN_CHARS = 1;
export const TEXT_MAX_CHARS = 500;
export const URGENT_MAX = 5;

export function urgentMax(opts?: RuleOptions): number {
  return mode(opts) ? URGENT_MAX + 1 : URGENT_MAX;
}

export type RuleCheck = { ok: true } | { ok: false; status: number; code: string; message: string };

function reject(status: number, code: string, message: string): RuleCheck {
  return { ok: false, status, code, message };
}
const PASS: RuleCheck = { ok: true };

/** G1: 1–30 รายการ */
export function checkBatchSize(n: number): RuleCheck {
  if (n < BATCH_MIN) return reject(422, 'G1', 'ต้องเลือกอย่างน้อย 1 ภาพ');
  if (n > BATCH_MAX) return reject(422, 'G1', `ส่งได้ไม่เกิน ${BATCH_MAX} ภาพต่อชุด`);
  return PASS;
}

/** G2 (ภาพ): JPG/PNG ตาม magic bytes และ ≤ 5,242,880 ไบต์ */
export function checkImageFile(name: string, size: number, bytes?: Uint8Array): RuleCheck {
  if (size > MAX_IMAGE_BYTES) return reject(422, 'G2', `ไฟล์ ${name} ใหญ่เกิน 5 MB`);
  if (size <= 0) return reject(422, 'G2', `ไฟล์ ${name} ว่างเปล่า`);
  if (bytes && !detectImageType(bytes)) return reject(422, 'G2', `ไฟล์ ${name} ไม่ใช่ JPG หรือ PNG`);
  return PASS;
}

/** G2 (ข้อความ): 1–500 ตัวอักษร */
export function checkTextItem(text: string): RuleCheck {
  const n = codePointLength(text ?? '');
  if (n < TEXT_MIN_CHARS) return reject(422, 'G2', 'ข้อความต้องไม่ว่าง');
  if (n > TEXT_MAX_CHARS) return reject(422, 'G2', `ข้อความยาวได้ไม่เกิน ${TEXT_MAX_CHARS} ตัวอักษร`);
  return PASS;
}

/** G3: ชุดด่วนไม่เกิน 5 รายการ */
export function checkUrgent(n: number, urgent: boolean, opts?: RuleOptions): RuleCheck {
  if (urgent && n > urgentMax(opts)) return reject(422, 'G3', `ชุดด่วนส่งได้ไม่เกิน ${URGENT_MAX} ภาพ`);
  return PASS;
}

export interface BatchFileInput {
  name: string;
  size: number;
  bytes?: Uint8Array;
}

export type BatchCheck =
  | { ok: true; images: Array<ImageInfo | null> }
  | { ok: false; status: number; code: string; message: string };

function decodeFailed(name: string): BatchCheck {
  return { ok: false, status: 422, code: 'G2', message: `ไฟล์ ${name} เปิดเป็นภาพไม่ได้` };
}

/**
 * G1 → G2 (รวม decode ได้จริง และคิด S W P) → G3 · ผิดข้อใดปฏิเสธทั้งชุด
 * ไฟล์ที่ส่ง bytes มาต้องถอดรหัสได้จริงทุกไฟล์ (PNG, JPG baseline/progressive) ถ้าถอดไม่ได้ → 422 G2
 * images[i] เป็น null เฉพาะเมื่อผู้เรียกไม่ได้ส่ง bytes ของไฟล์นั้น (ตรวจแค่ชื่อ/ขนาดล่วงหน้า)
 */
export function validateBatch(input: { files: readonly BatchFileInput[]; urgent: boolean }, opts?: RuleOptions): BatchCheck {
  const n = input.files.length;
  const g1 = checkBatchSize(n);
  if (!g1.ok) return g1;
  const images: Array<ImageInfo | null> = [];
  for (const f of input.files) {
    const g2 = checkImageFile(f.name, f.size, f.bytes);
    if (!g2.ok) return g2;
    if (!f.bytes) {
      images.push(null);
      continue;
    }
    try {
      images.push(analyzeImage(f.bytes));
    } catch {
      return decodeFailed(f.name);
    }
  }
  const g3 = checkUrgent(n, input.urgent, opts);
  if (!g3.ok) return g3;
  return { ok: true, images };
}

/** เหมือน validateBatch แต่ใช้ analyzeImageAsync (ลอง sharp ต่อสำหรับ JPG ชนิดหายาก) · ถอดไม่ได้ → 422 G2 */
export async function validateBatchAsync(
  input: { files: readonly BatchFileInput[]; urgent: boolean },
  opts?: RuleOptions,
): Promise<BatchCheck> {
  const n = input.files.length;
  const g1 = checkBatchSize(n);
  if (!g1.ok) return g1;
  const images: Array<ImageInfo | null> = [];
  for (const f of input.files) {
    const g2 = checkImageFile(f.name, f.size, f.bytes);
    if (!g2.ok) return g2;
    if (!f.bytes) {
      images.push(null);
      continue;
    }
    try {
      images.push(await analyzeImageAsync(f.bytes));
    } catch {
      return decodeFailed(f.name);
    }
  }
  const g3 = checkUrgent(n, input.urgent, opts);
  if (!g3.ok) return g3;
  return { ok: true, images };
}

export const URGENT_STREAK_MAX = 4;

/** G4: เลือกด่วนเมื่อมีด่วนรอ และ (ไม่มีปกติรอ หรือด่วนติดกันยังไม่ถึง 4) */
export function chooseNextKind(s: { urgentWaiting: boolean; normalWaiting: boolean; urgentStreak: number }): 'urgent' | 'normal' | null {
  if (s.urgentWaiting && (!s.normalWaiting || s.urgentStreak < URGENT_STREAK_MAX)) return 'urgent';
  if (s.normalWaiting) return 'normal';
  return null;
}
export function nextUrgentStreak(streak: number, picked: 'urgent' | 'normal'): number {
  return picked === 'urgent' ? streak + 1 : 0;
}

export const MAX_ATTEMPTS = 3;
export const ATTEMPT_TIMEOUT_MS = 60_000;

/** G5: หลังล้มเหลวครั้งที่ attempts (นับรวมครั้งนี้) */
export function afterFailure(attempts: number): 'RETRY' | 'ERROR' {
  return attempts >= MAX_ATTEMPTS ? 'ERROR' : 'RETRY';
}

// ───────────────────────────── G6 ─────────────────────────────

export const QUEUE_CAP = 200;

/** Retry-After = max(60, ⌈(P + n − 200) ÷ 8⌉ × 60) วินาที */
export function retryAfterSeconds(pending: number, n: number): number {
  const over = pending + n - QUEUE_CAP;
  return Math.max(60, Math.ceil(over / 8) * 60);
}

export type QueueCheck = { ok: true } | { ok: false; status: 429; code: 'G6'; retryAfter: number; message: string };

/** G6: ชุดปกติรับเมื่อ P + n ≤ 200 · ชุดด่วนไม่ถูกตรวจ */
export function checkQueueCapacity(pending: number, n: number, urgent: boolean): QueueCheck {
  if (urgent) return { ok: true };
  if (pending + n <= QUEUE_CAP) return { ok: true };
  const retryAfter = retryAfterSeconds(pending, n);
  return { ok: false, status: 429, code: 'G6', retryAfter, message: `คิวเต็ม กรุณาลองใหม่ใน ${retryAfter} วินาที` };
}

// ───────────────────────────── G12 ─────────────────────────────

export type Role = 'staff' | 'reviewer' | 'admin';
export type Action = 'submit' | 'view_results' | 'view_all_units' | 'view_batch' | 'override' | 'view_report' | 'export_csv' | 'view_telemetry';

const PERMS: Readonly<Record<Role, readonly Action[]>> = {
  staff: ['submit', 'view_results', 'view_batch'],
  reviewer: ['view_results', 'view_all_units', 'view_batch', 'override', 'view_report', 'export_csv'],
  admin: ['view_telemetry'],
};

export function can(role: Role | string | null | undefined, action: Action): boolean {
  if (!role || !(role in PERMS)) return false;
  return PERMS[role as Role].includes(action);
}

/** staff เห็นเฉพาะหน่วยงานตัวเอง · reviewer เห็นทุกหน่วยงาน · admin ไม่เห็นผล */
export function canViewUnit(user: { role: Role | string; unit?: string | null }, unit: string): boolean {
  if (can(user.role, 'view_all_units')) return true;
  if (!can(user.role, 'view_results')) return false;
  return !!user.unit && user.unit === unit;
}

// ───────────────────────────── G8 ─────────────────────────────

export const OVERRIDE_REASON_MIN = 10;
export const OVERRIDE_TARGETS: readonly FinalStatus[] = FINAL_STATUSES;

export function validateOverride(input: {
  role: Role | string | null | undefined;
  reason: string | null | undefined;
  newStatus: string | null | undefined;
  currentStatus?: string | null;
}): RuleCheck {
  if (!can(input.role, 'override')) return reject(403, 'G8', 'เฉพาะผู้ตรวจทานเท่านั้นที่แก้ผลได้');
  if (input.currentStatus != null && !isFinalStatus(input.currentStatus))
    return reject(409, 'G8', 'รายการนี้ยังประมวลผลไม่เสร็จ');
  if (!input.newStatus || !isFinalStatus(input.newStatus)) return reject(422, 'G8', 'สถานะใหม่ไม่ถูกต้อง');
  if (codePointLength(input.reason ?? '') < OVERRIDE_REASON_MIN)
    return reject(422, 'G8', `เหตุผลต้องยาวอย่างน้อย ${OVERRIDE_REASON_MIN} ตัวอักษร`);
  return PASS;
}

// ───────────────────────────── G9 G10 G11 ─────────────────────────────

/** เกณฑ์สีแดงของโจทย์: อัตราปกติ < 50.0 (เก็บเป็นสิบเท่า) */
export const OK_RATE_RED_BELOW_X10 = 500;

/** G9: OK ÷ (OK + WARN + ALERT) × 100 ปัดครึ่งขึ้น 1 ตำแหน่ง → คืนค่า ×10 เป็นจำนวนเต็ม · ตัวหาร 0 → null */
export function okRateX10(ok: number, warn: number, alert: number): number | null {
  const d = ok + warn + alert;
  if (d <= 0) return null;
  return Math.floor((2000 * ok + d) / (2 * d));
}

export function formatOkRate(x10: number | null): string {
  if (x10 === null) return 'NA';
  return `${Math.floor(x10 / 10)}.${x10 % 10}`;
}

/** G10: ต่ำกว่าเกณฑ์ → red · NA → none */
export function reportAlert(x10: number | null): 'red' | 'none' {
  return x10 !== null && x10 < OK_RATE_RED_BELOW_X10 ? 'red' : 'none';
}

export interface StatusCounts {
  ok: number;
  warn: number;
  alert: number;
  invalid: number;
  error: number;
  pending: number;
  /** จำนวนที่ได้สถานะสุดท้ายแล้ว */
  total: number;
}

export function countStatuses(statuses: Iterable<string>): StatusCounts {
  const c: StatusCounts = { ok: 0, warn: 0, alert: 0, invalid: 0, error: 0, pending: 0, total: 0 };
  for (const s of statuses) {
    switch (s) {
      case 'OK': c.ok++; break;
      case 'WARN': c.warn++; break;
      case 'ALERT': c.alert++; break;
      case 'INVALID': c.invalid++; break;
      case 'ERROR': c.error++; break;
      default: c.pending++; continue;
    }
    c.total++;
  }
  return c;
}

export interface ReportRow extends StatusCounts {
  date: string;
  unit: string;
  okRateX10: number | null;
  okRate: string;
  alertColor: 'red' | 'none';
}

export function buildReportRow(date: string, unit: string, statuses: Iterable<string>): ReportRow {
  const c = countStatuses(statuses);
  const x10 = okRateX10(c.ok, c.warn, c.alert);
  return { ...c, date, unit, okRateX10: x10, okRate: formatOkRate(x10), alertColor: reportAlert(x10) };
}

export const REPORT_CSV_COLUMNS = ['date', 'unit', 'total', 'ok', 'warn', 'alert', 'invalid', 'error', 'ok_rate'] as const;

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** G11 */
export function reportCsv(rows: readonly ReportRow[]): string {
  const lines = [REPORT_CSV_COLUMNS.join(',')];
  for (const r of rows) {
    lines.push([r.date, r.unit, r.total, r.ok, r.warn, r.alert, r.invalid, r.error, r.okRate].map(csvCell).join(','));
  }
  return lines.join('\n') + '\n';
}

/** วันที่ (YYYY-MM-DD) ตามเวลา Asia/Bangkok (UTC+7 ไม่มี DST) */
export function bangkokDate(d: Date | string | number = new Date()): string {
  const t = new Date(d).getTime() + 7 * 3600 * 1000;
  return new Date(t).toISOString().slice(0, 10);
}

// ───────────────────────────── batch-summary ─────────────────────────────

export interface SummaryItemInput {
  status: string;
  p_pct: number | null | undefined;
  seq: number | null | undefined;
  summary_th?: string | null;
  item?: string | null;
}

export interface SummaryTop {
  rank: number;
  p_pct: number;
  seq: number | null;
  summary_th: string;
  item: string | null;
}

export interface BatchSummary {
  counts: StatusCounts;
  top: SummaryTop[];
}

export const SUMMARY_TOP_N = 3;

/** นับต่อสถานะ (สถานะปัจจุบันหลังแก้ผล) + 3 รายการ p_pct สูงสุด (เท่ากันเรียงตาม data-seq น้อยไปมาก) */
export function buildBatchSummary(items: readonly SummaryItemInput[]): BatchSummary {
  const counts = countStatuses(items.map((i) => i.status));
  const ranked = items
    .map((it, idx) => ({ it, idx }))
    .filter(({ it }) => typeof it.p_pct === 'number' && Number.isFinite(it.p_pct))
    .sort((a, b) => {
      const dp = (b.it.p_pct as number) - (a.it.p_pct as number);
      if (dp !== 0) return dp;
      const sa = a.it.seq ?? Number.MAX_SAFE_INTEGER;
      const sb = b.it.seq ?? Number.MAX_SAFE_INTEGER;
      if (sa !== sb) return sa - sb;
      return a.idx - b.idx;
    })
    .slice(0, SUMMARY_TOP_N);
  return {
    counts,
    top: ranked.map(({ it }, i) => ({
      rank: i + 1,
      p_pct: it.p_pct as number,
      seq: it.seq ?? null,
      summary_th: it.summary_th ?? '',
      item: it.item ?? null,
    })),
  };
}
