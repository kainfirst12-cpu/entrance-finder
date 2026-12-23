import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { buildChangeIndex } from './jeongsi2027Changes';
import { reflectWeights } from './JeongsiGuide';
import { locate, engHisGrades } from './JeongsiScore';
import { FIELDS, inField, matchQ, UnivChips, pickKey, pickFromRow } from './JeongsiPicks';
import { estType, isBranch, isEdu, REGION_GROUPS, inRegionGroup, buildUwayLookup, analyzeRow, analyzeCollegeRow } from './jeongsiAnalysis';
import { COLLEGE_BANDS, normCollege, collegeHold, collegeBand, collegeProb, collegeLead, collegePos, gradeToPct, probText, softShare } from './collegeJudge';

// 🎯 4년제 합격 판정 · 🏫 전문대 찾기 — 정시 가이드(패스파인더 전용) 안의 두 탭.
// 자료: /api/jeongsi/ipgyeol (requireAdmin) — 어디가 2026 정시(수능위주) 70%컷, 전문대학포털 2026 정시 합격자 평균·최저.
// 판정은 «작년 컷과 학생 점수의 차이»만 보는 참고용이다. 대학 환산식·가산점·영어·한국사·올해 지원 흐름은 반영하지 않는다.

const box = { background: 'var(--card, #161b22)', border: '1px solid var(--border, #2a3140)', borderRadius: 10, padding: 14, marginBottom: 12 };
const inp = { background: 'var(--bg2, #0f141b)', color: 'inherit', border: '1px solid var(--border, #2a3140)', borderRadius: 6, padding: '6px 8px' };
const th = { position: 'sticky', top: 0, zIndex: 2, background: '#1d2430', padding: '6px 8px', borderBottom: '1px solid #2a3140', textAlign: 'left', whiteSpace: 'nowrap', fontSize: 12 };
const td = { padding: '5px 8px', borderBottom: '1px solid #222a36', fontSize: 12.5, verticalAlign: 'top', whiteSpace: 'nowrap' };
const note = { fontSize: 11.5, color: '#8b95a5', marginTop: 8, lineHeight: 1.6 };
const num = (v) => { const m = String(v ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const fmt = (v, d = 1) => (v == null ? '-' : Number.isInteger(v) ? String(v) : v.toFixed(d));

let dataPromise = null;
function ipgyeolPromise() {
  if (!dataPromise) {
      dataPromise = fetch(`${API_BASE}/api/jeongsi/ipgyeol`, { headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}` } })
        .then(async (r) => {
          if (r.status === 401) { dataPromise = null; return { auth: true }; }
          const j = await r.json();
          if (!j.success) throw new Error(j.message || '입결 자료를 불러오지 못했습니다');
          return j;
        })
        .catch((e) => { dataPromise = null; return { error: e.message }; });
  }
  return dataPromise;
}
// 학생 관리 보드처럼 정시 가이드 밖에서 담은 후보를 다시 계산할 때 — 입결(위와 같은 캐시)·자료집 섹션을 한 번만 받는다
let guidePromise = null;
export function loadJeongsiData() {
  if (!guidePromise) {
    guidePromise = fetch(`${API_BASE}/api/jeongsi/guide`, { headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}` } })
      .then((r) => r.json()).then((j) => (j.success ? j.sections || j.guide?.sections || null : null))
      .catch(() => null)
      .then((sec) => { if (!sec) guidePromise = null; return sec; });
  }
  return Promise.all([ipgyeolPromise(), guidePromise]).then(([d, sections]) => ({ rowsU: d?.univ?.rows, rowsC: d?.college?.rows, sections }));
}

function useIpgyeol(onAuthError) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    const dp = ipgyeolPromise();
    let alive = true;
    dp.then((j) => { if (!alive) return; if (j.auth) onAuthError?.(); setState({ loading: false, ...j }); });
    return () => { alive = false; };
  }, [onAuthError]);
  return state;
}

// ── 합격 가능성(%) 추정 ──
// 모의지원 자료가 없으므로 «작년 최종 등록자 성적 분포»로 어림한다.
//  · 4년제: 50%컷·70%컷(평균백분위)으로 합격자 점수를 정규분포로 보고(표준편차 σ = (50%컷−70%컷)/0.524),
//    합격선(합격 가능성 50%)은 70%컷보다 σ/2 아래(등록자 85% 위치쯤)로 둔다.
//    불확실성 τ = √((0.6σ)² + 해마다 흔들림²) — 흔들림은 다개년 70%컷의 표준편차(자료 없으면 1.5점),
//    2027 반영 방법 변경·군 이동이 있으면 +1.5점. 다개년 자료가 있으면 기준 컷을 2026 60%·2025 25%·2024 15%로 섞는다.
//  · 전문대: 합격자 평균·최저 등급으로 σ = (최저−평균)/1.645, 합격선 = 평균 + σ, τ = √((0.6σ)² + 0.4²). 경쟁률 1 미만(미달)이면 90% 이상.
//  결과는 3~97% 로 자른다. 판정 칸(안정·적정…)과 같은 자료로 계산한 «참고 숫자»다.
const Phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const q = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - q : q; };
const clampP = (p) => Math.round(Math.min(0.97, Math.max(0.03, p)) * 100);
export function univTrend(r) {
  const ys = [[2026, r.pct70], ...Object.entries(r.hist || {}).map(([y, h]) => [Number(y), h.pct70])].filter(([, v]) => v != null).sort((a, b) => a[0] - b[0]);
  if (ys.length < 2) return null;
  const vals = ys.map(([, v]) => v), mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / (vals.length - 1));
  const W = { 2026: 0.6, 2025: 0.25, 2024: 0.15, 2023: 0.1 };
  const wsum = ys.reduce((a, [y]) => a + (W[y] || 0.1), 0);
  const ref = ys.reduce((a, [y, v]) => a + (W[y] || 0.1) * v, 0) / wsum;
  return { ys, sd, ref: Math.round(ref * 10) / 10, slope: (vals[vals.length - 1] - vals[0]) / (ys[ys.length - 1][0] - ys[0][0]) };
}
export function admitProb(score, r, ch) {
  if (score == null || r.pct70 == null) return null;
  const sigma = Math.min(8, Math.max(1, r.pct50 != null && r.pct50 > r.pct70 ? (r.pct50 - r.pct70) / 0.524 : 2));
  const tr = univTrend(r);
  const cut = tr ? tr.ref : r.pct70;
  const wobble = Math.max(1, tr ? tr.sd : 1.5) + (ch?.move || ch?.items?.length ? 1.5 : 0);
  const tau = Math.sqrt((0.6 * sigma) ** 2 + wobble ** 2);
  return clampP(Phi((score - (cut - sigma / 2)) / tau));
}
const probColor = (p) => (p == null ? '#8b95a5' : p >= 80 ? '#3fb27f' : p >= 60 ? '#7cc46b' : p >= 40 ? '#d4a640' : p >= 20 ? '#e08a4b' : '#e05b7a');
export const ProbCell = ({ p }) => (p == null ? '-' : <b style={{ color: probColor(p) }} title="작년 입결 분포로 어림한 참고 숫자(모의지원 자료 아님) — 표 아래 «합격 가능성 %» 설명 참고">{probText(p)}</b>);

// ── 판정 계산 한 벌 — 판정 표와 «담은 후보 다시 계산»이 같이 쓴다 ──
// 4년제: 군은 2027 모집군 기준(자료집 군 이동 반영), 작년 군은 group2026. «왜?»(an)는 따로(표는 거른 뒤에만 계산)
// 70%컷이 국·수·탐 일부만의 평균인 학과(r.areas)는 학생도 같은 잣대로: 골라 쓰는 대학(r.pick {must,pool})이면 필수 영역 + 후보 중 학생이 잘 본 것으로 같은 수만큼, 아니면 같은 영역.
// 탐구 1과목만 실린 학과(r.tam1)는 탐구 두 과목 백분위를 알면 잘 본 쪽. used 는 평균과 잣대가 다를 때만 붙는다.
const AREA_NM = { k: '국어', m: '수학', t: '탐구' };
export function rowScore(r, p, inq) {
  const xs = inq.filter((x) => x != null);
  const t = r.tam1 && xs.length === 2 ? Math.max(...xs) : p.t;
  const v = { k: p.k, m: p.m, t };
  const n = (r.areas || 'kmt').length;
  let used = [...(r.areas || 'kmt')];
  if (r.pick) {
    const must = used.filter((a) => r.pick.must.includes(a));
    used = [...must, ...[...r.pick.pool].filter((a) => !must.includes(a)).sort((a, b) => v[b] - v[a])].slice(0, n);
  }
  const mine = Math.round((used.reduce((a, k) => a + v[k], 0) / n) * 100) / 100;
  const best = t !== p.t && used.includes('t');
  return { mine, t, used, usedTxt: n === 3 && !best ? '' : ['k', 'm', 't'].filter((k) => used.includes(k)).map((k) => (k === 't' && best ? '탐구1' : AREA_NM[k])).join('·') };
}
// 대학 환산식(r.fx, 가천·서경)이 공개된 학과: 작년 컷이 환산점수라 학생도 같은 식으로 계산한다(100점 기준). 영어 등급이 없으면 계산하지 않는다.
export function fxScore(fx, p, inq, eng, his) {
  const xs = inq.filter((x) => x != null);
  const v = { k: p.k, m: p.m, t: fx.t1 && xs.length === 2 ? Math.max(...xs) : p.t, e: fx.e?.[Number(eng) - 1] ?? null };
  const need = [...Object.keys(fx.w || {}), ...(fx.top ? [...fx.top[0]] : [])];
  if (need.some((a) => v[a] == null)) return null;
  let sum = Object.entries(fx.w || {}).reduce((a, [k, w]) => a + v[k] * w, 0);
  if (fx.top) { const best = [...fx.top[0]].map((a) => v[a]).sort((a, b) => b - a); fx.top[1].forEach((w, i) => { sum += best[i] * w; }); }
  return Math.round((sum / 100 + (fx.h?.[Number(his) - 1] ?? 0)) * 100) / 100;
}
export function makeUnivScorer(sc, sections) {
  const changesFor = sections?.length ? buildChangeIndex(sections) : null;
  const lookup = sections?.length ? buildUwayLookup(sections, reflectWeights) : null;
  const p = { k: num(sc.kPct), m: num(sc.mPct), t: num(sc.tPct) };
  const { eng, his } = engHisGrades(sc, sections);
  const scE = { ...sc, ...(eng ? { eng: String(eng) } : {}), ...(his ? { hisGrade: String(his) } : {}) };
  const ready = p.k != null && p.m != null && p.t != null;
  const mine = ready ? Math.round(((p.k + p.m + p.t) / 3) * 100) / 100 : null;
  const base = (r0) => {
    // 2027 변경 = 유웨이 자료집(주요대) + 어디가 2027 전형평가기준(수능 반영방법, r.ref27)
    const uw = changesFor ? changesFor(r0) : null;
    const m27 = r0.ref27?.st === 'chg' ? [{ title: '2027 수능 반영방법 변경 — 어디가 2027 전형평가기준', text: `2026: ${r0.ref27.was}\n2027: ${r0.ref27.now}` }] : [];
    const ch = uw || m27.length ? { ...uw, items: [...m27, ...(uw?.items || [])] } : null;
    const r = { ...r0, group2026: r0.group, group: ch?.group2027 || r0.group, ch };
    const practical = isPractical(r);
    const inq = [num(sc.inq1Pct), num(sc.inq2Pct)];
    const s = !ready ? null : r.fx ? { mine: fxScore(r.fx, p, inq, eng, his), t: p.t } : rowScore(r, p, inq);
    const diff = !practical && s?.mine != null && r.pct70 != null ? Math.round((s.mine - r.pct70) * 10) / 10 : null;
    return { ...r, practical, diff, mine: s?.mine ?? null, needEng: !!(r.fx && ready && !eng), used: s?.used, usedTxt: s?.usedTxt || '', myT: s?.t, b: bandOf(diff), est: estType(r), prob: practical || !s ? null : admitProb(s.mine, r, ch) };
  };
  const analyze = (x) => {
    if (!ready || x.practical) return x;
    const an0 = analyzeRow(x, { ...scE, tPct: x.myT }, x.mine, lookup);
    // 주요대는 반영비율 보정(adj)을 더한 점수로 합격 가능성을 다시 본다
    const prob = an0.adj != null ? admitProb(x.mine + an0.adj, x, x.ch) : x.prob;
    const an = { ...an0, pros: [...an0.pros], cons: [...an0.cons], notes: [...an0.notes] };
    const tr = univTrend(x);
    if (tr) {
      const line = tr.ys.map(([y, v]) => `${y} ${v}`).join(' → ');
      if (tr.slope >= 0.7) an.cons.push(`70%컷이 해마다 오름(${line}) — 올해도 오를 수 있음`);
      else if (tr.slope <= -0.7) an.pros.push(`70%컷이 해마다 내림(${line})`);
      else an.notes.push(`70%컷 추이 ${line}${tr.sd >= 2.5 ? ' — 해마다 많이 출렁임' : ' — 비슷하게 유지'}`);
      const r25 = x.hist?.[2025];
      if (r25?.recruit != null && x.recruit != null && r25.recruit !== x.recruit) an.notes.push(`모집인원 2025 ${r25.recruit}명 → 2026 ${x.recruit}명`);
      if (r25?.rate != null && x.rate != null && Math.abs(x.rate - r25.rate) >= 1.5) (x.rate < r25.rate ? an.pros : an.notes).push(`경쟁률 2025 ${r25.rate}:1 → 2026 ${x.rate}:1${x.rate > r25.rate ? ' — 올해 반대로 몰리면 컷이 내려갈 수 있음(풍선 효과)' : ''}`);
    }
    if (prob != null) an.notes.unshift(`합격 가능성 ${probText(prob)} — ${tr ? `다개년 70%컷(기준 ${tr.ref})` : '2026 70%컷'}·50%컷 분포로 어림${an0.adj != null ? `, 반영비율 보정 ${an0.adj > 0 ? '+' : ''}${an0.adj} 포함` : ''}${x.ch?.move || x.ch?.items?.length ? ', 2027 변경이라 폭을 넓게 봄' : ''}`);
    return { ...x, prob, an };
  };
  return { ready, mine, scE, base, analyze, full: (r0) => analyze(base(r0)), hasChanges: true };
}
export function makeCollegeScorer(sc, sections) {
  const auto = collegeSuneungGrades(sc, sections);
  const autoSn = auto.top2 ?? auto.all;
  const mySn = num(sc.cgSn) ?? autoSn, myHs = num(sc.cgHs);
  const autoPct = auto.pct.top2 ?? auto.pct.all;
  const myPct = num(sc.cgPct) ?? autoPct;
  const full = (r) => {
    const n = normCollege(r), hold = collegeHold(r, n);
    const my = r.basis !== '수능' ? (n.pct ? null : myHs) : n.pct ? myPct : mySn;
    const ch = r.chg2027?.length ? { items: r.chg2027, strong: r.chg2027.some((c) => c.strong) } : null;
    // 판정을 못 내는 줄(hold)은 칸·% 를 모두 비운다 — 실기 70% 학과가 수능 등급만으로 «97%»로 나오던 것
    const x = { ...r, avg: n.avg, min: n.min, n, hold, my, b: hold ? null : collegeBand(my, n), ch, est: estType(r), prob: hold ? null : collegeProb(my, r, n, ch?.strong), quota27: r.m27?.quota ?? null };
    x.lead = hold ? null : collegeLead(my, n);
    const an = analyzeCollegeRow(x, mySn, myHs, myPct);
    const wk = r.m27?.w && Object.keys(r.m27.w).length && !r.m27.w[r.basis === '수능' ? 'exam' : 'record'];
    const top = hold ? hold.why
      : x.prob != null ? `합격 가능성 ${probText(x.prob)}${x.quota27 === 0 ? '(수시 이월 자리가 생길 때)' : ''} — 2026 합격자 평균·최저 분포로 어림${r.rate > 0 && r.rate < 1 ? '(작년 미달)' : ''}${ch?.strong ? ', 2027 반영 변경이라 폭을 넓게 봄' : ''}`
        : my == null ? null
          : wk ? `합격 가능성 % 없음 — 2027에는 ${r.basis}을(를) 반영하지 않아 작년 ${r.basis} 성적으로 계산할 수 없음`
            : r.chg2027?.some((c) => c.title === '2027 정시 모집') ? '합격 가능성 % 없음 — 2027 정시에 이 전형 모집이 확인되지 않음'
              : softShare(r) >= 30 ? `합격 가능성 % 없음 — 면접·실기 등이 ${softShare(r)}%` : null;
    if (top) an.notes = [top, ...(an.notes || [])];
    return { ...x, an };
  };
  return { auto, autoSn, mySn, myHs, autoPct, myPct, full };
}

// 성적이 바뀌면 담은 후보의 판정·«왜?»를 지금 성적으로 다시 계산해 저장한다(메모·담은 때는 그대로).
// 학생을 바꾸는 동안에는 화면에 앞 학생 점수가 잠깐 남아 있으므로, 그 학생의 점수가 들어온 뒤에만 계산한다.
const SAME_KEYS = ['band', 'diff', 'cut', 'summary', 'pros', 'cons', 'notes', 'my', 'chg', 'group', 'est', 'prob', 'recruit', 'recruitYear', 'unit', 'avg', 'min'];
// 담은 후보를 주어진 성적으로 다시 계산 — 정시 가이드(useRescorePicks)와 학생 관리 보드가 같이 쓴다
export function rescoreItems({ items, sc, sections, rowsU, rowsC }) {
  const U = makeUnivScorer(sc, sections), C = makeCollegeScorer(sc, sections);
  const want = new Set(items.map((x) => x.key));
  const found = new Map();
  if (U.ready && rowsU) for (const r0 of rowsU) { const x = U.base(r0); const k = pickKey(x, 'univ'); if (want.has(k)) found.set(k, U.analyze(x)); }
  if (rowsC) for (const r of rowsC) { const k = pickKey(r, 'college'); if (want.has(k)) found.set(k, C.full(r)); }
  let changed = 0;
  const next = items.map((x) => {
    const r = found.get(x.key);
    if (!r) return x; // 4년제인데 백분위가 아직 없거나, 자료에서 사라진 학과 → 그대로
    if (x.kind === 'college' && r.my == null && !r.hold) return x;
    const fresh = pickFromRow(r, x.kind);
    const upd = { ...x, ...Object.fromEntries(SAME_KEYS.map((k) => [k, fresh[k]])) };
    if (SAME_KEYS.some((k) => JSON.stringify(upd[k]) !== JSON.stringify(x[k]))) {
      changed++;
      return { ...upd, rescoredAt: new Date().toISOString(), ...(upd.band !== x.band ? { prevBand: x.band || '' } : {}) };
    }
    return x;
  });
  return { next, changed };
}

export function useRescorePicks({ picks, sc, sections, student, onAuthError }) {
  const d = useIpgyeol(onAuthError);
  const scOwner = useRef(student?.id ?? null);
  const prevSc = useRef(sc);
  if (prevSc.current !== sc) { prevSc.current = sc; scOwner.current = student?.id ?? null; }
  const sid = student?.id ?? null;
  const items = picks?.items || [];
  const loaded = !!picks?.loaded;
  const rowsU = d.univ?.rows, rowsC = d.college?.rows;
  useEffect(() => {
    // 자료집(sections)이 있어야 2027 모집군·«왜?»가 표와 같게 나온다
    if (!sid || !loaded || !items.length || !sections?.length || scOwner.current !== sid || (!rowsU && !rowsC)) return;
    const t = setTimeout(() => {
      const { next, changed } = rescoreItems({ items, sc, sections, rowsU, rowsC });
      if (changed) picks.replaceItems(next, changed);
    }, 600);
    return () => clearTimeout(t);
  }, [sc, sections, sid, loaded, items, rowsU, rowsC]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Missing({ what }) {
  return (
    <div style={box}>
      <b>{what} 자료가 아직 올라가지 않았습니다.</b>
      <div style={note}>원장님 PC에서 <code>scripts/jeongsi-ipgyeol/README.md</code> 순서대로 수집 → 정리 → 업로드하면 10분 안에 이 화면에 나옵니다.</div>
    </div>
  );
}

// 차이(학생 백분위 평균 − 작년 70%컷) → 구간. 칸 수는 많을수록 여유가 있다는 뜻.
export const BANDS = [
  { min: 3, label: '안정', cells: 5, color: '#3fb27f' },
  { min: 0, label: '적정', cells: 4, color: '#7cc46b' },
  { min: -3, label: '소신', cells: 3, color: '#d4a640' },
  { min: -6, label: '상향', cells: 2, color: '#e08a4b' },
  { min: -Infinity, label: '어려움', cells: 1, color: '#e05b7a' },
];
// 합격 가능성 요약표: 줄(군·기준) × 칸(판정 구간) 학과 수. 칸을 누르면 아래 목록이 그 줄·구간으로 걸러지고, 다시 누르면 풀린다.
const sumTh = { ...th, position: 'static', textAlign: 'center' };
const sumTd = { padding: '6px 8px', borderBottom: '1px solid #222a36', fontSize: 13, textAlign: 'center', whiteSpace: 'nowrap' };
export function ChanceTable({ title, rowsDef, bands, count, sel, onPick }) {
  const total = (rk) => bands.reduce((a, b) => a + count(rk, b.label), 0);
  const colTotal = (bl) => rowsDef.reduce((a, r) => a + count(r.key, bl), 0);
  const cell = (rk, b) => {
    const n = count(rk, b.label);
    const on = sel.row === rk && sel.band === b.label;
    return (
      <td key={b.label} style={{ ...sumTd, cursor: n ? 'pointer' : 'default', background: on ? `${b.color}33` : undefined, outline: on ? `1px solid ${b.color}` : undefined }}
        onClick={() => n && onPick(on ? { row: '', band: '' } : { row: rk, band: b.label })} title={n ? '누르면 아래 목록을 이 칸으로 거릅니다' : ''}>
        {n ? <b style={{ color: b.color }}>{n}</b> : <span style={{ color: '#5b6474' }}>0</span>}
      </td>
    );
  };
  return (
    <div style={box}>
      <b>{title}</b> <span style={{ fontSize: 12, color: '#8b95a5' }}>— 칸을 누르면 아래 목록이 그 칸의 학과로 걸러집니다(다시 누르면 풀림)</span>
      <div style={{ overflow: 'auto', marginTop: 8 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr><th style={{ ...sumTh, textAlign: 'left' }}></th>{bands.map((b) => <th key={b.label} style={{ ...sumTh, color: b.color }}>{b.cells ? <span style={{ fontSize: 10, letterSpacing: 1 }}>{'■'.repeat(b.cells) + '□'.repeat(5 - b.cells)}<br /></span> : null}{b.label}</th>)}<th style={sumTh}>합계</th></tr></thead>
          <tbody>
            {rowsDef.map((r) => (
              <tr key={r.key}><td style={{ ...sumTd, textAlign: 'left', fontWeight: 700 }}>{r.label}</td>{bands.map((b) => cell(r.key, b))}<td style={{ ...sumTd, color: '#8b95a5' }}>{total(r.key)}</td></tr>
            ))}
            <tr><td style={{ ...sumTd, textAlign: 'left', color: '#8b95a5' }}>합계</td>{bands.map((b) => <td key={b.label} style={{ ...sumTd, color: '#8b95a5' }}>{colTotal(b.label)}</td>)}<td style={{ ...sumTd, color: '#8b95a5' }}>{rowsDef.reduce((a, r) => a + total(r.key), 0)}</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 4년제 내 위치 막대: 70%컷과의 차이 −9~+6 을 판정 구간(BANDS, 3점씩 다섯 칸)과 똑같이 나눈다 → 점이 놓인 칸 = 판정 칸.
// 가운데 선 = 70%컷(적정 시작), 노란 눈금 = 50%컷.
const univPos = (d) => Math.min(98, Math.max(2, ((d + 9) / 15) * 100));
const UNIV_BAR = `linear-gradient(90deg, ${[...BANDS].reverse().map((b, i) => `${b.color}${i === 4 ? 'cc' : '77'} ${i * 20 + (i ? 0.5 : 0)}% ${(i + 1) * 20}%, #0f141b ${(i + 1) * 20}% ${(i + 1) * 20 + (i < 4 ? 0.5 : 0)}%`).join(', ')})`;
function UnivPosBar({ r }) {
  const mine = r.mine;
  const small = { fontSize: 11, color: '#8b95a5' };
  if (r.noCut === 'priv') return <div style={{ ...small, whiteSpace: 'normal', width: 200, wordBreak: 'keep-all' }}>{r.pub ? <>대학 공개: {r.pub}</> : '작년 점수 비공개'}</div>;
  if (r.pct70 == null) return <span style={small}>{r.noCut ? <>컷 자료 없음<br />{r.noCut === 'one' ? '대학이 1로 채워 올림' : '백분위 대신 등급을 올림'}</> : '백분위 컷 미공개'}</span>;
  const d = r.diff, c50 = r.pct50 != null ? r.pct50 - r.pct70 : null;
  return (
    <div style={{ width: 160 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
        <span>{d != null ? <>나 <b>{fmt(mine)}</b></> : <span style={small}>{r.practical ? '실기 반영 — 비교 안 함' : r.fx && r.needEng ? '영어 등급을 넣으면 비교' : '내 성적 없음'}</span>}</span>
        {d != null && <b style={{ color: r.b?.color }}>70%컷{d === 0 ? '과 같음' : `보다 ${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`}</b>}
      </div>
      {d != null && (
        <div role="img" aria-label={`${r.b?.label}, 70%컷과 차이 ${d}`} title="왼쪽부터 어려움 · 상향 · 소신 · 적정 · 안정 (3점씩). 노란 눈금은 50%컷" style={{ position: 'relative', height: 8, margin: '5px 0', borderRadius: 4, background: UNIV_BAR }}>
          {c50 != null && c50 > -9 && c50 < 6 && <span style={{ position: 'absolute', left: `${univPos(c50)}%`, top: -3, width: 2, height: 14, background: '#f0c94d' }} />}
          <span style={{ position: 'absolute', left: `calc(${univPos(d)}% - 6px)`, top: -2, width: 12, height: 12, borderRadius: 6, background: '#fff', border: `3px solid ${r.b?.color || '#8b95a5'}`, boxSizing: 'border-box' }} />
        </div>
      )}
      <div style={small}>70%컷 <b>{fmt(r.pct70)}</b> · <span style={{ color: d != null && c50 != null ? '#d9b84a' : undefined }}>50%컷 {fmt(r.pct50)}</span></div>
      {d != null && r.fx && <div style={{ ...small, color: '#7fb2e5', whiteSpace: 'normal', wordBreak: 'keep-all' }}>대학 환산식({r.fx.txt})으로 비교</div>}
      {d != null && r.usedTxt && <div style={{ ...small, color: '#7fb2e5', whiteSpace: 'normal' }}>{r.pick ? '잘 본 영역' : '반영 영역'} {r.usedTxt}끼리 비교</div>}
    </div>
  );
}

// 실기/실적위주 전형은 실기 점수 비중이 커서 수능 백분위 차이로 판정하지 않는다(«실기 반영»으로만 표시)
export const isPractical = (r) => /실기|실적/.test(`${r.track || ''} ${r.type || ''}`);
export const bandOf = (diff) => (diff == null ? null : BANDS.find((b) => diff >= b.min));
const Cells = ({ b }) => (b ? (
  <span style={{ color: b.color, fontWeight: 700 }}>
    <span style={{ letterSpacing: 1 }}>{'■'.repeat(b.cells)}{'□'.repeat(5 - b.cells)}</span> {b.label}
  </span>
) : <span style={{ color: '#8b95a5' }}>판정 안 됨</span>);

// 2027 변경 표시: 빨강 = 이 학과 모집군이 바뀜, 주황 = 이 대학(또는 학과)에 2027 변경 사항 있음
// 2027 변경 펼친 내용(4년제·전문대 공용)
const ChangeDetail = ({ items, who, source }) => (
  <div style={{ position: 'sticky', left: 8, maxWidth: 'min(860px, calc(100vw - 380px))' }}>
    {items.map((it, j) => (
      <div key={j} style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 11.5, color: it.strong ? '#e05b7a' : '#e08a4b', fontWeight: 700 }}>{it.strong ? '이 학과 · ' : `${who} · `}{it.title.replace(/^\[|\]$/g, '')}</div>
        <div style={{ fontSize: 12.5, whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{it.text}</div>
      </div>
    ))}
    <div style={{ fontSize: 11, color: '#8b95a5' }}>{source}</div>
  </div>
);
const ChangeBadge = ({ ch, open, onClick }) => {
  if (!ch?.items?.length) return <span style={{ color: '#5b6474' }}>-</span>;
  const c = ch.move || ch.strong ? '#e05b7a' : '#e08a4b';
  return (
    <button type="button" onClick={onClick} title="누르면 2027 변경 내용을 펼칩니다"
      style={{ background: `${c}22`, color: c, border: `1px solid ${c}`, borderRadius: 10, padding: '1px 8px', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
      ⚠ {ch.move ? `군 이동 ${ch.move.from}→${ch.move.to}` : '2027 변경'} {open ? '▴' : '▾'}
    </button>
  );
};

// «🔍 왜?» 펼친 내용 — 한 줄 요약 + 유리/불리/참고. 넓은 표에서도 보이는 폭 안에서 줄바꿈
function StarBtn({ on, onClick }) {
  return (
    <button type="button" onClick={onClick} title={on ? '지원 후보에서 빼기' : '이 학과를 학생 지원 후보에 담기'}
      style={{ background: 'none', border: 0, cursor: 'pointer', fontSize: 17, lineHeight: 1, color: on ? '#f2c94c' : '#5b6678', padding: 0 }}>{on ? '★' : '☆'}</button>
  );
}

function WhyButton({ an, open, onClick }) {
  if (!an) return '-';
  return (
    <button type="button" onClick={onClick} title="누르면 이 학과가 왜 이 판정인지(유리·불리) 펼칩니다"
      style={{ background: 'transparent', border: '1px solid #3a4556', borderRadius: 10, padding: '1px 8px', fontSize: 11.5, cursor: 'pointer', color: 'inherit', whiteSpace: 'nowrap' }}>
      <span style={{ color: '#3fb27f' }}>▲{an.pros.length}</span> <span style={{ color: '#e05b7a' }}>▼{an.cons.length}</span> {open ? '▴' : '▾'}
    </button>
  );
}

function WhyDetail({ r, source }) {
  const a = r.an;
  const list = (items, c, icon) => items.map((x, i) => <div key={i} style={{ fontSize: 12.5, lineHeight: 1.6, color: c }}>{icon} {x}</div>);
  return (
    <div style={{ position: 'sticky', left: 8, maxWidth: 'min(900px, calc(100vw - 380px))' }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>{r.univ} {r.dept} — {a.summary}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
        <div><div style={{ fontSize: 11.5, color: '#3fb27f', fontWeight: 700 }}>유리한 점 {a.pros.length}</div>{a.pros.length ? list(a.pros, '#c9e8d6', '👍') : <div style={{ fontSize: 12, color: '#8b95a5' }}>없음</div>}</div>
        <div><div style={{ fontSize: 11.5, color: '#e05b7a', fontWeight: 700 }}>불리한 점 {a.cons.length}</div>{a.cons.length ? list(a.cons, '#f0c8d2', '⚠') : <div style={{ fontSize: 12, color: '#8b95a5' }}>없음</div>}</div>
      </div>
      {a.notes.length > 0 && <div style={{ marginTop: 6 }}>{list(a.notes, '#a9b3c1', 'ℹ')}</div>}
      <div style={{ fontSize: 11, color: '#8b95a5', marginTop: 6 }}>
        {source || <>근거: 어디가 2026 정시 입결 — «70%컷»은 최종 등록자 중 70% 위치 학생 한 명의 국어·수학·탐구·영어·한국사 성적과 평균백분위, 50%컷, 모집·경쟁률·충원 · 주요대는 유웨이 2027 자료집 반영비율·영어 점수·가산점·한국사. 판정 칸(■)은 평균백분위 차이로만 나눕니다.</>}
      </div>
    </div>
  );
}

// 판정 결과를 학생 기록(«정시 상담»)으로 남길 글 — 군별 구간 수 + 군마다 적정·소신·상향 후보 5개씩
function predictRecord({ student, exam, sc, mine, base, f }) {
  const groups = ['가', '나', '다'];
  const cnt = (g, bl) => base.filter((r) => r.group === g && r.b?.label === bl).length;
  const filt = [f.est && `설립 ${f.est}`, f.kind && `유형 ${{ main: '본교', branch: '분교·캠퍼스', edu: '교대' }[f.kind]}`, f.rg && REGION_GROUPS.find((g) => g.k === f.rg)?.label, f.region && `지역 ${f.region}`, f.q && `검색 «${f.q}»`, f.near && `내 점수 ±${f.near}`, f.chg && '2027 변경 필터'].filter(Boolean).join(', ');
  const lines = [
    `# 정시 4년제 합격 판정 — ${exam || '시험 이름 없음'} (${new Date().toLocaleDateString('ko-KR')})`, '',
    `- 학생: ${student.name}${student.school ? ` (${student.school})` : ''}`,
    `- 백분위: 국어 ${sc.kPct} · 수학 ${sc.mPct} · 탐구 평균 ${sc.tPct} → 국수탐 평균 **${fmt(mine, 2)}**`,
    filt ? `- 거른 조건: ${filt}` : '- 거른 조건: 없음', '',
    `| 군 | ${BANDS.map((b) => b.label).join(' | ')} |`, `|---|${BANDS.map(() => '---').join('|')}|`,
    ...groups.map((g) => `| ${g}군 | ${BANDS.map((b) => cnt(g, b.label)).join(' | ')} |`), '',
  ];
  for (const g of groups) {
    // 구간마다 5개씩 — 70%컷 순으로만 자르면 상향(컷 높은 학과)이 15개를 다 차지한다. 구간 안에서는 차이가 큰(가능성 높은) 순
    const pickList = ['적정', '소신', '상향'].flatMap((bl) => base.filter((r) => r.group === g && r.b?.label === bl).sort((x, y) => y.diff - x.diff).slice(0, 5));
    if (!pickList.length) continue;
    lines.push(`## ${g}군 후보 (적정·소신·상향 구간마다 가능성 높은 순 5개씩)`, '', '| 판정 | 대학 | 모집단위 | 전형 | 작년 70%컷 | 차이 | 비교한 영역 | 2027 변경 |', '|---|---|---|---|---|---|---|---|');
    for (const r of pickList) {
      const chg = r.ch?.items?.length ? (r.ch.move ? `군 이동 ${r.ch.move.from}→${r.ch.move.to}` : '있음') : '';
      lines.push(`| ${r.b.label} | ${r.univ} | ${r.dept} | ${r.type || ''} | ${fmt(r.pct70)} | ${r.diff > 0 ? '+' : ''}${fmt(r.diff)} | ${r.usedTxt || '국수탐'} | ${chg} |`);
    }
    lines.push('');
    // 학과마다 왜 이 판정인지(유리·불리) — 화면의 «🔍 왜?»와 같은 내용
    for (const r of pickList) {
      const a = r.an;
      if (!a) continue;
      lines.push(`- **${r.univ} ${r.dept}** (${r.b.label}) — ${a.summary}`);
      a.pros.forEach((x) => lines.push(`  - 👍 ${x}`));
      a.cons.forEach((x) => lines.push(`  - ⚠ ${x}`));
    }
    lines.push('');
  }
  lines.push('※ 학생 국수탐 백분위 평균(일부 영역만 반영한 학과는 그 영역 평균)과 작년(2026) 정시 70%컷의 차이로만 나눈 참고용입니다(안정 +3↑ · 적정 0~+3 · 소신 −3~0 · 상향 −6~−3). 대학 환산식·가산점·영어·한국사·올해 모집 변화 미반영.');
  return lines.join('\n');
}

export function UnivPredictTab({ sc, setSc, onAuthError, sections, student, exam, picks }) {
  const d = useIpgyeol(onAuthError);
  const [saveMsg, setSaveMsg] = useState('');
  const [f, setF] = useState({ group: '', region: '', q: '', band: '', near: '8', chg: '', est: '', kind: '', rg: '', lean: '', univs: [], field: '', mine: false });
  const [opened, setOpened] = useState(() => new Set());
  const [whyOpen, setWhyOpen] = useState(() => new Set());
  const rows = d.univ?.rows || [];
  // 판정 계산(군 이동·실기·차이·구간·«왜?»)은 makeUnivScorer 한 곳에서 — 담은 후보 다시 계산과 같은 값
  const U = useMemo(() => makeUnivScorer(sc, sections), [sc, sections]);
  const { ready, mine } = U;
  const regions = useMemo(() => [...new Set(rows.map((r) => r.region).filter(Boolean))].sort(), [rows]);
  const univNames = useMemo(() => [...new Set(rows.map((r) => r.univ))].sort(), [rows]);
  // base = 지역·검색어·점수 범위만 거른 목록(요약표가 센다), list = 거기에 군·구간까지 거른 목록
  const base = useMemo(() => {
    const near = num(f.near);
    return rows
      .map(U.base)
      .filter((r) => (!f.region || r.region === f.region)
        && (!f.rg || inRegionGroup(r.region, f.rg))
        && (!f.est || (f.est === '국공립' ? r.est !== '사립' : r.est === f.est))
        && (!f.kind || (f.kind === 'main' ? !isBranch(r) && !isEdu(r) : f.kind === 'branch' ? isBranch(r) : isEdu(r)))
        && (!f.chg || (f.chg === 'move' ? r.ch?.move : f.chg === 'none' ? !r.ch?.items?.length : r.ch?.items?.length))
        && matchQ(`${r.univ} ${r.dept} ${r.type}`, f.q)
        && (!f.univs.length || f.univs.includes(r.univ))
        && inField(r.dept, f.field)
        && (f.mine ? picks?.has(pickKey(r, 'univ')) : (!ready || near == null || (r.diff != null && Math.abs(r.diff) <= near) || ((r.noCut || r.needEng) && (!r.practical || r.noCut === 'priv') && (f.q || f.univs.length || f.kind === 'edu')))))
      .map(U.analyze)
      .filter((r) => !f.lean || (r.an && (f.lean === 'pro' ? r.an.pros.length > r.an.cons.length : r.an.cons.length === 0)))
      .sort((a, b) => (b.pct70 ?? -1) - (a.pct70 ?? -1));
  }, [rows, mine, f.region, f.q, f.near, f.chg, f.rg, f.est, f.kind, f.lean, f.univs, f.field, f.mine, picks?.items, ready, U]);
  const list = useMemo(() => base.filter((r) => (!f.group || r.group === f.group) && (!f.band || r.b?.label === f.band)), [base, f.group, f.band]);
  const chance = useMemo(() => {
    const m = new Map();
    for (const r of base) if (r.b) { const k = `${r.group}|${r.b.label}`; m.set(k, (m.get(k) || 0) + 1); }
    return m;
  }, [base]);
  if (d.loading) return <div style={box}>입결 자료를 불러오는 중…</div>;
  if (d.error) return <div style={box}><span style={{ color: '#e05b7a' }}>{d.error}</span></div>;
  if (!rows.length) return <Missing what="4년제 정시 입결(어디가)" />;
  const nPractical = rows.filter(isPractical).length;
  const noPct = rows.filter((r) => !isPractical(r) && r.pct70 == null).length;
  const counts = BANDS.map((b) => [b.label, list.filter((r) => r.b?.label === b.label).length]);
  return (
    <>
      <div style={box}>
        <b>수능 백분위 넣기</b> <span style={{ fontSize: 12, color: '#8b95a5' }}>— 성적표 백분위, 탐구는 2과목 평균 («대학별 반영 비교» 탭과 같은 값)</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'flex-end' }}>
          {[['kPct', '국어 백분위'], ['mPct', '수학 백분위'], ['tPct', '탐구 백분위(평균)']].map(([k, l]) => (
            <label key={k} style={{ fontSize: 12 }}>{l}<br /><input style={{ ...inp, width: 100 }} value={sc[k] || ''} onChange={(e) => setSc({ ...sc, [k]: e.target.value })} /></label>
          ))}
          <label style={{ fontSize: 12 }} title="영어까지 넣은 대학 환산식으로 비교하는 가천대·서경대 판정과 «왜?»에 씁니다. 국수탐 평균에는 들어가지 않습니다">영어 등급<br /><input style={{ ...inp, width: 70 }} inputMode="numeric" placeholder={U.scE.eng || '1~9'} value={sc.eng || ''} onChange={(e) => setSc({ ...sc, eng: e.target.value })} /></label>
          <div style={{ fontSize: 13, padding: '6px 4px' }}>국수탐 평균 <b style={{ fontSize: 16 }}>{mine == null ? '-' : fmt(mine, 2)}</b></div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <select style={inp} value={f.group} onChange={(e) => setF({ ...f, group: e.target.value })}><option value="">모든 군</option>{['가', '나', '다'].map((g) => <option key={g} value={g}>{g}군</option>)}</select>
          <select style={inp} value={f.est} onChange={(e) => setF({ ...f, est: e.target.value })}>
            <option value="">국공립·사립 모두</option><option>국공립</option><option>국립</option><option>공립</option><option>사립</option>
          </select>
          <select style={inp} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="">본교·분교·교대 모두</option><option value="main">본교(일반대)만</option><option value="branch">분교·제2캠퍼스만</option><option value="edu">교육대학교만</option>
          </select>
          <select style={inp} value={f.rg} onChange={(e) => setF({ ...f, rg: e.target.value, region: '' })}>
            <option value="">모든 권역</option>{REGION_GROUPS.map((g) => <option key={g.k} value={g.k}>{g.label}</option>)}
          </select>
          <select style={inp} value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}><option value="">{f.rg ? '권역 안 모든 시·도' : '모든 시·도'}</option>{regions.filter((r) => !f.rg || inRegionGroup(r, f.rg)).map((r) => <option key={r}>{r}</option>)}</select>
          {ready && (
            <select style={inp} value={f.lean} onChange={(e) => setF({ ...f, lean: e.target.value })}>
              <option value="">유리·불리 모두</option><option value="pro">유리한 점이 더 많은 학과</option><option value="nocon">불리한 점이 없는 학과</option>
            </select>
          )}
          <select style={inp} value={f.band} onChange={(e) => setF({ ...f, band: e.target.value })}><option value="">모든 구간</option>{BANDS.map((b) => <option key={b.label}>{b.label}</option>)}</select>
          {U.hasChanges && (
            <select style={inp} value={f.chg} onChange={(e) => setF({ ...f, chg: e.target.value })}>
              <option value="">2027 변경 모두</option><option value="any">⚠ 2027 변경 있는 학과만</option><option value="move">⚠ 군 이동 학과만</option><option value="none">변경 표시 없는 학과만</option>
            </select>
          )}
          <label style={{ fontSize: 12 }}>내 점수 ± <input style={{ ...inp, width: 50 }} value={f.near} onChange={(e) => setF({ ...f, near: e.target.value })} /> 안쪽만</label>
          <select style={inp} value={f.field} onChange={(e) => setF({ ...f, field: e.target.value })}>
            <option value="">모든 계열</option>{FIELDS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}
          </select>
          <input style={{ ...inp, width: 220 }} placeholder="학과·대학 찾기 (쉼표로 여러 개: 경영, 경제)" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <UnivChips all={univNames} value={f.univs} onChange={(univs) => setF({ ...f, univs })} />
          <label style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={f.mine} onChange={(e) => setF({ ...f, mine: e.target.checked })} /> ★ 담은 학과만{picks?.items?.length ? ` (${picks.items.length})` : ''}
          </label>
        </div>
        {ready && <div style={{ fontSize: 12.5, marginTop: 8 }}>{counts.map(([l, c]) => `${l} ${c}`).join(' · ')} <span style={{ color: '#8b95a5' }}>(지금 거른 {list.length}개 학과)</span></div>}
        <div style={note}>
          판정과 «내 위치» 막대는 «학생 국수탐 백분위 평균 − 작년(2026) 정시 70%컷» 차이로만 나눕니다(막대 다섯 칸 = 판정 다섯 구간, 컷이 일부 영역만의 평균인 학과는 학생도 같은 잣대로 비교하고 파란 글로 표시 — «잘 본 영역»은 골라서 반영하는 대학 — 작년 컷이 2026 방식의 평균이라 비교는 2026 방식으로 하고, 2027에 달라진 대학은 «2027» 칸과 «왜?»에 적었습니다, 노란 눈금 = 50%컷, 대학 환산점수 순위로 뽑은 학생의 백분위라 70%컷보다 낮은 학과도 있음): 안정 +3 이상 · 적정 0~+3 · 소신 −3~0 · 상향 −6~−3 · 어려움 −6 미만.
          «합격 가능성 %»는 작년(다개년 자료가 있으면 2024~2026) 최종 등록자 50%·70%컷 분포로 내 점수가 합격선보다 얼마나 위인지를 어림한 숫자입니다 — 모의지원(올해 지원자) 자료가 아니므로 참고로만 보세요. 2027 변경·군 이동 학과는 폭을 넓게 잡습니다. «모집(2026)»은 작년 인원이고 2027 학과별 인원은 모집요강에서 확인하세요.{' '}
          대학 환산식(표준점수·가중치)·가산점·영어·한국사·올해 모집인원 변화는 반영하지 않은 참고용입니다. 원서 전에는 «대학별 반영 비교»와 유웨이 진단을 같이 보세요.
          백분위 컷을 공개하지 않은 {noPct}개 학과는 판정에서 빠지고, 대학 이름으로 찾으면 대학이 공개한 다른 점수(등급·표준점수 등)와 함께 보입니다.
          {U.hasChanges
            ? <>«2027» 칸: 어디가 2027 전형평가기준에서 확인한 수능 반영방법 변경과 유웨이 2027 정시 자료집(«🔁 변경 사항» 탭)에 실린 변경을 붙였습니다. <b style={{ color: '#e05b7a' }}>⚠ 군 이동</b>은 이 학과 모집군이 바뀐 것으로, 군 필터·합격 가능성 표는 <b>2027 모집군</b> 기준입니다. <b style={{ color: '#e08a4b' }}>⚠ 2027 변경</b>은 그 대학(일부는 학과)의 반영 비율·영어 점수·반영 영역·수학/탐구 지정·학생부 반영 등이 바뀐 것으로, 작년 컷과 그대로 비교하기 어렵습니다. 가산점·영어 등급 점수처럼 작은 변경은 표시가 없을 수 있으니 원서 전에 모집요강을 확인하세요. 올해 신설 학과는 작년 결과가 없어 목록에 없습니다.{' '}</>
            : null}
          실기/실적위주 전형 {nPractical}개 학과는 실기 점수 비중이 커서 판정하지 않고 «실기 반영»으로만 표시합니다(«내 점수 ±» 칸을 비우면 목록에 보입니다). 출처: {d.univ.source}
        </div>
      </div>
      {ready && student && (
        <div style={{ ...box, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn" style={{ fontWeight: 700 }} onClick={async () => {
            try {
              const r = await fetch(`${API_BASE}/api/board/students/${student.id}/records`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('ef_token')}` },
                body: JSON.stringify({ type: '정시 상담', title: `4년제 합격 판정 — ${exam || ''}`.trim(), content: predictRecord({ student, exam, sc, mine, base, f }) }),
              });
              const j = await r.json(); if (!j.success) throw new Error(j.message || '저장 실패');
              setSaveMsg(`${student.name} 학생 기록에 «정시 상담»으로 저장했습니다 (학생 관리 보드에서 보임).`);
            } catch (e) { setSaveMsg(e.message); }
          }}>📝 {student.name} 판정 결과를 학생 기록에 저장</button>
          <span style={{ fontSize: 12, color: '#8b95a5' }}>{saveMsg || '군별 구간 수와 군마다 적정·소신·상향 후보 5개씩(지금 거른 조건 그대로)을 기록으로 남깁니다.'}</span>
        </div>
      )}
      {ready && (
        <ChanceTable title={`합격 가능성 표 — 국수탐 평균 ${fmt(mine, 2)} 기준`} bands={BANDS}
          rowsDef={[{ key: '가', label: '가군' }, { key: '나', label: '나군' }, { key: '다', label: '다군' }]}
          count={(g, bl) => chance.get(`${g}|${bl}`) || 0}
          sel={{ row: f.group, band: f.band }} onPick={({ row, band }) => setF({ ...f, group: row, band })} />
      )}
      <div style={box}>
        <div style={{ overflow: 'auto', maxHeight: 640 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['담기', '대학', '모집단위', '군', '판정', '합격 가능성', '내 위치', '왜?', '2027', '반영비율 보정', '설립', '전형', '모집(2026)', '경쟁률', '충원', '환산 70%컷'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{list.slice(0, 500).map((r, i) => {
              const key = `${r.unvCd}|${r.group2026}|${r.type}|${r.dept}`;
              const open = opened.has(key);
              const toggle = () => setOpened((o) => { const n = new Set(o); if (n.has(key)) n.delete(key); else n.add(key); return n; });
              const why = whyOpen.has(key);
              const toggleWhy = () => setWhyOpen((o) => { const n = new Set(o); if (n.has(key)) n.delete(key); else n.add(key); return n; });
              return (
                <Fragment key={key + i}>
                  <tr>
                    <td style={td}><StarBtn on={picks?.has(pickKey(r, 'univ'))} onClick={() => picks?.toggle(r, 'univ')} /></td>
                    <td style={{ ...td, whiteSpace: 'normal', minWidth: 100, maxWidth: 170, wordBreak: 'keep-all' }}>{r.univ}</td><td style={{ ...td, fontWeight: 700, whiteSpace: 'normal', minWidth: 130, wordBreak: 'keep-all', overflowWrap: 'anywhere' }}>{r.dept}</td>
                    <td style={td}>{r.group || '-'}{r.group2026 && r.group2026 !== r.group && <span style={{ color: '#e05b7a', fontSize: 11 }}> (작년 {r.group2026})</span>}</td>
                    <td style={td}>{r.practical ? <span style={{ color: '#8b95a5', fontWeight: 700 }} title="실기 점수 비중이 커서 수능 백분위만으로 판정하지 않습니다">🎨 실기 반영</span> : r.noCut ? <span style={{ color: '#8b95a5', fontWeight: 700 }}>{r.noCut === 'priv' ? '판정 안 됨' : '자료 없음'}</span> : ready ? <Cells b={r.b} /> : '-'}</td>
                    <td style={td}><ProbCell p={r.prob} /></td>
                    <td style={td}><UnivPosBar r={r} /></td>
                    <td style={td}><WhyButton an={r.an} open={why} onClick={toggleWhy} /></td>
                    <td style={td}><ChangeBadge ch={r.ch} open={open} onClick={toggle} /></td>
                    <td style={{ ...td, color: r.an?.adj > 0 ? '#3fb27f' : r.an?.adj < 0 ? '#e05b7a' : undefined }} title="유웨이 자료집 반영비율로 가중한 백분위 − 국수탐 평균(주요대만)">{r.an?.adj == null ? '-' : `${r.an.adj > 0 ? '+' : ''}${fmt(r.an.adj)}`}</td>
                    <td style={td}>{r.est}</td>
                    <td style={{ ...td, whiteSpace: 'normal', minWidth: 90, wordBreak: 'keep-all' }}>{r.type || '-'}</td><td style={td} title={r.hist ? Object.entries(r.hist).map(([y, h]) => `${y} ${h.recruit ?? '-'}명`).join(' · ') : '2027 학과별 모집인원은 아직 자료가 없어 2026 인원입니다 — 원서 전 2027 모집요강 확인'}>{fmt(r.recruit, 0)}</td><td style={td}>{fmt(r.rate, 2)}</td><td style={td}>{fmt(r.fill, 0)}</td>
                    <td style={td}>{fmt(r.conv70)}</td>
                  </tr>
                  {why && r.an && (
                    <tr><td colSpan={16} style={{ ...td, whiteSpace: 'normal', background: '#161d26' }}>
                      <WhyDetail r={r} />
                    </td></tr>
                  )}
                  {open && (
                    <tr><td colSpan={16} style={{ ...td, whiteSpace: 'normal', background: '#1a2029' }}>
                      {/* 목록 표가 옆으로 넓어도 펼친 글은 보이는 폭 안에서 줄바꿈되도록 왼쪽에 붙여 둔다 */}
                      <ChangeDetail items={r.ch.items} who={r.univ} source={[r.ref27?.st === 'chg' && '어디가 2027학년도 전형평가기준', r.ch.items.length > (r.ref27?.st === 'chg' ? 1 : 0) && '유웨이 2027학년도 정시 지원전략 자료집(실채점, 자세한 표는 «🔁 변경 사항» 탭)'].filter(Boolean).join(' · ').replace(/^/, '출처: ')} />
                    </td></tr>
                  )}
                </Fragment>
              );
            })}</tbody>
          </table>
          {list.length > 500 && <div style={note}>앞의 500개만 보여 줍니다. 군·지역·검색어로 좁혀 주세요.</div>}
        </div>
      </div>
    </>
  );
}

// 전문대: 내 성적이 작년 합격자 평균·최저 안쪽인지 — 계산은 collegeJudge.js
// 내 위치 막대: 최저 밖 | 최저 안 | 평균 안 세 구간 위에 내 성적을 점으로 찍고, 최저와의 차이를 글로 붙인다
function PosBar({ r }) {
  const n = r.n, u = n.pct ? '' : '등급';
  const pos = r.hold ? null : collegePos(r.my, n);
  const nums = `평균 ${fmt(n.avg)} · 최저 ${fmt(n.min)}`;
  const unit = n.est ? '점수(추정)' : r.unit;
  const small = { fontSize: 11, color: '#8b95a5' };
  if (n.avg == null && n.min == null) return <span style={small}>{r.similar ? <>참고: 작년 비슷한 학과 {r.similar.basis}<br />평균 {fmt(r.similar.avg)} · 최저 {fmt(r.similar.min || null)} ({r.similar.unit})</> : '공개한 성적 없음'}</span>;
  return (
    <div style={{ width: 210 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
        <span>{r.my != null && !r.hold ? <>나 <b>{fmt(r.my)}{u}</b></> : <span style={small}>{r.hold ? '비교 안 함' : '내 성적 없음'}</span>}</span>
        {r.lead && <b style={{ color: r.lead.v >= 0 ? '#3fb27f' : '#e05b7a' }}>{r.lead.of}{r.lead.v === 0 ? (r.lead.of === '최저' ? '와' : '과') + ' 거의 같음' : `보다 ${r.lead.v > 0 ? '+' : '−'}${fmt(Math.abs(r.lead.v))}${r.lead.unit}`}</b>}
      </div>
      {pos != null && (
        <div role="img" aria-label={`${r.b?.label || ''}, ${nums}`} title="왼쪽부터 최저 밖 · 최저 안 · 평균 안" style={{ position: 'relative', height: 8, margin: '5px 0', borderRadius: 4, background: 'linear-gradient(90deg, #e05b7a66 0 33%, #0f141b 33% 33.6%, #7cc46b77 33.6% 66.6%, #0f141b 66.6% 67.2%, #3fb27fcc 67.2%)' }}>
          <span style={{ position: 'absolute', left: `calc(${pos}% - 6px)`, top: -2, width: 12, height: 12, borderRadius: 6, background: '#fff', border: `3px solid ${r.b?.color || '#8b95a5'}`, boxSizing: 'border-box' }} />
        </div>
      )}
      <div style={small} title={n.est ? '대학이 단위를 적지 않은 숫자 — 반영 영역 백분위 평균으로 보고 비교한 추정입니다' : undefined}>{nums} <span style={{ color: n.est ? '#d4a640' : '#8b95a5' }}>({unit})</span></div>
    </div>
  );
}
// 목록에서 빠진(판정 못 한) 이유
const unjudged = (r) => (r.b ? null : r.hold ? { soft: '실기·면접 비중 큼', none: '작년 결과 없음', new: '올해 새 학과', bad: '공개 숫자 이상' }[r.hold.kind] : r.my == null ? `${r.basis} 성적 미입력` : '최저 미공개');
// 작년 결과가 없는 줄은 원본의 기준 칸이 비어 «학생부»로 잡히므로 2027 반영 요소로 수능·학생부를 본다
const basisOk = (r, basis) => !basis || (['none', 'new'].includes(r.hold?.kind) && r.m27?.w ? !!r.m27.w[basis === '수능' ? 'exam' : 'record'] : r.basis === basis);
// 전문대 «수능 평균 등급» 자동 계산 — 저장된 과목 등급(성적표), 없으면 2027 등급컷으로 구한 등급.
// 전문대는 대학마다 국·수·영·탐 가운데 몇 개를 보는지 달라 셋 다 보여 주고, 칸이 비면 «상위 2개 평균»을 기본으로 쓴다(선생님이 모집요강에 맞춰 바꿈).
export function collegeSuneungGrades(sc, sections) {
  const sec = (id) => sections?.find((s) => s.id === id);
  const viaCut = (id, v) => { const s = sec(id), n = num(v); return s && n != null ? locate(s, n)?.grade ?? null : null; };
  const gr = (saved, id, raw) => num(saved) ?? viaCut(id, raw);
  const inq = [gr(sc.inq1Grade, sc.inq1, sc.inq1Score), gr(sc.inq2Grade, sc.inq2, sc.inq2Score)].filter((x) => x != null);
  const parts = [
    ['국어', gr(sc.korGrade, 'cut-korean', sc.kor)],
    ['수학', gr(sc.mathGrade, 'cut-math', sc.math)],
    ['영어', gr(sc.eng, 'cut-english', sc.engRaw)],
    // 탐구는 전문대 대부분 1과목(더 좋은 과목)만 본다
    ['탐구', inq.length ? Math.min(...inq) : null],
  ].filter(([, v]) => v != null);
  const his = gr(sc.hisGrade, 'cut-history', sc.hisRaw);
  const best = (xs) => { const v = xs.filter((x) => x != null && x > 0); return v.length ? Math.max(...v) : null; };
  // 백분위: 성적표 값이 우선, 없는 과목(영어는 늘)은 등급을 그 등급 한가운데 백분위로 어림
  const gOf = Object.fromEntries(parts);
  const pctParts = [['국어', num(sc.kPct)], ['수학', num(sc.mPct)], ['영어', null], ['탐구', best([num(sc.inq1Pct), num(sc.inq2Pct)]) ?? num(sc.tPct)]]
    .map(([k, v]) => (v != null && v > 0 ? [k, v, false] : [k, gradeToPct(gOf[k]), true])).filter(([, v]) => v != null);
  const mean = (xs) => (xs.length ? Math.round((xs.reduce((t, x) => t + x, 0) / xs.length) * 10) / 10 : null);
  const ps = pctParts.map(([, v]) => v).sort((a, b) => b - a);
  const pct = { parts: pctParts, all: mean(ps), top3: ps.length >= 3 ? mean(ps.slice(0, 3)) : null, top2: ps.length >= 2 ? mean(ps.slice(0, 2)) : null };
  if (!parts.length) return { parts, his, all: null, top3: null, top2: null, pct };
  const sorted = parts.map(([, v]) => v).sort((a, b) => a - b);
  const avg = (xs) => (xs.length ? Math.round((xs.reduce((t, x) => t + x, 0) / xs.length) * 100) / 100 : null);
  return { parts, his, all: avg(sorted), top3: sorted.length >= 3 ? avg(sorted.slice(0, 3)) : null, top2: sorted.length >= 2 ? avg(sorted.slice(0, 2)) : null, pct };
}

export function CollegeTab({ sc, setSc, onAuthError, picks, sections }) {
  const d = useIpgyeol(onAuthError);
  const [f, setF] = useState({ region: '', q: '', basis: '', show: 'in', dayNight: '', band: '', chg: '', est: '', rg: '', years: '', how: '', lean: '', univs: [], field: '', mine: false });
  const [opened, setOpened] = useState(() => new Set());
  const [whyOpen, setWhyOpen] = useState(() => new Set());
  const rows = d.college?.rows || [];
  const C = useMemo(() => makeCollegeScorer(sc, sections), [sc, sections]);
  const { auto, autoSn, mySn, myHs, autoPct, myPct } = C;
  const regions = useMemo(() => [...new Set(rows.map((r) => r.region).filter(Boolean))].sort(), [rows]);
  const univNames = useMemo(() => [...new Set(rows.map((r) => r.univ))].sort(), [rows]);
  // base = 지역·주야·검색어만 거른 목록(요약표가 센다), list = 거기에 기준·보기 범위·표에서 고른 구간까지 거른 목록
  const base = useMemo(() => rows
    .map(C.full)
    .filter((r) => (!f.region || r.region === f.region) && (!f.dayNight || r.dayNight === f.dayNight) && matchQ(`${r.univ} ${r.dept}`, f.q)
      && (!f.univs.length || f.univs.includes(r.univ)) && inField(r.dept, f.field) && (!f.mine || picks?.has(pickKey(r, 'college')))
      && (!f.chg || (f.chg === 'strong' ? r.ch?.strong : f.chg === 'none' ? !r.ch : r.ch))
      && (!f.rg || inRegionGroup(r.region, f.rg))
      && (!f.est || (f.est === '국공립' ? r.est !== '사립' : r.est === f.est))
      && (!f.years || String(r.m27?.years || '') === f.years)
      && (!f.how || (() => { const w = r.m27?.w; if (!w) return false; const soft = (w.interview || 0) + (w.practical || 0);
        return f.how === 'gradeOnly' ? soft === 0 : f.how === 'interview' ? !!w.interview : !!w.practical; })())
      && (!f.lean || (f.lean === 'pro' ? r.an.pros.length > r.an.cons.length : r.an.cons.length === 0)))
    .sort((a, b) => (a.b?.order ?? 9) - (b.b?.order ?? 9) || (b.prob ?? -1) - (a.prob ?? -1) || a.univ.localeCompare(b.univ, 'ko')), [rows, C, f.region, f.dayNight, f.q, f.chg, f.rg, f.est, f.years, f.how, f.lean, f.univs, f.field, f.mine, picks?.items]);
  const list = useMemo(() => base.filter((r) => basisOk(r, f.basis)
    && (f.show === 'un' ? !r.b : f.band ? r.b?.label === f.band && (r.basis !== '수능' || r.n.pct === (f.scale === 'pct')) : (f.mine || f.show === 'all' || r.only27 || (r.b && r.b.order <= (f.show === 'near' ? 2 : 1))))), [base, f.basis, f.scale, f.band, f.show]);
  const missed = useMemo(() => {
    const m = new Map(); let n = 0;
    for (const r of base) if (basisOk(r, f.basis) && !r.b) { const k = unjudged(r); m.set(k, (m.get(k) || 0) + 1); n++; }
    return { n, why: [...m.entries()].sort((a, b) => b[1] - a[1]) };
  }, [base, f.basis]);
  const chance = useMemo(() => {
    const m = new Map();
    for (const r of base) if (r.b) { const k = `${r.basis === '수능' && r.n.pct ? '수능백분위' : r.basis}|${r.b.label}`; m.set(k, (m.get(k) || 0) + 1); }
    return m;
  }, [base]);
  if (d.loading) return <div style={box}>입결 자료를 불러오는 중…</div>;
  if (d.error) return <div style={box}><span style={{ color: '#e05b7a' }}>{d.error}</span></div>;
  if (!rows.length) return <Missing what="전문대 정시 입결(전문대학포털)" />;
  const univCount = new Set(list.map((r) => r.univ)).size;
  const n27 = f.show === 'un' ? [] : list.filter((r) => r.only27);
  const hasChg = rows.some((r) => r.chg2027?.length);
  return (
    <>
      <div style={box}>
        <b>학생 성적 넣기</b> <span style={{ fontSize: 12, color: '#8b95a5' }}>— 대학이 작년 결과를 등급으로 냈으면 등급끼리, 백분위·점수로 냈으면 백분위끼리 비교합니다</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <label style={{ fontSize: 12 }}>수능 평균 등급<br /><input style={{ ...inp, width: 100 }} placeholder={autoSn != null ? `자동 ${autoSn}` : '예: 8.5'} value={sc.cgSn || ''} onChange={(e) => setSc({ ...sc, cgSn: e.target.value })} /></label>
          <label style={{ fontSize: 12 }}>수능 평균 백분위<br /><input style={{ ...inp, width: 100 }} placeholder={autoPct != null ? `자동 ${autoPct}` : '예: 65'} value={sc.cgPct || ''} onChange={(e) => setSc({ ...sc, cgPct: e.target.value })} /></label>
          <label style={{ fontSize: 12 }}>학생부 평균 등급<br /><input style={{ ...inp, width: 100 }} placeholder="예: 7.8" value={sc.cgHs || ''} onChange={(e) => setSc({ ...sc, cgHs: e.target.value })} /></label>
        </div>
        {auto.parts.length > 0 && (
          <div style={{ fontSize: 12, color: '#8b95a5', marginTop: 8, lineHeight: 1.7 }}>
            저장된 성적의 등급: {auto.parts.map(([k, v]) => `${k} ${v}`).join(' · ')}{auto.his != null ? ` · 한국사 ${auto.his}(전문대는 대부분 반영 안 함)` : ''}
            <br />비교용 백분위: {auto.pct.parts.map(([k, v, g]) => `${k} ${v}${g ? '(등급 환산)' : ''}`).join(' · ')}
            <br />반영 영역 수 고르기 {[['상위 2개', auto.top2, auto.pct.top2], ['상위 3개', auto.top3, auto.pct.top3], [`${auto.parts.map(([k]) => k[0]).join('')} 전체`, auto.all, auto.pct.all]].filter(([, v]) => v != null).map(([l, v, p]) => (
              <button key={l} className="btn" style={{ padding: '1px 7px', marginLeft: 4, fontSize: 11.5 }} onClick={() => setSc({ ...sc, cgSn: String(v), cgPct: p != null ? String(p) : '' })}>{l} — {v}등급 · 백분위 {p ?? '-'}</button>
            ))}
            <br />지금 비교하는 값: {mySn ?? '-'}등급{sc.cgSn ? '(직접)' : '(자동)'} · 백분위 {myPct ?? '-'}{sc.cgPct ? '(직접)' : '(자동)'} — 자동은 상위 2개 영역 평균, 탐구는 좋은 1과목입니다. 대학마다 반영 영역 수와 영어 환산표가 다르니 모집요강에 맞춰 골라 주세요.
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <select style={inp} value={f.show} onChange={(e) => setF({ ...f, show: e.target.value, band: '' })}>
            <option value="in">최저 안쪽만</option><option value="near">최저 +0.5 근처까지</option><option value="all">전부</option><option value="un">판정 못 한 학과만</option>
          </select>
          <select style={inp} value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value, band: '', scale: '' })}><option value="">수능·학생부 모두</option><option>수능</option><option>학생부</option></select>
          <select style={inp} value={f.est} onChange={(e) => setF({ ...f, est: e.target.value })}>
            <option value="">공립·사립 모두</option><option value="공립">공립(도립)</option><option>사립</option>
          </select>
          <select style={inp} value={f.rg} onChange={(e) => setF({ ...f, rg: e.target.value, region: '' })}>
            <option value="">모든 권역</option>{REGION_GROUPS.map((g) => <option key={g.k} value={g.k}>{g.label}</option>)}
          </select>
          <select style={inp} value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}><option value="">{f.rg ? '권역 안 모든 시·도' : '모든 시·도'}</option>{regions.filter((r) => !f.rg || inRegionGroup(r, f.rg)).map((r) => <option key={r}>{r}</option>)}</select>
          <select style={inp} value={f.years} onChange={(e) => setF({ ...f, years: e.target.value })}>
            <option value="">수업연한 모두</option><option value="2">2년제</option><option value="3">3년제</option><option value="4">4년제(학사)</option>
          </select>
          <select style={inp} value={f.how} onChange={(e) => setF({ ...f, how: e.target.value })}>
            <option value="">2027 반영 요소 모두</option><option value="gradeOnly">면접·실기 없는 학과만</option><option value="interview">면접 있는 학과만</option><option value="practical">실기 있는 학과만</option>
          </select>
          <select style={inp} value={f.lean} onChange={(e) => setF({ ...f, lean: e.target.value })}>
            <option value="">유리·불리 모두</option><option value="pro">유리한 점이 더 많은 학과</option><option value="nocon">불리한 점이 없는 학과</option>
          </select>
          <select style={inp} value={f.dayNight} onChange={(e) => setF({ ...f, dayNight: e.target.value })}><option value="">주·야간 모두</option><option>주간</option><option>야간</option></select>
          {hasChg && (
            <select style={inp} value={f.chg} onChange={(e) => setF({ ...f, chg: e.target.value })}>
              <option value="">2027 변경 모두</option><option value="any">⚠ 2027 변경 있는 학과만</option><option value="strong">⚠ 반영 방법·모집 자체가 바뀐 학과만</option><option value="none">변경 표시 없는 학과만</option>
            </select>
          )}
          <select style={inp} value={f.field} onChange={(e) => setF({ ...f, field: e.target.value })}>
            <option value="">모든 계열</option>{FIELDS.map((x) => <option key={x.k} value={x.k}>{x.label}</option>)}
          </select>
          <input style={{ ...inp, width: 220 }} placeholder="학과·대학 찾기 (쉼표로 여러 개: 경영, 경제)" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <UnivChips all={univNames} value={f.univs} onChange={(univs) => setF({ ...f, univs })} />
          <label style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <input type="checkbox" checked={f.mine} onChange={(e) => setF({ ...f, mine: e.target.checked })} /> ★ 담은 학과만{picks?.items?.length ? ` (${picks.items.length})` : ''}
          </label>
        </div>
        <div style={{ fontSize: 12.5, marginTop: 8 }}>{list.length}개 학과 · {univCount}개 대학{n27.length > 0 && <span style={{ color: '#d4a640' }}> (이 가운데 {n27.length}개는 작년 결과가 없어 목록 맨 아래{n27.some((r) => r.newDept) ? ` — 올해 새 학과 ${n27.filter((r) => r.newDept).length}개 포함` : ''})</span>}{f.band && <span style={{ color: '#8b95a5' }}> (표에서 고른 «{f.basis} {f.band}»만)</span>}</div>
        {missed.n > 0 && (
          <div style={{ fontSize: 12.5, marginTop: 6 }}>
            <button type="button" className="btn" style={{ fontSize: 12, padding: '3px 10px' }} onClick={() => setF({ ...f, band: '', show: f.show === 'un' ? 'in' : 'un' })}>{f.show === 'un' ? '← 판정한 학과로 돌아가기' : `판정 못 한 학과 ${missed.n}개 보기`}</button>
            <span style={{ color: '#8b95a5', marginLeft: 8 }}>{missed.why.map(([k, c]) => `${k} ${c}`).join(' · ')}</span>
          </div>
        )}
        <div style={note}>
          «평균 안» = 내 성적이 작년 정시 합격자 평균보다 좋음 · «최저 안» = 합격자 최저 안쪽 · «최저 근처» = 최저보다 0.5등급(백분위 5) 이내로 낮음.
          <b style={{ color: '#d4a640' }}>점수(추정)</b>는 대학이 단위를 적지 않은 숫자로, 100점 만점 백분위 평균으로 보고 비교했습니다. 실기·면접·서류·기타가 40% 이상인 학과는 성적만으로 판정하지 않고, 30% 이상이면 합격 가능성을 내지 않습니다.
          합격 가능성은 작년 합격자 분포로 어림한 참고 구간이며 올해 지원자 자료가 아닙니다. 수능·학생부 구분과 숫자는 전문대학포털에 대학이 올린 그대로이고,
          대학마다 반영 영역 수(상위 2~3개 영역 등)가 달라 모집요강으로 꼭 확인하세요.
          {hasChg && <> «2027» 칸: 전문대학포털 «대학별 전형방법»의 2026·2027 정시를 학과·전형별로 비교했습니다. <b style={{ color: '#e05b7a' }}>빨강</b>은 이 학과의 반영비율(학생부·수능 비중)이 바뀌었거나 올해 이 전형으로 정시 모집을 하지 않는 경우로, 작년 등급과 그대로 비교하면 안 됩니다. <b style={{ color: '#e08a4b' }}>주황</b>은 정시 모집인원·학과 이름 변경입니다. 수시 이월 인원은 들어 있지 않습니다.</>} 출처: {d.college.source} (한국전문대학교육협의회 저작물 · 패스파인더 내부 상담용)
        </div>
      </div>
      {(mySn != null || myPct != null || myHs != null) && (
        <ChanceTable title="합격 가능성 표 — 작년 정시 합격자 성적과 비교" bands={COLLEGE_BANDS}
          rowsDef={[myPct != null && { key: '수능백분위', label: `수능 · 백분위·점수 공개 (내 ${fmt(myPct)})` }, mySn != null && { key: '수능', label: `수능 · 등급 공개 (내 ${fmt(mySn)}등급)` }, myHs != null && { key: '학생부', label: `학생부 기준 (내 ${fmt(myHs)}등급)` }].filter(Boolean)}
          count={(k, bl) => chance.get(`${k}|${bl}`) || 0}
          sel={{ row: f.band ? (f.basis === '수능' && f.scale === 'pct' ? '수능백분위' : f.basis) : '', band: f.band }}
          onPick={({ row, band }) => setF({ ...f, basis: row === '수능백분위' ? '수능' : row, scale: row === '수능백분위' ? 'pct' : '', band, show: f.show === 'un' ? 'in' : f.show })} />
      )}
      <div style={box}>
        <div style={{ overflow: 'auto', maxHeight: 640 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['담기', '대학', '학과', '판정', '합격 가능성', '내 위치', '왜?', '2027', '설립', '지역', '주/야', '전형', '기준', '2027 정시 계획', '경쟁률'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{list.slice(0, 600).map((r, i) => {
              const key = `${r.univ}|${r.dept}|${r.type}|${r.dayNight}|${i}`;
              const open = opened.has(key);
              const toggle = () => setOpened((o) => { const n = new Set(o); if (n.has(key)) n.delete(key); else n.add(key); return n; });
              const why = whyOpen.has(key);
              const toggleWhy = () => setWhyOpen((o) => { const n = new Set(o); if (n.has(key)) n.delete(key); else n.add(key); return n; });
              return (
                <Fragment key={key}>
                  <tr>
                    <td style={td}><StarBtn on={picks?.has(pickKey(r, 'college'))} onClick={() => picks?.toggle(r, 'college')} /></td>
                    <td style={{ ...td, whiteSpace: 'normal', minWidth: 110, maxWidth: 170, wordBreak: 'keep-all' }}>{r.univ}</td><td style={{ ...td, fontWeight: 700, whiteSpace: 'normal', minWidth: 130, wordBreak: 'keep-all', overflowWrap: 'anywhere' }}>{r.dept}</td>
                    <td style={td}>{r.b ? <b style={{ color: r.b.color }}>{r.b.label}</b> : <span style={{ color: r.hold?.kind === 'soft' ? '#d4a640' : '#8b95a5', whiteSpace: 'normal', display: 'inline-block', minWidth: 90 }} title={r.hold?.why}>{r.hold ? r.hold.label : unjudged(r)}{r.hold?.kind === 'soft' && <><br /><span style={{ fontSize: 11 }}>성적만으로 판단 불가</span></>}{r.similar && <><br /><span style={{ fontSize: 11 }}>작년 «{r.similar.dept}»?</span></>}</span>}</td>
                    <td style={td}>{r.prob != null && r.quota27 === 0 ? <span title="2027 정시 계획 인원이 0명 — 수시에서 이월된 자리가 생길 때의 가능성"><span style={{ fontSize: 11, color: '#8b95a5' }}>이월 시 </span><ProbCell p={r.prob} /></span> : <ProbCell p={r.prob} />}</td>
                    <td style={td}><PosBar r={r} /></td>
                    <td style={td}><WhyButton an={r.an} open={why} onClick={toggleWhy} /></td>
                    <td style={td}><ChangeBadge ch={r.ch} open={open} onClick={toggle} /></td>
                    <td style={td}>{r.est}</td>
                    <td style={td}>{r.region}</td><td style={td}>{r.dayNight}</td>
                    <td style={{ ...td, whiteSpace: 'normal', minWidth: 80, wordBreak: 'keep-all' }}>{r.type}</td><td style={td}>{r.basis}</td><td style={td} title={`2027 대학별 전형방법에 적힌 이 학과·전형 정시 인원(${r.dayNight || '주간'}). 실제 정시 인원은 수시 미충원 이월만큼 늘어납니다.${r.quota != null ? ` 학과 입학정원 ${r.quota}명.` : ''}`}>{r.quota27 != null ? (r.quota27 ? `${r.quota27}명` : <span style={{ color: '#e08a4b' }}>0명(이월만)</span>) : <span style={{ color: '#8b95a5' }}>자료 없음</span>}{r.quota != null && <span style={{ color: '#8b95a5', fontSize: 11 }}> / 정원 {r.quota}</span>}</td><td style={td}>{fmt(r.rate, 2)}</td>
                  </tr>
                  {why && (
                    <tr><td colSpan={15} style={{ ...td, whiteSpace: 'normal', background: '#161d26' }}>
                      <WhyDetail r={r} source="근거: 전문대학포털(한국전문대학교육협의회) 2026 정시 결과(합격자 평균·최저 등급, 모집, 경쟁률) · 2027 대학별 전형방법(반영비율·수업연한). 판정 칸은 성적 비교로만 나눕니다." />
                    </td></tr>
                  )}
                  {open && (
                    <tr><td colSpan={15} style={{ ...td, whiteSpace: 'normal', background: '#1a2029' }}>
                      <ChangeDetail items={r.ch.items} who={r.univ} source="출처: 전문대학포털(한국전문대학교육협의회) procollege.kr 대학별 전형방법 2026·2027학년도 정시모집 비교" />
                    </td></tr>
                  )}
                </Fragment>
              );
            })}</tbody>
          </table>
          {list.length > 600 && <div style={note}>앞의 600개만 보여 줍니다. 지역·검색어로 좁혀 주세요.</div>}
        </div>
      </div>
    </>
  );
}
