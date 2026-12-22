/**
 * StormEye · /batches/<id> รายละเอียดชุดงาน (B08)
 * data-testid="batch-summary": data-n-ok · data-n-warn · data-n-alert · data-n-invalid · data-n-error · data-n-pending
 *   ลูก batch-summary-top ≤ 3 ตัว (p_pct มากไปน้อย · เท่ากันเรียงตาม data-seq) แต่ละตัวมี data-rank · data-item · data-p-pct · data-seq
 *   และข้อความ summary_th · จำนวนนับจากสถานะปัจจุบัน (หลังแก้ผล) — คำนวณโดย buildBatchSummary() ผ่าน GET /api/batches/<id>
 * G12: staff เฉพาะชุดของหน่วยงานตัวเอง · reviewer ทุกชุด · อื่น → /login?denied · ไม่พบ → 404
 */
import ResultsTable, { type ResultItem } from '../../_ui/ResultsTable';
import AutoRefresh from '../../_ui/AutoRefresh';
import { callApi, requirePage } from '../../_ui/server';
import { GET as batchGET } from '../../api/batches/[id]/route';
import { can } from '../../../lib/rules';

export const dynamic = 'force-dynamic';

interface BatchResponse {
  ok: boolean;
  batch: { id: string; unit: string; urgent: boolean; item_count: number; submitted_by: string; created_at: string };
  summary: {
    n_ok: number;
    n_warn: number;
    n_alert: number;
    n_invalid: number;
    n_error: number;
    n_pending: number;
    total: number;
    top: Array<{ rank: number; item: string | null; p_pct: number; seq: number | null; summary_th: string }>;
  };
  items: ResultItem[];
}

const fmt = (iso: string) => new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false });

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pagePath = `/batches/${id}`;
  const user = await requirePage(pagePath, 'view_batch');
  const data = await callApi<BatchResponse, { params: Promise<{ id: string }> }>(
    batchGET,
    `/api/batches/${encodeURIComponent(id)}`,
    pagePath,
    { params: Promise.resolve({ id }) },
  );
  const { batch, summary: s, items } = data;
  const done = s.n_pending === 0;

  return (
    <>
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <h1 style={{ margin: 0 }}>
          ชุดงาน <span className="mono">{batch.id.slice(0, 8)}</span>{' '}
          {batch.urgent ? <span className="badge badge-urgent">ด่วน</span> : null}
        </h1>
        <AutoRefresh intervalMs={2000} />
      </div>
      <p className="muted small" data-testid="batch-meta" data-batch-id={batch.id} data-unit={batch.unit} data-urgent={batch.urgent ? 'true' : 'false'} data-item-count={batch.item_count}>
        หน่วยงาน {batch.unit} · {batch.item_count} รายการ · ส่งโดย {batch.submitted_by} · {fmt(batch.created_at)} ·{' '}
        <a href={`/results?batch=${batch.id}`}>ดูในหน้าผล</a>
        {user.role === 'staff' ? (
          <>
            {' '}· <a href="/submit">ส่งชุดใหม่</a>
          </>
        ) : null}
      </p>

      <section
        className="card"
        data-testid="batch-summary"
        data-batch-id={batch.id}
        data-n-ok={s.n_ok}
        data-n-warn={s.n_warn}
        data-n-alert={s.n_alert}
        data-n-invalid={s.n_invalid}
        data-n-error={s.n_error}
        data-n-pending={s.n_pending}
        data-total={s.total}
        data-complete={done ? 'true' : 'false'}
      >
        <div className="row spread">
          <h2 style={{ margin: 0 }}>สรุปชุดงาน</h2>
          <span className={done ? 'success small' : 'notice small'} style={{ margin: 0 }}>
            {done ? 'ได้ผลครบทุกรายการแล้ว' : `กำลังประมวลผล · รอผลอีก ${s.n_pending} รายการ`}
          </span>
        </div>
        <div className="stats">
          {(
            [
              ['OK', s.n_ok, 'ok'],
              ['WARN', s.n_warn, 'warn'],
              ['ALERT', s.n_alert, 'alert'],
              ['INVALID', s.n_invalid, 'invalid'],
              ['ERROR', s.n_error, 'error'],
              ['รอผล', s.n_pending, 'pending'],
            ] as const
          ).map(([k, v, key]) => (
            <div className="stat" key={key} data-testid={`batch-summary-${key}`} data-count={v}>
              <div className="n">{v}</div>
              <div className="k">{k}</div>
            </div>
          ))}
        </div>
        <h2>3 ภาพที่น่าจะเสียหายมากที่สุด (p_pct สูงสุด)</h2>
        {s.top.length === 0 ? (
          <p className="muted small" data-testid="batch-summary-top-empty">ยังไม่มีรายการที่ได้ p_pct</p>
        ) : (
          <ol className="top-list">
            {s.top.map((t) => (
              <li
                key={t.rank}
                data-testid="batch-summary-top"
                data-rank={t.rank}
                data-item={t.item ?? ''}
                data-p-pct={t.p_pct}
                data-seq={t.seq ?? ''}
              >
                <span className="rank">{t.rank}.</span>
                <span className="mono">{t.item}</span>
                <span className="badge badge-ALERT">p_pct {t.p_pct}</span>
                <span data-testid="batch-summary-top-text">{t.summary_th}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <h2>รายการในชุด</h2>
      <ResultsTable items={items} canOverride={can(user.role, 'override')} showBatch={false} />
    </>
  );
}
