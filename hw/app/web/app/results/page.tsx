/**
 * StormEye · /results (B08)
 * - ทุกรายการที่ผู้ใช้มีสิทธิ์เห็นในหน้าเดียว ไม่แบ่งหน้า (≥ 300 แถว) · รายการใหม่อยู่บน
 *   (ข้อมูลจาก GET /api/results ของ B07: staff เฉพาะหน่วยงานตัวเอง · reviewer ทุกหน่วยงาน · admin → /login?denied)
 * - result-row: data-item · data-unit · data-urgent · data-status · data-original-status · data-seq · data-attempts
 *   · data-upstream · data-request-id (+ data-p-pct · data-label · data-batch-id) และแสดง p_pct กับ summary_th
 * - ผู้ตรวจทานเห็นปุ่ม override-open → กล่องแก้ผล (override-status · override-reason · override-submit · override-error)
 * - รีเฟรชอัตโนมัติทุก 2 วินาที
 */
import ResultsTable, { type ResultItem } from '../_ui/ResultsTable';
import AutoRefresh from '../_ui/AutoRefresh';
import { callApi, requirePage } from '../_ui/server';
import { GET as resultsGET } from '../api/results/route';

export const dynamic = 'force-dynamic';

interface ResultsResponse {
  ok: boolean;
  can_override: boolean;
  count: number;
  items: ResultItem[];
}

type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function ResultsPage({ searchParams }: { searchParams: SP }) {
  const user = await requirePage('/results', 'view_results');
  const sp = await searchParams;

  // ตัวกรองเสริม (ไม่ใส่ = ทุกรายการ): ?unit=U1 (ผู้ตรวจทาน) · ?batch=<uuid>
  const qs = new URLSearchParams();
  const unit = first(sp.unit);
  const batch = first(sp.batch);
  if (unit) qs.set('unit', unit);
  if (batch) qs.set('batch', batch);
  const apiPath = `/api/results${qs.size ? `?${qs}` : ''}`;
  const pagePath = `/results${qs.size ? `?${qs}` : ''}`;

  const data = await callApi<ResultsResponse>(resultsGET, apiPath, pagePath);
  const items = data.items;

  const n = (s: string) => items.filter((i) => i.status === s).length;
  const pending = items.filter((i) => i.status === 'QUEUED' || i.status === 'PROCESSING').length;

  return (
    <>
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <h1 style={{ margin: 0 }}>
          ผลการประเมิน{' '}
          <span className="muted small">
            {user.role === 'reviewer' ? (unit ? `หน่วยงาน ${unit}` : 'ทุกหน่วยงาน') : `หน่วยงาน ${user.unit}`}
            {batch ? ` · ชุด ${batch.slice(0, 8)}` : ''}
          </span>
        </h1>
        <AutoRefresh intervalMs={2000} />
      </div>

      <div className="stats" data-testid="results-stats" data-total={items.length} data-n-pending={pending}>
        <div className="stat">
          <div className="n" data-testid="results-count">{items.length}</div>
          <div className="k">รายการทั้งหมด</div>
        </div>
        {(['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'] as const).map((s) => (
          <div className="stat" key={s}>
            <div className="n">{n(s)}</div>
            <div className="k">{s}</div>
          </div>
        ))}
        <div className="stat">
          <div className="n">{pending}</div>
          <div className="k">รอผล</div>
        </div>
      </div>

      {user.role === 'reviewer' ? (
        <p className="small muted" style={{ marginTop: 0 }}>
          ตัวกรอง:{' '}
          <a href="/results">ทั้งหมด</a> · <a href="/results?unit=U1">U1</a> · <a href="/results?unit=U2">U2</a>
        </p>
      ) : null}

      <ResultsTable
        items={items}
        canOverride={data.can_override}
        emptyText={user.role === 'staff' ? 'ยังไม่มีรายการ · ไปที่หน้า ส่งงาน เพื่อส่งชุดภาพ' : 'ยังไม่มีรายการ'}
      />
    </>
  );
}
