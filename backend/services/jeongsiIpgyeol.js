// services/jeongsiIpgyeol.js — 🎯 정시 합격 판정(4년제)·전문대 찾기 자료 (패스파인더 전용)
// 자료: 어디가 대학별 입시결과 2026 정시(수능위주) + 전문대학포털 전년도 입시결과 2026 정시.
// 둘 다 협의회 저작물이라 공개 저장소에 넣지 않는다(.gitignore) → 운영은 비공개 DB(ef_settings, key = DB_KEY)에서 읽고,
// 로컬은 backend/data/jeongsi-ipgyeol/data.json 을 읽는다. 만드는 법: scripts/jeongsi-ipgyeol/README.md
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { getSetting } from './db.js';

export const DB_KEY = 'private:jeongsi-ipgyeol';
export const DATA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'jeongsi-ipgyeol', 'data.json');
let cache = null;
let cachedAt = 0;
const TTL = 10 * 60 * 1000;

export function readLocal() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return null; }
}

export async function loadJeongsiIpgyeol() {
  if (cache && Date.now() - cachedAt < TTL) return cache;
  // 로컬에서 새로 정리한 자료를 DB 에 올리기 전에 미리 볼 때: JEONGSI_PREFER_LOCAL=1 npm start
  let d = process.env.JEONGSI_PREFER_LOCAL ? readLocal() : await getSetting(DB_KEY, null);
  if (d?.br) { try { d = JSON.parse(zlib.brotliDecompressSync(Buffer.from(d.br, 'base64')).toString('utf8')); } catch { d = null; } }
  if (!d?.univ && !d?.college) d = readLocal();
  if (!d) return { ready: false, univ: null, college: null };
  cache = { ready: true, ...d }; cachedAt = Date.now();
  return cache;
}
