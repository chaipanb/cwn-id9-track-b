/**
 * StormEye · ตัวเชื่อม PostgreSQL ของ API routes (B07)
 *
 * - pool เดียวต่อโปรเซส (เก็บใน globalThis กันสร้างซ้ำตอน dev hot-reload)
 * - withTx(): BEGIN/COMMIT/ROLLBACK ครบในที่เดียว
 * - ensureReady(): รัน db/schema.sql (idempotent ทั้งไฟล์) + seed หน่วยงานและ 4 บัญชีถ้ายังไม่มี
 *   เพื่อให้ /api/health ตอบ ok ได้แม้ migrate/seed ของ B03 ยังไม่ถูกเรียก · ถ้า B03 seed ไปแล้ว ส่วนนี้ไม่แตะแถวเดิม
 */
import { Pool, type PoolClient, type QueryResultRow } from 'pg';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** advisory lock ตาม DESIGN §3: 9006 = รับชุด (G6) · 9004 = หยิบงานของ Dispatcher (G4) */
export const LOCK_SUBMIT = 9006;
export const LOCK_DISPATCH = 9004;

type G = typeof globalThis & { __stormeyePool?: Pool; __stormeyeReady?: Promise<void> | null };
const g = globalThis as G;

export function pool(): Pool {
  if (!g.__stormeyePool) {
    g.__stormeyePool = new Pool({
      connectionString: process.env.DATABASE_URL || 'postgres://stormeye:stormeye@localhost:5432/stormeye',
      max: Number(process.env.PG_POOL_MAX || 10),
    });
    g.__stormeyePool.on('error', (e) => console.error('[db] idle client error', e.message));
  }
  return g.__stormeyePool;
}

export async function q<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool().query<T>(text, params as any[]);
  return r.rows;
}

export async function withTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    try {
      await c.query('ROLLBACK');
    } catch {
      /* ignore */
    }
    throw e;
  } finally {
    c.release();
  }
}

/** ใช้โยนออกจาก withTx เพื่อ ROLLBACK แล้วตอบผลที่กำหนด (เช่น 429 ของ G6) */
export class TxAbort<T = unknown> extends Error {
  payload: T;
  constructor(payload: T) {
    super('tx-abort');
    this.payload = payload;
  }
}

// ───────────────────────────── migrate + seed ─────────────────────────────

export const TEST_PASSWORD = 'Hw-test-pass';
export const SEED_USERS: ReadonlyArray<{ username: string; role: 'staff' | 'reviewer' | 'admin'; unit: string | null }> = [
  { username: 'staff1', role: 'staff', unit: 'U1' },
  { username: 'staff2', role: 'staff', unit: 'U2' },
  { username: 'reviewer1', role: 'reviewer', unit: null },
  { username: 'admin1', role: 'admin', unit: null },
];

function schemaPath(): string | null {
  const cands = [
    process.env.SCHEMA_PATH,
    path.join(process.cwd(), 'db', 'schema.sql'),
    path.join(process.cwd(), 'web', 'db', 'schema.sql'),
    '/app/db/schema.sql',
  ].filter(Boolean) as string[];
  return cands.find((p) => existsSync(p)) ?? null;
}

async function migrateAndSeed(): Promise<void> {
  const c = await pool().connect();
  try {
    // กันหลายคำขอแรกรัน schema พร้อมกัน
    await c.query('SELECT pg_advisory_lock(9001)');
    try {
      const has = await c.query(`SELECT to_regclass('public.items') IS NOT NULL AS ok`);
      const sp = schemaPath();
      if (sp) {
        // schema.sql ใช้ IF NOT EXISTS / ON CONFLICT ทั้งไฟล์ → รันซ้ำได้
        await c.query(readFileSync(sp, 'utf8'));
      } else if (!has.rows[0]?.ok) {
        throw new Error('schema.sql not found and tables missing');
      }
      await c.query(`INSERT INTO dispatcher_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING`);
      await c.query(
        `INSERT INTO units (code, name) VALUES ('U1', 'พื้นที่ชายฝั่ง'), ('U2', 'พื้นที่ตอนใน')
         ON CONFLICT (code) DO NOTHING`,
      );
      for (const u of SEED_USERS) {
        // bcrypt ผ่าน pgcrypto (schema เปิด extension ไว้แล้ว) · ไม่ทับบัญชีที่ B03 seed ไว้
        await c.query(
          `INSERT INTO users (username, password_hash, role, unit)
           VALUES ($1, crypt($2, gen_salt('bf', 8)), $3, $4)
           ON CONFLICT (username) DO NOTHING`,
          [u.username, TEST_PASSWORD, u.role, u.unit],
        );
      }
    } finally {
      await c.query('SELECT pg_advisory_unlock(9001)');
    }
  } finally {
    c.release();
  }
}

/** เรียกได้ทุกครั้ง · ทำงานจริงครั้งเดียวต่อโปรเซส (ล้มเหลว → ลองใหม่ในคำขอถัดไป) */
export function ensureReady(): Promise<void> {
  if (!g.__stormeyeReady) {
    g.__stormeyeReady = migrateAndSeed().catch((e) => {
      g.__stormeyeReady = null;
      throw e;
    });
  }
  return g.__stormeyeReady;
}

/**
 * ปลุก worker ของ Dispatcher (B06) ทันทีหลังรับชุด/เปิด/reset · ใช้ globalThis.__stormeyeDispatcherWake
 * ที่ web/dispatcher/index.ts ลงทะเบียนไว้ (ไม่ import โมดูล dispatcher เข้ามาใน route) · ไม่มี worker → ไม่ทำอะไร
 */
export function kickDispatcher(): void {
  const wakers = (globalThis as { __stormeyeDispatcherWake?: Set<() => void> }).__stormeyeDispatcherWake;
  if (!wakers) return;
  for (const w of [...wakers]) {
    try {
      w();
    } catch {
      /* ignore */
    }
  }
}
