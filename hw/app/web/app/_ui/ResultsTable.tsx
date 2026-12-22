'use client';
/**
 * ตารางผล (B08) · 1 แถว result-row ต่อ 1 รายการ
 * data-item (ชื่อไฟล์) · data-unit · data-urgent · data-status · data-original-status · data-seq (ว่างเมื่อยังไม่ถูกหยิบ)
 * data-attempts · data-upstream · data-request-id · (เพิ่ม) data-p-pct · data-label · data-batch-id · data-id
 * ผู้ตรวจทาน: ปุ่ม override-open ทุกแถว → กล่องโต้ตอบ override-status · override-reason · override-submit · override-error
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export interface ResultItem {
  id: string;
  batch_id: string;
  unit: string;
  urgent: boolean;
  file_name: string;
  status: string;
  original_status: string | null;
  seq: number | null;
  attempts: number;
  label: string | null;
  conf_pct: number | null;
  p_pct: number | null;
  summary_th: string | null;
  upstream: string | null;
  request_id: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
  image_url: string;
  overridden: boolean;
  override_by?: string | null;
  override_at?: string | null;
  override_reason?: string | null;
  S: number | null;
  W: number | null;
  P: number | null;
}

const FINAL = new Set(['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR']);
const TARGETS = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'] as const;
const STATUS_TH: Record<string, string> = {
  QUEUED: 'รอคิว',
  PROCESSING: 'กำลังประมวลผล',
  OK: 'ปกติ',
  WARN: 'เฝ้าระวัง',
  ALERT: 'เสียหาย',
  INVALID: 'ใช้ไม่ได้',
  ERROR: 'ผิดพลาด',
};

/** เวลาไทยแบบ YYYY-MM-DD HH:mm:ss (ใช้กับบันทึกการแก้ผล) */
const fmtIso = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok', hour12: false }) : '';

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false }) : '';

/** สถานะเดิม = ผลแรกที่ระบบให้ (ไม่เปลี่ยนเมื่อแก้ผล) · ยังไม่ได้ผล → ว่าง */
export function originalStatus(it: Pick<ResultItem, 'status' | 'original_status'>): string {
  if (it.original_status) return it.original_status;
  return FINAL.has(it.status) ? it.status : '';
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge badge-${status}`} title={STATUS_TH[status] ?? status}>
      {status}
    </span>
  );
}

export default function ResultsTable({
  items,
  canOverride,
  showBatch = true,
  emptyText = 'ยังไม่มีรายการ',
}: {
  items: ResultItem[];
  canOverride: boolean;
  showBatch?: boolean;
  emptyText?: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const current = openId ? items.find((i) => i.id === openId) ?? null : null;

  return (
    <>
      <div className="table-wrap">
        <table className="grid" data-testid="results-table" data-count={items.length}>
          <thead>
            <tr>
              <th>ภาพ</th>
              <th>ไฟล์</th>
              <th>หน่วยงาน</th>
              <th>ด่วน</th>
              <th>สถานะ</th>
              <th>สถานะเดิม</th>
              <th>label</th>
              <th className="num">p_pct</th>
              <th>สรุป (summary_th)</th>
              <th className="num">seq</th>
              <th className="num">ครั้งที่ลอง</th>
              <th>upstream</th>
              <th>request id</th>
              {showBatch ? <th>ชุดงาน</th> : null}
              <th>เวลาที่ส่ง</th>
              {canOverride ? <th>แก้ผล</th> : null}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={16} className="muted" data-testid="results-empty">
                  {emptyText}
                </td>
              </tr>
            ) : null}
            {items.map((it) => {
              const orig = originalStatus(it);
              return (
                <tr
                  key={it.id}
                  className={it.urgent ? 'urgent' : undefined}
                  data-testid="result-row"
                  data-id={it.id}
                  data-item={it.file_name}
                  data-unit={it.unit}
                  data-urgent={it.urgent ? 'true' : 'false'}
                  data-status={it.status}
                  data-original-status={orig}
                  data-seq={it.seq ?? ''}
                  data-attempts={it.attempts}
                  data-upstream={it.upstream ?? ''}
                  data-request-id={it.request_id ?? ''}
                  data-p-pct={it.p_pct ?? ''}
                  data-label={it.label ?? ''}
                  data-batch-id={it.batch_id}
                  data-overridden={it.overridden ? 'true' : 'false'}
                >
                  <td>
                    <img className="thumb" src={it.image_url} alt={it.file_name} loading="lazy" width={40} height={40} />
                  </td>
                  <td className="mono" data-col="item">
                    {it.file_name}
                  </td>
                  <td data-col="unit">{it.unit}</td>
                  <td data-col="urgent">{it.urgent ? <span className="badge badge-urgent">ด่วน</span> : '—'}</td>
                  <td data-col="status">
                    <StatusBadge status={it.status} />
                    {it.overridden ? <span className="muted small"> (แก้ผล)</span> : null}
                    {it.overridden && it.override_by ? (
                      <div className="small muted" data-testid="override-log" data-by={it.override_by} data-at={it.override_at ?? ''}>
                        แก้โดย {it.override_by} · {fmtIso(it.override_at)} · เหตุผล: {it.override_reason}
                      </div>
                    ) : null}
                  </td>
                  <td data-col="original-status">{orig ? <StatusBadge status={orig} /> : ''}</td>
                  <td data-col="label" data-testid="result-label">
                    {it.label ?? ''}
                  </td>
                  <td className="num" data-col="p-pct" data-testid="result-p-pct">
                    {it.p_pct ?? ''}
                  </td>
                  <td className="summary-th" data-col="summary" data-testid="result-summary">
                    {it.summary_th ?? (it.error_message ? <span className="muted small">{it.error_message}</span> : '')}
                  </td>
                  <td className="num" data-col="seq">
                    {it.seq ?? ''}
                  </td>
                  <td className="num" data-col="attempts">
                    {it.attempts}
                  </td>
                  <td className="mono" data-col="upstream">
                    {it.upstream ?? ''}
                  </td>
                  <td className="mono" data-col="request-id" title={it.request_id ?? ''}>
                    {it.request_id ? it.request_id.slice(0, 12) : ''}
                  </td>
                  {showBatch ? (
                    <td>
                      <a href={`/batches/${it.batch_id}`} className="mono" data-testid="result-batch-link">
                        {it.batch_id.slice(0, 8)}
                      </a>
                    </td>
                  ) : null}
                  <td className="small">{fmt(it.created_at)}</td>
                  {canOverride ? (
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        data-testid="override-open"
                        onClick={() => setOpenId(it.id)}
                      >
                        แก้ผล
                      </button>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canOverride && openId ? (
        <OverrideDialog itemId={openId} item={current} onClose={() => setOpenId(null)} />
      ) : null}
    </>
  );
}

function OverrideDialog({
  itemId,
  item,
  onClose,
}: {
  itemId: string;
  item: ResultItem | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    selectRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    const status = String(fd.get('status') ?? '');
    const reason = String(fd.get('reason') ?? '');
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      const res = await fetch(`/api/results/${itemId}/override`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status, reason }),
        credentials: 'same-origin',
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        onClose();
        router.refresh();
        return;
      }
      setError(String(body?.error || `แก้ผลไม่สำเร็จ (HTTP ${res.status})`));
      setErrorCode(`${res.status}:${body?.code ?? ''}`);
    } catch {
      setError('ติดต่อเซิร์ฟเวอร์ไม่ได้');
      setErrorCode('network');
    }
    setBusy(false);
  }

  const defaultStatus = item && FINAL.has(item.status) ? item.status : 'OK';

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="override-title" data-testid="override-dialog" data-item-id={itemId}>
        <h2 id="override-title" style={{ marginTop: 0 }}>
          แก้ผลรายการ
        </h2>
        {item ? (
          <p className="small muted">
            <span className="mono">{item.file_name}</span> · หน่วยงาน {item.unit} · สถานะปัจจุบัน{' '}
            <StatusBadge status={item.status} /> · สถานะเดิม {originalStatus(item) || '—'}
          </p>
        ) : null}
        <form onSubmit={onSubmit}>
          <label htmlFor="override-status">สถานะใหม่</label>
          <select id="override-status" name="status" ref={selectRef} defaultValue={defaultStatus} data-testid="override-status">
            {TARGETS.map((s) => (
              <option key={s} value={s}>
                {s} · {STATUS_TH[s]}
              </option>
            ))}
          </select>
          <label htmlFor="override-reason">เหตุผล (อย่างน้อย 10 ตัวอักษร)</label>
          <textarea id="override-reason" name="reason" data-testid="override-reason" />
          <div className="error" role="alert" data-testid="override-error" data-code={errorCode} hidden={!error}>
            {error}
          </div>
          <div className="row" style={{ marginTop: '0.9rem' }}>
            <button type="submit" className="btn" disabled={busy} data-testid="override-submit">
              {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ผล'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose} data-testid="override-cancel">
              ยกเลิก
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
