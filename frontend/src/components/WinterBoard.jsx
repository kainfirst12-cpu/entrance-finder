import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import StudentPicker from './StudentPicker';
import { gradeOf } from '../studentGroups';
import { STATE, currentWeek, md, stateOf } from '../winterState';

// 🗓 겨울방학 주차판 — 학생 × 8주. 칸을 누르면 할 일을 고치고, 올린 것을 보고, 답한다.
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('ef_token')}` });
async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}/api/winter-weeks${path}`, {
    method, headers: { ...auth(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) { const e = new Error(j.message || `서버 응답 오류 (${res.status})`); e.auth = res.status === 401; throw e; }
  return j;
}
const uniq = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y, 'ko'));
const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export default function WinterBoard({ onAuthError, onCodes, reload = 0 }) {
  const [weeks, setWeeks] = useState([]);
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [f, setF] = useState({ region: '', grade: '', field: '', school: '', only: '', name: '' });
  const [pubWeek, setPubWeek] = useState(1);
  const [cur, setCur] = useState(null);   // 열어 둔 학생
  const [week, setWeek] = useState(1);
  const [form, setForm] = useState(null); // {title, detail, goal}
  const [reply, setReply] = useState('');
  const [plan, setPlan] = useState(null);
  const [adding, setAdding] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef(null);

  const run = async (fn) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { if (e.auth) onAuthError?.(); else setMsg('⚠ ' + e.message); } finally { setBusy(false); } };
  const load = async () => { const j = await api(''); setWeeks(j.weeks); setItems(j.items); setLoaded(true); return j; };
  useEffect(() => { run(async () => { const j = await load(); setPubWeek(currentWeek(j.weeks)); }); }, []);

  useEffect(() => { if (reload) run(load); }, [reload]); // 코드 탭에서 코드를 만들면 «코드 없음»을 다시 읽는다

  const noCodeAll = items.filter((s) => !s.has_code).length;
  const metaOf = (n) => weeks.find((w) => w.week === n);
  const cell = (s, n) => stateOf(s.weeks.find((w) => w.week === n), metaOf(n));
  const shown = useMemo(() => items.filter((s) => (!f.region || s.region === f.region) && (!f.grade || gradeOf(s) === f.grade)
    && (!f.field || s.field === f.field) && (!f.school || s.school === f.school) && (!f.name || s.name.includes(f.name.trim()))
    && (!f.only || weeks.some((w) => cell(s, w.week) === f.only))), [items, f, weeks]);
  const count = (k) => items.reduce((n, s) => n + weeks.filter((w) => cell(s, w.week) === k).length, 0);

  const show = (item, n) => {
    const w = item.weeks.find((x) => x.week === n);
    setCur(item); setWeek(n); setForm(w ? { title: w.title, detail: w.detail, goal: w.goal } : null); setReply(w?.reply || '');
    setPlan({ region: item.region, field: item.field, topic: item.topic, memo: item.memo });
  };
  const row = cur?.weeks.find((w) => w.week === week);
  const dirty = !!cur && ((row && form && (form.title !== row.title || form.detail !== row.detail || form.goal !== row.goal))
    || (row && reply !== row.reply) || (plan && ['region', 'field', 'topic', 'memo'].some((k) => plan[k] !== cur[k])));
  const leave = () => !dirty || window.confirm('저장하지 않은 내용이 있습니다. 버리고 옮길까요?');
  const open = (id, n) => { if (!leave()) return; run(async () => { show((await api(`/${id}`)).item, n); setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }); };
  // 저장한 칸만 새로 받고, 같은 화면의 다른 칸에 쓰던 글은 그대로 둔다
  const saved = async (j, note, keep = {}) => { show(j.item, week); if (keep.form) setForm(keep.form); if (keep.reply !== undefined) setReply(keep.reply); if (keep.plan) setPlan(keep.plan); await load(); setMsg(note); };

  const saveTask = () => run(async () => saved(await api(`/${cur.id}/weeks/${week}`, 'PUT', form), '✓ 할 일을 저장했습니다', { reply, plan }));
  const saveReply = () => run(async () => saved(await api(`/${cur.id}/weeks/${week}/reply`, 'PUT', { reply }), reply.trim() ? '✓ 답을 저장했습니다' : '✓ 답을 지웠습니다', { form, plan }));
  const savePlan = () => run(async () => saved(await api(`/${cur.id}`, 'PUT', plan), '✓ 학생 정보를 저장했습니다', { form, reply }));
  const publish = (ids, n, on, who) => {
    if (dirty) { setMsg('⚠ 고치던 내용을 먼저 저장해 주세요'); return; }
    const noCode = items.filter((s) => ids.includes(s.id) && !s.has_code).length;
    if (!window.confirm(on ? `${who}에게 ${n}주 할 일을 공개할까요?\n학생 코드로 들어가면 바로 보입니다.${noCode ? `\n(코드가 없는 ${noCode}명은 코드를 받은 뒤에 보입니다)` : ''}` : `${who}의 ${n}주를 학생 화면에서 내릴까요?`)) return;
    run(async () => {
      const j = await api('/publish', 'POST', { studentIds: ids, weeks: [n], published: on });
      if (cur && ids.includes(cur.id)) show((await api(`/${cur.id}`)).item, week);
      await load(); setMsg(`✓ ${j.changed}명의 ${n}주를 ${on ? '공개했습니다' : '내렸습니다'}`);
    });
  };
  const add = () => { if (!leave()) return; run(async () => { const j = await api(`/${adding.id}/template`, 'POST', {}); await load(); show(j.item, 1); setAdding(null); setMsg('✓ 기본 할 일을 넣었습니다. 아직 비공개입니다'); }); };
  const download = (file) => run(async () => {
    const res = await fetch(`${API_BASE}/api/board/files/${file.id}`, { headers: auth() });
    if (!res.ok) throw new Error('파일을 받지 못했습니다');
    const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
    a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  });

  const sel = (key, label, opts) => (
    <label style={S.lab}>{label}<select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} style={S.in}>
      <option value="">전체</option>{opts.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o}>{o}</option>))}
    </select></label>
  );
  const st = row && metaOf(week) ? stateOf(row, metaOf(week)) : 'none';

  return (
    <div style={S.page}>
      <h2 style={{ margin: '0 0 4px', fontSize: 21 }}>겨울방학 주차판</h2>
      <p style={S.dim}>월요일에 카톡으로 하나 보내고, 목요일까지 받고, 일요일까지 두 줄로 답합니다. 카톡으로 답한 뒤 같은 답을 칸에 저장하면 «답함»으로 바뀝니다.</p>
      {noCodeAll > 0 && onCodes && <p style={{ margin: '0 0 12px', fontSize: 14 }}>학생이 화면에 들어오려면 코드가 있어야 합니다. 코드 없는 학생 <b>{noCodeAll}명</b> <button type="button" onClick={onCodes} style={{ ...S.btn, marginLeft: 6 }}>학생 코드 만들러 가기</button></p>}
      <div style={S.card}>
        <div style={S.row}>
          {sel('region', '지역', uniq(items.map((s) => s.region)))}
          {sel('grade', '지금 학년', uniq(items.map(gradeOf)))}
          {sel('field', '계열', uniq(items.map((s) => s.field)))}
          {sel('school', '학교', uniq(items.map((s) => s.school)))}
          {sel('only', '상태', ['sent', 'late', 'open', 'draft'].map((k) => [k, `${STATE[k].label} ${count(k)}칸`]))}
          <label style={S.lab}>이름<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={S.in} /></label>
        </div>
        <div style={{ ...S.row, marginBottom: 0 }}>
          <b style={{ fontSize: 14 }}>지금 보이는 {shown.length}명</b>
          <select aria-label="공개할 주" value={pubWeek} onChange={(e) => setPubWeek(Number(e.target.value))} style={{ ...S.in, width: 'auto', marginTop: 0 }}>
            {weeks.map((w) => <option key={w.week} value={w.week}>{w.week}주 ({md(w.start)}) {w.name}</option>)}
          </select>
          <button type="button" disabled={busy || !shown.length} onClick={() => publish(shown.map((s) => s.id), pubWeek, true, `지금 보이는 ${shown.length}명`)} style={{ ...S.btn, ...S.gold }}>학생에게 공개</button>
          <button type="button" disabled={busy || !shown.length} onClick={() => publish(shown.map((s) => s.id), pubWeek, false, `지금 보이는 ${shown.length}명`)} style={S.btn}>공개 내리기</button>
        </div>
      </div>
      <p role="status" style={{ minHeight: 20, margin: '0 0 8px', fontSize: 13.5, color: msg.startsWith('⚠') ? '#ff9c9c' : '#5ed3a0' }}>{msg}</p>

      <div style={{ overflowX: 'auto', border: '1px solid #2a3a48', borderRadius: 12, marginBottom: 14 }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 940, fontSize: 13 }}>
          <thead><tr>
            <th scope="col" style={{ ...S.th, ...S.stick, background: '#17222e', textAlign: 'left' }}>학생</th>
            {weeks.map((w) => <th scope="col" key={w.week} style={S.th}>{w.week}주<div style={{ fontWeight: 400, color: '#9fb0be', fontSize: 12 }}>{md(w.start)} {w.name}</div></th>)}
          </tr></thead>
          <tbody>
            {shown.map((s) => (
              <tr key={s.id}>
                <th scope="row" style={{ ...S.td, ...S.stick, textAlign: 'left', fontWeight: 400, background: cur?.id === s.id ? '#24364a' : '#17222e' }}>
                  <b>{s.name}</b> <span style={{ color: '#9fb0be' }}>{(s.school || '').replace('고등학교', '고')} {gradeOf(s)}</span>
                  <div style={{ color: '#9fb0be', fontSize: 12 }}>{s.field}{!s.has_code && ' · 코드 없음'}</div>
                </th>
                {weeks.map((w) => {
                  const k = cell(s, w.week), t = s.weeks.find((x) => x.week === w.week);
                  return <td key={w.week} style={S.td}><button type="button" title={t?.title} aria-label={`${s.name} ${w.week}주 ${STATE[k].label}`} onClick={() => open(s.id, w.week)}
                    style={{ width: '100%', minHeight: 34, border: cur?.id === s.id && week === w.week ? '2px solid #C9A45C' : '1px solid transparent', borderRadius: 7, cursor: 'pointer', font: 'inherit', fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', background: STATE[k].bg, color: STATE[k].color }}>{STATE[k].mark}</button></td>;
                })}
              </tr>
            ))}
            {loaded && !shown.length && <tr><td colSpan={9} style={{ ...S.td, padding: 18, color: '#9fb0be' }}>{items.length ? '조건에 맞는 학생이 없습니다.' : '아직 학생이 없습니다. 아래에서 학생을 더해 주세요.'}</td></tr>}
          </tbody>
        </table>
      </div>

      {cur && metaOf(week) && (
        <div ref={panel} style={S.card}>
          <div style={S.row}>
            <h3 style={{ margin: 0, fontSize: 17 }}>{cur.name} · {week}주 {metaOf(week).name}</h3>
            <span style={{ padding: '3px 10px', borderRadius: 7, fontSize: 12.5, fontWeight: 700, background: STATE[st].bg, color: STATE[st].color }}>{STATE[st].label}</span>
            <span style={{ color: '#9fb0be', fontSize: 13 }}>{md(metaOf(week).start)}~{md(metaOf(week).end)}, {md(metaOf(week).due)}(목)까지 올리기</span>
            <button type="button" onClick={() => leave() && setCur(null)} style={{ ...S.btn, marginLeft: 'auto' }}>닫기</button>
          </div>
          <div style={{ ...S.row, gap: 6 }}>
            {weeks.map((w) => <button type="button" key={w.week} aria-current={w.week === week ? 'step' : undefined} onClick={() => { if (w.week !== week && leave()) { show(cur, w.week); setMsg(''); } }} style={{ ...S.btn, ...(w.week === week ? S.gold : {}) }}>{w.week}주</button>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
            <div>
              <h4 style={S.h4}>할 일 {row?.published_at && <span style={{ color: '#ffcf8a', fontWeight: 400 }}>공개 중 — 고치면 학생 화면도 바뀝니다</span>}</h4>
              {form ? <>
                <label style={S.lab}>제목<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} style={S.in} /></label>
                <label style={S.lab}>설명 (학생이 읽습니다)<textarea rows={5} value={form.detail} onChange={(e) => setForm({ ...form, detail: e.target.value })} style={S.in} /></label>
                <label style={S.lab}>끝났다는 기준<input value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} style={S.in} /></label>
                <div style={S.row}>
                  <button type="button" disabled={busy || !form.title.trim()} onClick={saveTask} style={{ ...S.btn, ...S.gold }}>할 일 저장</button>
                  <button type="button" disabled={busy} onClick={() => publish([cur.id], week, !row.published_at, `${cur.name} 학생`)} style={S.btn}>{row.published_at ? '이 주 공개 내리기' : '이 주 공개'}</button>
                </div>
              </> : <p style={S.dim}>이 주의 할 일이 없습니다. <button type="button" disabled={busy} onClick={() => run(async () => { const j = await api(`/${cur.id}/template`, 'POST', {}); show(j.item, week); await load(); })} style={S.btn}>빈 주에 기본 할 일 넣기</button></p>}
            </div>
            <div>
              <h4 style={S.h4}>학생이 올린 것</h4>
              {row?.submitted_at ? <>
                <p style={{ ...S.dim, margin: '0 0 6px' }}>{new Date(row.submitted_at).toLocaleString('ko-KR')}</p>
                {row.note && <div style={{ whiteSpace: 'pre-wrap', background: '#1c2937', borderRadius: 9, padding: 12, fontSize: 14, lineHeight: 1.7, marginBottom: 8 }}>{row.note}</div>}
                {row.files.map((x) => <button type="button" key={x.id} disabled={busy} onClick={() => download(x)} style={{ ...S.btn, display: 'block', marginBottom: 6, textAlign: 'left', wordBreak: 'break-all' }}>받기: {x.name} ({size(x.size)})</button>)}
              </> : <p style={S.dim}>아직 올린 것이 없습니다.</p>}
              {row && <>
                <label style={S.lab}>답 — 잘한 것 하나, 다음에 할 것 하나<textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} style={S.in} /></label>
                <button type="button" disabled={busy || reply === row.reply} onClick={saveReply} style={{ ...S.btn, ...S.gold, opacity: reply === row.reply ? 0.5 : 1 }}>답 저장</button>
              </>}
            </div>
          </div>
          {plan && cur.planned && <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: 'pointer', fontSize: 14 }}>학생 정보와 선생님 메모 {cur.topic && `— 대표 활동: ${cur.topic}`}</summary>
            <div style={{ ...S.row, marginTop: 10 }}>
              {[['region', '지역'], ['field', '계열'], ['topic', '대표 활동']].map(([k, l]) => <label key={k} style={{ ...S.lab, flex: k === 'topic' ? '3 1 260px' : '1 1 110px' }}>{l}<input value={plan[k]} onChange={(e) => setPlan({ ...plan, [k]: e.target.value })} style={S.in} /></label>)}
            </div>
            <label style={S.lab}>메모 (학생에게 보이지 않습니다)<textarea rows={4} value={plan.memo} onChange={(e) => setPlan({ ...plan, memo: e.target.value })} style={S.in} /></label>
            <button type="button" disabled={busy} onClick={savePlan} style={S.btn}>학생 정보 저장</button>
          </details>}
        </div>
      )}

      <div style={{ ...S.card, ...S.row }}>
        <label style={{ ...S.lab, flex: '1 1 240px', marginBottom: 0 }}>학생 더하기<StudentPicker value={adding} onChange={setAdding} placeholder="학생을 골라 주세요" style={S.in} /></label>
        <button type="button" disabled={!adding || busy} onClick={add} style={{ ...S.btn, alignSelf: 'flex-end', opacity: adding ? 1 : 0.5 }}>기본 8주 할 일 넣기</button>
      </div>
    </div>
  );
}

const S = {
  page: { maxWidth: 1280, margin: '0 auto', padding: '18px', color: '#e8eef3' },
  dim: { color: '#9fb0be', fontSize: 13.5, margin: '0 0 12px', lineHeight: 1.7 },
  h4: { margin: '0 0 8px', fontSize: 15 },
  card: { background: '#17222e', border: '1px solid #2a3a48', borderRadius: 12, padding: 16, marginBottom: 12 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 },
  lab: { display: 'block', fontSize: 13, color: '#b8c6d2', marginBottom: 8, flex: '1 1 120px' },
  in: { display: 'block', width: '100%', marginTop: 4, padding: '9px 11px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14, lineHeight: 1.6, boxSizing: 'border-box' },
  btn: { padding: '9px 14px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' },
  gold: { background: '#C9A45C', borderColor: '#C9A45C', color: '#0E1A33' },
  th: { padding: '9px 6px', borderBottom: '1px solid #2a3a48', background: '#17222e', whiteSpace: 'nowrap' },
  td: { padding: '5px 5px', borderBottom: '1px solid #22303d', textAlign: 'center' },
  stick: { position: 'sticky', left: 0, zIndex: 1, minWidth: 170, paddingLeft: 12 },
};
