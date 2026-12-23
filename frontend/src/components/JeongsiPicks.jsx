import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { mdPreview } from '../mdPreview';
import { readBrand } from '../brand';
import { engHisGrades } from './JeongsiScore';
import { engHisAt } from './JeongsiGuide';
import { collegeSuneungGrades, loadJeongsiData, rescoreItems } from './JeongsiPredict';
import { probText } from './collegeJudge';

// 📌 정시 지원 후보 — 합격 판정(4년제)·전문대 찾기 표에서 «☆ 담기»로 고른 학과를 학생별로 저장하고(ef_jeongsi_picks),
// 군별 정리 초안(규칙) → AI 로 다듬기 → 학생 기록(«정시 상담»)에 남긴다.
// 저장: GET/PUT /api/board/students/:id/jeongsi-picks (담기·지우기·메모·정리 글을 고칠 때마다 잠깐 뒤 자동 저장)

const tok = () => localStorage.getItem('ef_token');
const box = { background: 'var(--card, #161b22)', border: '1px solid var(--border, #2a3140)', borderRadius: 10, padding: 14, marginBottom: 12 };
const inp = { background: 'var(--bg2, #0f141b)', color: 'inherit', border: '1px solid var(--border, #2a3140)', borderRadius: 6, padding: '6px 8px' };
const aiCreds = () => {
  const model = localStorage.getItem('ef_model') || 'claude';
  const group = model.startsWith('gemini') ? 'gemini' : model.startsWith('gpt') || model.startsWith('o') ? 'gpt' : 'claude';
  const keyName = { claude: 'ef_apikey', gemini: 'ef_geminikey', gpt: 'ef_gptkey' }[group];
  return { model, group, apiKey: localStorage.getItem(keyName) };
};
const sg = (x) => (x == null ? '' : `${x > 0 ? '+' : ''}${Math.round(x * 10) / 10}`);

// ── 계열(학과 이름 낱말로 가름 — 한 학과가 두 계열에 걸칠 수 있음) ──
export const FIELDS = [
  { k: 'hum', label: '인문', re: /국어|국문|영어|영문|문학|사학|역사|철학|어문|언어|일어|일문|중어|중문|독어|독문|불어|불문|노어|서어|인문|한문|문헌|고고|미술사|종교|신학|기독/ },
  { k: 'soc', label: '사회·상경', re: /경영|경제|행정|정치|사회|법|미디어|언론|신문|방송|광고|홍보|무역|회계|세무|금융|심리|복지|관광|호텔|부동산|통상|지리|국제|글로벌|비즈니스|마케팅|물류|소비자|아동|가족|문헌정보|외교|경찰|군사|국방/ },
  { k: 'nat', label: '자연', re: /수학|물리|화학|생명|생물|지구|통계|천문|해양|환경|식품|영양|농|원예|산림|동물|자연|과학|바이오|축산|조경|의류/ },
  { k: 'eng', label: '공학', re: /공학|공과|기계|전자|전기|컴퓨터|소프트웨어|정보|건축|토목|신소재|재료|화공|산업|인공지능|AI|반도체|데이터|로봇|자동차|항공|우주|조선|에너지|IT|ICT|모빌리티|시스템|통신|보안|게임|융합|원자력|미래자동차/ },
  { k: 'med', label: '의약·보건', re: /의예|의학|치의|한의|약학|약과|간호|수의|보건|물리치료|작업치료|임상|방사선|치위생|치기공|재활|언어치료|응급|안경|의료|뷰티|피부/ },
  { k: 'edu', label: '교육', re: /교육|사범|초등/ },
  { k: 'art', label: '예체능', re: /체육|스포츠|음악|미술|디자인|예술|무용|연극|영화|실용음악|성악|작곡|피아노|공연|만화|애니|사진|조형|패션|태권|골프|레저/ },
  { k: 'free', label: '자유전공·광역', re: /자유전공|자율전공|광역|무전공|자유학부|통합선발|계열$/ },
];
export const inField = (dept, k) => { const f = FIELDS.find((x) => x.k === k); return !f || f.re.test(String(dept || '')); };
// «경영, 경제» 처럼 쉼표로 여러 낱말을 넣으면 하나라도 들어간 학과
export const matchQ = (text, q) => {
  const ts = String(q || '').split(/[,，]/).map((t) => t.trim()).filter(Boolean);
  return !ts.length || ts.some((t) => text.includes(t));
};

// 대학 여러 곳 고르기(칩) — 이름 일부를 치고 목록에서 고르거나 Enter
export function UnivChips({ all, value, onChange, placeholder = '대학 고르기(여러 곳)' }) {
  const [t, setT] = useState('');
  const id = useMemo(() => `univ-list-${Math.random().toString(36).slice(2, 8)}`, []);
  const add = (name) => {
    const hit = all.includes(name) ? name : all.find((u) => u.includes(name));
    if (hit && !value.includes(hit)) onChange([...value, hit]);
    setT('');
  };
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
      {value.map((u) => (
        <span key={u} style={{ fontSize: 12, background: '#24344a', borderRadius: 12, padding: '3px 8px' }}>
          {u} <button type="button" onClick={() => onChange(value.filter((x) => x !== u))} style={{ background: 'none', border: 0, color: '#e05b7a', cursor: 'pointer', padding: 0 }}>✕</button>
        </span>
      ))}
      <input list={id} style={{ ...inp, width: 170 }} placeholder={placeholder} value={t}
        onChange={(e) => { const v = e.target.value; if (all.includes(v)) add(v); else setT(v); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && t.trim()) { e.preventDefault(); add(t.trim()); } }} />
      <datalist id={id}>{all.filter((u) => !value.includes(u) && (!t || u.includes(t))).slice(0, 80).map((u) => <option key={u} value={u} />)}</datalist>
      {value.length > 0 && <button type="button" className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => onChange([])}>대학 선택 풀기</button>}
    </span>
  );
}

// 표의 한 줄 → 저장할 후보
export function pickKey(r, kind) {
  return kind === 'college' ? `c|${r.univ}|${r.dept}|${r.type}|${r.dayNight || ''}` : `u|${r.unvCd}|${r.group2026 || r.group}|${r.type}|${r.dept}`;
}
export function pickFromRow(r, kind) {
  const an = r.an || {};
  const chg = kind === 'college'
    ? (r.ch?.items || []).map((c) => c.title).join(', ')
    : r.ch?.move ? `모집군 이동 ${r.ch.move.from}→${r.ch.move.to}` : r.ch?.items?.length ? '2027 반영 방법 변경' : '';
  return {
    key: pickKey(r, kind), kind, univ: r.univ, dept: r.dept, type: r.type, group: kind === 'college' ? '' : r.group,
    region: r.region, est: r.est, band: r.b?.label || r.hold?.band || '', basis: r.basis || '', unit: kind === 'college' ? r.unit || '' : '',
    diff: kind === 'college' ? null : r.diff, cut: kind === 'college' ? null : r.pct70, avg: r.avg ?? null, min: r.min ?? null,
    rate: r.rate ?? null, recruit: kind === 'college' ? r.quota27 ?? null : r.recruit ?? null, my: kind === 'college' ? r.my ?? null : null,
    prob: r.prob ?? null, recruitYear: kind === 'college' ? 2027 : 2026,
    summary: an.summary || '', pros: an.pros || [], cons: an.cons || [], notes: an.notes || [], chg, memo: '',
    addedAt: new Date().toISOString().slice(0, 16),
  };
}

// 학생 한 명의 후보 목록 — 학생이 바뀌면 불러오고, 바뀌면 잠깐 뒤 저장
export function useJeongsiPicks(student, exam) {
  const [items, setItems] = useState([]);
  const [reco, setReco] = useState('');
  const [status, setStatus] = useState('');
  const [shared, setShared] = useState(null); // 학생에게 공개한 글 {shared_reco, shared_exam, shared_at}
  const [rescored, setRescored] = useState(''); // «성적이 바뀌어 n개 판정을 다시 계산» 안내
  const loadedFor = useRef(null);
  const sid = student?.id || null;
  useEffect(() => {
    loadedFor.current = null; setItems([]); setReco(''); setStatus(''); setShared(null); setRescored('');
    if (!sid) return;
    let off = false;
    fetch(`${API_BASE}/api/board/students/${sid}/jeongsi-picks`, { headers: { Authorization: `Bearer ${tok()}` } })
      .then((r) => r.json())
      .then((j) => {
        if (off) return;
        if (!j.success) { setStatus(j.message || '후보를 불러오지 못했습니다'); return; }
        setItems(j.picks.items || []); setReco(j.picks.reco || '');
        setShared(j.picks.shared_reco ? j.picks : null);
        loadedFor.current = sid;
      })
      .catch((e) => !off && setStatus(e.message));
    return () => { off = true; };
  }, [sid]);
  useEffect(() => {
    if (!sid || loadedFor.current !== sid) return;
    setStatus('저장 중…');
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${API_BASE}/api/board/students/${sid}/jeongsi-picks`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}` },
          body: JSON.stringify({ exam, items, reco }),
        });
        const j = await r.json();
        setStatus(j.success ? `저장됨 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : (j.message || '저장 실패'));
      } catch (e) { setStatus(`저장 실패: ${e.message}`); }
    }, 700);
    return () => clearTimeout(t);
  }, [items, reco, sid, exam]);
  const keys = useMemo(() => new Set(items.map((x) => x.key)), [items]);
  return {
    student, items, reco, setReco, status, shared, setShared, rescored, has: (k) => keys.has(k),
    loaded: !!sid && loadedFor.current === sid,
    replaceItems: (next, n) => { setItems(next); setRescored(`성적이 바뀌어 담은 후보 ${n}개의 판정을 다시 계산했습니다 (${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })})`); },
    toggle: (r, kind) => {
      if (!sid) { alert('위 «학생» 줄에서 학생을 먼저 고르세요 — 고른 학과는 그 학생에게 저장됩니다.'); return; }
      const k = pickKey(r, kind);
      setItems((xs) => (xs.some((x) => x.key === k) ? xs.filter((x) => x.key !== k) : [...xs, pickFromRow(r, kind)]));
    },
    remove: (k) => setItems((xs) => xs.filter((x) => x.key !== k)),
    update: (k, patch) => setItems((xs) => xs.map((x) => (x.key === k ? { ...x, ...patch } : x))),
    clear: () => setItems([]),
  };
}

export const BAND_ORDER = ['안정', '적정', '소신', '상향', '어려움', '평균 안', '최저 안', '최저 근처', '최저 밖', '실기·면접 반영'];
export const BAND_COLOR = { 안정: '#3fb27f', 적정: '#7cc46b', 소신: '#d4a640', 상향: '#e08a4b', 어려움: '#e05b7a', '평균 안': '#3fb27f', '최저 안': '#7cc46b', '최저 근처': '#d4a640', '최저 밖': '#e05b7a', '실기·면접 반영': '#d4a640' };
export const bandRank = (b) => { const i = BAND_ORDER.indexOf(b); return i < 0 ? 99 : i; };

// 군 하나에서 주력·안전판 고르기(규칙): 안정·적정이 있으면 소신 중 (유리−불리)가 큰 학과를 주력으로, 안정·적정 1위를 안전판으로.
// 소신이 없으면 안정·적정 1위가 주력. 둘 다 없으면 상향 중에서.
export function firstChoice(xs) {
  const sc2 = (x) => (x.pros?.length || 0) - (x.cons?.length || 0);
  const safe = xs.filter((x) => ['안정', '적정', '평균 안', '최저 안'].includes(x.band)).sort((a, b) => sc2(b) - sc2(a) || (a.diff ?? 0) - (b.diff ?? 0));
  const reach = xs.filter((x) => ['소신', '최저 근처'].includes(x.band)).sort((a, b) => sc2(b) - sc2(a) || (b.diff ?? 0) - (a.diff ?? 0));
  const rest = xs.filter((x) => !safe.includes(x) && !reach.includes(x)).sort((a, b) => (b.diff ?? -99) - (a.diff ?? -99));
  return { main: reach[0] && safe.length ? reach[0] : safe[0] || reach[0] || rest[0] || null, backup: safe[0] || null };
}

// 정리 글 → Word·PDF 파일 내려받기(정시 가이드·학생 관리 보드 함께 씀)
export async function exportReco({ markdown, format, studentName, exam }) {
  const res = await fetch(`${API_BASE}/api/jeongsi-picks/export`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}` },
    body: JSON.stringify({ markdown, format, studentName, exam, brand: readBrand() }),
  });
  if (!res.ok) { let j = null; try { j = await res.json(); } catch { /* */ } throw new Error(j?.message || `파일 만들기 실패 (HTTP ${res.status})`); }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `${studentName} 정시 지원 추천${exam ? ` (${exam})` : ''}.${format === 'pdf' ? 'pdf' : 'docx'}`.replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 규칙으로 만드는 정리 초안 — 숫자·근거는 저장된 후보 그대로. AI 다듬기는 이 글만 보고 쓴다.
// 조합 탭 진단과 같은 기준(유웨이 지원가능점수와의 차이)
const ywVerdict = (d) => (d == null ? '' : d >= 0 ? '합격권(안정·적정)' : d >= -3 ? '추합 가능권(소신)' : '상향(불합격 위험)');
const numOf = (v) => { const m = String(v ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

export function buildDraft({ student, exam, sc, items, plan = {}, sections = null }) {
  const L = [];
  const v = (k) => (sc?.[k] ? String(sc[k]) : '');
  L.push(`# ${student?.name || '학생'} 정시 지원 후보 정리 (${exam || ''}, ${new Date().toLocaleDateString('ko-KR')})`, '');
  // 영어·한국사: 성적표 등급 우선, 원점수만 있으면 2027 등급컷으로 — 판정 탭과 같은 값
  const { eng: myE, his: myH } = engHisGrades(sc || {}, sections);
  const cg = collegeSuneungGrades(sc || {}, sections);
  const cgAuto = cg.top2 ?? cg.all;
  // 대학별 영어 점수·한국사 만점/감점(유웨이 표) — 분교는 본교 줄과 섞일 수 있어 뺀다
  const ehLine = (univ, unit) => {
    if (!sections || (!myE && !myH) || /\((?!서울)/.test(univ || '')) return '';
    const eh = engHisAt(sections, univ, unit, myE, myH);
    return [eh.eTxt && `영어 ${myE}등급 ${eh.eTxt}`, eh.hTxt && `한국사 ${myH}등급 ${eh.hTxt}`].filter(Boolean).join(' · ');
  };
  // 담을 때 적힌 영어·한국사 줄은 그때 등급 기준 — 지금 등급과 다르면 뺀다
  const fresh = (t) => { const m = t.match(/^(영어|한국사) (\d)등급/); return !m || Number(m[2]) === (m[1] === '영어' ? myE : myH); };
  // 전문대 후보의 «내 등급»은 지금 성적 기준(직접 넣은 값 → 자동값 → 담을 때 값)
  const isPct = (x) => x.unit === '백분위' || x.unit === '점수';
  const cgPct = numOf(sc?.cgPct) ?? cg.pct.top2 ?? cg.pct.all;
  const collegeMy = (x) => { const now = isPct(x) ? (x.basis === '수능' ? cgPct : null) : x.basis === '수능' ? (numOf(sc?.cgSn) ?? cgAuto) : x.basis === '학생부' ? numOf(sc?.cgHs) : null; return now ?? x.my ?? null; };
  const score = [v('kPct') && `국어 백분위 ${v('kPct')}`, v('mPct') && `수학 백분위 ${v('mPct')}`, v('tPct') && `탐구 백분위(평균) ${v('tPct')}`,
    myE && `영어 ${myE}등급${!v('eng') && v('engRaw') ? `(원점수 ${v('engRaw')})` : ''}`, myH && `한국사 ${myH}등급${!v('hisGrade') && v('hisRaw') ? `(원점수 ${v('hisRaw')})` : ''}`, v('mathSel') && `수학 선택 ${v('mathSel')}`,
    (v('inq1Name') || v('inq2Name')) && `탐구 ${[v('inq1Name'), v('inq2Name')].filter(Boolean).join('·')}`,
    v('cgSn') ? `(전문대) 수능 평균 ${v('cgSn')}등급` : cgAuto != null && items.some((x) => x.kind === 'college') && `(전문대) 수능 평균 ${cgAuto}등급(자동: ${cg.top2 != null ? '상위 2개' : '전체'} 평균)`,
    cgPct != null && items.some((x) => x.kind === 'college' && isPct(x)) && `(전문대) 수능 평균 백분위 ${cgPct}${v('cgPct') ? '' : '(자동)'}`,
    v('cgHs') && `(전문대) 학생부 평균 ${v('cgHs')}등급`].filter(Boolean);
  if (score.length) L.push(`**성적**: ${score.join(' · ')}`, '');
  // 🧩 가·나·다군 조합 탭에서 선생님이 정한 지원안 — 담은 후보보다 우선하는 최종 선택
  const findPick = (e, kind) => items.find((x) => (e.pickKey && x.key === e.pickKey) || (x.kind === kind && x.univ === e.univ && x.dept === (e.unit ?? e.dept)));
  const planGroups = ['가', '나', '다'].map((g) => ({ g, e: plan?.[g] || {} })).filter(({ e }) => e.univ);
  const planCollege = Array.isArray(plan?.college) ? plan.college : [];
  const chosen = new Set();
  const warn = [];
  if (planGroups.length || planCollege.length) {
    L.push('## 🧩 조합 탭 최종 지원안 (선생님 선택)');
    if (planGroups.length) {
      L.push('| 군 | 대학 | 모집단위 | 유웨이 지원가능점수 | 내 환산점수 | 차이 | 유웨이 진단 | 어디가 판정(작년 70%컷) | 영어·한국사 | 메모 |', '|---|---|---|---|---|---|---|---|---|---|');
      for (const g of ['가', '나', '다']) {
        const e = plan?.[g] || {};
        if (!e.univ) { L.push(`| ${g}군 | (비어 있음) | | | | | | | | |`); warn.push(`조합 탭 ${g}군이 비어 있습니다 — 최종 지원안에서 한 군이 빠졌습니다.`); continue; }
        const pk = findPick(e, 'univ');
        if (pk) chosen.add(pk.key);
        const d = numOf(e.mine) != null && numOf(e.cut) != null ? Math.round((numOf(e.mine) - numOf(e.cut)) * 100) / 100 : null;
        L.push(`| ${g}군 | ${e.univ} | ${e.unit || ''} | ${e.cut || ''} | ${e.mine || ''} | ${d == null ? '' : sg(d)} | ${ywVerdict(d)} | ${pk ? `${pk.band}${pk.diff != null ? ` (${sg(pk.diff)})` : ''}${pk.prob != null ? ` · ${probText(pk.prob)}` : ''}` : '담은 후보에 없음'} | ${ehLine(e.univ, e.unit) || '-'} | ${String(e.memo || '').replace(/\|/g, '/')} |`);
        if (d != null && d < -3) warn.push(`조합 탭 ${g}군 «${e.univ} ${e.unit || ''}»은 유웨이 지원가능점수와의 차이가 ${sg(d)}점인 상향입니다 — 같은 군에 안전판이 없으면 위험합니다.`);
        if (pk && ['안정', '적정'].includes(pk.band) && d != null && d < -3) warn.push(`${g}군 «${e.univ} ${e.unit || ''}»: 어디가 작년 70%컷으로는 ${pk.band}인데 유웨이는 상향 — 올해 반영비율·환산 방식에서 불리할 수 있으니 유웨이 쪽을 더 무겁게 보세요.`);
        if (d == null) warn.push(`조합 탭 ${g}군 «${e.univ} ${e.unit || ''}»에 유웨이 지원가능점수·내 환산점수가 비어 있습니다 — 입시매니저 점수로 한 번 더 확인하세요.`);
        if (pk && ['상향', '어려움'].includes(pk.band) && d != null && d >= 0) warn.push(`${g}군 «${e.univ} ${e.unit || ''}»: 유웨이는 합격권인데 어디가 작년 70%컷으로는 ${pk.band} — 두 자료가 엇갈리니 반영비율·변경 사항을 확인하세요.`);
      }
    }
    if (planCollege.length) {
      L.push('', `전문대 지원안 ${planCollege.length}곳:`);
      planCollege.forEach((c) => {
        const pk = findPick(c, 'college');
        if (pk) chosen.add(pk.key);
        L.push(`- ${c.univ} ${c.dept} (${c.type || ''})${pk?.band ? ` — ${pk.band}` : ''}${c.memo ? ` · 메모: ${c.memo}` : ''}`);
      });
    }
    L.push('', '아래 군별 후보 목록에서 ✅ 표시가 조합 탭에서 고른 학과입니다.', '');
  }
  const pickLine = (x, i) => {
    const nums = x.kind === 'college'
      ? [x.basis && `${x.basis} 기준`, collegeMy(x) != null && `내 ${isPct(x) ? `백분위 ${collegeMy(x)}` : `${collegeMy(x)}등급`}${x.my != null && collegeMy(x) !== x.my ? `(판정은 담을 때 ${x.my} 기준)` : ''}`, x.avg != null && `합격자 평균 ${x.avg}${x.unit === '점수' ? '(단위 미공개, 추정)' : ''}`, x.min != null && `최저 ${x.min}`]
      : [x.diff != null && `컷 대비 ${sg(x.diff)}`, x.cut != null && `70%컷 ${x.cut}`];
    const meta = [x.prob != null && `합격 가능성 ${probText(x.prob)}`, ...nums, x.rate > 0 && `경쟁률 ${x.rate}:1`, x.recruit != null && (x.kind === 'college' ? (x.recruitYear === 2027 ? `2027 정시 계획 ${x.recruit}명${x.recruit ? '' : '(수시 이월로만 모집)'}` : '') : x.recruit > 0 && `2026 모집 ${x.recruit}명`), x.est, x.region].filter(Boolean).join(' · ');
    const out = [`${i + 1}. ${chosen.has(x.key) ? '✅ ' : ''}**${x.univ} ${x.dept}** (${x.type || ''}) — ${x.band || '판정 없음'}${meta ? ` · ${meta}` : ''}`];
    x.pros.filter(fresh).slice(0, 4).forEach((t) => out.push(`   - 👍 ${t}`));
    // 2027 변경은 아래 🔄 한 줄로 모은다(표의 «2027 칸을 눌러» 안내는 글에서 뺌)
    x.cons.filter((t) => fresh(t) && !/^2027 (반영 방법 변경|모집군 이동)/.test(t)).slice(0, 4).forEach((t) => out.push(`   - ⚠ ${t}`));
    const eh = x.kind === 'college' ? '' : ehLine(x.univ, x.dept);
    if (eh) out.push(`   - 🔤 ${eh}`);
    if (x.chg) out.push(`   - 🔄 ${x.chg} — 모집요강 확인`);
    if (x.memo) out.push(`   - 📝 선생님 메모: ${x.memo}`);
    return out;
  };
  const univ = items.filter((x) => x.kind !== 'college');
  if (univ.length) {
    for (const g of ['가', '나', '다']) {
      const xs = univ.filter((x) => x.group === g).sort((a, b) => bandRank(a.band) - bandRank(b.band) || (b.diff ?? 0) - (a.diff ?? 0));
      L.push(`## ${g}군 (${xs.length}개)`);
      if (!xs.length) { L.push('- 담은 학과 없음', ''); warn.push(`${g}군에 담은 학과가 없습니다 — 한 군을 비우면 지원 기회가 줄어듭니다.`); continue; }
      const cnt = BAND_ORDER.slice(0, 5).map((b) => [b, xs.filter((x) => x.band === b).length]).filter(([, n]) => n).map(([b, n]) => `${b} ${n}`).join(' · ');
      L.push(`배분: ${cnt}`, '');
      xs.forEach((x, i) => L.push(...pickLine(x, i)));
      const fc = firstChoice(xs);
      const pe = plan?.[g];
      if (pe?.univ) L.push('', `→ 조합 탭 선택: **${pe.univ} ${pe.unit || ''}**${fc.main && !chosen.has(fc.main.key) ? ` (규칙 제안 주력은 ${fc.main.univ} ${fc.main.dept})` : ''}`);
      else if (fc.main) L.push('', `→ 규칙 제안: 주력 **${fc.main.univ} ${fc.main.dept}**${fc.backup && fc.backup !== fc.main ? `, 안전판 **${fc.backup.univ} ${fc.backup.dept}**` : ''}`);
      if (xs.every((x) => ['상향', '어려움'].includes(x.band))) warn.push(`${g}군은 상향·어려움만 담겼습니다 — 적정 이상 학과를 하나는 같이 보세요.`);
      if (xs.length >= 2 && xs.every((x) => x.band === '안정')) warn.push(`${g}군은 안정만 담겼습니다 — 한 단계 높은 소신 지원도 검토해 보세요.`);
      if (g === '다' && xs.some((x) => ['상향', '어려움'].includes(x.band))) warn.push('다군은 모집 인원이 적고 경쟁률이 높아 상향보다 적정·소신이 낫습니다(유웨이 분석자료).');
      L.push('');
    }
  }
  const col = items.filter((x) => x.kind === 'college').sort((a, b) => bandRank(a.band) - bandRank(b.band));
  if (col.length) {
    L.push(`## 전문대 (${col.length}개) — 전문대 정시는 군 제한 없이 여러 곳 지원 가능`);
    col.forEach((x, i) => L.push(...pickLine(x, i)));
    L.push('');
  }
  const chgs = items.filter((x) => x.chg);
  L.push('## 군 배분 진단');
  if (warn.length) warn.forEach((w) => L.push(`- ${w}`)); else L.push('- 군마다 학과가 담겨 있고 한쪽으로 치우치지 않았습니다.');
  L.push('', '## 원서 전 확인할 것');
  if (chgs.length) chgs.forEach((x) => L.push(`- ${x.univ} ${x.dept}: ${x.chg}`));
  L.push('- 대학별 환산점수·지원가능점수는 원서 접수 직전 다시 확인', '- 판정은 작년(2026) 입결 기준 — 올해 지원자 수·모집 인원 변화에 따라 달라질 수 있음');
  return L.join('\n');
}

export function PicksPanel({ picks, sc, exam, plan, sections }) {
  const { student, items, reco, setReco, status, remove, update, clear, rescored } = picks;
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('edit');
  const [dl, setDl] = useState(''); // 내려받는 중인 형식
  if (!student) {
    return <div style={{ ...box, fontSize: 12.5, color: '#8b95a5' }}>📌 학생을 고르면 표의 <b>☆</b>로 학과를 담아 그 학생의 <b>지원 후보</b>로 저장하고, 군별 추천 정리를 만들 수 있습니다.</div>;
  }
  const groups = [['가', '가군'], ['나', '나군'], ['다', '다군'], ['', '전문대']];
  const draft = () => { setReco(buildDraft({ student, exam, sc, items, plan, sections })); setView('edit'); setMsg('규칙으로 초안을 만들었습니다 — 고쳐 쓰거나 «AI로 다듬기»를 누르세요.'); };
  const polish = async () => {
    const { model, group, apiKey } = aiCreds();
    if (!apiKey) { setMsg('AI로 다듬으려면 설정에서 지금 고른 AI의 키를 등록해 주세요 (초안은 키 없이 만들 수 있습니다).'); return; }
    const base = reco.trim() ? reco : buildDraft({ student, exam, sc, items, plan, sections });
    setBusy(true); setMsg('AI가 추천 정리를 쓰는 중… (30초~1분)');
    try {
      const res = await fetch(`${API_BASE}/api/jeongsi-picks/recommend`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}`, 'x-api-key': apiKey, 'x-ai-model': group, 'x-ai-submodel': model },
        body: JSON.stringify({ draft: base }),
      });
      if (!(res.headers.get('content-type') || '').includes('text/event-stream')) { let j = null; try { j = await res.json(); } catch { /* */ } throw new Error(j?.message || `서버 응답 오류 (HTTP ${res.status})`); }
      const reader = res.body.getReader(); const dec = new TextDecoder();
      let buf = '', result = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop();
        for (const l of lines) if (l.startsWith('data: ')) { try { const o = JSON.parse(l.slice(6)); if (o.success !== undefined) result = o; } catch { /* */ } }
      }
      if (!result) throw new Error('서버 응답이 비었습니다 (연결 끊김)');
      if (!result.success) throw new Error(result.message || 'AI 정리 실패');
      setReco(result.text); setView('preview'); setMsg('AI가 다듬은 정리입니다 — 숫자는 후보 목록과 맞는지 확인하세요.');
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  // 지금 화면의 정리 글(고친 그대로) → Word·PDF 파일
  const download = async (format) => {
    if (!reco.trim()) { setMsg('먼저 «초안 만들기»로 정리 글을 만드세요.'); return; }
    setDl(format);
    try {
      await exportReco({ markdown: reco, format, studentName: student.name, exam });
      setMsg(`${format === 'pdf' ? 'PDF' : 'Word'} 파일을 내려받았습니다.`);
    } catch (e) { setMsg(e.message); } finally { setDl(''); }
  };
  const toRecord = async () => {
    if (!reco.trim()) { setMsg('먼저 «초안 만들기»로 정리 글을 만드세요.'); return; }
    try {
      const r = await fetch(`${API_BASE}/api/board/students/${student.id}/records`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}` },
        body: JSON.stringify({ type: '정시 상담', title: `정시 지원 추천 (${exam || ''})`, content: reco }),
      });
      const j = await r.json(); if (!j.success) throw new Error(j.message || '저장 실패');
      setMsg(`${student.name} 학생 기록에 «정시 상담 · 정시 지원 추천»으로 남겼습니다 (학생 관리 보드에서 보임).`);
    } catch (e) { setMsg(e.message); }
  };
  return (
    <details open={items.length > 0} style={{ ...box, borderColor: '#3b5b86' }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
        📌 {student.name} 지원 후보 {items.length}개 <span style={{ fontSize: 11.5, color: '#8b95a5', fontWeight: 400 }}>— 표의 ☆를 누르면 담기·빼기 · {status || '학생별로 자동 저장'}</span>
        {rescored && <div style={{ fontSize: 11.5, color: '#3fb27f', fontWeight: 400, marginTop: 2 }}>🔄 {rescored}</div>}
      </summary>
      {items.length === 0 && <div style={{ fontSize: 12.5, color: '#8b95a5', marginTop: 8 }}>아직 담은 학과가 없습니다. 아래 표에서 ☆를 눌러 담으세요.</div>}
      {items.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 10, marginTop: 10 }}>
          {groups.map(([g, label]) => {
            const xs = items.filter((x) => (g ? x.kind !== 'college' && x.group === g : x.kind === 'college')).sort((a, b) => bandRank(a.band) - bandRank(b.band));
            if (!xs.length && !g) return null;
            return (
              <div key={label} style={{ border: '1px solid #2a3140', borderRadius: 8, padding: 8 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>{label} <span style={{ fontSize: 11.5, color: '#8b95a5', fontWeight: 400 }}>{xs.length}개</span></div>
                {!xs.length && <div style={{ fontSize: 12, color: '#e0993f' }}>비어 있음</div>}
                {xs.map((x) => (
                  <div key={x.key} style={{ fontSize: 12.5, padding: '4px 0', borderTop: '1px solid #222a36' }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                      <b style={{ color: BAND_COLOR[x.band] || '#8b95a5', minWidth: 34 }}>{x.band || '-'}</b>
                      <span style={{ flex: 1 }}>{x.univ} <b>{x.dept}</b> <span style={{ color: '#8b95a5', fontSize: 11 }}>{x.type}{x.diff != null ? ` · ${sg(x.diff)}` : ''}</span></span>
                      {x.prob != null && <span style={{ fontSize: 11.5, whiteSpace: 'nowrap', fontWeight: 700 }} title="작년 입결 분포로 어림한 합격 가능성(참고)">{probText(x.prob)}</span>}
                      <span style={{ fontSize: 11, whiteSpace: 'nowrap' }}><span style={{ color: '#3fb27f' }}>▲{x.pros.length}</span> <span style={{ color: '#e05b7a' }}>▼{x.cons.length}</span></span>
                      <button type="button" title="후보에서 빼기" onClick={() => remove(x.key)} style={{ background: 'none', border: 0, color: '#e05b7a', cursor: 'pointer' }}>✕</button>
                    </div>
                    <input style={{ ...inp, width: '100%', fontSize: 11.5, padding: '3px 6px', marginTop: 3 }} placeholder="메모 (예: 학생 1지망, 기숙사 필요)" value={x.memo || ''} onChange={(e) => update(x.key, { memo: e.target.value })} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
        <button className="btn" disabled={!items.length} onClick={draft}>📝 추천 정리 초안 만들기</button>
        <button className="btn" disabled={!items.length || busy} onClick={polish}>{busy ? '⏳ 다듬는 중…' : '✨ AI로 다듬기'}</button>
        <button className="btn" disabled={!reco.trim()} onClick={toRecord}>💾 학생 기록에 남기기</button>
        <ShareRecoButton student={student} reco={reco} exam={exam} shared={picks.shared} setShared={picks.setShared} onMsg={setMsg} items={items} />
        <button className="btn" disabled={!reco.trim() || !!dl} onClick={() => download('docx')}>{dl === 'docx' ? '⏳ 만드는 중…' : '📄 Word로 받기'}</button>
        <button className="btn" disabled={!reco.trim() || !!dl} onClick={() => download('pdf')}>{dl === 'pdf' ? '⏳ 만드는 중…' : '📕 PDF로 받기'}</button>
        {reco && <button className="btn" onClick={() => setView(view === 'edit' ? 'preview' : 'edit')}>{view === 'edit' ? '👁 미리보기' : '✏️ 고치기'}</button>}
        {items.length > 0 && <button className="btn" onClick={() => { if (confirm(`${student.name} 학생의 후보 ${items.length}개를 모두 뺄까요?`)) clear(); }}>후보 비우기</button>}
        <span style={{ fontSize: 12, color: '#8b95a5' }}>{msg}</span>
      </div>
      {reco && (view === 'edit'
        ? <textarea rows={16} style={{ ...inp, width: '100%', marginTop: 10, fontSize: 12.5, lineHeight: 1.6, fontFamily: 'inherit' }} value={reco} onChange={(e) => setReco(e.target.value)} />
        : <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.7 }} dangerouslySetInnerHTML={{ __html: mdPreview(reco) }} />)}
      <div style={{ fontSize: 11, color: '#8b95a5', marginTop: 8 }}>
        초안은 담은 학과의 판정·유불리 근거로만 만들고(규칙), «AI로 다듬기»는 설정의 AI 키로 그 초안을 상담용 글로 고칩니다 — 초안에 없는 숫자는 쓰지 않게 했지만 꼭 확인하세요. 후보와 정리 글은 이 학생에게 자동 저장되고, «학생 기록에 남기기»를 누르면 학생 관리 보드 기록에도 남습니다.
      </div>
    </details>
  );
}

// ── 학생 관리 보드 학생 창: 저장된 지원 후보·추천 정리 보기(고치기는 정시 가이드에서) ──
export function StudentPicksSection({ student, S, onOpenJeongsi }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [showReco, setShowReco] = useState(false);
  const [note, setNote] = useState('');
  const [dl, setDl] = useState('');
  const sid = student?.id;
  const [rev, setRev] = useState(0);
  // 위 «성적» 칸에서 저장하면 다시 불러와 판정을 새로 계산한다
  useEffect(() => {
    const on = (e) => { if (e.detail?.studentId === sid) setRev((n) => n + 1); };
    window.addEventListener('ef-exam-scores-saved', on);
    return () => window.removeEventListener('ef-exam-scores-saved', on);
  }, [sid]);
  useEffect(() => {
    if (!sid) return;
    let off = false;
    const H = { Authorization: `Bearer ${tok()}` };
    if (!rev) setData(null);
    setErr('');
    (async () => {
      try {
        const j = await fetch(`${API_BASE}/api/board/students/${sid}/jeongsi-picks`, { headers: H }).then((r) => r.json());
        if (off) return;
        if (!j.success) { setErr(j.message || '불러오지 못했습니다'); return; }
        setData(j.picks);
        // 담을 때 성적과 지금 저장된 그 시험 성적이 다르면 판정을 다시 계산해 저장(정시 가이드와 같은 계산)
        const p = j.picks;
        if (!p?.items?.length || !p.exam) return;
        const es = await fetch(`${API_BASE}/api/board/students/${sid}/exam-scores`, { headers: H }).then((r) => r.json()).catch(() => null);
        const sc = es?.exams?.find((x) => x.exam === p.exam)?.scores;
        if (!sc || off) return;
        const D = await loadJeongsiData();
        if (off || !D.sections?.length || (!D.rowsU && !D.rowsC)) return;
        const { next, changed } = rescoreItems({ items: p.items, sc, ...D });
        if (!changed) return;
        const s = await fetch(`${API_BASE}/api/board/students/${sid}/jeongsi-picks`, {
          method: 'PUT', headers: { ...H, 'Content-Type': 'application/json' },
          body: JSON.stringify({ exam: p.exam, items: next, reco: p.reco || '' }),
        }).then((r) => r.json());
        if (off || !s.success) return;
        setData((d) => ({ ...d, ...s.picks }));
        setNote(`🔄 «${p.exam}» 성적이 바뀌어 담은 후보 ${changed}개의 판정을 다시 계산했습니다.`);
      } catch (e) { if (!off) setErr(e.message); }
    })();
    return () => { off = true; };
  }, [sid, rev]);
  const items = data?.items || [];
  const reco = data?.reco || '';
  const groups = [['가', '가군'], ['나', '나군'], ['다', '다군'], ['', '전문대']]
    .map(([g, label]) => [label, items.filter((x) => (g ? x.kind !== 'college' && x.group === g : x.kind === 'college')).sort((a, b) => bandRank(a.band) - bandRank(b.band))])
    .filter(([label, xs]) => xs.length || label !== '전문대');
  const down = async (format) => {
    setDl(format);
    try { await exportReco({ markdown: reco, format, studentName: student.name, exam: data?.exam }); } catch (e) { setErr(e.message); } finally { setDl(''); }
  };
  const when = data?.updated_at ? new Date(data.updated_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <div>
      <div style={S.sectionTitle}>📌 정시 지원 후보·추천 정리 <span style={{ fontSize: 12, fontWeight: 400, color: '#9db0bd' }}>— 정시 가이드에서 ☆로 담은 학과{when ? ` · 마지막 저장 ${when}` : ''}{data?.exam ? ` · ${data.exam}` : ''}</span></div>
      {err && <div style={{ fontSize: 12.5, color: '#e05b7a' }}>{err}</div>}
      {!data && !err && <div style={{ fontSize: 12.5, color: '#9db0bd' }}>불러오는 중…</div>}
      {data && !items.length && !reco && <div style={{ fontSize: 12.5, color: '#9db0bd' }}>아직 담은 후보가 없습니다 — 정시 가이드 «4년제 합격 판정»·«전문대 찾기»에서 ☆로 담으면 여기 보입니다.</div>}
      {items.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8, marginBottom: 8 }}>
          {groups.map(([label, xs]) => (
            <div key={label} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>{label} <span style={{ color: '#9db0bd', fontWeight: 400, fontSize: 12 }}>{xs.length}개</span></div>
              {!xs.length && <div style={{ fontSize: 12, color: '#e0993f' }}>비어 있음</div>}
              {xs.map((x) => (
                <div key={x.key} style={{ fontSize: 12.5, padding: '3px 0', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  <b style={{ color: BAND_COLOR[x.band] || '#9db0bd' }}>{x.band || '-'}</b>{x.prob != null && <span style={{ color: '#9db0bd' }}> {probText(x.prob)}</span>} {x.univ} <b>{x.dept}</b>
                  {x.diff != null && <span style={{ color: '#9db0bd' }}> ({x.diff > 0 ? '+' : ''}{x.diff})</span>}
                  {x.memo && <div style={{ color: '#9db0bd', fontSize: 11.5 }}>📝 {x.memo}</div>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {(items.length > 0 || reco) && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {reco && <button style={S.viewBtn} onClick={() => setShowReco((v) => !v)}>{showReco ? '추천 정리 접기' : '📄 추천 정리 보기'}</button>}
          {reco && <button style={S.viewBtn} disabled={!!dl} onClick={() => down('docx')}>{dl === 'docx' ? '만드는 중…' : 'Word로 받기'}</button>}
          {reco && <button style={S.viewBtn} disabled={!!dl} onClick={() => down('pdf')}>{dl === 'pdf' ? '만드는 중…' : 'PDF로 받기'}</button>}
          {reco && <ShareRecoButton items={items} student={student} reco={reco} exam={data?.exam} shared={data?.shared_reco ? data : null}
            setShared={(sh) => setData((d) => ({ ...d, shared_reco: '', shared_exam: '', shared_at: null, seen_first_at: null, seen_last_at: null, seen_count: 0, ...(sh || {}) }))}
            onMsg={setNote} className="" style={S.viewBtn} />}
          {onOpenJeongsi && <button style={S.viewBtn} onClick={() => onOpenJeongsi({ exam: data?.exam, openTab: 'plan' })}>🎯 정시 가이드에서 고치기</button>}
          {!reco && <span style={{ fontSize: 12, color: '#9db0bd' }}>추천 정리 글은 아직 없습니다 — 정시 가이드에서 «추천 정리 초안 만들기»를 누르세요.</span>}
        </div>
      )}
      {note && <div style={{ fontSize: 12.5, color: '#9db0bd', marginTop: 6 }}>{note}</div>}
      {showReco && reco && (
        <div style={{ marginTop: 8, padding: 12, borderRadius: 10, border: '1px solid rgba(255,255,255,0.08)', fontSize: 13, lineHeight: 1.7, maxHeight: 520, overflow: 'auto' }}
          dangerouslySetInnerHTML={{ __html: mdPreview(reco) }} />
      )}
    </div>
  );
}

// 학생 열람 코드로 볼 수 있게 «지금 글»을 사본으로 공개 — 이후 고친 내용은 다시 공개해야 학생에게 보인다
export async function shareReco(sid, reco, exam) {
  const r = await fetch(`${API_BASE}/api/board/students/${sid}/jeongsi-picks/share`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}` },
    body: JSON.stringify({ reco, exam, brand: readBrand() }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || '공개 실패');
  return j.shared?.shared_reco ? j.shared : null;
}
export function ShareRecoButton({ student, reco, exam, shared, setShared, onMsg, style, className = 'btn', items = [] }) {
  const [busy, setBusy] = useState(false);
  if (!student?.id) return null;
  // 공개한 뒤 성적이 바뀌어 판정이 다시 계산된 후보 — 학생이 보는 글은 공개할 때 그대로라 낡았을 수 있다
  const after = shared?.shared_at ? items.filter((x) => x.rescoredAt && new Date(x.rescoredAt) > new Date(shared.shared_at)) : [];
  const stale = shared && shared.shared_reco !== reco;
  const run = async (text) => {
    if (text && !confirm(`지금 정리 글을 ${student.name} 학생에게 공개할까요?\n학생 열람 코드로 이 글과 Word·PDF를 볼 수 있습니다. 선생님 메모·내부 판단도 글에 있으면 그대로 보입니다.\n이후 고친 내용은 «다시 공개»해야 학생에게 보입니다.`)) return;
    if (!text && !confirm(`${student.name} 학생에게 공개한 추천 정리를 내릴까요?`)) return;
    setBusy(true);
    try { const sh = await shareReco(student.id, text, exam); setShared(sh); onMsg?.(sh ? '학생에게 공개했습니다 — 학생 열람 코드 화면에 «정시 지원 추천»으로 보입니다.' : '학생 공개를 내렸습니다.'); }
    catch (e) { onMsg?.(e.message); } finally { setBusy(false); }
  };
  const when = shared?.shared_at ? new Date(shared.shared_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <>
      <button className={className} style={style} disabled={busy || !reco.trim()} onClick={() => run(reco)}
        title="학생 열람 코드 화면에 이 글을 보여 줍니다">
        {busy ? '⏳…' : shared ? (stale ? '👀 고친 글로 다시 공개' : `👀 학생 공개 중 (${when})`) : '👀 학생에게 공개'}
      </button>
      {shared && <button className={className} style={style} disabled={busy} onClick={() => run('')}>공개 내리기</button>}
      {shared && <SeenBadge shared={shared} />}
      {after.length > 0 && (
        <div style={{ flexBasis: '100%', fontSize: 12, color: '#e0993f', marginTop: 4 }}>
          ⚠ 학생에게 공개한 뒤 성적이 바뀌어 판정이 달라진 후보가 있습니다 — {after.slice(0, 4).map((x) => `${x.univ} ${x.dept} ${x.prevBand && x.prevBand !== x.band ? `${x.prevBand}→` : ''}${x.band || ''}`).join(', ')}{after.length > 4 ? ` 외 ${after.length - 4}개` : ''}.
          학생 화면의 글은 저절로 바뀌지 않으니, 추천 정리 글을 고친 뒤 «다시 공개»하세요.
        </div>
      )}
    </>
  );
}

// 학생이 공개본을 봤는지 — 학생 열람 코드 화면을 열거나 파일을 받으면 남는다
const fmtWhen = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export function SeenBadge({ shared }) {
  const seen = !!shared?.seen_first_at;
  const tip = seen
    ? `처음 확인 ${fmtWhen(shared.seen_first_at)} · 마지막 ${fmtWhen(shared.seen_last_at || shared.seen_first_at)} · ${shared.seen_count || 1}번 열어 봄`
    : '학생이 아직 학생 열람 코드 화면에서 이 글을 열지 않았습니다';
  return (
    <span title={tip} style={{
      fontSize: 12, fontWeight: 700, padding: '3px 9px', borderRadius: 999, whiteSpace: 'nowrap',
      color: seen ? '#3fb27f' : '#d4a640', border: `1px solid ${seen ? 'rgba(63,178,127,0.5)' : 'rgba(212,166,64,0.5)'}`,
    }}>
      {seen ? `✅ 학생 확인 ${fmtWhen(shared.seen_last_at || shared.seen_first_at)}${shared.seen_count > 1 ? ` (${shared.seen_count}번)` : ''}` : '⏳ 학생 아직 안 봄'}
    </span>
  );
}
