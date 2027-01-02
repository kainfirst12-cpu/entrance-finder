// services/boardStore.js — 학생 관리 칸반 보드 데이터
import { getPool, dbEnabled } from './db.js';
import { listRoadmaps } from './roadmapStore.js';

export const BOARD_COLUMNS = ['신규', '생기부 분석', '보완 중', '수행평가', '완료'];

// 선생님(소유자) 학생 목록 + 성적/기록 임베드
export async function listStudents(ownerId) {
  if (!dbEnabled() || !ownerId) return [];
  const pool = getPool();
  const { rows: students } = await pool.query(
    `SELECT * FROM ef_students WHERE owner_id = $1 ORDER BY status, position, id`, [ownerId]
  );
  if (students.length === 0) return [];
  const ids = students.map(s => s.id);
  const [{ rows: grades }, { rows: records }, { rows: files }] = await Promise.all([
    pool.query(`SELECT * FROM ef_grades WHERE student_id = ANY($1) ORDER BY term, id`, [ids]),
    pool.query(`SELECT id, student_id, type, title, detail, content, created_at FROM ef_records WHERE student_id = ANY($1) ORDER BY created_at DESC`, [ids]),
    pool.query(`SELECT id, student_id, name, mime, size, kind, created_at FROM ef_files WHERE student_id = ANY($1) ORDER BY created_at DESC`, [ids]),
  ]);
  const gByS = {}, rByS = {}, fByS = {};
  for (const g of grades) (gByS[g.student_id] ||= []).push(g);
  for (const r of records) (rByS[r.student_id] ||= []).push(r);
  for (const f of files) (fByS[f.student_id] ||= []).push(f);
  return students.map(s => ({ ...s, grades: gByS[s.id] || [], records: rByS[s.id] || [], files: fByS[s.id] || [] }));
}

// 이름으로 찾아 없으면 생성, 있으면 빈 필드만 보완 (자동 연동용)
export async function upsertStudentByName(ownerId, f = {}) {
  const pool = getPool();
  const { rows } = await pool.query(
    `SELECT * FROM ef_students WHERE owner_id = $1 AND name = $2 ORDER BY id`,
    [ownerId, f.name || '이름없음']
  );
  // 이름이 같은 학생이 다른 학교에도 있다(김민서 등) — 학교를 알면 같은 학교 학생에게만 붙인다.
  // '경남외고'와 '경남외국어고등학교'는 같은 학교로 본다
  const key = (x) => String(x || '').replace(/\s+/g, '').replace(/고등학교$|고$/, '').replace(/외국어$/, '외').replace(/여자$/, '여');
  const school = key(f.school);
  let student = !school ? rows[0] : rows.find((r) => key(r.school) === school) || rows.find((r) => !key(r.school));
  if (!student) {
    return createStudent(ownerId, f);
  }
  const upd = {};
  const pairs = { school: 'school', grade: 'grade', major: 'major', targetUniv: 'target_univ' };
  for (const [k, col] of Object.entries(pairs)) {
    if ((!student[col] || student[col] === '') && f[k]) upd[k] = f[k];
  }
  // 대표 내신은 빈 칸 보완이 아니라 덮어쓴다 — 가장 최근 분석에 입력한 값이 현재 성적이다
  if (f.gpa != null && f.gpa !== '') upd.gpa = f.gpa;
  if (Object.keys(upd).length) {
    await updateStudent(student.id, upd);
    Object.assign(student, { gpa: upd.gpa ?? student.gpa });
  }
  return student;
}

// 학생 1명 + 성적/기록 (AI 브리핑용)
export async function getStudentFull(id) {
  const pool = getPool();
  const { rows } = await pool.query(`SELECT * FROM ef_students WHERE id = $1`, [id]);
  if (!rows[0]) return null;
  const [{ rows: grades }, { rows: records }] = await Promise.all([
    pool.query(`SELECT term, gpa, note FROM ef_grades WHERE student_id = $1 ORDER BY term, id`, [id]),
    pool.query(`SELECT type, title, content, created_at FROM ef_records WHERE student_id = $1 ORDER BY created_at DESC LIMIT 50`, [id]),
  ]);
  return { ...rows[0], grades, records };
}

// 학생 1명의 자료 전체 (상담·입결 콘솔에서 "이 학생 자료 불러오기"용)
// getStudentFull 과 달리 기록 id·배치·로드맵까지 포함해, 화면에서 항목을 골라 AI에 넣을 수 있게 한다.
export async function getStudentDossier(id) {
  const pool = getPool();
  const { rows } = await pool.query(`SELECT * FROM ef_students WHERE id = $1`, [id]);
  if (!rows[0]) return null;
  const [{ rows: grades }, { rows: records }, { rows: placements }, { rows: files }, roadmaps] = await Promise.all([
    pool.query(`SELECT id, term, gpa, note FROM ef_grades WHERE student_id = $1 ORDER BY term, id`, [id]),
    pool.query(`SELECT id, type, title, detail, content, created_at FROM ef_records WHERE student_id = $1 ORDER BY created_at DESC LIMIT 100`, [id]),
    pool.query(`SELECT * FROM ef_placements WHERE student_id = $1 ORDER BY created_at DESC LIMIT 100`, [id]),
    pool.query(`SELECT id, name, mime, size, kind, created_at FROM ef_files WHERE student_id = $1 ORDER BY created_at DESC LIMIT 50`, [id]),
    listRoadmaps(id),
  ]);
  const { student_code, ...student } = rows[0];
  return { student: { ...student, hasCode: !!student_code }, grades, records, placements, files, roadmaps };
}

export async function getStudentOwner(id) {
  if (!dbEnabled()) return null;
  const { rows } = await getPool().query(`SELECT owner_id FROM ef_students WHERE id = $1`, [id]);
  return rows[0]?.owner_id ?? null;
}

export async function createStudent(ownerId, f = {}) {
  const pool = getPool();
  const { rows } = await pool.query(
    `INSERT INTO ef_students (owner_id, name, school, grade, major, target_univ, status, notes, gpa)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [ownerId, f.name || '이름없음', f.school || '', f.grade || '', f.major || '', f.targetUniv || '', f.status || '신규', f.notes || '',
     f.gpa === '' || f.gpa == null ? null : Number(f.gpa)]
  );
  return { ...rows[0], grades: [], records: [] };
}

export async function updateStudent(id, f = {}) {
  const pool = getPool();
  const fields = [], vals = [];
  const map = { name: 'name', school: 'school', grade: 'grade', major: 'major', targetUniv: 'target_univ', status: 'status', position: 'position', notes: 'notes' };
  for (const [k, col] of Object.entries(map)) {
    if (f[k] !== undefined) { vals.push(f[k]); fields.push(`${col} = $${vals.length}`); }
  }
  if (f.gpa !== undefined) { vals.push(f.gpa === '' || f.gpa == null ? null : Number(f.gpa)); fields.push(`gpa = $${vals.length}`); }
  if (fields.length === 0) return;
  vals.push(id);
  await pool.query(`UPDATE ef_students SET ${fields.join(', ')}, updated_at = now() WHERE id = $${vals.length}`, vals);
}

export async function deleteStudent(id) {
  await getPool().query(`DELETE FROM ef_students WHERE id = $1`, [id]);
}

export async function addGrade(studentId, { term, gpa, note }) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_grades (student_id, term, gpa, note) VALUES ($1,$2,$3,$4) RETURNING *`,
    [studentId, term || '', gpa === '' || gpa == null ? null : Number(gpa), note || '']
  );
  return rows[0];
}

export async function deleteGrade(id) {
  await getPool().query(`DELETE FROM ef_grades WHERE id = $1`, [id]);
}

export async function addRecord(studentId, { type, title, detail, content }) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_records (student_id, type, title, detail, content) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [studentId, type || '기록', title || '', detail || '', content || '']
  );
  return rows[0];
}

// 저장된 기록 수정 — 상담 중에 생기부 분석·상담 내용을 바로 고쳐 쓰기 위한 것.
// 넘어온 항목만 바꾼다(COALESCE). 빈 문자열은 "지움"이므로 null 과 구분한다.
export async function updateRecord(id, { type, title, detail, content } = {}) {
  const { rows } = await getPool().query(
    `UPDATE ef_records
        SET type    = COALESCE($2, type),
            title   = COALESCE($3, title),
            detail  = COALESCE($4, detail),
            content = COALESCE($5, content)
      WHERE id = $1
      RETURNING *`,
    [id, type ?? null, title ?? null, detail ?? null, content ?? null]
  );
  return rows[0] || null;
}

export async function deleteRecord(id) {
  await getPool().query(`DELETE FROM ef_records WHERE id = $1`, [id]);
}

// ── 입결 콘솔 배치 기록 ────────────────────────────────
export async function listPlacements(studentId) {
  const { rows } = await getPool().query(
    `SELECT * FROM ef_placements WHERE student_id = $1 ORDER BY created_at DESC`, [studentId]);
  return rows;
}

export async function addPlacement(studentId, p = {}) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_placements (student_id, unv_cd, univ_name, region, dept, track, type_name, base_year, grade, verdict, snapshot, memo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12) RETURNING *`,
    [studentId, p.unvCd || '', p.univName || '', p.region || '', p.dept || '', p.track || '', p.typeName || '',
     p.baseYear || '', p.grade == null || p.grade === '' ? null : Number(p.grade), p.verdict || '',
     JSON.stringify(p.snapshot || {}), p.memo || '']
  );
  return rows[0];
}

export async function deletePlacement(id) {
  await getPool().query(`DELETE FROM ef_placements WHERE id = $1`, [id]);
}

export async function getPlacementOwner(placementId) {
  const { rows } = await getPool().query(
    `SELECT s.owner_id FROM ef_placements p JOIN ef_students s ON s.id = p.student_id WHERE p.id = $1`, [placementId]);
  return rows[0]?.owner_id ?? null;
}

// ── 정시 가이드 학생 시험 성적(수능·모의고사) ─────────────
// 시험 이름(예: «2027 수능», «2026-09 모평»)마다 한 벌. 같은 이름으로 다시 저장하면 덮어쓴다.
export async function listExamScores(studentId) {
  const { rows } = await getPool().query(
    `SELECT id, exam, scores, created_at, updated_at FROM ef_exam_scores WHERE student_id = $1 ORDER BY updated_at DESC`, [studentId]);
  return rows;
}
export async function saveExamScores(studentId, exam, scores = {}) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_exam_scores (student_id, exam, scores) VALUES ($1,$2,$3::jsonb)
     ON CONFLICT (student_id, exam) DO UPDATE SET scores = EXCLUDED.scores, updated_at = now()
     RETURNING id, exam, scores, created_at, updated_at`,
    [studentId, exam, JSON.stringify(scores)]);
  return rows[0];
}
export async function deleteExamScores(id) {
  await getPool().query(`DELETE FROM ef_exam_scores WHERE id = $1`, [id]);
}
export async function getExamScoresOwner(id) {
  const { rows } = await getPool().query(
    `SELECT s.owner_id FROM ef_exam_scores e JOIN ef_students s ON s.id = e.student_id WHERE e.id = $1`, [id]);
  return rows[0]?.owner_id ?? null;
}

// ── 수행평가 아카이브 ──────────────────────────────────
export async function listSuhaeng(ownerId, { q, school, subject } = {}) {
  const where = ['owner_id = $1'], params = [ownerId];
  if (q) { params.push(`%${q}%`); where.push(`(title ILIKE $${params.length} OR topic ILIKE $${params.length} OR content ILIKE $${params.length})`); }
  if (school) { params.push(`%${school}%`); where.push(`school ILIKE $${params.length}`); }
  if (subject) { params.push(`%${subject}%`); where.push(`subject ILIKE $${params.length}`); }
  const { rows } = await getPool().query(
    `SELECT id, title, school, subject, topic, grade, kind, source_name, student_name, created_at,
            LEFT(content, 200) AS snippet
     FROM ef_suhaeng WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 500`, params);
  return rows;
}

export async function getSuhaeng(id) {
  const { rows } = await getPool().query(`SELECT * FROM ef_suhaeng WHERE id = $1`, [id]);
  return rows[0] || null;
}

export async function createSuhaeng(ownerId, f = {}) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_suhaeng (owner_id, title, school, subject, topic, grade, kind, content, source_name, student_name)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [ownerId, f.title || '제목 없음', f.school || '', f.subject || '', f.topic || '', f.grade || '', f.kind || '',
     f.content || '', f.sourceName || '', f.studentName || '']);
  return rows[0];
}

export async function deleteSuhaeng(id) {
  await getPool().query(`DELETE FROM ef_suhaeng WHERE id = $1`, [id]);
}

export async function getSuhaengOwner(id) {
  const { rows } = await getPool().query(`SELECT owner_id FROM ef_suhaeng WHERE id = $1`, [id]);
  return rows[0]?.owner_id ?? null;
}

// ── 학생 셀프 열람 코드 ────────────────────────────────
export async function setStudentCode(studentId, code) {
  // 코드가 바뀌면 옛 코드로 보낸 기록은 뜻이 없다 — 다시 «보내기 전»으로
  await getPool().query(`UPDATE ef_students SET student_code = $1, code_sent_at = NULL, code_seen_at = NULL, updated_at = now() WHERE id = $2`, [code, studentId]);
}
export async function markCodeSeen(studentId) {
  await getPool().query(`UPDATE ef_students SET code_seen_at = now() WHERE id = $1`, [studentId]);
}

// 선생님만 보는 기록 — 학생 코드로는 내보내지 않는다 (원장 지시 2027-01-01)
const TEACHER_ONLY_RECORDS = ['컨설턴트 브리핑', '입시상담', '생기부 분석', '입결 분석'];

export async function getStudentByCode(code, { peek = false } = {}) {
  if (!dbEnabled()) return null;
  const { rows } = await getPool().query(
    `SELECT id, name, school, grade, major, target_univ, student_code FROM ef_students WHERE student_code = $1`, [code]);
  const student = rows[0];
  if (!student) return null;
  const [{ rows: records }, { rows: uploads }, roadmaps] = await Promise.all([
    getPool().query(`SELECT id, type, title, content, created_at FROM ef_records WHERE student_id = $1 AND type <> ALL($2::text[]) ORDER BY created_at DESC LIMIT 200`, [student.id, TEACHER_ONLY_RECORDS]),
    // 학생 본인이 올린 파일만 (선생님 첨부는 비공개)
    getPool().query(`SELECT id, name, size, kind, created_at FROM ef_files WHERE student_id = $1 AND kind LIKE '학생업로드%' ORDER BY created_at DESC LIMIT 50`, [student.id]),
    listRoadmaps(student.id),
  ]);
  const jr = await getSharedJeongsiReco(student.id);
  if (jr && !peek) await markJeongsiRecoSeen(student.id);
  const jeongsiReco = jr ? { text: jr.text, exam: jr.exam, shared_at: jr.shared_at } : null;
  // 지원 판정 카드도 선생님만 본다 (원장 지시 2027-01-01) — 화면이 배열을 기대하므로 빈 배열로 보낸다
  return { student, records, placements: [], uploads, roadmaps, jeongsiReco };
}

// 코드 → 학생 id만 (학생 셀프 업로드·로드맵 수정 권한 확인용 가벼운 조회)
export async function getStudentIdByCode(code) {
  if (!dbEnabled()) return null;
  const { rows } = await getPool().query(`SELECT id FROM ef_students WHERE student_code = $1`, [code]);
  return rows[0]?.id ?? null;
}

// 학생 셀프 업로드 개수 (남용 방지 상한 체크용)
export async function countStudentUploads(studentId) {
  const { rows } = await getPool().query(
    `SELECT COUNT(*)::int AS n FROM ef_files WHERE student_id = $1 AND kind LIKE '학생업로드%' AND kind NOT LIKE '학생업로드-겨울%'`, [studentId]);
  return rows[0]?.n ?? 0;
}

// 학생 본인 업로드 파일의 소유 확인 후 삭제 (잘못 올린 파일 정리용)
export async function deleteStudentUpload(studentId, fileId) {
  const { rowCount } = await getPool().query(
    `DELETE FROM ef_files WHERE id = $1 AND student_id = $2 AND kind LIKE '학생업로드%'`, [fileId, studentId]);
  return rowCount > 0;
}

// ── 학생 첨부파일 ──────────────────────────────────────
export async function addFile(studentId, { name, mime, size, kind, data }) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_files (student_id, name, mime, size, kind, data) VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id, student_id, name, mime, size, kind, created_at`,
    [studentId, name || 'file', mime || 'application/octet-stream', size || 0, kind || '', data]
  );
  return rows[0];
}
export async function getFile(id) {
  const { rows } = await getPool().query(`SELECT name, mime, data FROM ef_files WHERE id = $1`, [id]);
  return rows[0] || null;
}
export async function deleteFile(id) {
  await getPool().query(`DELETE FROM ef_files WHERE id = $1`, [id]);
}
export async function getFileStudentOwner(fileId) {
  const { rows } = await getPool().query(
    `SELECT s.owner_id FROM ef_files f JOIN ef_students s ON s.id = f.student_id WHERE f.id = $1`, [fileId]);
  return rows[0]?.owner_id ?? null;
}

// 관리자: 선생님(이용자 코드) 목록 + 학생 수
export async function listTeachers() {
  if (!dbEnabled()) return [];
  const { rows } = await getPool().query(`
    SELECT u.id, u.name, u.code, u.active,
      COALESCE(c.n, 0) AS student_count
    FROM app_users u
    LEFT JOIN (SELECT owner_id, COUNT(*) AS n FROM ef_students GROUP BY owner_id) c ON c.owner_id = u.id
    WHERE u.role = 'user'
    ORDER BY u.created_at DESC
  `);
  return rows;
}

// 성적 학생이 특정 선생님 소유인지(또는 grade/record의 학생 소유자) 확인용
export async function getGradeOwner(gradeId) {
  const { rows } = await getPool().query(
    `SELECT s.owner_id FROM ef_grades g JOIN ef_students s ON s.id = g.student_id WHERE g.id = $1`, [gradeId]);
  return rows[0]?.owner_id ?? null;
}
export async function getRecordOwner(recordId) {
  const { rows } = await getPool().query(
    `SELECT s.owner_id FROM ef_records r JOIN ef_students s ON s.id = r.student_id WHERE r.id = $1`, [recordId]);
  return rows[0]?.owner_id ?? null;
}

// ── 정시 지원 후보(학생당 한 줄) ──
export async function getJeongsiPicks(studentId) {
  const { rows } = await getPool().query(`SELECT exam, items, reco, updated_at, shared_reco, shared_exam, shared_at, seen_first_at, seen_last_at, seen_count FROM ef_jeongsi_picks WHERE student_id = $1`, [studentId]);
  return rows[0] || { exam: '', items: [], reco: '', updated_at: null, shared_reco: '', shared_exam: '', shared_at: null };
}
// 학생 공개본 저장(reco 가 빈 글이면 공개 중단). 후보를 아직 저장한 적 없는 학생도 줄을 만든다.
export async function shareJeongsiReco(studentId, { reco = '', exam = '', brand = null }) {
  const on = !!reco.trim();
  const { rows } = await getPool().query(
    `INSERT INTO ef_jeongsi_picks (student_id, shared_reco, shared_exam, shared_brand, shared_at) VALUES ($1,$2,$3,$4::jsonb,$5)
     ON CONFLICT (student_id) DO UPDATE SET shared_reco = EXCLUDED.shared_reco, shared_exam = EXCLUDED.shared_exam,
       shared_brand = EXCLUDED.shared_brand, shared_at = EXCLUDED.shared_at,
       seen_first_at = NULL, seen_last_at = NULL, seen_count = 0
     RETURNING shared_reco, shared_exam, shared_at, seen_first_at, seen_last_at, seen_count`,
    [studentId, on ? reco : '', on ? exam : '', on && brand ? JSON.stringify(brand) : null, on ? new Date() : null]);
  return rows[0];
}
// 학생이 공개본을 봤다고 남긴다(학생 화면을 열 때·파일을 받을 때)
export async function markJeongsiRecoSeen(studentId) {
  await getPool().query(
    `UPDATE ef_jeongsi_picks SET seen_first_at = COALESCE(seen_first_at, now()), seen_last_at = now(), seen_count = seen_count + 1
     WHERE student_id = $1 AND shared_reco <> ''`, [studentId]);
}
// 학생 열람용 — 공개한 글만
export async function getSharedJeongsiReco(studentId) {
  const { rows } = await getPool().query(
    `SELECT shared_reco AS text, shared_exam AS exam, shared_brand AS brand, shared_at FROM ef_jeongsi_picks WHERE student_id = $1 AND shared_reco <> ''`, [studentId]);
  return rows[0] || null;
}
export async function saveJeongsiPicks(studentId, { exam = '', items = [], reco = '' }) {
  const { rows } = await getPool().query(
    `INSERT INTO ef_jeongsi_picks (student_id, exam, items, reco) VALUES ($1,$2,$3::jsonb,$4)
     ON CONFLICT (student_id) DO UPDATE SET exam = EXCLUDED.exam, items = EXCLUDED.items, reco = EXCLUDED.reco, updated_at = now()
     RETURNING exam, items, reco, updated_at`,
    [studentId, exam, JSON.stringify(items), reco]);
  return rows[0];
}
