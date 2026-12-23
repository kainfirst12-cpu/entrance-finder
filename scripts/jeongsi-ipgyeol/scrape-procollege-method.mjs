// 전문대학포털(procollege.kr) «대학별 전형방법» — 학년도별 정시모집 학과·전형의 모집인원(주/야)과 전형요소별 반영비율
//   node scrape-procollege-method.mjs 2027   → out/procollege-method-2027.json
//   node scrape-procollege-method.mjs 2026   → out/procollege-method-2026.json
// 두 해를 비교해 «🏫 전문대 찾기» 목록에 «⚠ 2027 변경»(반영비율·모집인원 변화, 올해 정시 모집 없음)을 붙인다(build-jeongsi-ipgyeol.mjs).
// 한 행 안에 «성적반영방법 보기» 표가 겹쳐 들어 있어, 바깥 표의 tbody > tr > td 만 읽고 반영비율 칸은 그 안 첫 링크 글자(숫자)만 쓴다.
import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync } from "fs";
import path from "path";
import { OUT, sleep, clean, mergeCookies, UNIV_BY_CODE } from "./lib.mjs";

const PAGE = "https://www.procollege.kr/web/entrance/webEntranceTypeGradeModel.do";
const YEAR = process.argv[2] || "2027";
mkdirSync(OUT, { recursive: true });
let cookie = "";

async function post(page) {
  const body = new URLSearchParams({ searchY: "Y", pageIndex: String(page), pageUnit: "100", cate: "1", univName: "", sel_1: YEAR, sel_2: "20", sel_3: "", sel_4: "",
    codeyear: YEAR, schOrderField: "korname", schOrderBy: "asc" });
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(PAGE, { method: "POST", headers: { "User-Agent": "Mozilla/5.0", Referer: PAGE, Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() });
      cookie = mergeCookies(cookie, r);
      if (r.ok) return await r.text();
    } catch (_) { /* 다시 */ }
    await sleep(1000 * (i + 1));
  }
  throw new Error(`${YEAR} ${page}쪽을 못 받음`);
}

const COLS = ["region", "univ", "kind", "name", "dept", "years", "period", "day", "night", "record", "exam", "interview", "practical", "doc", "etc"];
function parse(html) {
  const $ = cheerio.load(html);
  const table = $("table").filter((_, t) => $(t).find("> thead th").text().includes("전형요소별 성적반영비율")).first();
  const rows = [];
  table.find("> tbody > tr").each((_, tr) => {
    const tds = $(tr).children("td");
    if (tds.length < COLS.length) return;
    const v = tds.map((_, td) => { const box = $(td).children(".defBox"); return clean(box.length ? box.children("a").first().text() : $(td).text()); }).get();
    const row = Object.fromEntries(COLS.map((k, i) => [k, v[i] ?? ""]));
    // 통합 등으로 대학 이름이 빈 줄이 있다 — 링크에 든 대학 코드로 이름을 채운다(모르는 코드는 빈 채로 두고 끝에 알림)
    row.code = (String($(tds[1]).find("a").attr("onclick")).match(/'(\d{8})'/) || [])[1] || "";
    if (!row.univ) row.univ = UNIV_BY_CODE[row.code] || "";
    rows.push(row);
  });
  const last = Math.max(1, ...[...html.matchAll(/fn_linkPage\((\d+)\)/g)].map((m) => Number(m[1])));
  return { rows, last };
}

const first = parse(await post(1));
const all = [...first.rows];
for (let p = 2; p <= first.last; p++) {
  await sleep(300);
  all.push(...parse(await post(p)).rows);
  if (p % 10 === 0) process.stderr.write(`${YEAR} ${p}/${first.last}쪽 · ${all.length}행\n`);
}
writeFileSync(path.join(OUT, `procollege-method-${YEAR}.json`), JSON.stringify({ year: YEAR, fetched: new Date().toISOString().slice(0, 10),
  source: "전문대학포털(한국전문대학교육협의회) procollege.kr 대학별 전형방법", rows: all }));
const unknown = [...new Set(all.filter((r) => !r.univ).map((r) => `${r.code}(${r.region})`))];
if (unknown.length) process.stderr.write(`⚠ 이름 없는 대학 코드: ${unknown.join(", ")} — 다른 학년도 화면에서 같은 코드의 이름을 찾아 lib.mjs UNIV_BY_CODE 에 넣으세요\n`);
process.stderr.write(`완료: ${YEAR} 정시 ${all.length}행 (${first.last}쪽)\n`);
