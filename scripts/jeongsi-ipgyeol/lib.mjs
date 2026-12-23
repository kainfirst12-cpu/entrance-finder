// 정시 입결 수집 공용 함수
import * as cheerio from "cheerio";
import path from "path";
import { fileURLToPath } from "url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, "..", "..");
export const OUT = path.join(HERE, "out");
export const DATA_DIR = path.join(REPO, "backend", "data", "jeongsi-ipgyeol"); // git 에 안 올림(.gitignore)
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
export const num = (s) => {
  const t = String(s ?? "").replace(/,/g, "").replace(/[Xx]$/, "").trim();
  if (!t || t === "-" || /미제출|비공개|해당없음|없음|미달/.test(t)) return null;
  const m = t.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

// rowspan/colspan 을 펼친 표 목록 [[행][열]]
export function parseGrid(html) {
  const $ = cheerio.load(html);
  const tables = [];
  $("table").each((_, t) => {
    const grid = [];
    $(t).find("tr").each((ri, tr) => {
      grid[ri] = grid[ri] || [];
      let ci = 0;
      $(tr).find("th,td").each((_, cell) => {
        while (grid[ri][ci] !== undefined) ci++;
        const text = clean($(cell).text());
        const rs = parseInt($(cell).attr("rowspan") || "1", 10);
        const cs = parseInt($(cell).attr("colspan") || "1", 10);
        for (let r = 0; r < rs; r++) for (let c = 0; c < cs; c++) {
          grid[ri + r] = grid[ri + r] || [];
          grid[ri + r][ci + c] = text;
        }
        ci += cs;
      });
    });
    if (grid.length) tables.push(grid.map((row) => Array.from(row, (v) => v ?? "")));
  });
  return tables;
}

// 응답 쿠키 → Cookie 헤더(이전 쿠키에 덮어쓰기)
export function mergeCookies(prev, res) {
  const jar = new Map(String(prev || "").split(/;\s*/).filter(Boolean).map((kv) => [kv.split("=")[0], kv]));
  for (const c of res.headers.getSetCookie?.() || []) { const kv = c.split(";")[0]; jar.set(kv.split("=")[0], kv); }
  return [...jar.values()].join("; ");
}

// 전문대학포털 «대학별 전형방법»에서 이름이 비어 나오는 대학 — 줄 링크의 대학 코드로 채운다.
// 이름은 같은 포털의 다른 학년도 화면에서 같은 코드에 붙은 이름으로 확인(2026-12-23). 결과 자료에 있는 대학은 그 이름과 똑같이 적어야 이어진다.
export const UNIV_BY_CODE = {
  "73019000": "광양보건대학교",
  "73122000": "조선간호대학교",
  "73110000": "원광보건대학교",
  "72005000": "경북도립대학교",
  // 2026년 3월 국립대와 통합 — 옛 이름으로도 새 이름으로도 찾히게 함께 적는다
  "73149000": "전남도립대학교(현 국립목포대 담양캠퍼스)",
  "72002000": "경남도립거창대학(현 국립창원대 거창캠퍼스)",
  "72003000": "경남도립남해대학(현 국립창원대 남해캠퍼스)",
};
