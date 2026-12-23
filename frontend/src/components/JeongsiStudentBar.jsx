import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../apiBase';
import StudentPicker from './StudentPicker';
import { readScoreSheet, clipboardImages, useImagePaste, dropProps } from './ExamScores';

// 👤 정시 가이드 학생 줄 — 학생을 고르면 그 학생이 저장해 둔 수능·모의고사 성적을 불러와
// 성적 위치·대학별 반영·4년제 판정·전문대 탭 입력칸을 한꺼번에 채운다. 시험 이름별로 한 벌씩 저장(같은 이름이면 덮어씀).
// 서버: GET/PUT /api/board/students/:id/exam-scores, DELETE /api/board/exam-scores/:id (ef_exam_scores)

export const SCORE_KEYS = ['kor', 'math', 'engRaw', 'hisRaw', 'inq1', 'inq1Score', 'inq2', 'inq2Score', 'kPct', 'mPct', 'tPct', 'eng', 'cgSn', 'cgPct', 'cgHs',
  'korSel', 'mathSel', 'korGrade', 'mathGrade', 'hisGrade', 'inq1Name', 'inq2Name', 'inq1Pct', 'inq2Pct', 'inq1Grade', 'inq2Grade', 'inq1Raw', 'inq2Raw', 'korRaw', 'mathRaw'];
export const EXAM_PRESETS = ['2027 수능', '2026-11 수능 가채점', '2026-10 학평', '2026-09 모평', '2026-07 학평', '2026-06 모평', '2026-05 학평', '2026-03 학평'];
export const isCsat = (exam) => /수능/.test(exam || '') && !/가채점/.test(exam || '');

const inp = { background: 'var(--bg2, #0f141b)', color: 'inherit', border: '1px solid var(--border, #2a3140)', borderRadius: 6, padding: '6px 8px' };
const box = { background: 'var(--card, #161b22)', border: '1px solid #3a6ea5', borderRadius: 10, padding: 12, marginBottom: 12 };
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('ef_token')}` });
const pick = (sc) => Object.fromEntries(SCORE_KEYS.filter((k) => sc?.[k] != null && String(sc[k]).trim() !== '').map((k) => [k, String(sc[k]).trim()]));
const same = (a, b) => JSON.stringify(pick(a)) === JSON.stringify(pick(b));

export default function JeongsiStudentBar({ student, setStudent, exam, setExam, sc, setSc }) {
  const [exams, setExams] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const [over, setOver] = useState(false);
  // 📷 성적표 사진 → 입력칸 채우기(저장은 «저장» 버튼으로 따로)
  const fromPhoto = async (files) => {
    if (!files?.length) return;
    setBusy(true); setMsg('성적표를 올리는 중…');
    try {
      const r = await readScoreSheet(files, setMsg);
      setSc((prev) => ({ openCut: prev.openCut, ...r.scores }));
      if (r.exam) setExam(r.exam);
      const who = student && r.studentName && r.studentName.replace(/\s/g, '') !== student.name.replace(/\s/g, '') ? ` ⚠ 성적표 이름이 «${r.studentName}»입니다.` : '';
      setMsg(`사진에서 읽은 값을 채웠습니다 — 성적표와 대조한 뒤 ${student ? '«저장»을 누르세요' : '학생을 고르고 저장하세요'}.${who}${r.notes?.length ? ` (${r.notes.join(' / ')})` : ''}`);
    } catch (e) { setMsg(e.message); } finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  const loaded = exams.find((x) => x.exam === exam);

  // 캡처 ⌘V·끌어다 놓기·버튼(클립보드) — 정시 가이드 화면이 열려 있는 동안
  useImagePaste((files) => { if (!busy) fromPhoto(files); });
  const fromClipboard = async () => { try { fromPhoto(await clipboardImages()); } catch (e) { setMsg(e.message); } };

  const load = async (s, wanted) => {
    if (!s) { setExams([]); return; }
    try {
      const r = await fetch(`${API_BASE}/api/board/students/${s.id}/exam-scores`, { headers: auth() });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || '성적을 불러오지 못했습니다');
      setExams(j.exams);
      return j.exams;
    } catch (e) { setMsg(e.message); setExams([]); return null; }
  };

  // 새로고침해도 고른 학생의 저장 목록은 다시 받아 온다(입력칸 값은 정시 가이드가 따로 기억)
  useEffect(() => { if (student) load(student); }, [student?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = async (s) => {
    setStudent(s ? { id: s.id, name: s.name, school: s.school || '' } : null);
    setMsg('');
    if (!s) { setExams([]); return; }
    const list = await load(s);
    if (!list) return;
    if (list.length) {
      setExam(list[0].exam);
      setSc((prev) => ({ openCut: prev.openCut, ...list[0].scores }));
      setMsg(`${s.name} 학생 «${list[0].exam}» 성적을 불러왔습니다${list.length > 1 ? ` (저장된 시험 ${list.length}개)` : ''}.`);
    } else {
      // 다른 학생 점수가 섞여 보이지 않게 비운다
      setExam(EXAM_PRESETS[0]);
      setSc((prev) => ({ openCut: prev.openCut }));
      setMsg(`${s.name} 학생은 저장된 성적이 없습니다. 아래 탭에 점수를 넣고 «저장»을 누르세요.`);
    }
  };

  const switchExam = (name) => {
    const x = exams.find((e) => e.exam === name);
    if (x) {
      if (!same(sc, loaded?.scores || {}) && Object.keys(pick(sc)).length && !confirm('저장하지 않은 점수가 있습니다. 바꾸면 사라집니다. 계속할까요?')) return;
      setSc((prev) => ({ openCut: prev.openCut, ...x.scores }));
      setMsg(`«${x.exam}» 성적을 불러왔습니다.`);
    }
    setExam(name);
  };

  const save = async () => {
    if (!student) { setMsg('학생을 먼저 고르세요'); return; }
    if (!exam.trim()) { setMsg('시험 이름을 넣어 주세요'); return; }
    if (!Object.keys(pick(sc)).length) { setMsg('저장할 점수가 없습니다 — 아래 탭 입력칸에 먼저 넣으세요'); return; }
    setBusy(true);
    try {
      const r = await fetch(`${API_BASE}/api/board/students/${student.id}/exam-scores`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ exam: exam.trim(), scores: pick(sc) }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || '저장 실패');
      await load(student);
      setMsg(`${student.name} 학생 «${j.exam.exam}» 성적을 저장했습니다.`);
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!loaded || !confirm(`${student.name} 학생의 «${loaded.exam}» 성적을 지울까요? 되돌릴 수 없습니다.`)) return;
    try {
      const r = await fetch(`${API_BASE}/api/board/exam-scores/${loaded.id}`, { method: 'DELETE', headers: auth() });
      const j = await r.json();
      if (!j.success) throw new Error(j.message || '삭제 실패');
      await load(student);
      setMsg(`«${loaded.exam}» 성적을 지웠습니다(입력칸 값은 남아 있습니다).`);
    } catch (e) { setMsg(e.message); }
  };

  const dirty = student && Object.keys(pick(sc)).length > 0 && !same(sc, loaded?.scores || {});
  return (
    <div style={{ ...box, outline: over ? '2px dashed #5fa8e8' : 'none' }} {...dropProps((f) => !busy && fromPhoto(f), setOver)}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>👤 학생</b>
        <StudentPicker value={student} onChange={choose} style={inp} placeholder="학생 고르기 (안 고르면 임시 계산)" />
        <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()} title="성적표·성적 화면 캡처(JPG·PNG·PDF) — 설정의 AI 키로 읽습니다">{busy ? '📷 읽는 중…' : '📷 성적표 사진으로 채우기'}</button>
        <button className="btn" disabled={busy} onClick={fromClipboard} title="⌘⌃⇧4(윈도 Win+Shift+S)로 캡처한 뒤 누르거나, 그냥 ⌘V">📋 캡처 붙여넣기</button>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple style={{ display: 'none' }} onChange={(e) => fromPhoto(e.target.files)} />
        {student && (
          <>
            <b style={{ marginLeft: 6 }}>시험</b>
            <input list="ef-exam-presets" style={{ ...inp, width: 170 }} value={exam} onChange={(e) => switchExam(e.target.value)} placeholder="예: 2026-09 모평" />
            <datalist id="ef-exam-presets">
              {[...exams.map((x) => x.exam), ...EXAM_PRESETS.filter((p) => !exams.some((x) => x.exam === p))].map((p) => <option key={p} value={p} />)}
            </datalist>
            {exams.length > 0 && (
              <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
                {exams.map((x) => (
                  <button key={x.id} type="button" className="btn" onClick={() => switchExam(x.exam)}
                    style={{ padding: '2px 8px', fontSize: 12, outline: x.exam === exam ? '1px solid #5fa8e8' : undefined }}>{x.exam}</button>
                ))}
              </span>
            )}
            <button className="btn" disabled={busy} onClick={save} style={{ fontWeight: 700 }}>💾 {loaded ? '덮어써 저장' : '이 학생 성적으로 저장'}</button>
            {loaded && <button className="btn" onClick={remove}>🗑 이 시험 지우기</button>}
            {dirty && <span style={{ fontSize: 12, color: '#e0993f' }}>● 저장 안 된 변경</span>}
          </>
        )}
      </div>
      <div style={{ fontSize: 12, color: '#8b95a5', marginTop: 6, lineHeight: 1.6 }}>
        {msg || (student
          ? '아래 «성적 위치»(표준점수·원점수), «4년제 합격 판정»(백분위), «대학별 반영 비교»(영어 등급), «전문대 찾기»(평균 등급) 칸이 모두 이 학생·시험 값으로 저장됩니다.'
          : '학생을 고르면 저장해 둔 수능·모의고사 성적을 불러와 모든 탭(성적 위치·4년제 합격 판정·전문대 찾기 등)에 채웁니다.')}
        {student && exam && !isCsat(exam) && <span style={{ color: '#e0993f' }}> · 모의고사 점수입니다: «성적 위치» 등급은 2027 수능 등급컷에 대 본 값이고, 합격 판정은 작년 수능 입결과 비교한 참고치입니다.</span>}
      </div>
    </div>
  );
}
