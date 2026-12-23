// 어디가 «전형평가기준»(대학별 상세) — 수능위주전형 «수능 성적 산출방법» 글을 받는다. area-rules.mjs 를 해마다 고칠 때 근거로 쓴다.
//   ADIGA_SYR=2027 node scrape-adiga-method.mjs  → out/adiga-method-2027/<unvCd>.json { univ, syr, text } (이어받기)
import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "fs";
import path from "path";
import { REPO, OUT, sleep } from "./lib.mjs";
const SYR = process.env.ADIGA_SYR || "2027";
const DIR = path.join(OUT, `adiga-method-${SYR}`); mkdirSync(DIR, { recursive: true });
const { univ } = JSON.parse(readFileSync(path.join(REPO, "backend/data/jeongsi-ipgyeol/data.json"), "utf8"));
const todo = new Map(univ.rows.map((r) => [r.unvCd, r.univ]));
let ok = 0, none = [];
for (const [cd, name] of todo) {
  const f = path.join(DIR, `${cd}.json`);
  if (existsSync(f) && !process.env.FORCE) { ok++; continue; }
  let html = "";
  for (let i = 0; i < 3 && !html; i++) {
    try { const r = await fetch(`https://www.adiga.kr/ucp/uvt/uni/univDetailSelection.do?menuId=PCUVTINF2000&searchSyr=${SYR}&unvCd=${cd}`, { headers: { "User-Agent": "Mozilla/5.0" } }); if (r.ok) html = await r.text(); } catch { await sleep(1500); }
  }
  const $ = cheerio.load(html); $("script,style").remove();
  $("td,th").each((_, e) => { $(e).append(" | "); }); $("tr,p,li,div,br").each((_, e) => { $(e).append("\n"); });
  const t = $("body").text().replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n");
  const text = t.slice(Math.max(0, t.indexOf("Ⅰ. 공통")));
  if (!/수능[^]{0,40}(산출|반영)/.test(text)) none.push(`${name}(${t.length})`);
  writeFileSync(f, JSON.stringify({ univ: name, syr: SYR, text }));
  ok++; await sleep(350);
}
console.log(`${SYR}: ${ok}곳 · 산출방법 글 없음 ${none.length}: ${none.join(", ")}`);
