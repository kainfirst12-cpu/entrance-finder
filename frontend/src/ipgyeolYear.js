// ipgyeolYear.js — 입결 연도 행에서 '실제 자료'만 읽는다
//
// 어디가 자료에는 미기재를 0으로 채운 칸이 섞여 있다(2023~2025에는 행 전체가 0인 것이 3만여 개).
// 이를 실제 값으로 읽으면 "경쟁률이 직전 대비 3.60 오른 3.6:1" 같은 없는 증가가 만들어진다.

/** 실제 자료면 그 값, 아니면 null. 충원 0명은 모집·경쟁률이 실제로 있는 해에만 진짜 0이다. */
export function realValue(row, field) {
  const v = row?.[field];
  if (v == null) return null;
  if (v !== 0) return v;
  // 경쟁률·모집인원·등급·환산점수·득점률의 0은 미기재다
  return field === 'fill' && (row.recruit > 0 || row.rate > 0) ? 0 : null;
}

/** 최근 연도 값(v)과 바로 앞 해 대비 증감(d). 앞 해의 실제 값이 없으면 d 는 null — 더 먼 해와 비교하지 않는다. */
export function latestWithDelta(entry, field, baseYear) {
  const ys = Object.keys(entry.years).filter((y) => y <= baseYear).sort();
  if (!ys.length) return { v: null, d: null, y: null };
  const y = ys[ys.length - 1];
  const v = realValue(entry.years[y], field);
  const pv = realValue(entry.years[String(Number(y) - 1)], field);
  return { v, d: v != null && pv != null ? Math.round((v - pv) * 100) / 100 : null, y };
}

// "학생부교과(일반전형)"·"일반전형" 처럼 자료 연도에 따라 달리 적힌 같은 전형을 맞춘다
const typeKey = (s) => String(s ?? '').replace(/\s/g, '')
  .replace(/^학생부(교과|종합)[([]?/, '').replace(/[)\]]$/, '').replace(/전형$/, '').toLowerCase();

/** 저장된 배치 한 줄에 해당하는 입결 항목 */
export function findPlacementEntry(entries, p) {
  const same = (entries || []).filter((e) => e.dept === p.dept && e.track === p.track);
  return same.find((e) => e.typeName === p.type_name) || same.find((e) => typeKey(e.typeName) === typeKey(p.type_name));
}
