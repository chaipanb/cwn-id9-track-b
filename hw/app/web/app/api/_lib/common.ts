/**
 * StormEye · ส่วนกลางของ API routes (B07): Test API guard · แปลงแถว items เป็น JSON ของหน้าเว็บ · วันที่ Bangkok
 */
import { NextResponse } from 'next/server';
import { bangkokDate } from '../../../lib/rules';
import { jsonError } from './auth';

/** Test API: ปิดอยู่ (ENABLE_TEST_API≠1) → 404 · key ผิด/ไม่มี → 403 */
export function testApiGuard(req: Request): NextResponse | null {
  if (process.env.ENABLE_TEST_API !== '1') return jsonError(404, 'not found');
  const want = process.env.TEST_KEY || 'hw-test-key';
  if (req.headers.get('x-test-key') !== want) return jsonError(403, 'X-Test-Key ไม่ถูกต้อง');
  return null;
}

/** คอลัมน์ที่หน้าเว็บใช้ (ไม่ดึง image_bytes / raw_response ที่ใหญ่) */
export const ITEM_COLUMNS = `
  i.id, i.batch_id, i.unit, i.urgent, i.enqueue_order, i.file_name, i.mime_type, i.size_bytes,
  i.width_px, i.height_px, i.short_side_px, i.white_px, i.total_px,
  i.status, i.original_status, i.dispatch_seq, i.attempts,
  i.label, i.conf_pct, i.p_pct, i.summary_th, i.summary_len,
  i.x_upstream, i.x_request_id, i.error_message, i.created_at, i.completed_at`;

export interface ItemJson {
  id: string;
  batch_id: string;
  unit: string;
  urgent: boolean;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  S: number | null;
  W: number | null;
  P: number | null;
  status: string;
  original_status: string | null;
  seq: number | null;
  attempts: number;
  label: string | null;
  conf_pct: number | null;
  p_pct: number | null;
  summary_th: string | null;
  summary_len: number | null;
  upstream: string | null;
  request_id: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
  submit_date: string;
  image_url: string;
  overridden: boolean;
  /** การแก้ผลล่าสุด (G8/FR-12): ผู้แก้ · เวลา · เหตุผล · ไม่เคยแก้ = null */
  override_by: string | null;
  override_at: string | null;
  override_reason: string | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown): string | null => (v ? new Date(v as string).toISOString() : null);

export function itemJson(r: any): ItemJson {
  return {
    id: r.id,
    batch_id: r.batch_id,
    unit: r.unit,
    urgent: !!r.urgent,
    file_name: r.file_name,
    mime_type: r.mime_type,
    size_bytes: Number(r.size_bytes),
    width: num(r.width_px),
    height: num(r.height_px),
    S: num(r.short_side_px),
    W: num(r.white_px),
    P: num(r.total_px),
    status: r.status,
    original_status: r.original_status ?? null,
    seq: num(r.dispatch_seq),
    attempts: Number(r.attempts ?? 0),
    label: r.label ?? null,
    conf_pct: num(r.conf_pct),
    p_pct: num(r.p_pct),
    summary_th: r.summary_th ?? null,
    summary_len: num(r.summary_len),
    upstream: r.x_upstream ?? null,
    request_id: r.x_request_id ?? null,
    error_message: r.error_message ?? null,
    created_at: iso(r.created_at) as string,
    completed_at: iso(r.completed_at),
    submit_date: bangkokDate(r.created_at),
    image_url: `/api/results/${r.id}/image`,
    overridden: !!r.overridden,
    override_by: r.override_by ?? null,
    override_at: iso(r.override_at),
    override_reason: r.override_reason ?? null,
  };
}

/** ตรวจรูปแบบ YYYY-MM-DD และเป็นวันจริง */
export function isIsoDate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NO_STORE = { 'Cache-Control': 'no-store' };
