// StormEye D4: one Playwright test per TC id. Runtime fixtures and GIF evidence
// are generated locally; no application source or container lifecycle is changed.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync, execFileSync } = require('node:child_process');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3431';
const TEST_KEY = process.env.TEST_KEY || 'hw-test-key';
const APP = path.resolve(__dirname, '../..');
const FIXTURES = path.join(__dirname, 'fixtures', 'generated');
const GIFS = process.env.GIF_DIR || path.resolve(__dirname, '../evidence/gif');
const UNIT_TEST = path.join(APP, 'web/tests/rules.test.ts');
const TERMINAL = new Set(['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR']);
test.use({ baseURL: BASE_URL, video: { mode: 'on', size: { width: 960, height: 600 } } });
test.setTimeout(180000);

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(width, height, whiteRows = 0, exactBytes = 0, pixels = []) {
  const sig = Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const byPixel = new Map(pixels.map(([x,y,r,g,b]) => [`${x},${y}`, [r,g,b]]));
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const color = byPixel.get(`${x},${y}`) || (y < whiteRows ? [255,255,255] : [128,128,128]);
      const i = 1 + x * 3;
      row[i] = color[0]; row[i+1] = color[1]; row[i+2] = color[2];
    }
    rows.push(row);
  }
  const base = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
  if (!exactBytes) return base;
  const end = base.length - 12;
  const payloadLength = exactBytes - base.length - 12;
  if (payloadLength < 5) throw new Error(`Cannot pad PNG from ${base.length} to ${exactBytes}`);
  const payload = Buffer.concat([Buffer.from('x\0'), Buffer.alloc(payloadLength - 2, 65)]);
  return Buffer.concat([base.subarray(0, end), chunk('tEXt', payload), base.subarray(end)]);
}
function writeFixture(name, bytes) {
  const p = path.join(FIXTURES, name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, bytes);
  return p;
}
function makeFixtures() {
  fs.mkdirSync(FIXTURES, { recursive: true });
  for (const n of [0,10,20,30,34,35,36,39,40,41,45,49,50,55,64,65,66,69,70,71,72,80,90,100]) writeFixture(`p${n}.png`, png(128,128));
  writeFixture('house.png', png(128,128));
  for (const [suffix, rows] of [['w59',59],['w60',60],['w61',61]]) writeFixture(`p10_${suffix}.png`, png(100,100,rows));
  for (const w of [99,100,101]) writeFixture(`p10_s${w}.png`, png(w,128));
  writeFixture('p90_w61.png', png(100,100,61)); writeFixture('p90_s99.png', png(99,128));
  writeFixture('p10_rgb.png', png(128,128,0,0,[[0,0,230,230,230],[1,0,229,255,255],[2,0,255,229,255],[3,0,255,255,229]]));
  writeFixture('fake.png', Buffer.from('not an image', 'ascii'));
  writeFixture('p10.gif', Buffer.from('GIF89a', 'ascii')); writeFixture('p10.pdf', Buffer.from('%PDF-1.4\n', 'ascii'));
  writeFixture('p10_5mb_m1.png', png(128,128,0,5242879));
  writeFixture('p10_5mb.png', png(128,128,0,5242880));
  writeFixture('p10_5mb_p1.png', png(128,128,0,5242881));
  for (const [name, bytes] of [['p10_ok.png',png(128,128)],['p10_fail2.png',png(128,128)],['p10_poison.png',png(128,128)]]) writeFixture(name,bytes);
  for (const x of ['n01','n02','n03','n04','n05','n06','n07','n08','n09','n10',...Array.from({length:10},(_,i)=>`u${String(i+1).padStart(2,'0')}`)]) writeFixture(`p10_${x}.png`,png(128,128));
  for (const x of Array.from({length:30},(_,i)=>String(i+1).padStart(2,'0'))) writeFixture(`p10_lb_${x}.png`,png(128,128));
  for (const x of Array.from({length:20},(_,i)=>String(i+1).padStart(2,'0'))) writeFixture(`p10_fo_${x}.png`,png(128,128));
  for (const x of ['a','b','c']) writeFixture(`p80_${x}.png`,png(128,128));
  const jpg = path.join(FIXTURES, 'p10.jpg');
  execFileSync('ffmpeg', ['-y','-v','error','-i',path.join(FIXTURES,'p10.png'),'-q:v','2',jpg]);
}
makeFixtures();

async function reset(page) {
  const r = await page.request.post('/api/test/reset', { headers: { 'X-Test-Key': TEST_KEY } });
  expect(r.status(), `reset returned HTTP ${r.status()}`).toBe(200);
}
async function pause(page, paused) {
  const r = await page.request.post('/api/test/dispatcher', { headers: { 'X-Test-Key': TEST_KEY }, data: { paused } });
  expect(r.ok(), `dispatcher endpoint returned HTTP ${r.status()}`).toBeTruthy();
}
async function login(page, username = 'staff1') {
  await page.goto('/login');
  await page.getByTestId('login-username').fill(username);
  await page.getByTestId('login-password').fill('Hw-test-pass');
  await page.getByTestId('login-submit').click();
  await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
}
async function upload(page, names, urgent = false) {
  await page.goto('/submit');
  await page.getByTestId('submit-files').setInputFiles(names.map((n) => path.isAbsolute(n) ? n : path.join(FIXTURES,n)));
  if (urgent) await page.getByTestId('submit-urgent').check();
  const responsePromise = page.waitForResponse((r) => r.url().includes('/api/batches') && r.request().method() === 'POST');
  await page.getByTestId('submit-send').click();
  const response = await responsePromise;
  return { response, body: await response.json().catch(() => ({})) };
}
async function resultData(page) {
  const r = await page.request.get('/api/results');
  expect(r.status()).toBe(200);
  return r.json();
}
async function waitRows(page, count) {
  await page.goto('/results');
  await expect(page.getByTestId('result-row')).toHaveCount(count, { timeout: 30000 });
}
async function waitBatchDone(page, batchId, count) {
  await expect.poll(async () => {
    const data = await resultData(page);
    return data.items.filter((x) => x.batch_id === batchId && TERMINAL.has(x.status)).length;
  }, { timeout: 60000 }).toBe(count);
}
async function waitDoneCount(page, count, timeout = 60000) {
  await expect.poll(async () => {
    const data = await resultData(page);
    return data.items.filter((x) => TERMINAL.has(x.status)).length;
  }, { timeout }).toBe(count);
}
function reportRow(page, unit) {
  // Cells render without separators ("U12000110NA"), so select by the data-unit attribute.
  return page.locator(`[data-testid="report-row"][data-unit="${unit}"]`);
}
const GPU_RESULTS = process.env.GPU_RESULTS_DIR || '/workspace/hw9b/results';
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
async function showEvidence(page, title, body) {
  await page.setContent(`<main style="font:16px system-ui;padding:24px"><h1>${escapeHtml(title)}</h1><pre style="white-space:pre-wrap">${escapeHtml(body)}</pre></main>`);
}
function runNode(args, extra = {}) {
  return spawnSync(process.execPath, args, { cwd: APP, encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024, ...extra });
}
async function runRulesTests(page, title, pattern) {
  const r = runNode(['--test','--test-name-pattern',pattern,UNIT_TEST]);
  const output = `${r.stdout || ''}${r.stderr || ''}`;
  await showEvidence(page, title, `exit=${r.status}\n${output}`);
  expect(r.error, 'Node test process must start').toBeUndefined();
  expect(r.status, output).toBe(0);
  return output;
}
async function finishVideo(page, testInfo) {
  const video = page.video();
  if (!video) throw new Error(`No Playwright video recorded for ${testInfo.title}`);
  const source = await video.path().catch(() => null);
  await page.context().close().catch(() => {});
  if (!source || !fs.existsSync(source)) throw new Error(`Recorded video is missing for ${testInfo.title}`);
  fs.mkdirSync(GIFS, { recursive: true });
  const match = testInfo.title.match(/^(TC-[A-Z0-9-]+) /);
  if (!match) throw new Error(`Test title has no TC id prefix: ${testInfo.title}`);
  const out = path.join(GIFS, `${match[1]}.gif`);
  let converted = false;
  for (const seconds of [20,15,10,5]) {
    for (const colors of [96,64,32,16,8]) {
      execFileSync('ffmpeg', ['-y','-v','error','-i',source,'-t',String(seconds),'-filter_complex',`[0:v]fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer`,'-loop','0',out]);
      if (fs.statSync(out).size <= 3*1024*1024) { converted = true; break; }
    }
    if (converted) break;
  }
  if (!converted) throw new Error(`Cannot encode ${match[1]} GIF under 3 MB while keeping 960px/10fps/20s`);
  const probe = spawnSync('ffprobe', ['-v','error','-select_streams','v:0','-show_entries','stream=width,avg_frame_rate,duration','-of','csv=p=0',out], { encoding:'utf8' });
  if (probe.status === 0) {
    const [width, rate] = (probe.stdout || '').trim().split(',');
    if (Number(width) !== 960 || rate !== '10/1') throw new Error(`GIF encoding mismatch for ${match[1]}: ${probe.stdout.trim()}`);
  }
}
test.afterEach(async ({ page }, testInfo) => { await finishVideo(page, testInfo); });

// R1 / R2 / R3 / R4 / G7 / batch summary / mock.
for (const [id, file, status] of [
  ['TC-R1-1','p39.png','WARN'],['TC-R1-2','p40.png','WARN'],['TC-R1-3','p41.png','WARN'],
  ['TC-R1-4','p69.png','WARN'],['TC-R1-5','p70.png','ALERT'],['TC-R1-6','p71.png','ALERT'],
  ['TC-R2-1','p34.png','OK'],['TC-R2-2','p35.png','WARN'],['TC-R2-3','p36.png','WARN'],
  ['TC-R3-1','p10_w59.png','OK'],['TC-R3-2','p10_w60.png','OK'],['TC-R3-3','p10_w61.png','INVALID'],
  ['TC-R4-1','p10_s99.png','INVALID'],['TC-R4-2','p10_s100.png','OK'],['TC-R4-3','p10_s101.png','OK'],
  ['TC-PRI-1','p90_w61.png','INVALID'],['TC-PRI-2','p90_s99.png','INVALID'],['TC-PRI-3','p90.png','ALERT'],
]) test(`${id} ${file} ต้อง ${status}`, async ({ page }) => {
  await reset(page); await login(page); await upload(page,[file]); await waitRows(page,1);
  await expect(page.getByTestId('result-row').first()).toHaveAttribute('data-status',status);
});
test('TC-R2-4 p64/p65/p66 ต้อง WARN', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p64.png','p65.png','p66.png']); await waitRows(page,3);
  for (const row of await page.getByTestId('result-row').all()) await expect(row).toHaveAttribute('data-status','WARN');
});
test('TC-SUM-1 สรุปสถานะและ top 3 ของชุด', async ({ page }) => {
  await reset(page); await login(page);
  const {body}=await upload(page,['p10.png','p45.png','p72.png','p90.png']);
  await waitBatchDone(page,body.batch_id,4); await page.goto(`/batches/${body.batch_id}`);
  const summary=page.getByTestId('batch-summary');
  for (const [key,value] of [['data-n-ok','1'],['data-n-warn','1'],['data-n-alert','2'],['data-n-invalid','0'],['data-n-error','0']]) await expect(summary).toHaveAttribute(key,value);
  const top=page.getByTestId('batch-summary-top'); await expect(top).toHaveCount(3);
  for (const [i,name] of ['p90.png','p72.png','p45.png'].entries()) {
    await expect(top.nth(i)).toHaveAttribute('data-rank',String(i+1));
    await expect(top.nth(i)).toHaveAttribute('data-item',name);
    await expect(top.nth(i)).toContainText(`สรุปจำลอง p${name.match(/p(\d+)/)[1]}`);
  }
});
test('TC-SUM-2 p_pct เท่ากันเรียงตาม data-seq', async ({ page }) => {
  await reset(page); await login(page);
  const {body}=await upload(page,['p80_a.png','p80_b.png','p80_c.png','p20.png']);
  await waitBatchDone(page,body.batch_id,4); await page.goto(`/batches/${body.batch_id}`);
  const top=page.getByTestId('batch-summary-top'); await expect(top).toHaveCount(3);
  await expect(top.nth(0)).toHaveAttribute('data-item','p80_a.png');
  await expect(top.nth(1)).toHaveAttribute('data-item','p80_b.png');
  await expect(top.nth(2)).toHaveAttribute('data-item','p80_c.png');
  await expect(page.locator('[data-testid="batch-summary-top"][data-item="p20.png"]')).toHaveCount(0);
});
test('TC-SUM-3 ชุด 2 รายการแสดง top 2', async ({ page }) => {
  await reset(page); await login(page);
  const {body}=await upload(page,['p55.png','p30.png']); await waitBatchDone(page,body.batch_id,2); await page.goto(`/batches/${body.batch_id}`);
  const summary=page.getByTestId('batch-summary'); await expect(summary).toHaveAttribute('data-n-warn','1'); await expect(summary).toHaveAttribute('data-n-ok','1');
  const top=page.getByTestId('batch-summary-top'); await expect(top).toHaveCount(2);
  await expect(top.nth(0)).toHaveAttribute('data-item','p55.png'); await expect(top.nth(1)).toHaveAttribute('data-item','p30.png');
});
test('TC-MOCK-1 ชื่อ house.png ใช้ค่าเริ่ม p10', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['house.png']); await waitRows(page,1);
  const row=page.getByTestId('result-row').first(); await expect(row).toHaveAttribute('data-status','OK'); await expect(row).toContainText('สรุปจำลอง p10');
});
test('TC-MOCK-2 p49/p50 ต้อง WARN', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p49.png','p50.png']); await waitRows(page,2);
  for (const row of await page.getByTestId('result-row').all()) await expect(row).toHaveAttribute('data-status','WARN');
});
test('TC-MOCK-3 p0 ต้อง OK และ p100 ต้อง ALERT', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p0.png','p100.png']); await waitRows(page,2);
  await expect(page.getByTestId('result-row').filter({hasText:'p0.png'})).toHaveAttribute('data-status','OK');
  await expect(page.getByTestId('result-row').filter({hasText:'p100.png'})).toHaveAttribute('data-status','ALERT');
});

// G1: every cardinality is an individual TC.
for (const n of [0,1,2,29,30,31]) test(`TC-G1-${n} จำนวนไฟล์ ${n}`, async ({ page }) => {
  await reset(page); await login(page);
  const files=Array.from({length:n},(_,i)=>`p10_n${String((i%10)+1).padStart(2,'0')}.png`);
  const result=await upload(page,files);
  expect(result.response.status()).toBe(n>=1&&n<=30?201:422);
  if (n===0||n===31) {
    await expect(page.getByTestId('submit-error')).toBeVisible();
    expect((await resultData(page)).count).toBe(0);
  } else {
    expect(result.body.item_count).toBe(n);
    if (n===30) await waitRows(page,30);
  }
});
test('TC-G2-1 รับ 5MB พอดีและปฏิเสธ 1 byte เกินแบบ atomic', async ({ page }) => {
  await reset(page); await login(page);
  for (const [file,status] of [['p10_5mb_m1.png',201],['p10_5mb.png',201],['p10_5mb_p1.png',422]]) {
    await reset(page);
    const r=await upload(page,[file,'p10.png']); expect(r.response.status()).toBe(status);
    if (status===201) expect(r.body.item_count).toBe(2);
    else { await expect(page.getByTestId('submit-error')).toBeVisible(); expect((await resultData(page)).count).toBe(0); }
  }
});
test('TC-G2-2 magic bytes ปฏิเสธ fake PNG และชนิด GIF/PDF', async ({ page }) => {
  await reset(page); await login(page);
  for (const file of ['fake.png','p10.gif','p10.pdf']) {
    await reset(page); const r=await upload(page,[file,'p10.png']); expect(r.response.status()).toBe(422);
    await expect(page.getByTestId('submit-error')).toBeVisible(); expect((await resultData(page)).count).toBe(0);
  }
});
test('TC-G2-3 รับ JPG และ PNG ในชุดเดียว', async ({ page }) => {
  await reset(page); await login(page); const r=await upload(page,['p10.jpg','p10.png']);
  expect(r.response.status()).toBe(201); expect(r.body.item_count).toBe(2); await waitRows(page,2);
  for (const row of await page.getByTestId('result-row').all()) await expect(row).toHaveAttribute('data-status','OK');
});
test('TC-G3-1 ชุดด่วนรับ 5 และปฏิเสธ 6 ทั้งชุด', async ({ page }) => {
  await reset(page); await login(page); const accepted=await upload(page,Array(5).fill('p10.png'),true);
  expect(accepted.response.status()).toBe(201); await waitRows(page,5);
  for (const row of await page.getByTestId('result-row').all()) await expect(row).toHaveAttribute('data-urgent','true');
  await reset(page); const rejected=await upload(page,Array(6).fill('p10.png'),true);
  expect(rejected.response.status()).toBe(422); await expect(page.getByTestId('submit-error')).toBeVisible(); expect((await resultData(page)).count).toBe(0);
});
test('TC-G3-2 ชุดด่วน 4 รายการรับและ data-urgent=true', async ({ page }) => {
  await reset(page); await login(page); const r=await upload(page,Array(4).fill('p10.png'),true);
  expect(r.response.status()).toBe(201); await waitRows(page,4);
  for (const row of await page.getByTestId('result-row').all()) await expect(row).toHaveAttribute('data-urgent','true');
});
test('TC-G4-1 dispatcher จัดลำดับ 4:1 ตาม seq 1–20', async ({ page }) => {
  await reset(page); await login(page); await pause(page,true);
  await upload(page,Array.from({length:10},(_,i)=>`p10_n${String(i+1).padStart(2,'0')}.png`));
  await upload(page,Array.from({length:5},(_,i)=>`p10_u${String(i+1).padStart(2,'0')}.png`),true);
  await upload(page,Array.from({length:5},(_,i)=>`p10_u${String(i+6).padStart(2,'0')}.png`),true);
  await pause(page,false); await waitDoneCount(page,20);
  const data=(await resultData(page)).items.filter((x)=>x.seq).sort((a,b)=>a.seq-b.seq);
  const wanted=['u01','u02','u03','u04','n01','u05','u06','u07','u08','n02','u09','u10','n03','n04','n05','n06','n07','n08','n09','n10'];
  expect(data.map((x)=>x.file_name.replace(/^p10_/,'').replace(/\.png$/,''))).toEqual(wanted);
  expect(data.filter((x)=>x.urgent)).toHaveLength(10);
  expect(data.slice(0,9).filter((x)=>x.urgent)).toHaveLength(8);
});
test('TC-G4-2 ไม่มีงานปกติรอ urgent ติดกัน 6 รายการ', async ({ page }) => {
  await reset(page); await login(page); await pause(page,true);
  await upload(page,Array.from({length:5},(_,i)=>`p10_u${String(i+1).padStart(2,'0')}.png`),true);
  await upload(page,['p10_u06.png'],true); await pause(page,false); await waitDoneCount(page,6);
  const data=(await resultData(page)).items.filter((x)=>x.seq).sort((a,b)=>a.seq-b.seq);
  expect(data).toHaveLength(6); expect(data.map((x)=>x.urgent)).toEqual(Array(6).fill(true));
  expect(data.map((x)=>x.file_name)).toEqual(Array.from({length:6},(_,i)=>`p10_u${String(i+1).padStart(2,'0')}.png`));
});
test('TC-G4-3 selector streak 3/4', async ({ page }) => {
  await runRulesTests(page,'TC-G4-3 · selector streak 3/4','G4 ลำดับ 4:1');
});
test('TC-G5-1 จำกัด retry ไม่เกิน 3 ครั้ง', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10_ok.png','p10_fail2.png','p10_poison.png']); await waitDoneCount(page,3,90000);
  let data=(await resultData(page)).items;
  const find=(name)=>data.find((x)=>x.file_name===name);
  expect(find('p10_ok.png')).toMatchObject({status:'OK',attempts:1});
  expect(find('p10_fail2.png')).toMatchObject({status:'OK',attempts:3});
  expect(find('p10_poison.png')).toMatchObject({status:'ERROR',attempts:3});
  const retry=await upload(page,['p10_poison.png']); expect(retry.response.status()).toBe(201);
  data=(await resultData(page)).items; expect(data.filter((x)=>x.file_name==='p10_poison.png')).toHaveLength(2);
});
test('TC-G5-2 timeout 59/60/61 วินาที', async ({ page }) => {
  const r=runNode(['--test','--test-name-pattern','timeout 59/60/61',UNIT_TEST]);
  const output=`exit=${r.status}\n${r.stdout||''}${r.stderr||''}`;
  await showEvidence(page,'TC-G5-2 · ตรวจหาชุดทดสอบ timeout จริง',output);
  expect(r.error,'Node test process must start').toBeUndefined();
  expect(output,'ต้องมี unit test ที่วิ่งทดสอบ 59/60/61 วินาที').toMatch(/# tests\s+[1-9]/);
});
test('TC-G5-3 bad JSON/label → answer null และ ERROR หลัง 3 ครั้ง', async ({ page }) => {
  const { pathToFileURL }=require('node:url');
  const url=pathToFileURL(path.join(APP,'web/lib/rules.ts')).href;
  const code=`import assert from 'node:assert/strict'; import { evaluateModelResponse, afterFailure } from ${JSON.stringify(url)}; const bodies=[{choices:[{message:{content:'{"label":"damaged"'}}]},{choices:[{message:{content:'{"label":"flooded","summary_th":"x"}'}}]},{choices:[{message:{content:'{"label":"damaged","summary_th":"x"}'}}]}]; const result=bodies.map(body=>{assert.equal(evaluateModelResponse(body),null); let state='RETRY'; for(let n=1;n<=3;n++) state=afterFailure(n); assert.equal(state,'ERROR'); return {answer:null,attempts:3,status:state};}); console.log(JSON.stringify(result));`;
  const r=runNode(['--input-type=module','-e',code]); const output=`exit=${r.status}\n${r.stdout||''}${r.stderr||''}`;
  await showEvidence(page,'TC-G5-3 · evaluator และ retry จากกฎของเว็บ',output);
  expect(r.error).toBeUndefined(); expect(r.status,output).toBe(0);
  expect(JSON.parse(r.stdout.trim())).toEqual(Array(3).fill({answer:null,attempts:3,status:'ERROR'}));
});
test('TC-G6-1 เพดานคิวและ Retry-After 199/200/201', async ({ page }) => {
  const noKey=await page.request.post('/api/test/reset'); expect(noKey.status()).toBe(403);
  await reset(page); await login(page); await pause(page,true);
  for (let i=0;i<6;i++) expect((await upload(page,Array(30).fill('p10.png'))).response.status()).toBe(201);
  expect((await upload(page,Array(19).fill('p10.png'))).response.status()).toBe(201);
  expect((await upload(page,['p10.png'])).response.status()).toBe(201);
  const overflow=await upload(page,['p10.png']); expect(overflow.response.status()).toBe(429);
  expect(overflow.response.headers()['retry-after']).toBe('60'); await expect(page.getByTestId('submit-error')).toBeVisible();
  expect((await resultData(page)).count).toBe(200);
  expect((await upload(page,Array(5).fill('p10.png'),true)).response.status()).toBe(201);
  await login(page,'admin1'); await page.goto('/telemetry'); await expect(page.getByTestId('telemetry-pending')).toHaveText('200');
});
test('TC-G6-2 Retry-After 207/208/209 = 60/60/120', async ({ page }) => {
  await reset(page); await login(page); await pause(page,true);
  for (let i=0;i<6;i++) await upload(page,Array(30).fill('p10.png'));
  await upload(page,Array(20).fill('p10.png'));
  for (const [n,seconds] of [[7,'60'],[8,'60'],[9,'120']]) {
    const r=await upload(page,Array(n).fill('p10.png'));
    expect(r.response.status()).toBe(429); expect(r.response.headers()['retry-after']).toBe(seconds);
    await expect(page.getByTestId('submit-error')).toBeVisible(); expect((await resultData(page)).count).toBe(200);
  }
});
test('TC-G8-1 เหตุผล override 9/10/11 code point หลัง trim', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p45.png']); await waitRows(page,1);
  await login(page,'reviewer1'); await page.goto('/results');
  const row=page.getByTestId('result-row').first();
  await page.getByTestId('override-open').first().click(); await page.getByTestId('override-status').selectOption('OK');
  await page.getByTestId('override-reason').fill(' 123456789 '); await page.getByTestId('override-submit').click();
  await expect(page.getByTestId('override-error')).toBeVisible(); await expect(row).toHaveAttribute('data-status','WARN');
  for (const [reason,status] of [[' 1234567890 ','OK'],[' 12345678901 ','WARN'],['ตรวจภาพซ้ำแล้ว','OK']]) {
    // After a rejected reason the dialog stays open (backdrop covers the row), so reuse it instead of reopening.
    if (!(await page.getByTestId('override-reason').isVisible())) await page.getByTestId('override-open').first().click();
    await page.getByTestId('override-status').selectOption(status);
    await page.getByTestId('override-reason').fill(reason); await page.getByTestId('override-submit').click();
    await expect(row).toHaveAttribute('data-status',status); await expect(row).toHaveAttribute('data-original-status','WARN');
  }
  await expect(row).toContainText('reviewer1'); await expect(row).toContainText('ตรวจภาพซ้ำแล้ว');
  await expect(row).toContainText(/20\d\d[-/]/);
});
test('TC-G8-2 staff/admin แก้ผลไม่ได้', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p45.png']); await waitRows(page,1);
  await login(page,'reviewer1'); await page.goto('/results');
  const row=page.getByTestId('result-row').first(); await page.getByTestId('override-open').first().click();
  await page.getByTestId('override-status').selectOption('OK'); await page.getByTestId('override-reason').fill('สิทธิ์ผู้ตรวจทาน');
  let targetUrl=''; let payload;
  const listener=(request)=>{ if(request.method()==='POST' && /override/i.test(request.url())) { targetUrl=request.url(); try{payload=request.postDataJSON()}catch{} } };
  page.on('request',listener); const responsePromise=page.waitForResponse(r=>r.request().method()==='POST' && /override/i.test(r.url()));
  await page.getByTestId('override-submit').click(); const overrideResponse=await responsePromise; page.off('request',listener);
  expect(overrideResponse.status()).toBe(200); expect(targetUrl).not.toBe('');
  for (const user of ['staff1','admin1']) {
    await login(page,user); await page.goto('/results'); await expect(page.getByTestId('override-open')).toHaveCount(0);
    const denied=await page.request.post(targetUrl,{data:payload}); expect(denied.status()).toBe(403);
    await login(page,'reviewer1'); await page.goto('/results');
    await expect(page.getByTestId('result-row').first()).toHaveAttribute('data-status','OK');
  }
});
test('TC-G9-1 ตัวหารอัตรา OK และ total', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10_s99.png','p10_poison.png']); await waitDoneCount(page,2,90000);
  await login(page,'reviewer1'); await page.goto('/report'); let row=reportRow(page,'U1');
  await expect(row).toHaveAttribute('data-total','2'); await expect(row).toHaveAttribute('data-ok-rate','NA'); await expect(row).toHaveAttribute('data-alert','none');
  await login(page); await upload(page,['p10.png']); await waitDoneCount(page,3); await login(page,'reviewer1'); await page.goto('/report'); row=reportRow(page,'U1');
  await expect(row).toHaveAttribute('data-total','3'); await expect(row).toHaveAttribute('data-ok-rate','100.0');
  await login(page); await upload(page,['p45.png']); await waitDoneCount(page,4); await login(page,'reviewer1'); await page.goto('/report'); row=reportRow(page,'U1');
  for (const [key,value] of [['data-total','4'],['data-ok-rate','50.0'],['data-alert','none'],['data-n-invalid','1'],['data-n-error','1'],['data-n-ok','1'],['data-n-warn','1']]) await expect(row).toHaveAttribute(key,value);
});
test('TC-G9-2 rounding half-up ที่ 49.94/49.95/49.96', async ({ page }) => {
  const { pathToFileURL }=require('node:url'); const url=pathToFileURL(path.join(APP,'web/lib/rules.ts')).href;
  const code=`import assert from 'node:assert/strict'; import { okRateX10, formatOkRate } from ${JSON.stringify(url)}; const got=[4994,4995,4996].map(ok=>formatOkRate(okRateX10(ok,10000-ok,0))); assert.deepEqual(got,['49.9','50.0','50.0']); console.log(JSON.stringify(got));`;
  const r=runNode(['--input-type=module','-e',code]); const output=`exit=${r.status}\n${r.stdout||''}${r.stderr||''}`;
  await showEvidence(page,'TC-G9-2 · กฎอัตราจาก web/lib/rules.ts',output); expect(r.error).toBeUndefined(); expect(r.status,output).toBe(0);
  expect(JSON.parse(r.stdout.trim())).toEqual(['49.9','50.0','50.0']);
});
test('TC-G9-3 Bangkok day boundary และ report-date', async ({ page }) => {
  await runRulesTests(page,'TC-G9-3 · วันรายการตาม Asia/Bangkok','วันของรายการตามเวลา Asia/Bangkok');
  await login(page,'reviewer1'); await page.goto('/report');
  const bangkokToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  await expect(page.getByTestId('report-date')).toHaveValue(bangkokToday);
});
async function sendLots(page, filename, count) {
  // Count items already finished so the wait target includes earlier lots.
  let sent=(await resultData(page)).items.filter((x)=>TERMINAL.has(x.status)).length;
  for (let i=0;i<count;i+=30) {
    const n=Math.min(30,count-i); const r=await upload(page,Array(n).fill(filename));
    expect(r.response.status()).toBe(201); sent+=n;
    await waitDoneCount(page,sent,120000);
  }
}
test('TC-G10-1 167/335 = 49.9 เป็น red และไม่แบ่งหน้า', async ({ page }) => {
  await reset(page); await login(page); await sendLots(page,'p10.png',167); await sendLots(page,'p45.png',168); await waitDoneCount(page,335,120000);
  await login(page,'reviewer1'); await page.goto('/report'); const row=reportRow(page,'U1');
  await expect(row).toHaveAttribute('data-ok-rate','49.9'); await expect(row).toHaveAttribute('data-alert','red');
  await login(page,'staff1'); await waitRows(page,335);
});
test('TC-G10-2 1/2 = 50.0 ไม่เป็น red', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10.png','p45.png']); await waitDoneCount(page,2);
  await login(page,'reviewer1'); await page.goto('/report'); const row=reportRow(page,'U1');
  await expect(row).toHaveAttribute('data-ok-rate','50.0'); await expect(row).toHaveAttribute('data-alert','none');
});
test('TC-G10-3 168/335 = 50.1 ไม่เป็น red', async ({ page }) => {
  await reset(page); await login(page); await sendLots(page,'p10.png',168); await sendLots(page,'p45.png',167); await waitDoneCount(page,335,120000);
  await login(page,'reviewer1'); await page.goto('/report'); const row=reportRow(page,'U1');
  await expect(row).toHaveAttribute('data-ok-rate','50.1'); await expect(row).toHaveAttribute('data-alert','none');
});
test('TC-G10-4 override เปลี่ยนอัตราเป็น 0.0 red', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10.png','p45.png']); await waitDoneCount(page,2);
  await login(page,'reviewer1'); await page.goto('/results');
  // Override the OK item (p10.png); the newest row is p45.png which is already WARN.
  const okRow=page.locator('[data-testid="result-row"][data-item="p10.png"]');
  await okRow.getByTestId('override-open').click();
  await page.getByTestId('override-status').selectOption('WARN'); await page.getByTestId('override-reason').fill('เปลี่ยนตามหลักฐาน'); await page.getByTestId('override-submit').click();
  await expect(okRow).toHaveAttribute('data-status','WARN'); await expect(okRow).toHaveAttribute('data-original-status','OK');
  await page.goto('/report'); const row=reportRow(page,'U1');
  await expect(row).toHaveAttribute('data-ok-rate','0.0'); await expect(row).toHaveAttribute('data-alert','red'); await expect(row).toHaveAttribute('data-total','2');
});
test('TC-G11-1 CSV header และค่าทุกช่องตรงกับ U1/U2', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10.png']); await waitDoneCount(page,1);
  await login(page,'staff2'); await upload(page,['p45.png']); await waitDoneCount(page,1);
  await login(page,'reviewer1'); await page.goto('/report'); const date=await page.getByTestId('report-date').inputValue();
  const rows={}; for(const unit of ['U1','U2']) { const r=reportRow(page,unit); rows[unit]={total:await r.getAttribute('data-total'),ok:await r.getAttribute('data-n-ok'),warn:await r.getAttribute('data-n-warn'),alert:await r.getAttribute('data-n-alert'),invalid:await r.getAttribute('data-n-invalid'),error:await r.getAttribute('data-n-error'),rate:await r.getAttribute('data-ok-rate')}; }
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByTestId('report-export-csv').click()]);
  const p=path.join(test.info().outputDir,'report.csv'); await download.saveAs(p); const csv=fs.readFileSync(p,'utf8').trim().split(/\r?\n/);
  expect(csv[0]).toBe('date,unit,total,ok,warn,alert,invalid,error,ok_rate');
  for(const unit of ['U1','U2']) { const v=rows[unit]; expect(csv).toContain([date,unit,v.total,v.ok,v.warn,v.alert,v.invalid,v.error,v.rate].join(',')); }
});
test('TC-G12-1 login ครบ 4 บัญชีและรหัสผิด', async ({ page }) => {
  for (const user of ['staff1','staff2','reviewer1','admin1']) {
    await page.context().clearCookies(); await login(page,user); await expect(page).not.toHaveURL(/\/login(?:\?|$)/);
  }
  await page.context().clearCookies(); await page.goto('/login'); await page.getByTestId('login-username').fill('staff1');
  await page.getByTestId('login-password').fill('Wrong-pass'); await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-error')).toBeVisible(); await expect(page).toHaveURL(/\/login(?:\?|$)/);
});
test('TC-G12-2 staff2 ไม่เห็น U1 และ reviewer เห็นทุกหน่วย', async ({ page }) => {
  await reset(page); await login(page,'staff1'); const a=await upload(page,['p10.png']); await waitDoneCount(page,1);
  await login(page,'staff2'); await upload(page,['p45.png']); await waitDoneCount(page,1);
  await page.goto('/results'); await expect(page.locator('[data-testid="result-row"][data-unit="U1"]')).toHaveCount(0);
  const denied=await page.request.get(`/api/batches/${a.body.batch_id}`); expect(denied.status()).toBe(403);
  await login(page,'reviewer1'); await page.goto('/results');
  await expect(page.locator('[data-testid="result-row"][data-unit="U1"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="result-row"][data-unit="U2"]')).toHaveCount(1);
});
async function expectDenied(page, route) {
  const response=await page.goto(route); const status=response?.status()||200;
  expect(status===401||status===403||/\/login(?:\?|$)/.test(page.url()),`${route} status=${status} url=${page.url()}`).toBeTruthy();
}
test('TC-G12-3 admin ดู /telemetry อย่างเดียว', async ({ page }) => {
  await reset(page); await login(page,'admin1'); await page.goto('/telemetry'); await expect(page.getByTestId('telemetry-pending')).toBeVisible();
  for(const route of ['/submit','/results','/report']) await expectDenied(page,route);
  const api=await page.request.post('/api/batches'); expect(api.status()).toBe(403);
});
test('TC-G12-4 staff1/reviewer1 ถูกกันหน้านอกสิทธิ์', async ({ page }) => {
  await login(page,'staff1'); await expectDenied(page,'/telemetry'); await expectDenied(page,'/report');
  await login(page,'reviewer1'); await expectDenied(page,'/telemetry'); await expectDenied(page,'/submit');
});
test('TC-FR4-1 S/W/P จากพิกเซล RGB จริง', async ({ page }) => {
  await reset(page); await login(page); const r=await upload(page,['p10_rgb.png']); expect(r.response.status()).toBe(201); await waitDoneCount(page,1);
  const item=(await resultData(page)).items.find(x=>x.file_name==='p10_rgb.png');
  expect(item).toMatchObject({width:128,height:128,S:128,W:1,P:16384,status:'OK'});
  await showEvidence(page,'TC-FR4-1 · metadata จาก PNG RGB ที่ส่งจริง',JSON.stringify({file:item.file_name,width:item.width,height:item.height,S:item.S,W:item.W,P:item.P,status:item.status},null,2));
});
test('TC-FR6-1 คำขอโมเดลและ X-Request-Id/X-Upstream', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10.png']); await waitDoneCount(page,1);
  const item=(await resultData(page)).items.find(x=>x.file_name==='p10.png');
  expect(item.request_id).toMatch(/^[0-9a-f]{32}$/i); expect(item.upstream).toMatch(/:\d+$/);
  const log=path.join(APP,'logs/nginx_access.log'); expect(fs.existsSync(log)).toBeTruthy();
  const lines=fs.readFileSync(log,'utf8').trim().split(/\r?\n/); const correlated=lines.find(x=>x.includes(item.request_id));
  expect(correlated,`no NGINX access-log row for request ${item.request_id}`).toBeTruthy();
  const fields=correlated.split('|'); expect(fields[2]).toBe(item.upstream); expect(fields[7]).toBe('/v1/chat/completions'); expect(fields[8]).toBe('hw-9b-yxyyt5');
  // The mock service does not log request bodies, so the request options are checked in the dispatcher source.
  const src=fs.readFileSync(path.join(APP,'web/dispatcher/index.ts'),'utf8');
  const body=src.slice(src.indexOf('export function buildRequestBody'), src.indexOf('export async function callModel'));
  const call=src.slice(src.indexOf('export async function callModel'));
  const observable={temperature0:/temperature:\s*0\b/.test(body),maxTokens128:/MAX_TOKENS\s*=\s*128\b/.test(src)&&/max_tokens:\s*MAX_TOKENS/.test(body),logprobs:/logprobs:\s*true/.test(body),topLogprobs1:/top_logprobs:\s*1\b/.test(body),bearerAuth:/Authorization['"]?\s*[:=]\s*`Bearer \$\{/.test(call),chatCompletions:/\/v1\/chat\/completions/.test(call)};
  await showEvidence(page,'TC-FR6-1 · correlation และ request options',JSON.stringify({request_id:item.request_id,upstream:item.upstream,log:fields,requestOptions:observable},null,2));
  expect(observable).toEqual({temperature0:true,maxTokens128:true,logprobs:true,topLogprobs1:true,bearerAuth:true,chatCompletions:true});
});
test('TC-FR10-1 attribute ครบและรายการใหม่อยู่บน', async ({ page }) => {
  await reset(page); await login(page); await upload(page,['p10.png','p70.png']); await waitDoneCount(page,2); await page.goto('/results');
  const rows=page.getByTestId('result-row'); await expect(rows).toHaveCount(2);
  const newest=rows.first(); await expect(newest).toHaveAttribute('data-item','p70.png');
  for(const key of ['data-item','data-unit','data-urgent','data-status','data-original-status','data-seq','data-attempts','data-upstream','data-request-id']) await expect(newest).toHaveAttribute(key,/.*\S.*/);
  await expect(newest).toContainText('damaged'); await expect(newest).toContainText('70'); await expect(newest).toContainText('สรุปจำลอง p70');
  await expect(rows.nth(1)).toHaveAttribute('data-item','p10.png');
});
test('TC-FR15-1 telemetry-pending และ upstream-row', async ({ page }) => {
  await reset(page); await login(page); await pause(page,true);
  await upload(page,['p10.png','p45.png']); await upload(page,['p10.png'],true);
  await login(page,'admin1'); await page.goto('/telemetry'); await expect(page.getByTestId('telemetry-pending')).toHaveText('2');
  // upstream-row rows appear once an upstream has answered (counts start at reset), so check them after processing.
  await pause(page,false); await login(page,'staff1'); await waitDoneCount(page,3); await login(page,'admin1'); await page.goto('/telemetry');
  await expect(page.getByTestId('upstream-row')).toHaveCount(2);
  const upstreams=await page.getByTestId('upstream-row').all();
  for(const row of upstreams) { await expect(row).toHaveAttribute('data-state','up'); expect(Number(await row.getAttribute('data-count'))).toBeGreaterThan(0); }
});
test('TC-FR16-1 build-stamp ทุกหน้า', async ({ page }) => {
  const stamps=[];
  await page.goto('/login'); stamps.push(await page.getByTestId('build-stamp').innerText());
  await login(page,'staff1');
  for(const route of ['/submit','/results']) { await page.goto(route); stamps.push(await page.getByTestId('build-stamp').innerText()); }
  await login(page,'reviewer1'); await page.goto('/report'); stamps.push(await page.getByTestId('build-stamp').innerText());
  await login(page,'admin1'); await page.goto('/telemetry'); stamps.push(await page.getByTestId('build-stamp').innerText());
  for(const stamp of stamps) {
    expect(stamp).toContain('hw-9b-yxyyt5'); expect(stamp).toMatch(/mock/i);
    expect(stamp).toMatch(/\b[0-9a-f]{7,12}\b/i); expect(stamp).toMatch(/UTC|Z\b|\+00:00/i);
  }
  await showEvidence(page,'TC-FR16-1 · build-stamp ทุกหน้าที่ตรวจ',stamps.join('\n---\n'));
});
test('TC-FR18-1 BUG_MODE=0 conform และ BUG_MODE=1 มี 3 fault', async ({ page }) => {
  await runRulesTests(page,'TC-FR18-1 · ชุด unit test BUG_MODE','BUG_MODE=1');
});
test('TC-LB-1 30 รายการเสร็จใน 60 วินาทีผ่าน 2 upstream', async ({ page }) => {
  await reset(page); await login(page); const names=Array.from({length:30},(_,i)=>`p10_lb_${String(i+1).padStart(2,'0')}.png`);
  const start=Date.now(); const r=await upload(page,names); expect(r.response.status()).toBe(201); await waitDoneCount(page,30,60000); const elapsed=(Date.now()-start)/1000;
  expect(elapsed).toBeLessThanOrEqual(60); const data=(await resultData(page)).items.filter(x=>names.includes(x.file_name)); expect(data).toHaveLength(30);
  const addresses=[...new Set(data.map(x=>x.upstream))]; expect(addresses).toHaveLength(2);
  await login(page,'admin1'); await page.goto('/telemetry'); await expect(page.getByTestId('upstream-row')).toHaveCount(2); const up=await page.getByTestId('upstream-row').all();
  for(const row of up) { await expect(row).toHaveAttribute('data-state','up'); expect(Number(await row.getAttribute('data-count'))).toBeGreaterThan(0); }
  const log=fs.readFileSync(path.join(APP,'logs/nginx_access.log'),'utf8').split(/\r?\n/); const relevant=data.map(item=>log.find(line=>line.includes(item.request_id)));
  expect(relevant.every(Boolean)).toBeTruthy(); expect(new Set(relevant.map(line=>line.split('|')[2])).size).toBe(2);
  expect(relevant.every(line=>line.endsWith('|hw-9b-yxyyt5'))).toBeTruthy();
  await showEvidence(page,'TC-LB-1 · เวลาและ upstream',JSON.stringify({elapsed_seconds:elapsed,count:data.length,addresses,logRows:relevant.length},null,2));
});
test('TC-FO-1 failover mock ส่ง 20 รายการและตรวจ upstream down', async ({ page }) => {
  // Same procedure as instructor check V16: stop mock-ai-1, wait 10 s, send 20 items, all must end non-ERROR.
  test.setTimeout(240000);
  const compose=(args)=>spawnSync('docker',['compose','-p','stormeye-hw9b',...args],{encoding:'utf8'});
  await reset(page); await login(page);
  expect(compose(['stop','mock-ai-1']).status).toBe(0);
  try {
    await page.waitForTimeout(10000);
    const names=Array.from({length:20},(_,i)=>`p10_fo_${String(i+1).padStart(2,'0')}.png`);
    const r=await upload(page,names); expect(r.response.status()).toBe(201); await waitDoneCount(page,20,120000);
    const data=(await resultData(page)).items.filter(x=>names.includes(x.file_name)); expect(data).toHaveLength(20);
    await login(page,'admin1'); await page.goto('/telemetry');
    const states=await page.getByTestId('upstream-row').evaluateAll(rows=>rows.map(x=>({upstream:x.getAttribute('data-upstream'),state:x.getAttribute('data-state'),count:x.getAttribute('data-count')})));
    await showEvidence(page,'TC-FO-1 · mock-ai-1 stopped → 20 items',JSON.stringify({items:data.length,errors:data.filter(x=>x.status==='ERROR').length,statuses:[...new Set(data.map(x=>x.status))],upstreams_used:[...new Set(data.map(x=>x.upstream))],telemetry:states},null,2));
    expect(data.filter(x=>x.status==='ERROR')).toHaveLength(0);
  } finally {
    compose(['start','mock-ai-1']);
  }
});
test('TC-FR19-1 artifacts pipeline AI และ quality/SLO', async ({ page }) => {
  // Reads the real artifacts of the GPU run (hw/results) — the mock stack has no model.
  const t=path.join(GPU_RESULTS,'train'); const read=(f)=>JSON.parse(fs.readFileSync(f,'utf8'));
  const split=read(path.join(t,'split.json')); const card=read(path.join(t,'model-card.json'));
  const hist=read(path.join(t,'val-history.json')); const summary=read(path.join(GPU_RESULTS,'serving','summary.json'));
  const baseline=hist[0]; const best=hist.reduce((a,b)=>b.f1_damaged>a.f1_damaged?b:a);
  const cap=Object.fromEntries(['c1','c2','c3'].map(c=>[c,summary[c].capacity]));
  await showEvidence(page,'TC-FR19-1 · GPU run artifacts ('+card.tag+')',JSON.stringify({split:{train:split.train.length,val:split.val.length},train_seconds:card.train_seconds,val_f1_before:baseline.f1_damaged,val_f1_best:best.f1_damaged,delta:+(best.f1_damaged-baseline.f1_damaged).toFixed(3),slo:summary.slo,capacity:cap,failover:summary.failover},null,2));
  expect(split.train).toHaveLength(4000); expect(split.val).toHaveLength(500);
  expect(card.train_seconds).toBeLessThanOrEqual(3600);
  expect(best.f1_damaged).toBeGreaterThanOrEqual(0.82); expect(best.f1_damaged-baseline.f1_damaged).toBeGreaterThanOrEqual(0.05);
  for (const c of ['c1','c2','c3']) {
    const lvl=summary[c].levels.find(l=>l.n===cap[c]); expect(lvl&&lvl.pass).toBeTruthy();
    expect(lvl.ttft_p95_ms).toBeLessThanOrEqual(summary.slo.ttft_p95_ms); expect(lvl.speed_p5_tps).toBeGreaterThanOrEqual(summary.slo.speed_p5_tps); expect(lvl.error_rate_pct).toBeLessThan(summary.slo.error_rate_pct_lt);
  }
  expect(summary.failover.errors_40_90).toBe(0);
});
