/** StormEye · สไตล์ร่วม (B08) · ฝังใน <style> ของ layout จึงไม่ต้องตั้งค่า CSS loader */
export const GLOBAL_CSS = `
/* StormEye · สไตล์ร่วม (B08) */
:root {
  --bg: #f4f6f9;
  --card: #ffffff;
  --ink: #17202c;
  --muted: #5b6676;
  --line: #d9dee6;
  --brand: #0b4f8a;
  --ok: #1d7a3e;
  --ok-bg: #e3f4e9;
  --warn: #8a5a00;
  --warn-bg: #fff3d6;
  --alert: #b3261e;
  --alert-bg: #fde4e2;
  --invalid: #4b4f58;
  --invalid-bg: #e7e9ee;
  --error: #6b1d8a;
  --error-bg: #f1e3f7;
  --pending: #0b4f8a;
  --pending-bg: #e2edf8;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  background: var(--bg);
  color: var(--ink);
  font-family: 'Sarabun', 'Noto Sans Thai', 'Leelawadee UI', system-ui, -apple-system, 'Segoe UI', sans-serif;
  font-size: 15px;
  line-height: 1.5;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
a { color: var(--brand); }
h1 { font-size: 1.4rem; margin: 0 0 0.75rem; }
h2 { font-size: 1.1rem; margin: 1.25rem 0 0.5rem; }

.topbar {
  display: flex; align-items: center; gap: 1.25rem;
  padding: 0.5rem 1.25rem; background: #0f2740; color: #fff;
}
.brand { display: flex; align-items: center; gap: 0.5rem; color: #fff; text-decoration: none; font-weight: 700; font-size: 1.1rem; }
.brand img { border-radius: 6px; background: #fff; }
.nav { display: flex; gap: 0.25rem; flex: 1; }
.nav a { color: #dbe7f5; text-decoration: none; padding: 0.35rem 0.7rem; border-radius: 6px; }
.nav a:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
.who { display: flex; align-items: center; gap: 0.75rem; font-size: 0.9rem; }
.who .btn-ghost { color: #fff; border-color: rgba(255, 255, 255, 0.4); }

.container { flex: 1; width: 100%; max-width: 1500px; margin: 0 auto; padding: 1.25rem; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 1rem 1.25rem; margin-bottom: 1rem; }
.narrow { max-width: 420px; margin: 2rem auto; }
.row { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
.spread { justify-content: space-between; }
.muted { color: var(--muted); }
.small { font-size: 0.85rem; }
.mono { font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace; font-size: 0.82rem; }

label { display: block; font-weight: 600; margin: 0.6rem 0 0.25rem; }
label.inline { display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 500; }
input[type='text'], input[type='password'], input[type='date'], select, textarea {
  width: 100%; padding: 0.5rem 0.6rem; border: 1px solid var(--line); border-radius: 6px; font: inherit; background: #fff;
}
input[type='date'] { width: auto; }
textarea { min-height: 80px; resize: vertical; }

.btn {
  display: inline-block; padding: 0.5rem 1rem; border-radius: 6px; border: 1px solid var(--brand);
  background: var(--brand); color: #fff; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none;
}
.btn:disabled { opacity: 0.55; cursor: not-allowed; }
.btn-ghost { background: transparent; color: var(--brand); }
.btn-sm { padding: 0.2rem 0.55rem; font-size: 0.82rem; }

.error { color: var(--alert); background: var(--alert-bg); border: 1px solid #f3b8b3; border-radius: 6px; padding: 0.5rem 0.75rem; margin: 0.6rem 0; }
.error[hidden] { display: none; }
.notice { color: var(--warn); background: var(--warn-bg); border-radius: 6px; padding: 0.5rem 0.75rem; margin: 0.6rem 0; }
.success { color: var(--ok); background: var(--ok-bg); border-radius: 6px; padding: 0.5rem 0.75rem; margin: 0.6rem 0; }

table.grid { width: 100%; border-collapse: collapse; background: #fff; font-size: 0.88rem; }
table.grid th, table.grid td { border-bottom: 1px solid var(--line); padding: 0.35rem 0.5rem; text-align: left; vertical-align: middle; }
table.grid th { background: #eef1f5; position: sticky; top: 0; z-index: 1; font-weight: 600; white-space: nowrap; }
table.grid td.num, table.grid th.num { text-align: right; font-variant-numeric: tabular-nums; }
table.grid tr.urgent td:first-child { box-shadow: inset 4px 0 0 var(--alert); }
.table-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 10px; }
.thumb { width: 40px; height: 40px; object-fit: cover; border-radius: 4px; background: #ddd; display: block; }
.summary-th { max-width: 320px; }

.badge { display: inline-block; padding: 0.05rem 0.5rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700; letter-spacing: 0.02em; }
.badge-OK { color: var(--ok); background: var(--ok-bg); }
.badge-WARN { color: var(--warn); background: var(--warn-bg); }
.badge-ALERT { color: var(--alert); background: var(--alert-bg); }
.badge-INVALID { color: var(--invalid); background: var(--invalid-bg); }
.badge-ERROR { color: var(--error); background: var(--error-bg); }
.badge-QUEUED, .badge-PROCESSING { color: var(--pending); background: var(--pending-bg); }
.badge-urgent { color: #fff; background: var(--alert); }

.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 0.6rem; margin: 0.5rem 0 1rem; }
.stat { border: 1px solid var(--line); border-radius: 8px; padding: 0.5rem 0.75rem; background: #fff; }
.stat .n { font-size: 1.5rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.stat .k { font-size: 0.8rem; color: var(--muted); }
.top-list { list-style: none; padding: 0; margin: 0; }
.top-list li { display: flex; gap: 0.75rem; align-items: baseline; padding: 0.4rem 0; border-top: 1px dashed var(--line); }
.top-list .rank { font-weight: 700; color: var(--brand); min-width: 1.5rem; }

tr.red td { background: var(--alert-bg); }
.rate-red { color: var(--alert); font-weight: 700; }
.state-up { color: var(--ok); font-weight: 700; }
.state-down { color: var(--alert); font-weight: 700; }

.modal-backdrop { position: fixed; inset: 0; background: rgba(10, 20, 35, 0.45); display: flex; align-items: center; justify-content: center; z-index: 50; }
.modal { background: #fff; border-radius: 10px; padding: 1.25rem; width: min(480px, 92vw); box-shadow: 0 10px 40px rgba(0, 0, 0, 0.25); }

.build-stamp {
  border-top: 1px solid var(--line); background: #fff; color: var(--muted);
  font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.78rem; padding: 0.5rem 1.25rem; text-align: center;
}
`;
