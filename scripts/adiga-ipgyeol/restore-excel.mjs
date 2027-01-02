// 스크랩의 빈 행(0)·복사본에 덮인 과거 연도 칸을 엑셀의 공식 값으로 되돌린다.
//   node restore-excel.mjs <엑셀 경로> [--write]     (--write 가 없으면 결과만 출력)
// 엑셀에 있는 값만 그대로 넣는다. 엑셀에 없는 행은 건드리지 않고, 여러 번 돌려도 결과가 같다.
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import XLSX from "xlsx";
import { createCampusResolver } from "./campus.mjs";
import { normType, excelRows } from "./excel.mjs";
import { createUnivMatcher } from "./univ-match.mjs";

const [file, flag] = process.argv.slice(2);
if (!file) throw new Error("엑셀 경로를 주세요");
const BK = join(dirname(fileURLToPath(import.meta.url)), "../../backend/data/adiga");
const json = (p) => JSON.parse(readFileSync(`${BK}/${p}`, "utf8"));
const wb = XLSX.read(readFileSync(file));
const rows = excelRows(wb);
const matchShort = createUnivMatcher({ univList: json("univ-list.json").universities, wb });

const isScrape = (r) => "recruitFirst" in r;
const keyOf = (dept, track, type) => `${dept}|${track}|${normType(type)}`;
const files = new Map();
for (const { unvCd } of json("ipgyeol-index.json").universities) {
  const j = json(`ipgyeol/${unvCd}.json`), by = new Map();
  for (const e of j.entries) { const k = keyOf(e.dept, e.track, e.typeName); if (!by.has(k)) by.set(k, e); }
  files.set(unvCd, { j, by, dirty: false });
}
// 캠퍼스별 어디가 학과 목록(스크랩 기준 고정본). 입결 파일의 스크랩 행은 엑셀 값으로 바뀌므로 거기서 다시 뽑으면 목록이 줄어든다.
const official = new Map(Object.entries(JSON.parse(readFileSync(new URL("./campus-depts.json", import.meta.url), "utf8"))));
const resolve = createCampusResolver({ rows, official });

const same = (a, b) => ["recruit", "rate", "fill", "score50", "score70", "grade50", "grade70"].every((f) => a[f] === b?.[f]);
const pick = ({ recruit, rate, fill, grade70 }) => ({ recruit, rate, fill, grade70 });
const restored = {}, differ = [], added = [], missing = [], handled = new Set();
for (const r of rows) {
  const campus = resolve(r);
  const unvCd = campus?.unvCd ?? matchShort(r.short);
  const f = files.get(unvCd);
  if (!f) continue;
  const k = keyOf(r.dept, r.track, r.typeName), slot = `${unvCd}|${k}|${r.year}`;
  if (handled.has(slot)) continue; // 같은 칸에 엑셀 행이 여럿이면 처음 행(기존 빌드와 같은 규칙)
  handled.add(slot);
  const e = f.by.get(k), old = e?.years[r.year];
  if (!old) {
    // 캠퍼스가 섞여 있던 동안 같은 이름의 다른 캠퍼스 행에 밀려 빠진 행. 캠퍼스가 확실할 때만 넣는다.
    if (!campus || campus.unsure) { missing.push([f.j.name, r.dept, r.typeName, r.year]); continue; }
    let t = e;
    if (!t) { t = { dept: r.dept, track: r.track, typeName: r.typeName, years: {} }; f.j.entries.push(t); f.by.set(k, t); }
    t.years[r.year] = r.data;
    f.dirty = true;
    added.push([f.j.name, r.dept, r.typeName, r.year]);
    continue;
  }
  if (!isScrape(old)) continue;
  const kind = !old.recruit && !old.rate && !old.grade70 && !old.score70 ? "빈 행" : f.j.entries.some((x) => x.dept === e.dept && same(old, x.years["2026"])) ? "2026 복사본" : "엑셀과 다른 값";
  // 2021~2025 의 기준은 엑셀이다. 복사본으로 확인되지 않은 행은 전후 값을 출력해 둔다.
  if (kind === "엑셀과 다른 값") differ.push([f.j.name, r.dept, r.typeName, r.year, pick(old), pick(r.data)]);
  e.years[r.year] = r.data;
  f.dirty = true;
  const c = (restored[r.year] ??= {}); c[kind] = (c[kind] || 0) + 1;
}
const index = json("ipgyeol-index.json");
for (const [cd, f] of files) {
  if (!f.dirty) continue;
  const j = f.j;
  j.entries.sort((a, b) => a.dept.localeCompare(b.dept, "ko") || a.typeName.localeCompare(b.typeName, "ko"));
  j.years = [...new Set(j.entries.flatMap((e) => Object.keys(e.years)))].sort();
  Object.assign(index.universities.find((u) => u.unvCd === cd),
    { deptCount: new Set(j.entries.map((e) => e.dept)).size, entryCount: j.entries.length, years: j.years });
  if (flag === "--write") writeFileSync(`${BK}/ipgyeol/${cd}.json`, JSON.stringify(j));
}
if (flag === "--write") writeFileSync(`${BK}/ipgyeol-index.json`, JSON.stringify(index));

console.log(flag === "--write" ? "되살린 행:" : "되살릴 행(미리보기):", restored,
  "파일", [...files.values()].filter((f) => f.dirty).length);
const list = (title, l) => { console.log(`\n${title} ${l.length}건`); for (const x of l) console.log(" ", JSON.stringify(x)); };
list("복사본으로 확인되지 않은 스크랩 행(전 → 엑셀)", differ);
list("섞임 때문에 빠져 있던 행 추가", added);
list("캠퍼스가 불확실해 넣지 않은 엑셀 행", missing);
