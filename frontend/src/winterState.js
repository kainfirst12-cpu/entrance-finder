// 겨울방학 주차 상태 — 선생님 주차판과 학생 화면이 같은 규칙을 쓴다
export const todayKST = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
/** 칸 하나의 상태. w: 저장된 주(없으면 undefined), meta: {due} */
export function stateOf(w, meta, today = todayKST()) {
  if (!w) return 'none';
  if (!w.published_at) return 'draft';
  if (w.submitted_at && (!w.replied_at || new Date(w.replied_at) < new Date(w.submitted_at))) return 'sent';
  if (w.replied_at) return 'done';
  return today > meta.due ? 'late' : 'open';
}
export const STATE = {
  none: { label: '없음', mark: '·', bg: 'transparent', color: '#6f8294' },
  draft: { label: '비공개', mark: '비공개', bg: '#22303d', color: '#9fb0be' },
  open: { label: '하는 중', mark: '하는 중', bg: '#23405f', color: '#b9d6ff' },
  late: { label: '늦음', mark: '늦음', bg: '#5a2a2a', color: '#ffc2c2' },
  sent: { label: '답 기다림', mark: '답 필요', bg: '#C9A45C', color: '#0E1A33' },
  done: { label: '답함', mark: '✓ 답함', bg: '#1f4a38', color: '#a8efcd' },
};
/** '2027-01-04' → '1/4' */
export const md = (s) => { const [, m, d] = s.split('-'); return `${Number(m)}/${Number(d)}`; };
/** 오늘이 든 주. 시작 전이면 1, 끝난 뒤면 8 */
export const currentWeek = (weeks, today = todayKST()) => (weeks.find((w) => today <= w.end) || weeks[weeks.length - 1])?.week ?? 1;
