/**
 * StormEye · /report รายงานรายวัน (B08) · ผู้ตรวจทานเท่านั้น
 * - เปิดมาเป็นวันนี้ตามเวลา Asia/Bangkok (?date=YYYY-MM-DD เลือกวันอื่น)
 * - report-date (input type=date) · report-row 1 แถวต่อหน่วยงาน · report-export-csv (ตัวเลขชุดเดียวกับ /api/report/csv)
 * - report-row: data-unit · data-ok-rate · data-alert (red/none) · data-total · data-n-ok · data-n-warn · data-n-alert
 *   · data-n-invalid · data-n-error
 */
import ReportDate from './ReportDate';
import AutoRefresh from '../_ui/AutoRefresh';
import { callApi, requirePage } from '../_ui/server';
import { GET as reportGET } from '../api/report/route';
import { bangkokDate } from '../../lib/rules';
import { isIsoDate } from '../api/_lib/common';

export const dynamic = 'force-dynamic';

interface ReportRowJson {
  date: string;
  unit: string;
  total: number;
  ok: number;
  warn: number;
  alert: number;
  invalid: number;
  error: number;
  pending: number;
  ok_rate: string;
  ok_rate_x10: number | null;
  alert_color: 'red' | 'none';
}

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function ReportPage({ searchParams }: { searchParams: SP }) {
  await requirePage('/report', 'view_report');
  const sp = await searchParams;
  const today = bangkokDate();
  const raw = first(sp.date);
  const date = isIsoDate(raw) ? raw : today;

  const data = await callApi<{ date: string; rows: ReportRowJson[] }>(
    reportGET,
    `/api/report?date=${date}`,
    `/report?date=${date}`,
  );

  return (
    <>
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <h1 style={{ margin: 0 }}>รายงานรายวันต่อหน่วยงาน</h1>
        <AutoRefresh intervalMs={3000} />
      </div>
      <div className="card">
        <div className="row">
          <ReportDate value={data.date} today={today} />
          <a
            className="btn"
            href={`/api/report/csv?date=${data.date}`}
            download={`stormeye-report-${data.date}.csv`}
            data-testid="report-export-csv"
          >
            ส่งออก CSV
          </a>
          <span className="muted small">
            วันที่ตามเวลา Asia/Bangkok · total = OK+WARN+ALERT+INVALID+ERROR · อัตราปกติ = OK ÷ (OK+WARN+ALERT) ·
            แดงเมื่อต่ำกว่า 50.0
          </span>
        </div>
      </div>

      <div className="table-wrap">
        <table className="grid" data-testid="report-table" data-date={data.date}>
          <thead>
            <tr>
              <th>หน่วยงาน</th>
              <th className="num">total</th>
              <th className="num">OK</th>
              <th className="num">WARN</th>
              <th className="num">ALERT</th>
              <th className="num">INVALID</th>
              <th className="num">ERROR</th>
              <th className="num">รอผล</th>
              <th className="num">อัตราปกติ (%)</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr
                key={r.unit}
                className={r.alert_color === 'red' ? 'red' : undefined}
                data-testid="report-row"
                data-date={r.date}
                data-unit={r.unit}
                data-ok-rate={r.ok_rate}
                data-alert={r.alert_color}
                data-total={r.total}
                data-n-ok={r.ok}
                data-n-warn={r.warn}
                data-n-alert={r.alert}
                data-n-invalid={r.invalid}
                data-n-error={r.error}
                data-n-pending={r.pending}
              >
                <td>{r.unit}</td>
                <td className="num">{r.total}</td>
                <td className="num">{r.ok}</td>
                <td className="num">{r.warn}</td>
                <td className="num">{r.alert}</td>
                <td className="num">{r.invalid}</td>
                <td className="num">{r.error}</td>
                <td className="num muted">{r.pending}</td>
                <td className={`num ${r.alert_color === 'red' ? 'rate-red' : ''}`} data-testid="report-ok-rate">
                  {r.ok_rate}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
