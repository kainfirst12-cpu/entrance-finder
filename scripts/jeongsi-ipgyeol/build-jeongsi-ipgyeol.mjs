// out/ 의 수집 원본 → backend/data/jeongsi-ipgyeol/data.json (git 에 안 올림)
//   node build-jeongsi-ipgyeol.mjs
// 그다음: cd backend && node scripts/jeongsi-ipgyeol-upload.mjs  (운영 DB 에 올리기)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "fs";
import path from "path";
import { OUT, DATA_DIR, num, clean } from "./lib.mjs";

// ── 4년제(어디가 정시) ──
const HEAD_RE = /학과명|모집단위|경쟁률|모집인원|백분위|충원|70|50|전형명|모집군/;
export function normalizeAdigaTable(g) {
  let hdr = 0;
  for (let i = 0; i < Math.min(g.length, 5); i++) if (g[i].some((c) => HEAD_RE.test(c)) && !g[i].some((c, j) => j > 0 && /^\d+(\.\d+)?$/.test(c))) hdr = i + 1;
  if (!hdr) return { cols: null, rows: [] };
  const width = Math.max(...g.map((r) => r.length));
  const head = Array.from({ length: width }, (_, j) => [...new Set(g.slice(0, hdr).map((r) => clean(r[j])).filter(Boolean))].join(" "));
  const find = (re, not) => head.findIndex((h) => re.test(h) && !(not && not.test(h)));
  const cols = { dept: find(/모집단위|학과명/), type: find(/전형명/), group: find(/모집군|(^|\s)군(\s|$)/), recruit: find(/모집인원/), rate: find(/경쟁률/), fill: find(/충원/) };
  head.forEach((h, j) => {
    const p = /70\s*%|70％|70%?컷|(^|\D)70(\D|$)/.test(h) ? 70 : /50\s*%|50％|50%?컷|(^|\D)50(\D|$)/.test(h) ? 50 : null;
    if (!p) return;
    const kind = /백분위/.test(h) ? "pct" : /등급/.test(h) ? "grade" : /표준/.test(h) ? "std" : /환산|점수/.test(h) ? "conv" : null;
    if (kind && cols[`${kind}${p}`] == null) cols[`${kind}${p}`] = j;
  });
  const total = find(/총점|만점|반영점수/);
  const rows = [];
  for (const r of g.slice(hdr)) {
    const dept = cols.dept >= 0 ? clean(r[cols.dept]) : "";
    if (!dept || HEAD_RE.test(dept) && /학과명|모집단위/.test(dept)) continue;
    const v = (k) => (cols[k] != null && cols[k] >= 0 ? num(r[cols[k]]) : null);
    const t = (k) => (cols[k] != null && cols[k] >= 0 ? clean(r[cols[k]]) : "");
    const row = { dept, type: t("type"), group: (t("group").match(/[가나다]/) || [""])[0], recruit: v("recruit"), rate: v("rate"), fill: v("fill"),
      pct50: v("pct50"), pct70: v("pct70"), conv50: v("conv50"), conv70: v("conv70"), std70: v("std70"), grade70: v("grade70"),
      convTotal: total >= 0 ? num(r[total]) : null };
    if ([row.pct70, row.pct50, row.conv70, row.std70, row.grade70].every((x) => x == null)) continue;
    rows.push(row);
  }
  return { cols, head, rows };
}

function buildUniv() {
  const dir = path.join(OUT, "adiga-jeongsi-raw");
  if (!existsSync(dir)) { console.warn("4년제 원본 없음 — scrape-adiga-jeongsi.mjs 먼저"); return null; }
  const rows = []; const sig = new Map();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const u = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    for (const tables of Object.values(u.byCode || {})) for (const g of tables) {
      const n = normalizeAdigaTable(g);
      if (n.head) sig.set(n.head.join(" | "), (sig.get(n.head.join(" | ")) || 0) + 1);
      for (const r of n.rows) rows.push({ unvCd: u.unvCd, univ: u.name.replace(/\[본교\]$/, ""), region: u.region, ...r });
    }
  }
  console.log(`4년제: ${rows.length}행 · 백분위 70%컷 있는 행 ${rows.filter((r) => r.pct70 != null).length}`);
  console.log("표 머리글 종류(많은 순):");
  [...sig.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([h, c]) => console.log(`  ${c}× ${h}`));
  return { source: "대학어디가(한국대학교육협의회) adiga.kr 대학별 입시결과 — 2026학년도 정시(수능위주)", year: 2026, rows };
}

// ── 전문대(전문대학포털 정시) ──
export function normalizeCollegeRow(c) {
  const [region, univ, period, dept, quota, dayNight, type1, type2, bSn, bHs, rate, avgSn, avgHs, minSn, minHs] = c;
  const sn = num(avgSn) != null || num(minSn) != null;
  const avg = sn ? num(avgSn) : num(avgHs), min = sn ? num(minSn) : num(minHs);
  const unitText = sn ? bSn : bHs || bSn;
  const unit = /등급/.test(unitText) ? "등급" : /백분위/.test(unitText) ? "백분위" : /점/.test(unitText) ? "점수" : (avg ?? min ?? 99) <= 9.99 ? "등급" : "점수";
  return { region, univ, period, dept, quota: num(quota), dayNight, type: type2 && type2 !== type1 ? `${type1}(${type2})` : type1,
    basis: sn ? "수능" : "학생부", unit, rate: num(rate), avg, min };
}
function buildCollege() {
  const f = readdirSync(OUT).filter((x) => /^procollege-\d+\.json$/.test(x)).sort().pop();
  if (!f) { console.warn("전문대 원본 없음 — scrape-procollege.mjs 먼저"); return null; }
  const raw = JSON.parse(readFileSync(path.join(OUT, f), "utf8"));
  const rows = raw.rows.map(normalizeCollegeRow).filter((r) => r.avg != null || r.min != null);
  console.log(`전문대: ${rows.length}행 · 대학 ${new Set(rows.map((r) => r.univ)).size}곳 · 등급 단위 ${rows.filter((r) => r.unit === "등급").length}행`);
  return { source: raw.source + ` — ${raw.year}학년도 정시`, year: Number(raw.year), rows };
}

if (process.argv[1] && process.argv[1].endsWith("build-jeongsi-ipgyeol.mjs")) {
  const univ = buildUniv(), college = buildCollege();
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(path.join(DATA_DIR, "data.json"), JSON.stringify({ built: new Date().toISOString().slice(0, 10), univ, college }));
  console.log(`저장: ${path.join(DATA_DIR, "data.json")}`);
}
