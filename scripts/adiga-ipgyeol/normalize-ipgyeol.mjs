// 입결 콘솔용 데이터 빌드:
//   ① out/ipgyeol-raw/*.json  — 어디가 신규 서비스 스크랩(2026 결과)
//   ② susi-2021-2025.xlsx     — 어디가 발표자료 취합본(2021~2025 수시입결)
// → backend/data/adiga/ipgyeol/<unvCd>.json + ipgyeol-index.json
// 엔트리 키: unvCd | 학과 | 전형구분(교과/종합/논술/실기) | 정규화 전형명
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from "fs";
import XLSX from "xlsx";
import { clean, createCampusResolver } from "./campus.mjs";
import { num, normType, excelRows } from "./excel.mjs";
import { createUnivMatcher } from "./univ-match.mjs";

const RAW = "out/ipgyeol-raw";
const XLSX_FILE = "susi-2021-2025.xlsx";
const BK = "C:/Users/kainf/entrance-finder/backend/data/adiga";
const DEST = `${BK}/ipgyeol`;
if (existsSync(DEST)) rmSync(DEST, { recursive: true });
mkdirSync(DEST, { recursive: true });

const univList = JSON.parse(readFileSync(`${BK}/univ-list.json`, "utf8")).universities;
const wb = XLSX.readFile(XLSX_FILE);
const matchShort = createUnivMatcher({ univList, wb });

// ── 엔트리 수집 ─────────────────────────────────────
// entries: Map<unvCd, Map<entryKey, entry>>
const byUniv = new Map();
function getEntry(unvCd, dept, track, typeName) {
  if (!byUniv.has(unvCd)) byUniv.set(unvCd, new Map());
  const m = byUniv.get(unvCd);
  const key = `${dept}|${track}|${normType(typeName)}`;
  if (!m.has(key)) m.set(key, { dept, track, typeName, years: {} });
  const e = m.get(key);
  // 최신 표기의 전형명 우선(스크랩 2026 표기가 나중에 들어와 덮어씀)
  return e;
}

// 캠퍼스 판별에 쓸 어디가 공식 학과 목록(스크랩은 캠퍼스마다 unvCd 가 따로 있다)
const raws = readdirSync(RAW).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(`${RAW}/${f}`, "utf8")));
const official = new Map(raws.map((raw) => [raw.unvCd, Object.values(raw.years || {}).flatMap((t) => Object.values(t))
  .flatMap((t) => t.tables.flat()).filter((r) => r.length >= 9 && clean(r[0]) === "수시").map((r) => clean(r[3])).filter(Boolean)]));

// ① 엑셀 2021~2025
const rows = excelRows(wb);
const resolveCampus = createCampusResolver({ rows, official });
const unmatched = new Map(), unsure = new Map();
for (const r of rows) {
  const campus = resolveCampus(r);
  const unvCd = campus ? campus.unvCd : matchShort(r.short);
  if (!unvCd) { unmatched.set(r.short, (unmatched.get(r.short) || 0) + 1); continue; }
  if (campus?.unsure) { if (!unsure.has(r.short)) unsure.set(r.short, new Set()); unsure.get(r.short).add(r.dept); }
  const e = getEntry(unvCd, r.dept, r.track, r.typeName);
  if (!e.years[r.year]) e.years[r.year] = r.data;
}

// ② 어디가 스크랩(2026) — 컬럼: 0모집시기 1전형유형 2전형명 3학과 4최초 5이월 6최종 7경쟁률 8충원 9~13환산점수 14총점 15~19환산등급
for (const raw of raws) {
  for (const [syr, types] of Object.entries(raw.years || {})) {
    for (const { label, tables } of Object.values(types)) {
      for (const grid of tables) {
        const headerRows = grid.filter((row) => row.some((cell) => /학과명|모집단위/.test(cell))).length;
        for (const row of grid.slice(headerRows)) {
          if (row.length < 9) continue;
          const period = clean(row[0]), typeName = clean(row[2]), dept = clean(row[3]);
          if (period !== "수시" || !dept || /학과명|모집단위/.test(dept)) continue;
          const total = num(row[14]), s70 = num(row[10]);
          const e = getEntry(raw.unvCd, dept, label, typeName);
          e.typeName = typeName; // 최신 표기 우선
          const data = {
            recruit: num(row[6]), recruitFirst: num(row[4]), carry: num(row[5]),
            rate: num(row[7]), fill: num(row[8]),
            score50: num(row[9]), score70: s70, scoreTotal: total,
            grade50: num(row[15]), grade70: num(row[16]),
            pct70: s70 != null && total ? Math.round((s70 / total) * 1000) / 10 : null,
          };
          // 신규 서비스는 최신 연도만 실데이터다(과거는 0으로 채운 빈 행이나 최신 값의 복사본).
          // 엑셀의 실제 값을 덮어쓰면 안 된다 — 2026-07-31 빌드에서 13,406행이 이렇게 지워졌다.
          if (e.years[syr] && !("recruitFirst" in e.years[syr])) continue;
          e.years[syr] = data;
        }
      }
    }
  }
}

// ── 수능최저(전형안내에서) ──────────────────────────
function extractSunung(unvCd) {
  const f = `${BK}/univ/${unvCd}.json`;
  if (!existsSync(f)) return [];
  let g; try { g = JSON.parse(readFileSync(f, "utf8")); } catch { return []; }
  const out = [];
  for (const table of g.guide?.tables || []) {
    let track = "";
    for (const row of table) {
      if (row[0] === "전형명") track = clean(row.slice(1).join(" ")).slice(0, 80);
      if (/수능최저학력기준/.test(row[0] || "")) {
        const text = clean(row.slice(1).join(" "));
        if (text) out.push({ track, text: text.slice(0, 300) });
      }
    }
  }
  return out;
}

// ── 저장 ────────────────────────────────────────────
const univMeta = new Map(univList.map((u) => [u.unvCd, u]));
const index = [];
for (const [unvCd, m] of byUniv) {
  const meta = univMeta.get(unvCd);
  if (!meta) continue;
  const entries = [...m.values()].filter((e) => Object.keys(e.years).length > 0);
  if (!entries.length) continue;
  entries.sort((a, b) => a.dept.localeCompare(b.dept, "ko") || a.typeName.localeCompare(b.typeName, "ko"));
  const years = new Set(); entries.forEach((e) => Object.keys(e.years).forEach((y) => years.add(y)));
  writeFileSync(`${DEST}/${unvCd}.json`, JSON.stringify({
    unvCd, name: meta.name, region: meta.region,
    source: "대학어디가(한국대학교육협의회) adiga.kr 공식 입시결과", years: [...years].sort(),
    sunung: extractSunung(unvCd), entries,
  }));
  index.push({ unvCd, name: meta.name, region: meta.region,
    deptCount: new Set(entries.map((e) => e.dept)).size, entryCount: entries.length, years: [...years].sort() });
}
index.sort((a, b) => a.name.localeCompare(b.name, "ko"));
writeFileSync(`${BK}/ipgyeol-index.json`, JSON.stringify({
  count: index.length, source: "대학어디가(한국대학교육협의회) adiga.kr 공식 입시결과",
  built: "2026-07-31", universities: index,
}));
console.log(`대학 ${index.length}개 저장. 미매칭 대학명:`, [...unmatched.entries()].map(([k, v]) => `${k}(${v})`).join(", ") || "없음");
for (const [k, v] of unsure) console.log(`캠퍼스 미확정(본교에 둠) ${k}: ${[...v].join(", ")}`);
