import { SectionTable, num } from './JeongsiGuide';

// 📊 성적 위치(실채점) — 유웨이 자료집 등급컷 표(cut-*)로 과목별 등급·상위 누적 비율·작년 같은 점수의 등급을 본다.
// 표: 국어·수학·탐구 = 표준점수 컷, 영어·한국사 = 원점수 컷. 「최고점」 행은 1등급 인원 안에 들어 있다.

const box = { background: 'var(--card, #161b22)', border: '1px solid var(--border, #2a3140)', borderRadius: 10, padding: 14, marginBottom: 12 };
const inp = { background: 'var(--bg2, #0f141b)', color: 'inherit', border: '1px solid var(--border, #2a3140)', borderRadius: 6, padding: '6px 8px' };
const th = { padding: '6px 8px', borderBottom: '1px solid #2a3140', textAlign: 'left', fontSize: 12, whiteSpace: 'nowrap', background: '#1d2430' };
const td = { padding: '5px 8px', borderBottom: '1px solid #222a36', fontSize: 12.5 };

// 점수 → { grade, cumTop(그 등급까지 상위 누적 %), lastYearGrade }
export function locate(sec, score) {
  if (!sec || score == null) return null;
  const c = (name) => sec.columns.findIndex((x) => x === name);
  const raw = sec.columns.includes('원점수');
  const sIdx = raw ? c('원점수') : c('2027 점수');
  const s26 = raw ? sIdx : c('2026 점수');
  const pIdx = c('2027 비율'), p26 = c('2026 비율');
  const rows = sec.rows.filter((r) => /^\d등급$/.test(r[0]));
  const find = (si, pi) => {
    let cum = 0;
    for (const r of rows) {
      cum += num(r[pi]) || 0;
      const cut = num(r[si]);
      if (/미만/.test(r[si]) || (cut != null && score >= cut)) return { grade: Number(r[0][0]), cumTop: Math.round(cum * 100) / 100 };
    }
    return null;
  };
  const top = sec.rows.find((r) => r[0] === '최고점');
  return { ...find(sIdx, pIdx), last: find(s26, p26), max: top ? num(top[sIdx]) : null, raw };
}

const SUBJ = [
  { k: 'kor', id: 'cut-korean', label: '국어 표준점수' },
  { k: 'math', id: 'cut-math', label: '수학 표준점수' },
  { k: 'engRaw', id: 'cut-english', label: '영어 원점수' },
  { k: 'hisRaw', id: 'cut-history', label: '한국사 원점수' },
];

export function ScoreTab({ g, sc, setSc }) {
  const cuts = g.sections.filter((s) => s.id.startsWith('cut-'));
  const inquiry = cuts.filter((s) => !['cut-korean', 'cut-math', 'cut-english', 'cut-history'].includes(s.id));
  const sec = (id) => cuts.find((s) => s.id === id);
  const lines = [
    ...SUBJ.map((x) => ({ label: x.label.replace(/ (표준|원)점수/, ''), sec: sec(x.id), v: num(sc[x.k]) })),
    ...[1, 2].map((i) => ({ label: `탐구${i} ${sec(sc[`inq${i}`])?.subject || ''}`, sec: sec(sc[`inq${i}`]), v: num(sc[`inq${i}Score`]) })),
  ];
  const results = lines.map((l) => ({ ...l, r: l.sec && l.v != null ? locate(l.sec, l.v) : null }));
  const [open, setOpen] = [sc.openCut || '', (v) => setSc({ ...sc, openCut: v })];
  const openSec = sec(open);
  return (
    <>
      <div style={box}>
        <b>수능 성적 넣기</b> <span style={{ fontSize: 12, color: '#8b95a5' }}>— 국어·수학·탐구는 표준점수, 영어·한국사는 원점수(유웨이 입시매니저 입력 방식과 같음)</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {SUBJ.map((x) => (
            <label key={x.k} style={{ fontSize: 12 }}>{x.label}<br /><input style={{ ...inp, width: 100 }} value={sc[x.k] || ''} onChange={(e) => setSc({ ...sc, [x.k]: e.target.value })} /></label>
          ))}
          {[1, 2].map((i) => (
            <label key={i} style={{ fontSize: 12 }}>탐구{i} 과목·표준점수<br />
              <select style={inp} value={sc[`inq${i}`] || ''} onChange={(e) => setSc({ ...sc, [`inq${i}`]: e.target.value })}>
                <option value="">과목</option>{inquiry.map((s) => <option key={s.id} value={s.id}>{s.subject}</option>)}
              </select>{' '}
              <input style={{ ...inp, width: 70 }} value={sc[`inq${i}Score`] || ''} onChange={(e) => setSc({ ...sc, [`inq${i}Score`]: e.target.value })} />
            </label>
          ))}
        </div>
      </div>

      <div style={box}>
        <b>과목별 위치</b>
        <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 8 }}>
          <thead><tr>{['과목', '점수', '2027 등급', '상위 누적(그 등급까지)', '최고점', '작년(2026) 같은 점수면', '표 보기'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{results.map((x, i) => (
            <tr key={i}>
              <td style={td}>{x.label}</td>
              <td style={td}>{x.v ?? '-'}</td>
              <td style={{ ...td, fontWeight: 700, color: '#d4a640' }}>{x.r?.grade ? `${x.r.grade}등급` : '-'}</td>
              <td style={td}>{x.r?.cumTop != null ? `상위 ${x.r.cumTop}% 안` : '-'}</td>
              <td style={td}>{x.r?.raw ? '-' : (x.r?.max ?? '-')}</td>
              <td style={td}>{x.r?.last?.grade ? `${x.r.last.grade}등급${x.r.raw ? '' : ' (표준점수 기준)'}` : '-'}</td>
              <td style={td}>{x.sec && <button className="btn" style={{ padding: '2px 8px' }} onClick={() => setOpen(open === x.sec.id ? '' : x.sec.id)}>{open === x.sec.id ? '닫기' : '등급컷'}</button>}</td>
            </tr>
          ))}</tbody>
        </table>
        <div style={{ fontSize: 11.5, color: '#8b95a5', marginTop: 8, lineHeight: 1.6 }}>
          «상위 누적»은 그 등급 하한까지의 누적 비율입니다(등급 안 세부 위치는 자료에 없음 — 정확한 백분위는 성적표 값을 쓰세요). 작년 칸은 같은 표준점수를 작년 등급컷에 대 본 것으로, 시험 난도가 달라 «작년보다 쉬웠는지/어려웠는지» 감을 잡는 용도입니다.
        </div>
      </div>

      {openSec && <SectionTable sec={openSec} highlight={(r) => results.some((x) => x.sec?.id === openSec.id && x.r?.grade && r[0] === `${x.r.grade}등급`)} />}

      <div style={box}>
        <b>탐구 과목별 난도 비교(2027 실채점)</b> <span style={{ fontSize: 12, color: '#8b95a5' }}>— 최고점과 1등급컷 차이가 클수록 상위권 표준점수 이득이 크고, 대학 변환표준점수에서 보정될 수 있습니다</span>
        <div style={{ overflow: 'auto', marginTop: 8 }}>
          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead><tr>{['과목', '최고점', '1등급컷', '최고점−1등급컷', '1등급 비율(%)', '작년 최고점', '작년 1등급컷'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{inquiry.map((s) => {
              const ci = (n) => s.columns.indexOf(n);
              const top = s.rows.find((r) => r[0] === '최고점') || [];
              const g1 = s.rows.find((r) => r[0] === '1등급') || [];
              const a = num(top[ci('2027 점수')]), b = num(g1[ci('2027 점수')]);
              return (
                <tr key={s.id}>
                  <td style={td}>{s.subject}</td><td style={td}>{a ?? '-'}</td><td style={td}>{b ?? '-'}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{a != null && b != null ? a - b : '-'}</td>
                  <td style={td}>{g1[ci('2027 비율')] || '-'}</td>
                  <td style={td}>{top[ci('2026 점수')] || '-'}</td><td style={td}>{g1[ci('2026 점수')] || '-'}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </div>

      {g.sections.filter((s) => s.id.startsWith('applicants')).map((s) => <SectionTable key={s.id} sec={s} />)}
    </>
  );
}
