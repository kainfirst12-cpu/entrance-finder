// services/materialStore.js — 📚 학생 수행평가 자료함 (선생님 전용)
// 드라이브 «학생별» 폴더의 수행평가·탐구보고서를 학생 → 학기 → 과목으로 나눠 보관하고, 학생마다 종합 분석을 둔다.
// ⚠ ef_records 에 넣지 않는 까닭: 기록은 학생 코드 화면에 그대로 보인다. 자료함은 학생 화면·공개 주소로 나가지 않는다.

export const MATERIAL_SCHEMA = `
  CREATE TABLE IF NOT EXISTS ef_materials (
    id         SERIAL PRIMARY KEY,
    student_id INTEGER NOT NULL REFERENCES ef_students(id) ON DELETE CASCADE,
    source_key TEXT,
    term       TEXT NOT NULL DEFAULT '',
    subject    TEXT NOT NULL DEFAULT '',
    category   TEXT NOT NULL DEFAULT '수행평가',
    title      TEXT NOT NULL,
    summary    TEXT NOT NULL DEFAULT '',
    files      JSONB NOT NULL DEFAULT '[]'::jsonb,
    content    TEXT NOT NULL DEFAULT '',
    worked_at  DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (student_id, source_key)
  );
  CREATE INDEX IF NOT EXISTS idx_ef_materials_student ON ef_materials(student_id);
  ALTER TABLE ef_materials ENABLE ROW LEVEL SECURITY;
`;

export const ANALYSIS = '종합 분석';
export const MATERIAL_CATEGORIES = ['수행평가', '탐구보고서', '자기평가서', '세특·생기부', '동아리·창체', '평가 안내·양식', '참고 자료', ANALYSIS];

const LIST = 'id, student_id, term, subject, category, title, summary, files, worked_at, updated_at, length(content) AS chars';

export function makeMaterialStore(getPool) {
  const q = async (sql, args) => (await getPool().query(sql, args)).rows;
  return {
    list: (studentId) => q(`SELECT ${LIST} FROM ef_materials WHERE student_id = $1 ORDER BY term DESC, subject, worked_at DESC NULLS LAST, id`, [studentId]),
    counts: (ownerId) => q(
      `SELECT m.student_id, COUNT(*) FILTER (WHERE m.category <> $2)::int AS n, BOOL_OR(m.category = $2) AS analyzed, MAX(m.worked_at) AS last
         FROM ef_materials m JOIN ef_students s ON s.id = m.student_id WHERE s.owner_id = $1 GROUP BY 1`, [ownerId, ANALYSIS]),
    get: async (id) => (await q('SELECT * FROM ef_materials WHERE id = $1', [id]))[0] || null,
    update: async (id, f) => (await q(
      `UPDATE ef_materials SET term = COALESCE($2, term), subject = COALESCE($3, subject), category = COALESCE($4, category),
         title = COALESCE($5, title), summary = COALESCE($6, summary), content = COALESCE($7, content), updated_at = now()
       WHERE id = $1 RETURNING ${LIST}`, [id, f.term, f.subject, f.category, f.title, f.summary, f.content]))[0],
    remove: (id) => q('DELETE FROM ef_materials WHERE id = $1', [id]),
    /** 자료 묶음 올리기 — 같은 자료(source_key)를 다시 올리면 본문·파일만 새것으로 바꾸고, 선생님이 고친 제목·분류는 지킨다 */
    importStudent: async (ownerId, st) => {
      const c = await getPool().connect();
      try {
        await c.query('BEGIN');
        const { rows } = await c.query('SELECT id FROM ef_students WHERE id = $1 AND owner_id = $2 AND name = $3', [st.id, ownerId, st.name]);
        if (!rows[0]) { await c.query('ROLLBACK'); return null; }
        if (st.major) await c.query(`UPDATE ef_students SET major = $2, updated_at = now() WHERE id = $1 AND COALESCE(major, '') = ''`, [st.id, st.major]);
        let added = 0;
        for (const m of st.items) {
          const r = await c.query(
            `INSERT INTO ef_materials (student_id, source_key, term, subject, category, title, summary, files, content, worked_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)
             ON CONFLICT (student_id, source_key) DO UPDATE SET files = EXCLUDED.files, content = EXCLUDED.content, worked_at = EXCLUDED.worked_at, updated_at = now()
             RETURNING (xmax = 0) AS fresh`,
            [st.id, m.key, m.term, m.subject, m.category, m.title, m.summary, JSON.stringify(m.files), m.content, m.worked_at]);
          if (r.rows[0].fresh) added += 1;
        }
        await c.query('COMMIT');
        return { added, updated: st.items.length - added };
      } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    },
    // AI 컨설팅에 넣을 요약 — 종합 분석 전문 + 자료별 한 줄
    digest: async (studentId) => {
      const rows = await q(`SELECT term, subject, category, title, summary, CASE WHEN category = $2 THEN content ELSE '' END AS content
                              FROM ef_materials WHERE student_id = $1 ORDER BY term, subject, id`, [studentId, ANALYSIS]);
      return {
        analysis: rows.filter((r) => r.category === ANALYSIS).map((r) => r.content).join('\n\n'),
        list: rows.filter((r) => ![ANALYSIS, '평가 안내·양식', '참고 자료'].includes(r.category))
          .map((r) => `- [${r.term || '학기 미상'} · ${r.subject || '과목 미상'} · ${r.category}] ${r.title}${r.summary ? ` — ${r.summary}` : ''}`).join('\n'),
      };
    },
  };
}

/** 잘못된 값이면 사용자에게 보일 문장으로 Error. 보내지 않은 칸은 null(그대로 둠) */
export function cleanMaterial(b = {}) {
  const s = (k, max) => (b[k] === undefined ? null : String(b[k]).trim().slice(0, max));
  const f = { term: s('term', 20), subject: s('subject', 60), category: s('category', 30), title: s('title', 200), summary: s('summary', 1000), content: s('content', 500000) };
  if (f.title === '') throw new Error('제목을 입력해 주세요');
  if (f.category !== null && !MATERIAL_CATEGORIES.includes(f.category)) throw new Error('없는 종류입니다');
  return f;
}

/** 올린 묶음의 학생 한 명 — 모양이 다르면 Error */
export function cleanBundle(b = {}) {
  const id = Number(b.id), name = String(b.name || '').trim();
  if (!Number.isInteger(id) || id < 1 || !name || !Array.isArray(b.items) || b.items.length > 1000) throw new Error('자료 묶음 파일의 모양이 맞지 않습니다');
  return {
    id, name, major: String(b.major || '').trim().slice(0, 100),
    items: b.items.map((m) => {
      const key = String(m?.key || '').slice(0, 500);
      const f = cleanMaterial({ term: '', subject: '', summary: '', content: '', ...m });
      if (!key || !f.title || !f.category) throw new Error(`${name}: 제목이나 종류가 없는 자료가 있습니다`);
      return { ...f, key, worked_at: /^\d{4}-\d{2}-\d{2}$/.test(m.worked_at || '') ? m.worked_at : null,
        files: (Array.isArray(m.files) ? m.files : []).slice(0, 200).map((x) => ({ path: String(x?.path || '').slice(0, 500), modified: String(x?.modified || '').slice(0, 10), main: !!x?.main })) };
    }),
  };
}

export function registerMaterialRoutes(app, { getPool, dbEnabled, requireAuth, requireAdmin, canEditStudent }) {
  const store = makeMaterialStore(getPool);
  const wrap = (fn) => async (req, res) => {
    if (!dbEnabled()) return res.status(503).json({ success: false, message: 'DB 비활성 상태입니다' });
    try { await fn(req, res); }
    catch (e) { console.error('[materials]', e.message); res.status(500).json({ success: false, message: '자료를 처리하지 못했습니다' }); }
  };
  const num = (v) => (/^\d{1,9}$/.test(String(v)) ? Number(v) : null);
  const deny = (res) => res.status(403).json({ success: false, message: '학생 권한 없음' });
  const own = async (req, res) => {
    const id = num(req.params.id), item = id != null && await store.get(id);
    if (!item) { res.status(404).json({ success: false, message: '자료를 찾을 수 없습니다' }); return null; }
    if (!(await canEditStudent(req, item.student_id))) { deny(res); return null; }
    return item;
  };

  app.get('/api/board/material-counts', requireAuth, wrap(async (req, res) => {
    const owner = (req.user.role === 'admin' && num(req.query.teacherId)) || req.user.userId;
    res.json({ success: true, items: owner ? await store.counts(owner) : [] });
  }));
  app.post('/api/board/materials/import', requireAdmin, wrap(async (req, res) => {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    let st; try { st = cleanBundle(req.body); } catch (e) { return res.status(400).json({ success: false, message: e.message }); }
    const r = await store.importStudent(req.user.userId, st);
    if (!r) return res.status(404).json({ success: false, message: `${st.name}: 내 보드에 없는 학생입니다` });
    res.json({ success: true, ...r });
  }));
  app.get('/api/board/students/:id/materials', requireAuth, wrap(async (req, res) => {
    const id = num(req.params.id);
    if (id == null || !(await canEditStudent(req, id))) return deny(res);
    res.json({ success: true, categories: MATERIAL_CATEGORIES, items: await store.list(id) });
  }));
  app.get('/api/board/materials/:id', requireAuth, wrap(async (req, res) => {
    const item = await own(req, res); if (item) res.json({ success: true, item });
  }));
  app.patch('/api/board/materials/:id', requireAuth, wrap(async (req, res) => {
    const item = await own(req, res); if (!item) return;
    let f; try { f = cleanMaterial(req.body); } catch (e) { return res.status(400).json({ success: false, message: e.message }); }
    res.json({ success: true, item: await store.update(item.id, f) });
  }));
  app.delete('/api/board/materials/:id', requireAuth, wrap(async (req, res) => {
    const item = await own(req, res); if (!item) return;
    await store.remove(item.id); res.json({ success: true });
  }));
}
