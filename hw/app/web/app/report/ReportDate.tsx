'use client';
/** ตัวเลือกวันของรายงาน (B08) · data-testid="report-date" (input type=date) → /report?date=YYYY-MM-DD */
import { useRouter } from 'next/navigation';

export default function ReportDate({ value, today }: { value: string; today: string }) {
  const router = useRouter();
  return (
    <label className="inline" htmlFor="report-date" style={{ margin: 0 }}>
      วันที่
      <input
        id="report-date"
        type="date"
        defaultValue={value}
        key={value}
        max="9999-12-31"
        data-testid="report-date"
        data-today={today}
        onChange={(e) => {
          const v = e.target.value;
          if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v !== value) router.replace(`/report?date=${v}`);
        }}
      />
    </label>
  );
}
