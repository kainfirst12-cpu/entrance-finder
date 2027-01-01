// services/db.js — Postgres 기반 사용자 코드 / 세션 / 사용량 추적
// DATABASE_URL 이 없으면 자동으로 비활성화되며, 이 경우 로그인은 환경변수 코드(ADMIN_CODE/APP_PASSWORD)로만 동작한다.
import pg from 'pg';
import crypto from 'crypto';
import { NEWS_SCHEMA } from './newsStore.js';
import { MATERIAL_SCHEMA } from './materialStore.js';
import { WINTER_SCHEMA } from './winterConsult.js';
import { WINTER_WEEKS_SCHEMA } from './winterWeeks.js';
import { CARE_SCHEMA } from './careBoard.js';

const { Pool } = pg;

let pool = null;
let ready = false;
let vectorReady = false;

export function dbEnabled() {
  return ready && !!pool;
}

// pgvector(documents 테이블) 사용 가능 여부
export function vectorEnabled() {
  return ready && vectorReady;
}

export function getPool() {
  return pool;
}

// ── 초기화 (부팅 시 + 실패하면 저절로 다시) ─────────────────
// 🔴 2026-09-27 사고: Supabase 를 재시작(컴퓨트 업그레이드)하자 DB 가 연결을 강제로 끊었고
//    ("terminating connection due to administrator command"), 풀의 'error' 를 아무도 안 받아
//    **서버 프로세스가 통째로 죽었다.** Railway 가 곧바로 다시 띄웠지만 그때 DB 는 아직 꺼져 있어
//    초기화가 econnrefused 로 실패했고, 예전 코드는 부팅 때 **한 번만** 시도했으므로 DB 가 돌아온
//    뒤에도 계속 'DB 미연결'(코드 발급·사용량 추적·지식베이스 꺼짐)로 남았다.
//    ⇒ ① 풀 'error' 를 받아 죽지 않게 ② 실패하면 간격을 늘려 가며 다시 붙는다.
let retryTimer = null;
let retryDelay = 15_000;
const RETRY_MAX = 5 * 60_000;
const readyListeners = [];
/** DB 가 (뒤늦게라도) 준비되면 부를 일 — 부팅 때 DB 가 없어 건너뛴 준비 작업을 여기서 다시 한다. */
export function onDbReady(fn) { readyListeners.push(fn); }

function scheduleRetry() {
  if (retryTimer) return;
  console.warn(`[DB] ${Math.round(retryDelay / 1000)}초 뒤 다시 연결을 시도합니다`);
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
    await initDb();
    if (ready) {
      console.log('[DB] 다시 연결됨 — 미뤄 둔 준비 작업을 실행합니다');
      for (const fn of readyListeners) { try { await fn(); } catch (e) { console.warn('[DB] 준비 작업 실패:', e.message); } }
    }
  }, retryDelay);
  // 재시도 타이머가 프로세스 종료를 붙잡지 않게
  retryTimer.unref?.();
}

export async function initDb() {
  if (!process.env.DATABASE_URL) {
    console.warn('[DB] DATABASE_URL 없음 — 코드 관리/사용량 추적 비활성화 (로그인은 환경변수 코드로 동작)');
    return;
  }
  try {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      // 🔴 2026-10-20 사고: Supabase 가 10-19 17:54 재시작된 뒤 이번엔 끊김 신호(RST)가 오지 않아
      //    풀의 연결 5개가 '반쯤 열린' 채 남았다 → 'error' 도 안 나고 DB 쓰는 요청이 전부 무한 대기
      //    (화면엔 Failed to fetch, 관리자 대시보드 0건). 시간제한이 하나도 없었던 게 원인.
      //    ⇒ 연결·쿼리에 시간제한을 두면 죽은 연결은 오류로 끝나고 pool.query 가 그 연결을 버린 뒤 새로 붙는다.
      connectionTimeoutMillis: 15_000,
      query_timeout: 120_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
    // 쉬고 있던 연결이 DB 쪽에서 끊기면(재시작·점검) 풀이 'error' 를 낸다 — 받지 않으면 프로세스가 죽는다.
    // 끊긴 연결은 풀이 버리고 다음 요청 때 새로 연결하므로 기록만 남기면 된다.
    pool.on('error', (err) => console.warn('[DB] 유휴 연결이 끊김(다음 요청에 새로 연결):', err.message));

    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_users (
        id         SERIAL PRIMARY KEY,
        code       TEXT UNIQUE NOT NULL,
        name       TEXT NOT NULL DEFAULT '',
        role       TEXT NOT NULL DEFAULT 'user',
        active     BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    // 학원 코드별 공개 메뉴 — NULL = 전부 공개, ["form","chat",…] = 그 메뉴만(관리자 대시보드에서 정한다)
    await pool.query(`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS menus JSONB DEFAULT NULL;`);
    // 학원별 나만의 패파(academy-video) 연동 열쇠 — 학원마다 자기 나만의 패파에서 발급한 것을 설정 화면에서 등록한다
    await pool.query(`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS papa_key TEXT DEFAULT NULL, ADD COLUMN IF NOT EXISTS papa_academy TEXT DEFAULT NULL;`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        id           SERIAL PRIMARY KEY,
        user_id      INTEGER REFERENCES app_users(id) ON DELETE CASCADE,
        jti          TEXT UNIQUE NOT NULL,
        ip           TEXT,
        user_agent   TEXT,
        geo          TEXT,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS events (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER REFERENCES app_users(id) ON DELETE SET NULL,
        type       TEXT NOT NULL,
        detail     TEXT,
        ip         TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_sessions_lastseen ON sessions(last_seen_at);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_events_user ON events(user_id, created_at);`);

    // 학생 관리 보드 (ef_ 접두어 — 같은 Supabase의 다른 앱 표와 충돌 방지)
    // 관리자 스위치 한 벌 — 화면에서 켜고 끄는 설정을 담는다(예: autoArchive = 학원 해설 자동 사본)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_settings (
        key        TEXT PRIMARY KEY,
        value      JSONB NOT NULL DEFAULT '{}'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_students (
        id          SERIAL PRIMARY KEY,
        owner_id    INTEGER REFERENCES app_users(id) ON DELETE CASCADE,
        name        TEXT NOT NULL,
        school      TEXT DEFAULT '',
        grade       TEXT DEFAULT '',
        major       TEXT DEFAULT '',
        target_univ TEXT DEFAULT '',
        status      TEXT NOT NULL DEFAULT '신규',
        position    INTEGER NOT NULL DEFAULT 0,
        notes       TEXT DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_grades (
        id         SERIAL PRIMARY KEY,
        student_id INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        term       TEXT NOT NULL,
        gpa        NUMERIC,
        note       TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_records (
        id         SERIAL PRIMARY KEY,
        student_id INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        type       TEXT,
        title      TEXT,
        detail     TEXT DEFAULT '',
        content    TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE ef_records ADD COLUMN IF NOT EXISTS content TEXT DEFAULT '';`);
    // 학생별 첨부파일 (생기부/수행평가 결과물 등) — bytea 보관
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_files (
        id         SERIAL PRIMARY KEY,
        student_id INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        name       TEXT NOT NULL,
        mime       TEXT,
        size       INTEGER,
        kind       TEXT DEFAULT '',
        data       BYTEA,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    // 입결 콘솔 배치 기록 — 학생 × (대학·학과·전형) 판정 스냅샷
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_placements (
        id         SERIAL PRIMARY KEY,
        student_id INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        unv_cd     TEXT NOT NULL,
        univ_name  TEXT NOT NULL,
        region     TEXT DEFAULT '',
        dept       TEXT NOT NULL,
        track      TEXT NOT NULL,
        type_name  TEXT DEFAULT '',
        base_year  TEXT DEFAULT '',
        grade      NUMERIC,
        verdict    TEXT DEFAULT '',
        snapshot   JSONB DEFAULT '{}'::jsonb,
        memo       TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_placements_student ON ef_placements(student_id);`);
    // 정시 가이드 — 학생별 시험 성적(수능·모의고사). scores = 정시 가이드 입력칸 값 그대로(표준점수·원점수·백분위·등급)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_exam_scores (
        id         SERIAL PRIMARY KEY,
        student_id INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        exam       TEXT NOT NULL,
        scores     JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (student_id, exam)
      );
    `);
    // 정시 가이드 — 학생별 정시 지원 후보(합격 판정·전문대 찾기에서 «담기») + 추천 정리 글. 학생당 한 줄
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_jeongsi_picks (
        student_id INTEGER PRIMARY KEY REFERENCES ef_students(id) ON DELETE CASCADE,
        exam       TEXT NOT NULL DEFAULT '',
        items      JSONB NOT NULL DEFAULT '[]'::jsonb,
        reco       TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    // 학생 공개본 — 선생님이 «학생에게 공개»를 누른 순간의 정리 글 사본(자동 저장되는 작업본과 따로 둔다)
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS shared_reco TEXT NOT NULL DEFAULT '';`);
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS shared_exam TEXT NOT NULL DEFAULT '';`);
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS shared_brand JSONB;`);
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS shared_at TIMESTAMPTZ;`);
    // 학생 확인 — 공개본을 학생이 처음·마지막으로 본 때와 횟수(다시 공개하면 0부터)
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS seen_first_at TIMESTAMPTZ;`);
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS seen_last_at TIMESTAMPTZ;`);
    await pool.query(`ALTER TABLE ef_jeongsi_picks ADD COLUMN IF NOT EXISTS seen_count INTEGER NOT NULL DEFAULT 0;`);
    // 수행평가 아카이브 — 업로드 자료의 AI 정리본을 분야·주제·학교별로 보관
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_suhaeng (
        id           SERIAL PRIMARY KEY,
        owner_id     INTEGER REFERENCES app_users(id) ON DELETE CASCADE,
        title        TEXT NOT NULL,
        school       TEXT DEFAULT '',
        subject      TEXT DEFAULT '',
        topic        TEXT DEFAULT '',
        grade        TEXT DEFAULT '',
        kind         TEXT DEFAULT '',
        content      TEXT DEFAULT '',
        source_name  TEXT DEFAULT '',
        student_name TEXT DEFAULT '',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_suhaeng_owner ON ef_suhaeng(owner_id);`);
    // 면접 전략 — 학생부 + 지원 카드(대학·학과·전형)로 만든 대학별 면접 문항·예시 답안 리포트
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_interviews (
        id           SERIAL PRIMARY KEY,
        owner_id     INTEGER REFERENCES app_users(id) ON DELETE CASCADE,
        student_id   INTEGER REFERENCES ef_students(id) ON DELETE SET NULL,
        student_name TEXT DEFAULT '',
        title        TEXT NOT NULL,
        cards        JSONB DEFAULT '[]'::jsonb,
        data         JSONB DEFAULT '{}'::jsonb,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_interviews_owner ON ef_interviews(owner_id);`);
    // 면접 연습 — 선생님이 공개(practice_open)한 리포트의 문항을 학생이 학생 페이지에서 실전처럼 연습한다
    await pool.query(`ALTER TABLE ef_interviews ADD COLUMN IF NOT EXISTS practice_open BOOLEAN NOT NULL DEFAULT false;`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_interviews_student ON ef_interviews(student_id);`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_interview_practice (
        id              SERIAL PRIMARY KEY,
        student_id      INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        interview_id    INTEGER REFERENCES ef_interviews(id) ON DELETE SET NULL,
        card_index      INTEGER,
        q_index         INTEGER,
        card_label      TEXT DEFAULT '',
        question        TEXT NOT NULL,
        answer          TEXT DEFAULT '',
        input_mode      TEXT DEFAULT 'text',
        prep_sec        INTEGER,
        limit_sec       INTEGER,
        duration_sec    INTEGER,
        analysis        JSONB DEFAULT '{}'::jsonb,
        follow_up       TEXT DEFAULT '',
        follow_answer   TEXT DEFAULT '',
        retry           BOOLEAN NOT NULL DEFAULT false,
        teacher_comment TEXT DEFAULT '',
        commented_at    TIMESTAMPTZ,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    // 공식 기출 은행 문항으로 연습한 기록은 리포트 대신 문항 id 를 남긴다
    await pool.query(`ALTER TABLE ef_interview_practice ADD COLUMN IF NOT EXISTS bank_id TEXT;`);
    // AI 첨삭 — 선생님만 본다(학생에게는 선생님이 코멘트로 옮긴 것만 보인다)
    await pool.query(`ALTER TABLE ef_interview_practice ADD COLUMN IF NOT EXISTS ai_review JSONB;`);
    await pool.query(`ALTER TABLE ef_interview_practice ADD COLUMN IF NOT EXISTS ai_reviewed_at TIMESTAMPTZ;`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_interview_practice_student ON ef_interview_practice(student_id, created_at DESC);`);
    // 생기부 로드맵 — 컨설팅 로드맵 문서를 학생이 체크할 실행 항목으로 보관
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_roadmaps (
        id          SERIAL PRIMARY KEY,
        student_id  INTEGER REFERENCES ef_students(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        summary     TEXT DEFAULT '',
        body        TEXT DEFAULT '',
        source_name TEXT DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE ef_roadmaps ADD COLUMN IF NOT EXISTS body TEXT DEFAULT '';`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_roadmap_items (
        id         SERIAL PRIMARY KEY,
        roadmap_id INTEGER REFERENCES ef_roadmaps(id) ON DELETE CASCADE,
        section    TEXT DEFAULT '기타',
        subject    TEXT DEFAULT '',
        period     TEXT DEFAULT '',
        priority   TEXT DEFAULT '',
        title      TEXT NOT NULL,
        detail     TEXT DEFAULT '',
        note       TEXT DEFAULT '',
        done       BOOLEAN NOT NULL DEFAULT false,
        done_at    TIMESTAMPTZ,
        position   INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_roadmaps_student ON ef_roadmaps(student_id);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_roadmap_items_map ON ef_roadmap_items(roadmap_id);`);

    await pool.query(NEWS_SCHEMA); // 📰 소식란
    await pool.query(WINTER_SCHEMA); // ❄️ 겨울방학 컨설팅
    await pool.query(WINTER_WEEKS_SCHEMA); // 🗓 겨울방학 주차판
    await pool.query(CARE_SCHEMA); // 📋 비교과 관리판
    await pool.query(MATERIAL_SCHEMA); // 📚 학생 수행평가 자료함

    // 대표 내신(전 교과 환산 등급) — 분석 폼에 입력한 값을 그대로 보관한다.
    // 이게 없으면 입결 콘솔이 분석 본문에서 등급을 정규식으로 추정하다가 엉뚱한 숫자를 집는다.
    await pool.query(`ALTER TABLE ef_students ADD COLUMN IF NOT EXISTS gpa NUMERIC;`);

    // 학생 셀프 열람 코드 (코드만으로 본인 배정 내용 조회)
    await pool.query(`ALTER TABLE ef_students ADD COLUMN IF NOT EXISTS student_code TEXT;`);
    // 코드를 학생에게 보낸 날(선생님이 누름)과 학생이 마지막으로 들어온 때
    await pool.query(`ALTER TABLE ef_students ADD COLUMN IF NOT EXISTS code_sent_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS code_seen_at TIMESTAMPTZ;`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ef_students_code ON ef_students(student_code) WHERE student_code IS NOT NULL;`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_students_owner ON ef_students(owner_id);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_grades_student ON ef_grades(student_id);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_records_student ON ef_records(student_id);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_files_student ON ef_files(student_id);`);

    // 대학 입결 (어디가 등 공식 자료 업로드)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_admissions (
        id             SERIAL PRIMARY KEY,
        year           INTEGER,
        univ_type      TEXT,
        track          TEXT,
        univ           TEXT,
        dept           TEXT,
        admission_type TEXT,
        raw            JSONB DEFAULT '{}'::jsonb,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_adm_univ ON ef_admissions(univ);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_adm_dept ON ef_admissions(dept);`);

    // ── 실시간 경쟁률 (수시 원서접수 기간) ──────────────────
    // 대학 한 줄 = 어디서 읽고 언제 닫는지. 마감 '시각'까지 담는다 — 경쟁률은 마감 직전에
    // 폭발하는데 마감이 17시인 대학과 23시인 대학을 같은 시각으로 비교하면 뜻이 없다.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_ratio_univ (
        univ        TEXT PRIMARY KEY,
        region      TEXT DEFAULT '',
        kind        TEXT DEFAULT '',          -- uway | jinhak | own
        ratio_url   TEXT DEFAULT '',
        apply_url   TEXT DEFAULT '',
        period_start DATE,
        period_end   DATE,
        opens_at    TIMESTAMPTZ,
        closes_at   TIMESTAMPTZ,
        home_url    TEXT DEFAULT '',
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    // 모집단위별 관측점. **값이 바뀐 순간만** 넣는다 — 매 시각 33,000줄을 그대로 쌓으면
    // 닷새 만에 400만 줄이 된다. 바뀔 때만 넣으면 접수 초반엔 거의 안 늘고, 마감 직전
    // 급증하는 구간만 촘촘해진다(그 구간이 정확히 우리가 보고 싶은 곳이다).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_ratio_point (
        id          BIGSERIAL PRIMARY KEY,
        univ        TEXT NOT NULL,
        jeonhyeong  TEXT DEFAULT '',
        campus      TEXT DEFAULT '',
        unit        TEXT NOT NULL,
        capacity    INTEGER,
        applicants  INTEGER,
        ratio       NUMERIC,
        captured_at TIMESTAMPTZ NOT NULL
      );
    `);
    // 이미 만들어진 표에도 뒤늦게 넣은 칸을 더한다(옛 배포에서 만들어진 표 호환).
    await pool.query(`ALTER TABLE ef_ratio_univ ADD COLUMN IF NOT EXISTS home_url TEXT DEFAULT '';`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_ratio_point_key ON ef_ratio_point(univ, jeonhyeong, unit, captured_at DESC);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ef_ratio_point_time ON ef_ratio_point(captured_at DESC);`);
    // 한 바퀴 돌 때마다 남기는 기록 — 몇 곳이 되고 몇 곳이 실패했는지 나중에 따질 수 있어야 한다.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ef_ratio_run (
        id          SERIAL PRIMARY KEY,
        started_at  TIMESTAMPTZ NOT NULL,
        finished_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ok_count    INTEGER DEFAULT 0,
        fail_count  INTEGER DEFAULT 0,
        point_count INTEGER DEFAULT 0,
        note        TEXT DEFAULT ''
      );
    `);

    ready = true;
    console.log('[DB] Postgres 연결 및 인증/보드 스키마 준비 완료');

    // ── pgvector 지식베이스 스키마 (Supabase) ──
    // 실패해도(확장 미설치 등) 인증 기능은 계속 동작하도록 분리
    try {
      await pool.query(`CREATE EXTENSION IF NOT EXISTS vector;`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS documents (
          id         SERIAL PRIMARY KEY,
          type       TEXT NOT NULL,
          title      TEXT,
          content    TEXT NOT NULL,
          embedding  vector(1536),
          metadata   JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(type);`);
      // HNSW 코사인 인덱스 (대량 검색 가속). 실패 시 무시(소량이면 인덱스 없이도 동작)
      try {
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_documents_embedding ON documents USING hnsw (embedding vector_cosine_ops);`);
      } catch (ie) {
        console.warn('[DB] HNSW 인덱스 생성 건너뜀:', ie.message);
      }
      vectorReady = true;
      console.log('[DB] pgvector(documents) 스키마 준비 완료');
    } catch (ve) {
      console.warn('[DB] pgvector 비활성 — 지식베이스 검색은 Drive 폴백 사용:', ve.message);
    }
  } catch (e) {
    console.error('[DB] 초기화 실패 — 추적 기능 비활성화로 계속 진행:', e.message);
    const dead = pool;
    pool = null;
    ready = false;
    if (dead) dead.end().catch(() => {});
    scheduleRetry();
    return;
  }
  retryDelay = 15_000;
}

// ── 코드 생성 ────────────────────────────────────────
export function generateCode(len = 8) {
  // 혼동 쉬운 문자(0,O,1,I,l) 제외
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

// 관리자 본인 보드용 app_users 행 보장 (코드 '__admin__', role admin → 선생님 목록엔 안 뜸)
export async function ensureAdminUser() {
  if (!dbEnabled()) return null;
  try {
    const { rows } = await pool.query(
      `INSERT INTO app_users (code, name, role) VALUES ('__admin__', '관리자', 'admin')
       ON CONFLICT (code) DO UPDATE SET name = '관리자' RETURNING id`
    );
    return rows[0].id;
  } catch (e) {
    console.warn('[DB] ensureAdminUser 실패:', e.message);
    return null;
  }
}

// ── 관리자 스위치(ef_settings) ────────────────────────
export async function getSetting(key, fallback = null) {
  if (!dbEnabled()) return fallback;
  try {
    const { rows } = await pool.query(`SELECT value FROM ef_settings WHERE key = $1`, [key]);
    return rows[0] ? rows[0].value : fallback;
  } catch { return fallback; }
}
export async function setSetting(key, value) {
  if (!dbEnabled()) return null;
  const { rows } = await pool.query(
    `INSERT INTO ef_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now() RETURNING value`,
    [key, JSON.stringify(value)]);
  return rows[0]?.value ?? null;
}
/** 관리자(패스파인더) 소유자 id — 학원 자료의 사본을 누구 앞으로 둘지 정할 때 쓴다 */
export async function adminOwnerId() {
  if (!dbEnabled()) return null;
  try {
    const { rows } = await pool.query(`SELECT id FROM app_users WHERE role = 'admin' ORDER BY id LIMIT 1`);
    return rows[0]?.id ?? null;
  } catch { return null; }
}

// ── 사용자 코드 CRUD ──────────────────────────────────
export async function findActiveUserByCode(code) {
  if (!dbEnabled() || !code) return null;
  const { rows } = await pool.query(
    `SELECT id, code, name, role, active, menus FROM app_users WHERE code = $1 AND active = true AND role = 'user' LIMIT 1`,
    [code]
  );
  return rows[0] || null;
}

export async function createUserCode(name) {
  if (!dbEnabled()) throw new Error('DB 비활성화 상태입니다');
  // 코드 중복 방지 재시도
  for (let i = 0; i < 5; i++) {
    const code = generateCode(8);
    try {
      const { rows } = await pool.query(
        `INSERT INTO app_users (code, name, role) VALUES ($1, $2, 'user') RETURNING id, code, name, role, active, created_at`,
        [code, name || '']
      );
      return rows[0];
    } catch (e) {
      if (e.code === '23505') continue; // unique 충돌 → 재생성
      throw e;
    }
  }
  throw new Error('코드 생성 실패 (중복)');
}

export async function setUserActive(id, active) {
  if (!dbEnabled()) throw new Error('DB 비활성화 상태입니다');
  await pool.query(`UPDATE app_users SET active = $2 WHERE id = $1`, [id, !!active]);
}

export async function setUserMenus(id, menus) {
  if (!dbEnabled()) throw new Error('DB 비활성화 상태입니다');
  // null = 전부 공개. 배열이면 문자열만 남긴다.
  const val = Array.isArray(menus) ? JSON.stringify(menus.filter((m) => typeof m === 'string').slice(0, 50)) : null;
  await pool.query(`UPDATE app_users SET menus = $2::jsonb WHERE id = $1`, [id, val]);
}

export async function getUserMenus(id) {
  if (!dbEnabled() || !id) return null;
  const { rows } = await pool.query(`SELECT menus FROM app_users WHERE id = $1`, [id]);
  return rows[0]?.menus ?? null;
}

export async function getPapaKey(userId) {
  if (!dbEnabled() || !userId) return null;
  const { rows } = await pool.query(`SELECT papa_key, papa_academy FROM app_users WHERE id = $1`, [userId]);
  return rows[0] || null;
}
export async function setPapaKey(userId, key, academy) {
  if (!dbEnabled()) throw new Error('DB 비활성화 상태입니다');
  await pool.query(`UPDATE app_users SET papa_key = $2, papa_academy = $3 WHERE id = $1`, [userId, key || null, academy || null]);
}

export async function deleteUser(id) {
  if (!dbEnabled()) throw new Error('DB 비활성화 상태입니다');
  await pool.query(`DELETE FROM app_users WHERE id = $1`, [id]);
}

// 사용자 목록 + 사용량 통계 (분석 횟수, 마지막 접속, 현재 접속 여부)
export async function listUsersWithStats() {
  if (!dbEnabled()) return [];
  const { rows } = await pool.query(`
    SELECT
      u.id, u.code, u.name, u.role, u.active, u.created_at, u.menus,
      COALESCE(a.analyze_count, 0)  AS analyze_count,
      COALESCE(e.event_count, 0)    AS event_count,
      s.last_seen_at,
      (s.last_seen_at > now() - interval '3 minutes') AS online
    FROM app_users u
    LEFT JOIN (
      SELECT user_id, COUNT(*) AS analyze_count FROM events WHERE type = 'analyze' GROUP BY user_id
    ) a ON a.user_id = u.id
    LEFT JOIN (
      SELECT user_id, COUNT(*) AS event_count FROM events GROUP BY user_id
    ) e ON e.user_id = u.id
    LEFT JOIN (
      SELECT DISTINCT ON (user_id) user_id, last_seen_at FROM sessions ORDER BY user_id, last_seen_at DESC
    ) s ON s.user_id = u.id
    ORDER BY u.created_at DESC
  `);
  return rows;
}

// 현재 접속 중인 사용자 (최근 3분 내 하트비트)
export async function listActiveSessions() {
  if (!dbEnabled()) return [];
  const { rows } = await pool.query(`
    SELECT
      s.id, s.ip, s.geo, s.user_agent, s.created_at, s.last_seen_at,
      u.name, u.code,
      EXTRACT(EPOCH FROM (s.last_seen_at - s.created_at))::int AS duration_sec
    FROM sessions s
    JOIN app_users u ON u.id = s.user_id
    WHERE s.last_seen_at > now() - interval '3 minutes'
    ORDER BY s.last_seen_at DESC
  `);
  return rows;
}

// 최근 접속/사용 로그
export async function listRecentLogs(limit = 100) {
  if (!dbEnabled()) return [];
  const { rows } = await pool.query(`
    SELECT e.id, e.type, e.detail, e.ip, e.created_at, u.name, u.code
    FROM events e
    LEFT JOIN app_users u ON u.id = e.user_id
    ORDER BY e.created_at DESC
    LIMIT $1
  `, [Math.min(limit, 500)]);
  return rows;
}

// ── 세션 / 이벤트 기록 ────────────────────────────────
export async function createSession({ userId, jti, ip, userAgent, geo }) {
  if (!dbEnabled() || !userId) return;
  try {
    await pool.query(
      `INSERT INTO sessions (user_id, jti, ip, user_agent, geo) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (jti) DO UPDATE SET last_seen_at = now()`,
      [userId, jti, ip || null, (userAgent || '').slice(0, 300), geo || null]
    );
  } catch (e) {
    console.warn('[DB] createSession 실패:', e.message);
  }
}

export async function touchSession(jti) {
  if (!dbEnabled() || !jti) return;
  try {
    await pool.query(`UPDATE sessions SET last_seen_at = now() WHERE jti = $1`, [jti]);
  } catch (e) {
    console.warn('[DB] touchSession 실패:', e.message);
  }
}

export async function logEvent({ userId, type, detail, ip }) {
  if (!dbEnabled()) return;
  try {
    await pool.query(
      `INSERT INTO events (user_id, type, detail, ip) VALUES ($1,$2,$3,$4)`,
      [userId || null, type, (detail || '').slice(0, 500), ip || null]
    );
  } catch (e) {
    console.warn('[DB] logEvent 실패:', e.message);
  }
}

// ── IP 위치 조회 (ip-api.com 무료, 키 불필요) ──────────
export async function lookupGeo(ip) {
  if (!ip) return null;
  // 사설/로컬 IP는 스킵
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|::1|localhost)/.test(ip)) {
    return '로컬/사설망';
  }
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city&lang=ko`,
      { signal: controller.signal }
    );
    clearTimeout(t);
    const data = await res.json();
    if (data.status === 'success') {
      return [data.country, data.regionName, data.city].filter(Boolean).join(' ') || null;
    }
  } catch (e) {
    console.warn('[DB] geo 조회 실패:', e.message);
  }
  return null;
}
