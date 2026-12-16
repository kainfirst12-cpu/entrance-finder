import { useEffect, useMemo, useState } from 'react';
import { API_BASE } from '../apiBase';
import NewsFrame from './NewsFrame';

// 📚 학생 수행평가 자료함 — 학기·과목·종류로 나눠 보고, 본문을 읽고, 분류를 고친다. 선생님만 본다(학생 코드 화면에 나가지 않음).
const ANALYSIS = '종합 분석';
const SIDE = ['평가 안내·양식', '참고 자료'];
const VIEWS = [['subject', '과목별'], ['term', '학기별'], ['category', '종류별']];

async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method, headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) { const e = new Error(j.message || `서버 응답 오류 (${res.status})`); e.auth = res.status === 401; throw e; }
  return j;
}

export default function StudentMaterials({ student, onClose, onAuthError }) {
  const [items, setItems] = useState(null);
  const [cats, setCats] = useState([]);
  const [view, setView] = useState('subject');
  const [term, setTerm] = useState('');
  const [side, setSide] = useState(false);
  const [cur, setCur] = useState(null);     // 열어 둔 자료(본문 포함)
  const [form, setForm] = useState(null);   // 고치는 중인 분류
  const [msg, setMsg] = useState('');

  const fail = (e) => { if (e.auth) onAuthError?.(); else setMsg('⚠ ' + e.message); };
  const open = (id) => { setMsg(''); setForm(null); api(`/api/board/materials/${id}`).then((j) => setCur(j.item)).catch(fail); };
  const load = () => api(`/api/board/students/${student.id}/materials`).then((j) => { setItems(j.items); setCats(j.categories); return j.items; });
  useEffect(() => {
    load().then((l) => { const a = l.find((m) => m.category === ANALYSIS); if (a) open(a.id); }).catch(fail);
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc);
  }, [student.id]);

  const all = items || [];
  const analysis = all.find((m) => m.category === ANALYSIS);
  const work = all.filter((m) => m.category !== ANALYSIS);
  const terms = [...new Set(work.map((m) => m.term))].sort().reverse();
  const hidden = work.filter((m) => SIDE.includes(m.category)).length;
  const groups = useMemo(() => {
    const map = new Map();
    for (const m of work) {
      if ((term && m.term !== term) || (!side && SIDE.includes(m.category))) continue;
      const k = m[view] || (view === 'term' ? '학기 미상' : '과목 미상');
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(m);
    }
    return [...map].sort(([a], [b]) => (view === 'term' ? b.localeCompare(a) : a.localeCompare(b, 'ko')));
  }, [items, view, term, side]);

  const save = async () => {
    try { await api(`/api/board/materials/${cur.id}`, 'PATCH', form); setCur({ ...cur, ...form }); setForm(null); await load(); setMsg('✓ 저장했습니다'); } catch (e) { fail(e); }
  };
  const remove = async () => {
    if (!window.confirm(`«${cur.title}» 자료를 입시파인더에서 지울까요? 되돌릴 수 없습니다.\n(구글 드라이브 원본은 그대로 있습니다)`)) return;
    try { await api(`/api/board/materials/${cur.id}`, 'DELETE'); setCur(null); await load(); setMsg('✓ 지웠습니다'); } catch (e) { fail(e); }
  };
  const tag = (m) => [view !== 'term' && m.term, view !== 'subject' && m.subject, view !== 'category' && m.category].filter(Boolean).join(' · ');

  return (
    <div style={S.overlay} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${student.name} 수행평가 자료`} style={S.box} onClick={(e) => e.stopPropagation()}>
        <div style={S.head}>
          <div><b style={{ fontSize: 17 }}>📚 {student.name}</b> <span style={S.dim}>{[student.school, student.grade].filter(Boolean).join(' · ')} · 자료 {work.length}건 · 선생님만 봅니다</span></div>
          <button style={S.btn} onClick={onClose}>닫기 ✕</button>
        </div>
        <div style={S.bar}>
          {VIEWS.map(([k, t]) => <button key={k} aria-pressed={view === k} style={{ ...S.btn, ...(view === k ? S.on : {}) }} onClick={() => setView(k)}>{t}</button>)}
          <select aria-label="학기" style={S.in} value={term} onChange={(e) => setTerm(e.target.value)}><option value="">모든 학기</option>{terms.map((t) => <option key={t} value={t}>{t || '학기 미상'}</option>)}</select>
          {hidden > 0 && <label style={S.chk}><input type="checkbox" checked={side} onChange={(e) => setSide(e.target.checked)} />안내·양식·참고 자료도 보기 ({hidden})</label>}
          <span role="status" style={{ fontSize: 13, color: msg.startsWith('⚠') ? '#ff9c9c' : '#5ed3a0' }}>{msg}</span>
        </div>
        <div style={S.cols}>
          <aside style={S.side}>
            {!items && <p style={S.dim}>불러오는 중…</p>}
            {items && !all.length && <p style={S.dim}>아직 등록한 수행평가 자료가 없습니다.</p>}
            {analysis && <button style={{ ...S.item, ...S.star, ...(cur?.id === analysis.id ? S.cur : {}) }} onClick={() => open(analysis.id)}>⭐ 종합 분석</button>}
            {groups.map(([k, list]) => (
              <div key={k} style={{ marginBottom: 14 }}>
                <div style={S.group}>{k} <span style={S.dim}>{list.length}</span></div>
                {list.map((m) => (
                  <button key={m.id} style={{ ...S.item, ...(cur?.id === m.id ? S.cur : {}) }} onClick={() => open(m.id)}>
                    <span style={S.tag}>{tag(m)}</span>{m.title}
                  </button>
                ))}
              </div>
            ))}
          </aside>
          <main style={S.main}>
            {!cur ? <p style={S.dim}>왼쪽에서 자료를 골라 주세요.</p> : cur.category === ANALYSIS ? (
              <div style={{ borderRadius: 12, overflow: 'hidden' }}><NewsFrame item={{ kind: ANALYSIS, title: cur.title, summary: cur.summary, body: cur.content, published_at: cur.updated_at }} /></div>
            ) : (
              <>
                <div style={S.tag}>{[cur.term, cur.subject, cur.category].filter(Boolean).join(' · ')}</div>
                <h3 style={{ margin: '4px 0 8px', fontSize: 18 }}>{cur.title}</h3>
                {cur.summary && <p style={S.sum}>{cur.summary}</p>}
                {form ? (
                  <div style={S.form}>
                    {[['title', '제목'], ['term', '학기(예: 2-1)'], ['subject', '과목']].map(([k, t]) => <label key={k} style={S.lab}>{t}<input style={{ ...S.in, width: '100%' }} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>)}
                    <label style={S.lab}>종류<select style={{ ...S.in, width: '100%' }} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{cats.filter((c) => c !== ANALYSIS).map((c) => <option key={c}>{c}</option>)}</select></label>
                    <button style={{ ...S.btn, ...S.on }} onClick={save}>저장</button> <button style={S.btn} onClick={() => setForm(null)}>취소</button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                    <button style={S.btn} onClick={() => setForm({ title: cur.title, term: cur.term, subject: cur.subject, category: cur.category })}>분류 고치기</button>
                    <button style={{ ...S.btn, color: '#ff9c9c' }} onClick={remove}>삭제</button>
                  </div>
                )}
                <details style={S.files}><summary>구글 드라이브 파일 {(cur.files || []).length}개</summary>
                  {(cur.files || []).map((f) => <div key={f.path} style={{ marginTop: 6 }}>{f.main ? '★ ' : ''}{f.path} <span style={S.dim}>{f.modified}</span></div>)}
                </details>
                {cur.content ? <div style={S.body}>{cur.content}</div> : <p style={S.dim}>글자로 옮긴 본문이 없는 자료입니다(사진·스캔). 드라이브 파일을 봐 주세요.</p>}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

const S = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 14 },
  box: { background: '#141f2b', color: '#e8eef3', border: '1px solid #2a3a48', borderRadius: 14, width: 'min(1240px, 100%)', height: '94vh', display: 'flex', flexDirection: 'column' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid #2a3a48' },
  bar: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '10px 18px', borderBottom: '1px solid #2a3a48' },
  cols: { flex: 1, minHeight: 0, display: 'flex', flexWrap: 'wrap', overflow: 'auto' },
  side: { flex: '1 1 280px', maxHeight: '100%', overflowY: 'auto', padding: '14px 14px 14px 18px', boxSizing: 'border-box' },
  main: { flex: '3 1 440px', minWidth: 0, maxHeight: '100%', overflowY: 'auto', padding: '16px 20px', boxSizing: 'border-box' },
  group: { fontSize: 14.5, fontWeight: 800, color: '#e2c68b', margin: '0 0 6px' },
  item: { display: 'block', width: '100%', textAlign: 'left', background: '#1c2937', border: '1px solid #2a3a48', borderRadius: 9, color: '#e8eef3', font: 'inherit', fontSize: 13.5, lineHeight: 1.5, padding: '8px 11px', marginBottom: 6, cursor: 'pointer' },
  cur: { border: '1px solid #C9A45C' },
  star: { fontWeight: 800, marginBottom: 14 },
  tag: { display: 'block', fontSize: 12, color: '#9fb0be' },
  sum: { fontSize: 14, lineHeight: 1.7, color: '#cfd8e0', margin: '0 0 12px' },
  body: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: '#fff', color: '#26313e', borderRadius: 10, padding: '18px 22px', fontSize: 14.5, lineHeight: 1.75 },
  files: { fontSize: 13, color: '#cfd8e0', margin: '0 0 12px', overflowWrap: 'anywhere' },
  form: { background: '#1c2937', borderRadius: 10, padding: 14, marginBottom: 12 },
  lab: { display: 'block', fontSize: 13, color: '#b8c6d2', marginBottom: 8 },
  in: { background: '#1c2937', color: '#e8eef3', border: '1px solid #33475a', borderRadius: 8, padding: '7px 10px', font: 'inherit', fontSize: 13, boxSizing: 'border-box' },
  btn: { border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', borderRadius: 8, padding: '7px 13px', font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' },
  on: { background: '#C9A45C', border: '1px solid #C9A45C', color: '#0E1A33' },
  chk: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 },
  dim: { fontSize: 13, color: '#9fb0be', fontWeight: 400 },
};
