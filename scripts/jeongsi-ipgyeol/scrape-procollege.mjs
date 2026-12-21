// 전문대학포털(procollege.kr) 전년도 입시결과 — 2026 정시 수집
//   node scrape-procollege.mjs probe → 첫 화면의 검색 양식 칸 이름과 쪽 넘김 방식만 출력
//   node scrape-procollege.mjs       → out/procollege-2026.json (정시·추가모집 행만)
// 목록은 쪽마다 양식을 다시 보내는 방식이라, 첫 화면의 <form> 칸을 그대로 읽어 쪽 번호와 출력 개수만 바꿔 보낸다.
// 자료 저작권: 한국전문대학교육협의회 — 패스파인더 내부 상담용, 화면에 출처 표기. 다른 학원에 열려면 협의회 허락 필요.
import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync } from "fs";
import path from "path";
import { OUT, sleep, clean, mergeCookies } from "./lib.mjs";

const BASE = "https://www.procollege.kr";
const PAGE = `${BASE}/web/entrance/webEntrancePreResult.do`;
const YEAR = process.env.PC_YEAR || "2026";
mkdirSync(OUT, { recursive: true });
let cookie = "";

async function get(url, body) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { "User-Agent": "Mozilla/5.0", Cookie: cookie, Referer: PAGE, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? new URLSearchParams(body).toString() : undefined,
  });
  cookie = mergeCookies(cookie, r);
  return r.text();
}

// 결과 표 → 행 객체. 열: 지역|대학|모집시기|전공|정원|주야|전형(대)|전형(소)|산출기준 수능|산출기준 학생부|경쟁률|평균 수능|평균 학생부|최저 수능|최저 학생부
function parseRows($) {
  const t = $("table").filter((_, el) => /입시결과/.test($(el).find("caption").text())).first();
  const rows = [];
  t.find("tbody tr").each((_, tr) => {
    const c = $(tr).find("td").map((_, td) => clean($(td).text())).get();
    if (c.length < 15) return;
    rows.push(c.slice(0, 15));
  });
  return rows;
}

// 양식 읽기: 칸 기본값, 출력 개수 칸, 쪽 번호 칸
function readForm($) {
  const sel = $("select").filter((_, s) => $(s).find("option").map((_, o) => $(o).text().trim()).get().join(",") === "15,30,50,100").first();
  const form = sel.closest("form").length ? sel.closest("form") : $("form").first();
  const fields = {};
  form.find("input[name], select[name]").each((_, el) => {
    const n = $(el).attr("name"); const type = ($(el).attr("type") || "").toLowerCase();
    if (["button", "submit", "image", "checkbox", "radio"].includes(type)) return;
    fields[n] = el.tagName === "select" ? ($(el).find("option[selected]").attr("value") ?? $(el).find("option").first().attr("value") ?? "") : ($(el).attr("value") ?? "");
  });
  const countName = sel.attr("name") || null;
  // 쪽 넘김: onclick="fn_xxx(2)" 같은 함수가 어떤 칸에 번호를 넣는지 스크립트에서 찾는다
  const scripts = $("script").map((_, s) => $(s).html() || "").get().join("\n");
  const onclick = $("a").map((_, a) => $(a).attr("onclick") || $(a).attr("href") || "").get().find((s) => /\(\s*'?\d+'?\s*\)/.test(s) && /page|Page|link/i.test(s)) || "";
  const fn = (onclick.match(/([A-Za-z_$][\w$]*)\s*\(\s*'?\d+/) || [])[1];
  let pageName = null;
  if (fn) {
    const body = (scripts.match(new RegExp(`function\\s+${fn}\\s*\\(([^)]*)\\)\\s*\\{([\\s\\S]{0,600}?)\\}`)) || [])[2] || "";
    pageName = (body.match(/\[name=['"]?(\w+)['"]?\]/) || body.match(/getElementById\(['"](\w+)['"]\)/) || body.match(/\$\(['"]#(\w+)['"]\)/) || body.match(/\.(\w*[Pp]age\w*)\.value/) || [])[1] || null;
  }
  if (!pageName) pageName = Object.keys(fields).find((k) => /pageIndex|pageNo|currentPage|nowPage|cPage|^page$/i.test(k)) || null;
  const action = form.attr("action") ? new URL(form.attr("action"), PAGE).href : PAGE;
  return { fields, countName, pageName, action, method: (form.attr("method") || "get").toLowerCase(), onclick, fn };
}

const html = await get(`${PAGE}?cate=1&sel_1=${YEAR}`);
const $0 = cheerio.load(html);
const f = readForm($0);
console.error("양식:", JSON.stringify({ action: f.action, method: f.method, countName: f.countName, pageName: f.pageName, fn: f.fn, onclick: f.onclick, fields: Object.keys(f.fields) }));
if (process.argv[2] === "probe") { console.error("첫 쪽 행 수:", parseRows($0).length); process.exit(0); }
if (!f.pageName) { console.error("쪽 번호 칸을 찾지 못했습니다 — probe 출력을 Claude에게 보여 주세요"); process.exit(1); }

const base = { ...f.fields, cate: f.fields.cate ?? "1", sel_1: YEAR };
if (f.countName) base[f.countName] = "100";
const all = []; let prevFirst = "";
for (let p = 1; p < 2000; p++) {
  const params = { ...base, [f.pageName]: String(p) };
  const page = f.method === "post" ? await get(f.action, params) : await get(`${f.action}?${new URLSearchParams(params)}`);
  const rows = parseRows(cheerio.load(page));
  if (!rows.length || rows[0].join("|") === prevFirst) break;
  prevFirst = rows[0].join("|");
  all.push(...rows);
  if (p % 10 === 0) process.stderr.write(`${p}쪽 · ${all.length}행\n`);
  await sleep(300);
}
const keep = all.filter((c) => /정시|추가/.test(c[2]));
writeFileSync(path.join(OUT, `procollege-${YEAR}.json`), JSON.stringify({ year: YEAR, fetched: new Date().toISOString().slice(0, 10),
  source: "전문대학포털(한국전문대학교육협의회) procollege.kr 전년도 입시결과", rows: keep }));
console.error(`완료: 전체 ${all.length}행 중 정시·추가모집 ${keep.length}행 저장`);
