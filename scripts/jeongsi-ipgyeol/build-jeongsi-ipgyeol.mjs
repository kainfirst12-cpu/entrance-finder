// out/ 의 수집 원본 → backend/data/jeongsi-ipgyeol/data.json (git 에 안 올림)
//   node build-jeongsi-ipgyeol.mjs
// 그다음: cd backend && node scripts/jeongsi-ipgyeol-upload.mjs  (운영 DB 에 올리기)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "fs";
import path from "path";
import { OUT, DATA_DIR, num, clean } from "./lib.mjs";

// ── 4년제(어디가 정시) ──
// 어디가 표는 머리글이 4줄(첫 칸이 모두 «모집시기»)이고, 한 표에 수시·정시 행이 섞여 나온다.
// 칸 구성: 모집인원(최초·이월·최종) | 학생부 환산점수·환산등급 50~100% | 수능 환산점수 50~100%·총점(수능)
//          | 백분위 50%·70%·80%·90%·100% 마다 [국어·수학·탐구1×3·탐구2×3·평균백분위·한국사·영어]
// 화면은 «학생 국수탐 백분위 평균 − 70%컷»을 보므로, 70%컷은 반드시 «백분위 70%»의 «평균백분위» 칸이어야 한다
// (처음 버전은 70%가 들어간 첫 칸을 집어서 학생부 환산점수·국어 백분위가 잡혔다).
export function normalizeAdigaTable(g) {
  let hdr = 0;
  while (hdr < g.length && /모집시기/.test(clean(g[hdr][0]))) hdr++;
  if (!hdr) return { cols: null, head: null, rows: [] };
  const width = Math.max(...g.map((r) => r.length));
  const head = Array.from({ length: width }, (_, j) => [...new Set(g.slice(0, hdr).map((r) => clean(r[j])).filter(Boolean))].join(" "));
  const find = (...res) => head.findIndex((h) => res.every((re) => re.test(h)));
  const recruitFinal = find(/모집인원/, /최종/);
  const cols = {
    period: find(/모집시기/), track: find(/전형유형/), type: find(/전형명/), dept: find(/학과명|모집단위/),
    recruit: recruitFinal >= 0 ? recruitFinal : find(/모집인원/), rate: find(/경쟁률/), fill: find(/충원/),
    pct50: find(/백분위 50%/, /평균백분위/), pct70: find(/백분위 70%/, /평균백분위/),
    conv50: find(/^수능 /, /환산점수/, /(^|\s)50%/), conv70: find(/^수능 /, /환산점수/, /(^|\s)70%/), convTotal: find(/총점\(수능\)/),
  };
  const rows = [];
  for (const r of g.slice(hdr)) {
    const t = (k) => (cols[k] >= 0 ? clean(r[cols[k]]) : "");
    const v = (k) => (cols[k] >= 0 ? num(r[cols[k]]) : null);
    const period = t("period");
    if (!/정시/.test(period)) continue; // 수시 행은 뺀다
    const dept = t("dept");
    if (!dept) continue;
    const row = { dept, type: t("type"), track: t("track"), group: (period.match(/[가나다]/) || [""])[0],
      recruit: v("recruit"), rate: v("rate"), fill: v("fill"),
      pct50: v("pct50"), pct70: v("pct70"), conv50: v("conv50"), conv70: v("conv70"), convTotal: v("convTotal") };
    if ([row.pct70, row.pct50, row.conv70, row.conv50].every((x) => x == null)) continue;
    rows.push(row);
  }
  return { cols, head, rows };
}

function buildUniv() {
  const dir = path.join(OUT, "adiga-jeongsi-raw");
  if (!existsSync(dir)) { console.warn("4년제 원본 없음 — scrape-adiga-jeongsi.mjs 먼저"); return null; }
  const rows = []; const sig = new Map(); const seen = new Set(); let missCols = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const u = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    for (const tables of Object.values(u.byCode || {})) for (const g of tables) {
      const n = normalizeAdigaTable(g);
      if (!n.head) continue;
      const s = ["pct50", "pct70", "conv70", "convTotal"].map((k) => `${k}=${n.head[n.cols[k]] ?? "없음"}`).join(" · ");
      sig.set(s, (sig.get(s) || 0) + 1);
      if (n.cols.pct70 < 0) missCols++;
      for (const r of n.rows) {
        // 같은 정시 행이 여러 전형 코드 표에 겹쳐 나올 수 있다
        const key = [u.unvCd, r.group, r.type, r.dept].join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({ unvCd: u.unvCd, univ: u.name.replace(/\[본교\]$/, ""), region: u.region, ...r });
      }
    }
  }
  console.log(`4년제: 정시 ${rows.length}행 · 대학 ${new Set(rows.map((r) => r.unvCd)).size}곳 · 백분위 70%컷 있는 행 ${rows.filter((r) => r.pct70 != null).length} · 군 없는 행 ${rows.filter((r) => !r.group).length}`);
  if (missCols) console.warn(`  ⚠ «백분위 70% 평균백분위» 칸을 못 찾은 표 ${missCols}개`);
  console.log("고른 칸(머리글) 종류:");
  [...sig.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([h, c]) => console.log(`  ${c}× ${h}`));
  return { source: "대학어디가(한국대학교육협의회) adiga.kr 대학별 입시결과 — 2026학년도 정시", year: 2026, rows };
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
