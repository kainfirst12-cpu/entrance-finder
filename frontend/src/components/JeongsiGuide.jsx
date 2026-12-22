import { useEffect, useMemo, useState } from 'react';
import { API_BASE } from '../apiBase';
import { mdPreview } from '../mdPreview';
import { useJeongsiPicks, PicksPanel, firstChoice, bandRank, BAND_COLOR } from './JeongsiPicks';
import StudentPicker from './StudentPicker';
import { ScoreTab, engHisGrades } from './JeongsiScore';
import { UnivPredictTab, CollegeTab, useRescorePicks } from './JeongsiPredict';
import JeongsiStudentBar from './JeongsiStudentBar';

// 🎯 정시 가이드 — 패스파인더(관리자 로그인) 전용. 서버 /api/jeongsi/guide 도 requireAdmin.
// 자료: 유웨이 2027 정시 지원전략 자료집(실채점) 표·요약 + 유웨이 입시매니저 분석자료 요약 (backend/data/jeongsi-2027).
// 흐름(유웨이 입시매니저 방식): 성적 위치 → 대학별 반영 유·불리 → 가·나·다군 조합(유웨이 지원가능점수와 비교) → 학생 기록 저장.

const TABS = [
  { k: 'strategy', label: '📌 핵심 전략' },
  { k: 'score', label: '📊 성적 위치(실채점)' },
  { k: 'reflect', label: '⚖️ 대학별 반영 비교' },
  { k: 'predict', label: '🎯 4년제 합격 판정' },
  { k: 'college', label: '🏫 전문대 찾기' },
  { k: 'plan', label: '🧩 가·나·다군 조합' },
  { k: 'changes', label: '🔁 변경 사항' },
  { k: 'special', label: '🩺 의약학·계약·신설' },
  { k: 'all', label: '📚 자료 표 전체' },
];
const PLAN_KEY = 'ef_jeongsi_plan';
const GROUPS = ['가', '나', '다'];

const box = { background: 'var(--card, #161b22)', border: '1px solid var(--border, #2a3140)', borderRadius: 10, padding: 14, marginBottom: 12 };
const inp = { background: 'var(--bg2, #0f141b)', color: 'inherit', border: '1px solid var(--border, #2a3140)', borderRadius: 6, padding: '6px 8px' };
const th = { position: 'sticky', top: 0, background: '#1d2430', padding: '6px 8px', borderBottom: '1px solid #2a3140', textAlign: 'left', whiteSpace: 'nowrap', fontSize: 12 };
const td = { padding: '5px 8px', borderBottom: '1px solid #222a36', fontSize: 12.5, verticalAlign: 'top' };

export const num = (v) => { const m = String(v ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const univKey = (s) => String(s || '').replace(/\s/g, '').replace(/\(.*?\)/g, '').replace(/대학교$/, '대');

// ── 표 하나 그리기(검색어 강조·행 거르기) ──
export function SectionTable({ sec, q = '', maxH = 520, highlight }) {
  if (!sec) return null;
  const rows = (sec.rows || []).filter((r) => !q || r.join(' ').includes(q));
  return (
    <div style={box}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <b>{sec.title}</b>
        <span style={{ fontSize: 11, color: '#8b95a5' }}>자료집 p.{sec.page} · {rows.length}/{(sec.rows || []).length}행</span>
      </div>
      {sec.kind === 'text' || !sec.columns?.length ? (
        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>{(sec.bullets || []).map((b, i) => <li key={i}>{b}</li>)}</ul>
      ) : (
        <div style={{ overflow: 'auto', maxHeight: maxH, marginTop: 8 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{sec.columns.map((c, i) => <th key={i} style={th}>{c}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} style={highlight?.(r) ? { background: 'rgba(212,166,64,0.18)' } : undefined}>
                {sec.columns.map((_, j) => <td key={j} style={td}>{r[j] ?? ''}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {(sec.notes || []).length > 0 && <div style={{ marginTop: 6, fontSize: 11.5, color: '#8b95a5' }}>{sec.notes.map((n, i) => <div key={i}>{n}</div>)}</div>}
    </div>
  );
}

// ── 대학별 반영 비교: 백분위 가중평균(간이 지표)으로 «이 학생에게 유리한 반영 방법» 줄 세우기 ──
function englishPoints(sections, univ, unit) {
  const sec = sections.find((s) => s.id === 'english-grade');
  if (!sec) return null;
  const rows = sec.rows.filter((r) => univKey(r[0]) === univKey(univ));
  // 모집단위 칸 «의예, 약학, 간호»·«전 모집단위(아래 제외)» → 낱말로 나눠 학과 이름(«간호학과»)과 맞춘다
  const u = String(unit || '').replace(/\s/g, '');
  const toks = (c) => String(c || '').split(/[,·/]/).map((t) => t.replace(/\(.*?\)|\s/g, '')).filter((t) => t.length >= 2 && !/전모집단위/.test(t));
  return rows.find((r) => u && r[1] && (r[1].includes(unit) || unit.includes(r[1]))) // 표 칸 그대로(반영 비교 표)
    || rows.find((r) => u && toks(r[1]).some((t) => u.includes(t) || t.includes(u)))
    || rows.find((r) => /전 ?모집단위/.test(r[1])) || rows[0] || null;
}
// 한국사: 유웨이 «한국사 등급별 만점 구간» 표 — [구분(«1~4등급»), 인문 대학들, 자연 대학들]
function historyFull(sections, univ) {
  const sec = sections.find((s) => s.id === 'history-grade');
  if (!sec) return null;
  const has = (cell) => String(cell || '').split(',').some((u) => univKey(u.trim()) === univKey(univ));
  const top = (r) => num(String(r[0]).split('~').pop());
  const hum = sec.rows.find((r) => has(r[1])), nat = sec.rows.find((r) => has(r[2]));
  if (!hum && !nat) return null;
  return { hum: hum ? top(hum) : null, nat: nat ? top(nat) : null };
}
// 한 대학(·모집단위)에서 학생 영어·한국사 등급이 어떻게 계산되는지 — 반영 비교 표·가나다군 조합 카드가 같이 쓴다
export function engHisAt(sections, univ, unit, myE, myH) {
  const eRow = myE ? englishPoints(sections, univ, unit) : null;
  const eRatio = eRow && /비율/.test(eRow[2]);
  const eTop = eRow ? num(eRow[3]) : null;
  const eMine = eRow ? num(eRow[2 + myE]) : null;
  const eTxt = eMine == null ? '' : eRatio ? `${eMine}${eTop != null ? ` (1등급 ${eTop}${eTop - eMine > 0 ? `, −${Math.round((eTop - eMine) * 100) / 100}` : ''})` : ''}`
    : /감산|감점/.test(eRow[2]) ? (eMine < 0 ? `${eMine}점 감산` : '감산 없음') : `${eMine}점 (${eRow[2]})`;
  const eBad = eMine != null && (eRatio ? eTop != null && eTop - eMine > 0 : eMine < 0);
  const hf = myH ? historyFull(sections, univ) : null;
  const hOne = (full) => (full == null ? null : myH <= full ? `만점 (1~${full}등급)` : `감점 (1~${full}등급까지 만점)`);
  const hTxt = !myH || !hf ? '' : hf.hum === hf.nat || hf.nat == null || hf.hum == null ? hOne(hf.hum ?? hf.nat) : `인문 ${hOne(hf.hum)} · 자연 ${hOne(hf.nat)}`;
  return { eRow, eRatio, eMine, eTop, eTxt, eBad, hf, hTxt, hBad: hTxt.includes('감점') };
}
// 반영비율 칸 읽기 — 자료집 표기: «사과(2) 25»(괄호 = 과목 수), «30(미기)/25(확통)», «우수한 영역 순, 35% 25%»,
// «(40)»(국/수 중 택1), «감산»·«가산»(비율 아님 → 빼고 계산). 영어 % 는 그 대학 영어 등급 점수 ÷ 1등급 점수 × 100 을 백분위처럼 넣는다.
export function reflectWeights(r, ci, p) {
  const cell = (i) => String(r[i] ?? '');
  const pct = (s) => num(s.replace(/\([^)]*\)/g, ' '));
  const w = { k: pct(cell(ci.k)), m: num(cell(ci.m)), t: pct(cell(ci.t)), e: /감산|가산|감점/.test(cell(ci.e)) ? null : num(cell(ci.e)) };
  // 우수한 영역 순 a% b% — 그 문구가 들어간 영역들 중 백분위 높은 쪽에 a, 다음에 b
  const best = ['k', 'm', 't', 'e'].filter((a) => /우수/.test(cell(ci[a])));
  if (best.length >= 2) {
    const ns = (cell(ci[best[0]]).match(/\d+(\.\d+)?/g) || []).map(Number);
    const order = [...best].sort((a, b) => (p[b] ?? 0) - (p[a] ?? 0));
    order.forEach((a, i) => { w[a] = ns[i] ?? null; });
  }
  // 괄호 비율 «(40)»·«사과직(2) (30)» — 괄호로 적힌 영역들 중 백분위 좋은 쪽 하나에만 그 비율(택1)
  const parenVal = (s) => { const m = String(s).match(/(?:^|\s)\((\d+(?:\.\d+)?)\)\s*$/); return m ? Number(m[1]) : null; };
  const paren = ['k', 'm', 't'].filter((a) => parenVal(cell(ci[a])) != null);
  paren.forEach((a) => { w[a] = null; });
  if (paren.length >= 2) {
    const pick = [...paren].sort((a, b) => (p[b] ?? 0) - (p[a] ?? 0))[0];
    w[pick] = parenVal(cell(ci[pick]));
  } else if (paren.length === 1) w[paren[0]] = parenVal(cell(ci[paren[0]]));
  return w;
}
function ReflectTab({ g, sc, setSc }) {
  const sec = g.sections.find((s) => s.id === 'reflect');
  const [q, setQ] = useState('');
  if (!sec) return <div style={box}>반영 방법 표(reflect)가 없습니다.</div>;
  const col = (name) => sec.columns.findIndex((c) => c.includes(name));
  const ci = { u: col('대학'), unit: col('모집단위'), k: col('국어'), m: col('수학'), e: col('영어'), t: col('탐구'), h: col('한국사'), idx: col('활용지표'), note: col('비고') };
  const p = { k: num(sc.kPct), m: num(sc.mPct), t: num(sc.tPct) };
  const ready = p.k != null && p.m != null && p.t != null;
  const { eng: myE, his: myH } = engHisGrades(sc, g.sections);
  const rows = sec.rows.filter((r) => !q || r.join(' ').includes(q)).map((r) => {
    const at = engHisAt(g.sections, r[ci.u], r[ci.unit], myE, myH);
    const { eRatio, eTop, eMine } = at;
    const pe = eRatio && eTop && eMine != null ? (eMine / eTop) * 100 : null;
    const w = reflectWeights(r, ci, { ...p, e: pe });
    let score = null;
    if (ready) {
      let sum = 0, wsum = 0;
      for (const a of ['k', 'm', 't']) if (w[a] != null) { sum += p[a] * w[a]; wsum += w[a]; }
      if (pe != null && w.e != null) { sum += pe * w.e; wsum += w.e; }
      score = wsum ? sum / wsum : null;
    }
    const eTxt = at.eTxt || '-';
    const hTxt = !myH ? '' : at.hf ? at.hTxt : `자료 없음 (${r[ci.h] || '-'})`;
    return { r, score, eTxt, hTxt, hBad: at.hBad };
  });
  if (ready) rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return (
    <>
      <div style={box}>
        <b>학생 백분위 넣기</b> <span style={{ fontSize: 12, color: '#8b95a5' }}>— 성적표의 백분위(탐구는 2과목 평균), 영어 등급</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {[['kPct', '국어 백분위'], ['mPct', '수학 백분위'], ['tPct', '탐구 백분위(평균)']].map(([k, l]) => (
            <label key={k} style={{ fontSize: 12 }}>{l}<br /><input style={{ ...inp, width: 110 }} value={sc[k] || ''} onChange={(e) => setSc({ ...sc, [k]: e.target.value })} /></label>
          ))}
          {[['eng', '영어 등급'], ['hisGrade', '한국사 등급']].map(([k, l]) => (
            <label key={k} style={{ fontSize: 12 }}>{l}<br />
              <select style={inp} value={sc[k] || ''} onChange={(e) => setSc({ ...sc, [k]: e.target.value })}>
                <option value="">{(k === 'eng' ? myE : myH) && !sc[k] ? `원점수로 ${(k === 'eng' ? myE : myH)}등급` : '-'}</option>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}등급</option>)}
              </select>
            </label>
          ))}
          <label style={{ fontSize: 12 }}>대학·모집단위 찾기<br /><input style={{ ...inp, width: 180 }} placeholder="예: 성균관대, 인문" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
        <div style={{ fontSize: 11.5, color: '#8b95a5', marginTop: 8, lineHeight: 1.6 }}>
          «유리도»는 백분위를 그 대학 국·수·탐(·영어 비율) 반영비율로 가중평균한 <b>간이 지표</b>입니다. 영어가 «감산»인 대학의 감산 점수와 한국사 감점은 유리도에 넣지 않고 오른쪽 칸에 따로 보여 줍니다(유웨이 영어 등급 점수표·한국사 만점 구간표). 같은 학생 안에서 «어느 대학 반영 방법이 더 유리한가»를 비교하는 용도이며,
          실제 환산점수(표준점수·변환표준점수·가산점·한국사)와 합격선은 대학 환산식과 유웨이 지원가능점수로 확인하세요. 표준점수를 쓰는 대학은 표준점수 고득점자에게 백분위 지표보다 유리할 수 있습니다.
        </div>
      </div>
      <div style={box}>
        <div style={{ overflow: 'auto', maxHeight: 620 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>
              {ready && <th style={th}>유리도</th>}
              {sec.columns.map((c, i) => <th key={i} style={th}>{c}</th>)}
              {myE && <th style={th}>영어 {myE}등급 점수</th>}
              {myH && <th style={th}>한국사 {myH}등급</th>}
            </tr></thead>
            <tbody>{rows.map(({ r, score, eTxt, hTxt, hBad }, i) => (
              <tr key={i}>
                {ready && <td style={{ ...td, fontWeight: 700, color: '#d4a640' }}>{score != null ? score.toFixed(1) : '-'}</td>}
                {sec.columns.map((_, j) => <td key={j} style={td}>{r[j]}</td>)}
                {myE && <td style={{ ...td, color: /감산$|−/.test(eTxt) ? '#e08a4b' : undefined }}>{eTxt}</td>}
                {myH && <td style={{ ...td, color: hBad ? '#e08a4b' : undefined }}>{hTxt}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div style={{ fontSize: 11, color: '#8b95a5', marginTop: 6 }}>{(sec.notes || []).join(' ')}</div>
      </div>
    </>
  );
}

// ── 가·나·다군 조합 — 유웨이 입시매니저의 «지원가능점수 vs 내 점수» 진단을 원장이 옮겨 적어 한 장으로 ──
function verdict(diff) {
  if (diff == null) return null;
  if (diff >= 0) return { t: '합격권(안정·적정)', c: '#e05b5b' };
  if (diff >= -3) return { t: '추합 가능권(소신)', c: '#b07ad6' };
  return { t: '상향(불합격 위험)', c: '#8b95a5' };
}
function warningsFor(g, univ, unit) {
  if (!univ) return [];
  const u = univKey(univ);
  const out = [];
  for (const s of g.sections) {
    if (!/^(univ-changes|group-change|school-violence|math-sci|area-change|hakseng-ratio)/.test(s.id)) continue;
    for (const r of s.rows || []) {
      if (!r.some((c) => univKey(c) === u || String(c).replace(/\s/g, '').startsWith(String(univ).replace(/\s/g, '')))) continue;
      const text = r.filter(Boolean).join(' · ');
      if (unit && s.id.startsWith('group-change') && !text.includes(unit.slice(0, 2))) continue;
      out.push({ title: s.title, text });
    }
  }
  return out.slice(0, 8);
}
function PlanTab({ g, plan, setPlan, student, setStudent, picks, sc = {} }) {
  const { eng: myE, his: myH } = engHisGrades(sc, g.sections);
  // 분교(괄호 안이 서울이 아닌 캠퍼스)는 유웨이 표의 본교 줄과 섞일 수 있어 영어·한국사 줄을 보이지 않는다
  const ehFor = (x) => (!x?.univ || /\((?!서울)/.test(x.univ) ? null : engHisAt(g.sections, x.univ, x.unit, myE, myH));
  const [msg, setMsg] = useState('');
  const upd = (gr, k, v) => setPlan({ ...plan, [gr]: { ...(plan[gr] || {}), [k]: v } });
  // 📌 판정 탭에서 담은 4년제 후보(군별) — 고르면 대학·모집단위·메모를 채운다. 유웨이 점수 두 칸은 환산 기준이 달라 비워 둔다.
  const pickList = (gr) => (picks?.items || []).filter((x) => x.kind !== 'college' && x.group === gr).sort((a, b) => bandRank(a.band) - bandRank(b.band) || (b.diff ?? 0) - (a.diff ?? 0));
  const fromPick = (gr, x) => {
    const cur = plan[gr] || {};
    const same = cur.univ === x.univ && cur.unit === x.dept;
    return { ...cur, univ: x.univ, unit: x.dept, pickKey: x.key, cut: same ? cur.cut : '', mine: same ? cur.mine : '', memo: x.memo || (same ? cur.memo : '') || '' };
  };
  // 🏫 전문대 — 군 제한이 없어 여러 곳을 한 칸에 모은다(plan.college = [{ pickKey, univ, dept, type, memo }])
  const collegePicks = (picks?.items || []).filter((x) => x.kind === 'college').sort((a, b) => bandRank(a.band) - bandRank(b.band));
  const college = Array.isArray(plan.college) ? plan.college : [];
  const setCollege = (xs) => setPlan({ ...plan, college: xs });
  const collegeRow = (x) => ({ pickKey: x.key, univ: x.univ, dept: x.dept, type: x.type, memo: x.memo || '' });
  const addCollege = (key) => { const x = collegePicks.find((p) => p.key === key); if (x && !college.some((c) => c.pickKey === key)) setCollege([...college, collegeRow(x)]); };
  const addAllCollege = () => {
    const add = collegePicks.filter((x) => !college.some((c) => c.pickKey === x.key)).map(collegeRow);
    setCollege([...college, ...add]);
    setMsg(add.length ? `담은 전문대 후보 ${add.length}곳을 불러왔습니다.` : '새로 불러올 전문대 후보가 없습니다.');
  };
  const collegeLines = college.map((c) => ({ c, pick: collegePicks.find((p) => p.key === c.pickKey) || null }));
  const cg = (p) => (p ? [p.basis && `${p.basis} 기준`, p.my != null && `내 ${p.my}등급`, p.avg != null && `합격자 평균 ${p.avg}`, p.min != null && `최저 ${p.min}`].filter(Boolean).join(' · ') : '');
  const loadPick = (gr, key) => { const x = pickList(gr).find((p) => p.key === key); if (x) setPlan({ ...plan, [gr]: fromPick(gr, x) }); };
  const fillMains = () => {
    const next = { ...plan }; const filled = [];
    for (const gr of GROUPS) {
      const m = firstChoice(pickList(gr)).main;
      if (!m) continue;
      if (plan[gr]?.univ && plan[gr]?.pickKey !== m.key && !confirm(`${gr}군에 이미 «${plan[gr].univ} ${plan[gr].unit || ''}»가 있습니다. 담은 후보의 주력 «${m.univ} ${m.dept}»로 바꿀까요?`)) continue;
      next[gr] = fromPick(gr, m); filled.push(`${gr}군 ${m.univ} ${m.dept}`);
    }
    setPlan(next);
    setMsg(filled.length ? `담은 후보에서 채웠습니다: ${filled.join(' · ')} — 유웨이 지원가능점수·내 환산점수는 입시매니저에서 옮겨 적어 주세요.` : '채울 후보가 없습니다 — 판정 탭에서 ☆로 학과를 담으세요.');
  };
  const lines = GROUPS.map((gr) => {
    const x = plan[gr] || {};
    const diff = num(x.mine) != null && num(x.cut) != null ? Math.round((num(x.mine) - num(x.cut)) * 100) / 100 : null;
    const pick = (picks?.items || []).find((p) => p.key === x.pickKey) || null;
    return { gr, x, diff, v: verdict(diff), warns: warningsFor(g, x.univ, x.unit), pick };
  });
  const save = async () => {
    if (!student) { setMsg('학생을 먼저 고르세요'); return; }
    const content = [
      `# 정시 가·나·다군 조합 (${new Date().toLocaleDateString('ko-KR')})`,
      '', '| 군 | 대학 | 모집단위 | 유웨이 지원가능점수 | 내 환산점수 | 차이 | 진단 | 어디가 판정(작년 70%컷) | 메모 |', '|---|---|---|---|---|---|---|---|---|',
      ...lines.map(({ gr, x, diff, v, pick }) => `| ${gr}군 | ${x.univ || ''} | ${x.unit || ''} | ${x.cut || ''} | ${x.mine || ''} | ${diff ?? ''} | ${v?.t || ''} | ${pick ? `${pick.band}${pick.diff != null ? ` (${pick.diff > 0 ? '+' : ''}${pick.diff})` : ''}` : ''} | ${(x.memo || '').replace(/\|/g, '/')} |`),
      ...(collegeLines.length ? ['', '## 전문대 (군 제한 없음)', '| 대학 | 학과 | 전형 | 판정 | 작년 합격자 등급과 비교 | 메모 |', '|---|---|---|---|---|---|',
        ...collegeLines.map(({ c, pick }) => `| ${c.univ} | ${c.dept} | ${c.type || ''} | ${pick?.band || ''} | ${cg(pick)} | ${(c.memo || '').replace(/\|/g, '/')} |`)] : []),
      ...(() => {
        const eh = lines.map(({ gr, x }) => ({ gr, x, e: ehFor(x) })).filter(({ e }) => e && (e.eTxt || e.hTxt));
        return eh.length ? ['', `## 영어·한국사 (영어 ${myE ?? '-'}등급 · 한국사 ${myH ?? '-'}등급, 유웨이 환산점수에 이미 포함)`,
          ...eh.map(({ gr, x, e }) => `- ${gr}군 ${x.univ}: ${[e.eTxt && `영어 ${e.eTxt}`, e.hTxt && `한국사 ${e.hTxt}`].filter(Boolean).join(' · ')}`)] : [];
      })(),
      '', '## 확인할 변경 사항', ...lines.flatMap(({ gr, warns }) => warns.map((w) => `- ${gr}군 · ${w.title}: ${w.text}`)),
      ...collegeLines.filter(({ pick }) => pick?.chg).map(({ c, pick }) => `- 전문대 · ${c.univ} ${c.dept}: ${pick.chg}`),
      '', '※ 진단 구간은 유웨이 지원가능점수와의 차이로 단순 구분(차이 0 이상 / −3 이내 / 그 아래). 원서 마감까지 지원가능점수가 바뀌므로 다시 확인.',
    ].join('\n');
    try {
      const r = await fetch(`${API_BASE}/api/board/students/${student.id}/records`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('ef_token')}` },
        body: JSON.stringify({ type: '정시 상담', title: '정시 가·나·다군 조합', content }),
      });
      const j = await r.json(); if (!j.success) throw new Error(j.message || '저장 실패');
      setMsg(`${student.name} 학생 기록에 «정시 상담»으로 저장했습니다.`);
    } catch (e) { setMsg(e.message); }
  };
  return (
    <>
      <div style={{ ...box, fontSize: 12.5, lineHeight: 1.7 }}>
        유웨이 입시매니저 «정시 합격진단»에서 대학별 <b>지원가능점수</b>와 <b>내 점수(대학 환산)</b>를 옮겨 적으면 군별로 한 장에 정리합니다.
        유웨이 기준: 합격 61~100% · 추가합격 30~60% · 불합격 30% 미만 — 여기서는 점수 차이로만 단순 구분합니다.
        군마다 «안정 1 · 적정 1 · 소신 1»이 겹치지 않게 짜고, 다군은 경쟁률이 높아 지나친 상향보다 적정·소신을 권합니다(유웨이 분석자료).
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
        {lines.map(({ gr, x, diff, v, warns, pick }) => (
          <div key={gr} style={{ ...box, borderColor: v ? v.c : undefined }}>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>{gr}군</div>
            {student && (
              pickList(gr).length ? (
                <select style={{ ...inp, width: '100%', marginBottom: 8 }} value="" onChange={(e) => loadPick(gr, e.target.value)}>
                  <option value="">📌 담은 후보에서 불러오기 ({pickList(gr).length}개)</option>
                  {pickList(gr).map((p) => <option key={p.key} value={p.key}>{p.band || '-'} · {p.univ} {p.dept}{p.diff != null ? ` (${p.diff > 0 ? '+' : ''}${p.diff})` : ''} · {p.type}</option>)}
                </select>
              ) : <div style={{ fontSize: 11.5, color: '#8b95a5', marginBottom: 8 }}>📌 {gr}군에 담은 후보 없음 — «4년제 합격 판정» 탭에서 ☆로 담으면 여기서 불러옵니다</div>
            )}
            {pick && (
              <div style={{ fontSize: 11.5, background: 'rgba(59,91,134,0.18)', borderRadius: 6, padding: 8, marginBottom: 8, lineHeight: 1.6 }}>
                <b style={{ color: BAND_COLOR[pick.band] }}>어디가 판정 {pick.band}</b>
                {pick.diff != null && <> · 국수탐 평균이 작년 70%컷{pick.cut != null ? ` ${pick.cut}` : ''}보다 {pick.diff > 0 ? '+' : ''}{pick.diff}</>}
                {' '}· <span style={{ color: '#3fb27f' }}>▲{pick.pros.length}</span> <span style={{ color: '#e05b7a' }}>▼{pick.cons.length}</span>
                {pick.summary && <div style={{ color: '#a9b3c1' }}>{pick.summary}</div>}
                {pick.type && <div style={{ color: '#8b95a5' }}>전형: {pick.type}</div>}
              </div>
            )}
            {(() => {
              const eh = ehFor(x);
              if (!eh || (!eh.eTxt && !eh.hTxt)) return null;
              return (
                <div style={{ fontSize: 11.5, background: 'rgba(212,166,64,0.10)', borderRadius: 6, padding: 8, marginBottom: 8, lineHeight: 1.6 }}>
                  {eh.eTxt && <div>영어 {myE}등급 → <b style={{ color: eh.eBad ? '#e08a4b' : '#3fb27f' }}>{eh.eTxt}</b></div>}
                  {eh.hTxt && <div>한국사 {myH}등급 → <b style={{ color: eh.hBad ? '#e08a4b' : '#3fb27f' }}>{eh.hTxt}</b></div>}
                  <div style={{ color: '#8b95a5' }}>유웨이 «내 환산점수»에는 이미 들어 있는 값 — 점수 차이가 어디서 나는지 보는 참고용</div>
                </div>
              );
            })()}
            {[['univ', '대학'], ['unit', '모집단위'], ['cut', '유웨이 지원가능점수'], ['mine', '내 환산점수']].map(([k, l]) => (
              <label key={k} style={{ display: 'block', fontSize: 12, marginBottom: 6 }}>{l}<br />
                <input style={{ ...inp, width: '100%' }} value={x[k] || ''} onChange={(e) => upd(gr, k, e.target.value)} />
              </label>
            ))}
            <label style={{ display: 'block', fontSize: 12 }}>메모<br /><textarea rows={2} style={{ ...inp, width: '100%' }} value={x.memo || ''} onChange={(e) => upd(gr, 'memo', e.target.value)} /></label>
            {diff != null && <div style={{ marginTop: 8, fontWeight: 700, color: v.c }}>차이 {diff > 0 ? '+' : ''}{diff} → {v.t}</div>}
            {warns.length > 0 && (
              <div style={{ marginTop: 8, fontSize: 11.5, background: 'rgba(224,153,63,0.12)', borderRadius: 6, padding: 8 }}>
                <b>⚠ 자료집에 나온 변경 사항</b>
                {warns.map((w, i) => <div key={i} style={{ marginTop: 4 }}><span style={{ color: '#e0993f' }}>{w.title}</span> — {w.text}</div>)}
              </div>
            )}
          </div>
        ))}
      </div>
      {(student || college.length > 0) && (
        <div style={{ ...box }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <span style={{ fontSize: 18, fontWeight: 800 }}>🏫 전문대</span>
            <span style={{ fontSize: 12, color: '#8b95a5' }}>전문대 정시는 가·나·다군 제한 없이 여러 곳 지원할 수 있어 한 칸에 모읍니다.</span>
          </div>
          {student && (collegePicks.length ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
              <select style={{ ...inp, minWidth: 320 }} value="" onChange={(e) => addCollege(e.target.value)}>
                <option value="">📌 담은 전문대 후보에서 불러오기 ({collegePicks.length}개)</option>
                {collegePicks.map((p) => <option key={p.key} value={p.key} disabled={college.some((c) => c.pickKey === p.key)}>{p.band || '-'} · {p.univ} {p.dept} · {p.type}{p.basis ? ` · ${p.basis}` : ''}</option>)}
              </select>
              <button className="btn" onClick={addAllCollege}>📌 담은 전문대 후보 모두 불러오기</button>
            </div>
          ) : <div style={{ fontSize: 11.5, color: '#8b95a5', marginBottom: 8 }}>📌 담은 전문대 후보 없음 — «전문대 찾기» 탭에서 ☆로 담으면 여기서 불러옵니다</div>)}
          {collegeLines.length > 0 && (
            <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12.5 }}>
              <thead><tr>{['판정', '대학', '학과', '전형', '작년 합격자 등급과 비교', '2027 확인', '메모', ''].map((h) => <th key={h} style={{ textAlign: 'left', padding: '5px 6px', borderBottom: '1px solid #2a3140', fontSize: 12, whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
              <tbody>{collegeLines.map(({ c, pick }, i) => (
                <tr key={c.pickKey || i} style={{ borderBottom: '1px solid #222a36' }}>
                  <td style={{ padding: '5px 6px', fontWeight: 700, color: BAND_COLOR[pick?.band] || '#8b95a5', whiteSpace: 'nowrap' }}>{pick?.band || '-'}</td>
                  <td style={{ padding: '5px 6px' }}>{c.univ}</td>
                  <td style={{ padding: '5px 6px' }}>{c.dept}</td>
                  <td style={{ padding: '5px 6px', color: '#8b95a5' }}>{c.type}</td>
                  <td style={{ padding: '5px 6px' }}>{cg(pick) || <span style={{ color: '#8b95a5' }}>후보에서 빠진 학과</span>}
                    {pick && <span style={{ marginLeft: 6, whiteSpace: 'nowrap' }}><span style={{ color: '#3fb27f' }}>▲{pick.pros.length}</span> <span style={{ color: '#e05b7a' }}>▼{pick.cons.length}</span></span>}</td>
                  <td style={{ padding: '5px 6px', color: '#e0993f' }}>{pick?.chg || ''}</td>
                  <td style={{ padding: '5px 6px', minWidth: 160 }}><input style={{ ...inp, width: '100%', padding: '3px 6px' }} value={c.memo || ''} onChange={(e) => setCollege(college.map((y, j) => (j === i ? { ...y, memo: e.target.value } : y)))} /></td>
                  <td style={{ padding: '5px 6px' }}><button type="button" title="조합에서 빼기" onClick={() => setCollege(college.filter((_, j) => j !== i))} style={{ background: 'none', border: 0, color: '#e05b7a', cursor: 'pointer' }}>✕</button></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
      <div style={{ ...box, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <StudentPicker value={student} onChange={(s) => setStudent(s ? { id: s.id, name: s.name, school: s.school || '' } : null)} style={inp} />
        <button className="btn" onClick={save}>학생 기록에 저장</button>
        {student && <button className="btn" disabled={!(picks?.items || []).some((p) => p.kind !== 'college')} onClick={fillMains} title="담은 후보에서 군마다 주력(소신 중 유리한 점이 많은 학과, 없으면 안정·적정 1위)을 골라 채웁니다">📌 담은 후보로 군별 주력 채우기</button>}
        <button className="btn" onClick={() => { if (confirm('세 군 입력을 모두 지울까요?')) setPlan({}); }}>비우기</button>
        <span style={{ fontSize: 12, color: '#8b95a5' }}>{msg}</span>
      </div>
    </>
  );
}

export default function JeongsiGuide({ onAuthError }) {
  const [g, setG] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [saved] = useState(() => { try { return JSON.parse(localStorage.getItem(PLAN_KEY)) || {}; } catch { return {}; } });
  // 학생 보드 «🎯 합격 판정 보기»로 들어오면 그 탭부터(한 번만 — 아래 저장 때 openTab 은 빠진다)
  const [tab, setTab] = useState(saved.openTab || 'strategy');
  const [sc, setSc] = useState(saved.sc || {});
  const [plan, setPlan] = useState(saved.plan || {});
  // 지금 보고 있는 학생·시험(학생 줄에서 고름) — 새로고침해도 이어서 본다
  const [student, setStudent] = useState(saved.student || null);
  const [exam, setExam] = useState(saved.exam || '2027 수능');
  useEffect(() => { try { localStorage.setItem(PLAN_KEY, JSON.stringify({ sc, plan, student, exam })); } catch { /* 저장소 막힘 */ } }, [sc, plan, student, exam]);
  // 📌 학생별 정시 지원 후보(판정·전문대 표에서 ☆로 담음) — 두 탭과 조합 탭이 같은 목록을 본다
  const picks = useJeongsiPicks(student, exam);
  useRescorePicks({ picks, sc, sections: g?.sections, student, onAuthError });

  useEffect(() => {
    fetch(`${API_BASE}/api/jeongsi/guide`, { headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}` } })
      .then(async (r) => {
        if (r.status === 401) { onAuthError?.(); return null; }
        const j = await r.json();
        if (!j.success) throw new Error(j.message || '정시 가이드를 불러오지 못했습니다');
        return j;
      })
      .then((j) => j && setG(j))
      .catch((e) => setErr(e.message));
  }, [onAuthError]);

  const byPrefix = useMemo(() => (pre) => (g?.sections || []).filter((s) => pre.some((p) => s.id.startsWith(p))), [g]);
  if (err) return <div style={{ padding: 30 }}><h2>🎯 정시 가이드</h2><p style={{ color: '#e05b7a' }}>{err}</p></div>;
  if (!g) return <div style={{ padding: 30 }}>정시 가이드 자료를 불러오는 중…</div>;

  return (
    <div style={{ padding: '24px 28px', maxWidth: 1400 }}>
      <h2 style={{ margin: '0 0 4px' }}>🎯 2027 정시 가이드 <span style={{ fontSize: 12, color: '#d4a640', border: '1px solid #d4a640', borderRadius: 10, padding: '1px 8px', verticalAlign: 'middle' }}>패스파인더 전용</span></h2>
      <div style={{ fontSize: 12, color: '#8b95a5', marginBottom: 14 }}>{g.source} · {g.notice}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {TABS.map((t) => (
          <button key={t.k} className={`nav-item ${tab === t.k ? 'active' : ''}`} style={{ width: 'auto', padding: '6px 12px' }} onClick={() => setTab(t.k)}>{t.label}</button>
        ))}
      </div>

      {tab === 'strategy' && g.summaries.map((s) => (
        <details key={s.id} open={s.id === 'part2'} style={box}>
          <summary style={{ cursor: 'pointer', fontWeight: 700 }}>{s.title}</summary>
          <div style={{ marginTop: 8 }} dangerouslySetInnerHTML={{ __html: mdPreview(s.md) }} />
        </details>
      ))}

      {['score', 'reflect', 'predict', 'college', 'plan'].includes(tab) && (
        <JeongsiStudentBar student={student} setStudent={setStudent} exam={exam} setExam={setExam} sc={sc} setSc={setSc} />
      )}
      {['predict', 'college', 'plan'].includes(tab) && <PicksPanel picks={picks} sc={sc} exam={exam} plan={plan} sections={g?.sections} />}
      {tab === 'score' && <ScoreTab g={g} sc={sc} setSc={setSc} />}
      {tab === 'reflect' && <ReflectTab g={g} sc={sc} setSc={setSc} />}
      {tab === 'predict' && <UnivPredictTab sc={sc} setSc={setSc} onAuthError={onAuthError} sections={g?.sections} student={student} exam={exam} picks={picks} />}
      {tab === 'college' && <CollegeTab sc={sc} setSc={setSc} onAuthError={onAuthError} picks={picks} sections={g?.sections} />}
      {tab === 'plan' && <PlanTab g={g} plan={plan} setPlan={setPlan} student={student} setStudent={setStudent} picks={picks} sc={sc} />}

      {['changes', 'special', 'all'].includes(tab) && (
        <div style={{ ...box, display: 'flex', gap: 8, alignItems: 'center' }}>
          <input style={{ ...inp, width: 260 }} placeholder="대학·학과·키워드로 거르기" value={q} onChange={(e) => setQ(e.target.value)} />
          <span style={{ fontSize: 12, color: '#8b95a5' }}>모든 표에서 이 글자가 들어간 행만 보여 줍니다.</span>
        </div>
      )}
      {tab === 'changes' && byPrefix(['univ-changes', 'group-change', 'group-count', 'area-change', 'math-sci', 'hakseng-ratio', 'selection-method', 'english-grade', 'history-grade', 'school-violence', 'quota-by-period', 'med-quota']).map((s) => <SectionTable key={s.id} sec={s} q={q} />)}
      {tab === 'special' && byPrefix(['med', 'dent', 'pharm', 'contract', 'new-dept', 'free-major']).filter((s) => s.id !== 'med-quota').map((s) => <SectionTable key={s.id} sec={s} q={q} />)}
      {tab === 'all' && g.sections.map((s) => <SectionTable key={`${s.part}-${s.id}`} sec={s} q={q} maxH={360} />)}
    </div>
  );
}
