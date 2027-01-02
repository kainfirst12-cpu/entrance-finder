// 엑셀 축약 대학명 → 어디가 unvCd. normalize-ipgyeol.mjs 와 restore-excel.mjs 가 함께 쓴다.
import XLSX from "xlsx";
import { clean } from "./campus.mjs";

/** univList: univ-list.json 의 universities, wb: 취합 엑셀 → matchShort(축약명) */
export function createUnivMatcher({ univList, wb }) {
  const adiga = univList.map((u) => {
    const m = u.name.match(/^(.+?)\[(.+)\]$/);
    return { unvCd: u.unvCd, base: m ? m[1] : u.name, campus: m ? m[2] : "본교", region: u.region, name: u.name };
  });

  // ── 대학명 → unvCd 매핑 ─────────────────────────────
  const ALIAS = { // 개명·통합 대학
    "안동대학교": "국립경국대학교", "경북도립대학교": "국립경국대학교",
    "한국산업기술대학교": "한국공학대학교", "경남과학기술대학교": "경상국립대학교",
    "KC대학교": "강서대학교", "경주대학교": "신경주대학교", "신경대학교": "화성의과학대학교",
    "아세아연합신학대학교": "아신대학교", "꽃동네대학교": "가톨릭꽃동네대학교", "한경대학교": "한경국립대학교",
  };
  function matchFull(full) { // "가야대학교(김해)(본교)" → unvCd
    let base = full.replace(/\(.+?\)/g, "").replace(/\s/g, "").trim();
    const parens = [...full.matchAll(/\((.+?)\)/g)].map((m) => m[1]);
    if (ALIAS[base]) base = ALIAS[base];
    let cands = adiga.filter((a) => a.base === base);
    if (!cands.length) cands = adiga.filter((a) => a.base === "국립" + base);
    if (!cands.length) return null;
    if (cands.length === 1) return cands[0].unvCd;
    const campusHint = parens.find((p) => /본교|캠퍼스|분교/.test(p));
    if (campusHint) {
      const c = cands.find((a) => a.campus === campusHint || a.campus.includes(campusHint.replace(/캠퍼스/, "")));
      if (c) return c.unvCd;
    }
    return (cands.find((a) => a.campus === "본교") || cands[0]).unvCd;
  }
  // 축약명 캠퍼스 힌트 → 정식 캠퍼스
  const SHORT_CAMPUS = {
    "건국대(서울)": "건국대학교(본교)", "건국대(글로컬)": "건국대학교(분교)",
    "고려대(서울)": "고려대학교(본교)", "고려대(세종)": "고려대학교(분교)",
    "단국대(죽전)": "단국대학교(본교)", "단국대(천안)": "단국대학교(제2캠퍼스)",
    "동국대(서울)": "동국대학교(본교)", "동국대(경주)": "동국대학교(분교)", "동국대(WISE)": "동국대학교(분교)", "동국대(바이오)": "동국대학교(본교)",
    "연세대(서울)": "연세대학교(본교)", "연세대(미래)": "연세대학교(분교)",
    "한양대(서울)": "한양대학교(본교)", "한양대(ERICA)": "한양대학교(분교)",
    "한국외대(서울)": "한국외국어대학교(본교)", "한국외대(글로벌)": "한국외국어대학교(본교)",
    "홍익대(서울)": "홍익대학교(본교)", "홍익대(세종)": "홍익대학교(제2캠퍼스)",
    "상명대(서울)": "상명대학교(본교)", "상명대(천안)": "상명대학교(제2캠퍼스)",
    "강원대(춘천)": "강원대학교(본교)", "강원대(삼척)": "강원대학교(제2캠퍼스)", "강원대(도계)": "강원대학교(제2캠퍼스)", "강원대(삼척도계)": "강원대학교(제2캠퍼스)",
    "신한대(의정부)": "신한대학교(본교)", "신한대(동두천)": "신한대학교(제2캠퍼스)",
    "인천가톨릭대(강화)": "인천가톨릭대학교(본교)",
    "강서대(구 KC대)": "강서대학교(본교)", "KC대": "강서대학교(본교)",
    "서울과기대": "서울과학기술대학교(본교)", "경인교대": "경인교육대학교(본교)",
    "전주교대": "전주교육대학교(본교)", "공주교대": "공주교육대학교(본교)", "광주교대": "광주교육대학교(본교)",
    "대구교대": "대구교육대학교(본교)", "부산교대": "부산교육대학교(본교)", "서울교대": "서울교육대학교(본교)",
    "진주교대": "진주교육대학교(본교)", "청주교대": "청주교육대학교(본교)", "춘천교대": "춘천교육대학교(본교)",
    "한국기술교대": "한국기술교육대학교(본교)", "금오공대": "국립금오공과대학교(본교)", "포항공대": "포항공과대학교(본교)",
    "차의과대": "차의과학대학교(본교)", "추계예대": "추계예술대학교(본교)", "예원예대": "예원예술대학교(본교)",
    "감리교신대": "감리교신학대학교(본교)", "장로회신대": "장로회신학대학교(본교)", "서울신대": "서울신학대학교(본교)",
    "대전신대": "대전신학대학교(본교)", "호남신대": "호남신학대학교(본교)", "한국침례신대": "한국침례신학대학교(본교)",
    "부산외대": "부산외국어대학교(본교)", "한국외대": "한국외국어대학교(본교)", "한국체대": "한국체육대학교(본교)",
    "덕성여대": "덕성여자대학교(본교)", "동덕여대": "동덕여자대학교(본교)", "서울여대": "서울여자대학교(본교)",
    "성신여대": "성신여자대학교(본교)", "숙명여대": "숙명여자대학교(본교)", "이화여대": "이화여자대학교(본교)", "광주여대": "광주여자대학교(본교)",
  };

  // 2023 시트에서 축약명→정식명 사전 구축
  const shortToFull = new Map();
  {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets["2023 수시입결"], { header: 1, defval: "" });
    for (const r of aoa.slice(4)) {
      const full = clean(r[0]), short = clean(r[1]);
      if (full && short && !shortToFull.has(short)) shortToFull.set(short, full);
    }
  }
  const shortCache = new Map();
  function matchShort(short) {
    if (shortCache.has(short)) return shortCache.get(short);
    let cd = null;
    if (SHORT_CAMPUS[short]) cd = matchFull(SHORT_CAMPUS[short]);
    if (!cd && shortToFull.has(short)) cd = matchFull(shortToFull.get(short));
    if (!cd) { // "가야대" → "가야대학교"
      const guess = short.replace(/\(.+?\)/g, "").trim().replace(/대$/, "대학교");
      cd = matchFull(guess + (short.match(/\((.+?)\)/)?.[0] || ""));
    }
    shortCache.set(short, cd);
    return cd;
  }
  return matchShort;
}
