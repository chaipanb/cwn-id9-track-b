/**
 * StormEye · /telemetry สถานะระบบ (B08) · ผู้ดูแลระบบเท่านั้น (G12)
 * - telemetry-pending = รายการปกติ QUEUED + PROCESSING (ค่าเดียวกับ P ของ G6)
 * - upstream-row 1 แถวต่อ upstream: data-upstream (= X-Upstream) · data-state (up/down) · data-count (คำตอบตั้งแต่ reset)
 * - รีเฟรชอัตโนมัติทุก 2 วินาที
 */
import AutoRefresh from '../_ui/AutoRefresh';
import { callApi, requirePage } from '../_ui/server';
import { GET as telemetryGET } from '../api/telemetry/route';

export const dynamic = 'force-dynamic';

interface TelemetryResponse {
  pending: number;
  urgent_pending: number;
  processing: number;
  upstreams: Array<{
    upstream: string;
    state: 'up' | 'down';
    count: number;
    last_ok: boolean | null;
    last_response_at: string | null;
    last_attempt_at: string | null;
  }>;
  dispatcher: { paused: boolean; last_seq: number; urgent_streak: number } | null;
  ai_mode: string;
  server_time_utc: string;
}

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false }) : '—';

export default async function TelemetryPage() {
  await requirePage('/telemetry', 'view_telemetry');
  const t = await callApi<TelemetryResponse>(telemetryGET, '/api/telemetry', '/telemetry');

  return (
    <>
      <div className="row spread" style={{ marginBottom: '0.5rem' }}>
        <h1 style={{ margin: 0 }}>สถานะระบบ</h1>
        <AutoRefresh intervalMs={2000} />
      </div>
      <div className="stats">
        <div className="stat">
          <div className="n" data-testid="telemetry-pending">{t.pending}</div>
          <div className="k">งานปกติที่รอ (QUEUED + PROCESSING) · ขีดจำกัด 200</div>
        </div>
        <div className="stat">
          <div className="n" data-testid="telemetry-urgent-pending">{t.urgent_pending}</div>
          <div className="k">งานด่วนที่รอ</div>
        </div>
        <div className="stat">
          <div className="n" data-testid="telemetry-processing">{t.processing}</div>
          <div className="k">กำลังประมวลผล</div>
        </div>
        <div className="stat">
          <div
            className="n"
            data-testid="telemetry-dispatcher"
            data-paused={t.dispatcher ? String(t.dispatcher.paused) : ''}
            style={{ fontSize: '1.1rem' }}
          >
            {t.dispatcher ? (t.dispatcher.paused ? 'หยุดชั่วคราว' : 'ทำงาน') : '—'}
          </div>
          <div className="k">
            Dispatcher · seq ล่าสุด {t.dispatcher?.last_seq ?? '—'} · ด่วนติดกัน {t.dispatcher?.urgent_streak ?? '—'}
          </div>
        </div>
      </div>

      <h2>Upstream (ตามค่า X-Upstream จาก NGINX)</h2>
      <div className="table-wrap">
        <table className="grid" data-testid="upstream-table">
          <thead>
            <tr>
              <th>upstream</th>
              <th>สถานะ</th>
              <th className="num">จำนวนคำตอบ</th>
              <th>คำขอล่าสุด</th>
              <th>ตอบล่าสุด</th>
              <th>ผลล่าสุด</th>
            </tr>
          </thead>
          <tbody>
            {t.upstreams.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted" data-testid="upstream-empty">
                  ยังไม่มีคำขอไปยังตัวประมวลผล
                </td>
              </tr>
            ) : null}
            {t.upstreams.map((u) => (
              <tr key={u.upstream} data-testid="upstream-row" data-upstream={u.upstream} data-state={u.state} data-count={u.count}>
                <td className="mono">{u.upstream}</td>
                <td className={u.state === 'up' ? 'state-up' : 'state-down'}>{u.state}</td>
                <td className="num">{u.count}</td>
                <td>{fmt(u.last_attempt_at)}</td>
                <td>{fmt(u.last_response_at)}</td>
                <td>{u.last_ok === null ? '—' : u.last_ok ? 'สำเร็จ' : 'ล้มเหลว'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        AI_MODE={t.ai_mode} · เวลาเซิร์ฟเวอร์ {t.server_time_utc} UTC · down = คำขอล่าสุดไป upstream นั้นล้มเหลว
        หรือไม่มีคำตอบใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี
      </p>
    </>
  );
}
