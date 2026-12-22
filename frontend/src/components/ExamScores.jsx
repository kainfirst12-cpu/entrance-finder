import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';

// 📊 학생 수능·모의고사 성적 — 학생 관리 보드 상세 창에서 넣고(직접 입력 또는 성적표 사진), 정시 가이드가 같은 값을 불러온다.
// 저장: ef_exam_scores (PUT /api/board/students/:id/exam-scores — 시험 이름이 같으면 덮어씀)
// 사진: POST /api/exam-scores/ocr — 설정의 AI 키로 판독, 저장 전 화면에서 확인·수정.

const tok = () => localStorage.getItem('ef_token');
const aiCreds = () => {
  const model = localStorage.getItem('ef_model') || 'claude';
  const group = model.startsWith('gemini') ? 'gemini' : model.startsWith('gpt') || model.startsWith('o') ? 'gpt' : 'claude';
  const keyName = { claude: 'ef_apikey', gemini: 'ef_geminikey', gpt: 'ef_gptkey' }[group];
  return { model, group, apiKey: localStorage.getItem(keyName) };
};

// 휴대폰 사진은 10MB 가 넘기도 한다 → 긴 변 2200px JPEG 로 줄여 보낸다(브라우저가 못 여는 형식이면 원본 그대로)
async function shrink(file) {
  if (!/^image\//.test(file.type) || file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const r = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

// 성적표 사진(여러 장 가능) → { scores, exam, notes, studentName }
export async function readScoreSheet(fileList, onStage) {
  const { model, group, apiKey } = aiCreds();
  if (!apiKey) throw new Error('성적표 판독에는 AI 키가 필요합니다 — 설정에서 지금 고른 AI의 키를 등록해 주세요');
  const fd = new FormData();
  for (const f of Array.from(fileList).slice(0, 4)) fd.append('images', await shrink(f));
  const res = await fetch(`${API_BASE}/api/exam-scores/ocr`, {
    method: 'POST', body: fd,
    headers: { Authorization: `Bearer ${tok()}`, 'x-api-key': apiKey, 'x-ai-model': group, 'x-ai-submodel': model },
  });
  if (!(res.headers.get('content-type') || '').includes('text/event-stream')) {
    let j = null; try { j = await res.json(); } catch { /* */ }
    throw new Error(j?.message || `서버 응답 오류 (HTTP ${res.status})`);
  }
  const reader = res.body.getReader(); const dec = new TextDecoder();
  let buf = '', result = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data: ')) continue;
      try { const o = JSON.parse(l.slice(6)); if (o.success !== undefined) result = o; else if (o.message) onStage?.(o.message); } catch { /* */ }
    }
  }
  if (!result) throw new Error('서버 응답이 비었습니다 (연결 끊김)');
  if (!result.success) throw new Error(result.message || '판독 실패');
  return result;
}

// ── 캡처 붙여넣기 ──────────────────────────────
// 화면 캡처(⌘⇧4·⌘⌃⇧4·윈도 Win+Shift+S)를 파일로 저장하지 않고 바로 넣는다: ⌘V/Ctrl+V, «📋 캡처 붙여넣기» 버튼, 끌어다 놓기.
const imgFiles = (list) => Array.from(list || []).filter((f) => /^image\/|\/pdf$/.test(f.type));
const named = (blob, i) => new File([blob], `캡처-${i + 1}.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: blob.type });
// 클립보드 이미지 읽기(버튼용) — 브라우저가 권한을 묻거나 막으면 ⌘V 안내
export async function clipboardImages() {
  if (!navigator.clipboard?.read) throw new Error('이 브라우저는 버튼으로 클립보드를 못 읽습니다 — 캡처 후 이 창에서 ⌘V(Ctrl+V)로 붙여넣어 주세요');
  let items;
  try { items = await navigator.clipboard.read(); }
  catch { throw new Error('클립보드를 읽지 못했습니다(권한 거부) — 캡처 후 이 창에서 ⌘V(Ctrl+V)로 붙여넣어 주세요'); }
  const out = [];
  for (const it of items) {
    const t = it.types.find((x) => x.startsWith('image/'));
    if (t) out.push(named(await it.getType(t), out.length));
  }
  if (!out.length) throw new Error('클립보드에 캡처 이미지가 없습니다 — ⌘⌃⇧4(윈도 Win+Shift+S)로 «클립보드에 캡처»한 뒤 다시 눌러 주세요');
  return out;
}
// 창이 열려 있는 동안 ⌘V 로 붙인 이미지를 받는다(글 상자에 글을 붙이는 건 건드리지 않음)
export function useImagePaste(onFiles, active = true) {
  const ref = useRef(onFiles);
  ref.current = onFiles;
  useEffect(() => {
    if (!active) return undefined;
    const h = (e) => {
      const files = imgFiles(e.clipboardData?.files).map(named);
      if (!files.length) return;
      if (e.target?.tagName === 'TEXTAREA' || e.target?.isContentEditable) return; // 채팅창 등 다른 곳의 이미지 붙이기는 그대로
      e.preventDefault();
      ref.current(files);
    };
    window.addEventListener('paste', h);
    return () => window.removeEventListener('paste', h);
  }, [active]);
}
export const dropProps = (onFiles, setOver) => ({
  onDragOver: (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); setOver?.(true); } },
  onDragLeave: () => setOver?.(false),
  onDrop: (e) => { const f = imgFiles(e.dataTransfer?.files); setOver?.(false); if (f.length) { e.preventDefault(); onFiles(f); } },
});

// 한 줄 요약: «국 131·96·1 | 수 128·90·2 | 영 2 | 한 3 | 생활과 윤리 65·95·1 …» (표준·백분위·등급)
const t3 = (std, pct, gr) => [std, pct, gr && `${gr}등급`].filter(Boolean).join('·') || '-';
export function scoreSummary(s = {}) {
  const inq = [1, 2].map((n) => (s[`inq${n}Name`] || s[`inq${n}`] ? `${s[`inq${n}Name`] || s[`inq${n}`]} ${t3(s[`inq${n}Score`], s[`inq${n}Pct`], s[`inq${n}Grade`])}` : '')).filter(Boolean);
  return [
    `국 ${t3(s.kor, s.kPct, s.korGrade)}`, `수 ${t3(s.math, s.mPct, s.mathGrade)}`,
    `영 ${s.eng ? `${s.eng}등급` : s.engRaw ? `${s.engRaw}점` : '-'}`, `한 ${s.hisGrade ? `${s.hisGrade}등급` : s.hisRaw ? `${s.hisRaw}점` : '-'}`, ...inq,
  ].join(' | ');
}

const PRESETS = ['2027 수능', '2026-10 학평', '2026-09 모평', '2026-07 학평', '2026-06 모평', '2026-05 학평', '2026-03 학평'];
// 입력칸 정의: [키, 이름, 폭]
const ROWS = [
  ['국어', [['korSel', '선택과목', 110], ['kor', '표준점수', 70], ['kPct', '백분위', 60], ['korGrade', '등급', 50]]],
  ['수학', [['mathSel', '선택과목', 110], ['math', '표준점수', 70], ['mPct', '백분위', 60], ['mathGrade', '등급', 50]]],
  ['영어', [['engRaw', '원점수(모의)', 90], ['eng', '등급', 50]]],
  ['한국사', [['hisRaw', '원점수(모의)', 90], ['hisGrade', '등급', 50]]],
  ['탐구1', [['inq1Name', '과목', 110], ['inq1Score', '표준점수', 70], ['inq1Pct', '백분위', 60], ['inq1Grade', '등급', 50]]],
  ['탐구2', [['inq2Name', '과목', 110], ['inq2Score', '표준점수', 70], ['inq2Pct', '백분위', 60], ['inq2Grade', '등급', 50]]],
];

export default function ExamScores({ student, S, onOpenJeongsi }) {
  const [exams, setExams] = useState([]);
  const [edit, setEdit] = useState(null); // { exam, scores }
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const fileRef = useRef(null);
  const [over, setOver] = useState(false);

  const load = async () => {
    try {
      const r = await fetch(`${API_BASE}/api/board/students/${student.id}/exam-scores`, { headers: { Authorization: `Bearer ${tok()}` } });
      const j = await r.json();
      if (j.success) setExams(j.exams); else setMsg(j.message || '성적을 불러오지 못했습니다');
    } catch (e) { setMsg(e.message); }
  };
  useEffect(() => { load(); setEdit(null); setMsg(''); }, [student.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fromPhoto = async (files) => {
    if (!files?.length) return;
    setBusy('ocr'); setMsg('성적표를 올리는 중…');
    try {
      const r = await readScoreSheet(files, setMsg);
      setEdit((cur) => ({ exam: cur?.exam && exams.some((x) => x.exam === cur.exam) ? cur.exam : (r.exam || cur?.exam || PRESETS[0]), scores: { ...(cur?.scores || {}), ...r.scores } }));
      const who = r.studentName && r.studentName.replace(/\s/g, '') !== student.name.replace(/\s/g, '') ? ` ⚠ 성적표 이름이 «${r.studentName}»입니다 — 이 학생 성적표가 맞는지 확인하세요.` : '';
      setMsg(`사진에서 읽은 값을 채웠습니다. 성적표와 한 번 대조한 뒤 «저장»을 누르세요.${who}${r.notes?.length ? ` (${r.notes.join(' / ')})` : ''}`);
    } catch (e) { setMsg(e.message); } finally { setBusy(''); if (fileRef.current) fileRef.current.value = ''; }
  };

  useImagePaste((files) => { if (!busy) fromPhoto(files); });
  const fromClipboard = async () => {
    try { fromPhoto(await clipboardImages()); } catch (e) { setMsg(e.message); }
  };

  const save = async () => {
    if (!edit?.exam?.trim()) { setMsg('시험 이름을 넣어 주세요'); return; }
    setBusy('save');
    try {
      const r = await fetch(`${API_BASE}/api/board/students/${student.id}/exam-scores`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok()}` },
        body: JSON.stringify({ exam: edit.exam.trim(), scores: edit.scores }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || '저장 실패');
      await load(); setEdit(null);
      window.dispatchEvent(new CustomEvent('ef-exam-scores-saved', { detail: { studentId: student.id } }));
      setMsg(`«${j.exam.exam}» 성적을 저장했습니다. 정시 가이드에서 이 학생을 고르면 그대로 불러옵니다.`);
    } catch (e) { setMsg(e.message); } finally { setBusy(''); }
  };

  const remove = async (x) => {
    if (!confirm(`«${x.exam}» 성적을 지울까요? 되돌릴 수 없습니다.`)) return;
    const r = await fetch(`${API_BASE}/api/board/exam-scores/${x.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${tok()}` } });
    const j = await r.json();
    if (!j.success) { setMsg(j.message || '삭제 실패'); return; }
    await load(); setMsg(`«${x.exam}» 성적을 지웠습니다.`);
  };

  const setF = (k, v) => setEdit((e) => ({ ...e, scores: { ...e.scores, [k]: v } }));
  const small = { ...S.input, width: 'auto', padding: '6px 8px', fontSize: 13 };

  return (
    <div {...dropProps((f) => !busy && fromPhoto(f), setOver)}
      style={{ borderRadius: 10, outline: over ? '2px dashed #2dd4bf' : 'none', outlineOffset: 4 }}>
      <div style={S.sectionTitle}>수능·모의고사 성적 <span style={{ fontSize: 12, fontWeight: 400, color: '#9db0bd' }}>— 정시 가이드 합격 판정이 이 값을 씁니다</span></div>
      {exams.length === 0 && !edit && <div style={{ fontSize: 12.5, color: '#9db0bd' }}>아직 넣은 성적이 없습니다.</div>}
      {exams.map((x) => (
        <div key={x.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: 13 }}>
          <b style={{ minWidth: 96 }}>{x.exam}</b>
          <span style={{ flex: 1, color: '#c9d4dc' }}>{scoreSummary(x.scores)}</span>
          {onOpenJeongsi && <button style={S.viewBtn} onClick={() => onOpenJeongsi(x)}>🎯 합격 판정 보기</button>}
          <button style={S.viewBtn} onClick={() => { setEdit({ exam: x.exam, scores: { ...x.scores } }); setMsg(''); }}>고치기</button>
          <button style={S.miniDel} onClick={() => remove(x)}>삭제</button>
        </div>
      ))}

      {edit ? (
        <div style={{ marginTop: 8, padding: 12, borderRadius: 10, border: '1px solid rgba(45,212,191,0.35)', background: 'rgba(45,212,191,0.05)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <b style={{ fontSize: 13 }}>시험</b>
            <input list="ef-exam-presets-board" style={{ ...small, width: 160 }} value={edit.exam} onChange={(e) => setEdit({ ...edit, exam: e.target.value })} placeholder="예: 2026-09 모평" />
            <datalist id="ef-exam-presets-board">{PRESETS.map((p) => <option key={p} value={p} />)}</datalist>
            <button style={S.viewBtn} disabled={!!busy} onClick={() => fileRef.current?.click()}>{busy === 'ocr' ? '📷 읽는 중…' : '📷 성적표 사진으로 채우기'}</button>
            <button style={S.viewBtn} disabled={!!busy} onClick={fromClipboard} title="⌘⌃⇧4(윈도 Win+Shift+S)로 캡처한 뒤 누르거나, 그냥 ⌘V">📋 캡처 붙여넣기</button>
          </div>
          {ROWS.map(([label, fields]) => (
            <div key={label} style={{ display: 'flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 6 }}>
              <span style={{ width: 52, fontSize: 13, fontWeight: 700, paddingBottom: 7 }}>{label}</span>
              {fields.map(([k, l, w]) => (
                <label key={k} style={{ fontSize: 11, color: '#9db0bd' }}>{l}<br />
                  <input style={{ ...small, width: w }} value={edit.scores[k] || ''} onChange={(e) => setF(k, e.target.value)} />
                </label>
              ))}
            </div>
          ))}
          <div style={{ fontSize: 11.5, color: '#9db0bd', lineHeight: 1.6, margin: '6px 0' }}>
            수능 성적표에는 영어·한국사 원점수가 없어 등급만 넣으면 됩니다. 4년제 합격 판정은 국어·수학 백분위와 탐구 백분위 평균을 씁니다(탐구 평균은 저장할 때 자동 계산).
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button style={S.addSmall} disabled={!!busy} onClick={save}>💾 저장</button>
            <button style={S.viewBtn} onClick={() => { setEdit(null); setMsg(''); }}>취소</button>
          </div>
        </div>
      ) : (
        <div style={S.addRow}>
          <button style={S.addSmall} onClick={() => { setEdit({ exam: PRESETS[0], scores: {} }); setMsg(''); }}>+ 성적 직접 넣기</button>
          <button style={S.addSmall} disabled={!!busy} onClick={() => { setEdit({ exam: PRESETS[0], scores: {} }); fileRef.current?.click(); }}>{busy === 'ocr' ? '📷 읽는 중…' : '📷 성적표 사진 올리기'}</button>
          <button style={S.addSmall} disabled={!!busy} onClick={fromClipboard}>📋 캡처 붙여넣기</button>
          <span style={{ color: '#6b7d8a', fontSize: 12 }}>캡처는 ⌘⌃⇧4(윈도 Win+Shift+S) 후 이 창에서 ⌘V 하거나 사진을 끌어다 놓아도 됩니다 — 설정의 AI 키로 읽습니다</span>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple style={{ display: 'none' }} onChange={(e) => fromPhoto(e.target.files)} />
      {msg && <div style={{ fontSize: 12.5, color: /⚠|실패|없습니다|필요|오류|못/.test(msg) ? '#fbbf24' : '#2dd4bf', marginTop: 6, lineHeight: 1.6 }}>{msg}</div>}
    </div>
  );
}
