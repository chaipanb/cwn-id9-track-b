# C1 · E2E ผ่านเว็บบนเครื่องเรา (AI_MODE=gpu) · ป้ายเครื่อง hw-9b-yxyyt5 · instance 67217568

เวลา (UTC): 2026-12-22T00:39:14Z · เว็บ http://127.0.0.1:3431 → SSH tunnel → NGINX :8080 (แบบที่ 3 · vLLM 2 replica บน 2 GPU · model `trained`)

10 รายการแรกของ ORDER = sorted(ids, key=sha256(f'{nonce}:{id}')) · nonce yxyyt5ohpmon

| # | id | สถานะ | label | p_pct | request_id | x_upstream | พบใน nginx_access.log |
|---|---|---|---|---|---|---|---|
| 1 | 3083b43b | OK | undamaged | 2 | `f0ace9bdae79873fecc69209302b41ce` | 127.0.0.1:8002 | ใช่ |
| 2 | aa6409c2 | ALERT | damaged | 99 | `366f774bcfb1ae233fa5fae8f2d0430a` | 127.0.0.1:8001 | ใช่ |
| 3 | 651dcc42 | OK | undamaged | 1 | `ad21686db8ca026b36cab3776ffca731` | 127.0.0.1:8001 | ใช่ |
| 4 | a70a027b | OK | undamaged | 1 | `6ead332a588a2a4076c2d20307acca5b` | 127.0.0.1:8002 | ใช่ |
| 5 | 94e7e302 | OK | undamaged | 1 | `dfed4c9abf639ef9b65895d9de116aff` | 127.0.0.1:8002 | ใช่ |
| 6 | c2524d2d | OK | undamaged | 1 | `6d2f81df700a2b6f356789328378a17f` | 127.0.0.1:8001 | ใช่ |
| 7 | 72fb0b68 | OK | undamaged | 1 | `a27a94ae62b102ff8608532fad00d994` | 127.0.0.1:8002 | ใช่ |
| 8 | 91cf01c7 | ALERT | damaged | 99 | `efa55bb488db2ac132a40d91dc35176a` | 127.0.0.1:8001 | ใช่ |
| 9 | 5d7520ee | OK | undamaged | 1 | `c4760747c42999e9bff712e8bd7dec14` | 127.0.0.1:8002 | ใช่ |
| 10 | 35bcfc27 | ALERT | damaged | 99 | `454110c2638c93c5135af187c61a988b` | 127.0.0.1:8001 | ใช่ |

สรุป: request_id พบใน nginx_access.log 10/10 · กลุ่ม GPU ที่รับงาน: GPU0 (8001), GPU1 (8002)
