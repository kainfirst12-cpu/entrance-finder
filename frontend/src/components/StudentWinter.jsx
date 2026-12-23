import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { currentWeek, md, stateOf } from '../winterState';

// 학생 페이지 맨 위 «내 겨울방학» — 선생님이 공개한 주만 온다. 공개한 주가 없으면 아무것도 보이지 않는다.
const LABEL = { open: '하는 중', late: '날짜가 지났어', sent: '올렸어', done: '선생님 답이 왔어' };
const ALL = [1, 2, 3, 4, 5, 6, 7, 8];
const HINT = '막히면 이렇게 해 봐:';

export default function StudentWinter({ code, onLoad }) {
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
      if (!live) return;
      onLoad?.(j.weeks.length);
      if (!j.weeks.length) return;
      setWeeks(j.weeks);
      const now = currentWeek(j.weeks);
      show(j.weeks, now);
    }).catch((e) => { if (live) { setMsg('⚠ ' + e.message); onLoad?.(0); } });
    return () => { live = false; };
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!weeks.length) return msg ? <p role="alert" className="sv-msg bad">{msg}</p> : null;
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

  const now = state(cur), hasFile = files.length > 0;
  return (
    <section className="sv-card">
      <h2>내 겨울방학</h2>
      <ol className="sv-steps" aria-label="주차">
        {ALL.map((n) => {
          const w = weeks.find((x) => x.week === n);
          if (!w) return <li key={n}><span aria-label={`${n}주, 아직 열리지 않음`}>{n}주</span></li>;
          const ok = ['done', 'sent'].includes(state(w));
          return <li key={n}><button type="button" onClick={() => go(n)} aria-current={n === week ? 'step' : undefined} aria-label={`${n}주 ${w.name}, ${LABEL[state(w)]}`}>{n}주{ok && <small>✓</small>}</button></li>;
        })}
      </ol>
      <p className="sv-due"><span>{cur.week}주 · {md(cur.due)}(목)까지</span><b className={now}>{LABEL[now]}</b></p>
      <h3>{cur.title}</h3>
      {cur.reply && <div className="sv-reply"><b>선생님 답</b>{cur.reply}</div>}
      <div className="sv-detail">
        {String(cur.detail || '').split(/\n{2,}/).filter(Boolean).map((t, i) => (t.startsWith(HINT)
          ? <p key={i} className="hint"><span className="sv-hintname">막히면 이렇게 해 봐</span>{t.slice(HINT.length).trim()}</p>
          : <p key={i}>{t}</p>))}
      </div>
      {cur.goal && <p className="sv-goal"><b>여기까지 하면 끝:</b> {cur.goal}</p>}
      <div className="sv-answer">
        <label htmlFor="sv-winter-note">내 답</label>
        <p className="sv-note">카톡으로 보냈으면 여기에는 안 적어도 돼.</p>
        <textarea id="sv-winter-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="한 만큼만 네 말로 적어." />
        {cur.files.map((f) => <div key={f.id} className="sv-line"><span className="grow">{f.name}</span><button type="button" className="sv-del" disabled={busy} onClick={() => removeFile(f)}>지우기</button></div>)}
        <input ref={pick} type="file" multiple hidden accept=".pdf,.docx,.hwp,.hwpx,.xlsx,.txt,image/*" onChange={(e) => setFiles([...e.target.files])} />
        {hasFile && <p className="sv-note" style={{ marginBottom: 10 }}>고른 파일: {files.map((f) => f.name).join(', ')}</p>}
        <div className="sv-row">
          <button type="button" className="sv-btn2" disabled={busy} onClick={() => pick.current?.click()}>{hasFile ? '파일 다시 고르기' : '사진·파일 고르기'}</button>
          <button type="button" className="sv-btn" disabled={busy || !(dirty || (!cur.submitted_at && cur.files.length))} onClick={send}>{busy ? '올리는 중…' : cur.submitted_at ? '다시 올리기' : '올리기'}</button>
        </div>
        <p role="status" className={`sv-msg${msg.startsWith('⚠') ? ' bad' : ''}`}>{msg}</p>
      </div>
    </section>
  );
}
