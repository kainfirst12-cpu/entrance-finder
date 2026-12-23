import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { currentWeek, md, stateOf } from '../winterState';

// 학생 페이지 맨 위 «내 겨울방학» — 선생님이 공개한 주만 온다. 공개한 주가 없으면 아무것도 보이지 않는다.
const LABEL = { open: '하는 중', late: '아직 안 올렸어', sent: '올렸어', done: '선생님 답이 왔어' };

export default function StudentWinter({ code }) {
  const [weeks, setWeeks] = useState([]);
  const [week, setWeek] = useState(null);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const pick = useRef(null);
  const base = `${API_BASE}/api/student-view/${encodeURIComponent(code)}`;

  const call = async (url, opts) => {
    const j = await (await fetch(url, opts)).json().catch(() => ({}));
    if (!j.success) throw new Error(j.message || '연결이 잘 안 됐어. 잠시 뒤 다시 해 줘');
    return j;
  };
  const show = (list, n) => { setWeek(n); setNote(list.find((w) => w.week === n)?.note || ''); setFiles([]); if (pick.current) pick.current.value = ''; };
  useEffect(() => {
    let live = true;
    call(`${base}/winter`).then((j) => {
      if (!live || !j.weeks.length) return;
      setWeeks(j.weeks);
      const now = currentWeek(j.weeks);
      show(j.weeks, now);
    }).catch((e) => live && setMsg('⚠ ' + e.message));
    return () => { live = false; };
  }, [base]);

  if (!weeks.length) return msg ? <p role="alert" style={{ color: '#c0392b', fontSize: 13 }}>{msg}</p> : null;
  const cur = weeks.find((w) => w.week === week);
  const state = (w) => stateOf({ ...w, published_at: true }, w);
  const dirty = note !== (cur.note || '') || files.length > 0;
  const go = (n) => { if (n === week || (dirty && !window.confirm('아직 올리지 않은 내용이 있어. 그냥 넘어갈까?'))) return; show(weeks, n); setMsg(''); };
  const send = async () => {
    setBusy(true); setMsg('');
    try {
      const fd = new FormData(); fd.append('note', note); files.forEach((f) => fd.append('files', f));
      const j = await call(`${base}/winter/${week}`, { method: 'POST', body: fd });
      setWeeks(j.weeks); show(j.weeks, week); setMsg('✓ 올렸어. 선생님이 보고 답해 줄 거야');
    } catch (e) { setMsg('⚠ ' + e.message); } finally { setBusy(false); }
  };
  const removeFile = async (f) => {
    if (!window.confirm(`«${f.name}» 파일을 지울까?`)) return;
    setBusy(true); setMsg('');
    try {
      await call(`${base}/files/${f.id}`, { method: 'DELETE' });
      setWeeks((l) => l.map((w) => (w.week === week ? { ...w, files: w.files.filter((x) => x.id !== f.id) } : w)));
    } catch (e) { setMsg('⚠ ' + e.message); } finally { setBusy(false); }
  };

  return (
    <section style={{ marginTop: 20, border: '2px solid #1d6fd6', borderRadius: 14, padding: '16px 18px', background: '#f7faff' }}>
      <h2 style={{ margin: '0 0 10px', fontSize: 17, color: '#1c2733' }}>내 겨울방학</h2>
      <nav aria-label="주차" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {weeks.map((w) => {
          const s = state(w), on = w.week === week;
          return <button type="button" key={w.week} onClick={() => go(w.week)} aria-current={on ? 'step' : undefined}
            style={{ padding: '7px 12px', borderRadius: 9, border: `1px solid ${on ? '#1d6fd6' : '#cfdcec'}`, background: on ? '#1d6fd6' : '#fff', color: on ? '#fff' : '#26313e', font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{w.week}주{s === 'done' || s === 'sent' ? ' ✓' : ''}</button>;
        })}
      </nav>
      <p style={{ margin: '0 0 4px', fontSize: 13, color: '#5c6b7c' }}>{cur.week}주 · {cur.name} · {md(cur.due)} 목요일까지 · <b>{LABEL[state(cur)]}</b></p>
      <h3 style={{ margin: '0 0 6px', fontSize: 18 }}>{cur.title}</h3>
      {cur.detail && <p style={{ whiteSpace: 'pre-wrap', margin: '0 0 8px', fontSize: 14.5, lineHeight: 1.75 }}>{cur.detail}</p>}
      {cur.goal && <p style={{ margin: '0 0 12px', fontSize: 14 }}><b>여기까지 하면 끝:</b> {cur.goal}</p>}
      {cur.reply && <div style={{ background: '#e6f6ee', border: '1px solid #bfe8d2', borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 14.5, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}><b>선생님 답</b>{'\n'}{cur.reply}</div>}
      <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700 }}>내가 한 것
        <textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="한 만큼만 네 말로 적어. 사진만 올려도 괜찮아."
          style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 5, padding: 11, borderRadius: 9, border: '1px solid #cfdcec', font: 'inherit', fontWeight: 400, fontSize: 14.5, lineHeight: 1.6 }} /></label>
      {cur.files.map((f) => <div key={f.id} style={{ fontSize: 13.5, marginTop: 6, wordBreak: 'break-all' }}>올린 파일: {f.name} <button type="button" disabled={busy} onClick={() => removeFile(f)} style={{ border: 0, background: 'none', color: '#c0392b', cursor: 'pointer', font: 'inherit', fontSize: 13 }}>지우기</button></div>)}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        <input ref={pick} type="file" multiple aria-label="사진이나 파일 고르기" accept=".pdf,.docx,.hwp,.hwpx,.xlsx,.txt,image/*" onChange={(e) => setFiles([...e.target.files])} style={{ fontSize: 13.5, maxWidth: '100%' }} />
        <button type="button" disabled={busy || !(dirty || (!cur.submitted_at && cur.files.length))} onClick={send}
          style={{ padding: '10px 22px', borderRadius: 9, border: 0, background: '#1d6fd6', color: '#fff', font: 'inherit', fontSize: 14.5, fontWeight: 700, cursor: 'pointer', opacity: busy || !dirty ? 0.5 : 1 }}>{busy ? '올리는 중…' : cur.submitted_at ? '다시 올리기' : '올리기'}</button>
      </div>
      <p role="status" style={{ minHeight: 18, margin: '8px 0 0', fontSize: 13.5, color: msg.startsWith('⚠') ? '#c0392b' : '#1a7f4e' }}>{msg}</p>
    </section>
  );
}
