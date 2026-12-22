/**
 * StormEye · GET /api/report?date=YYYY-MM-DD (G9 · G10) · B07
 * ไม่ใส่ date → วันนี้ตาม Asia/Bangkok · ?format=csv → CSV เหมือน /api/report/csv
 * G12: ผู้ตรวจทานเท่านั้น (ไม่ล็อกอิน 401 · อื่น 403)
 */
import { NextResponse, type NextRequest } from 'next/server';
import { reportCsv } from '../../../lib/rules';
import { requireUser, jsonError } from '../_lib/auth';
import { NO_STORE } from '../_lib/common';
import { csvResponse, loadReport, reportDateParam, reportRowJson } from '../_lib/report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const wantCsv = sp.get('format') === 'csv';
  const g = await requireUser(req, wantCsv ? 'export_csv' : 'view_report');
  if (g.res) return g.res;
  const date = reportDateParam(sp.get('date'));
  if (!date) return jsonError(400, 'วันที่ต้องอยู่ในรูปแบบ YYYY-MM-DD');
  const rows = await loadReport(date);
  if (wantCsv) return csvResponse(date, reportCsv(rows));
  return NextResponse.json(
    { ok: true, date, timezone: 'Asia/Bangkok', rows: rows.map(reportRowJson) },
    { headers: NO_STORE },
  );
}

