/**
 * StormEye · รายงานรายวัน (G9 · G10 · G11) ใช้ร่วมระหว่าง /api/report และ /api/report/csv (B07)
 * - วันของรายการ = วันที่ส่ง (items.created_at) ตามเวลา Asia/Bangkok
 * - นับจากสถานะปัจจุบัน (หลังแก้ผล) · total = OK+WARN+ALERT+INVALID+ERROR (ไม่นับที่ยังรอ)
 * - 1 แถวต่อหน่วยงาน (ทุกหน่วยงานในตาราง units แม้ไม่มีรายการ → ok_rate NA)
 */
import { bangkokDate, buildReportRow, type ReportRow } from '../../../lib/rules';
import { q } from './db';
import { isIsoDate } from './common';

export function reportDateParam(raw: string | null): string | null {
  if (!raw) return bangkokDate();
  return isIsoDate(raw) ? raw : null;
}

export async function loadReport(date: string): Promise<ReportRow[]> {
  const units = await q<{ code: string }>(`SELECT code FROM units ORDER BY code`);
  const counts = await q<{ unit: string; status: string; n: number }>(
    `SELECT unit, status, count(*)::int AS n
       FROM items
      WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Bangkok')
        AND created_at <  (($1::date + 1)::timestamp AT TIME ZONE 'Asia/Bangkok')
      GROUP BY unit, status`,
    [date],
  );
  const byUnit = new Map<string, string[]>();
  for (const u of units) byUnit.set(u.code, []);
  for (const c of counts) {
    const list = byUnit.get(c.unit) ?? [];
    for (let i = 0; i < c.n; i++) list.push(c.status);
    byUnit.set(c.unit, list);
  }
  return [...byUnit.keys()].sort().map((unit) => buildReportRow(date, unit, byUnit.get(unit)!));
}

export function reportRowJson(r: ReportRow) {
  return {
    date: r.date,
    unit: r.unit,
    total: r.total,
    ok: r.ok,
    warn: r.warn,
    alert: r.alert,
    invalid: r.invalid,
    error: r.error,
    pending: r.pending,
    ok_rate: r.okRate,
    ok_rate_x10: r.okRateX10,
    alert_color: r.alertColor,
  };
}

export function csvResponse(date: string, body: string): Response {
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="stormeye-report-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
