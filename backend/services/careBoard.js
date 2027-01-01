// services/careBoard.js — 📋 비교과 관리판 (패스파인더 = 관리자 전용)
// 자료함(ef_materials)에 모인 자료를 이번 학년 기준으로 세어 «빈 곳»을 보여 주고, 선생님의 확인·다음 할 일을 남긴다.
// ⚠ 숫자는 학원에 모인 자료 수다. 생기부 내용도, 학생 점수도 아니다. 학생 화면에는 나가지 않는다.

export const CARE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS ef_care (
    student_id INTEGER NOT NULL REFERENCES ef_students(id) ON DELETE CASCADE,
    grade      SMALLINT NOT NULL,
    checks     JSONB NOT NULL DEFAULT '{}'::jsonb,
    next_task  TEXT NOT NULL DEFAULT '',
    due_on     DATE,
    checked_at TIMESTAMPTZ,
    turn_at    TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, grade)
  );
  CREATE TABLE IF NOT EXISTS ef_care_weeks (
    week       DATE NOT NULL,
    student_id INTEGER NOT NULL REFERENCES ef_students(id) ON DELETE CASCADE,
    data       JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (week, student_id)
  );
  ALTER TABLE ef_care ENABLE ROW LEVEL SECURITY;
  ALTER TABLE ef_care_weeks ENABLE ROW LEVEL SECURITY;
`;

const DAY = 86400e3;
export const CYCLE_WEEKS = 4; // 4주에 한 번은 모든 학생을 살펴본다
export const TURN_DAYS = 21; // 차례로 본 지 3주가 지나면 다시 차례가 온다
export const COUNTED = ['s1', 's2', 'research', 'self', 'club'];
const ITEMS = [...COUNTED, 'course'];
const MARKS = ['ok', 'ask', 'need', 'na'];
const NOT_SUBJECT = ['', '기타', '생기부 전체', '진로·창체', '동아리'];

const kst = (t) => new Date(t + 9 * 3600e3);
export const todayOf = (t = Date.now()) => kst(t).toISOString().slice(0, 10);
export const mondayOf = (t = Date.now()) => { const d = kst(t); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10); };
/** '고2'·'2'·'고등학교 2학년' → 2. 모르거나 고등학생이 아니면 0 */
export const gradeNo = (g) => { const s = String(g || '').replace(/\s/g, ''); return /중|초|[4-9]학년/.test(s) ? 0 : Number(s.match(/[1-3]/)?.[0] || 0); };
/** 2학기 자료를 빈 곳으로 셀 때인가 — 3~7월에는 아직 아니다 */
export const secondTermDue = (t = Date.now()) => { const m = kst(t).getUTCMonth() + 1; return m < 3 || m > 7; };

/** 학생 한 명의 자료 줄을 이번 학년 기준으로 센다 */
export function countOf(rows, grade) {
  const t1 = `${grade}-1`, t2 = `${grade}-2`, work = ['수행평가', '탐구보고서', '자기평가서'];
  const subjects = (t) => new Set(rows.filter((r) => r.term === t && work.includes(r.category) && !NOT_SUBJECT.includes(r.subject)).map((r) => r.subject)).size;
  const now = rows.filter((r) => r.term === t1 || r.term === t2 || !r.term); // 학기를 모르는 자료는 «없음»으로 몰지 않게 함께 센다
  const n = (f) => now.filter(f).reduce((a, r) => a + r.n, 0);
  return {
    s1: subjects(t1), s2: subjects(t2), research: n((r) => r.category === '탐구보고서'), self: n((r) => r.category === '자기평가서'),
    club: n((r) => r.category === '동아리·창체' || (work.includes(r.category) && ['진로·창체', '동아리'].includes(r.subject))),
  };
}
/** 자료도 없고 선생님 표시도 없는 항목 */
export const gapsOf = (s, t) => COUNTED.filter((k) => !s[k] && !s.checks[k] && (k !== 's2' || secondTermDue(t)));

const text = (v, n) => String(v ?? '').trim().slice(0, n);
class Bad extends Error {}
/** 고친 칸만 돌려준다. 잘못된 값이면 Bad */
export function cleanCare(b = {}) {
  const f = {};
  if (b.checks !== undefined) {
    f.checks = {};
    for (const [k, v] of Object.entries(b.checks || {})) {
      if (!ITEMS.includes(k) || (v && !MARKS.includes(v))) throw new Bad('없는 표시입니다');
      f.checks[k] = v || null;
    }
  }
  if (b.next_task !== undefined) f.next_task = text(b.next_task, 300);
  if (b.due_on !== undefined) {
    const d = text(b.due_on, 10);
    if (d && (!/^20\d\d-\d\d-\d\d$/.test(d) || new Date(`${d}T00:00:00Z`).toJSON()?.slice(0, 10) !== d)) throw new Bad('날짜를 확인해 주세요');
    f.due_on = d || null;
  }
  if (b.checked !== undefined) f.checked = b.checked === true;
  if (!Object.keys(f).length) throw new Bad('바꿀 내용이 없습니다');
  return f;
}

export function makeCareBoard(getPool) {
  const q = async (sql, args) => (await getPool().query(sql, args)).rows;
  // 주차판에 있는 학생 = 관리 학생
  const load = async (owner = null) => {
    const students = await q(
      `SELECT s.id, s.owner_id, s.name, s.school, s.grade, s.major, s.code_seen_at IS NOT NULL AS seen,
              (SELECT COUNT(*) FROM ef_winter_weeks w WHERE w.student_id = s.id AND w.published_at IS NOT NULL)::int AS opened,
              (SELECT COUNT(*) FROM ef_winter_weeks w WHERE w.student_id = s.id AND w.published_at IS NOT NULL AND (w.submitted_at IS NOT NULL OR w.replied_at IS NOT NULL))::int AS answered
         FROM ef_winter_plans p JOIN ef_students s ON s.id = p.student_id WHERE $1::int IS NULL OR s.owner_id = $1 ORDER BY s.name, s.id`, [owner]);
    const ids = students.map((s) => s.id);
    const rows = await q(`SELECT student_id, term, subject, category, COUNT(*)::int AS n FROM ef_materials WHERE student_id = ANY($1::int[]) GROUP BY 1,2,3,4`, [ids]);
    const care = await q(`SELECT student_id, grade, checks, next_task, to_char(due_on, 'YYYY-MM-DD') AS due_on, checked_at, turn_at FROM ef_care WHERE student_id = ANY($1::int[])`, [ids]);
    return students.map(({ owner_id, ...s }) => {
      const n = gradeNo(s.grade), c = care.find((x) => x.student_id === s.id && x.grade === n) || {};
      const out = { ...s, n, ...countOf(rows.filter((r) => r.student_id === s.id), n), checks: c.checks || {}, next_task: c.next_task || '', due_on: c.due_on || null, checked_at: c.checked_at || null, turn_at: c.turn_at || null };
      return { ...out, gaps: gapsOf(out) };
    });
  };
  const fresh = (s, now) => !!s.checked_at && now - new Date(s.checked_at).getTime() < CYCLE_WEEKS * 7 * DAY;
  const brief = (s, now) => ({ grade: s.n, ...Object.fromEntries(COUNTED.map((k) => [k, s[k]])), gaps: s.gaps.length, checked: fresh(s, now), late: !!s.due_on && s.due_on < todayOf(now), answered: s.answered });
  return {
    load,
    /** 이번 주 모습을 남긴다 — 같은 주에는 덮어쓰므로 주의 마지막 모습이 남는다 */
    saveWeek: async (now = Date.now()) => {
      const list = await load();
      if (list.length) await q(
        `INSERT INTO ef_care_weeks (week, student_id, data) SELECT $1::date, x.id, x.data FROM jsonb_to_recordset($2::jsonb) AS x(id int, data jsonb)
         ON CONFLICT (week, student_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [mondayOf(now), JSON.stringify(list.map((s) => ({ id: s.id, data: brief(s, now) })))]);
      return list.length;
    },
    history: async (owner, now = Date.now()) => {
      const past = await q(
        `SELECT to_char(w.week, 'YYYY-MM-DD') AS week, COUNT(*)::int AS students, COUNT(*) FILTER (WHERE (w.data->>'checked')::boolean)::int AS checked,
                COALESCE(SUM((w.data->>'gaps')::int), 0)::int AS gaps
           FROM ef_care_weeks w JOIN ef_students s ON s.id = w.student_id WHERE s.owner_id = $1 AND w.week < $2::date GROUP BY 1 ORDER BY 1 DESC LIMIT 11`, [owner, mondayOf(now)]);
      return past.reverse();
    },
    update: async (owner, id, f) => {
      const [s] = await q('SELECT s.grade FROM ef_students s JOIN ef_winter_plans p ON p.student_id = s.id WHERE s.id = $1 AND s.owner_id = $2', [id, owner]);
      if (!s) return false;
      await q(
        `INSERT INTO ef_care AS c (student_id, grade, checks, next_task, due_on, checked_at, turn_at)
         VALUES ($1, $2, jsonb_strip_nulls(COALESCE($3::jsonb, '{}')), COALESCE($4, ''), $6::date, CASE WHEN $7::boolean THEN now() END, CASE WHEN $7::boolean THEN now() END)
         ON CONFLICT (student_id, grade) DO UPDATE SET
           checks = jsonb_strip_nulls(c.checks || COALESCE($3::jsonb, '{}')), next_task = COALESCE($4, c.next_task),
           due_on = CASE WHEN $5::boolean THEN $6::date ELSE c.due_on END,
           checked_at = CASE WHEN $7::boolean THEN now() WHEN $7::boolean IS FALSE THEN NULL ELSE c.checked_at END,
           turn_at = CASE WHEN $7::boolean IS FALSE THEN NULL WHEN $7::boolean AND (c.turn_at IS NULL OR c.turn_at < now() - make_interval(days => $8::int)) THEN now() ELSE c.turn_at END, updated_at = now()`,
        [id, gradeNo(s.grade), f.checks ? JSON.stringify(f.checks) : null, f.next_task ?? null, f.due_on !== undefined, f.due_on ?? null, f.checked ?? null, TURN_DAYS]);
      return true;
    },
  };
}

/** deps: getPool, dbEnabled, requireAdmin */
export function registerCareRoutes(app, d) {
  const store = makeCareBoard(d.getPool);
  const wrap = (fn) => async (req, res) => {
    if (!d.dbEnabled()) return res.status(503).json({ success: false, message: 'DB 비활성 상태입니다' });
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    try { await fn(req, res, req.user.userId); } catch (e) {
      if (e instanceof Bad) return res.status(400).json({ success: false, message: e.message });
      console.error('[care-board]', e.message);
      res.status(500).json({ success: false, message: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요' });
    }
  };
  app.get('/api/care-board', d.requireAdmin, wrap(async (_req, res, owner) => {
    const items = await store.load(owner);
    res.json({ success: true, today: todayOf(), week: mondayOf(), cycle: CYCLE_WEEKS, turnDays: TURN_DAYS, secondTerm: secondTermDue(), items, history: await store.history(owner) });
  }));
  app.put('/api/care-board/:sid', d.requireAdmin, wrap(async (req, res, owner) => {
    const id = /^\d{1,9}$/.test(req.params.sid) ? Number(req.params.sid) : null;
    const f = cleanCare(req.body);
    if (id == null || !(await store.update(owner, id, f))) return res.status(404).json({ success: false, message: '학생을 찾을 수 없습니다' });
    res.json({ success: true });
  }));
  // 일요일 밤 모습이 남도록 여섯 시간마다 이번 주 줄을 새로 쓴다
  const tick = () => { if (d.dbEnabled()) store.saveWeek().catch((e) => console.error('[care-board] 주간 기록:', e.message)); };
  setTimeout(tick, 60e3).unref(); setInterval(tick, 6 * 3600e3).unref();
}
