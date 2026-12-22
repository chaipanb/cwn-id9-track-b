'use client';
/**
 * ฟอร์มล็อกอิน (B08) · มี JS: POST JSON /api/auth/login แล้วไป next หรือหน้าหลักของบทบาท
 * ยังไม่ hydrate: ฟอร์ม HTML ส่งแบบ urlencoded ไปที่ route เดียวกัน (303 → หน้าหลัก หรือ /login?error=1)
 */
import { useState, type FormEvent } from 'react';

const ALLOWED: Record<string, string[]> = {
  staff: ['/submit', '/results', '/batches'],
  reviewer: ['/results', '/batches', '/report'],
  admin: ['/telemetry'],
};

function allowed(role: string, path: string): boolean {
  return (ALLOWED[role] ?? []).some((p) => path === p || path.startsWith(p + '/') || path.startsWith(p + '?'));
}

export default function LoginForm({ next, initialError }: { next: string; initialError: string }) {
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    const username = String(fd.get('username') ?? '');
    const password = String(fd.get('password') ?? '');
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username, password }),
        credentials: 'same-origin',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) {
        setError(body?.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        setBusy(false);
        return;
      }
      const role = String(body.user?.role ?? '');
      const target = next && allowed(role, next) ? next : String(body.redirect || '/');
      window.location.assign(target);
    } catch {
      setError('ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่');
      setBusy(false);
    }
  }

  return (
    <form method="post" action="/api/auth/login" onSubmit={onSubmit} data-testid="login-form">
      <label htmlFor="login-username">ชื่อผู้ใช้</label>
      <input
        id="login-username"
        name="username"
        type="text"
        autoComplete="username"
        data-testid="login-username"
      />
      <label htmlFor="login-password">รหัสผ่าน</label>
      <input
        id="login-password"
        name="password"
        type="password"
        autoComplete="current-password"
        data-testid="login-password"
      />
      <div className="error" role="alert" data-testid="login-error" hidden={!error}>
        {error}
      </div>
      <div style={{ marginTop: '0.9rem' }}>
        <button type="submit" className="btn" disabled={busy} data-testid="login-submit">
          {busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
        </button>
      </div>
    </form>
  );
}
