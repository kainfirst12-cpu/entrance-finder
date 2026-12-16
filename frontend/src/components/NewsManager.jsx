import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import { newsDate, newsDocument } from '../newsHtml';
import NewsFrame from './NewsFrame';

// 📰 소식란 관리 — 관리자(패스파인더) 전용. 쓴 글은 '학생에게 공개'해야 본인 학생의 «내 기록 보기»에 나온다.
const EMPTY = { id: null, kind: '뉴스', title: '', summary: '', body: '', format: 'md', pinned: false, published: false, homepage: false };
const NEWS_SITE = 'https://pathfinder-news.vercel.app';
const pick = ({ id, kind, title, summary, body, format, pinned, published, homepage }) => ({ id, kind, title, summary, body, format, pinned, published, homepage: !!homepage });

async function api(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}/api/news${path}`, {
    method,
    headers: { Authorization: `Bearer ${localStorage.getItem('ef_token')}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) { const e = new Error(j.message || `서버 응답 오류 (${res.status})`); e.auth = res.status === 401; throw e; }
  return j;
}

export default function NewsManager({ onAuthError }) {
  const [items, setItems] = useState([]);
  const [f, setF] = useState(EMPTY);
  const [saved, setSaved] = useState(EMPTY);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);
  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setMsg(''); setF((p) => ({ ...p, [k]: v }));
  };

  const fail = (e) => { if (e.auth) onAuthError?.(); else setMsg('⚠ ' + e.message); };
  const load = () => api('').then((j) => setItems(j.items)).catch(fail);
  useEffect(() => { load(); }, []);

  const edit = (n) => {
    if (dirty && !window.confirm('저장하지 않은 내용이 있습니다. 버리고 다른 글을 열까요?')) return;
    const v = pick(n); setF(v); setSaved(v); setMsg('');
  };
  const live = saved.published && saved.homepage; // 지금 인터넷에 나가 있는 글
  const save = async (published) => {
    if (published && f.homepage && !live
      && !window.confirm('홈페이지에도 공개하면 누구나 볼 수 있습니다.\n학생 이름·연락처가 없는지 확인하셨나요?')) return;
    setBusy(true); setMsg('');
    try {
      const { item } = await api(f.id ? `/${f.id}` : '', f.id ? 'PUT' : 'POST', { ...f, published });
      const v = pick(item); setF(v); setSaved(v);
      await load();
      setMsg(published ? (v.homepage ? '✓ 학생 화면과 홈페이지에 공개했습니다(홈페이지는 1분 안에 바뀝니다)' : live ? '✓ 학생 화면에만 공개합니다. 홈페이지에서는 1분 안에 내려갑니다' : '✓ 학생 화면에 공개했습니다') : '✓ 임시저장했습니다(학생에게 보이지 않습니다)');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(`«${saved.title}» 글을 완전히 지울까요? 되돌릴 수 없습니다.`)) return;
    setBusy(true);
    try { await api(`/${f.id}`, 'DELETE'); setF(EMPTY); setSaved(EMPTY); await load(); setMsg('✓ 지웠습니다'); }
    catch (e) { fail(e); } finally { setBusy(false); }
  };
  const readFile = async (file) => {
    if (!file) return;
    const body = await file.text();
    const title = body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim();
    setMsg(''); setF((p) => ({ ...p, format: 'html', body, title: p.title || title || file.name.replace(/\.html?$/i, '') }));
  };
  const publishedAt = items.find((n) => n.id === f.id)?.published_at;
  const view = useMemo(() => ({ ...f, published_at: publishedAt || new Date().toISOString() }), [f, publishedAt]);
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([newsDocument(view)], { type: 'text/html;charset=utf-8' }));
    a.download = `${(f.title || '소식').replace(/[\\/:*?"<>|]/g, '')}.html`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div style={S.page}>
      <h2 style={{ margin: '0 0 4px', fontSize: 21 }}>📰 소식란</h2>
      <p style={S.dim}>뉴스·메시지·보고서를 쓰고 «학생에게 공개»를 누르면, 내 학생이 학생 코드로 들어온 화면 맨 위에 보입니다. «홈페이지에도 공개»까지 체크하면 학원 홈페이지에도 나옵니다.</p>
      <div style={S.cols}>
        <aside style={{ flex: '1 1 230px', minWidth: 0 }}>
          <button type="button" style={{ ...S.btn, ...S.gold, width: '100%', marginBottom: 10 }} onClick={() => edit(EMPTY)}>+ 새 글 쓰기</button>
          {!items.length && <p style={S.dim}>아직 쓴 글이 없습니다.</p>}
          {items.map((n) => (
            <button type="button" key={n.id} onClick={() => edit(n)} aria-current={n.id === f.id} style={{ ...S.item, borderColor: n.id === f.id ? '#C9A45C' : '#2a3a48' }}>
              <span style={{ fontSize: 12, color: n.published ? '#5ed3a0' : '#c9b27a' }}>{n.kind} · {n.published ? `공개 ${newsDate(n.published_at)}${n.homepage ? ' · 🌐 홈페이지' : ''}` : '임시저장'}</span>
              <b style={{ display: 'block', marginTop: 2 }}>{n.pinned ? '📌 ' : ''}{n.title}</b>
            </button>
          ))}
        </aside>
        <div style={{ flex: '3 1 420px', minWidth: 0 }}>
          <div style={{ ...S.row, alignItems: 'flex-start' }}>
            <label style={S.lab}>종류<select value={f.kind} onChange={set('kind')} style={S.in}>{['뉴스', '메시지', '보고서'].map((k) => <option key={k}>{k}</option>)}</select></label>
            <label style={{ ...S.lab, flex: '1 1 240px' }}>제목<input value={f.title} onChange={set('title')} maxLength={200} style={S.in} /></label>
          </div>
          <label style={S.lab}>한 줄 설명(선택)<input value={f.summary} onChange={set('summary')} maxLength={300} style={S.in} /></label>
          <label style={S.lab}>{f.format === 'html' ? '내용 (HTML)' : '내용'}<textarea value={f.body} onChange={set('body')} rows={14} style={{ ...S.in, resize: 'vertical', lineHeight: 1.6 }} /></label>
          <p style={S.dim}>
            {f.format === 'html'
              ? <>불러온 HTML 을 그대로 보여 줍니다. 안의 스크립트는 실행되지 않습니다. <button type="button" style={S.link} onClick={() => setF((p) => ({ ...p, format: 'md' }))}>일반 글로 바꾸기</button></>
              : <>그냥 쓰셔도 됩니다. 서식: <code>## 소제목</code> · <code>- 목록</code> · <code>- [ ] 점검표</code> · <code>**굵게**</code> · <code>{'> 상자'}</code> · <code>| 표 | 칸 |</code> · <code>[글자](https://주소)</code></>}
          </p>
          <div style={S.row}>
            <button type="button" disabled={busy} style={{ ...S.btn, ...S.gold }} onClick={() => save(true)}>{saved.published ? '고친 내용 공개' : '학생에게 공개'}</button>
            <button type="button" disabled={busy} style={S.btn} onClick={() => save(false)}>{saved.published ? '공개 취소(임시저장)' : '임시저장'}</button>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}><input type="checkbox" checked={f.pinned} onChange={set('pinned')} />맨 위 고정</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}><input type="checkbox" checked={f.homepage} onChange={set('homepage')} />🌐 홈페이지에도 공개</label>
            <button type="button" style={S.btn} onClick={() => fileRef.current?.click()}>HTML 파일 불러오기</button>
            <button type="button" disabled={!f.body} style={S.btn} onClick={download}>HTML 내려받기</button>
            {f.id && <button type="button" disabled={busy} style={{ ...S.btn, color: '#ff9c9c' }} onClick={remove}>삭제</button>}
            <input ref={fileRef} type="file" accept=".html,.htm" style={{ display: 'none' }} onChange={(e) => { readFile(e.target.files[0]); e.target.value = ''; }} />
          </div>
          <p role="status" style={{ minHeight: 20, fontSize: 13.5, color: msg.startsWith('⚠') ? '#ff9c9c' : msg ? '#5ed3a0' : '#c9b27a' }}>{msg || (dirty ? '저장하지 않은 내용이 있습니다' : '')}</p>
          {live && (
            <p style={{ ...S.dim, color: '#e8eef3' }}>카톡에 보낼 링크: <a href={`${NEWS_SITE}/n/${saved.id}`} target="_blank" rel="noopener noreferrer" style={{ color: '#C9A45C' }}>{NEWS_SITE}/n/{saved.id}</a>{' '}
              <button type="button" style={S.link} onClick={() => navigator.clipboard.writeText(`${NEWS_SITE}/n/${saved.id}`).then(() => setMsg('✓ 링크를 복사했습니다'), () => setMsg('⚠ 복사하지 못했습니다. 주소를 직접 복사해 주세요'))}>복사</button></p>
          )}
          {f.body && <><h3 style={{ fontSize: 15, margin: '6px 0 8px' }}>학생에게 보이는 모습</h3><div style={{ borderRadius: 12, overflow: 'hidden' }}><NewsFrame item={view} /></div></>}
        </div>
      </div>
    </div>
  );
}

const S = {
  page: { maxWidth: 1180, margin: '0 auto', padding: '22px 18px', color: '#e8eef3' },
  dim: { color: '#9fb0be', fontSize: 13, margin: '0 0 12px', lineHeight: 1.7 },
  cols: { display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' },
  row: { display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' },
  lab: { display: 'block', fontSize: 13, color: '#b8c6d2', marginBottom: 10 },
  in: { display: 'block', width: '100%', marginTop: 4, padding: '10px 12px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14.5, boxSizing: 'border-box' },
  btn: { padding: '9px 14px', borderRadius: 9, border: '1px solid #33475a', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' },
  gold: { background: '#C9A45C', borderColor: '#C9A45C', color: '#0E1A33' },
  item: { display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px', marginBottom: 8, borderRadius: 10, borderWidth: 1, borderStyle: 'solid', background: '#1c2937', color: '#e8eef3', font: 'inherit', fontSize: 14, cursor: 'pointer' },
  link: { border: 0, background: 'none', color: '#C9A45C', font: 'inherit', textDecoration: 'underline', cursor: 'pointer', padding: 0 },
};
