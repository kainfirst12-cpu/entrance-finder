import { useEffect, useState } from 'react';
import { API_BASE } from '../apiBase';
import { newsDate } from '../newsHtml';
import NewsFrame from './NewsFrame';

// 학생 페이지의 소식란 — 선생님이 공개한 글만, 읽기 전용
const isNew = (d) => Date.now() - new Date(d).getTime() < 7 * 86400e3;

async function get(url) {
  const j = await (await fetch(url)).json();
  if (!j.success) throw new Error(j.message || '불러오기 실패');
  return j;
}

export default function StudentNews({ code, onLoad }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);   // 펼친 글 id
  const [bodies, setBodies] = useState({}); // id → 본문까지 담긴 글
  const [all, setAll] = useState(false);
  const base = `${API_BASE}/api/student-view/${encodeURIComponent(code)}/news`;

  useEffect(() => {
    let live = true;
    get(base).then((j) => { if (live) { setItems(j.items); onLoad?.(j.items.length); } }).catch(() => { if (live) { setError('소식을 불러오지 못했어. 잠시 뒤 다시 열어 줘.'); onLoad?.(0); } });
    return () => { live = false; };
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (id) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id); setError('');
    if (bodies[id]) return;
    try { const j = await get(`${base}/${id}`); setBodies((b) => ({ ...b, [id]: j.item })); }
    catch { setOpen(null); setError('글을 열지 못했어. 잠시 뒤 다시 눌러 줘.'); }
  };

  if (!items.length && !error) return null;
  return (
    <section className="sv-card">
      <h2>선생님 소식</h2>
      {error && <p role="alert" className="sv-msg bad">{error}</p>}
      {(all ? items : items.slice(0, 3)).map((n) => (
        <div key={n.id}>
          <button type="button" onClick={() => toggle(n.id)} aria-expanded={open === n.id} className="sv-rec">
            <span className="grow"><b>{n.title}</b><small>{[isNew(n.published_at) && '새 글', n.kind, newsDate(n.published_at)].filter(Boolean).join(' · ')}</small>{n.summary && <small style={{ display: 'block' }}>{n.summary}</small>}</span>
            <i>{open === n.id ? '닫기' : '읽기'}</i>
          </button>
          {open === n.id && <div className="sv-body">{bodies[n.id] ? <NewsFrame item={bodies[n.id]} /> : <p className="sv-note">불러오는 중…</p>}</div>}
        </div>
      ))}
      {items.length > 3 && <button type="button" onClick={() => setAll(!all)} className="sv-btn2">{all ? '최근 글만 보기' : `지난 소식 모두 보기 (${items.length}개)`}</button>}
    </section>
  );
}
