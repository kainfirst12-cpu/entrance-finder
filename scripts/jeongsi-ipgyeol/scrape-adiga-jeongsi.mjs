// 어디가 대학별 입시결과 — 정시(수능위주) 2026 수집
//   node scrape-adiga-jeongsi.mjs probe   → 가천대 한 곳으로 전형 코드별 표 머리글만 출력(처음 한 번 확인용)
//   node scrape-adiga-jeongsi.mjs [LIMIT] → out/adiga-jeongsi-raw/<unvCd>.json (다시 돌리면 이어받기)
// 기존 수시 수집기(scripts/adiga-ipgyeol/scrape-ipgyeol.mjs)와 같은 요청이고, 전형 구분 코드만 정시용으로 바꿨다.
// 정시 코드를 정확히 모르므로 후보 코드를 다 물어보고, 표에 '수능'·'백분위'가 나오는 것만 남긴다.
import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "fs";
import path from "path";
import { REPO, OUT, sleep, parseGrid, mergeCookies } from "./lib.mjs";

const BASE = "https://www.adiga.kr";
const SYR = "2026";
const CODES = (process.env.ADIGA_CODES || "03,04,05,06,07").split(",");
const RAW = path.join(OUT, "adiga-jeongsi-raw"); mkdirSync(RAW, { recursive: true });
const list = JSON.parse(readFileSync(path.join(REPO, "backend/data/adiga/univ-list.json"), "utf8")).universities;

let cookie = "", csrf = "";
async function openSession() {
  const r = await fetch(`${BASE}/uct/acd/ade/criteriaAndResultView.do?menuId=PCUCTACD3100`, { headers: { "User-Agent": "Mozilla/5.0" } });
  cookie = mergeCookies("", r);
  const $ = cheerio.load(await r.text());
  csrf = $("meta[name=_csrf]").attr("content") || "";
}
async function fetchAjax(unvCd, slcnTypeCd, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/ucp/cls/uni/classUnivAdmssPopupAjax.do`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest",
          Referer: `${BASE}/ucp/cls/uni/classUnivAdmssPopup.do`, "User-Agent": "Mozilla/5.0", Cookie: cookie, "X-CSRF-TOKEN": csrf },
        body: new URLSearchParams({ _csrf: csrf, searchSyr: SYR, unvCd, ruCd: "X", slcnTypeCd, rcmtMmntCd: "", slcnGroupCd: "",
          "pagination.currentPage": "1", "pagination.cntPerPage": "3000" }).toString(),
      });
      if (r.ok) return await r.text();
    } catch (_) { /* 다시 시도 */ }
    await openSession();
    await sleep(1000 * (i + 1));
  }
  return "";
}
const isData = (g) => g.some((row) => row.some((c) => /학과명|모집단위/.test(c)));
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
let done = 0, withData = 0;
for (const u of list.slice(0, LIMIT)) {
  const file = path.join(RAW, `${u.unvCd}.json`);
  if (existsSync(file)) { done++; continue; }
  const byCode = {};
  for (const cd of CODES) {
    const tables = parseGrid(await fetchAjax(u.unvCd, cd)).filter((g) => isData(g) && isJeongsi(g));
    if (tables.length) byCode[cd] = tables;
    await sleep(250);
  }
  writeFileSync(file, JSON.stringify({ unvCd: u.unvCd, name: u.name, region: u.region, year: SYR, byCode,
    source: "대학어디가(한국대학교육협의회) adiga.kr 대학별 입시결과", fetched: new Date().toISOString().slice(0, 10) }));
  done++; if (Object.keys(byCode).length) withData++;
  process.stderr.write(`${done} ${u.name} ${Object.keys(byCode).join(",") || "(정시 표 없음)"}\n`);
  if (done % 25 === 0) await openSession();
}
process.stderr.write(`완료: ${done}개 중 정시 표 있음 ${withData}개\n`);
