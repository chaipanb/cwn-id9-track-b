/**
 * StormEye · /login (B08)
 * data-testid: login-username · login-password · login-submit · login-error
 * ?next=<path> → หลังล็อกอินไปหน้านั้น (ถ้ามีสิทธิ์) · ?denied=<path> → แจ้งว่าไม่มีสิทธิ์ (G12) · ?error=1 → รหัสผิด (ฟอร์มแบบไม่ใช้ JS)
 */
import LoginForm from './LoginForm';
import { pageUser } from '../_ui/server';

export const dynamic = 'force-dynamic';

type SP = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
/** รับเฉพาะ path ภายใน กัน open redirect */
const safePath = (p: string) => (p.startsWith('/') && !p.startsWith('//') ? p : '');

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const next = safePath(first(sp.next));
  const denied = safePath(first(sp.denied));
  const badLogin = first(sp.error) !== '';
  const user = await pageUser();

  return (
    <div className="card narrow">
      <div className="row" style={{ marginBottom: '0.5rem' }}>
        <img src="/logo.png" alt="StormEye" width={56} height={56} />
        <div>
          <h1 style={{ margin: 0 }}>เข้าสู่ระบบ StormEye</h1>
          <div className="muted small">ประเมินความเสียหายของอาคารจากภาพดาวเทียมหลังพายุ</div>
        </div>
      </div>
      {denied ? (
        <div className="notice" data-testid="login-denied" data-path={denied} role="status">
          403 · บัญชี{user ? ` ${user.username}` : ''}ไม่มีสิทธิ์เข้าหน้า {denied} กรุณาเข้าสู่ระบบด้วยบัญชีที่มีสิทธิ์
        </div>
      ) : null}
      {user && !denied ? (
        <div className="muted small" data-testid="login-current">
          กำลังใช้งานในชื่อ {user.username} · เข้าสู่ระบบใหม่เพื่อเปลี่ยนบัญชี
        </div>
      ) : null}
      <LoginForm next={next} initialError={badLogin ? 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' : ''} />
    </div>
  );
}
