// 어디가에 점수를 안 올린(«추가 안내자료 참고»·0 으로만 적은) 4년제를 대학 입학처 공개 자료로 채운다.
// 옮긴 값은 out/official-2026.json(git 에 안 올림) — univs[코드] = { src, url, rows: 어디가 행에 붙일 것, add: 어디가에 숫자가 없어 통째로 넣을 행, name·region }
//  · 70%컷이 백분위로 있는 곳만 pct70 을 채워 판정한다: 가천 일반전형1·서경(대학 환산식 fx)
//  · 대구교대의 과목별 백분위 컷은 과목마다 따로 줄 세운 값이라 평균하면 컷이 실제보다 낮아진다(50·70%컷 평균 차 8.5점 ↔ 환산 1,000점 중 6점) → 판정에 쓰지 않는다.
//  · 등급·표준점수·환산점수만 낸 곳은 억지로 바꾸지 않고 noCut: "priv" + pub(공개한 값 그대로) 로 보여 주기만 한다.
import { readFileSync, existsSync } from "fs";
import path from "path";
import { OUT } from "./lib.mjs";

// 대학 환산식(2026) — 학생 점수도 같은 식으로 계산한다. 화면 fxScore() 와 짝.
//  w: 고정 비율 · top: [고르는 영역, 잘 본 순 비율] · t1: 탐구 1과목(잘 본 쪽) · e: 영어 1~9등급 점수 · h: 한국사 1~9등급 가산(100점 기준)
//  가천: 어디가 «2026 수능 성적 산출방법» / 서경: 어디가 산출방법 + 공개 총점으로 검산(95×4+69×4+90×2+5 = 841)
const GACHON_E = [98, 95, 92, 86, 80, 60, 50, 40, 30];
const FX = {
  "0000063": (r) => {
    if (!/일반전형1/.test(r.type)) return null;
    if (/^(의예과|약학과|클라우드공학과)$/.test(r.dept)) return { w: { k: 25, m: 30, e: 20, t: 25 }, e: GACHON_E, txt: "국25·수30·영20·탐25", need: "2026은 수학 미적분·기하와 과탐 2과목 지정 — 2027 지정 과목은 모집요강 확인" };
    if (r.dept === "한의예과") return { w: { k: 25, m: 30, e: 20, t: 25 }, e: GACHON_E, txt: "국25·수30·영20·탐25" };
    return { top: ["kme", [35, 25, 20]], w: { t: 20 }, t1: true, e: GACHON_E, txt: "국·수·영 잘 본 순 35·25·20 + 탐구(1과목) 20" };
  },
  "0000121": (r) => (/수능우수자/.test(r.type) ? { top: ["kmt", [40, 40]], w: { e: 20 }, e: [100, 90, 80, 70, 50, 30, 20, 10, 0], h: [0.5, 0.4, 0.3, 0.2, 0.1, 0, 0, 0, 0], txt: "국·수·탐 중 상위 2영역 각 40 + 영어 20 + 한국사 가산" } : null),
};

const f = path.join(OUT, "official-2026.json");
export const official = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).univs : {};
const nm = (s) => String(s ?? "").replace(/[\s・·‧]/g, "");
// 고등학생이 지원하지 않는 전형은 넣지 않는다
const SKIP = /성인학습자|만학도|다자녀/;

// raw: 어디가 원본에서 점수가 없어 버려지던 줄(모집인원 1명 이상)
export function officialRows(raw) {
  const out = [], miss = [];
  for (const [code, u] of Object.entries(official)) {
    const mine = raw.filter((r) => r.unvCd === code && !SKIP.test(r.type));
    const used = new Set();
    for (const r of mine) {
      const o = u.rows.find((x) => x.group === r.group && nm(x.dept) === nm(r.dept) && nm(r.type).includes(nm(x.type)));
      if (o) {
        used.add(o);
        // 옮긴 자료의 모집·경쟁률·충원이 어디가와 맞는지 본다(전형을 잘못 붙이면 여기서 드러난다)
        const [n, rate, fill] = o.chk || [];
        if (rate != null && r.rate != null && Math.abs(rate - r.rate) > 0.011) miss.push(`${r.univ} ${r.dept} ${r.type}: 경쟁률 ${rate} ≠ 어디가 ${r.rate}`);
        if (n != null && r.recruit != null && Math.abs(n - r.recruit) > 3) miss.push(`${r.univ} ${r.dept} ${r.type}: 모집 ${n} ≠ 어디가 ${r.recruit}`);
        if (fill != null && r.fill != null && fill !== r.fill) miss.push(`${r.univ} ${r.dept} ${r.type}: 충원 ${fill} ≠ 어디가 ${r.fill}`);
      }
      const { group, dept, type, chk, ...val } = o || {};
      out.push({ ...r, ...val, ...(u.noRate ? { rate: null } : {}), ...(o ? { src: u.src } : {}) });
    }
    for (const o of u.rows) if (!used.has(o)) miss.push(`${code} ${o.dept} ${o.type}: 어디가 행을 못 찾음`);
    for (const a of u.add) out.push({ unvCd: code, univ: u.name || mine[0]?.univ, region: u.region || mine[0]?.region, pct50: null, pct70: null, conv50: null, conv70: null, convTotal: null, ...a, ...(u.src ? { src: u.src } : {}) });
  }
  for (const r of out) {
    const fx = FX[r.unvCd]?.(r);
    if (fx && r.pct70 != null) r.fx = fx;
    if (r.pct70 == null) r.noCut = "priv";
  }
  return { rows: out, miss };
}
