/**
 * StormEye · /submit (B08) · ผู้ส่งงานเท่านั้น (G12: บทบาทอื่น → /login?denied)
 * data-testid: submit-files (input file หลายไฟล์) · submit-urgent · submit-send · submit-error
 * ส่งสำเร็จ → ไปหน้า /batches/<id> ที่มี batch-summary · ด้านล่างมีรายการชุดล่าสุดพร้อมลิงก์
 */
import SubmitForm from './SubmitForm';
import AutoRefresh from '../_ui/AutoRefresh';
import { callApi, requirePage } from '../_ui/server';
import { GET as batchesGET } from '../api/batches/route';

export const dynamic = 'force-dynamic';

interface BatchRow {
  id: string;
  unit: string;
  urgent: boolean;
  item_count: number;
  created_at: string;
  submitted_by: string;
  n_pending: number;
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false });

export default async function SubmitPage() {
  const user = await requirePage('/submit', 'submit');
  const data = await callApi<{ batches: BatchRow[] }>(batchesGET, '/api/batches', '/submit');
  const recent = data.batches.slice(0, 20);

  return (
    <>
      <div className="card">
        <h1>ส่งชุดภาพอาคาร</h1>
        <p className="muted small">
          หน่วยงาน <b data-testid="submit-unit">{user.unit}</b> · ภาพ JPG หรือ PNG ชุดละ 1–30 ไฟล์ ไฟล์ละไม่เกิน 5 MB
          (5,242,880 ไบต์) · ชุดด่วนไม่เกิน 5 ไฟล์ · ระบบปฏิเสธทั้งชุดถ้ามีข้อใดไม่ผ่าน
        </p>
        <SubmitForm />
      </div>

      <div className="card">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>ชุดงานล่าสุดของหน่วยงาน</h2>
          <AutoRefresh intervalMs={3000} />
        </div>
        {recent.length === 0 ? (
          <p className="muted" data-testid="batch-list-empty">ยังไม่มีชุดงาน</p>
        ) : (
          <div className="table-wrap" style={{ marginTop: '0.5rem' }}>
            <table className="grid">
              <thead>
                <tr>
                  <th>เวลาที่ส่ง</th>
                  <th>ชุดงาน</th>
                  <th>ด่วน</th>
                  <th className="num">รายการ</th>
                  <th className="num">รอผล</th>
                  <th>ผู้ส่ง</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((b) => (
                  <tr key={b.id} data-testid="batch-link-row" data-batch-id={b.id}>
                    <td>{fmt(b.created_at)}</td>
                    <td>
                      <a href={`/batches/${b.id}`} data-testid="batch-link" className="mono">
                        {b.id.slice(0, 8)}
                      </a>
                    </td>
                    <td>{b.urgent ? <span className="badge badge-urgent">ด่วน</span> : '—'}</td>
                    <td className="num">{b.item_count}</td>
                    <td className="num">{b.n_pending}</td>
                    <td>{b.submitted_by}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
