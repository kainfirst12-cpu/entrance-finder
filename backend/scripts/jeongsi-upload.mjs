// 정시 가이드 자료(backend/data/jeongsi-2027 — git 에 안 올림)를 비공개 DB(ef_settings)에 올린다.
//   cd backend && node scripts/jeongsi-upload.mjs [sql파일경로]
// DATABASE_URL 이 있으면 바로 넣고, 없으면 같은 내용의 SQL 파일을 만든다(Supabase SQL 편집기·MCP 로 실행).
// 운영 서버는 첫 요청 때 DB 에서 읽어 기억한다 → 올린 뒤 Railway 재시작(또는 재배포)하면 새 자료가 보인다.
import 'dotenv/config';
import fs from 'fs';
import zlib from 'zlib';
import { initDb, setSetting, dbEnabled } from '../services/db.js';
import { buildFromFiles, DB_KEY } from '../services/jeongsiGuide.js';

const g = buildFromFiles();
if (!g) { console.error('backend/data/jeongsi-2027/part*.json 이 없습니다'); process.exit(1); }
const raw = JSON.stringify({ ...g, uploadedAt: new Date().toISOString() });
const br = zlib.brotliCompressSync(Buffer.from(raw), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).toString('base64');
await initDb();
if (dbEnabled()) {
  await setSetting(DB_KEY, { br });
  console.log(`DB 에 올림: 섹션 ${g.sections.length}개 · ${(raw.length / 1024).toFixed(0)}KB(압축 ${(br.length / 1024).toFixed(0)}KB)`);
} else {
  const out = process.argv[2] || 'jeongsi-upload.sql';
  fs.writeFileSync(out, `INSERT INTO ef_settings (key, value, updated_at) VALUES ('${DB_KEY}', jsonb_build_object('br', '${br}'), now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();\n`);
  console.log(`DATABASE_URL 없음 → SQL 파일 ${out} (${(br.length / 1024).toFixed(0)}KB) — Supabase 에서 실행하세요`);
}
process.exit(0);
