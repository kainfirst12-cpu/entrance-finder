import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { newsDocument } from '../newsHtml';
import NewsFrame from './NewsFrame';
import StudentPicker from './StudentPicker';
import { gradeOf } from '../studentGroups';

// ❄️ 겨울방학 학생부 집중 컨설팅 — 관리자(패스파인더) 전용.
// 학생 고르기 → 목표 대학·수강 예정 과목·학생부 자료 → 단계별 초안(AI) → 선생님이 고쳐 저장 → 학생에게 공개.
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('ef_token')}` });

function check(res, j) {
  if (!res.ok || !j.success) { const e = new Error(j.message || `서버 응답 오류 (${res.status})`); e.auth = res.status === 401; throw e; }
  return j;
}
async function api(path, method = 'GET', body, headers = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method, headers: { ...auth(), ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  return check(res, await res.json().catch(() => ({})));
}
// 오래 걸리는 기존 API(SSE)의 마지막 결과만 읽는다
async function sse(path, opts) {
  const res = await fetch(`${API_BASE}${path}`, opts);
  const text = await res.text();
  if (!(res.headers.get('content-type') || '').includes('event-stream')) { let j = {}; try { j = JSON.parse(text); } catch { /* 본문 없음 */ } return check(res, j); }
  const last = text.split('\n').filter((l) => l.startsWith('data: ')).pop();
  return check(res, last ? JSON.parse(last.slice(6)) : { message: '서버 연결이 끊겼습니다. 다시 해 주세요' });
}
const infoOf = (w) => ({ targets: w.targets || [], subjects: w.subjects || '', memo: w.memo || '', source_text: w.source_text || '' });

export default function WinterConsult({ getActiveKey, selectedModel, aiGroup, onAuthError }) {
  const [items, setItems] = useState([]);
  const [tracks, setTracks] = useState([]);
  const [student, setStudent] = useState(null);
  const [track, setTrack] = useState('build');
  const [cur, setCur] = useState(null);
  const [info, setInfo] = useState(null);
  const [jobs, setJobs] = useState({});
  const [tab, setTab] = useState('info');   // 'info' | 단계 key
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const fileRef = useRef(null);

  const T = tracks.find((t) => t.key === cur?.track);
  const st = T?.steps.find((s) => s.key === tab);
  const value = st ? cur.steps?.[st.key] : null;
  const running = Object.entries(jobs).filter(([, j]) => j.status === 'running').map(([k]) => k);
  const infoDirty = !!cur && !!info && JSON.stringify(info) !== JSON.stringify(infoOf(cur));
  const draftDirty = editing && draft !== (value?.content || '');
  const dirty = infoDirty || draftDirty;

  const fail = (e) => { if (e.auth) onAuthError?.(); else setMsg('⚠ ' + e.message); };
  const run = async (name, fn) => { setBusy(name); setMsg(''); try { await fn(); } catch (e) { fail(e); } finally { setBusy(''); } };
  const loadList = () => api('/api/winter').then((j) => { setItems(j.items); setTracks(j.tracks); }).catch(fail);
  useEffect(() => { loadList(); }, []);

  const take = (j) => { setCur(j.item); setJobs(j.jobs || {}); };
  const leave = () => !dirty || window.confirm('저장하지 않은 내용이 있습니다. 버리고 옮길까요?');
  const go = (key) => { if (key === tab || !leave()) return; setInfo(infoOf(cur)); setEditing(false); setTab(key); setMsg(''); };
  const openItem = (id) => run('open', async () => { const j = await api(`/api/winter/${id}`); take(j); setInfo(infoOf(j.item)); setEditing(false); setTab('info'); });
  const create = () => run('create', async () => {
    const j = await api('/api/winter', 'POST', { studentId: student?.id, track });
    take(j); setInfo(infoOf(j.item)); setEditing(false); setTab('info'); loadList();
  });
  const close = () => { if (!leave()) return; setCur(null); setInfo(null); setJobs({}); setEditing(false); setMsg(''); loadList(); };

  // 작성 중인 단계가 있으면 5초마다 상태를 묻는다. 고치는 중인 글(draft)은 건드리지 않는다.
  const curId = cur?.id, polling = running.length > 0;
  useEffect(() => {
    if (!curId || !polling) return undefined;
    let live = true;
    const t = setInterval(() => api(`/api/winter/${curId}`).then((j) => {
      if (!live) return;
      setJobs(j.jobs); setCur((c) => (c?.id === curId ? { ...c, steps: j.item.steps } : c));
    }).catch((e) => live && fail(e)), 5000);
    return () => { live = false; clearInterval(t); };
  }, [curId, polling]);

  const saveInfo = async () => { const j = await api(`/api/winter/${cur.id}`, 'PUT', info); take(j); setInfo(infoOf(j.item)); };
  const aiHeaders = () => ({ 'x-api-key': getActiveKey?.() || '', 'x-ai-model': aiGroup || 'claude', 'x-ai-submodel': selectedModel || 'claude' });
  const generate = () => run('gen', async () => {
    if (value?.content && !window.confirm('지금 글을 새 초안으로 바꿀까요? 바로 앞 글은 한 번 되돌릴 수 있습니다.')) return;
    const j = await api(`/api/winter/${cur.id}/steps/${st.key}/generate`, 'POST', {}, aiHeaders());
    setEditing(false); setJobs(j.jobs);
  });
  const saveStep = (content, note) => run('save', async () => {
    take(await api(`/api/winter/${cur.id}/steps/${st.key}`, 'PUT', { content })); setEditing(false); setMsg(note);
  });
  const publish = () => run('pub', async () => {
    const j = await api(`/api/winter/${cur.id}/publish`, 'POST', {}); take(j);
    setMsg(`✓ 학생 화면에 공개했습니다${j.missing.length ? ` (아직 없는 결과물: ${j.missing.join(', ')})` : ''}`);
  });
  const toRoadmap = () => run('road', async () => {
    if (!window.confirm('이 로드맵을 학생이 하나씩 체크하는 로드맵으로도 만들까요? AI 를 한 번 더 씁니다.')) return;
    const j = await sse('/api/roadmap/analyze', { method: 'POST', headers: { ...auth(), ...aiHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ text: value.content, filename: `${cur.student_name} ${T.name} 로드맵` }) });
    await api(`/api/board/students/${cur.student_id}/roadmaps`, 'POST', j.roadmap);
    setMsg(`✓ 체크형 로드맵을 만들었습니다(${j.roadmap.items.length}개 항목). 학생 화면의 «생기부 로드맵»에 보입니다`);
  });
  const upload = (files) => run('file', async () => {
    if (!files.length) return;
    const fd = new FormData(); [...files].forEach((f) => fd.append('files', f));
    const key = getActiveKey?.();
    const j = await sse('/api/assessment/extract', { method: 'POST', headers: { ...auth(), ...(key ? aiHeaders() : {}) }, body: fd });
    if (!j.text?.trim()) throw new Error('글자를 읽지 못했습니다. 스캔본이면 설정에 AI 키를 넣어 주세요');
    setInfo((p) => ({ ...p, source_text: [p.source_text, j.text].filter(Boolean).join('\n\n') }));
    setMsg('✓ 자료를 불러왔습니다. «자료 저장»을 눌러 주세요');
  });
  const remove = () => run('del', async () => {
    if (!window.confirm(`${cur.student_name} 학생의 컨설팅 자료를 완전히 지울까요? 되돌릴 수 없습니다.\n(이미 학생에게 공개한 기록은 학생 관리 보드에 남습니다)`)) return;
    await api(`/api/winter/${cur.id}`, 'DELETE'); setCur(null); setInfo(null); setJobs({}); await loadList();
  });

  const whole = useMemo(() => {
    if (!T) return null;
    const body = T.steps.filter((s) => cur.steps?.[s.key]?.content).map((s) => `# ${s.output}\n\n${cur.steps[s.key].content}`).join('\n\n---\n\n');
    return body && { kind: `겨울방학 학생부 집중 컨설팅 ${T.name}`, title: `${cur.student_name} 학생 컨설팅 결과`, summary: [cur.student_school, cur.student_grade, cur.student_major].filter(Boolean).join(' · '), published_at: new Date().toISOString(), body };
  }, [cur, T]);
  const printAll = () => {
    const w = window.open('', '_blank');
    if (!w) { setMsg('⚠ 새 창이 막혔습니다. 브라우저에서 팝업을 허용해 주세요'); return; }
    w.document.write(newsDocument(whole)); w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
  };
  const preview = useMemo(() => (st && value?.content ? { kind: T.name, title: st.output, body: editing ? draft : value.content } : null), [st, value, editing, draft, T]);

  const status = <p role="status" style={{ minHeight: 20, fontSize: 13.5, color: msg.startsWith('⚠') ? '#ff9c9c' : '#5ed3a0' }}>{msg}</p>;

  if (!cur) {
    return (
      <div style={S.page}>
        <h2 style={S.h2}>❄️ 겨울방학 학생부 집중 컨설팅</h2>
        <p style={S.dim}>학생을 고르면 5단계 분석과 종합 컨설팅까지 결과물 6종을 차례로 만듭니다.</p>
        <div style={S.card}>
          <div style={S.row}>
            <label style={{ ...S.lab, flex: '1 1 220px' }}>학생<StudentPicker value={student} onChange={(s) => { setStudent(s); const g = gradeOf(s); if (g === '고1') setTrack('build'); if (g === '고2') setTrack('final'); }} placeholder="학생을 골라 주세요" style={S.in} /></label>
            <label style={{ ...S.lab, flex: '1 1 260px' }}>프로그램<select value={track} onChange={(e) => setTrack(e.target.value)} style={S.in}>{tracks.map((t) => <option key={t.key} value={t.key}>{t.name} — {t.label}</option>)}</select></label>
            <button type="button" disabled={!student || !!busy} onClick={create} style={{ ...S.btn, ...S.gold, opacity: student ? 1 : 0.5 }}>컨설팅 시작</button>
          </div>
          <ol style={{ margin: '4px 0 0', paddingLeft: 20, fontSize: 13.5, lineHeight: 1.8 }}>
            {tracks.find((t) => t.key === track)?.steps.map((s) => <li key={s.key}><b>{s.title}</b> <span style={{ color: '#9fb0be' }}>— {s.desc}</span></li>)}
          </ol>
        </div>
        {status}
        <h3 style={{ fontSize: 16 }}>진행 중인 컨설팅</h3>
        {!items.length && <p style={S.dim}>아직 시작한 컨설팅이 없습니다.</p>}
        {items.map((w) => (
          <button type="button" key={w.id} onClick={() => openItem(w.id)} style={S.item}>
            <b>{w.student_name}</b> <span style={{ color: '#9fb0be' }}>{[w.student_school, w.student_grade].filter(Boolean).join(' ')}</span>
            <span style={{ marginLeft: 'auto', fontSize: 13 }}>{tracks.find((t) => t.key === w.track)?.name} · {w.done}/6 완성{w.record_id ? ' · 공개함' : ''}</span>
          </button>
        ))}
      </div>
    );
  }

  const setTarget = (i, k) => (e) => { const v = e.target.value; setInfo((p) => { const t = Array.from({ length: T.targetCount }, (_, n) => p.targets[n] || { univ: '', dept: '', type: '' }); t[i] = { ...t[i], [k]: v }; return { ...p, targets: t }; }); };
  const job = st && jobs[st.key];
  return (
    <div style={S.page}>
      <button type="button" onClick={close} style={S.link}>← 컨설팅 목록</button>
      <h2 style={{ ...S.h2, marginTop: 8 }}>{cur.student_name} 학생 · {T.name}</h2>
      <p style={S.dim}>{[T.label, cur.student_school, cur.student_grade, cur.student_major && `희망 ${cur.student_major}`].filter(Boolean).join(' · ')}</p>
      <nav aria-label="컨설팅 단계" style={S.tabs}>
        {[{ key: 'info', title: '기본 자료' }, ...T.steps].map((s, i) => {
          const v = cur.steps?.[s.key], state = jobs[s.key]?.status === 'running' ? '작성 중' : jobs[s.key]?.status === 'error' ? '실패' : v?.cut ? '끊김' : v?.content ? '✓' : '';
          return <button type="button" key={s.key} onClick={() => go(s.key)} aria-current={tab === s.key ? 'step' : undefined} style={{ ...S.tab, ...(tab === s.key ? S.gold : {}) }}>{i ? `${String(i).padStart(2, '0')} ` : ''}{s.title}{state && <b> {state}</b>}</button>;
        })}
      </nav>

      {tab === 'info' && info && (
        <div style={S.card}>
          <h3 style={S.h3}>목표 대학 ({T.targetCount}곳)</h3>
          {Array.from({ length: T.targetCount }, (_, i) => (
            <div key={i} style={S.row}>
              {[['univ', '대학', '예: 국민대'], ['dept', '학과', '예: 사회학과'], ['type', '전형(선택)', '예: 학생부종합']].map(([k, l, ph]) => (
                <label key={k} style={{ ...S.lab, flex: '1 1 150px' }}>{l}<input value={info.targets[i]?.[k] || ''} onChange={setTarget(i, k)} placeholder={ph} style={S.in} /></label>
              ))}
            </div>
          ))}
          <label style={S.lab}>새 학년 수강 예정 과목<input value={info.subjects} onChange={(e) => setInfo({ ...info, subjects: e.target.value })} placeholder="쉼표로 나눠 적어 주세요" style={S.in} /></label>
          <label style={S.lab}>선생님 메모(선택)<textarea rows={3} value={info.memo} onChange={(e) => setInfo({ ...info, memo: e.target.value })} style={S.in} /></label>
          <h3 style={S.h3}>학생부·수행평가 자료</h3>
          <p style={S.dim}>앱에 저장된 생기부 분석·수행평가·성적·로드맵은 자동으로 함께 읽습니다. 저장되지 않은 학생부나 보고서만 올려 주세요.</p>
          <button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()} style={S.btn}>{busy === 'file' ? '읽는 중…' : '파일 올리기 (PDF·워드·한글·사진)'}</button>
          <input ref={fileRef} type="file" multiple accept=".pdf,.docx,.hwp,.hwpx,.txt,image/*" style={{ display: 'none' }} onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
          <label style={{ ...S.lab, marginTop: 10 }}>불러온 내용 ({info.source_text.length.toLocaleString()}자)<textarea rows={8} value={info.source_text} onChange={(e) => setInfo({ ...info, source_text: e.target.value })} style={S.in} /></label>
          {info.source_text.length > 60000 && <p style={{ ...S.dim, color: '#ffcf8a' }}>앞의 6만 자까지만 분석에 쓰입니다. 필요한 부분만 남겨 주세요.</p>}
          <div style={S.row}>
            <button type="button" disabled={!!busy} onClick={() => run('info', async () => { await saveInfo(); setMsg('✓ 저장했습니다'); })} style={{ ...S.btn, ...S.gold }}>자료 저장</button>
            {infoDirty && <span style={{ color: '#ffcf8a', fontSize: 13 }}>저장하지 않은 내용이 있습니다</span>}
            <button type="button" disabled={!!busy || polling} onClick={remove} style={{ ...S.btn, color: '#ff9c9c', marginLeft: 'auto' }}>컨설팅 삭제</button>
          </div>
        </div>
      )}

      {st && (
        <div style={S.card}>
          <h3 style={S.h3}>{st.output}</h3>
          <p style={S.dim}>{st.desc}</p>
          {job?.status === 'running' && <p style={{ color: '#ffcf8a' }}>초안을 쓰고 있습니다. 몇 분 걸릴 수 있고, 화면을 닫아도 저장됩니다.</p>}
          {job?.status === 'error' && <p role="alert" style={{ color: '#ff9c9c' }}>초안을 쓰지 못했습니다: {job.message}</p>}
          {value?.cut && <p role="alert" style={{ color: '#ff9c9c' }}>글이 중간에 끊겼습니다. 다시 쓰거나, 직접 마무리해 저장해 주세요. 그 전에는 공개되지 않습니다.</p>}
          {value?.content && !value.edited && <p style={{ ...S.dim, color: '#ffcf8a' }}>AI 초안입니다. 학생부 원문과 모집요강을 대조한 뒤 공개해 주세요.</p>}
          <div style={S.row}>
            <button type="button" disabled={!!busy || job?.status === 'running'} onClick={generate} style={{ ...S.btn, ...(value?.content ? {} : S.gold) }}>{value?.content ? '초안 다시 쓰기' : '초안 쓰기 (AI)'}</button>
            {!editing && <button type="button" disabled={job?.status === 'running'} onClick={() => { setDraft(value?.content || ''); setEditing(true); }} style={S.btn}>{value?.content ? '고치기' : '직접 쓰기'}</button>}
            {editing && <button type="button" disabled={!!busy} onClick={() => saveStep(draft, '✓ 저장했습니다')} style={{ ...S.btn, ...S.gold }}>저장</button>}
            {editing && <button type="button" onClick={() => leave() && setEditing(false)} style={S.btn}>취소</button>}
            {!editing && value?.prev && !value.edited && <button type="button" disabled={!!busy || job?.status === 'running'} onClick={() => saveStep(value.prev, '✓ 앞 글로 되돌렸습니다')} style={S.btn}>앞 글로 되돌리기</button>}
            {st.key === 'roadmap' && value?.content && !editing && <button type="button" disabled={!!busy || value.cut} onClick={toRoadmap} style={S.btn}>{busy === 'road' ? '만드는 중…' : '체크형 로드맵으로도 만들기'}</button>}
          </div>
          {editing && <textarea aria-label={`${st.output} 내용`} rows={18} value={draft} onChange={(e) => setDraft(e.target.value)} style={{ ...S.in, lineHeight: 1.6 }} />}
          {preview?.body && <div style={{ borderRadius: 12, overflow: 'hidden', marginTop: 12 }}><NewsFrame item={preview} /></div>}
        </div>
      )}
      {status}
      <div style={{ ...S.card, ...S.row, marginBottom: 0 }}>
        <b style={{ flex: '1 1 200px' }}>결과물 {T.steps.filter((s) => cur.steps?.[s.key]?.content).length}/6{cur.record_id ? ' · 학생에게 공개함' : ''}</b>
        <button type="button" disabled={!whole} onClick={printAll} style={S.btn}>전체 인쇄·PDF</button>
        <button type="button" disabled={!whole || !!busy || polling || dirty} onClick={publish} style={{ ...S.btn, ...S.gold, opacity: !whole || polling || dirty ? 0.5 : 1 }}>{cur.record_id ? '고친 내용 다시 공개' : '학생에게 공개'}</button>
      </div>
    </div>
  );
}

const S = {
  page: { maxWidth: 1080, margin: '0 auto', padding: '22px 18px', color: '#e8eef3' },
  h2: { margin: '0 0 4px', fontSize: 21 }, h3: { margin: '0 0 8px', fontSize: 16 },
  dim: { color: '#9fb0be', fontSize: 13.5, margin: '0 0 12px', lineHeight: 1.7 },
  card: { background: '#17222e', border: '1px solid #2a3a48', borderRadius: 12, padding: 16, marginBottom: 12 },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 },
  lab: { display: 'block', fontSize: 13, color: '#b8c6d2', marginBottom: 8 },
  in: { display: 'block', width: '100%', marginTop: 4, padding: '10px 12px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14.5, boxSizing: 'border-box' },
  btn: { padding: '9px 14px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' },
  gold: { background: '#C9A45C', borderColor: '#C9A45C', color: '#0E1A33' },
  item: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', width: '100%', textAlign: 'left', padding: '12px 14px', marginBottom: 8, borderRadius: 10, border: '1px solid #2a3a48', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14.5, cursor: 'pointer' },
  tabs: { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tab: { padding: '8px 12px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 13, cursor: 'pointer' },
  link: { border: 0, background: 'none', color: '#C9A45C', font: 'inherit', fontSize: 14, cursor: 'pointer', padding: 0 },
};
