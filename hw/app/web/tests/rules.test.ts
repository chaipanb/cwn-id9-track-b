/**
 * Unit tests ของ web/lib/rules.ts (StormEye)
 * รัน: node --test web/tests/rules.test.ts   (Node ≥ 22.18 รัน TypeScript ได้ตรง ไม่ต้องติดตั้งแพ็กเกจ)
 * ครอบคลุมทุกจุดในตารางค่าขอบของโจทย์ข้อ 6 (R1–R4 · G7) + TC-SUM-1 · TC-MOCK-1 + G1–G12 + BUG_MODE=1
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync, crc32 } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  analyzeImage,
  analyzeImageAsync,
  afterFailure,
  buildBatchSummary,
  buildReportRow,
  can,
  canViewUnit,
  checkBatchSize,
  checkImageFile,
  checkQueueCapacity,
  checkTextItem,
  checkUrgent,
  chooseNextKind,
  classifyDetailed,
  classifyStatus,
  codePointLength,
  confPctFromLogprobs,
  detectImageType,
  evaluateModelResponse,
  formatOkRate,
  ImageDecodeError,
  isCloudy,
  labelValueTokens,
  MAX_IMAGE_BYTES,
  mockAnswer,
  mockPctFromName,
  mostSevere,
  nextUrgentStreak,
  okRateX10,
  parseModelText,
  pPctFrom,
  reportAlert,
  reportCsv,
  REPORT_CSV_COLUMNS,
  retryAfterSeconds,
  bangkokDate,
  validateBatch,
  validateBatchAsync,
  validateOverride,
  type ImageInfo,
  type RuleOptions,
} from '../lib/rules.ts';

const OK: RuleOptions = { bugMode: false };
const BUGGY: RuleOptions = { bugMode: true };

// ───────────── ตัวสร้างภาพ PNG จริง (ไม่พึ่งแพ็กเกจ) ─────────────

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)) >>> 0);
  return out;
}

/** PNG RGB 8 บิต · pixel(x, y) → [r, g, b] */
function makePng(w: number, h: number, pixel: (x: number, y: number) => [number, number, number]): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const raw = new Uint8Array(h * (1 + w * 3));
  let o = 0;
  for (let y = 0; y < h; y++) {
    raw[o++] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = pixel(x, y);
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', new Uint8Array(deflateSync(raw))),
    chunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let p = 0;
  for (const c of parts) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

const GRAY: [number, number, number] = [128, 128, 128];
const WHITE: [number, number, number] = [255, 255, 255];
const grayPng = (w: number, h: number) => makePng(w, h, () => GRAY);
/** PNG 100 × 100 ที่ n แถวบนเป็นสีขาว ที่เหลือสีเทา */
const cloudPng = (rows: number) => makePng(100, 100, (_x, y) => (y < rows ? WHITE : GRAY));

// JPG จริง (สร้างด้วย Pillow/libjpeg · W อ้างอิงคำนวณจาก Pillow)
const JPG = {
  gray99x128: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCACAAGMDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/Z",
    0,
  ],
  gray100x128: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCACAAGQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/Z",
    0,
  ],
  gray101x128: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCACAAGUDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/Z",
    0,
  ],
  cloud70_sub0: [
    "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",
    6300,
  ],
  cloud70_sub2: [
    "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",
    6299,
  ],
  cloud70_gray: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/wAALCABkAGQBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APsuiiiivzpr7R/Zq/5IpoH/AG8/+lMtei0UUUUUUUUUV+dNfaP7NX/JFNA/7ef/AEplr0Wiiiiiiiiiivzpr7R/Zq/5IpoH/bz/AOlMtei0UUUUUUUUUV+dNfaP7NX/ACRTQP8At5/9KZa9Foooooooooor86a+0f2av+SKaB/28/8ApTLXotFFFFFFFFFFfnTX2j+zV/yRTQP+3n/0plr0Wiiiiiiiiiivzpr7R/Zq/wCSKaB/28/+lMtei0UUUUUUUUUV+dNfaP7NX/JFNA/7ef8A0plr0WiiiiiuM/4Wj4E/6Dv/AJKTf/EUf8LR8Cf9B3/yUm/+Io/4Wj4E/wCg7/5KTf8AxFH/AAtHwJ/0Hf8AyUm/+Io/4Wj4E/6Dv/kpN/8AEV8OV9V/AXx74T0X4T6Lpmp6r5F3D5/mR/Z5WxmeRhyqkdCO9dx/wtHwJ/0Hf/JSb/4ij/haPgT/AKDv/kpN/wDEUf8AC0fAn/Qd/wDJSb/4ij/haPgT/oO/+Sk3/wARR/wtHwJ/0Hf/ACUm/wDiKP8AhaPgT/oO/wDkpN/8RXzPRRRRXmldx4X/AOQFb/8AAv8A0I1p0UUUUUUUUUV5pXceF/8AkBW//Av/AEI1p0UUUUUUUUUV5pXceF/+QFb/APAv/QjWnRRRRRRRRRRXmldx4X/5AVv/AMC/9CNadFFFFFf/2Q==",
    6300,
  ],
  progressive: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wgARCABkAGQDASIAAhEBAxEB/8QAGQABAAMBAQAAAAAAAAAAAAAAAAYHCAQF/8QAGAEBAQADAAAAAAAAAAAAAAAAAAQCBQb/2gAMAwEAAhADEAAAAblAAzpovOkfRXTIo7IqdKGc4AAADOmi86R9FdMijsip0oZzgAAAM6aLzpH0V0yKOyKnShnOAAAAzpovOkfRXTIo7IqdKGc4AHjKzFmKzFmUbJozH0Vre5VPVTpbMVmznsxWYsxWYAARmTRmPovc6uXqp0oZzgAAAIyR9F7nUU6UM5wAP//EAB4QAAEEAwEBAQAAAAAAAAAAAAQABhUwIDM1BQMQ/9oACAEBAAEFAsm1xbG1xbG1xbG1xbG1xbG1xbG1xbG1xcpQFSgKlAVKAqUB/PBPE+PkygKlAVKAqUBUoCpQHMXRYLosF0WC6Mv/xAAgEQAAAwkBAAAAAAAAAAAAAAAAAQIEBSA0Q3GBscEQ/9oACAEDAQE/AfHBUx0Nkwu57icFTHQ2TC7nuJwVMdDZMLue4nBUx0Nkwu57icFTHQ2TC7nuJwVMdDZMLue4nBUx0Nkwu57g/8QAGxEAAAcBAAAAAAAAAAAAAAAAAAEDBCAyQRD/2gAIAQIBAT8B46wJ1KTrAnUpOsCdSk6wJ1KTrAnUpOsCdSk6wJ1KH//EACEQAAEDBAMAAwAAAAAAAAAAAAEDM6IAMIKyAhEgEBJR/9oACAEBAAY/AvSGWxuoZbG6hlsbqGWxuoZbG6hlsbqGWxuoZbH2/E0/E0/E0/E0/E/CKaivXId9j6n9NPxNPxNPxNPxNPxNPxPvjd43eN3j7//EAB0QAAICAgMBAAAAAAAAAAAAANHwALEwQQEQIGD/2gAIAQEAAT8h+oYYYYYYYYUOKHFDihxQ+ty7w3a4ihxQ4ocUOKHFD92Ly2Ly2Ly2L9//2gAMAwEAAgADAAAAEPPPlfPPPPPlfPPPPPlfPPPPPlfPPAAFiQAAAAFqQAAAAHoQAAP/xAAXEQADAQAAAAAAAAAAAAAAAAAgUfAQ/9oACAEDAQE/ENCMxhGYwjMYRmMIzGEZjCMwf//EABoRAAEFAQAAAAAAAAAAAAAAAMEAASChsRD/2gAIAQIBAT8Q4cKk2SOFSbJHCpNkjhUmyRwqTZI4VJskcKk2Q//EAB4QAAICAAcAAAAAAAAAAAAAAAEwYfARICExQVFg/9oACAEBAAE/EPXf/wD/AP8A/wD/AP777770h9FiJqQbEct999999qSbUk2pJtSWf//Z",
    6299,
  ],
  // JPG progressive (SOF2) เพิ่มเติม: 4:4:4 · 4:2:0 + restart marker · ขาวดำ · 4:2:2 · ขอบ R4
  prog_cloud70_444: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCABkAGQDAREAAhEBAxEB/8QAFwABAAMAAAAAAAAAAAAAAAAAAAYHCP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAdUgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAioAAAAABQAAAAAAAAAAAAAAAAAAAAAAAAAAP/xAAYEAADAQEAAAAAAAAAAAAAAAAABRZQYP/aAAgBAQABBQLqKhYVCwqFhULCoWFQsKhYVCwqFhULCoWFQsKhZq//xAAUEQEAAAAAAAAAAAAAAAAAAABw/9oACAEDAQE/ASn/xAAUEQEAAAAAAAAAAAAAAAAAAABw/9oACAECAQE/ASn/xAAaEAACAwEBAAAAAAAAAAAAAAACNACi0VBg/9oACAEBAAY/AvUM0LIzQsjNCyM0LIzQsjNCyM0LIzQsjNCyM0LIzQsjNCyM0LOr/8QAFBABAAAAAAAAAAAAAAAAAAAAcP/aAAgBAQABPyEp+++++++++++++//aAAwDAQACAAMAAAAQkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH//EABQRAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQMBAT8QKf/EABQRAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQIBAT8QKf/EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAT8QKZZZZZZZZZZZZZf/2Q==",
    7000,
  ],
  prog_cloud70_420_rst: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCABkAGQDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAcI/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/dAAQAAv/aAAwDAQACEAMQAAAB1SAD/9DVIAP/0dUgA//S1SAD/9PVIAP/1NUgA//V1SAD/9bVIAP/19UgA//Q1SAD/9HVIAP/0tUgA//T1SAD/9TVIAP/1b+gAv6AD//Wv6AC/oAP/9e/oAL+gA//0L+gAA//0QAP/9IAD//TAA//1AAP/9UAD//WAA//1wP/xAAXEAEAAwAAAAAAAAAAAAAAAAAQAAUW/9oACAEBAAEFAj//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//09RWTUVk/9TUVk1FZP/V1FZNRWT/1tRWTUVk/9fUVk1FZP/Q1FZNRWT/0dRWH//SP//TP//UP//VP//WP//XP//QP//RP//SP//TP//UP//VP//WP//XP//QP//RP//SP//TP//UP//VP//WP//XP//QP//RP//SP//Tn//EABURAQEAAAAAAAAAAAAAAAAAABAA/9oACAEDAQE/AT//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//17//xAAVEQEBAAAAAAAAAAAAAAAAAAAQAP/aAAgBAgEBPwE//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9e//8QAGRABAAIDAAAAAAAAAAAAAAAAEAACNKLR/9oACAEBAAY/Aj//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//08nS3Jk6W5P/1MnS3Jk6W5P/1cnS3Jk6W5P/1snS3Jk6W5P/18nS3Jk6W5P/0MnS3Jk6W5P/0cnS3D//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//05//xAAVEAEBAAAAAAAAAAAAAAAAAAAQAP/aAAgBAQABPyE//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M++//UPvv/1T77/9Y++//XPvv/0D77/9E+/9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9O//9oADAMBAAIAAwAAABDzz//Q88//0fPP/9Lzz//T88//1PPP/9Xzz//W88//1/PP/9Dzz//R88//0vPP/9Pzz//U88//1QAP/9YAD//XAA//0AAP/9EAD//SAA//0wAP/9QAD//VAA//1gAP/9cD/8QAFREBAQAAAAAAAAAAAAAAAAAAEAD/2gAIAQMBAT8QP//QP//RP//SP//TP//UP//VP//WP//XP//QP//RP//SP//TP//UP//VP//WP//XP//QP//RP//SP//TP//UP//VP//WP//Xv//EABURAQEAAAAAAAAAAAAAAAAAABAA/9oACAECAQE/ED//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//1z//0D//0T//0j//0z//1D//1T//1j//17//xAAVEAEBAAAAAAAAAAAAAAAAAAAQAP/aAAgBAQABPxA//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9Mll//UJZf/1SWX/9Yll//XJZf/0CWX/9El/9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9M//9Q//9U//9Y//9c//9A//9E//9I//9O//9k=",
    7000,
  ],
  prog_cloud70_gray: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/wgALCABkAGQBAREA/8QAFwABAAMAAAAAAAAAAAAAAAAAAAYHCP/aAAgBAQAAAAHVIAAAAAAAAAAAAAAAACKgAUAAAAAAAAAP/8QAGBAAAwEBAAAAAAAAAAAAAAAAAAUWUGD/2gAIAQEAAQUC6ioWFQsKhYVCwqFhULCoWFQsKhYVCwqFhULCoWav/8QAGhAAAgMBAQAAAAAAAAAAAAAAAjQAotFQYP/aAAgBAQAGPwL1DNCyM0LIzQsjNCyM0LIzQsjNCyM0LIzQsjNCyM0LIzQsjNCzq//EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAT8hKfvvvvvvvvvvvvv/2gAIAQEAAAAQ/wD/AP8A/wD/AP8A/wD/AP8A/wD/AP8A/wAAAAAAAAAAAH//xAAUEAEAAAAAAAAAAAAAAAAAAABw/9oACAEBAAE/ECmWWWWWWWWWWWWX/9k=",
    7000,
  ],
  prog_cloud50_422: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCABkAGQDASEAAhEBAxEB/8QAFwABAAMAAAAAAAAAAAAAAAAAAAYHCP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAdUgAAAAAAAAAAAAAAAAAAAAAAAAAAAoAAAAARUAAAAAAAAAAAAAAAAAAAAAAAAAAAH/xAAXEAADAQAAAAAAAAAAAAAAAAAABRZg/9oACAEBAAEFAsdUMyoZlQzKhmVDMqGZUMyoZlQzKhmVDMqGZUM8f//EABQRAQAAAAAAAAAAAAAAAAAAAGD/2gAIAQMBAT8BN//EABQRAQAAAAAAAAAAAAAAAAAAAGD/2gAIAQIBAT8BN//EABkQAAIDAQAAAAAAAAAAAAAAAAI0AKLRYP/aAAgBAQAGPwLjmaDkZoORmg5GaDkZoORmg5GaDkZoORmg5GaDkZoORmg5GaDnH//EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAT8hKfvvvvvvvvvvvvv/2gAMAwEAAgADAAAAEMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMzMAAAAAAAAAAAAAAAAAAAAAAAAAAAA//xAAUEQEAAAAAAAAAAAAAAAAAAABg/9oACAEDAQE/EDf/xAAUEQEAAAAAAAAAAAAAAAAAAABg/9oACAECAQE/EDf/xAAUEAEAAAAAAAAAAAAAAAAAAABw/9oACAEBAAE/ECmWWWWWWWWWWWWX/9k=",
    5000,
  ],
  prog_gray99x128: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCACAAGMDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAQUCUP/EABQRAQAAAAAAAAAAAAAAAAAAAFD/2gAIAQMBAT8BY//EABQRAQAAAAAAAAAAAAAAAAAAAFD/2gAIAQIBAT8BY//EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEABj8CUP/EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAT8hUP/aAAwDAQACAAMAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAUP/aAAgBAwEBPxBj/8QAFBEBAAAAAAAAAAAAAAAAAAAAUP/aAAgBAgEBPxBj/8QAFBABAAAAAAAAAAAAAAAAAAAAcP/aAAgBAQABPxBQ/9k=",
    0,
  ],
  prog_gray100x128: [
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wgARCACAAGQDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAQUCUP/EABQRAQAAAAAAAAAAAAAAAAAAAFD/2gAIAQMBAT8BY//EABQRAQAAAAAAAAAAAAAAAAAAAFD/2gAIAQIBAT8BY//EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEABj8CUP/EABQQAQAAAAAAAAAAAAAAAAAAAHD/2gAIAQEAAT8hUP/aAAwDAQACAAMAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAUP/aAAgBAwEBPxBj/8QAFBEBAAAAAAAAAAAAAAAAAAAAUP/aAAgBAgEBPxBj/8QAFBABAAAAAAAAAAAAAAAAAAAAcP/aAAgBAQABPxBQ/9k=",
    0,
  ],
} as Record<string, [string, number]>;
const jpg = (k: string) => new Uint8Array(Buffer.from(JPG[k][0], 'base64'));
/** เปลี่ยน SOF0 ของไฟล์ baseline เป็น SOF9 (arithmetic) เพื่อจำลอง JPG ชนิดที่ตัวถอดรหัสไม่รองรับ */
const sof9 = () => {
  const b = jpg('gray100x128').slice();
  const i = b.findIndex((v, j) => v === 0xff && b[j + 1] === 0xc0);
  b[i + 1] = 0xc9;
  return b;
};

/** สถานะของภาพ + p_pct ตามที่เว็บคิดจริง: analyzeImage จากไบต์ของไฟล์ → classifyStatus */
function statusOf(p: number, bytes: Uint8Array, opts: RuleOptions = OK): string {
  const img: ImageInfo = analyzeImage(bytes);
  return classifyStatus({ pPct: p, S: img.S, W: img.W, P: img.P }, opts);
}
const G128 = grayPng(128, 128);

// ───────────── ตารางค่าขอบของโจทย์ (หัวข้อ 5) ─────────────

describe('ตารางค่าขอบ R1–R4 (BUG_MODE=0)', () => {
  const pCases: Array<[string, number, string]> = [
    ['TC-R2-1', 34, 'OK'],
    ['TC-R2-2', 35, 'WARN'],
    ['TC-R2-3', 36, 'WARN'],
    ['TC-R1-1', 39, 'WARN'],
    ['TC-R1-2', 40, 'WARN'],
    ['TC-R1-3', 41, 'WARN'],
    ['TC-R1-4', 69, 'WARN'],
    ['TC-R1-5', 70, 'ALERT'],
    ['TC-R1-6', 71, 'ALERT'],
  ];
  for (const [id, p, want] of pCases) {
    test(`${id}: p${p} (ภาพเทา 128×128) → ${want}`, () => assert.equal(statusOf(p, G128), want));
  }

  test('R2 ใช้ช่วง 35–65 · 64/65 → WARN · 66 → WARN จาก R1 · R2 มีผลจริงเฉพาะ 35–39', () => {
    for (let p = 35; p <= 39; p++) {
      const d = classifyDetailed({ pPct: p, S: 128, W: 0, P: 16384 }, OK);
      assert.equal(d.status, 'WARN');
      assert.deepEqual(d.matched, ['R2']);
    }
    assert.deepEqual(classifyDetailed({ pPct: 65, S: 128, W: 0, P: 16384 }, OK).matched, ['R1', 'R2']);
    assert.deepEqual(classifyDetailed({ pPct: 66, S: 128, W: 0, P: 16384 }, OK).matched, ['R1']);
  });

  const cloud: Array<[string, number, string]> = [
    ['TC-R3-1', 59, 'OK'],
    ['TC-R3-2', 60, 'OK'],
    ['TC-R3-3', 61, 'INVALID'],
  ];
  for (const [id, rows, want] of cloud) {
    test(`${id}: p10 · PNG 100×100 ขาว ${rows} แถวบน → ${want}`, () => {
      const img = analyzeImage(cloudPng(rows));
      assert.equal(img.W, rows * 100);
      assert.equal(img.P, 10000);
      assert.equal(img.cloudy, rows > 60);
      assert.equal(statusOf(10, cloudPng(rows)), want);
    });
  }

  const size: Array<[string, number, string]> = [
    ['TC-R4-1', 99, 'INVALID'],
    ['TC-R4-2', 100, 'OK'],
    ['TC-R4-3', 101, 'OK'],
  ];
  for (const [id, w, want] of size) {
    test(`${id}: p10 · ภาพเทา ${w}×128 (PNG และ JPG) → ${want}`, () => {
      assert.equal(analyzeImage(grayPng(w, 128)).S, w);
      assert.equal(statusOf(10, grayPng(w, 128)), want);
      assert.equal(analyzeImage(jpg(`gray${w}x128`)).S, w);
      assert.equal(statusOf(10, jpg(`gray${w}x128`)), want);
    });
  }

  test('S = ด้านสั้น ไม่ว่าแนวตั้งหรือแนวนอน (128×99 → S 99 → INVALID)', () => {
    assert.equal(analyzeImage(grayPng(128, 99)).S, 99);
    assert.equal(statusOf(10, grayPng(128, 99)), 'INVALID');
  });
});

describe('G7 ลำดับสถานะ', () => {
  test('TC-PRI-1: p90 + ขาว 61 แถว → INVALID', () => assert.equal(statusOf(90, cloudPng(61)), 'INVALID'));
  test('TC-PRI-2: p90 + ภาพ 99×128 → INVALID', () => assert.equal(statusOf(90, grayPng(99, 128)), 'INVALID'));
  test('p90 + ขาว 60 แถว → ALERT · p50 + ขาว 61 แถว + 99 → INVALID', () => {
    assert.equal(statusOf(90, cloudPng(60)), 'ALERT');
    assert.equal(classifyStatus({ pPct: 50, S: 99, W: 6100, P: 10000 }, OK), 'INVALID');
  });
  test('mostSevere: INVALID > ALERT > WARN > OK', () => {
    assert.equal(mostSevere(['OK', 'WARN']), 'WARN');
    assert.equal(mostSevere(['WARN', 'ALERT', 'OK']), 'ALERT');
    assert.equal(mostSevere(['ALERT', 'INVALID', 'WARN']), 'INVALID');
    assert.equal(mostSevere([]), 'OK');
  });
});

describe('R3 เทียบจำนวนเต็ม W × 100 > 60 × P', () => {
  test('ค่าขอบตรงเส้น', () => {
    assert.equal(isCloudy(6000, 10000), false);
    assert.equal(isCloudy(6001, 10000), true);
    assert.equal(isCloudy(3, 5), false); // 60% พอดี
    assert.equal(isCloudy(2, 3), true); // 66.7%
  });
  test('นับเฉพาะพิกเซลที่ R,G,B ≥ 230 ทั้ง 3 ช่อง', () => {
    const img = analyzeImage(
      makePng(4, 1, (x) => [[230, 230, 230], [229, 255, 255], [255, 229, 255], [255, 255, 229]][x] as [number, number, number]),
    );
    assert.equal(img.W, 1);
  });
});

describe('ถอดรหัสภาพจริง PNG/JPG', () => {
  test('detectImageType ตาม magic bytes', () => {
    assert.equal(detectImageType(G128), 'png');
    assert.equal(detectImageType(jpg('gray100x128')), 'jpeg');
    assert.equal(detectImageType(new TextEncoder().encode('GIF89a....')), null);
  });
  test('JPG ภาพเทา: S ถูก และ W = 0', () => {
    const i = analyzeImage(jpg('gray101x128'));
    assert.deepEqual([i.format, i.width, i.height, i.S, i.W, i.P], ['jpeg', 101, 128, 101, 0, 101 * 128]);
  });
  for (const k of ['cloud70_sub0', 'cloud70_sub2', 'cloud70_gray']) {
    test(`JPG ${k}: W ตรงกับ libjpeg (Pillow) และเมฆบัง`, () => {
      const i = analyzeImage(jpg(k));
      assert.equal(i.W, JPG[k][1]);
      assert.equal(i.cloudy, true);
      assert.equal(statusOf(10, jpg(k)), 'INVALID');
    });
  }
  for (const k of ['progressive', 'prog_cloud70_444', 'prog_cloud70_420_rst', 'prog_cloud70_gray', 'prog_cloud50_422']) {
    test(`JPG progressive ${k}: ถอดรหัสแบบ sync ได้จริง W ตรงกับ libjpeg (Pillow)`, async () => {
      const b = jpg(k);
      assert.ok(b.some((v, i) => v === 0xff && b[i + 1] === 0xc2), 'ต้องเป็นไฟล์ SOF2 จริง');
      const i = analyzeImage(b);
      assert.deepEqual([i.format, i.width, i.height, i.S, i.P, i.W], ['jpeg', 100, 100, 100, 10000, JPG[k][1]]);
      assert.equal(i.cloudy, JPG[k][1] * 100 > 60 * 10000);
      assert.equal(statusOf(10, b), i.cloudy ? 'INVALID' : 'OK');
      assert.deepEqual(await analyzeImageAsync(b), i);
    });
  }
  test('JPG progressive ขอบ R4: S=99 → INVALID · S=100 → OK (p10)', () => {
    assert.equal(analyzeImage(jpg('prog_gray99x128')).S, 99);
    assert.equal(analyzeImage(jpg('prog_gray100x128')).S, 100);
    assert.equal(analyzeImage(jpg('prog_gray100x128')).W, 0);
    assert.equal(statusOf(10, jpg('prog_gray99x128')), 'INVALID');
    assert.equal(statusOf(10, jpg('prog_gray100x128')), 'OK');
  });
  test('JPG ชนิดที่ไม่รองรับ (arithmetic SOF9) → ImageDecodeError แบบ unsupported', () => {
    assert.throws(() => analyzeImage(sof9()), (e: unknown) => e instanceof ImageDecodeError && e.unsupported);
  });
  test('ไฟล์เสีย → ImageDecodeError', () => {
    assert.throws(() => analyzeImage(new Uint8Array([1, 2, 3])), ImageDecodeError);
    assert.throws(() => analyzeImage(G128.subarray(0, 40)), ImageDecodeError);
    assert.throws(() => analyzeImage(jpg('gray100x128').subarray(0, 200)), ImageDecodeError);
  });
  test('analyzeImageAsync ให้ผลเหมือน sync', async () => {
    assert.deepEqual(await analyzeImageAsync(cloudPng(61)), analyzeImage(cloudPng(61)));
  });
});

// ───────────── conf_pct / p_pct ─────────────

/** response แบบเดียวกับ mock-ai ใน docker-compose: logprob = ln((c + 0.5)/100) */
function mockBody(p: number) {
  const label = p >= 50 ? 'damaged' : 'undamaged';
  const c = label === 'damaged' ? p : 100 - p;
  const lp = c >= 100 ? 0 : Math.log((c + 0.5) / 100);
  const content = JSON.stringify({ label, summary_th: `สรุปจำลอง p${p}` });
  return {
    choices: [
      {
        message: { role: 'assistant', content },
        logprobs: {
          content: [
            { token: '"label": "', logprob: 0 },
            { token: label, logprob: lp },
            { token: '", "summary_th": "', logprob: 0 },
            { token: `สรุปจำลอง p${p}`, logprob: 0 },
            { token: '"', logprob: 0 },
          ],
        },
      },
    ],
    usage: { completion_tokens: 5 },
  };
}

describe('conf_pct และ p_pct', () => {
  test('conf_pct = ⌊exp(Σ logprob) × 100⌋', () => {
    assert.equal(confPctFromLogprobs([0]), 100);
    assert.equal(confPctFromLogprobs([Math.log(0.725)]), 72);
    assert.equal(confPctFromLogprobs([Math.log(0.9), Math.log(0.5)]), 45);
    assert.equal(confPctFromLogprobs([Math.log(0.999)]), 99);
    assert.equal(confPctFromLogprobs([-1e9]), 0);
    assert.equal(confPctFromLogprobs([]), null);
    assert.equal(confPctFromLogprobs([NaN]), null);
  });
  test('p_pct: damaged = conf · undamaged = 100 − conf', () => {
    assert.equal(pPctFrom('damaged', 94), 94);
    assert.equal(pPctFrom('undamaged', 92), 8);
  });
  test('mock body ทุกค่า 0–100 ได้ p_pct ตรงชื่อไฟล์', () => {
    for (let p = 0; p <= 100; p++) {
      const r = evaluateModelResponse(mockBody(p));
      assert.ok(r, `p${p}`);
      assert.equal(r.p_pct, p);
      assert.equal(r.answer.p_pct, p);
      assert.equal(r.label, p >= 50 ? 'damaged' : 'undamaged');
    }
  });
  test('ใช้ logprob ของทุก token ที่ซ้อนทับค่า label (รวม token คร่อมเครื่องหมายคำพูด) เท่านั้น', () => {
    const content = [
      { token: '{"', logprob: -5 },
      { token: 'label', logprob: -5 },
      { token: '": "', logprob: -5 },
      { token: 'dam', logprob: Math.log(0.9) },
      { token: 'aged', logprob: Math.log(0.5) },
      { token: '", "', logprob: Math.log(0.8) },
      { token: 'summary_th": "บ้าน"}', logprob: -5 },
    ];
    const toks = labelValueTokens(content)!;
    assert.deepEqual(toks.map((t) => t.token), ['dam', 'aged']);
    const body = { choices: [{ message: { content: '{"label": "damaged", "summary_th": "บ้าน"}' }, logprobs: { content } }] };
    const r = evaluateModelResponse(body)!;
    assert.equal(r.conf_pct, 45);
    assert.equal(r.p_pct, 45);
    const straddle = [
      { token: '{"label":"', logprob: -9 },
      { token: 'undamaged","', logprob: Math.log(0.81) },
      { token: 'summary_th":"x"}', logprob: -9 },
    ];
    assert.deepEqual(labelValueTokens(straddle)!.map((t) => t.token), ['undamaged","']);
  });
  test('answer = null เมื่อ JSON เสีย · label ไม่ใช่ 2 ค่า · ไม่มี logprobs', () => {
    const b = mockBody(72);
    assert.equal(evaluateModelResponse({ choices: [{ ...b.choices[0], message: { content: 'not json' } }] }), null);
    assert.equal(evaluateModelResponse({ choices: [{ ...b.choices[0], message: { content: '{"label":"maybe","summary_th":"x"}' } }] }), null);
    assert.equal(evaluateModelResponse({ choices: [{ message: b.choices[0].message }] }), null);
    assert.equal(evaluateModelResponse('{{'), null);
    assert.equal(evaluateModelResponse({}), null);
    assert.ok(evaluateModelResponse(JSON.stringify(b)));
  });
  test('parseModelText ตัดข้อความก่อน { และหลัง }', () => {
    assert.deepEqual(parseModelText('ตอบ: {"label": "undamaged", "summary_th": "ปกติ"} จบ'), { label: 'undamaged', summary_th: 'ปกติ' });
  });
  test('summary_len นับ code point หลังตัดช่องว่าง', () => {
    assert.equal(codePointLength('  สรุปจำลอง p72 '), 13);
    assert.equal(codePointLength('😀a'), 2);
    assert.equal(evaluateModelResponse(mockBody(72))!.answer.summary_len, Array.from('สรุปจำลอง p72').length);
  });
});

// ───────────── mock / batch-summary ─────────────

describe('โหมดจำลอง', () => {
  test('TC-MOCK-1: house.png (เทา 128×128) → p10 → OK', () => {
    assert.equal(mockPctFromName('house.png'), 10);
    assert.equal(statusOf(mockPctFromName('house.png'), G128), 'OK');
  });
  test('p<p_pct> มีข้อความต่อท้ายได้', () => {
    assert.equal(mockPctFromName('p72.png'), 72);
    assert.equal(mockPctFromName('p72_a.png'), 72);
    assert.equal(mockPctFromName('P100.JPG'), 100);
    assert.equal(mockPctFromName('p0.png'), 0);
    assert.equal(mockPctFromName('p101.png'), 10);
    assert.equal(mockPctFromName('p1000.png'), 10);
  });
  test('mockAnswer: label/summary_th', () => {
    assert.deepEqual(mockAnswer('p49.png'), { label: 'undamaged', p_pct: 49, conf_pct: 51, summary_th: 'สรุปจำลอง p49' });
    assert.equal(mockAnswer('p50.png').label, 'damaged');
  });
});

describe('batch-summary', () => {
  test('TC-SUM-1: p10 · p45 · p72 · p90 → OK 1 · WARN 1 · ALERT 2 · สรุป p90, p72, p45', () => {
    const items = [10, 45, 72, 90].map((p, i) => ({
      item: `p${p}.png`,
      p_pct: p,
      seq: i + 1,
      summary_th: `สรุปจำลอง p${p}`,
      status: classifyStatus({ pPct: p, S: 128, W: 0, P: 16384 }, OK),
    }));
    const s = buildBatchSummary(items);
    assert.deepEqual([s.counts.ok, s.counts.warn, s.counts.alert, s.counts.invalid, s.counts.error], [1, 1, 2, 0, 0]);
    assert.deepEqual(s.top.map((t) => t.summary_th), ['สรุปจำลอง p90', 'สรุปจำลอง p72', 'สรุปจำลอง p45']);
    assert.deepEqual(s.top.map((t) => t.rank), [1, 2, 3]);
  });
  test('p_pct เท่ากันเรียงตาม data-seq น้อยไปมาก · ไม่มี p_pct (ERROR) ไม่ติดอันดับ', () => {
    const s = buildBatchSummary([
      { item: 'a', p_pct: 80, seq: 7, summary_th: 'A', status: 'ALERT' },
      { item: 'b', p_pct: 80, seq: 3, summary_th: 'B', status: 'ALERT' },
      { item: 'c', p_pct: 95, seq: 9, summary_th: 'C', status: 'INVALID' },
      { item: 'd', p_pct: null, seq: 1, summary_th: null, status: 'ERROR' },
      { item: 'e', p_pct: 80, seq: 5, summary_th: 'E', status: 'ALERT' },
      { item: 'f', p_pct: null, seq: null, status: 'QUEUED' },
    ]);
    assert.deepEqual(s.top.map((t) => t.item), ['c', 'b', 'e']);
    assert.deepEqual([s.counts.alert, s.counts.invalid, s.counts.error, s.counts.pending, s.counts.total], [3, 1, 1, 1, 5]);
  });
  test('นับตามสถานะปัจจุบัน (หลังแก้ผล)', () => {
    const s = buildBatchSummary([{ p_pct: 72, seq: 1, status: 'OK', summary_th: 'x' }]);
    assert.equal(s.counts.ok, 1);
    assert.equal(s.counts.alert, 0);
  });
});

// ───────────── กติกากลาง G1–G12 ─────────────

describe('G1 ขนาดชุด', () => {
  test('0 → ปฏิเสธ · 1 → รับ · 30 → รับ · 31 → ปฏิเสธ', () => {
    assert.equal(checkBatchSize(0).ok, false);
    assert.equal(checkBatchSize(1).ok, true);
    assert.equal(checkBatchSize(29).ok, true);
    assert.equal(checkBatchSize(30).ok, true);
    assert.equal(checkBatchSize(31).ok, false);
  });
});

describe('G2 ขนาด/ชนิดรายการ', () => {
  test('5,242,879 · 5,242,880 → รับ · 5,242,881 → ปฏิเสธ', () => {
    assert.equal(MAX_IMAGE_BYTES, 5_242_880);
    assert.equal(checkImageFile('a.png', 5_242_879).ok, true);
    assert.equal(checkImageFile('a.png', 5_242_880).ok, true);
    assert.equal(checkImageFile('a.png', 5_242_881).ok, false);
  });
  test('ชนิดอื่นที่ไม่ใช่ JPG/PNG → ปฏิเสธ', () => {
    assert.equal(checkImageFile('a.gif', 10, new TextEncoder().encode('GIF89a0000')).ok, false);
    assert.equal(checkImageFile('a.png', G128.length, G128).ok, true);
  });
  test('ข้อความ 0 · 499 · 500 · 501 ตัวอักษร', () => {
    assert.equal(checkTextItem('   ').ok, false);
    assert.equal(checkTextItem('ก'.repeat(499)).ok, true);
    assert.equal(checkTextItem('ก'.repeat(500)).ok, true);
    assert.equal(checkTextItem('ก'.repeat(501)).ok, false);
  });
});

describe('G3 ชุดด่วน', () => {
  test('4 · 5 → รับ · 6 → ปฏิเสธ 422 · ชุดปกติ 6 → รับ', () => {
    assert.equal(checkUrgent(4, true, OK).ok, true);
    assert.equal(checkUrgent(5, true, OK).ok, true);
    const r = checkUrgent(6, true, OK);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.status, 422);
    assert.equal(checkUrgent(6, false, OK).ok, true);
  });
});

describe('validateBatch (G1 → G2 → G3 ทั้งชุด)', () => {
  const f = (name: string, bytes: Uint8Array) => ({ name, size: bytes.length, bytes });
  test('รับชุดที่ถูกและคืน S W P ของทุกไฟล์', () => {
    const r = validateBatch({ files: [f('p10.png', G128), f('p90.jpg', jpg('cloud70_sub2'))], urgent: false }, OK);
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.images[0]!.S, 128);
      assert.equal(r.images[1]!.cloudy, true);
    }
  });
  test('JPG progressive ในชุด: ถอดรหัสจริงและคืน S W P ครบ (ไม่มี null)', () => {
    const r = validateBatch({ files: [f('a.jpg', jpg('progressive')), f('b.jpg', jpg('prog_cloud50_422')), f('c.jpg', jpg('prog_gray99x128'))], urgent: false }, OK);
    assert.ok(r.ok);
    if (r.ok) {
      assert.ok(r.images.every((x) => x !== null));
      assert.deepEqual(r.images.map((x) => [x!.S, x!.W, x!.P, x!.cloudy]), [
        [100, JPG.progressive[1], 10000, true],
        [100, JPG.prog_cloud50_422[1], 10000, false],
        [99, 0, 99 * 128, false],
      ]);
    }
  });
  test('JPG ที่ถอดรหัสไม่ได้ (SOF9) → ปฏิเสธทั้งชุด 422 G2 ไม่ปล่อยผ่านเป็น null', async () => {
    const files = [f('a.png', G128), f('x.jpg', sof9())];
    const r = validateBatch({ files, urgent: false }, OK);
    assert.equal(r.ok, false);
    if (!r.ok) assert.deepEqual([r.status, r.code], [422, 'G2']);
    let sharpOk = true;
    try {
      const m = 'sharp';
      await import(m);
    } catch {
      sharpOk = false;
    }
    const ra = await validateBatchAsync({ files, urgent: false }, OK);
    if (!sharpOk) {
      assert.equal(ra.ok, false);
      if (!ra.ok) assert.equal(ra.code, 'G2');
    } else if (ra.ok) assert.ok(ra.images.every((x) => x !== null));
  });
  test('validateBatchAsync ให้ผลเหมือน validateBatch (progressive + PNG + G3)', async () => {
    const files = [f('a.jpg', jpg('prog_cloud70_444')), f('b.png', cloudPng(61))];
    assert.deepEqual(await validateBatchAsync({ files, urgent: false }, OK), validateBatch({ files, urgent: false }, OK));
    const six = Array.from({ length: 6 }, (_, i) => f(`p${i}.png`, G128));
    assert.equal((await validateBatchAsync({ files: six, urgent: true }, OK)).ok, false);
  });
  test('มีไฟล์เสีย 1 ไฟล์ → ปฏิเสธทั้งชุด', () => {
    const bad = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
    const r = validateBatch({ files: [f('a.png', G128), f('b.png', bad)], urgent: false }, OK);
    assert.equal(r.ok, false);
  });
  test('ชุดด่วน 6 → 422 · 5 → รับ · ชุดว่าง → 422', () => {
    const six = Array.from({ length: 6 }, (_, i) => f(`p${i}.png`, G128));
    assert.equal(validateBatch({ files: six, urgent: true }, OK).ok, false);
    assert.equal(validateBatch({ files: six.slice(0, 5), urgent: true }, OK).ok, true);
    assert.equal(validateBatch({ files: [], urgent: false }, OK).ok, false);
  });
  test('31 ไฟล์ → ปฏิเสธ (G1)', () => {
    const r = validateBatch({ files: Array.from({ length: 31 }, () => f('x.png', G128)), urgent: false }, OK);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.code, 'G1');
  });
});

describe('G4 ลำดับ 4:1', () => {
  test('ด่วนติดกัน 3 → ด่วนได้ · 4 → ต้องปกติ · ไม่มีปกติรอ → ด่วนต่อได้', () => {
    assert.equal(chooseNextKind({ urgentWaiting: true, normalWaiting: true, urgentStreak: 3 }), 'urgent');
    assert.equal(chooseNextKind({ urgentWaiting: true, normalWaiting: true, urgentStreak: 4 }), 'normal');
    assert.equal(chooseNextKind({ urgentWaiting: true, normalWaiting: false, urgentStreak: 9 }), 'urgent');
    assert.equal(chooseNextKind({ urgentWaiting: false, normalWaiting: true, urgentStreak: 0 }), 'normal');
    assert.equal(chooseNextKind({ urgentWaiting: false, normalWaiting: false, urgentStreak: 0 }), null);
  });
  test('จำลอง V9: ปกติ 10 + ด่วน 10 → ด่วนทั้งหมดถูกหยิบก่อนปกติรายการที่ 3', () => {
    let u = 10;
    let n = 10;
    let streak = 0;
    const seq: string[] = [];
    while (u + n > 0) {
      const k = chooseNextKind({ urgentWaiting: u > 0, normalWaiting: n > 0, urgentStreak: streak })!;
      seq.push(k === 'urgent' ? 'U' : 'N');
      if (k === 'urgent') u--;
      else n--;
      streak = nextUrgentStreak(streak, k);
    }
    assert.equal(seq.join(''), 'UUUUNUUUUNUUNNNNNNNN');
  });
});

describe('G5 ลองซ้ำ 3 ครั้ง', () => {
  test('ล้มเหลวครั้งที่ 1, 2 → ลองซ้ำ · ครั้งที่ 3 → ERROR', () => {
    assert.equal(afterFailure(1), 'RETRY');
    assert.equal(afterFailure(2), 'RETRY');
    assert.equal(afterFailure(3), 'ERROR');
  });
});

describe('G6 เพดาน 429 + Retry-After', () => {
  test('P + n = 199 · 200 → รับ · 201 → 429 Retry-After 60', () => {
    assert.equal(checkQueueCapacity(190, 9, false).ok, true);
    assert.equal(checkQueueCapacity(190, 10, false).ok, true);
    const r = checkQueueCapacity(200, 1, false);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.status, 429);
      assert.equal(r.retryAfter, 60);
    }
  });
  test('Retry-After = max(60, ⌈(P + n − 200) ÷ 8⌉ × 60)', () => {
    assert.equal(retryAfterSeconds(200, 8), 60);
    assert.equal(retryAfterSeconds(200, 9), 120);
    assert.equal(retryAfterSeconds(200, 16), 120);
    assert.equal(retryAfterSeconds(200, 17), 180);
    assert.equal(retryAfterSeconds(210, 30), 300);
  });
  test('ชุดด่วนไม่ถูกตรวจ', () => assert.equal(checkQueueCapacity(500, 5, true).ok, true));
});

describe('G8 การแก้ผล', () => {
  const base = { role: 'reviewer', newStatus: 'OK', currentStatus: 'ALERT' };
  test('เหตุผล 9 → ปฏิเสธ · 10 · 11 → รับ (นับ code point หลังตัดช่องว่าง)', () => {
    assert.equal(validateOverride({ ...base, reason: 'ก'.repeat(9) }).ok, false);
    assert.equal(validateOverride({ ...base, reason: 'ก'.repeat(10) }).ok, true);
    assert.equal(validateOverride({ ...base, reason: 'ก'.repeat(11) }).ok, true);
    assert.equal(validateOverride({ ...base, reason: '   ' + 'a'.repeat(9) + '   ' }).ok, false);
  });
  test('เฉพาะผู้ตรวจทาน · staff/admin → 403', () => {
    for (const role of ['staff', 'admin', null]) {
      const r = validateOverride({ ...base, role, reason: 'เหตุผลยาวพอแน่นอน' });
      assert.equal(r.ok, false);
      if (!r.ok) assert.equal(r.status, 403);
    }
  });
  test('สถานะใหม่ต้องเป็นสถานะสุดท้าย · รายการที่ยังไม่เสร็จแก้ไม่ได้', () => {
    assert.equal(validateOverride({ ...base, newStatus: 'QUEUED', reason: 'เหตุผลยาวพอแน่นอน' }).ok, false);
    assert.equal(validateOverride({ ...base, currentStatus: 'PROCESSING', reason: 'เหตุผลยาวพอแน่นอน' }).ok, false);
    assert.equal(validateOverride({ ...base, newStatus: 'ERROR', reason: 'เหตุผลยาวพอแน่นอน' }).ok, true);
  });
});

describe('G9 อัตราปกติ · G10 สีแดง (< 50.0) · G11 CSV', () => {
  test('ปัดครึ่งขึ้นทศนิยม 1 ตำแหน่ง · ตัวหาร 0 → NA', () => {
    assert.equal(formatOkRate(okRateX10(1, 2, 0)), '33.3');
    assert.equal(formatOkRate(okRateX10(2, 1, 0)), '66.7');
    assert.equal(formatOkRate(okRateX10(1, 15, 0)), '6.3'); // 6.25 → 6.3
    assert.equal(formatOkRate(okRateX10(9, 1, 0)), '90.0');
    assert.equal(formatOkRate(okRateX10(1, 0, 0)), '100.0');
    assert.equal(formatOkRate(okRateX10(0, 1, 1)), '0.0');
    assert.equal(formatOkRate(okRateX10(0, 0, 0)), 'NA');
  });
  test('G10: 49.9 → red · 50.0 → none · 50.1 → none · NA → none', () => {
    assert.equal(reportAlert(okRateX10(499, 501, 0)), 'red');
    assert.equal(reportAlert(okRateX10(500, 500, 0)), 'none');
    assert.equal(reportAlert(okRateX10(501, 499, 0)), 'none');
    assert.equal(reportAlert(okRateX10(0, 0, 0)), 'none');
    // 49.95 ปัดเป็น 50.0 → ไม่แดง (เทียบหลังปัด)
    assert.equal(formatOkRate(okRateX10(999, 1001, 0)), '50.0');
    assert.equal(reportAlert(okRateX10(999, 1001, 0)), 'none');
  });
  test('ไม่นับ INVALID / ERROR ในอัตรา แต่นับใน total', () => {
    const r = buildReportRow('2026-12-21', 'U1', ['OK', 'WARN', 'INVALID', 'ERROR', 'INVALID', 'QUEUED']);
    assert.deepEqual([r.total, r.ok, r.warn, r.invalid, r.error, r.okRate, r.alertColor], [5, 1, 1, 2, 1, '50.0', 'none']);
  });
  test('G11 คอลัมน์ CSV ตามลำดับ', () => {
    assert.deepEqual([...REPORT_CSV_COLUMNS], ['date', 'unit', 'total', 'ok', 'warn', 'alert', 'invalid', 'error', 'ok_rate']);
    const csv = reportCsv([buildReportRow('2026-12-21', 'U1', ['OK', 'ALERT', 'ALERT']), buildReportRow('2026-12-21', 'U2', [])]);
    assert.equal(csv, 'date,unit,total,ok,warn,alert,invalid,error,ok_rate\n2026-12-21,U1,3,1,0,2,0,0,33.3\n2026-12-21,U2,0,0,0,0,0,0,NA\n');
  });
  test('วันของรายการตามเวลา Asia/Bangkok', () => {
    assert.equal(bangkokDate('2026-12-20T16:59:59Z'), '2026-12-20');
    assert.equal(bangkokDate('2026-12-20T17:00:00Z'), '2026-12-21');
  });
});

describe('G12 สิทธิ์', () => {
  test('staff ส่งงานและเห็นเฉพาะหน่วยงานตัวเอง', () => {
    assert.equal(can('staff', 'submit'), true);
    assert.equal(can('staff', 'override'), false);
    assert.equal(can('staff', 'view_telemetry'), false);
    assert.equal(can('staff', 'view_report'), false);
    assert.equal(canViewUnit({ role: 'staff', unit: 'U2' }, 'U1'), false);
    assert.equal(canViewUnit({ role: 'staff', unit: 'U1' }, 'U1'), true);
  });
  test('reviewer เห็นทุกหน่วยงาน แก้ผล ดูรายงาน แต่ส่งงานไม่ได้', () => {
    assert.equal(canViewUnit({ role: 'reviewer' }, 'U1'), true);
    assert.equal(can('reviewer', 'override'), true);
    assert.equal(can('reviewer', 'view_report'), true);
    assert.equal(can('reviewer', 'submit'), false);
  });
  test('admin ดู /telemetry อย่างเดียว', () => {
    assert.equal(can('admin', 'view_telemetry'), true);
    assert.equal(can('admin', 'submit'), false);
    assert.equal(can('admin', 'override'), false);
    assert.equal(canViewUnit({ role: 'admin' }, 'U1'), false);
    assert.equal(can('ghost', 'submit'), false);
  });
});

// ───────────── BUG_MODE=1 ─────────────

describe('BUG_MODE=1 ผิดเฉพาะจุดเท่ากับเส้น 3 กติกา (R1 · R4 · G3)', () => {
  test('R1: p70 → WARN · p69 → WARN · p71 → ALERT · เส้น 40 ยังถูก', () => {
    assert.equal(statusOf(70, G128, BUGGY), 'WARN');
    assert.equal(statusOf(69, G128, BUGGY), 'WARN');
    assert.equal(statusOf(71, G128, BUGGY), 'ALERT');
    assert.deepEqual([34, 35, 36, 39, 40, 41].map((p) => statusOf(p, G128, BUGGY)), ['OK', 'WARN', 'WARN', 'WARN', 'WARN', 'WARN']);
  });
  test('R4: 99×128 → OK · p90 99×128 → ALERT · 100/101 ยังถูก', () => {
    assert.equal(statusOf(10, grayPng(99, 128), BUGGY), 'OK');
    assert.equal(statusOf(90, grayPng(99, 128), BUGGY), 'ALERT');
    assert.equal(statusOf(10, grayPng(100, 128), BUGGY), 'OK');
    assert.equal(statusOf(10, grayPng(101, 128), BUGGY), 'OK');
    assert.equal(statusOf(10, grayPng(98, 128), BUGGY), 'INVALID');
  });
  test('G3: ชุดด่วน 6 → รับ · 7 → ปฏิเสธ · 4/5 → รับ', () => {
    assert.equal(checkUrgent(6, true, BUGGY).ok, true);
    assert.equal(checkUrgent(7, true, BUGGY).ok, false);
    assert.equal(checkUrgent(5, true, BUGGY).ok, true);
    assert.equal(checkUrgent(4, true, BUGGY).ok, true);
  });
  test('กติกาอื่นไม่เปลี่ยน (R2 · R3 · G1 · G6)', () => {
    assert.deepEqual([59, 60, 61].map((r) => statusOf(10, cloudPng(r), BUGGY)), ['OK', 'OK', 'INVALID']);
    assert.equal(statusOf(90, cloudPng(61), BUGGY), 'INVALID');
    assert.equal(checkQueueCapacity(200, 1, false).ok, false);
  });
  test('ข้อความแจ้งผู้ใช้ไม่เปลี่ยนตามโหมด', () => {
    const a = checkUrgent(7, true, BUGGY);
    const b = checkUrgent(6, true, OK);
    assert.ok(!a.ok && !b.ok && a.message === b.message);
  });
  test('อ่านค่า BUG_MODE จาก env ตอนโหลดโมดูล (ค่าตั้งต้น = ถูก)', () => {
    const mod = fileURLToPath(new URL('../lib/rules.ts', import.meta.url));
    const code = `import(${JSON.stringify(mod)}).then(m => console.log(JSON.stringify([m.BUG_MODE, m.classifyStatus({pPct:70,S:99,W:0,P:12672}), m.checkUrgent(6,true).ok])))`;
    const run = (env: Record<string, string>) => {
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, ...env }, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return JSON.parse(r.stdout.trim());
    };
    assert.deepEqual(run({ BUG_MODE: '0' }), [false, 'INVALID', false]);
    assert.deepEqual(run({ BUG_MODE: '1' }), [true, 'WARN', true]);
  });
});
