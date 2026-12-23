// 전문대 정시 판정 계산(순수 함수) — 표·«왜?»·담은 후보가 같이 쓴다.
// 전문대학포털은 대학마다 합격자 성적을 등급 / 백분위 / 단위 없는 숫자(점수)로 다르게 올린다.
//   등급: 작을수록 좋음 · 백분위: 클수록 좋음 · 점수: 전국 모두 100 이하라 «반영 영역 백분위 평균»으로 보고 추정(est)으로 표시
export const COLLEGE_BANDS = [
  { label: '평균 안', color: '#3fb27f', order: 0 },
  { label: '최저 안', color: '#7cc46b', order: 1 },
  { label: '최저 근처', color: '#d4a640', order: 2 },
  { label: '최저 밖', color: '#e05b7a', order: 3 },
];
// 등급만 아는 과목(영어 등) → 백분위 어림: 9등급제에서 그 등급 한가운데의 백분위
export const GRADE_PCT = { 1: 98, 2: 92.5, 3: 83, 4: 68.5, 5: 50, 6: 31.5, 7: 17, 8: 7.5, 9: 2 };
export const gradeToPct = (g) => (g == null ? null : GRADE_PCT[Math.min(9, Math.max(1, Math.round(g)))] ?? null);
const r1 = (x) => Math.round(x * 10) / 10;
const Phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const q = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - q : q; };
const clampP = (p) => Math.round(Math.min(0.97, Math.max(0.03, p)) * 100);

// 합격 가능성은 구간으로만 보여 준다(작년 자료 어림이라 1% 단위는 뜻이 없다)
export const probText = (p) => (p == null ? '' : p >= 90 ? '90% 이상' : p < 10 ? '10% 미만' : `${Math.floor(p / 10) * 10}%대`);

const SOFT = { interview: '면접', practical: '실기', doc: '서류', etc: '기타' };
export const softShare = (r) => Object.keys(SOFT).reduce((t, k) => t + (r.m27?.w?.[k] || 0), 0);
const softText = (r) => Object.entries(SOFT).filter(([k]) => r.m27?.w?.[k]).map(([k, l]) => `${l} ${r.m27.w[k]}%`).join(' + ');

// 공개 숫자 다듬기: 0(결과 없음) 빼기, 평균·최저가 뒤집힌 줄 처리, 믿을 수 없는 줄은 bad 에 이유
export function normCollege(r) {
  const pct = r.unit !== '등급';
  const ok = (v) => (v != null && v > 0 ? v : null);
  let avg = ok(r.avg), min = ok(r.min), bad = null;
  if (avg == null && min == null) return { pct, est: r.unit === '점수', avg, min, bad: '작년 결과 없음' };
  if (pct && (avg ?? min) < 10) bad = `${r.unit}인데 숫자가 ${avg ?? min} — 등급을 잘못 올린 것으로 보임`;
  if (avg != null && min != null && (pct ? min > avg : min < avg)) {
    // 근소하게 뒤집힌 것은 반영 방법 차이로 보고 낮은 쪽을 최저로, 크게 뒤집힌 것은 판정하지 않는다
    if (Math.abs(avg - min) <= (pct ? 3 : 0.5)) [avg, min] = [min, avg];
    else bad = `공개 숫자가 서로 안 맞음(평균 ${avg} · 최저 ${min})`;
  }
  return { pct, est: r.unit === '점수', avg, min, bad };
}

// 판정하지 않는 이유 — hold(줄에 짧게 표시), why(설명). 판정할 수 있으면 null
export function collegeHold(r, n = normCollege(r)) {
  const soft = softShare(r);
  if (soft >= 40 && !r.only27) return { kind: 'soft', label: softText(r), band: '실기·면접 반영', why: `2027 반영에 ${softText(r)}가 들어가 성적만으로 판정할 수 없음` };
  if (r.newDept) {
    const s = r.similar;
    return { kind: 'new', label: '올해 새 학과', band: '', why: `2027에 새로 모집하는 학과(신설·개편·이름 변경) — 작년 결과가 없어 판정·합격 가능성을 낼 수 없음${s ? `. 작년 «${s.dept}»의 이름이 바뀐 것일 수 있음(작년 ${s.basis} ${s.unit} 평균 ${s.avg ?? '-'} · 최저 ${s.min || '-'}) — 모집요강으로 확인` : ''}` };
  }
  if (r.only27) return { kind: 'none', label: '작년 결과 없음', band: '', why: '전문대학포털 작년(2026) 정시 결과에 이 대학(학과)이 없음 — 2027 모집 정보만 표시하며 판정·합격 가능성은 낼 수 없음' };
  if (n.bad === '작년 결과 없음') return { kind: 'none', label: '작년 결과 없음', band: '', why: `작년(2026) 정시 결과 없음${r.rate === 0 ? ' — 지원자 0명' : ''} · 판정·합격 가능성을 낼 수 없음` };
  if (n.bad) return { kind: 'bad', label: '자료 확인 필요', band: '', why: n.bad };
  return null;
}

// my 는 단위에 맞는 학생 값(등급 또는 백분위). lead > 0 이면 합격선보다 좋음
export function collegeBand(my, n) {
  if (my == null || n.bad) return null;
  const s = n.pct ? 1 : -1, near = n.pct ? 5 : 0.5;
  if (n.avg != null && s * (my - n.avg) >= 0) return COLLEGE_BANDS[0];
  if (n.min == null) return null; // 최저를 공개하지 않아 평균 아래는 가를 수 없다
  const d = s * (my - n.min);
  return d >= 0 ? COLLEGE_BANDS[1] : d >= -near - 1e-9 ? COLLEGE_BANDS[2] : COLLEGE_BANDS[3];
}

export function collegeProb(my, r, n, strong) {
  if (my == null || n.bad) return null;
  // 면접·실기 비중이 크거나, 2027 에 이 기준을 안 보거나, 올해 이 전형 모집이 없으면 작년 성적으로 % 를 낼 수 없다
  if (softShare(r) >= 30) return null;
  const w = r.m27?.w;
  if (w && Object.keys(w).length && !w[r.basis === '수능' ? 'exam' : 'record']) return null;
  if (r.chg2027?.some((c) => c.title === '2027 정시 모집')) return null;
  const s = n.pct ? 1 : -1, u = n.pct ? 10 : 1; // 등급 1 ≈ 백분위 10
  const avg = n.avg ?? n.min + s * u, min = n.min ?? n.avg - s * u;
  // 작년 미달(지원자 < 자리) — 최저 근처까지는 거의 붙었다. 최저보다 많이 나쁘면 그만큼 낮춘다.
  if (r.rate > 0 && r.rate < 1) { const over = (s * (min - my)) / u - 1; return clampP(over <= 0 ? 0.92 : 0.92 - 0.25 * over); }
  const sigma = Math.min(2.5 * u, Math.max(0.5 * u, Math.abs(avg - min) / 1.645));
  const tau = Math.sqrt((0.6 * sigma) ** 2 + ((strong || n.est ? 0.8 : 0.4) * u) ** 2);
  const q = Phi((s * (my - avg) + sigma) / tau);
  // 작년 최저보다 낮으면 (폭을 넓게 잡았더라도) 절반을 넘기지 않는다
  return clampP(n.min != null && s * (my - n.min) < 0 ? Math.min(q, 0.45) : q);
}

// 최저(없으면 평균)와의 차이. 양수 = 여유
export function collegeLead(my, n) {
  const ref = n.min ?? n.avg;
  return my == null || n.bad || ref == null ? null : { v: r1((n.pct ? 1 : -1) * (my - ref)), of: n.min != null ? '최저' : '평균', unit: n.pct ? '' : '등급' };
}
// 막대 위 내 위치(0~100): 0~33 최저 밖 · 33~67 최저 안 · 67~100 평균 안
export function collegePos(my, n) {
  if (my == null || n.bad || n.avg == null || n.min == null) return null;
  const s = n.pct ? 1 : -1, span = n.pct ? 20 : 2;
  const a = s * (my - n.avg), m = s * (my - n.min), gap = Math.abs(n.avg - n.min);
  if (a >= 0) return Math.min(97, 67 + (a / span) * 33);
  if (m >= 0) return 33.5 + (gap ? (m / gap) * 33 : 0);
  return Math.max(3, 33 + (m / span) * 33);
}
