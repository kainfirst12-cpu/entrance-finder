// 학생을 학년·학교로 묶는 공용 규칙 — 목록·선택칸이 같은 순서로 보이게 한다.
/** '3' · '고3' · '고등학교 3학년' → '고3'. 모르면 '학년 미입력' */
export function gradeOf(s) {
  const g = String(s?.grade || '').replace(/\s+/g, ''), n = g.match(/[1-6]/)?.[0];
  if (!n) return /졸업|N수|재수/.test(g) ? '졸업·N수' : '학년 미입력';
  return (/중/.test(g) || (!/고/.test(g) && /중학교/.test(s?.school || '')) ? '중' : '고') + n;
}
export const schoolOf = (s) => String(s?.school || '').trim() || '학교 미입력';
const ko = (a, b) => a.localeCompare(b, 'ko');
const missing = (k) => (k.endsWith('미입력') ? 1 : 0);
const ORDER = { 고: 0, 중: 1, 졸: 2, 학: 3 };
export const byGrade = (a, b) => (ORDER[a[0]] - ORDER[b[0]]) || ko(a, b);

/** mode: 'grade' | 'school' | 'both'(학년 → 학교) | 'name' → [[묶음 이름, 학생들]] */
export function groupStudents(list, mode) {
  if (mode === 'name') return [['전체', [...list].sort((a, b) => ko(a.name || '', b.name || ''))]];
  const map = new Map();
  for (const s of list) {
    const key = mode === 'school' ? schoolOf(s) : mode === 'grade' ? gradeOf(s) : `${gradeOf(s)} · ${schoolOf(s)}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(s);
  }
  const sub = mode === 'school' ? (s) => gradeOf(s) : mode === 'grade' ? schoolOf : () => '';
  for (const v of map.values()) v.sort((a, b) => ko(sub(a), sub(b)) || ko(a.name || '', b.name || ''));
  return [...map].sort(([a], [b]) => (mode === 'school' ? missing(a) - missing(b) || ko(a, b)
    : byGrade(a.split(' · ')[0], b.split(' · ')[0]) || missing(a) - missing(b) || ko(a, b)));
}
