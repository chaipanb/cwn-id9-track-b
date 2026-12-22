/** StormEye · หน้าแรก → หน้าหลักของบทบาท หรือ /login (B08) */
import { redirect } from 'next/navigation';
import { landingPath } from './api/_lib/auth';
import { pageUser } from './_ui/server';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const user = await pageUser();
  redirect(user ? landingPath(user.role) : '/login');
}
