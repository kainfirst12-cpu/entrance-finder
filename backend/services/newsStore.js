// services/newsStore.js — 📰 소식란 (선생님이 쓴 뉴스·메시지·보고서를 본인 학생에게만 보여 준다)
// '홈페이지에도 공개'(homepage)까지 체크한 글만 로그인 없이 읽을 수 있다 → 패스파인더 소식 사이트·홈페이지가 가져간다.
// 학생 화면은 학생 코드 → ef_students.owner_id → 그 선생님이 '공개'한 글만 읽는다. 다른 학원 학생에게는 나가지 않는다.

export const NEWS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS ef_news (
    id           SERIAL PRIMARY KEY,
    owner_id     INTEGER NOT NULL,
    kind         TEXT NOT NULL DEFAULT '뉴스',
    title        TEXT NOT NULL,
    summary      TEXT NOT NULL DEFAULT '',
    body         TEXT NOT NULL DEFAULT '',
    format       TEXT NOT NULL DEFAULT 'md',
    pinned       BOOLEAN NOT NULL DEFAULT false,
    published    BOOLEAN NOT NULL DEFAULT false,
    published_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS idx_ef_news_owner ON ef_news(owner_id, published);
  ALTER TABLE ef_news ADD COLUMN IF NOT EXISTS homepage BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE ef_news ENABLE ROW LEVEL SECURITY;
`;

export const NEWS_KINDS = ['뉴스', '메시지', '보고서'];
const MAX_BODY = 500_000;

/** 입력 정리 — 잘못된 값이면 사용자에게 보일 문장으로 Error 를 던진다 */
export function cleanNews(f = {}) {
  const title = String(f.title || '').trim();
  const body = String(f.body || '').trim();
  if (!title) throw new Error('제목을 입력해 주세요');
  if (title.length > 200) throw new Error('제목은 200자까지 쓸 수 있습니다');
  if (!body) throw new Error('내용을 입력해 주세요');
  if (body.length > MAX_BODY) throw new Error('내용이 너무 깁니다(50만 자까지)');
  return {
    kind: NEWS_KINDS.includes(f.kind) ? f.kind : '뉴스',
    title,
    summary: String(f.summary || '').trim().slice(0, 300),
    body,
    format: f.format === 'html' ? 'html' : 'md',
    pinned: !!f.pinned,
    published: !!f.published,
    homepage: f.homepage === true, // 인터넷 전체 공개 — 정확히 true 일 때만
  };
}

const ORDER = 'ORDER BY pinned DESC, COALESCE(published_at, created_at) DESC, id DESC';

export function makeNewsStore(getPool) {
  const q = async (sql, args) => (await getPool().query(sql, args)).rows;
  return {
    list: (ownerId) => q(`SELECT * FROM ef_news WHERE owner_id = $1 ${ORDER} LIMIT 500`, [ownerId]),
    create: async (ownerId, f) => (await q(
      `INSERT INTO ef_news (owner_id, kind, title, summary, body, format, pinned, published, published_at, homepage)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::boolean, CASE WHEN $8::boolean THEN now() END, $9) RETURNING *`,
      [ownerId, f.kind, f.title, f.summary, f.body, f.format, f.pinned, f.published, f.homepage]))[0],
    // published_at 은 처음 공개한 때를 지킨다 — 오타를 고쳤다고 새 글처럼 맨 위로 올라가면 안 된다
    update: async (ownerId, id, f) => (await q(
      `UPDATE ef_news SET kind=$3, title=$4, summary=$5, body=$6, format=$7, pinned=$8, published=$9::boolean, homepage=$10,
         published_at = COALESCE(published_at, CASE WHEN $9::boolean THEN now() END), updated_at = now()
       WHERE id = $2 AND owner_id = $1 RETURNING *`,
      [ownerId, id, f.kind, f.title, f.summary, f.body, f.format, f.pinned, f.published, f.homepage]))[0] || null,
    remove: async (ownerId, id) =>
      (await q(`DELETE FROM ef_news WHERE id = $2 AND owner_id = $1 RETURNING id`, [ownerId, id])).length > 0,
    // 학생용 — 코드가 없으면 null, 있으면 목록(본문 제외)
    listForStudent: async (code) => {
      const s = (await q(`SELECT owner_id FROM ef_students WHERE student_code = $1`, [code]))[0];
      if (!s) return null;
      return q(`SELECT id, kind, title, summary, pinned, published_at FROM ef_news
                WHERE owner_id = $1 AND published ${ORDER} LIMIT 100`, [s.owner_id]);
    },
    getForStudent: async (code, id) => (await q(
      `SELECT n.id, n.kind, n.title, n.summary, n.body, n.format, n.published_at
         FROM ef_news n JOIN ef_students s ON s.owner_id = n.owner_id
        WHERE s.student_code = $1 AND n.id = $2 AND n.published`, [code, id]))[0] || null,
    // 홈페이지용 — 로그인 없이 누구나. 공개 + 홈페이지 체크 둘 다인 글만, 소유자 정보는 내보내지 않는다
    listPublic: () => q(`SELECT id, kind, title, summary, pinned, published_at FROM ef_news
                WHERE published AND homepage ${ORDER} LIMIT 100`, []),
    getPublic: async (id) => (await q(
      `SELECT id, kind, title, summary, body, format, published_at FROM ef_news
        WHERE id = $1 AND published AND homepage`, [id]))[0] || null,
  };
}

export function registerNewsRoutes(app, { getPool, dbEnabled, requireAdmin }) {
  const store = makeNewsStore(getPool);
  const intId = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);
  const wrap = (fn) => async (req, res) => {
    if (!dbEnabled()) return res.status(503).json({ success: false, message: 'DB 비활성 상태입니다' });
    try { await fn(req, res); }
    catch (e) { console.error('[news]', e.message); res.status(500).json({ success: false, message: '소식을 처리하지 못했습니다' }); }
  };
  const admin = (fn) => wrap(async (req, res) => {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    await fn(req, res, req.user.userId);
  });
  const parse = (req, res) => {
    try { return cleanNews(req.body); } catch (e) { res.status(400).json({ success: false, message: e.message }); return null; }
  };
  const notFound = (res) => res.status(404).json({ success: false, message: '글을 찾을 수 없습니다' });

  app.get('/api/news', requireAdmin, admin(async (_req, res, owner) => {
    res.json({ success: true, items: await store.list(owner) });
  }));
  app.post('/api/news', requireAdmin, admin(async (req, res, owner) => {
    const f = parse(req, res); if (!f) return;
    res.json({ success: true, item: await store.create(owner, f) });
  }));
  app.put('/api/news/:id', requireAdmin, admin(async (req, res, owner) => {
    const id = intId(req.params.id); if (id == null) return notFound(res);
    const f = parse(req, res); if (!f) return;
    const item = await store.update(owner, id, f);
    if (!item) return notFound(res);
    res.json({ success: true, item });
  }));
  app.delete('/api/news/:id', requireAdmin, admin(async (req, res, owner) => {
    const id = intId(req.params.id);
    if (id == null || !(await store.remove(owner, id))) return notFound(res);
    res.json({ success: true });
  }));

  // 홈페이지 — 로그인 없음(읽기 전용, «홈페이지에도 공개»한 글만)
  app.get('/api/public/news', wrap(async (_req, res) => {
    res.json({ success: true, items: await store.listPublic() });
  }));
  app.get('/api/public/news/:id', wrap(async (req, res) => {
    const id = intId(req.params.id);
    const item = id != null && await store.getPublic(id);
    if (!item) return notFound(res);
    res.json({ success: true, item });
  }));

  // 학생 화면 — 코드 자체가 인증(읽기 전용, 공개한 글만)
  const codeOf = (req) => { const c = String(req.params.code || '').trim().toUpperCase(); return /^S[0-9A-F]{8}$/.test(c) ? c : null; };
  app.get('/api/student-view/:code/news', wrap(async (req, res) => {
    const code = codeOf(req);
    const items = code && await store.listForStudent(code);
    if (!items) return res.status(404).json({ success: false, message: '해당 코드의 학생을 찾을 수 없습니다' });
    res.json({ success: true, items });
  }));
  app.get('/api/student-view/:code/news/:id', wrap(async (req, res) => {
    const code = codeOf(req), id = intId(req.params.id);
    const item = code && id != null && await store.getForStudent(code, id);
    if (!item) return notFound(res);
    res.json({ success: true, item });
  }));
}
