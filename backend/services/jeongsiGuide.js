// services/jeongsiGuide.js — 🎯 정시 가이드(패스파인더 전용) 자료 묶음
// 자료: 유웨이 2027 정시 지원전략 자료집(실채점) 표(part1~3.json)·요약(md) + 유웨이 입시매니저 분석자료 요약.
// ⚠ 유웨이 자료는 재배포 금지이고 이 저장소는 공개(GitHub PUBLIC)다 → 자료 파일은 git 에 넣지 않는다(.gitignore).
//   운영 서버는 비공개 DB(ef_settings, key = DB_KEY)에서 읽고, 로컬은 backend/data/jeongsi-2027/ 파일을 읽는다.
//   자료를 고치면: 파일 수정 → `node scripts/jeongsi-upload.mjs` 로 DB 에 다시 올린다(DATABASE_URL 없으면 SQL 파일을 만들어 준다).
//   프론트 정적 파일(/public)로도 두지 않는다 — 관리자 로그인 API(/api/jeongsi/guide)로만 내보낸다.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { getSetting } from './db.js';

export const DB_KEY = 'private:jeongsi-2027';
export const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'jeongsi-2027');
let cache = null;
let cachedAt = 0;
const TTL = 10 * 60 * 1000; // DB 자료를 고치면 재시작 없이 10분 안에 반영

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8')); } catch { return null; } };
const readText = (f) => { try { return fs.readFileSync(path.join(DATA_DIR, f), 'utf8'); } catch { return ''; } };

// 로컬 파일 → 한 묶음 (업로드 스크립트도 이걸 쓴다)
export function buildFromFiles() {
  const parts = ['part1.json', 'part2.json', 'part3.json'].map(readJson).filter(Boolean);
  if (!parts.length) return null;
  const sections = [];
  for (const p of parts) for (const s of p.sections || []) sections.push({ ...s, part: p.pages });
  return {
    year: 2027,
    source: '유웨이 2027학년도 정시 지원전략 자료집(실채점, 2026.12) · 유웨이 입시매니저 분석자료(2026.11.23)',
    notice: '재배포 금지 자료 — 패스파인더 내부 상담용. 최종 요강은 대학 홈페이지에서 확인.',
    sections,
    summaries: [
      { id: 'part1', title: '수능 실채점 분석 · 원서접수 전 체크포인트', md: readText('part1-summary.md') },
      { id: 'part2', title: '정시 주요 이슈 & 핵심 전략', md: readText('part2-summary.md') },
      { id: 'part3', title: '의약학 · 계약학과 · 신설학과 지원 전략', md: readText('part3-summary.md') },
      { id: 'site', title: '유웨이 분석자료(2027 정시 글 3편) · 입시매니저 진단 방식', md: readText('uway-site-summary.md') },
    ].filter((s) => s.md),
    unreadable: parts.flatMap((p) => p.unreadable || []),
  };
}

export async function loadJeongsiGuide() {
  if (cache && Date.now() - cachedAt < TTL) return cache;
  let fromDb = await getSetting(DB_KEY, null);
  // DB 에는 brotli 압축 base64 로 넣는다({ br }) — 152KB → 65KB
  if (fromDb?.br) { try { fromDb = JSON.parse(zlib.brotliDecompressSync(Buffer.from(fromDb.br, 'base64')).toString('utf8')); } catch { fromDb = null; } }
  const g = fromDb?.sections?.length ? fromDb : buildFromFiles();
  if (!g) throw new Error('정시 가이드 자료가 아직 올라가지 않았습니다(관리자: scripts/jeongsi-upload.mjs)');
  cache = g; cachedAt = Date.now();
  return g;
}
