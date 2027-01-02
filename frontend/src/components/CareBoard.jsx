import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { gradeOf } from '../studentGroups';
import { md } from '../winterState';
import StudentMaterials from './StudentMaterials';

// 📋 비교과 관리판 — 누가 무엇이 비었나, 내가 언제 살펴봤나, 다음에 무엇을 하나. 점수는 매기지 않는다.
// 숫자는 학원 자료함에 모인 자료 수다. 생기부 내용이 아니다.
async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method, headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) { const e = new Error(j.message || `서버 응답 오류 (${res.status})`); e.auth = res.status === 401; throw e; }
  return j;
}
const COLS = [['s1', '1학기 과목', '과목'], ['s2', '2학기 과목', '과목'], ['research', '탐구보고서', '건'], ['self', '자기평가서', '건'], ['club', '창체·동아리', '건'], ['course', '과목 선택', '']];
const MARK = {
  empty: ['비었음', '#55431a', '#ffdf9a'], ask: ['요청함', '#23405f', '#b9d6ff'], need: ['보완 필요', '#5a2a2a', '#ffc2c2'],
  ok: ['확인함', '#1f4a38', '#a8efcd'], na: ['해당 없음', '#22303d', '#9fb0be'], wait: ['확인 전', 'transparent', '#9fb0be'], raw: ['', 'transparent', '#e8eef3'],
};
const stateOf = (s, k) => s.checks[k] || (k === 'course' ? 'wait' : s[k] ? 'raw' : s.gaps.includes(k) ? 'empty' : 'wait');
const short = (s) => (s.school || '').replace('고등학교', '고');
const dayOf = (v) => new Date(new Date(v).getTime() + 9 * 3600e3).toISOString().slice(0, 10);

// 카톡으로 하나만 묻는 말 — 이미 한 것을 꺼내게 한다. 새로 만들라고 하지 않는다
const ASK = {
  s1: () => '1학기 수행평가로 냈던 것 중에 아직 안 보낸 게 있으면 사진이나 파일로 하나만 보내 줘. 새로 만들 필요 없어.',
  s2: () => '2학기 수행평가로 냈던 것 중에 아직 안 보낸 게 있으면 사진이나 파일로 하나만 보내 줘. 새로 만들 필요 없어.',
  research: (n) => (n === 1 ? '올해 수업에서 제일 궁금했던 게 뭐였어? 과목이랑 궁금했던 것 한 줄만 알려 줘.' : '작년에 조사한 것과 올해 조사한 것 중에 이어지는 게 있어? 하나만 골라서 한 줄로 알려 줘.'),
  self: () => '올해 한 수행평가 중에 하나만 골라서, 처음 생각과 달라진 점을 한 줄로 알려 줘.',
  club: () => '올해 동아리나 학급에서 네가 맡았던 일이 뭐였어? 한 줄이면 돼. 사진이 있으면 같이 보내 줘.',
  course: (n) => (n === 1 ? '2학년 때 듣기로 한 과목 목록을 사진으로 보내 줘. 가고 싶은 학과랑 맞는지 같이 볼게.' : n === 2 ? '3학년 때 듣기로 한 과목 목록을 사진으로 보내 줘. 가고 싶은 학과랑 맞는지 같이 볼게.' : '올해 듣는 과목 목록을 사진으로 보내 줘. 같이 확인할게.'),
};
const LOOK = {
  1: ['수업에서 생긴 궁금증이 하나라도 있는가', '두 학기 공통과목에서 대표 활동을 골랐는가', '2학년 선택 과목이 희망 학과와 맞는가'],
  2: ['작년 탐구가 올해 어떻게 깊어졌는가', '선택 과목에서 한 활동이 희망 학과와 이어지는가', '맡은 일과 직접 한 부분을 말로 설명할 수 있는가'],
  3: ['대표 활동 세 개를 1분 안에 설명할 수 있는가', '3학년 과목 활동이 앞 학년과 이어지는가', '사실과 다르거나 부풀린 부분이 없는가'],
};
/** 종합 분석 글에서 «## 제목» 한 토막 */
const part = (md_, head) => (md_.split(/^## /m).find((p) => p.startsWith(head)) || '').slice(head.length).replace(/\*\*/g, '').trim();

function Weeks({ title, rows, value, unit }) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <figure style={{ margin: 0, flex: '1 1 260px' }}>
      <figcaption style={S.small}>{title}</figcaption>
      <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 74, marginTop: 6 }}>
        {rows.map((r, i) => {
          const v = value(r), name = i === rows.length - 1 ? '이번 주' : md(r.week);
          return (
            <div key={r.week} title={`${name} · ${v}${unit}`} style={{ flex: '0 1 34px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', height: '100%', fontSize: 11.5, color: '#9fb0be' }}>
              <span style={{ color: '#e8eef3' }}>{v}</span>
              <span style={{ width: '100%', maxWidth: 24, height: Math.max(2, (v / max) * 40), background: '#5f9bd8', borderRadius: '4px 4px 0 0' }} />
              <span style={{ whiteSpace: 'nowrap' }}>{name}</span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

export default function CareBoard({ onAuthError }) {
  const [d, setD] = useState(null);
  const [only, setOnly] = useState('week');
  const [grade, setGrade] = useState('');
  const [name, setName] = useState('');
  const [cur, setCur] = useState(null);       // 열어 둔 학생 id
  const [mats, setMats] = useState(null);     // {items, analysis}
  const [task, setTask] = useState({ next_task: '', due_on: '' });
  const [full, setFull] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef(null), want = useRef(null);

  const fail = (e) => { if (e.auth) onAuthError?.(); else setMsg('⚠ ' + e.message); };
  const run = async (fn) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); } };
  const load = async () => { const j = await api('/care-board'); setD(j); return j; };
  useEffect(() => { run(load); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return <div style={S.page}><p role="status" style={S.dim}>{msg || '불러오는 중입니다.'}</p></div>;
  const all = d.items, today = d.today;
  const late = (s) => !!s.due_on && s.due_on < today;
  const thisWeek = (s) => !!s.checked_at && dayOf(s.checked_at) >= d.week;
  const fresh = (s) => !!s.checked_at && Date.now() - new Date(s.checked_at).getTime() < d.cycle * 7 * 86400e3;
  // 급한 순: 기한 지남 → 오래 못 본 학생 → 빈 곳이 많은 학생
  const order = (a, b) => late(b) - late(a) || (a.checked_at ? new Date(a.checked_at).getTime() : 0) - (b.checked_at ? new Date(b.checked_at).getTime() : 0) || b.gaps.length - a.gaps.length || a.name.localeCompare(b.name, 'ko');
  // 차례는 급한 학생과 따로 센다 — 같은 학생을 여러 번 봐도 다른 학생의 차례가 밀리지 않는다
  const waiting = (s) => !s.turn_at || Date.now() - new Date(s.turn_at).getTime() > d.turnDays * 86400e3;
  const quota = Math.ceil(all.length / d.cycle), seen = all.filter((s) => s.turn_at && dayOf(s.turn_at) >= d.week);
  const todo = new Set(all.filter(waiting).sort(order).slice(0, Math.max(0, quota - seen.length)).map((s) => s.id));
  all.filter((s) => late(s)).forEach((s) => todo.add(s.id));
  const has = (k) => all.filter((s) => s.gaps.includes(k));
  const FILTER = {
    week: ['이번 주 볼 학생', (s) => todo.has(s.id)], late: ['기한 지남', late], '': ['전체', () => true],
    ...Object.fromEntries(COLS.slice(0, 5).map(([k, l]) => [k, [`${l} 비었음`, (s) => s.gaps.includes(k)]])),
    course: ['과목 선택 표시 없음', (s) => !s.checks.course],
  };
  const shown = all.filter((s) => FILTER[only][1](s) && (!grade || gradeOf(s) === grade) && s.name.includes(name.trim())).sort(order);
  const s = all.find((x) => x.id === cur);
  const now = { week: d.week, students: all.length, checked: all.filter(fresh).length, gaps: all.reduce((n, x) => n + x.gaps.length, 0) };
  const weeks = [...d.history, now];
  const dirty = !!s && (task.next_task !== s.next_task || (task.due_on || '') !== (s.due_on || ''));

  const open = (x) => {
    if (dirty && !window.confirm('저장하지 않은 다음 할 일이 있습니다. 버리고 옮길까요?')) return;
    setCur(x.id); setTask({ next_task: x.next_task, due_on: x.due_on || '' }); setMats(null); setMsg(''); want.current = x.id;
    setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    (async () => {
      const { items } = await api(`/board/students/${x.id}/materials`), a = items.find((m) => m.category === '종합 분석');
      const analysis = a ? (await api(`/board/materials/${a.id}`)).item.content : '';
      if (want.current === x.id) setMats({ items, analysis });
    })().catch(fail);
  };
  const put = (body, note) => run(async () => { await api(`/care-board/${s.id}`, 'PUT', body); await load(); setMsg(note); });
  const mark = (k, v) => put({ checks: { [k]: v } }, `✓ ${s.name} · ${COLS.find((c) => c[0] === k)[1]} 표시를 저장했습니다`);
  const first = s && (s.gaps[0] || (!s.checks.course && 'course') || 'research');
  const copy = (k) => run(async () => {
    try { await navigator.clipboard.writeText(ASK[k](s.n)); } catch { throw new Error('복사하지 못했습니다. 문장을 직접 끌어서 복사해 주세요'); }
    setMsg('✓ 복사했습니다. 카톡에는 직접 붙여 넣어 주세요');
  });
  const done = () => run(async () => {
    await api(`/care-board/${s.id}`, 'PUT', { checked: true, ...(dirty ? { next_task: task.next_task, due_on: task.due_on } : {}) });
    const j = await load(), me = j.items.find((x) => x.id === s.id); setTask({ next_task: me.next_task, due_on: me.due_on || '' });
    setMsg(`✓ ${s.name} 학생을 오늘 살펴본 것으로 적었습니다`);
  });
  const year = s && mats ? mats.items.filter((m) => m.term.startsWith(`${s.n}-`) && !['평가 안내·양식', '참고 자료', '종합 분석'].includes(m.category)) : [];
  const subjects = [...new Set(year.map((m) => m.subject || '과목 미상'))].sort((a, b) => a.localeCompare(b, 'ko'));

  const Tile = ({ k, n, label, sub }) => (
    <button type="button" aria-pressed={only === k} onClick={() => setOnly(k)} style={{ ...S.tile, ...(only === k ? { borderColor: '#C9A45C' } : {}) }}>
      <span style={S.small}>{label}</span><b style={{ fontSize: 26, lineHeight: 1.3 }}>{n}</b><span style={S.small}>{sub}</span>
    </button>
  );
  const by = (list) => `고1 ${list.filter((x) => x.n === 1).length} · 고2 ${list.filter((x) => x.n === 2).length}`;

  return (
    <div style={S.page}>
      <h2 style={{ margin: '0 0 4px', fontSize: 21 }}>비교과 관리판</h2>
      <p style={S.dim}>숫자는 학원에 모인 이번 학년 자료 수입니다. 생기부 내용이나 학생 점수가 아닙니다. 비어 있어도 학생이 활동을 안 했다는 뜻은 아니니 먼저 확인해 주세요. 학생에게는 보이지 않습니다.</p>

      <div style={{ ...S.row, alignItems: 'stretch' }}>
        <Tile k="week" label="이번 주 차례에서 살펴봄" n={`${seen.length}명`} sub={`이번 주 목표 ${quota}명`} />
        <Tile k="late" label="기한 지난 할 일" n={`${all.filter(late).length}명`} sub="먼저 봐 주세요" />
        <Tile k={d.secondTerm ? 's2' : 's1'} label={`${d.secondTerm ? 2 : 1}학기 과목 자료 비었음`} n={`${has(d.secondTerm ? 's2' : 's1').length}명`} sub={by(has(d.secondTerm ? 's2' : 's1'))} />
        <Tile k="research" label="탐구보고서 비었음" n={`${has('research').length}명`} sub={by(has('research'))} />
        <Tile k="course" label="과목 선택 표시 없음" n={`${all.filter((x) => !x.checks.course).length}명`} sub="선생님이 직접 표시합니다" />
      </div>
      <div style={{ ...S.card, ...S.row, alignItems: 'flex-start' }}>
        <Weeks title={`최근 ${d.cycle}주 안에 살펴본 학생 (전체 ${all.length}명)`} rows={weeks} value={(w) => w.checked} unit="명" />
        <Weeks title="자료도 선생님 표시도 없는 칸" rows={weeks} value={(w) => w.gaps} unit="칸" />
        {weeks.length < 2 && <p style={{ ...S.small, flex: '1 1 200px', margin: 0 }}>매주 마지막 모습이 저절로 남습니다. 다음 주부터 지난주와 나란히 보입니다.</p>}
      </div>

      <div ref={panel} />
      {s && (
        <section aria-label={`${s.name} 학생`} style={S.card}>
          <div style={{ ...S.row, justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0, fontSize: 18 }}>{s.name} <span style={S.small}>{[short(s), gradeOf(s), s.major || '희망 학과 미정'].filter(Boolean).join(' · ')}</span></h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" disabled={busy} onClick={done} style={{ ...S.btn, ...S.gold }}>{thisWeek(s) ? '✓ 이번 주에 살펴봤음' : '살펴봤음으로 적기'}</button>
              <button type="button" onClick={() => setFull(true)} style={S.btn}>자료 모두 보기</button>
              <button type="button" onClick={() => { if (!dirty || window.confirm('저장하지 않은 다음 할 일이 있습니다. 닫을까요?')) { setCur(null); want.current = null; } }} style={S.btn}>닫기</button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, margin: '4px 0 14px' }}>
            {COLS.map(([k, l, u]) => (
              <label key={k} style={{ ...S.small, display: 'grid', gap: 4 }}>{l}{u && ` · ${s[k]}${u}`}
                <select disabled={busy} value={s.checks[k] || ''} onChange={(e) => mark(k, e.target.value)} style={{ ...S.in, background: MARK[stateOf(s, k)][1] === 'transparent' ? '#1c2937' : MARK[stateOf(s, k)][1], color: MARK[stateOf(s, k)][2] }}>
                  <option value="">{k === 'course' ? '확인 전' : s[k] ? '자료 있음' : '비었음'}</option><option value="ok">확인함</option><option value="ask">학생에게 요청함</option><option value="need">보완 필요</option><option value="na">해당 없음</option>
                </select></label>
            ))}
          </div>
          <div style={S.row}>
            <label style={{ ...S.small, flex: '1 1 320px', display: 'grid', gap: 4 }}>다음에 할 일 하나<input disabled={busy} value={task.next_task} maxLength={300} onChange={(e) => setTask({ ...task, next_task: e.target.value })} placeholder="예: 동아리에서 맡은 역할 확인" style={S.in} /></label>
            <label style={{ ...S.small, display: 'grid', gap: 4 }}>언제까지<input disabled={busy} type="date" value={task.due_on} onChange={(e) => setTask({ ...task, due_on: e.target.value })} style={S.in} /></label>
            <button type="button" disabled={busy || !dirty} onClick={() => put(task, '✓ 다음 할 일을 저장했습니다')} style={{ ...S.btn, alignSelf: 'flex-end' }}>저장</button>
            {(s.next_task || s.due_on) && !dirty && <button type="button" disabled={busy} onClick={() => run(async () => { await api(`/care-board/${s.id}`, 'PUT', { next_task: '', due_on: '' }); await load(); setTask({ next_task: '', due_on: '' }); setMsg('✓ 할 일을 끝냈습니다'); })} style={{ ...S.btn, alignSelf: 'flex-end' }}>끝냈음</button>}
          </div>
          <div style={{ ...S.row, background: '#1c2937', borderRadius: 9, padding: 12 }}>
            <span style={{ flex: '1 1 320px', fontSize: 14.5, lineHeight: 1.6 }}><span style={S.small}>카톡으로 하나만 묻기 · {COLS.find((c) => c[0] === first)[1]}</span><br />{ASK[first](s.n)}</span>
            <button type="button" disabled={busy} onClick={() => copy(first)} style={S.btn}>문장 복사</button>
          </div>
          <p role="status" style={{ minHeight: 20, margin: '0 0 8px', fontSize: 14, color: msg.startsWith('⚠') ? '#ff9c9c' : '#5ed3a0' }}>{msg}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
            <div>
              <h4 style={S.h4}>고{s.n}에게 확인할 것</h4>
              <ul style={S.ul}>{(LOOK[s.n] || []).map((t) => <li key={t}>{t}</li>)}</ul>
              <h4 style={S.h4}>이번 학년 과목별 자료</h4>
              {!mats ? <p style={S.small}>불러오는 중입니다.</p> : !subjects.length ? <p style={S.small}>이번 학년 자료가 없습니다.</p> : (
                <ul style={{ ...S.ul, listStyle: 'none', paddingLeft: 0 }}>{subjects.map((sub) => (
                  <li key={sub} style={{ padding: '5px 0', borderBottom: '1px solid #22303d' }}><b>{sub}</b>
                    {year.filter((m) => (m.subject || '과목 미상') === sub).map((m) => <div key={m.id} style={{ ...S.small, paddingLeft: 10 }}>{m.term} {m.category} · {m.title}</div>)}</li>))}</ul>)}
            </div>
            <div>
              {mats?.analysis ? ['이어지는 관심사', '보완할 점', '겨울방학에 이어 갈 탐구', '확인이 필요한 것'].map((h) => part(mats.analysis, h) && (
                <details key={h} open={h !== '확인이 필요한 것'}><summary style={{ ...S.h4, cursor: 'pointer' }}>{h}</summary><p style={{ whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.7, margin: '0 0 10px' }}>{part(mats.analysis, h)}</p></details>
              )) : <p style={S.small}>{mats ? '종합 분석이 없습니다.' : ''}</p>}
            </div>
          </div>
          {full && <StudentMaterials student={s} onAuthError={onAuthError} onClose={() => { setFull(false); run(load); }} />}
        </section>
      )}
      {!s && msg && <p role="status" style={{ fontSize: 14, color: msg.startsWith('⚠') ? '#ff9c9c' : '#5ed3a0' }}>{msg}</p>}

      <div style={S.row}>
        <select aria-label="보기" value={only} onChange={(e) => setOnly(e.target.value)} style={S.in}>{Object.entries(FILTER).map(([k, [l, f]]) => <option key={k} value={k}>{l} ({all.filter(f).length})</option>)}</select>
        <select aria-label="학년" value={grade} onChange={(e) => setGrade(e.target.value)} style={S.in}><option value="">모든 학년</option>{[...new Set(all.map(gradeOf))].sort().map((g) => <option key={g}>{g}</option>)}</select>
        <input aria-label="이름 찾기" placeholder="이름 찾기" value={name} onChange={(e) => setName(e.target.value)} style={{ ...S.in, width: 130 }} />
        <span style={S.small}>{shown.length}명 · 급한 순서</span>
        <span style={{ ...S.small, marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>{['empty', 'ask', 'need', 'ok'].map((k) => <span key={k} style={{ ...S.pill, background: MARK[k][1], color: MARK[k][2] }}>{MARK[k][0]}</span>)}</span>
      </div>
      <div style={{ overflowX: 'auto', border: '1px solid #2a3a48', borderRadius: 12 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 1000, fontSize: 14 }}>
          <thead><tr>{['학생', ...COLS.map((c) => c[1]), '다음 할 일', '살펴본 날'].map((h) => <th scope="col" key={h} style={S.th}>{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((x) => (
              <tr key={x.id} style={{ background: cur === x.id ? '#24364a' : 'transparent' }}>
                <th scope="row" style={{ ...S.td, fontWeight: 400 }}><button type="button" disabled={busy} onClick={() => open(x)} style={S.name}><b>{x.name}</b> <span style={S.small}>{short(x)} {gradeOf(x)}</span><br /><span style={S.small}>{x.major || '희망 학과 미정'}</span></button></th>
                {COLS.map(([k, , u]) => { const st = stateOf(x, k), [l, bg, color] = MARK[st]; return <td key={k} style={S.td}><span style={{ ...S.pill, background: bg, color, ...(bg === 'transparent' ? { paddingLeft: 0 } : {}) }}>{u && x[k] ? `${x[k]}${u}${l && st !== 'wait' ? ` · ${l}` : ''}` : l}</span></td>; })}
                <td style={{ ...S.td, maxWidth: 220 }}>{x.next_task || <span style={S.small}>없음</span>}{x.due_on && <div style={{ fontSize: 12.5, color: late(x) ? '#ffc2c2' : '#9fb0be' }}>{md(x.due_on)}까지{late(x) ? ' · 지남' : ''}</div>}</td>
                <td style={{ ...S.td, whiteSpace: 'nowrap' }}>{x.checked_at ? md(dayOf(x.checked_at)) : <span style={S.small}>아직</span>}</td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={9} style={{ ...S.td, padding: 18, color: '#9fb0be' }}>{!all.length ? '주차판에 학생을 먼저 더해 주세요.' : only === 'week' && !todo.size ? '이번 주에 볼 학생을 모두 살펴봤습니다.' : '조건에 맞는 학생이 없습니다.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const S = {
  page: { maxWidth: 1280, margin: '0 auto', padding: 18, color: '#e8eef3' },
  dim: { color: '#9fb0be', fontSize: 14, margin: '0 0 12px', lineHeight: 1.7 },
  small: { color: '#9fb0be', fontSize: 13, fontWeight: 400 },
  card: { background: '#17222e', border: '1px solid #2a3a48', borderRadius: 12, padding: 16, marginBottom: 12, scrollMarginTop: 12 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 },
  tile: { flex: '1 1 170px', display: 'grid', textAlign: 'left', padding: '12px 14px', borderRadius: 12, border: '1px solid #2a3a48', background: '#17222e', color: '#e8eef3', font: 'inherit', cursor: 'pointer' },
  btn: { padding: '9px 14px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' },
  gold: { background: '#C9A45C', borderColor: '#C9A45C', color: '#0E1A33' },
  in: { padding: '9px 11px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14, colorScheme: 'dark' },
  pill: { display: 'inline-block', padding: '3px 9px', borderRadius: 7, fontSize: 13, whiteSpace: 'nowrap' },
  name: { background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' },
  h4: { margin: '0 0 6px', fontSize: 14.5, fontWeight: 700 },
  ul: { margin: '0 0 14px', paddingLeft: 18, fontSize: 14, lineHeight: 1.7 },
  th: { padding: '10px 12px', borderBottom: '1px solid #2a3a48', background: '#17222e', textAlign: 'left', whiteSpace: 'nowrap', fontSize: 13 },
  td: { padding: '8px 12px', borderBottom: '1px solid #22303d', textAlign: 'left', verticalAlign: 'top' },
};
