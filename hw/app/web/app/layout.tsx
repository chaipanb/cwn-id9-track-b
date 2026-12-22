/**
 * StormEye · layout ร่วมของทุกหน้า (B08)
 * - หัวหน้า: /logo.png + เมนูตามบทบาท (G12) + ผู้ใช้ + ออกจากระบบ
 * - ท้ายหน้า: data-testid="build-stamp" → STUDENT_TAG · AI_MODE · commit สั้น · เวลา UTC ของเซิร์ฟเวอร์ (gpu: instance id)
 */
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { can } from '../lib/rules';
import { buildInfo, pageUser } from './_ui/server';
import { GLOBAL_CSS } from './_ui/styles';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'StormEye · ประเมินความเสียหายจากภาพดาวเทียม',
  description: 'StormEye — อัปโหลดภาพอาคารหลังพายุ ให้โมเดลประเมินความเสียหายและสรุปภาษาไทย',
  icons: { icon: '/logo.png' },
};

const ROLE_TH: Record<string, string> = { staff: 'ผู้ส่งงาน', reviewer: 'ผู้ตรวจทาน', admin: 'ผู้ดูแลระบบ' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await pageUser();
  const b = buildInfo();
  const links: Array<{ href: string; label: string; testid: string }> = [];
  if (user) {
    if (can(user.role, 'submit')) links.push({ href: '/submit', label: 'ส่งงาน', testid: 'nav-submit' });
    if (can(user.role, 'view_results')) links.push({ href: '/results', label: 'ผล', testid: 'nav-results' });
    if (can(user.role, 'view_report')) links.push({ href: '/report', label: 'รายงานรายวัน', testid: 'nav-report' });
    if (can(user.role, 'view_telemetry')) links.push({ href: '/telemetry', label: 'สถานะระบบ', testid: 'nav-telemetry' });
  }

  return (
    <html lang="th">
      <head>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      </head>
      <body>
        <header className="topbar">
          <a href="/" className="brand" aria-label="StormEye หน้าแรก">
            <img src="/logo.png" alt="StormEye" width={36} height={36} data-testid="logo" />
            <span>StormEye</span>
          </a>
          <nav className="nav" aria-label="เมนูหลัก">
            {links.map((l) => (
              <a key={l.href} href={l.href} data-testid={l.testid}>
                {l.label}
              </a>
            ))}
          </nav>
          <div className="who">
            {user ? (
              <>
                <span data-testid="current-user" data-role={user.role} data-unit={user.unit ?? ''}>
                  {user.username} · {ROLE_TH[user.role] ?? user.role}
                  {user.unit ? ` · ${user.unit}` : ''}
                </span>
                <a href="/api/auth/logout" className="btn btn-ghost" data-testid="logout">
                  ออกจากระบบ
                </a>
              </>
            ) : (
              <a href="/login" className="btn btn-ghost">
                เข้าสู่ระบบ
              </a>
            )}
          </div>
        </header>

        <main className="container">{children}</main>

        <footer
          className="build-stamp"
          data-testid="build-stamp"
          data-student-tag={b.tag}
          data-ai-mode={b.aiMode}
          data-commit={b.commit}
          data-server-utc={b.utc}
          data-instance={b.instance ?? ''}
        >
          {b.tag} · AI_MODE={b.aiMode} · commit {b.commit} · {b.utc} UTC
          {b.instance ? ` · instance ${b.instance}` : ''}
        </footer>
      </body>
    </html>
  );
}
