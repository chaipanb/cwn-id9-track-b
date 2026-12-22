'use client';
/**
 * ฟอร์มส่งชุดภาพ (B08) → POST /api/batches (multipart: files[], urgent)
 * - 201 → ไป /batches/<id> (หน้าที่มี batch-summary)
 * - ถูกปฏิเสธ (G1 G2 G3 G6 G12) → ข้อความใน submit-error · ไม่มีรายการใดถูกบันทึก (API ปฏิเสธทั้งชุด)
 * ปุ่มส่งใช้ได้หลัง hydrate เท่านั้น จึงไม่มีการส่งฟอร์ม HTML ดิบโดยไม่ผ่าน JS
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

const MAX_BYTES = 5 * 1024 * 1024;

export default function SubmitForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [picked, setPicked] = useState<{ n: number; bytes: number; big: number }>({ n: 0, bytes: 0, big: 0 });

  useEffect(() => setReady(true), []);

  function onPick(files: FileList | null) {
    const list = Array.from(files ?? []);
    setPicked({
      n: list.length,
      bytes: list.reduce((s, f) => s + f.size, 0),
      big: list.filter((f) => f.size > MAX_BYTES).length,
    });
    setError('');
    setErrorCode('');
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const input = form.elements.namedItem('files') as HTMLInputElement | null;
    const urgentBox = form.elements.namedItem('urgent') as HTMLInputElement | null;
    const files = Array.from(input?.files ?? []);
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    fd.append('urgent', urgentBox?.checked ? 'true' : 'false');

    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      const res = await fetch('/api/batches', { method: 'POST', body: fd, credentials: 'same-origin' });
      const body = await res.json().catch(() => null);
      if (res.status === 201 && body?.batch_id) {
        router.push(`/batches/${body.batch_id}`);
        return;
      }
      if (res.status === 401) {
        window.location.assign('/login?next=/submit');
        return;
      }
      const code = String(body?.code ?? res.status);
      let msg = String(body?.error || `ส่งชุดไม่สำเร็จ (HTTP ${res.status})`);
      if (res.status === 429) {
        const ra = res.headers.get('Retry-After') ?? String(body?.retry_after ?? '');
        msg += ra ? ` · ลองใหม่หลัง ${ra} วินาที` : '';
      }
      setError(`${msg} · ไม่มีรายการใดในชุดนี้ถูกบันทึก`);
      setErrorCode(`${res.status}:${code}`);
    } catch {
      setError('ติดต่อเซิร์ฟเวอร์ไม่ได้ ชุดนี้ยังไม่ถูกส่ง');
      setErrorCode('network');
    }
    setBusy(false);
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} encType="multipart/form-data" data-testid="submit-form">
      <label htmlFor="submit-files">ไฟล์ภาพ (เลือกได้หลายไฟล์)</label>
      <input
        id="submit-files"
        name="files"
        type="file"
        multiple
        accept="image/png,image/jpeg,.png,.jpg,.jpeg"
        onChange={(e) => onPick(e.target.files)}
        data-testid="submit-files"
      />
      <div className="muted small" data-testid="submit-picked" data-count={picked.n}>
        เลือกแล้ว {picked.n} ไฟล์ · {(picked.bytes / 1024).toFixed(1)} KB
        {picked.big ? ` · มี ${picked.big} ไฟล์เกิน 5 MB` : ''}
      </div>
      <label className="inline" htmlFor="submit-urgent" style={{ marginTop: '0.75rem' }}>
        <input id="submit-urgent" name="urgent" type="checkbox" value="true" data-testid="submit-urgent" />
        งานด่วน (พื้นที่มีผู้แจ้งขอความช่วยเหลือ · ไม่เกิน 5 ภาพ)
      </label>
      <div className="error" role="alert" data-testid="submit-error" data-code={errorCode} hidden={!error}>
        {error}
      </div>
      <div style={{ marginTop: '0.9rem' }}>
        <button type="submit" className="btn" disabled={!ready || busy} data-testid="submit-send">
          {busy ? 'กำลังส่ง…' : 'ส่งชุดภาพ'}
        </button>
      </div>
    </form>
  );
}
