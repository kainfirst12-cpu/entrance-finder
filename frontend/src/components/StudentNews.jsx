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

export default function StudentNews({ code }) {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);   // 펼친 글 id
  const [bodies, setBodies] = useState({}); // id → 본문까지 담긴 글
  const [all, setAll] = useState(false);
  const base = `${API_BASE}/api/student-view/${encodeURIComponent(code)}/news`;

  useEffect(() => {
    let live = true;
    get(base).then((j) => live && setItems(j.items)).catch(() => live && setError('소식을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'));
    return () => { live = false; };
  }, [base]);

  const toggle = async (id) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id); setError('');
    if (bodies[id]) return;
    try { const j = await get(`${base}/${id}`); setBodies((b) => ({ ...b, [id]: j.item })); }
    catch { setOpen(null); setError('글을 열지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); }
  };

  if (!items.length && !error) return null;
  return (
    <section>
      <div style={S.title}>📰 선생님 소식</div>
      {error && <p role="alert" style={{ color: '#c0392b', fontSize: 13, margin: '0 0 8px' }}>{error}</p>}
      {(all ? items : items.slice(0, 5)).map((n) => (
        <div key={n.id} style={S.box}>
          <button type="button" onClick={() => toggle(n.id)} aria-expanded={open === n.id} style={S.head}>
            <span style={S.kind}>{n.kind}</span>
            <span style={{ flex: '1 1 200px', minWidth: 0 }}>
              <b>{n.pinned ? '📌 ' : ''}{n.title}</b>
              {isNew(n.published_at) && <span style={S.fresh}>새 글</span>}
              {n.summary && <span style={S.sum}>{n.summary}</span>}
            </span>
            <span style={S.meta}>{newsDate(n.published_at)} {open === n.id ? '닫기 ▲' : '읽기 ▼'}</span>
          </button>
          {open === n.id && (bodies[n.id] ? <NewsFrame item={bodies[n.id]} /> : <p style={{ padding: '0 14px', color: '#5c6b7c', fontSize: 13 }}>불러오는 중…</p>)}
        </div>
      ))}
      {items.length > 5 && <button type="button" onClick={() => setAll(!all)} style={S.more}>{all ? '최근 글만 보기' : `지난 소식 모두 보기 (${items.length}건)`}</button>}
    </section>
  );
}

const S = {
  title: { fontSize: 14.5, fontWeight: 800, color: '#1c2733', margin: '22px 0 10px', paddingBottom: 6, borderBottom: '2px solid #eef2f7' },
  box: { border: '1px solid #e3e9f1', borderRadius: 12, marginBottom: 8, overflow: 'hidden' },
  head: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', width: '100%', padding: '12px 14px', border: 0, background: '#fff', font: 'inherit', fontSize: 14, color: '#26313e', textAlign: 'left', cursor: 'pointer' },
  kind: { fontSize: 11.5, fontWeight: 800, color: '#fff', background: '#0E1A33', borderRadius: 6, padding: '2px 8px', whiteSpace: 'nowrap' },
  fresh: { marginLeft: 6, fontSize: 11, fontWeight: 800, color: '#7a5a12', background: '#f7edd6', borderRadius: 5, padding: '1px 6px', whiteSpace: 'nowrap' },
  sum: { display: 'block', fontSize: 12.5, color: '#5c6b7c', marginTop: 2 },
  meta: { fontSize: 12, color: '#5c6b7c', whiteSpace: 'nowrap' },
  more: { width: '100%', padding: 10, border: '1px solid #d7dfea', borderRadius: 10, background: '#f7f9fc', color: '#48566a', font: 'inherit', fontSize: 13, cursor: 'pointer' },
};
