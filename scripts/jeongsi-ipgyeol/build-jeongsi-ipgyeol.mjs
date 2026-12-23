// out/ 의 수집 원본 → backend/data/jeongsi-ipgyeol/data.json (git 에 안 올림)
//   node build-jeongsi-ipgyeol.mjs
// 그다음: cd backend && node scripts/jeongsi-ipgyeol-upload.mjs  (운영 DB 에 올리기)
import { areaRule } from "./area-rules.mjs";
import { method27 } from "./method27.mjs";
import { official, officialRows } from "./official.mjs";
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
  if (!hdr) return { cols: null, head: null, rows: [], bare: [] };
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
  // 백분위 70% 영역별 칸 — «왜 이 판정인지»(국어·수학·탐구 사탐/과탐/직탐·한국사·영어 등급)를 학생 점수와 영역마다 비교한다
  const a70 = (...res) => find(/백분위 70%/, ...res);
  const area = {
    k: a70(/국어/), m: a70(/수학/),
    t1s: a70(/탐구1/, /사탐/), t1g: a70(/탐구1/, /과탐/), t1j: a70(/탐구1/, /직탐/),
    t2s: a70(/탐구2/, /사탐/), t2g: a70(/탐구2/, /과탐/), t2j: a70(/탐구2/, /직탐/),
    h: a70(/한국사/), e: a70(/영어/),
  };
  const rows = [], bare = []; // bare: 모집은 했지만 점수를 안 올린 줄 — 대학 입학처 자료로 채울 대학만 쓴다(official.mjs)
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
    if ([row.pct70, row.pct50, row.conv70, row.conv50].every((x) => x == null)) { if (row.recruit > 0) bare.push(row); continue; }
    // 영역별 70%컷: 값이 하나라도 있을 때만 붙인다(없는 칸은 null). 0 은 «해당 없음»이라 null 로 본다.
    const c70 = {};
    for (const [k, i] of Object.entries(area)) { const x = i >= 0 ? num(r[i]) : null; if (x != null && x > 0) c70[k] = x; }
    if (Object.keys(c70).length) row.c70 = c70;
    rows.push(row);
  }
  return { cols, head, rows, bare };
}

// 어디가에 대학이 «1» 로만 채워 올린 줄(비공개·모집 0명 등)은 실제 성적이 아니다 — 그대로 두면 누구에게나 «안정»이 나온다.
//  · 백분위 1 → 자료 없음(null), noCut: "one". 한쪽(50%·70%)만 1 이면 그쪽만 비운다. 환산 1 도 비운다.
//  · 공개한 70%컷이 모두 9 이하인 대학(5줄 이상, 예: 송원대)은 백분위 칸에 등급을 적은 것 → noCut: "grade".
export function dropFakeCuts(rows) {
  const by = new Map(); let one = 0, grade = 0;
  for (const r of rows) {
    if (r.conv50 === 1) r.conv50 = null;
    if (r.conv70 === 1) r.conv70 = null;
    if (r.pct50 === 1) r.pct50 = null;
    if (r.pct70 === 1) { r.pct70 = null; delete r.c70; r.noCut = "one"; one++; }
    if (r.pct70 != null) by.set(r.unvCd, [...(by.get(r.unvCd) || []), r]);
  }
  for (const list of by.values()) if (list.length >= 5 && list.every((r) => r.pct70 <= 9))
    for (const r of list) { r.pct50 = r.pct70 = null; delete r.c70; r.noCut = "grade"; grade++; }
  return { one, grade };
}
// 평균백분위 70%컷은 «그 줄에 실린 영역(국·수·탐)만의 평균»이다(전 행 검산). 일부 영역만 실린 줄은 학생도 같은 잣대로 비교해야 한다.
//  areas: 실린 영역("m","kt"…, 셋 다면 안 붙임) · tam1: 탐구 1과목만 실림
//  pick : 잘 본 영역을 골라 쓰는 대학(area-rules.mjs, 어디가 공식 반영방법) — { must: 반드시 쓰는 영역, pool: 고르는 후보 }
export function markAreas(rows) {
  for (const r of rows) {
    const c = r.c70; if (r.pct70 == null || !c) continue;
    const t1 = ["t1s", "t1g", "t1j"].some((k) => c[k] != null), t2 = ["t2s", "t2g", "t2j"].some((k) => c[k] != null);
    const a = (c.k != null ? "k" : "") + (c.m != null ? "m" : "") + (t1 || t2 ? "t" : "");
    if (t1 !== t2) r.tam1 = true;
    if (!a || a.length === 3) continue;
    r.areas = a;
    const rule = areaRule(r); if (rule) r.pick = rule;
  }
}

function readUnivRows(dir, withOfficial = false) {
  const bare = []; const rows = []; const sig = new Map(); const seen = new Set(); let missCols = 0;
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
      if (withOfficial && official[u.unvCd]) for (const r of n.bare) {
        const key = [u.unvCd, r.group, r.type, r.dept].join("|");
        if (seen.has(key)) continue;
        seen.add(key);
        bare.push({ unvCd: u.unvCd, univ: u.name.replace(/\[본교\]$/, ""), region: u.region, ...r });
      }
    }
  }
  const fake = dropFakeCuts(rows);
  markAreas(rows);
  if (withOfficial) {
    const o = officialRows(bare);
    rows.push(...o.rows);
    console.log(`  대학 입학처 자료로 채운 대학 ${new Set(o.rows.map((r) => r.unvCd)).size}곳 ${o.rows.length}행 — 판정 ${o.rows.filter((r) => r.pct70 != null).length} · 점수 비교 안 됨 ${o.rows.filter((r) => r.noCut).length}`);
    for (const m of o.miss) console.warn(`  ⚠ ${m}`);
  }
  for (const r of rows) { const m = method27(r); if (m) r.ref27 = m; } // 2027 수능 반영방법(어디가 2027 전형평가기준)
  return { rows, sig, missCols, fake };
}
// 같은 모집단위 찾기: 대학 코드 + 학과명(띄어쓰기 무시) + 전형명. 전형명이 해마다 조금 바뀌면 학과명만 같은 행이 하나일 때 그것.
const dk = (s) => String(s ?? "").replace(/\s/g, "");
function histIndex(rows) {
  const exact = new Map(), byDept = new Map();
  for (const r of rows) {
    exact.set(`${r.unvCd}|${dk(r.dept)}|${dk(r.type)}`, r);
    const k = `${r.unvCd}|${dk(r.dept)}`; byDept.set(k, [...(byDept.get(k) || []), r]);
  }
  return (r) => exact.get(`${r.unvCd}|${dk(r.dept)}|${dk(r.type)}`) || ((byDept.get(`${r.unvCd}|${dk(r.dept)}`) || []).length === 1 ? byDept.get(`${r.unvCd}|${dk(r.dept)}`)[0] : null);
}
function buildUniv() {
  const dir = path.join(OUT, "adiga-jeongsi-raw");
  if (!existsSync(dir)) { console.warn("4년제 원본 없음 — scrape-adiga-jeongsi.mjs 먼저"); return null; }
  const { rows, sig, missCols, fake } = readUnivRows(dir, true);
  // 다개년 추이: ADIGA_SYR=2025·2024 로 받은 원본이 있으면 행마다 hist { 2025: {pct50,pct70,recruit,rate,fill}, … }
  const years = [];
  // HIST_YEARS= (빈 값)이면 추이를 붙이지 않는다 — 수집이 덜 끝났을 때
  const HY = (process.env.HIST_YEARS ?? "2025,2024,2023").split(",").filter(Boolean).map(Number);
  for (const y of HY) {
    const d = path.join(OUT, `adiga-jeongsi-raw-${y}`);
    if (!existsSync(d)) continue;
    const find = histIndex(readUnivRows(d).rows);
    let hit = 0;
    for (const r of rows) {
      const h = find(r);
      if (!h) continue;
      r.hist = r.hist || {};
      r.hist[y] = { pct50: h.pct50, pct70: h.pct70, recruit: h.recruit, rate: h.rate, fill: h.fill, group: h.group };
      hit++;
    }
    years.push(y);
    console.log(`  ${y} 입결 붙은 행 ${hit} / ${rows.length}`);
  }
  console.log(`4년제: 정시 ${rows.length}행 · 대학 ${new Set(rows.map((r) => r.unvCd)).size}곳 · 백분위 70%컷 있는 행 ${rows.filter((r) => r.pct70 != null).length} · 군 없는 행 ${rows.filter((r) => !r.group).length}`);
  console.log(`  1로 채운 가짜 컷 ${fake.one}행 · 백분위 칸에 등급을 적은 ${fake.grade}행 → 자료 없음 / 일부 영역만 반영 ${rows.filter((r) => r.areas).length}행(선택 반영 ${rows.filter((r) => r.pick).length}) · 탐구 1과목 ${rows.filter((r) => r.tam1).length}행`);
  if (missCols) console.warn(`  ⚠ «백분위 70% 평균백분위» 칸을 못 찾은 표 ${missCols}개`);
  console.log("고른 칸(머리글) 종류:");
  [...sig.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([h, c]) => console.log(`  ${c}× ${h}`));
  return { source: `대학어디가(한국대학교육협의회) adiga.kr 대학별 입시결과 — 2026학년도 정시, 어디가에 점수가 없는 대학은 각 대학 입학처 공개 자료${years.length ? ` (추이: ${years.join("·")})` : ""}`, year: 2026, histYears: years, rows };
}

// ── 전문대(전문대학포털 정시) ──
export function normalizeCollegeRow(c) {
  const [region, univ, period, dept, quota, dayNight, type1, type2, bSn, bHs, rate, avgSn, avgHs, minSn, minHs] = c;
  const sn = num(avgSn) != null || num(minSn) != null;
  const avg = sn ? num(avgSn) : num(avgHs), min = sn ? num(minSn) : num(minHs);
  const unitText = sn ? bSn : bHs || bSn;
  const unit = /등급/.test(unitText) ? "등급" : /백분위/.test(unitText) ? "백분위" : /점/.test(unitText) ? "점수" : (avg ?? min ?? 99) <= 9.99 ? "등급" : "점수";
  // 전문대학포털은 결과가 없으면(작년 지원 0명 등) 평균·최저 칸에 0 을 적는다 — 등급 0 은 없으므로 «자료 없음»으로 본다
  const g = (v) => (unit === "등급" && v != null && v < 1 ? null : v);
  return { region, univ, period, dept, quota: num(quota), dayNight, type: type2 && type2 !== type1 ? `${type1}(${type2})` : type1,
    basis: sn ? "수능" : "학생부", unit, rate: num(rate), avg: g(avg), min: g(min), noResult: g(avg) == null && g(min) == null };
}
// 전문대 2027 변경: 전문대학포털 «대학별 전형방법» 2026·2027 정시를 학과·전형별로 비교(scrape-procollege-method.mjs)
//   반영비율이 바뀜 / 정시 모집인원이 바뀜 / 2027 정시에 이 학과·전형 모집이 없음 → 행마다 chg2027 [{ title, text, strong }]
const sq = (s) => String(s ?? "").replace(/[\s・·]/g, "");
const RATIO = [["record", "학생부"], ["exam", "수능"], ["interview", "면접"], ["practical", "실기"], ["doc", "서류"], ["etc", "기타"]];
const ratioText = (m) => RATIO.filter(([k]) => num(m[k])).map(([k, l]) => `${l} ${num(m[k])}`).join(" + ") || "반영비율 없음";
// 결과의 전형(«일반전형», «특별전형(대학자체)») ↔ 전형방법의 전형명칭(«일반전형», «대학자체기준», «고른 기회1»)
const typeKey = (type) => { const m = String(type).match(/\(([^)]*)\)/); return sq(m ? m[1] : type); };
const sameType = (resultType, m) => m.kind !== "특별전형(정원외)" && sq(m.name).includes(typeKey(resultType));
// 학과 이름 줄기: 괄호·끝의 과/학과/계열/학부/전공을 뗀다(«물리치료과» = «물리치료학과», «의료미용과(…전공)» = «의료미용과»)
const deptKey = (d) => sq(d).replace(/\(.*?\)/g, "").replace(/(학과|과|계열|학부|전공)$/, "");
function loadMethods(year) {
  const f = path.join(OUT, `procollege-method-${year}.json`);
  if (!existsSync(f)) return null;
  const exact = new Map(), loose = new Map(), univs = new Set();
  const add = (idx, k, m) => { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(m); };
  for (const m of JSON.parse(readFileSync(f, "utf8")).rows) {
    add(exact, `${m.univ}|${sq(m.dept)}`, m);
    add(loose, `${m.univ}|${deptKey(m.dept)}`, m);
    univs.add(m.univ);
  }
  // 같은 이름이 있으면 그것, 없으면 이름 줄기가 같은 학과(이름 변경)
  const find = (univ, dept) => {
    const e = exact.get(`${univ}|${sq(dept)}`);
    if (e) return { rows: e, renamed: false };
    const l = loose.get(`${univ}|${deptKey(dept)}`) || [];
    return { rows: l, renamed: l.length > 0 };
  };
  return { find, univs, all: [...exact.values()].flat() };
}
function collegeChanges(r, m26, m27) {
  const a = m26.find(r.univ, r.dept).rows.filter((m) => sameType(r.type, m));
  if (!a.length) return []; // 작년 전형방법에 없으면 비교하지 않는다
  const f27 = m27.find(r.univ, r.dept);
  const b = f27.rows.filter((m) => sameType(r.type, m));
  const out = [];
  if (!m27.univs.has(r.univ)) return [{ title: "2027 정시 모집", strong: true, text: "2027 정시모집 전형방법 목록에 이 대학이 없습니다 — 대학 이름 변경·통폐합·정시 미모집 여부를 확인하세요." }];
  if (!b.length) {
    const others = [...new Set(f27.rows.map((m) => m.name))];
    return [{ title: "2027 정시 모집", strong: true, text: others.length
      ? `2027 정시에서는 이 전형(${r.type})으로 뽑지 않고 ${others.join(", ")}(으)로만 모집합니다${f27.renamed ? ` (학과 이름: ${[...new Set(f27.rows.map((m) => m.dept))].join(", ")})` : ""}.`
      : `2027 정시모집 전형방법에 이 학과가 없습니다 — 모집 중단·학과 개편일 수 있으니 모집요강을 확인하세요.` }];
  }
  if (f27.renamed) out.push({ title: "학과 이름 변경", strong: false, text: `${r.dept} → ${[...new Set(b.map((m) => m.dept))].join(", ")}` });
  const ra = [...new Set(a.map(ratioText))].join(" / "), rb = [...new Set(b.map(ratioText))].join(" / ");
  if (ra !== rb) {
    const basisKey = r.basis === "수능" ? "exam" : "record";
    const sum = (xs) => xs.reduce((t, m) => t + (num(m[basisKey]) || 0), 0) / xs.length;
    out.push({ title: "전형요소별 반영비율 변경", strong: sum(a) !== sum(b), text: `2026: ${ra}\n2027: ${rb}` });
  }
  const seat = (xs) => xs.reduce((t, m) => t + (num(r.dayNight === "야간" ? m.night : m.day) || 0), 0);
  const qa = seat(a), qb = seat(b);
  if (qa !== qb) out.push({ title: "정시 모집인원 변경", strong: false, text: `${r.dayNight || "주간"} ${qa}명 → ${qb}명 (${r.type}, 2027 전형방법 기준 · 수시 이월 인원은 빠짐)` });
  return out;
}

// 새 학과가 작년 학과의 이름만 바꾼 것인지 어림: 흔한 앞말(글로벌·스마트·AI…)을 뗀 이름의 두 글자 조각이 60% 이상 겹치는,
// 올해 사라진 같은 대학 학과(결과가 있는 것) 중 가장 비슷한 것. 판정에는 쓰지 않고 «참고»로만 보여 준다.
const grams = (d) => { const s = deptKey(d).replace(/글로벌|스마트|융합|미래|첨단|AI|K-/gi, ""); return new Set([...s].slice(0, -1).map((c, i) => c + s[i + 1])); };
function similarGone(m, gone) {
  const a = grams(m.dept); let best = null;
  for (const r of gone) {
    const b = grams(r.dept); let k = 0;
    for (const x of a) if (b.has(x)) k++;
    const score = k / Math.max(1, Math.min(a.size, b.size));
    if (k >= 2 && score >= 0.6 && (!best || score > best.score)) best = { score, r };
  }
  return best && { dept: best.r.dept, basis: best.r.basis, unit: best.r.unit, avg: best.r.avg, min: best.r.min };
}
// 작년 결과 자료에 없는 2027 모집 학과 → «작년 결과 없음» 줄(only27)로 넣는다.
//   대학이 통째로 없는 곳(동양미래대·오산대 등), 결과가 있는 대학의 올해 새 학과(newDept, 2026 전형방법에도 없음)·결과만 빠진 학과.
// 정원외 전형은 결과 비교(sameType)와 같은 기준으로 뺀다. 대학 이름이 빈 줄은 어느 대학인지 알 수 없어 뺀다.
function only27Rows(rows, m27, m26) {
  const by = new Map(), seen = new Set(), out = [];
  for (const r of rows) by.set(r.univ, [...(by.get(r.univ) || []), r]);
  for (const m of m27.all) {
    const mine = by.get(m.univ) || [];
    // 이 학과의 결과가 있으면(이름 줄기까지 같은 것) 건너뛴다. 일반전형은 일반전형 결과가 있어야 «있음»으로 본다
    if (mine.some((r) => (sq(r.dept) === sq(m.dept) || deptKey(r.dept) === deptKey(m.dept)) && (m.kind !== "일반전형" || r.type.startsWith("일반전형")))) continue;
    const newDept = mine.length > 0 && !!m26 && !m26.find(m.univ, m.dept).rows.length;
    const similar = newDept ? similarGone(m, mine.filter((r) => !r.noResult && !m27.find(r.univ, r.dept).rows.length)) : null;
    if (!m.univ || m.kind === "특별전형(정원외)") continue;
    for (const [dayNight, seat] of [["주간", num(m.day)], ["야간", num(m.night)]]) {
      if (!seat) continue;
      const type = m.name === m.kind ? m.kind : `${m.kind.replace(/\(.*\)$/, "")}(${m.name})`;
      const key = [m.univ, m.dept, type, dayNight].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ region: m.region, univ: m.univ, period: m.period, dept: m.dept, quota: null, dayNight, type,
        basis: num(m.exam) ? "수능" : num(m.record) ? "학생부" : "면접·실기", unit: "등급", rate: null, avg: null, min: null, noResult: true, only27: true, ...(newDept ? { newDept: true } : {}), ...(similar ? { similar } : {}) });
    }
  }
  return out;
}

function buildCollege() {
  const f = readdirSync(OUT).filter((x) => /^procollege-\d+\.json$/.test(x)).sort().pop();
  if (!f) { console.warn("전문대 원본 없음 — scrape-procollege.mjs 먼저"); return null; }
  const raw = JSON.parse(readFileSync(path.join(OUT, f), "utf8"));
  // 결과가 없는 학과도 목록에는 남긴다(«작년 결과 없음» — 판정·%는 내지 않음)
  const rows = raw.rows.map(normalizeCollegeRow).filter((r) => r.avg != null || r.min != null || r.rate != null);
  console.log(`전문대: ${rows.length}행 · 대학 ${new Set(rows.map((r) => r.univ)).size}곳 · 등급 단위 ${rows.filter((r) => r.unit === "등급").length}행`);
  const m26 = loadMethods(Number(raw.year)), m27 = loadMethods(Number(raw.year) + 1);
  if (m27) {
    const add = only27Rows(rows, m27, m26), whole = add.filter((r) => !rows.some((x) => x.univ === r.univ));
    rows.push(...add);
    console.log(`  작년 결과에 없는 대학 ${new Set(whole.map((r) => r.univ)).size}곳 ${whole.length}행 · 결과 있는 대학의 새 학과 ${add.filter((r) => r.newDept).length}행(비슷한 작년 학과 ${add.filter((r) => r.similar).length}) · 결과만 빠진 ${add.length - whole.length - add.filter((r) => r.newDept).length}행을 2027 전형방법에서 추가: ${[...new Set(whole.map((r) => r.univ))].join(", ")}`);
  }
  if (m26 && m27) {
    let compared = 0;
    for (const r of rows) {
      if (m26.find(r.univ, r.dept).rows.some((m) => sameType(r.type, m))) compared++;
      const c = collegeChanges(r, m26, m27);
      if (c.length) r.chg2027 = c;
      // «왜?» 분석용: 2027 이 학과·전형의 반영비율(학생부·수능·면접·실기·서류·기타 %)과 수업연한.
      // 같은 학과·전형이 여러 줄이면 첫 줄(주·야간 따로 적힌 경우 반영비율은 같다).
      const m = m27.find(r.univ, r.dept).rows.find((x) => sameType(r.type, x));
      if (m) {
        const w = {};
        for (const [k] of RATIO) { const v = num(m[k]); if (v) w[k] = v; }
        // 2027 정시 모집인원(주간/야간, 이 전형) — 수시 이월은 빠진 계획 인원. 0 이면 «수시 이월로만 뽑음».
        // (결과 자료의 quota 는 학과 입학정원이라 정시 인원이 아니다)
        const seats = m27.find(r.univ, r.dept).rows.filter((x) => sameType(r.type, x))
          .reduce((t, x) => t + (num(r.dayNight === "야간" ? x.night : x.day) || 0), 0);
        r.m27 = { w, years: num(m.years), quota: seats };
      }
    }
    console.log(`  2027 반영비율 붙은 행 ${rows.filter((r) => r.m27).length}`);
    const n = (t) => rows.filter((r) => r.chg2027?.some((c) => c.title === t)).length;
    console.log(`  ${Number(raw.year) + 1} 변경: 비교한 행 ${compared} · 반영비율 ${n("전형요소별 반영비율 변경")} · 모집인원 ${n("정시 모집인원 변경")} · 학과 이름 ${n("학과 이름 변경")} · 정시 모집 없음/다른 전형만 ${n("2027 정시 모집")}`);
  } else console.warn(`  전형방법 비교 자료 없음 — scrape-procollege-method.mjs ${raw.year}·${Number(raw.year) + 1} 먼저`);
  return { source: raw.source + ` — ${raw.year}학년도 정시`, year: Number(raw.year), rows };
}

if (process.argv[1] && process.argv[1].endsWith("build-jeongsi-ipgyeol.mjs")) {
  const univ = buildUniv(), college = buildCollege();
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(path.join(DATA_DIR, "data.json"), JSON.stringify({ built: new Date().toISOString().slice(0, 10), univ, college }));
  console.log(`저장: ${path.join(DATA_DIR, "data.json")}`);
}
