import { useState, useRef, useEffect } from 'react';
import { API_BASE } from '../apiBase';
import { univLabel } from '../univName';
import StudentRoadmap from './StudentRoadmap';
import InterviewPractice from './InterviewPractice';
import StudentNews from './StudentNews';
import StudentWinter from './StudentWinter';
import NewsFrame from './NewsFrame';
import './student.css';

// 학생 셀프 페이지 — 선생님이 발급한 열람 코드만으로 본인 내용을 본다.
// 기록·배치는 읽기 전용이고, 로드맵 체크·수정과 내 자료 올리기는 학생이 직접 한다.
// 로그인 화면에서 진입. 토큰/계정 불필요 (코드 자체가 인증).

function mdPreview(md) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  let html = '', i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) { i++; continue; }
    if (/^[-=*]{3,}$/.test(t)) { html += '<hr style="border:none;border-top:1px solid #e3e9f1;margin:12px 0"/>'; i++; continue; }
    if (t.startsWith('|')) {
      const block = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) { block.push(lines[i]); i++; }
      const rows = block.filter(l => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l));
      html += '<table style="border-collapse:collapse;width:100%;margin:8px 0">';
      rows.forEach((r, ri) => {
        const cells = r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        html += '<tr>' + cells.map(c =>
          `<${ri === 0 ? 'th' : 'td'} style="border:1px solid #d7dfea;padding:6px 9px;text-align:left;background:${ri === 0 ? '#f2f5f9' : '#fff'}">${inline(c)}</${ri === 0 ? 'th' : 'td'}>`).join('') + '</tr>';
      });
      html += '</table>';
      continue;
    }
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) { html += `<h${h[1].length + 1} style="margin:14px 0 6px">${inline(h[2])}</h${h[1].length + 1}>`; i++; continue; }
    const b = t.match(/^[-*]\s+(.*)$/);
    if (b) { html += `<div style="margin:2px 0 2px 14px">• ${inline(b[1])}</div>`; i++; continue; }
    html += `<p style="margin:6px 0">${inline(t)}</p>`;
    i++;
  }
  return html;
}

const VERDICT_COLOR = {
  '안정': { color: '#1a7f4e', bg: '#e6f6ee', border: '#bfe8d2' },
  '적정': { color: '#1d6fd6', bg: '#e8f1fc', border: '#c3dcf7' },
  '소신': { color: '#b7791f', bg: '#fdf3e2', border: '#f3ddb0' },
  '위험': { color: '#d64545', bg: '#fdeaea', border: '#f5c6c6' },
};

export default function StudentSelfView({ onBack }) {
  const [code, setCode] = useState('');
  const [activeCode, setActiveCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [openRec, setOpenRec] = useState(null);
  // 내 자료 올리기 (생기부 등) — 코드가 곧 인증
  const [upKind, setUpKind] = useState('생기부');
  const [uploading, setUploading] = useState(false);
  const [upMsg, setUpMsg] = useState('');
  const upRef = useRef(null);
  const [rmMsg, setRmMsg] = useState('');
  const [tab, setTab] = useState('todo');
  const [winterN, setWinterN] = useState(null); // 공개된 주차·소식 수. null = 아직 불러오는 중
  const [newsN, setNewsN] = useState(null);
  const [peek, setPeek] = useState(false); // 선생님이 확인용으로 연 화면 — 아무것도 저장되지 않는다
  useEffect(() => {
    const c = sessionStorage.getItem('ef_peek');
    if (!c) return;
    sessionStorage.removeItem('ef_peek');
    setPeek(true); setCode(c);
    fetchData(c, true).then((d) => { setActiveCode(c); setData(d); }).catch((e) => setError(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchData = async (c, look = peek) => {
    const res = await fetch(`${API_BASE}/api/student-view/${encodeURIComponent(c)}${look ? '?peek=1' : ''}`);
    const j = await res.json();
    if (!j.success) throw new Error(j.message || '조회 실패');
    return j;
  };

  const lookup = async () => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    setLoading(true); setError('');
    try {
      setData(await fetchData(c));
      setActiveCode(c);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  };

  // 로드맵 — 학생이 직접 체크·수정·삭제·추가 (코드가 곧 인증)
  const reload = async () => { try { setData(await fetchData(activeCode)); } catch (e) { setRmMsg('⚠ ' + e.message); } };
  const rmCall = async (path, opts = {}) => {
    setRmMsg('');
    const res = await fetch(`${API_BASE}/api/student-view/${encodeURIComponent(activeCode)}${path}`, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).catch(() => null);
    const j = (await res?.json().catch(() => null)) || { success: false };
    if (!j.success) { setRmMsg('⚠ 저장하지 못했어. ' + (j.message || '잠시 뒤 다시 해 줘.')); return false; }
    await reload();
    return true;
  };
  const rmToggle = (item) => rmCall(`/roadmap-items/${item.id}`, { method: 'PATCH', body: { done: !item.done } });
  const rmSaveItem = (item, form) => rmCall(`/roadmap-items/${item.id}`, { method: 'PATCH', body: form });
  const rmDeleteItem = (item) => rmCall(`/roadmap-items/${item.id}`, { method: 'DELETE' });
  const rmAddItem = (rm, f) => rmCall(`/roadmaps/${rm.id}/items`, { method: 'POST', body: f });

  if (!data) {
    return (
      <div style={S.center}>
        <div style={S.loginBox}>
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <h1 style={{ color: '#fff', fontSize: 20, fontWeight: 700, margin: '0 0 6px' }}>내 기록 보기</h1>
            <p style={{ color: 'rgba(255,255,255,0.72)', fontSize: 14, margin: 0 }}>
              선생님께 받은 코드를 넣어 줘
            </p>
          </div>
          <input value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && lookup()}
            placeholder="예: S3F9A2C1B" aria-label="학생 코드" style={S.codeInput} />
          {error && <p style={{ color: '#ff6b6b', fontSize: 13, margin: '10px 0 0', textAlign: 'center' }}>{error}</p>}
          <button onClick={lookup} disabled={loading} style={S.goBtn}>{loading ? '확인 중…' : '내 기록 보기'}</button>
          <button onClick={onBack} style={S.backLink}>← 선생님 로그인으로</button>
        </div>
      </div>
    );
  }

  const codeNow = () => (data?.student?.student_code || code).trim().toUpperCase();

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setUploading(true); setUpMsg('');
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      fd.append('kind', upKind);
      const res = await fetch(`${API_BASE}/api/student-view/${encodeURIComponent(codeNow())}/upload`, { method: 'POST', body: fd });
      const j = await res.json();
      if (!j.success) throw new Error(j.message || '업로드 실패');
      const failed = (j.files || []).filter((f) => f.error);
      setUpMsg(failed.length ? `일부 실패: ${failed.map(f => `${f.name}(${f.error})`).join(', ')}` : '✓ 올렸어. 선생님이 보고 알려 줄 거야');
      await lookup(); // 목록 갱신
    } catch (e) { setUpMsg('업로드 오류: ' + e.message); }
    finally { setUploading(false); if (upRef.current) upRef.current.value = ''; }
  };

  const deleteUpload = async (fileId) => {
    if (!window.confirm('이 파일을 지울까?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/student-view/${encodeURIComponent(codeNow())}/files/${fileId}`, { method: 'DELETE' });
      const j = await res.json();
      if (!j.success) throw new Error(j.message || '삭제 실패');
      await lookup();
    } catch (e) { setUpMsg('삭제 오류: ' + e.message); }
  };

  const fmtSize = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

  const { student, records, placements, uploads = [], roadmaps = [], jeongsiReco = null } = data;
  const day = (v) => String(v).slice(0, 10).replace(/-/g, '.');
  const tabs = [
    ['todo', '할 일'],
    roadmaps.length > 0 && ['road', '로드맵'],
    ['talk', '면접 연습'],
    (placements.length > 0 || jeongsiReco?.text) && ['apply', '지원'],
    ['mine', '내 기록'],
  ].filter(Boolean);
  const leave = () => { setPeek(false); setData(null); setCode(''); setActiveCode(''); setTab('todo'); setWinterN(null); setNewsN(null); setOpenRec(null); setUpMsg(''); setRmMsg(''); };
  // 탭을 옮겨도 쓰던 글과 연습이 사라지지 않게, 화면을 없애지 않고 가리기만 한다
  const panel = (id) => ({ id: `sv-p-${id}`, role: 'tabpanel', 'aria-labelledby': `sv-t-${id}`, hidden: tab !== id });
  return (
    <div className="sv">
      {peek && <p className="sv-peek">선생님 확인용 화면입니다. 눌러도 저장되지 않습니다.</p>}
      <header className="sv-top">
        <div className="sv-wrap sv-who">
          <div>
            <h1>{student.name}</h1>
            <p>{[student.school, student.grade, student.major && `희망 ${student.major}`, student.target_univ && `목표 ${student.target_univ}`].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={leave} className="sv-out">나가기</button>
        </div>
      </header>
      <nav className="sv-tabs">
        <div className="sv-wrap" role="tablist" aria-label="메뉴">
          {tabs.map(([id, label]) => <button key={id} id={`sv-t-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={`sv-p-${id}`} onClick={() => { setTab(id); window.scrollTo(0, 0); }}>{label}</button>)}
        </div>
      </nav>
      <main className="sv-wrap sv-main" {...(peek ? { inert: '' } : {})}>
        <div {...panel('todo')}>
          <StudentWinter code={activeCode} onLoad={setWinterN} />
          <StudentNews code={activeCode} onLoad={setNewsN} />
          {winterN === 0 && newsN === 0 && (
            <section className="sv-card"><h2>잘 들어왔어</h2><p className="sv-note">선생님이 할 일을 준비하고 있어. 열리면 바로 여기에 보여.</p></section>
          )}
        </div>

        {roadmaps.length > 0 && (
          <div {...panel('road')}>
            <StudentRoadmap roadmaps={roadmaps} renderMd={mdPreview} error={rmMsg} onToggle={rmToggle} onSaveItem={rmSaveItem} onDeleteItem={rmDeleteItem} onAddItem={rmAddItem} />
          </div>
        )}

        <div {...panel('talk')}>
          <section className="sv-card">
            <h2>면접 연습</h2>
            <InterviewPractice code={codeNow()} major={student.major || ''} />
          </section>
        </div>

        {(placements.length > 0 || jeongsiReco?.text) && (
          <div {...panel('apply')}>
            {jeongsiReco?.text && (
              <section className="sv-card">
                <h2>정시 지원 추천</h2>
                <p className="sv-note">{[jeongsiReco.exam, jeongsiReco.shared_at && `${new Date(jeongsiReco.shared_at).toLocaleDateString('ko-KR')} 공개`].filter(Boolean).join(' · ')}</p>
                <div className="sv-body" dangerouslySetInnerHTML={{ __html: mdPreview(jeongsiReco.text) }} />
                <div className="sv-row">
                  {['pdf', 'docx'].map((f) => (
                    <a key={f} className="sv-btn2" href={`${API_BASE}/api/student-view/${encodeURIComponent(codeNow())}/jeongsi-reco/${f}`}>{f === 'pdf' ? 'PDF로 받기' : 'Word로 받기'}</a>
                  ))}
                </div>
                <p className="sv-note" style={{ marginTop: 10 }}>원서를 넣기 전에 선생님과 꼭 한 번 더 확인해.</p>
              </section>
            )}
            {placements.length > 0 && (
              <section className="sv-card">
                <h2>지원 판정</h2>
                {placements.map((p) => {
                  const v = VERDICT_COLOR[p.verdict] || { color: '#5c6b7c', bg: '#f2f5f9' };
                  const snap = p.snapshot || {};
                  return (
                    <div key={p.id} className="sv-line">
                      <span className="sv-chip" style={{ color: v.color, background: v.bg }}>{p.verdict || '—'}</span>
                      <span className="grow">
                        <b>{univLabel(p.univ_name)} {p.dept}</b>
                        <span className="sv-note" style={{ display: 'block' }}>{[p.track, p.type_name].filter(Boolean).join(' · ')}</span>
                        <span className="sv-note" style={{ display: 'block' }}>70%컷 {snap.cut70 != null ? Number(snap.cut70).toFixed(2) : '—'} · 내 내신 {p.grade != null ? Number(p.grade).toFixed(2) : '—'}</span>
                      </span>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}

        <div {...panel('mine')}>
          <section className="sv-card">
            <h2>선생님이 정리해 준 기록</h2>
            {!records.length && <p className="sv-note">아직 받은 기록이 없어.</p>}
            {records.map((r) => (
              <div key={r.id}>
                <button type="button" className="sv-rec" aria-expanded={openRec === r.id} onClick={() => setOpenRec(openRec === r.id ? null : r.id)}>
                  <span className="grow"><b>{r.title}</b><small>{r.type} · {day(r.created_at)}</small></span>
                  <i>{openRec === r.id ? '닫기' : '읽기'}</i>
                </button>
                {openRec === r.id && r.content && (r.type === '겨울방학 컨설팅'
                  ? <div className="sv-body"><NewsFrame item={{ kind: r.type, title: r.title, body: r.content, published_at: r.created_at }} /></div>
                  : <div className="sv-body" dangerouslySetInnerHTML={{ __html: mdPreview(r.content) }} />)}
              </div>
            ))}
          </section>
          <section className="sv-card">
            <h2>내 자료 올리기</h2>
            <p className="sv-note" style={{ marginBottom: 12 }}>생기부(PDF가 좋아)나 성적표를 올리면 선생님이 보고 정리해 줘. 파일 하나에 30MB까지 돼.</p>
            <div className="sv-row">
              <select value={upKind} onChange={(e) => setUpKind(e.target.value)} aria-label="자료 종류" className="sv-btn2">
                <option value="생기부">생기부</option>
                <option value="성적표">성적표</option>
                <option value="기타">기타 자료</option>
              </select>
              <button type="button" className="sv-btn" onClick={() => upRef.current?.click()} disabled={uploading}>{uploading ? '올리는 중…' : '파일 골라서 올리기'}</button>
              <input ref={upRef} type="file" multiple hidden accept=".pdf,.docx,.hwp,.hwpx,.txt,image/*" onChange={(e) => uploadFiles(e.target.files)} />
            </div>
            <p role="status" className={`sv-msg${upMsg.startsWith('✓') ? '' : ' bad'}`}>{upMsg}</p>
            {uploads.length > 0 && <div style={{ marginTop: 14 }}>
              {uploads.map((f) => (
                <div key={f.id} className="sv-line">
                  <span className="grow">{f.name}<span className="sv-note" style={{ display: 'block' }}>{String(f.kind || '').replace('학생업로드-', '') || '자료'} · {fmtSize(f.size)} · {day(f.created_at)}</span></span>
                  <button type="button" className="sv-del" onClick={() => deleteUpload(f.id)}>지우기</button>
                </div>
              ))}
            </div>}
          </section>
        </div>
      </main>
    </div>
  );
}

const S = {
  center: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'linear-gradient(135deg, #0f1724 0%, #1a2a3a 100%)' },
  loginBox: { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16, padding: '44px 38px', width: 360, boxShadow: '0 20px 60px rgba(0,0,0,0.4)' },
  codeInput: { width: '100%', padding: '14px 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 16, letterSpacing: 2, textAlign: 'center', outline: 'none', boxSizing: 'border-box', textTransform: 'uppercase' },
  goBtn: { width: '100%', padding: 14, marginTop: 14, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #5b86d6, #3a63b5)', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer' },
  backLink: { width: '100%', marginTop: 12, border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.45)', fontSize: 13, cursor: 'pointer' },
};
