// 이미 만들어진 입결 파일의 캠퍼스만 바로잡는다(2026 스크랩 원본 없이도 가능).
//   node fix-campus.mjs <엑셀 경로> [--write]     (--write 가 없으면 결과만 출력)
// 숫자는 만들지도 고치지도 않는다. 본교 파일에 잘못 들어간 연도 행을 그대로 해당 캠퍼스 파일로 옮긴다.
// 여러 번 돌려도 결과가 같다.
import { readFileSync, writeFileSync, existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import XLSX from "xlsx";
import { clean, createCampusResolver, MULTI } from "./campus.mjs";
import { normType, excelRows } from "./excel.mjs";

const [file, flag] = process.argv.slice(2);
if (!file) throw new Error("엑셀 경로를 주세요");
const BK = join(dirname(fileURLToPath(import.meta.url)), "../../backend/data/adiga");
const wb = XLSX.read(readFileSync(file));
const rows = excelRows(wb);

const files = new Map();
const load = (cd) => {
  if (!files.has(cd)) {
    const p = `${BK}/ipgyeol/${cd}.json`;
    files.set(cd, existsSync(p) ? { j: JSON.parse(readFileSync(p, "utf8")), dirty: false } : null);
  }
  return files.get(cd);
};
const index = JSON.parse(readFileSync(`${BK}/ipgyeol-index.json`, "utf8"));

// 어디가 스크랩에서 온 행만 recruitFirst(최초모집) 칸이 있다 → 캠퍼스별 공식 학과 목록
const official = new Map(index.universities.map(({ unvCd }) => [unvCd,
  load(unvCd).j.entries.filter((e) => Object.values(e.years).some((r) => "recruitFirst" in r)).map((e) => e.dept)]));
const resolve = createCampusResolver({ rows, official });

const keyOf = (dept, track, type) => `${dept}|${track}|${normType(type)}`;
const find = (cd, k) => load(cd).j.entries.find((e) => keyOf(e.dept, e.track, e.typeName) === k);
const moved = {}, unsure = {}, conflicts = [];
for (const r of rows) {
  const to = resolve(r);
  if (!to) continue;
  const from = MULTI[clean(r.short).replace(/\s*\(.*$/, "")].main;
  const name = load(from).j.name;
  if (to.unsure) { ((unsure[`${name} — ${to.basis}`] ??= {})[r.dept] ??= new Set()).add(r.year); continue; }
  if (to.unvCd === from) continue;
  const k = keyOf(r.dept, r.track, r.typeName);
  const src = find(from, k);
  const row = src?.years[r.year];
  // 스크랩 행이거나 값이 다르면 이 엑셀 행에서 온 것이 아니다
  if (!row || "recruitFirst" in row || row.recruit !== r.data.recruit || row.rate !== r.data.rate
    || row.fill !== r.data.fill || row.grade70 !== r.data.grade70) continue;
  const dst = load(to.unvCd);
  let e = find(to.unvCd, k);
  // 스크랩은 최신 연도만 실데이터다. 과거 연도 칸은 0으로 채운 빈 행이거나 최신 값의 복사본이라 엑셀 값이 맞다.
  if (e?.years[r.year] && !("recruitFirst" in e.years[r.year])) { conflicts.push([name, r.dept, r.typeName, r.year]); continue; }
  if (!e) { e = { dept: src.dept, track: src.track, typeName: src.typeName, years: {} }; dst.j.entries.push(e); }
  e.years[r.year] = row;
  delete src.years[r.year];
  load(from).dirty = dst.dirty = true;
  const m = ((moved[`${name} → ${dst.j.name}`] ??= {})[r.dept] ??= { n: 0, basis: to.basis });
  m.n++;
}

for (const [cd, f] of files) {
  if (!f?.dirty) continue;
  const j = f.j;
  j.entries = j.entries.filter((e) => Object.keys(e.years).length);
  j.entries.sort((a, b) => a.dept.localeCompare(b.dept, "ko") || a.typeName.localeCompare(b.typeName, "ko"));
  j.years = [...new Set(j.entries.flatMap((e) => Object.keys(e.years)))].sort();
  const u = index.universities.find((x) => x.unvCd === cd);
  Object.assign(u, { deptCount: new Set(j.entries.map((e) => e.dept)).size, entryCount: j.entries.length, years: j.years });
  if (flag === "--write") writeFileSync(`${BK}/ipgyeol/${cd}.json`, JSON.stringify(j));
}
if (flag === "--write") writeFileSync(`${BK}/ipgyeol-index.json`, JSON.stringify(index));

console.log(`# 옮긴 학과${flag === "--write" ? "" : " (미리보기)"}`);
let total = 0;
for (const [k, d] of Object.entries(moved)) {
  const n = Object.values(d).reduce((a, x) => a + x.n, 0); total += n;
  console.log(`\n## ${k} — 학과 ${Object.keys(d).length}개, 연도별 행 ${n}건`);
  const by = {};
  for (const [dept, x] of Object.entries(d)) (by[x.basis] ??= []).push(dept);
  for (const [b, l] of Object.entries(by)) console.log(`- 근거 «${b}»: ${l.sort((a, c) => a.localeCompare(c, "ko")).join(", ")}`);
}
console.log(`\n합계 ${total}건, 옮길 자리에 이미 엑셀 값이 있어 그대로 둔 행 ${conflicts.length}건 ${JSON.stringify(conflicts)}`);
console.log("\n# 캠퍼스를 확정하지 못해 본교에 그대로 둔 학과 (괄호 안은 자료 연도)");
for (const [k, d] of Object.entries(unsure)) {
  console.log(`\n## ${k} — ${Object.keys(d).length}개`);
  console.log(Object.entries(d).map(([dept, y]) => `${dept}(${[...y].sort().map((v) => v.slice(2)).join("·")})`).join(", "));
}
