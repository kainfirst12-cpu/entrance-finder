// 🎯 4년제 합격 판정 — 필터용 분류(설립·대학 유형·권역)와 학과별 «왜 이 판정인지» 유불리 분석.
// 근거 자료
//  · 어디가 2026 정시 입결: 평균백분위 50%·70%컷, 영역별 70%컷(row.c70: 국어 k·수학 m·탐구1/2 사탐 s·과탐 g·직탐 j·한국사 h·영어 e 등급), 모집·경쟁률·충원
//  · 유웨이 2027 자료집(주요대): 반영비율(reflect)·영어 등급 점수(english-grade)·수학/탐구 가산(math-sci-bonus)·한국사(history-grade)
// 숫자는 자료에 있는 값만 쓴다. 자료가 없는 항목은 말하지 않는다(추측으로 채우지 않음).

const n = (v) => { const m = String(v ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const r1 = (x) => Math.round(x * 10) / 10;
const sign = (x) => `${x > 0 ? '+' : ''}${r1(x)}`;

// ── 설립 구분 ── 어디가 대학 코드가 국립(0000001~0000039) → 공립(서울시립대 0000040) → 사립 순으로 매겨져 있다.
// 그 밖의 국립: 교육대학교, 이름에 «국립», 인천대(국립대학법인)·한국교원대.
export function estType(r) {
  const name = r.univ || '';
  if (/서울시립대|도립/.test(name)) return '공립';
  const code = Number(r.unvCd);
  if ((code && code <= 39) || /교육대학교/.test(name) || /국립/.test(name) || /^(인천대학교|한국교원대학교)/.test(name)) return '국립';
  return '사립';
}
export const isBranch = (r) => /\[(분교|제\d캠퍼스)\]|\((세종|글로컬|WISE|미래|ERICA)\)/.test(r.univ || '');
export const isEdu = (r) => /교육대학교|한국교원대/.test(r.univ || '');

export const REGION_GROUPS = [
  { k: 'seoul', label: '서울', has: ['서울'] },
  { k: 'capital', label: '수도권(서울·경기·인천)', has: ['서울', '경기', '인천'] },
  { k: 'noncapital', label: '비수도권', not: ['서울', '경기', '인천'] },
  { k: 'chung', label: '충청권(대전·세종·충남·충북)', has: ['대전', '세종', '충남', '충북'] },
  { k: 'yeong', label: '영남권(부산·대구·울산·경남·경북)', has: ['부산', '대구', '울산', '경남', '경북'] },
  { k: 'honam', label: '호남권(광주·전남·전북)', has: ['광주', '전남', '전북'] },
  { k: 'gangjeju', label: '강원·제주', has: ['강원', '제주'] },
];
export function inRegionGroup(region, key) {
  const g = REGION_GROUPS.find((x) => x.k === key);
  if (!g) return true;
  return g.has ? g.has.includes(region) : !g.not.includes(region);
}

// ── 학생 탐구 유형 ── 과목 이름(또는 등급컷 표 id)으로 사탐/과탐/직탐
export function inqKind(nameOrId) {
  const s = String(nameOrId || '');
  if (!s) return null;
  if (/물리|화학|생명|지구|physics|chemistry|biology|earth/.test(s)) return 'g';
  if (/성공적인 직업|농업|공업|상업|수산|가사|인간 발달/.test(s)) return 'j';
  return 's';
}
const KIND_NAME = { s: '사탐', g: '과탐', j: '직탐' };
export function studentInq(sc) {
  const ks = [1, 2].map((i) => inqKind(sc[`inq${i}Name`] || sc[`inq${i}`])).filter(Boolean);
  if (!ks.length) return null;
  return ks.every((k) => k === ks[0]) ? ks[0] : 'mix';
}

// ── 유웨이 자료집(주요대) 이름 맞추기 ── «고려대(서울)»·«건국대(서울)»·«단국대(죽전)» ↔ 어디가 «고려대학교»·«고려대학교(세종)[분교]»
const base = (s) => String(s || '').replace(/\[.*?\]/g, '').replace(/\s/g, '').replace(/대학교/, '대').replace(/\(.*?\)/g, '');
const campusOf = (s) => (String(s).match(/\((.*?)\)/) || [])[1] || '';
function sameUniv(uwayName, r) {
  if (base(uwayName) !== base(r.univ)) return false;
  const want = campusOf(uwayName);
  const have = campusOf(r.univ.replace(/\[.*?\]/g, ''));
  const branch = isBranch(r);
  if (!want) return !branch || !!have; // 캠퍼스 표시가 없으면 본교(또는 이름이 같은 분교 표기)
  if (have) return want === have || want.startsWith(have) || have.startsWith(want);
  // 유웨이 «(서울)»·«(죽전)» 같은 본교 표시 ↔ 어디가 본교
  return !branch;
}
// 모집단위 칸에서 이 학과에 맞는 줄 고르기: 학과 이름이 들어간 줄 → 학생 계열(인문/자연) 줄 → «전 모집단위»
function pickUnitRow(rows, unitIdx, dept, track) {
  const d = String(dept || '').replace(/\s/g, '');
  const tokens = (u) => String(u || '').split(/[,·/]|\s/).map((x) => x.replace(/\(.*?\)|제외|아래|등$/g, '').trim()).filter((x) => x.length >= 2);
  const hit = rows.find((r) => tokens(r[unitIdx]).some((t) => d.includes(t) && !/전모집단위|인문|자연|일반전형/.test(t)));
  if (hit) return hit;
  const byTrack = rows.find((r) => track && String(r[unitIdx]).includes(track));
  if (byTrack) return byTrack;
  return rows.find((r) => /전 ?모집단위/.test(r[unitIdx])) || (rows.length === 1 ? rows[0] : null);
}

// 정시 가이드 sections → 대학별 참고 자료 찾기 함수 한 벌
export function buildUwayLookup(sections, reflectWeights) {
  const sec = (id) => (sections || []).find((s) => s.id === id);
  const reflect = sec('reflect'), eng = sec('english-grade'), bonus = sec('math-sci-bonus'), hist = sec('history-grade');
  const col = (s, name) => (s ? s.columns.findIndex((c) => c.includes(name)) : -1);
  return (r, sc, track) => {
    const out = {};
    if (reflect) {
      const ci = { u: col(reflect, '대학'), unit: col(reflect, '모집단위'), k: col(reflect, '국어'), m: col(reflect, '수학'), e: col(reflect, '영어'), t: col(reflect, '탐구'), idx: col(reflect, '활용지표') };
      const rows = reflect.rows.filter((x) => sameUniv(x[ci.u], r));
      const row = rows.length ? pickUnitRow(rows, ci.unit, r.dept, track) : null;
      if (row) out.reflect = { row, ci, w: (p) => reflectWeights(row, ci, p) };
    }
    if (eng) {
      const rows = eng.rows.filter((x) => sameUniv(x[0], r));
      const row = rows.length ? pickUnitRow(rows, 1, r.dept, track) : null;
      if (row) out.english = row; // [대학, 모집단위, 활용방법, 1..9등급]
    }
    if (bonus) {
      const rows = bonus.rows.filter((x) => sameUniv(x[0], r));
      const row = rows.length ? pickUnitRow(rows, 1, r.dept, track) : null;
      if (row) out.bonus = row; // [대학, 모집단위, 수학, 탐구]
    }
    if (hist && sc.hisGrade) {
      // [구분(«1~4등급»), 인문, 자연] — 학생 계열 칸에서 이 대학 이름이 있는 줄
      const colIdx = track === '자연' ? 2 : 1;
      const row = hist.rows.find((x) => String(x[colIdx] || '').split(',').some((u) => sameUniv(u.trim(), r)));
      if (row) out.history = row;
    }
    return out;
  };
}

// ── 학과 하나 분석 ──
// 돌려줌: { pros:[...], cons:[...], notes:[...], adj: 반영비율 보정(점) | null, summary }
export function analyzeRow(r, sc, mine, lookup) {
  const pros = [], cons = [], notes = [];
  const p = { k: n(sc.kPct), m: n(sc.mPct), t: n(sc.tPct) };
  const myKind = studentInq(sc);
  const track = myKind === 'g' ? '자연' : myKind === 's' ? '인문' : '';
  const c = r.c70 || {};

  // 1) 영역별로 합격자 70%컷과 비교(어디가)
  const areaCmp = (label, mineV, cut) => {
    if (mineV == null || cut == null) return;
    const d = mineV - cut;
    const t = `${label} 백분위 ${mineV} — 70% 위치 합격자 ${cut}보다 ${sign(d)}`;
    if (d >= 3) pros.push(t); else if (d <= -3) cons.push(t);
  };
  // 선택 반영 학과는 학생이 실제로 쓸 영역만 비교한다
  const uses = (a) => !r.used || r.used.includes(a);
  if (uses('k')) areaCmp('국어', p.k, c.k);
  if (uses('m')) areaCmp('수학', p.m, c.m);
  const tCut = (kind) => { const v = [c[`t1${kind}`], c[`t2${kind}`]].filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const cutKinds = ['s', 'g', 'j'].filter((k) => tCut(k) != null);
  if (!uses('t')) { /* 탐구를 쓰지 않는다 */ } else if (myKind && myKind !== 'mix' && cutKinds.length) {
    if (tCut(myKind) != null) areaCmp(`탐구(${KIND_NAME[myKind]})`, p.t, r1(tCut(myKind)));
    else {
      const cutTxt = cutKinds.map((k) => `${KIND_NAME[k]} ${r1(tCut(k))}`).join('·');
      // 70% 위치 합격자가 학생과 다른 탐구를 봤다 — 사탐 학생인데 합격자가 과탐이면 과탐 지정·가산 가능성(불리), 과탐 학생인데 합격자가 사탐이면 «사탐런» 영향(참고)
      if (myKind === 's' && cutKinds.includes('g')) cons.push(`70% 위치 합격자는 ${cutTxt} — 과탐 응시자 위주로 뽑힌 학과(과탐 지정·가산 여부를 모집요강에서 확인)`);
      else notes.push(`70% 위치 합격자는 ${cutTxt} 응시 — 학생(${KIND_NAME[myKind]})과 탐구 종류가 달라 탐구 점수는 직접 비교하지 않음(사탐 응시 허용 학과)`);
    }
  } else if (p.t != null && cutKinds.length) {
    const all = r1(cutKinds.map(tCut).reduce((a, b) => a + b, 0) / cutKinds.length);
    areaCmp('탐구', p.t, all);
  }
  const myE = n(sc.eng);
  if (myE != null && c.e != null) {
    if (myE < c.e) pros.push(`영어 ${myE}등급 — 70% 위치 합격자 ${c.e}등급보다 좋음`);
    else if (myE > c.e) cons.push(`영어 ${myE}등급 — 70% 위치 합격자 ${c.e}등급보다 낮음`);
  }
  const myH = n(sc.hisGrade);
  if (myH != null && c.h != null && myH - c.h >= 2) notes.push(`한국사 ${myH}등급 — 70% 위치 합격자 ${c.h}등급(감점 폭은 대학마다 다름)`);

  // 2) 평균백분위 위치(50%컷 = 합격자 가운데)
  if (mine != null && r.pct50 != null && mine >= r.pct50) pros.push(`${r.fx ? '대학 환산점수' : `${r.usedTxt || '국수탐'} 평균`} ${r1(mine)} — 합격자 50%컷(가운데) ${r.pct50}보다도 높음`);

  if (r.fx && r.diff != null) notes.push(`대학 환산식(2026: ${r.fx.txt})으로 계산한 내 점수 ${mine} — 컷도 같은 환산점수(100점 기준)`);
  if (r.fx?.need) notes.push(r.fx.need);
  if (r.pub) notes.push(`대학 공개: ${r.pub}`);
  if (r.noCut === 'priv') notes.push(r.pub ? '학생의 백분위 평균과 바로 견줄 수 없는 점수라 합격 판정은 하지 않음 — 대학 입학처 성적 산출로 확인' : '작년 합격 점수를 찾지 못해 합격 판정은 하지 않음 — 대학 입학처에 문의');
  if (r.src) notes.push(`출처: ${r.src}`);
  if (r.usedTxt && r.diff != null) notes.push(r.pick
    ? `잘 본 영역을 골라 반영하는 대학 — 작년 컷도 국·수·탐 중 ${r.used.length}개만의 평균이라 ${r.usedTxt}(${r1(mine)})로 비교${r.ref27?.st === 'same' ? '(2027도 같은 방식, 어디가 확인)' : ''}`
    : `작년 컷에 실린 영역에 맞춰 ${r.usedTxt}(${r1(mine)})로 비교`);

  // 2027 수능 반영방법(어디가 2027 전형평가기준) — 바뀐 대학은 작년 컷과 잣대가 달라진다
  const m27 = r.ref27;
  if (m27?.st === 'chg') notes.push(`2027 수능 반영방법 바뀜 — 2026: ${m27.was} → 2027: ${m27.now}`);
  else if (m27?.st === 'now') notes.push(`2027 수능 반영방법(어디가): ${m27.now}`);
  else if (m27?.st === 'none') notes.push('2027 수능 반영방법은 어디가에서 확인하지 못함 — 대학 모집요강 확인');

  // 3) 유웨이 자료집(주요대): 반영비율·영어 점수·가산점·한국사
  let adj = null;
  const u = lookup ? lookup(r, sc, track) : {};
  if (u.reflect && !r.fx && p.k != null && p.m != null && p.t != null) {
    let pe = null;
    if (u.english && /비율/.test(u.english[2]) && myE != null) {
      const top = n(u.english[3]), me = n(u.english[2 + myE]);
      if (top && me != null) pe = (me / top) * 100;
    }
    const w = u.reflect.w({ ...p, e: pe });
    let sum = 0, ws = 0;
    // 70%컷(평균백분위)은 국·수·탐만의 평균이라, 보정도 국·수·탐 비중만으로 다시 나눠 같은 잣대로 비교한다(영어는 아래에서 따로 말함)
    for (const a of ['k', 'm', 't']) if (w[a] != null && uses(a)) { sum += p[a] * w[a]; ws += w[a]; }
    if (ws) {
      const weighted = sum / ws;
      adj = r1(weighted - mine);
      const wTxt = [['국', w.k], ['수', w.m], ['영', pe != null ? w.e : null], ['탐', w.t]].filter(([, v]) => v != null).map(([a, v]) => `${a}${v}`).join('·');
      const why = (() => {
        const big = ['k', 'm', 't'].filter((a) => w[a] != null).sort((a, b) => w[b] - w[a])[0];
        const nm = { k: '국어', m: '수학', t: '탐구' }[big];
        return big ? `${nm} 비중이 가장 크고 학생 ${nm} 백분위가 ${p[big] >= mine ? '평균보다 높아서' : '평균보다 낮아서'}` : '';
      })();
      const t = `반영비율(${wTxt}%, ${u.reflect.row[u.reflect.ci.unit]})로 국·수·탐을 가중하면 평균보다 ${sign(adj)} — ${why}`;
      if (adj >= 1) pros.push(t); else if (adj <= -1) cons.push(t); else notes.push(t);
    }
    const idx = u.reflect.row[u.reflect.ci.idx];
    if (idx && !/^백분위$/.test(idx)) notes.push(`활용지표 «${idx}» — 표준점수·변환표준점수를 쓰면 백분위 비교와 차이가 날 수 있음`);
  }
  if (u.english && myE != null) {
    const how = u.english[2], v = n(u.english[2 + myE]), top = n(u.english[3]);
    if (v != null) {
      if (/감산|감점/.test(how)) { if (v < 0) (v <= -3 ? cons : notes).push(`영어 ${myE}등급 = 이 대학 ${v}점 감산`); }
      else if (top != null && top - v > 0) ((top - v) / top >= 0.05 ? cons : notes).push(`영어 ${myE}등급 = 이 대학 ${v}점(1등급 ${top}점, ${r1(top - v)}점 손해)`);
    }
  }
  if (u.bonus) {
    const [, , mb, tb] = u.bonus;
    if (tb && /과탐/.test(tb)) (myKind === 'g' ? pros : myKind ? cons : notes).push(`탐구 가산 «${tb}» — ${myKind === 'g' ? '과탐 응시라 받음' : myKind ? `${KIND_NAME[myKind] || '사탐'} 응시는 못 받음` : '과탐 응시자에게 가산'}`);
    if (mb) {
      const sel = String(sc.mathSel || '');
      const ok = sel && mb.split(/[/,·\s]/).some((x) => x && sel.includes(x.replace(/\d.*$/, '')));
      (sel ? (ok ? pros : cons) : notes).push(`수학 가산 «${mb}»${sel ? ` — 학생 ${sel} ${ok ? '해당' : '해당 안 됨'}` : ''}`);
    }
  }
  if (u.history && myH != null) {
    const full = n(String(u.history[0]).split('~').pop());
    if (full != null && myH > full) notes.push(`한국사: 이 대학은 ${u.history[0]}까지 만점 — 학생 ${myH}등급은 감점`);
  }

  // 4) 작년 모집 상황
  if (r.recruit != null && r.recruit > 0) {
    if (r.fill != null && r.fill >= r.recruit) pros.push(`충원 ${r.fill}명(모집 ${r.recruit}명) — 추가합격이 많아 실제 마지막 합격선은 70%컷보다 낮았을 수 있음`);
    else if (r.fill === 0) cons.push(`충원 0명 — 최초 합격자로 마감된 학과(합격선이 덜 내려감)`);
    if (r.recruit <= 3) notes.push(`모집 ${r.recruit}명 — 인원이 적어 해마다 컷이 크게 흔들림`);
  }
  if (r.rate != null) {
    if (r.rate >= 8) cons.push(`경쟁률 ${r.rate}:1 — 지원이 몰린 학과`);
    else if (r.rate > 0 && r.rate < 3) pros.push(`경쟁률 ${r.rate}:1 — 지원이 적었던 학과`);
  }
  if (r.ch?.move) cons.push(`2027 모집군 이동(${r.ch.move.from}→${r.ch.move.to}) — 지원자 층이 바뀌어 작년 컷이 그대로 안 맞을 수 있음`);
  else if (r.ch?.items?.length) cons.push('2027 변경 사항 있음 — 작년 컷과 그대로 비교하기 어려움(«2027» 칸을 눌러 내용 확인)');

  // 한 줄 요약
  const weakArea = cons.find((x) => /^(국어|수학|탐구\(.*?\)|탐구) 백분위/.test(x));
  const summary = r.diff == null ? ''
    : r.diff >= 0 && weakArea ? `${r.fx ? '환산점수는' : '평균은'} 컷보다 ${sign(r.diff)}이지만 ${weakArea.split(' — ')[0]}이 합격자보다 낮아 반영비율에 따라 흔들릴 수 있음`
      : r.diff < 0 && r.diff >= -6 && pros.length > cons.length ? `${r.fx ? '환산점수는' : '평균은'} 컷보다 ${sign(r.diff)}이지만 유리한 점이 더 많아 노려볼 만함`
        : r.diff >= 0 ? `${r.fx ? '환산점수가' : '평균이'} 컷보다 ${sign(r.diff)} — ${cons.length ? '불리한 점을 확인하고 지원' : '눈에 띄는 불리한 점 없음'}`
          : `${r.fx ? '환산점수가' : '평균이'} 컷보다 ${sign(r.diff)} — ${pros.length ? '유리한 점이 있으나 상향 지원' : '불리'}`;
  return { pros, cons, notes, adj, summary };
}

// ── 전문대 학과 하나 분석 ──
// 근거: 전문대학포털 2026 정시 결과(합격자 평균·최저 등급, 모집, 경쟁률) + 2027 전형방법(반영비율·수업연한, row.m27)
// my = 이 학과 기준(수능/학생부)에 맞는 학생 등급, other = 다른 쪽 등급
const RATIO_NAME = { record: '학생부', exam: '수능', interview: '면접', practical: '실기', doc: '서류', etc: '기타' };
export function analyzeCollegeRow(r, mySn, myHs, myPct = null) {
  const pros = [], cons = [], notes = [];
  const my = r.my !== undefined ? r.my : r.basis === '수능' ? mySn : myHs;
  const g = (x) => `${r1(x)}등급`;
  const p = (x) => `${r1(x)}`;
  const u = r.unit === '점수' ? '점수(백분위 평균으로 추정)' : '백분위';
  if (r.hold) { if (r.avg != null || r.min != null) notes.push(`작년 공개 성적(${r.unit}): 평균 ${r.avg ?? '-'} · 최저 ${r.min ?? '-'}`); }
  else if (r.unit !== '등급') {
    // 백분위는 클수록 좋다
    if (my == null) notes.push('학생 수능 백분위를 넣으면 비교됩니다');
    else {
      if (r.avg != null) {
        const d = my - r.avg;
        if (d >= 0) pros.push(`${u} ${p(my)} — 합격자 평균 ${p(r.avg)}보다 ${r1(d)} 높음`);
        else (r.min != null && my >= r.min ? notes : cons).push(`${u} ${p(my)} — 합격자 평균 ${p(r.avg)}보다 ${r1(-d)} 낮음`);
      }
      if (r.min != null) {
        const d = my - r.min;
        if (d >= 0) pros.push(`합격자 최저 ${p(r.min)}보다 ${r1(d)} 여유`);
        else cons.push(`합격자 최저 ${p(r.min)}보다 ${r1(-d)} 낮음${-d <= 5 ? ' — 근소한 차이라 추가합격으로 닿을 수 있음' : ''}`);
      }
      if (r.avg != null && r.min != null && r.avg - r.min >= 20) notes.push(`합격자 평균(${p(r.avg)})·최저(${p(r.min)}) 차이 ${r1(r.avg - r.min)} — 추가합격으로 합격선이 많이 내려간 학과`);
      if (r.unit === '점수') notes.push('대학이 단위를 적지 않은 숫자라 백분위 평균으로 보고 비교한 추정 — 모집요강의 반영 영역·점수표로 확인하세요');
      notes.push(`학생 백분위 ${p(my)}은(는) 영역 평균이며 영어는 등급을 백분위로 환산한 값 — 대학 환산표와 다를 수 있음`);
    }
  } else if (my == null) notes.push(`이 학과는 작년 «${r.basis}» 등급으로 뽑음 — 학생 ${r.basis} 평균 등급을 넣으면 비교됩니다`);
  else {
    // 등급은 숫자가 작을수록 좋다 → (합격선 − 내 등급) > 0 이면 내가 더 좋음
    if (r.avg != null) {
      const d = r.avg - my;
      if (d >= 0) pros.push(`${r.basis} ${g(my)} — 합격자 평균 ${g(r.avg)}보다 ${r1(d)}등급 좋음`);
      else (r.min != null && my <= r.min ? notes : cons).push(`${r.basis} ${g(my)} — 합격자 평균 ${g(r.avg)}보다 ${r1(-d)}등급 낮음`);
    }
    if (r.min != null) {
      const d = r.min - my;
      if (d >= 0) pros.push(`합격자 최저 ${g(r.min)}보다 ${r1(d)}등급 여유`);
      else cons.push(`합격자 최저 ${g(r.min)}보다 ${r1(-d)}등급 낮음${-d <= 0.5 ? ' — 근소한 차이라 추가합격으로 닿을 수 있음' : ''}`);
    }
    if (r.avg != null && r.min != null && r.min - r.avg >= 2) notes.push(`합격자 평균(${g(r.avg)})·최저(${g(r.min)}) 차이 ${r1(r.min - r.avg)}등급 — 추가합격으로 합격선이 많이 내려간 학과`);
  }
  // 2027 반영 방법
  const w = r.m27?.w;
  if (w) {
    const txt = Object.entries(w).map(([k, v]) => `${RATIO_NAME[k]} ${v}`).join(' + ');
    const basisKey = r.basis === '수능' ? 'exam' : 'record';
    const soft = ['interview', 'practical', 'doc', 'etc'].reduce((t, k) => t + (w[k] || 0), 0);
    if (r.only27) notes.push(`2027 반영 «${txt}»`); // 작년 자료가 없어 «작년과 비교»하는 말은 하지 않는다
    else if ((w[basisKey] || 0) >= 100) pros.push(`2027 반영 «${txt}» — ${r.basis} 성적만으로 뽑아 작년 비교가 그대로 맞음`);
    else if (!w[basisKey]) {
      const otherKey = basisKey === 'exam' ? 'record' : 'exam';
      const otherName = otherKey === 'exam' ? '수능' : '학생부';
      const otherMy = otherKey === 'exam' ? mySn : myHs;
      cons.push(`2027 반영 «${txt}» — 작년엔 ${r.basis}로 뽑았지만 올해는 ${r.basis}을(를) 안 봄${w[otherKey] ? `, ${otherName} 등급${otherMy != null ? `(학생 ${g(otherMy)})` : ''}으로 다시 판단해야 함` : ''}`);
    } else if (soft >= 30) cons.push(`2027 반영 «${txt}» — 면접·실기·서류 등이 ${soft}%라 성적만으로 판단하기 어려움`);
    else notes.push(`2027 반영 «${txt}»`);
    if (w.interview) notes.push(`면접 ${w.interview}% — 면접 준비가 결과를 바꿀 수 있음`);
    if (w.practical) notes.push(`실기 ${w.practical}% — 실기 준비 필요`);
  }
  if (r.m27?.years && r.m27.years !== 2) notes.push(`수업연한 ${r.m27.years}년제`);
  // 작년 모집 상황
  if (r.rate != null) {
    if (r.rate < 1) pros.push(`경쟁률 ${r.rate}:1 — 작년 미달(지원자보다 자리가 많았음)`);
    else if (r.rate < 2) pros.push(`경쟁률 ${r.rate}:1 — 지원이 적었던 학과`);
    else if (r.rate >= 6) cons.push(`경쟁률 ${r.rate}:1 — 지원이 몰린 학과`);
  }
  // r.quota 는 결과 자료의 학과 입학정원 — 정시 인원은 2027 전형방법의 계획 인원(quota27)
  const q27 = r.quota27 ?? r.m27?.quota ?? null;
  if (q27 === 0) cons.push('2027 정시 계획 인원 0명 — 수시에서 못 채운 인원(이월)이 있어야 정시로 뽑음');
  else if (q27 != null && q27 <= 5) notes.push(`2027 정시 계획 ${q27}명 — 수시 이월만큼 늘 수 있지만 인원이 적어 합격선이 크게 흔들림`);
  if (r.dayNight === '야간') notes.push('야간 과정');
  const chg = r.chg2027?.find((c) => c.strong && c.title !== '전형요소별 반영비율 변경');
  if (chg) cons.push(`${chg.title}: ${chg.text}`);
  const summary = !r.b ? (pros.length || cons.length ? `유리 ${pros.length} · 불리 ${cons.length}` : '성적 비교 불가 — 아래 참고')
    : r.b.order <= 1 ? (cons.length ? `${r.b.label} — 단, 불리한 점 ${cons.length}개 확인` : `${r.b.label} — 눈에 띄는 불리한 점 없음`)
      : r.b.order === 2 ? `최저 근처 — ${pros.length > cons.length ? '유리한 점이 더 많아 노려볼 만함' : '추가합격을 기대해야 하는 상향'}`
        : `최저 밖 — ${pros.length ? '유리한 점이 있으나 상향' : '불리'}`;
  return { pros, cons, notes, summary };
}
