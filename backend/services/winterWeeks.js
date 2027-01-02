// services/winterWeeks.js — 🗓 겨울방학 주차판 (패스파인더 = 관리자 전용)
// 학생마다 8주 할 일을 두고, 학생이 올리면 선생님이 두 줄로 답한다.
// ⚠ 할 일은 비공개로 만들어진다. 선생님이 «공개»한 주만 학생 코드 화면에 나간다.

import crypto from 'crypto';

export const WINTER_WEEKS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS ef_winter_plans (
    student_id INTEGER PRIMARY KEY REFERENCES ef_students(id) ON DELETE CASCADE,
    region     TEXT NOT NULL DEFAULT '',
    field      TEXT NOT NULL DEFAULT '',
    topic      TEXT NOT NULL DEFAULT '',
    memo       TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS ef_winter_weeks (
    student_id   INTEGER NOT NULL REFERENCES ef_winter_plans(student_id) ON DELETE CASCADE,
    week         SMALLINT NOT NULL CHECK (week BETWEEN 1 AND 8),
    title        TEXT NOT NULL,
    detail       TEXT NOT NULL DEFAULT '',
    goal         TEXT NOT NULL DEFAULT '',
    edited       BOOLEAN NOT NULL DEFAULT false,
    published_at TIMESTAMPTZ,
    note         TEXT NOT NULL DEFAULT '',
    submitted_at TIMESTAMPTZ,
    reply        TEXT NOT NULL DEFAULT '',
    replied_at   TIMESTAMPTZ,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, week)
  );
  ALTER TABLE ef_winter_plans ENABLE ROW LEVEL SECURITY;
  ALTER TABLE ef_winter_weeks ENABLE ROW LEVEL SECURITY;
`;

const FIRST_MONDAY = Date.UTC(2027, 0, 4), DAY = 86400e3;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
// 주차 제목과 기본 틀 — 새 학생에게 «기본 할 일 넣기»를 누르면 이 문장이 들어간다
const BASE = [
  ['정리표 확인', '내 활동 정리표 확인하기', '지금까지 한 활동을 과목과 함께 한 줄씩 적어 보내. 사진으로 보내도 돼. 보고 한 장으로 정리해 줄게.', '활동을 세 개 이상 적었다'],
  ['대표 활동', '대표 활동 세 개 고르기', '정리한 활동 가운데 가장 자신 있게 말할 수 있는 것을 세 개 골라. 번호만 보내도 돼.', '세 개를 골랐다'],
  ['질문 1', '첫째 활동 1분 말하기', '고른 활동 하나를 골라 왜 했는지, 무엇을 알게 됐는지 1분 음성으로 말해 봐. 외우지 않아도 돼.', '1분 안팎의 음성을 보냈다'],
  ['질문 2', '둘째 활동 1분 말하기', '둘째 활동에서 가장 어려웠던 점과 어떻게 풀었는지 1분 음성으로 말해 봐.', '1분 안팎의 음성을 보냈다'],
  ['질문 3', '셋째 활동 1분 말하기', '셋째 활동을 처음 듣는 친구에게 설명하듯 1분 음성으로 말해 봐.', '1분 안팎의 음성을 보냈다'],
  ['설 연휴', '이번 주는 쉬기', '설 연휴가 있는 주야. 새로운 할 일은 없어. 답하지 못한 질문이 있으면 그것만 보내.', '쉬었거나 빠진 답을 보냈다'],
  ['마지막 질문', '왜 이 학과인지 말하기', '가고 싶은 학과와 그 까닭을 네 활동 하나와 이어서 1분 음성으로 말해 봐.', '1분 안팎의 음성을 보냈다'],
  ['정리집', '내 기록 정리집 확인하기', '방학 동안 모은 것을 한 권으로 정리해 보내 줄게. 읽고 고칠 곳을 알려 줘.', '고칠 곳을 알려 줬거나 없다고 답했다'],
];
export const WEEKS = BASE.map(([name], i) => {
  const s = FIRST_MONDAY + i * 7 * DAY;
  return { week: i + 1, name, start: ymd(s), due: ymd(s + 3 * DAY), end: ymd(s + 6 * DAY) };
});
export const templateWeeks = () => BASE.map(([, title, detail, goal], i) => ({ week: i + 1, title, detail, goal }));

const FILE_KIND = (w) => `학생업로드-겨울${w}주`;
const MAX_FILES = 5; // 한 주에
const intId = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);
const weekNo = (v) => (/^[1-8]$/.test(String(v)) ? Number(v) : null);
const text = (v, n) => String(v ?? '').trim().slice(0, n);
class Bad extends Error {}

/** 주차 할 일 한 줄 — 제목이 없으면 Bad */
export function cleanWeek(w = {}) {
  const f = { week: weekNo(w.week), title: text(w.title, 200), detail: text(w.detail, 3000), goal: text(w.goal, 500) };
  if (!f.week || !f.title) throw new Bad('주차 번호와 제목을 확인해 주세요');
  return f;
}
export function cleanWeeks(list) {
  if (!Array.isArray(list) || !list.length) throw new Bad('주차 할 일이 없습니다');
  const out = list.map(cleanWeek);
  if (new Set(out.map((w) => w.week)).size !== out.length) throw new Bad('같은 주차가 두 번 들어 있습니다');
  return out;
}

/** deps: getPool, dbEnabled, requireAdmin, upload(multer), fixFilename, addFile */
export function registerWinterWeekRoutes(app, d) {
  const q = async (sql, args) => (await d.getPool().query(sql, args)).rows;
  const wrap = (fn) => async (req, res) => {
    if (!d.dbEnabled()) return res.status(503).json({ success: false, message: 'DB 비활성 상태입니다' });
    try { await fn(req, res); } catch (e) {
      if (e instanceof Bad) return res.status(400).json({ success: false, message: e.message });
      console.error('[winter-weeks]', e.message);
      if (!res.headersSent) res.status(500).json({ success: false, message: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요' });
    }
  };
  const admin = (fn) => [d.requireAdmin, wrap(async (req, res) => {
    if (!req.user.userId) throw new Bad('소유자 없음 — 다시 로그인해 주세요');
    await fn(req, res, req.user.userId);
  })];
  const none = (res, m = '학생을 찾을 수 없습니다') => res.status(404).json({ success: false, message: m });
  // 내 학생만 — 아니면 404 를 보내고 null
  const mine = async (req, res, owner) => {
    const id = intId(req.params.sid);
    const s = id != null && (await q('SELECT id FROM ef_students WHERE id = $1 AND owner_id = $2', [id, owner]))[0];
    if (!s) { none(res); return null; }
    return id;
  };
  const detail = async (id) => {
    const [p] = await q(
      `SELECT s.id, s.name, s.school, s.grade, s.major, s.target_univ, s.student_code IS NOT NULL AS has_code, p.student_id IS NOT NULL AS planned,
              COALESCE(p.region, '') AS region, COALESCE(p.field, '') AS field, COALESCE(p.topic, '') AS topic, COALESCE(p.memo, '') AS memo
         FROM ef_students s LEFT JOIN ef_winter_plans p ON p.student_id = s.id WHERE s.id = $1`, [id]);
    const weeks = await q('SELECT * FROM ef_winter_weeks WHERE student_id = $1 ORDER BY week', [id]);
    return { ...p, weeks: await withFiles(id, weeks) };
  };
  const withFiles = async (id, weeks) => {
    const files = await q(`SELECT id, name, size, kind, created_at FROM ef_files WHERE student_id = $1 AND kind LIKE '학생업로드-겨울%' ORDER BY id`, [id]);
    return weeks.map((w) => ({ ...w, files: files.filter((f) => f.kind === FILE_KIND(w.week)) }));
  };
  /** 할 일 넣기 — 선생님이 고친 주, 이미 공개한 주는 덮어쓰지 않는다. 공개 여부는 절대 바꾸지 않는다. */
  const put = async (id, plan, weeks) => {
    const c = await d.getPool().connect();
    try {
      await c.query('BEGIN');
      await c.query(
        `INSERT INTO ef_winter_plans (student_id, region, field, topic, memo) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (student_id) DO UPDATE SET
           region = COALESCE(NULLIF(EXCLUDED.region, ''), ef_winter_plans.region), field = COALESCE(NULLIF(EXCLUDED.field, ''), ef_winter_plans.field),
           topic = COALESCE(NULLIF(EXCLUDED.topic, ''), ef_winter_plans.topic), memo = COALESCE(NULLIF(EXCLUDED.memo, ''), ef_winter_plans.memo), updated_at = now()`,
        [id, text(plan.region, 30), text(plan.field, 30), text(plan.topic, 200), text(plan.memo, 2000)]);
      let saved = 0;
      for (const w of weeks) {
        const r = await c.query(
          `INSERT INTO ef_winter_weeks (student_id, week, title, detail, goal) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (student_id, week) DO UPDATE SET title = EXCLUDED.title, detail = EXCLUDED.detail, goal = EXCLUDED.goal, updated_at = now()
             WHERE NOT ef_winter_weeks.edited AND ef_winter_weeks.published_at IS NULL
           RETURNING week`, [id, w.week, w.title, w.detail, w.goal]);
        saved += r.rows.length;
      }
      await c.query('COMMIT');
      return { saved, kept: weeks.length - saved };
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
  };

  app.get('/api/winter-weeks', ...admin(async (_req, res, owner) => {
    const items = await q(
      `SELECT s.id, s.name, s.school, s.grade, s.major, s.student_code IS NOT NULL AS has_code, p.region, p.field, p.topic,
              COALESCE((SELECT json_agg(json_build_object('week', w.week, 'title', w.title, 'published_at', w.published_at,
                 'submitted_at', w.submitted_at, 'replied_at', w.replied_at) ORDER BY w.week) FROM ef_winter_weeks w WHERE w.student_id = s.id), '[]'::json) AS weeks
         FROM ef_winter_plans p JOIN ef_students s ON s.id = p.student_id WHERE s.owner_id = $1 ORDER BY s.name, s.id`, [owner]);
    res.json({ success: true, weeks: WEEKS, items });
  }));
  app.post('/api/winter-weeks/import', ...admin(async (req, res, owner) => {
    const b = req.body || {}, id = intId(b.studentId);
    const s = id != null && (await q('SELECT name FROM ef_students WHERE id = $1 AND owner_id = $2', [id, owner]))[0];
    if (!s) return none(res);
    if (s.name !== text(b.name, 100)) throw new Bad('학생 번호와 이름이 맞지 않습니다'); // 다른 학생에게 들어가는 사고 방지
    res.json({ success: true, ...(await put(id, b, cleanWeeks(b.weeks))) });
  }));
  // 공개·내리기 — 고른 학생 × 고른 주
  app.post('/api/winter-weeks/publish', ...admin(async (req, res, owner) => {
    const b = req.body || {};
    const ids = [...new Set((Array.isArray(b.studentIds) ? b.studentIds : []).map(intId))].filter((v) => v != null);
    const weeks = [...new Set((Array.isArray(b.weeks) ? b.weeks : []).map(weekNo))].filter(Boolean);
    if (!ids.length || !weeks.length || typeof b.published !== 'boolean') throw new Bad('학생과 주차를 골라 주세요');
    const rows = await q(
      `UPDATE ef_winter_weeks w SET published_at = CASE WHEN $4::boolean THEN COALESCE(w.published_at, now()) END, updated_at = now()
         FROM ef_students s WHERE s.id = w.student_id AND s.owner_id = $1 AND w.student_id = ANY($2::int[]) AND w.week = ANY($3::int[])
       RETURNING w.student_id`, [owner, ids, weeks, b.published]);
    res.json({ success: true, changed: rows.length });
  }));
  // ── 학생 코드 — 만들기와 «보냄» 표시. 카톡은 선생님이 직접 보낸다 ──
  app.get('/api/winter-weeks/codes', ...admin(async (_req, res, owner) => {
    const items = await q(
      `SELECT s.id, s.name, s.school, s.grade, s.student_code AS code, s.code_sent_at AS sent_at, s.code_seen_at AS seen_at,
              COALESCE((SELECT array_agg(w.week ORDER BY w.week) FROM ef_winter_weeks w WHERE w.student_id = s.id AND w.published_at IS NOT NULL), '{}') AS open_weeks
         FROM ef_winter_plans p JOIN ef_students s ON s.id = p.student_id WHERE s.owner_id = $1 ORDER BY s.name, s.id`, [owner]);
    res.json({ success: true, weeks: WEEKS, items });
  }));
  // 코드가 없는 학생에게만 만든다 — 이미 쓰는 코드는 바꾸지 않는다
  app.post('/api/winter-weeks/codes', ...admin(async (req, res, owner) => {
    const ids = [...new Set((Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).map(intId))].filter((v) => v != null);
    if (!ids.length) throw new Bad('학생을 골라 주세요');
    let made = 0;
    for (const id of ids) {
      const r = await q(
        `UPDATE ef_students SET student_code = $3, code_sent_at = NULL, code_seen_at = NULL, updated_at = now()
          WHERE id = $1 AND owner_id = $2 AND student_code IS NULL AND EXISTS (SELECT 1 FROM ef_winter_plans p WHERE p.student_id = $1) RETURNING id`,
        [id, owner, 'S' + crypto.randomBytes(4).toString('hex').toUpperCase()]);
      made += r.length;
    }
    res.json({ success: true, made });
  }));
  app.put('/api/winter-weeks/:sid/sent', ...admin(async (req, res, owner) => {
    const id = await mine(req, res, owner); if (id == null) return;
    const r = await q('UPDATE ef_students SET code_sent_at = CASE WHEN $2::boolean THEN now() END WHERE id = $1 AND student_code = $3 RETURNING id', [id, req.body?.sent === true, text(req.body?.code, 20)]);
    if (!r.length) throw new Bad('코드가 그사이 바뀌었습니다. 새로고침한 뒤 새 안내문을 보내 주세요'); // 옛 안내문을 보내고 새 코드를 보냈다고 적는 것을 막는다
    res.json({ success: true });
  }));
  app.get('/api/winter-weeks/:sid', ...admin(async (req, res, owner) => {
    const id = await mine(req, res, owner); if (id == null) return;
    res.json({ success: true, item: await detail(id) });
  }));
  app.post('/api/winter-weeks/:sid/template', ...admin(async (req, res, owner) => {
    const id = await mine(req, res, owner); if (id == null) return;
    // 이미 있는 주는 그대로 두고 빈 주만 채운다
    const have = new Set((await q('SELECT week FROM ef_winter_weeks WHERE student_id = $1', [id])).map((r) => r.week));
    await put(id, {}, templateWeeks().filter((w) => !have.has(w.week)));
    res.json({ success: true, item: await detail(id) });
  }));
  app.put('/api/winter-weeks/:sid', ...admin(async (req, res, owner) => {
    const id = await mine(req, res, owner); if (id == null) return;
    const b = req.body || {};
    const r = await q('UPDATE ef_winter_plans SET region=$2, field=$3, topic=$4, memo=$5, updated_at=now() WHERE student_id=$1 RETURNING student_id',
      [id, text(b.region, 30), text(b.field, 30), text(b.topic, 200), text(b.memo, 2000)]);
    if (!r.length) return none(res, '주차 계획이 없습니다');
    res.json({ success: true, item: await detail(id) });
  }));
  app.put('/api/winter-weeks/:sid/weeks/:week', ...admin(async (req, res, owner) => {
    const id = await mine(req, res, owner); if (id == null) return;
    const w = cleanWeek({ ...req.body, week: req.params.week });
    const r = await q('UPDATE ef_winter_weeks SET title=$3, detail=$4, goal=$5, edited=true, updated_at=now() WHERE student_id=$1 AND week=$2 RETURNING week',
      [id, w.week, w.title, w.detail, w.goal]);
    if (!r.length) return none(res, '그 주의 할 일이 없습니다');
    res.json({ success: true, item: await detail(id) });
  }));
  app.put('/api/winter-weeks/:sid/weeks/:week/reply', ...admin(async (req, res, owner) => {
    const id = await mine(req, res, owner); if (id == null) return;
    const reply = text(req.body?.reply, 2000);
    const r = await q(`UPDATE ef_winter_weeks SET reply=$3, replied_at=CASE WHEN $3 = '' THEN NULL ELSE now() END, updated_at=now() WHERE student_id=$1 AND week=$2 RETURNING week`,
      [id, weekNo(req.params.week), reply]);
    if (!r.length) return none(res, '그 주의 할 일이 없습니다');
    res.json({ success: true, item: await detail(id) });
  }));

  // ── 학생 화면 — 코드 자체가 인증. 공개한 주만 보이고, 공개한 주에만 올릴 수 있다 ──
  const byCode = async (req) => {
    const c = String(req.params.code || '').trim().toUpperCase();
    return /^S[0-9A-F]{8}$/.test(c) ? (await q('SELECT id FROM ef_students WHERE student_code = $1', [c]))[0]?.id ?? null : null;
  };
  const studentWeeks = async (id) => (await withFiles(id, await q(
    `SELECT week, title, detail, goal, note, submitted_at, reply, replied_at FROM ef_winter_weeks
      WHERE student_id = $1 AND published_at IS NOT NULL ORDER BY week`, [id])))
    .map((w) => ({ ...w, ...WEEKS[w.week - 1] }));
  app.get('/api/student-view/:code/winter', wrap(async (req, res) => {
    const id = await byCode(req); if (id == null) return none(res);
    res.json({ success: true, weeks: await studentWeeks(id) });
  }));
  app.post('/api/student-view/:code/winter/:week', d.upload.array('files', MAX_FILES), wrap(async (req, res) => {
    const id = await byCode(req); if (id == null) return none(res);
    const week = weekNo(req.params.week), files = req.files || [];
    const row = week && (await q('SELECT note FROM ef_winter_weeks WHERE student_id=$1 AND week=$2 AND published_at IS NOT NULL', [id, week]))[0];
    if (!row) return none(res, '아직 열리지 않은 주입니다');
    const note = text(req.body?.note, 5000);
    const [{ n }] = await q('SELECT COUNT(*)::int AS n FROM ef_files WHERE student_id=$1 AND kind=$2', [id, FILE_KIND(week)]);
    if (n + files.length > MAX_FILES) throw new Bad(`한 주에 파일은 ${MAX_FILES}개까지 올릴 수 있어요. 지금 ${n}개가 있어요`);
    if (files.some((f) => f.size > 30 * 1024 * 1024)) throw new Bad('파일 하나는 30MB까지 올릴 수 있어요');
    if (!note && !n && !files.length) throw new Bad('글을 쓰거나 파일을 골라 주세요');
    for (const f of files) await d.addFile(id, { name: d.fixFilename(f.originalname), mime: f.mimetype, size: f.size, kind: FILE_KIND(week), data: f.buffer });
    await q('UPDATE ef_winter_weeks SET note=$3, submitted_at=now(), updated_at=now() WHERE student_id=$1 AND week=$2', [id, week, note]);
    res.json({ success: true, weeks: await studentWeeks(id) });
  }));
}
