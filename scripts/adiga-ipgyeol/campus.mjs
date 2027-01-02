// 엑셀 취합본의 대학명 → 어디가 캠퍼스(unvCd) 판별. normalize-ipgyeol.mjs 와 fix-campus.mjs 가 함께 쓴다.
//
// 캠퍼스를 못 정한 행을 조용히 본교로 넣으면 «본캠만» 검색에 분교 학과가 나온다(2026-07-31 빌드에서 실제로 일어남).
//   ① 엑셀이 캠퍼스를 적어 둔 행("고려대(세종)")      → 그대로 따른다
//   ② 학과명에 캠퍼스가 적힌 행("간호학과(성남)")       → 그대로 따른다
//   ③ 엑셀이 캠퍼스를 구분하지 않은 대학("중앙대")      → 어디가 캠퍼스별 학과 목록에서 한 캠퍼스에만 있는 학과만 옮긴다
//   ④ 여러 캠퍼스에 있거나 어느 목록에도 없는 학과      → 추측하지 않는다. 본교에 두고 unsure 로 돌려준다
export const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();

// 대학 → { 캠퍼스 표기 → unvCd }. 첫 항목이 본교.
const C = (main, marks = {}) => ({ main, marks });
export const MULTI = {
  "고려대": C("0000069", { "세종": "0000070" }),
  "건국대": C("0000052", { "글로컬": "0000053" }),
  "동국대": C("0000100", { "WISE": "0000101", "경주": "0000101" }), // '바이오'(일산)는 어디가에서 본교
  "연세대": C("0000149", { "미래": "0000150" }),
  "한양대": C("0000203", { "ERICA": "0000204" }),
  "단국대": C("0000082", { "천안": "0002726" }),
  "상명대": C("0000117", { "천안": "0002959" }),
  "강원대": C("0000003", { "삼척": "0000004", "도계": "0000004", "삼척도계": "0000004" }),
  "홍익대": C("0000212", { "세종": "0002949" }),
  "신한대": C("0002712", { "동두천": "0002800", "제2캠퍼스": "0002800" }),
  // 아래는 엑셀이 캠퍼스를 구분하지 않는 대학
  "강릉원주대": C("0000001"), "전남대": C("0000023"), "가톨릭대": C("0000046"), "건양대": C("0000054"),
  "경기대": C("0000056"), "경동대": C("0000060"), "명지대": C("0000109"), "안양대": C("0000147"),
  "을지대": C("0000161"), "인천가톨릭대": C("0000168"), "중앙대": C("0000175"),
  "예원예대": C("0000218"), "예원예술대": C("0000218"), "영산대": C("0003193"),
};
export const SIBLINGS = {
  "0000001": ["0000002"], "0000023": ["0000024"], "0000046": ["0000048", "0000049"], "0000054": ["0000055"],
  "0000056": ["0000058"], "0000060": ["0002574", "0002744"], "0000109": ["0000111"], "0000147": ["0000148"],
  "0000161": ["0000162", "0002911"], "0000168": ["0000167"], "0000175": ["0000174"], "0000218": ["0000219"],
  "0003193": ["0003194"], "0002712": ["0002800"], "0000212": ["0002949"],
};
// 학과명 끝에 캠퍼스를 적는 대학
const DEPT_MARK = {
  "0000161": [[/\((성남|성)\)$/, "0000162"], [/\((의정부|의)\)$/, "0002911"]],
};

const key = (s) => clean(s).replace(/[\s·∙ㆍ・,.\-()[\]*]/g, "").replace(/전공$/, "");
// 끝의 괄호 꼬리표만 뗀 이름: '간호학과[지역(교과)]' → '간호학과'
const stem = (s) => key(clean(s).replace(/\s*(\[[^\]]*\]|\([^()]*(?:\([^()]*\))?[^()]*\))$/, ""));

// 학과 → 전공 개편으로 꼬리만 바뀐 이름: '국어국문학과' = '국어국문학전공'
const major = (s) => stem(s).replace(/학과$/, "학");

const parseShort = (short) => {
  const m = clean(short).match(/^(.+?)\s*(?:\((.+)\))?$/);
  return { base: m?.[1] || "", mark: m?.[2] || "" };
};

/** 엑셀 표기가 직접 알려주는 캠퍼스. 표기가 없으면 null. full 은 2023 시트에만 있는 '대학어디가' 열. */
function explicit(short, full) {
  const { base, mark } = parseShort(short);
  const u = MULTI[base];
  if (!u) return null;
  if (u.marks[mark]) return u.marks[mark];
  // (서울)·(죽전)·(의정부) 등. 단 '인천가톨릭대(강화)'처럼 송도 학과까지 한 표기로 묶은 대학은 믿지 않는다
  if (mark && Object.keys(u.marks).length) return u.main;
  const fm = [...clean(full).matchAll(/\((.+?)\)/g)].map((m) => m[1]).find((p) => u.marks[p]);
  return fm ? u.marks[fm] : null;
}

/**
 * rows:     [{ year, short, full, dept }] — 엑셀 전체 행
 * official: Map<unvCd, Iterable<dept>>    — 어디가 스크랩에 실린 캠퍼스별 학과
 * 반환: resolve(row) → null(대상 아님: 캠퍼스가 하나인 대학) | { unvCd, basis, unsure }
 */
export function createCampusResolver({ rows, official }) {
  const names = new Map(); // unvCd → 단계별 이름 집합
  const add = (cd, dept) => {
    if (!names.has(cd)) names.set(cd, [new Set(), new Set()]);
    names.get(cd)[0].add(key(dept)); names.get(cd)[1].add(major(dept));
  };
  for (const [cd, depts] of official) for (const d of depts) add(cd, d);

  // 그 해 시트가 캠퍼스를 나눠 적었다면, 표기 없는 행은 본교라는 뜻이다('고려대' + '고려대(세종)').
  const labelled = new Set();
  for (const r of rows) {
    const cd = explicit(r.short, r.full);
    if (cd) { const { base } = parseShort(r.short); if (cd !== MULTI[base].main) labelled.add(`${r.year}|${base}`); }
  }
  // 나눠 적은 해의 학과는 나눠 적지 않은 해를 판별할 근거가 된다(홍익대 2021, 신한대 2024 등)
  const split = (r) => {
    const { base } = parseShort(r.short);
    const cd = explicit(r.short, r.full);
    return cd || (labelled.has(`${r.year}|${base}`) ? MULTI[base].main : null);
  };
  for (const r of rows) if (MULTI[parseShort(r.short).base]) { const cd = split(r); if (cd) add(cd, r.dept); }

  return function resolve(r) {
    const u = MULTI[parseShort(r.short).base];
    if (!u) return null;
    const cd = split(r);
    if (cd) return { unvCd: cd, basis: "엑셀 표기", unsure: false };
    for (const [re, to] of DEPT_MARK[u.main] || []) if (re.test(clean(r.dept))) return { unvCd: to, basis: "학과명 표기", unsure: false };
    const all = [u.main, ...(SIBLINGS[u.main] || [])];
    for (const [tier, k] of [[0, key(r.dept)], [0, stem(r.dept)], [1, major(r.dept)]]) {
      const own = all.filter((c) => names.get(c)?.[tier].has(k));
      if (own.length === 1) return { unvCd: own[0], basis: "어디가 학과 목록", unsure: false };
      if (own.length > 1) return { unvCd: u.main, basis: "여러 캠퍼스에 있음", unsure: true, campuses: own };
    }
    return { unvCd: u.main, basis: "어디가 목록에 없음", unsure: true };
  };
}
