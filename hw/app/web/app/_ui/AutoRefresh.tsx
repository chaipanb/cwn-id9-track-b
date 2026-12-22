'use client';
/** รีเฟรชข้อมูลของหน้า (server component) อัตโนมัติทุก intervalMs · หยุดขณะแท็บถูกซ่อน (B08) */
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AutoRefresh({ intervalMs = 2000 }: { intervalMs?: number }) {
  const router = useRouter();
  const [last, setLast] = useState<string>('');
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      router.refresh();
      setLast(new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false }));
    };
    const t = setInterval(tick, intervalMs);
    const onVis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [router, intervalMs]);
  return (
    <span className="muted small" data-testid="auto-refresh" data-interval-ms={intervalMs}>
      รีเฟรชอัตโนมัติทุก {Math.round(intervalMs / 1000)} วินาที{last ? ` · ล่าสุด ${last}` : ''}
    </span>
  );
}
