// 어디가 대학별 입시결과 — 정시(수능위주) 2026 수집
//   node scrape-adiga-jeongsi.mjs probe   → 가천대 한 곳으로 전형 코드별 표 머리글만 출력(처음 한 번 확인용)
//   node scrape-adiga-jeongsi.mjs [LIMIT] → out/adiga-jeongsi-raw/<unvCd>.json (다시 돌리면 이어받기 — 전형 코드 단위)
//   ADIGA_CODES=05 node scrape-adiga-jeongsi.mjs → 수능위주만 먼저 (나머지 코드는 나중에 같은 파일에 덧붙는다)
// 어디가는 pagination.cntPerPage 를 무시하고 한 쪽에 10행만 준다 → fnSearch(n) 의 마지막 쪽까지 currentPage 를 넘겨 받는다.
// 기존 수시 수집기(scripts/adiga-ipgyeol/scrape-ipgyeol.mjs)와 같은 요청이고, 전형 구분 코드만 정시용으로 바꿨다.
// 정시 코드를 정확히 모르므로 후보 코드를 다 물어보고, 표에 '수능'·'백분위'가 나오는 것만 남긴다.
import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "fs";
import path from "path";
import { REPO, OUT, sleep, parseGrid, mergeCookies } from "./lib.mjs";

const BASE = "https://www.adiga.kr";
const SYR = process.env.ADIGA_SYR || "2026"; // 다개년 추이: ADIGA_SYR=2025 → out/adiga-jeongsi-raw-2025/
const CODES = (process.env.ADIGA_CODES || "05,03,06").split(","); // 04(논술)·07 은 정시 행이 없다
const RAW = path.join(OUT, SYR === "2026" ? "adiga-jeongsi-raw" : `adiga-jeongsi-raw-${SYR}`); mkdirSync(RAW, { recursive: true });
const list = JSON.parse(readFileSync(path.join(REPO, "backend/data/adiga/univ-list.json"), "utf8")).universities;

let cookie = "", csrf = "";
async function openSession() {
  const r = await fetch(`${BASE}/uct/acd/ade/criteriaAndResultView.do?menuId=PCUCTACD3100`, { headers: { "User-Agent": "Mozilla/5.0" } });
  cookie = mergeCookies("", r);
  const $ = cheerio.load(await r.text());
  csrf = $("meta[name=_csrf]").attr("content") || "";
}
async function fetchAjax(unvCd, slcnTypeCd, page = 1, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/ucp/cls/uni/classUnivAdmssPopupAjax.do`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest",
          Referer: `${BASE}/ucp/cls/uni/classUnivAdmssPopup.do`, "User-Agent": "Mozilla/5.0", Cookie: cookie, "X-CSRF-TOKEN": csrf },
        body: new URLSearchParams({ _csrf: csrf, searchSyr: SYR, unvCd, ruCd: "X", slcnTypeCd, rcmtMmntCd: "", slcnGroupCd: "",
          "pagination.currentPage": String(page), "pagination.cntPerPage": "10" }).toString(),
      });
      if (r.ok) return await r.text();
    } catch (_) { /* 다시 시도 */ }
    await openSession();
    await sleep(1000 * (i + 1));
  }
  return "";
}
const isData = (g) => g.some((row) => row.some((c) => /학과명|모집단위/.test(c)));
// 모든 쪽을 받아 한 표로 잇는다(2쪽부터는 머리글 줄을 뺀 본문만)
async function fetchAllPages(unvCd, cd) {
  const first = await fetchAjax(unvCd, cd, 1);
  const last = Math.max(1, ...[...first.matchAll(/fnSearch\((\d+)\)/g)].map((m) => Number(m[1])));
  const grid = parseGrid(first).find(isData);
  if (!grid) return { grid: null, pages: last };
  for (let p = 2; p <= last; p++) {
    await sleep(250);
    const g = parseGrid(await fetchAjax(unvCd, cd, p)).find(isData);
    if (!g) throw new Error(`${unvCd} 코드 ${cd} ${p}쪽을 못 받음`);
    grid.push(...g.filter((row) => !/모집시기/.test(row[0])));
  }
  return { grid, pages: last };
}
const isJeongsi = (g) => g.slice(0, 4).some((row) => row.some((c) => /수능|백분위|표준점수/.test(c)));

await openSession();
if (process.argv[2] === "probe") {
  for (const cd of CODES) {
    const tables = parseGrid(await fetchAjax("0000063", cd)).filter(isData);
    console.log(`\n== 코드 ${cd}: 표 ${tables.length}개`);
    for (const g of tables.slice(0, 2)) {
      const head = g.filter((row) => row.some((c) => /학과명|모집단위/.test(c)) || g.indexOf(row) < 3).slice(0, 3);
      head.forEach((row) => console.log("  머리글:", row.join(" | ")));
      console.log("  첫 행:", (g.find((row) => !row.some((c) => /학과명|모집단위/.test(c)) && g.indexOf(row) > 1) || []).join(" | "));
    }
    await sleep(300);
  }
  process.exit(0);
}

const LIMIT = process.argv[2] ? parseInt(process.argv[2], 10) : Infinity;
let done = 0, withData = 0, failed = 0;
for (const u of list.slice(0, LIMIT)) {
  const file = path.join(RAW, `${u.unvCd}.json`);
  const prev = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  const rec = prev?.complete ? prev : { unvCd: u.unvCd, name: u.name, region: u.region, year: SYR, byCode: {}, complete: {},
    source: "대학어디가(한국대학교육협의회) adiga.kr 대학별 입시결과" };
  const todo = CODES.filter((cd) => !rec.complete[cd]);
  if (!todo.length) { done++; if (Object.keys(rec.byCode).length) withData++; continue; }
  const log = [];
  for (const cd of todo) {
    try {
      const { grid, pages } = await fetchAllPages(u.unvCd, cd);
      if (grid && isJeongsi(grid) && grid.some((row) => /정시/.test(row[0]))) rec.byCode[cd] = [grid];
      else delete rec.byCode[cd];
      rec.complete[cd] = true;
      log.push(`${cd}:${pages}쪽`);
    } catch (e) { failed++; log.push(`${cd}:실패`); await openSession(); }
    await sleep(250);
  }
  rec.fetched = new Date().toISOString().slice(0, 10);
  writeFileSync(file, JSON.stringify(rec));
  done++; if (Object.keys(rec.byCode).length) withData++;
  process.stderr.write(`${done} ${u.name} ${log.join(" ")}\n`);
  if (done % 25 === 0) await openSession();
}
process.stderr.write(`완료: ${done}개 중 정시 표 있음 ${withData}개${failed ? ` · 실패 ${failed}건(다시 실행하면 그 코드만 다시 받음)` : ""}\n`);
