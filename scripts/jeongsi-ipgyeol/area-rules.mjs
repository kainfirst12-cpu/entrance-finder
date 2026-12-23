// 국·수·탐 중 «잘 본 영역을 골라» 반영하는 대학 — 어디가 «대학별 전형방법» 2026학년도 영역별반영비율 문구로 확인해 옮긴 것
// (backend/data/adiga/univ/<대학코드>.json guide). 여기 없는 대학은 정해진 영역으로 보고 컷에 실린 영역끼리 비교한다.
//  must: 컷에 실려 있으면 반드시 쓰는 영역 · pool: 나머지를 고르는 후보(영어도 후보지만 컷에 백분위가 없어 비교하지 않음)
const T_KM = { must: "t", pool: "km" }, ANY = { must: "", pool: "kmt" }, M_KT = { must: "m", pool: "kt" }, K_MT = { must: "k", pool: "mt" };
const RULES = {
  "0000207": T_KM, // 협성: 국수영 중 2 + 탐
  "0000171": (r) => (/수학교육|과학교육/.test(r.dept) ? null : T_KM), // 전주: 국수영 상위 2 + 탐
  "0000199": (r) => (/항공운항/.test(r.dept) ? null : T_KM), // 한서
  "0000131": T_KM, // 성결
  "0000037": T_KM, // 한경국립
  "0000132": T_KM, // 성공회: 영 + 국/수 + 탐
  "0000201": T_KM, // 한세
  "0002748": T_KM, // 가야
  "0000173": T_KM, // 중부: 국영수 상위 2 + 탐/한국사
  "0000245": ANY, // 남서울
  "0000072": ANY, // 가톨릭관동: 국·수·탐 중 2 + 영
  "0000137": ANY, // 세명
  "0000198": (r) => (/간호/.test(r.dept) ? M_KT : ANY), // 한림
  "0000053": ANY, // 건국(글로컬)
  "0000088": ANY, // 대구가톨릭
  "0000240": ANY, // 우송
  "0000125": ANY, // 서울신학
  "0000010": ANY, // 국립금오공과
  "0000129": ANY, // 선문
  "0000202": ANY, // 한신
  "0000064": ANY, // 경일
  "0000128": ANY, // 서원
  "0000097": ANY, // 대진
  "0000154": ANY, // 유원
  "0000112": ANY, // 목원
  "0000167": ANY, // 인천가톨릭(문화콘텐츠)
  "0000247": M_KT, // 한국공학: 수학 필수
  "0000187": M_KT, // 차의과학: 수학 필수 + 국/탐 중 1
  "0000162": eulji, "0002911": eulji,
  // 수원: 일반1 은 인문 국어 필수·자연 수학 필수, 일반2 는 자유 선택
  "0000140": (r) => (/전형2/.test(r.type) ? ANY : /전형1/.test(r.type) ? (r.areas.includes("k") && r.areas.includes("m") ? null : r.areas.includes("k") ? K_MT : M_KT) : null),
  // 용인: 인문사회(국)·자연과학(수)은 정해져 있고 무전공만 국/수 중 1
  "0000156": (r) => (/무전공/.test(r.dept) ? T_KM : null),
};
// 을지: 일반Ⅱ 는 상위 2영역, 일반Ⅰ 은 자연 수학 필수·인문(의료경영·인문사회) 국어 필수
function eulji(r) {
  if (/Ⅱ|II|2/.test(r.type)) return ANY;
  return /의료경영|인문사회/.test(r.dept) ? K_MT : M_KT;
}
export function areaRule(r) {
  const x = RULES[r.unvCd];
  return (typeof x === "function" ? x(r) : x) || null;
}
