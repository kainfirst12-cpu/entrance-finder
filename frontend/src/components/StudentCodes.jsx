import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { gradeOf } from '../studentGroups';
import { currentWeek, md } from '../winterState';

// 🔑 학생 코드 — 코드를 만들고, 카톡 안내문을 한 명씩 복사해 보내고, 누가 들어왔는지 본다.
// 카톡은 선생님이 직접 보낸다. 여기서는 «보냈음» 표시만 남긴다.
async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}/api${path}`, {
    method, headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) { const e = new Error(j.message || `서버 응답 오류 (${res.status})`); e.auth = res.status === 401; throw e; }
  return j;
}
const day = (v) => new Date(v).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });
const stateOf = (s) => (!s.code ? 'none' : s.seen_at ? 'seen' : s.sent_at ? 'sent' : 'ready');
const STATE = {
  none: ['코드 없음', '#22303d', '#9fb0be'], ready: ['보내기 전', '#C9A45C', '#0E1A33'],
  sent: ['보냈는데 안 들어옴', '#5a2a2a', '#ffc2c2'], seen: ['들어옴', '#1f4a38', '#a8efcd'],
};
const LINK = () => `${window.location.origin}/#student`;
const letter = (s, w) => [
  `[${s.name}] 겨울방학 안내야.`,
  '일주일에 10분씩, 지난 1년 동안 한 활동을 정리할 거야.',
  '', `1. 여기로 들어가: ${LINK()}`, `2. 코드를 넣어: ${s.code}`,
  '', s.open_weeks.includes(w.week) ? `맨 위에 이번 주 할 일이 있어. ${md(w.due)}(목)까지 해 줘.` : '할 일이 열리면 맨 위에 보여.',
  '답은 거기에 적어도 되고 카톡으로 보내도 돼.', '네 기록이 들어 있으니까 코드는 다른 사람에게 알려 주지 마.',
].join('\n');

export default function StudentCodes({ onAuthError, onChanged }) {
  const [weeks, setWeeks] = useState([]);
  const [items, setItems] = useState(null);
  const [only, setOnly] = useState('');
  const [name, setName] = useState('');
  const [see, setSee] = useState(false);
  const [cur, setCur] = useState(null);      // 지금 보낼 학생 id
  const [copied, setCopied] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const top = useRef(null);

  const run = async (fn) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { if (e.auth) onAuthError?.(); else setMsg('⚠ ' + e.message); } finally { setBusy(false); } };
  const load = async () => { const j = await api('/winter-weeks/codes'); setWeeks(j.weeks); setItems(j.items); return j.items; };
  useEffect(() => { run(load); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!items) return <div style={S.page}><p role="status" style={S.dim}>{msg || '불러오는 중입니다.'}</p></div>;
  const week = weeks.find((w) => w.week === currentWeek(weeks));
  const by = (k) => items.filter((s) => stateOf(s) === k);
  const none = by('none'), ready = by('ready');
  const shown = items.filter((s) => (!only || stateOf(s) === only) && s.name.includes(name.trim()));
  const target = items.find((s) => s.id === cur && s.code) || ready[0];

  const make = (list) => {
    if (!window.confirm(`${list.length === 1 ? `${list[0].name} 학생` : `코드 없는 ${list.length}명`}의 코드를 만들까요?\n이미 있는 코드는 바뀌지 않고, 카톡도 보내지 않습니다.`)) return;
    run(async () => { const j = await api('/winter-weeks/codes', 'POST', { studentIds: list.map((s) => s.id) }); await load(); onChanged?.(); setMsg(`✓ ${j.made}명의 코드를 만들었습니다. 이제 한 명씩 보내 주세요`); });
  };
  const copy = (s) => run(async () => {
    try { await navigator.clipboard.writeText(letter(s, week)); } catch { throw new Error('복사하지 못했습니다. 안내문을 직접 끌어서 복사해 주세요'); }
    setCur(s.id); setCopied(s.id); setMsg(`✓ ${s.name} 안내문을 복사했습니다. 카톡에서 ${s.name} 대화방에 붙여 넣어 주세요`);
  });
  const sent = (s, on) => run(async () => {
    await api(`/winter-weeks/${s.id}/sent`, 'PUT', { sent: on, code: s.code }); await load(); setCopied(null);
    setCur(on ? null : s.id); setMsg(on ? `✓ ${s.name} 학생을 «보냄»으로 적었습니다` : `✓ ${s.name} 학생의 «보냄» 표시를 지웠습니다`);
  });
  const later = () => { const i = ready.findIndex((s) => s.id === target.id); setCopied(null); setMsg(''); setCur(ready[(i + 1) % ready.length]?.id ?? null); };
  const change = (s, on) => {
    if (!window.confirm(on ? `${s.name} 학생의 코드를 새로 만들까요?\n지금 쓰는 코드는 바로 막힙니다. 새 코드를 다시 보내 주셔야 합니다.` : `${s.name} 학생의 코드를 없앨까요?\n학생이 더는 들어올 수 없습니다. 기록은 지워지지 않습니다.`)) return;
    run(async () => { await api(`/board/students/${s.id}/code`, on ? 'POST' : 'DELETE'); await load(); onChanged?.(); setCopied(null); setMsg(on ? `✓ ${s.name} 학생의 새 코드를 만들었습니다. 다시 보내 주세요` : `✓ ${s.name} 학생의 코드를 없앴습니다`); });
  };
  // 새 탭은 여는 순간의 sessionStorage 를 물려받는다 — 다른 탭·다음 학생과 섞이지 않는다
  const peek = (s) => { sessionStorage.setItem('ef_peek', s.code); window.open('/#student', '_blank'); sessionStorage.removeItem('ef_peek'); };
  const pick = (s) => { setCur(s.id); setCopied(null); setMsg(''); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  return (
    <div style={S.page}>
      <h2 style={{ margin: '0 0 4px', fontSize: 21 }}>학생 코드</h2>
      <p style={S.dim}>코드는 학생이 자기 화면에 들어오는 열쇠입니다. 한 명에 하나이고, 방학 내내 같은 코드를 씁니다.</p>

      {none.length > 0 && (
        <div style={{ ...S.card, ...S.row }}>
          <span style={{ flex: '1 1 300px', fontSize: 15 }}>코드 없는 학생이 <b>{none.length}명</b> 있습니다.<br /><span style={S.small}>이미 있는 {items.length - none.length}명의 코드는 바뀌지 않습니다. 카톡도 보내지 않습니다.</span></span>
          <button type="button" disabled={busy} onClick={() => make(none)} style={{ ...S.btn, ...S.gold }}>{none.length}명 코드 한 번에 만들기</button>
        </div>
      )}

      <div ref={top} style={S.card}>
        {target ? <>
          <div style={{ ...S.row, justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0, fontSize: 17 }}>{target.name} <span style={S.small}>{(target.school || '').replace('고등학교', '고')} {gradeOf(target)}</span></h3>
            <span style={S.small}>보내기 전 {ready.length}명</span>
          </div>
          {week && !target.open_weeks.includes(week.week) && <p style={{ margin: '0 0 8px', color: '#ffcf8a', fontSize: 13.5 }}>{week.week}주 할 일이 아직 비공개입니다. 지금 보내면 학생이 들어와도 할 일이 없습니다. 주차판에서 먼저 공개해 주세요.</p>}
          <pre style={S.letter}>{letter(target, week)}</pre>
          <div style={{ ...S.row, marginBottom: 0 }}>
            <button type="button" disabled={busy} onClick={() => copy(target)} style={{ ...S.btn, ...(copied === target.id ? {} : S.gold) }}>1. 안내문 복사</button>
            <button type="button" disabled={busy} onClick={() => sent(target, true)} style={{ ...S.btn, ...(copied === target.id ? S.gold : {}) }}>2. 카톡을 보낸 뒤 여기 누르기</button>
            {ready.length > 1 && !target.sent_at && !target.seen_at && <button type="button" disabled={busy} onClick={later} style={S.btn}>나중에 보내기</button>}
          </div>
        </> : <p style={{ ...S.dim, margin: 0 }}>{none.length === items.length ? '코드를 만들면 여기에 카톡 안내문이 나옵니다.' : '보낼 학생이 없습니다. 코드가 있는 학생에게는 모두 보냈습니다.'}</p>}
      </div>
      <p role="status" style={{ minHeight: 20, margin: '0 0 8px', fontSize: 14, color: msg.startsWith('⚠') ? '#ff9c9c' : '#5ed3a0' }}>{msg}</p>

      <div style={S.row}>
        {[['', `전체 ${items.length}`], ...Object.keys(STATE).map((k) => [k, `${STATE[k][0]} ${by(k).length}`])].map(([k, l]) => <button type="button" key={k} aria-pressed={only === k} onClick={() => setOnly(k)} style={{ ...S.btn, ...(only === k ? { borderColor: '#C9A45C', color: '#f0d49a' } : {}) }}>{l}</button>)}
        <input aria-label="이름 찾기" placeholder="이름 찾기" value={name} onChange={(e) => setName(e.target.value)} style={{ ...S.btn, fontWeight: 400, cursor: 'text', width: 130 }} />
        <label style={{ fontSize: 13.5, marginLeft: 'auto' }}><input type="checkbox" checked={see} onChange={(e) => setSee(e.target.checked)} /> 코드 전체 보기</label>
      </div>
      <div style={{ overflowX: 'auto', border: '1px solid #2a3a48', borderRadius: 12 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 860, fontSize: 14 }}>
          <thead><tr>{['학생', '상태', '코드', week ? `${week.week}주 할 일` : '할 일', '보낸 날', '마지막으로 들어온 날', ''].map((h, i) => <th scope="col" key={i} style={S.th}>{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((s) => {
              const [label, bg, color] = STATE[stateOf(s)];
              return (
                <tr key={s.id} style={{ background: target?.id === s.id ? '#24364a' : 'transparent' }}>
                  <th scope="row" style={{ ...S.td, fontWeight: 400 }}><b>{s.name}</b> <span style={S.small}>{(s.school || '').replace('고등학교', '고')} {gradeOf(s)}</span></th>
                  <td style={S.td}><span style={{ padding: '3px 10px', borderRadius: 7, fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', background: bg, color }}>{label}</span></td>
                  <td style={{ ...S.td, fontFamily: 'monospace' }}>{!s.code ? '' : see ? s.code : `S••••••${s.code.slice(-2)}`}</td>
                  <td style={S.td}>{s.open_weeks.includes(week.week) ? '공개 중' : <span style={S.small}>비공개</span>}</td>
                  <td style={S.td}>{s.sent_at ? day(s.sent_at) : ''}</td>
                  <td style={S.td}>{s.seen_at ? day(s.seen_at) : ''}</td>
                  <td style={{ ...S.td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {!s.code ? <button type="button" disabled={busy} onClick={() => make([s])} style={S.mini}>코드 만들기</button> : <>
                      <button type="button" disabled={busy} onClick={() => pick(s)} style={S.mini}>안내문</button>{' '}
                      <button type="button" onClick={() => peek(s)} style={S.mini}>학생 화면 보기</button>
                      <details style={{ display: 'inline-block', marginLeft: 6, verticalAlign: 'middle' }}><summary style={{ cursor: 'pointer', fontSize: 13, color: '#b8c6d2' }}>더 보기</summary>
                        <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
                          {s.sent_at && <button type="button" disabled={busy} onClick={() => sent(s, false)} style={S.mini}>보냄 표시 지우기</button>}
                          <button type="button" disabled={busy} onClick={() => change(s, true)} style={S.mini}>새 코드로 바꾸기</button>
                          <button type="button" disabled={busy} onClick={() => change(s, false)} style={{ ...S.mini, color: '#ffc2c2' }}>코드 없애기</button>
                        </div></details>
                    </>}
                  </td>
                </tr>
              );
            })}
            {!shown.length && <tr><td colSpan={7} style={{ ...S.td, padding: 18, color: '#9fb0be' }}>{items.length ? '조건에 맞는 학생이 없습니다.' : '주차판에 학생을 먼저 더해 주세요.'}</td></tr>}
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
  card: { background: '#17222e', border: '1px solid #2a3a48', borderRadius: 12, padding: 16, marginBottom: 12 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  letter: { margin: '0 0 12px', padding: 14, borderRadius: 9, background: '#1c2937', whiteSpace: 'pre-wrap', wordBreak: 'break-word', font: 'inherit', fontSize: 14.5, lineHeight: 1.7 },
  btn: { padding: '9px 14px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' },
  mini: { padding: '6px 10px', borderRadius: 8, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 13, cursor: 'pointer' },
  gold: { background: '#C9A45C', borderColor: '#C9A45C', color: '#0E1A33' },
  th: { padding: '10px 12px', borderBottom: '1px solid #2a3a48', background: '#17222e', textAlign: 'left', whiteSpace: 'nowrap', fontSize: 13 },
  td: { padding: '8px 12px', borderBottom: '1px solid #22303d', textAlign: 'left' },
};
