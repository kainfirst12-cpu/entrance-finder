import { useState } from 'react';

// 학생 페이지의 로드맵 — 체크와 제목만 먼저 보이고, 제목을 누르면 설명·메모가 열린다.
// 선생님 보드는 RoadmapView 를 쓴다. 저장 함수는 실패하면 false 를 준다(그때는 쓰던 글을 그대로 둔다).
const ORDER = ['과목별 설계', '타임라인', '남은 작업', '기타'];
const count = (items) => items.filter((i) => i.done).length;

function Item({ item, onToggle, onSave, onDelete }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(null); // null = 고치는 중이 아님
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } };
  const put = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async () => { if (form.title.trim() && await run(() => onSave(item, form))) setForm(null); };
  const meta = [item.subject, item.period, item.priority, item.note && '메모 있음'].filter(Boolean).join(' · ');
  return (
    <li className={`road-item${item.done ? ' done' : ''}`} aria-busy={busy}>
      <div className="road-row">
        <button type="button" role="checkbox" aria-checked={!!item.done} aria-label={`${item.title} 했어`} disabled={busy} className="road-check" onClick={() => run(() => onToggle(item))}><span>{item.done ? '✓' : ''}</span></button>
        <button type="button" className="road-name" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="grow"><b>{item.title}</b>{meta && <small>{meta}</small>}</span><i>{open ? '닫기' : '보기'}</i>
        </button>
      </div>
      {open && (form ? (
        <div className="road-more">
          <label>할 일<input value={form.title} onChange={put('title')} /></label>
          <label>설명<textarea rows={3} value={form.detail} onChange={put('detail')} /></label>
          <label>내 메모<textarea rows={3} value={form.note} onChange={put('note')} placeholder="어디까지 했는지, 막힌 것은 무엇인지" /></label>
          <div className="sv-row">
            <button type="button" className="sv-btn" disabled={busy || !form.title.trim()} onClick={save}>{busy ? '저장하는 중…' : '저장'}</button>
            <button type="button" className="sv-btn2" disabled={busy} onClick={() => setForm(null)}>취소</button>
          </div>
        </div>
      ) : (
        <div className="road-more">
          {item.detail && <p>{item.detail}</p>}
          {item.note && <p className="road-memo"><b>내 메모</b>{item.note}</p>}
          <div className="sv-row">
            <button type="button" className="sv-btn2" onClick={() => setForm({ title: item.title, detail: item.detail || '', note: item.note || '' })}>메모 쓰기·고치기</button>
            <button type="button" className="sv-del" disabled={busy} onClick={() => window.confirm('이 할 일을 지울까?') && run(() => onDelete(item))}>지우기</button>
          </div>
        </div>
      ))}
    </li>
  );
}

function AddItem({ section, onAdd }) {
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!f) return <button type="button" className="road-add" onClick={() => setF({ title: '', subject: '', detail: '' })}>+ 할 일 더하기</button>;
  const time = section === '타임라인';
  const put = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  const add = async () => {
    setBusy(true);
    try { if (await onAdd({ ...f, section, [time ? 'period' : 'subject']: f.subject })) setF(null); } finally { setBusy(false); }
  };
  return (
    <div className="road-more road-new">
      <label>할 일<input value={f.title} onChange={put('title')} /></label>
      <label>{time ? '언제 (안 적어도 돼)' : '과목 (안 적어도 돼)'}<input value={f.subject} onChange={put('subject')} /></label>
      <label>설명 (안 적어도 돼)<textarea rows={2} value={f.detail} onChange={put('detail')} /></label>
      <div className="sv-row">
        <button type="button" className="sv-btn" disabled={busy || !f.title.trim()} onClick={add}>{busy ? '더하는 중…' : '더하기'}</button>
        <button type="button" className="sv-btn2" disabled={busy} onClick={() => setF(null)}>취소</button>
      </div>
    </div>
  );
}

export default function StudentRoadmap({ roadmaps, renderMd, error, onToggle, onSaveItem, onDeleteItem, onAddItem }) {
  return (
    <>
      {error && <p role="alert" className="sv-msg bad" style={{ margin: '0 0 12px' }}>{error}</p>}
      {roadmaps.map((road, i) => {
        const items = road.items || [], by = {};
        for (const it of items) (by[it.section || '기타'] ||= []).push(it);
        const rank = (s) => ORDER.indexOf(s) + 1 || 99;
        return (
          <details key={road.id} className="sv-card road" open={i === 0}>
            <summary><h2>{road.title}</h2><span>{items.length ? `${items.length}개 중 ${count(items)}개 했어` : '아직 할 일이 없어'}</span></summary>
            {items.length > 0 && <div className="road-bar"><span style={{ width: `${(count(items) / items.length) * 100}%` }} /></div>}
            {road.summary && <details className="road-read"><summary>한눈에 보기</summary><p>{road.summary}</p></details>}
            {road.body && <details className="road-read"><summary>전체 글 읽기</summary><div className="sv-body" dangerouslySetInnerHTML={{ __html: renderMd(road.body) }} /></details>}
            {Object.keys(by).sort((a, b) => rank(a) - rank(b)).map((sec) => (
              <section key={sec}>
                <h4>{sec}<span>{count(by[sec])}/{by[sec].length}</span></h4>
                <ul>{by[sec].map((it) => <Item key={it.id} item={it} onToggle={onToggle} onSave={onSaveItem} onDelete={onDeleteItem} />)}</ul>
                <AddItem section={sec} onAdd={(f) => onAddItem(road, f)} />
              </section>
            ))}
          </details>
        );
      })}
    </>
  );
}
