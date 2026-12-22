/**
 * StormEye · GET /api/report/csv?date=YYYY-MM-DD (G11) · B07
 * คอลัมน์ตามลำดับ date,unit,total,ok,warn,alert,invalid,error,ok_rate · ตัวเลขชุดเดียวกับ /api/report (report-row)
 * G12: ผู้ตรวจทานเท่านั้น
 */
import { type NextRequest } from 'next/server';
import { reportCsv } from '../../../../lib/rules';
import { requireUser, jsonError } from '../../_lib/auth';
import { csvResponse, loadReport, reportDateParam } from '../../_lib/report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const g = await requireUser(req, 'export_csv');
  if (g.res) return g.res;
  const date = reportDateParam(req.nextUrl.searchParams.get('date'));
  if (!date) return jsonError(400, 'วันที่ต้องอยู่ในรูปแบบ YYYY-MM-DD');
  return csvResponse(date, reportCsv(await loadReport(date)));
}
