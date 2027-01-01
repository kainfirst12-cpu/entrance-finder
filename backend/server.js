import express from 'express';
import cors from 'cors';
import multer from 'multer';
import 'dotenv/config';
import { loadKnowledgeBase, loadStudentFiles, loadAllKnowledgeDocs, htmlToText } from './services/driveService.js';
import { loadKnowledgeBaseRAG, ragAvailable } from './services/ragService.js';
import { refreshKbCount, countByType, clearKnowledge, ingestDocuments, KB_TYPES } from './services/vectorStore.js';
import {
  BOARD_COLUMNS, listStudents, getStudentOwner, createStudent, updateStudent, deleteStudent,
  addGrade, deleteGrade, addRecord, updateRecord, deleteRecord, listTeachers, getGradeOwner, getRecordOwner,
  upsertStudentByName, addFile, getFile, deleteFile, getFileStudentOwner,
  listPlacements, addPlacement, deletePlacement, getPlacementOwner,
  listExamScores, saveExamScores, deleteExamScores, getExamScoresOwner,
  getJeongsiPicks, saveJeongsiPicks, shareJeongsiReco, getSharedJeongsiReco, markJeongsiRecoSeen,
  listSuhaeng, getSuhaeng, createSuhaeng, deleteSuhaeng, getSuhaengOwner,
  setStudentCode, markCodeSeen, getStudentByCode, getStudentDossier,
  getStudentIdByCode, countStudentUploads, deleteStudentUpload,
} from './services/boardStore.js';
import { registerNewsRoutes } from './services/newsStore.js';
import { makeMaterialStore, registerMaterialRoutes } from './services/materialStore.js';
import { registerWinterRoutes } from './services/winterConsult.js';
import { registerWinterWeekRoutes } from './services/winterWeeks.js';
import { registerCareRoutes } from './services/careBoard.js';
import { searchEntries as searchIpgyeolEntries, univLabel as ipgUnivLabel, REGIONS as IPG_REGIONS, TRACKS as IPG_TRACKS } from './services/ipgyeolSearch.js';
import { fieldOf } from './services/deptField.js';
import { attachSkypassNotes, hasScaleWarning, skypassLoaded } from './services/skypassNotes.js';
import { runAgentLoop, lookupAdmissionGuide } from './services/consultAgent.js';
import { listInterviews, getInterview, createInterview, deleteInterview, getInterviewOwner, univFacts } from './services/interviewStore.js';
import {
  listOpenPracticeSets, isOpenInterviewOf, countPracticeToday, addPractice, listPractice, getPracticeStudentId,
  updatePractice, deletePractice, listStudentInterviews, setPracticeOpen, linkInterviewToStudent,
  getPractice, setPracticeAiReview, forStudent,
} from './services/interviewPracticeStore.js';
import { searchBank, bankUnivs, bankStats, bankForCard, bankPromptBlock, getBankItem, bankReview } from './services/interviewBank.js';
import { PRACTICE_REVIEW_SYSTEM, questionInfo, reviewUserMsg } from './services/practiceReview.js';
import { runAssistantStep } from './services/assistantAgent.js';
import {
  listRoadmaps, getRoadmap, createRoadmap, updateRoadmap, deleteRoadmap,
  addItem as addRoadmapItem, updateItem as updateRoadmapItem, deleteItem as deleteRoadmapItem,
  getRoadmapOwner, getItemOwner as getRoadmapItemOwner,
  getRoadmapStudentId, getItemStudentId as getRoadmapItemStudentId,
} from './services/roadmapStore.js';
import { naverSchoolId, loadNaverOfferings } from './services/naverSchool.js';
import { parseSheet, ingestRows, searchAdmissions, admissionStats, clearAdmissions } from './services/admissionStore.js';
import { runFullAnalysis } from './services/claudeService.js';
import { placementJudgeRules, caseMatchGuide } from './services/reportUtils.js';
import { reviewOnce, buildConsensus, applyFixes, VERIFY_KINDS } from './services/crossVerify.js';
import { generateAnalysisPDF, generateRoadmapPDF, generateMarkdownPDF, normalizeBrand } from './services/pdfService.js';
// 학원 브랜드(설정 → 브랜드, 브라우저에만 저장) — POST 는 body.brand(로고 포함), GET 은 x-brand 헤더(base64 JSON, 로고 없음).
// 없으면 normalizeBrand 가 패스파인더 기본값을 준다.
function brandFrom(req) {
  if (req.body && typeof req.body.brand === 'object' && req.body.brand) return normalizeBrand(req.body.brand);
  const h = req.headers['x-brand'];
  if (typeof h === 'string' && h.length < 4000) { try { return normalizeBrand(JSON.parse(Buffer.from(h, 'base64').toString('utf8'))); } catch { /* 망가진 헤더는 기본값 */ } }
  return normalizeBrand(null);
}
import {
  ensureSchoolReportTable, listSchoolReports, getSchoolReport, getSchoolReportOwner,
  createSchoolReport, updateSchoolReport, deleteSchoolReport, appendSchoolReportSent,
  listForCuration, setReviewStatus, findRep, repBriefForSchool,
} from './services/schoolReportStore.js';
import { ensureSeminarTable, listSeminarDecks, getSeminarDeck, createSeminarDeck, updateSeminarDeck, deleteSeminarDeck } from './services/seminarStore.js';
import { ensureSeminarCommonTable, listCommon, getCommon, getPublishedCommon, createCommonFrom, saveCommon, appendCommonUpdate, publishCommon, deleteCommon, applyCommonProposals } from './services/seminarCommonStore.js';
import { ensureSeminarAcademyTables, getAcademy, saveAcademy, createShare, listShares, readShare, deleteShare } from './services/seminarAcademyStore.js';
import { pathfinderAcademySeed, blankAcademySeed } from './services/seminarAcademySeed.js';
import { buildReportData } from './services/schoolReportData.js';
import { listLibrary, libraryOwners, getLibraryItem, updateLibraryItem, deleteLibraryItem, BODY_EDITABLE, LIBRARY_KINDS, KIND_LABEL } from './services/libraryStore.js';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import {
  initDb, onDbReady, dbEnabled, vectorEnabled, ensureAdminUser,
  findActiveUserByCode, createUserCode, setUserActive, deleteUser, setUserMenus, getUserMenus, getPapaKey, setPapaKey,
  listUsersWithStats, listActiveSessions, listRecentLogs,
  createSession, touchSession, logEvent, lookupGeo,
  getSetting, setSetting, adminOwnerId,
  getPool,
} from './services/db.js';
import { startRatioCron, runInBackground as ratioRunInBackground, refreshSources as ratioRefreshSources, ratioStatus, selfCheck as ratioSelfCheck, upcomingDeadlines } from './services/ratioCron.js';
import { listUnivs as ratioListUnivs, currentOf as ratioCurrentOf, seriesOf as ratioSeriesOf } from './services/ratioStore.js';
import Anthropic from '@anthropic-ai/sdk';
import { runFullAnalysisGemini, testGeminiConnection } from './services/geminiService.js';
import { runFullAnalysisGPT, testGPTConnection } from './services/gptService.js';
import { searchAdmissionCases } from './services/searchService.js';
import { execSync, execFileSync } from 'child_process';
import { writeFileSync, readFileSync, mkdirSync, readdirSync, unlinkSync, rmdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { tmpdir } from 'os';
import { loadJeongsiGuide } from './services/jeongsiGuide.js';
import { loadJeongsiIpgyeol } from './services/jeongsiIpgyeol.js';

// 비밀번호는 사용자 입력이라 셸에 문자열로 붙이면 명령 주입이 된다.
// poppler 계열은 전부 execFileSync(인자 배열)로 호출해 셸을 아예 거치지 않는다.
const upwArgs = (password) => (password ? ['-upw', String(password)] : []);

// PDF 총 페이지 수 + 암호화 여부. 정부24 생기부는 기본이 비밀번호 보호라
// 이걸 구분하지 않으면 "빈 PDF"로 처리돼 근거 없는 리포트가 나간다.
function inspectPdf(pdfBuffer, password = '') {
  const tmpPdf = join(tmpdir(), `pginfo-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
  try {
    writeFileSync(tmpPdf, pdfBuffer);
    try {
      const out = execFileSync('pdfinfo', [...upwArgs(password), tmpPdf], { timeout: 10000 }).toString();
      const m = /^Pages:\s+(\d+)/m.exec(out);
      const enc = /^Encrypted:\s+yes/mi.test(out);
      return { pages: m ? Number(m[1]) : 0, encrypted: enc, needsPassword: false };
    } catch (e) {
      const msg = String(e.stderr || e.message || '');
      // 비번이 없거나 틀리면 poppler가 'Incorrect password'를 낸다.
      if (/password/i.test(msg)) return { pages: 0, encrypted: true, needsPassword: true };
      return { pages: 0, encrypted: false, needsPassword: false };
    }
  } catch {
    return { pages: 0, encrypted: false, needsPassword: false };
  } finally {
    try { unlinkSync(tmpPdf); } catch {}
  }
}

// 기존 호출부 호환용
function getPdfPageCount(pdfBuffer, password = '') {
  return inspectPdf(pdfBuffer, password).pages;
}

// 스캔 생기부는 20~30페이지가 기본이다. 상한을 낮게 잡으면 뒷학년(2·3학년 교과 성적표·세특)이
// 통째로 잘려 AI가 "1학년 내신"을 최종 내신으로, 뒷학년 이수과목을 "미이수"로 단정한다.
// 이미지 1장당 토큰 비용이 있으므로 무한정 늘리지는 않되, 생기부 전체는 반드시 덮는다.
const PDF_IMAGE_PAGE_CAP = 40;

// 텍스트 생기부도 마찬가지다. 3개 학년 세특이 다 붙은 생기부는 5~6만자가 예사라
// 3만자에서 끊으면 딱 2학년 초입에서 잘린다. 컨텍스트가 감당하는 선까지 올린다.
const PDF_TEXT_CHAR_CAP = 120000;

// ── PDF → 이미지 변환 (poppler pdftoppm 사용) ──────────
// PNG 200DPI는 장당 3~5MB라 페이지가 늘면 요청이 터진다. JPEG 150DPI로 낮춰
// 화질(표의 숫자·등급 판독)은 유지하면서 전체 페이지를 담을 수 있게 한다.
async function convertPdfToImages(pdfBuffer, maxPages = 16, password = '') {
  const tmpDir = join(tmpdir(), `pdf-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(tmpDir, { recursive: true });
  const pdfPath = join(tmpDir, 'input.pdf');
  writeFileSync(pdfPath, pdfBuffer);

  try {
    // poppler가 jpeg 없이 빌드된 환경도 있어 실패하면 png로 떨어뜨린다.
    // png는 장당 용량이 커서 해상도를 함께 낮춰야 전체 페이지가 요청에 들어간다.
    let ext = /\.jpe?g$/, fmt = 'jpeg';
    try {
      execFileSync('pdftoppm', ['-jpeg', '-jpegopt', 'quality=82', '-r', '150', '-l', String(maxPages),
        ...upwArgs(password), pdfPath, join(tmpDir, 'page')], { timeout: 180000 });
    } catch (jpegErr) {
      console.warn(`[PDF→Image] jpeg 변환 실패 → png 폴백: ${jpegErr.message}`);
      readdirSync(tmpDir).filter(f => f.startsWith('page')).forEach(f => { try { unlinkSync(join(tmpDir, f)); } catch {} });
      execFileSync('pdftoppm', ['-png', '-r', '120', '-l', String(maxPages),
        ...upwArgs(password), pdfPath, join(tmpDir, 'page')], { timeout: 180000 });
      ext = /\.png$/; fmt = 'png';
    }

    const files = readdirSync(tmpDir)
      .filter(f => f.startsWith('page') && ext.test(f))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const images = files.map(f => {
      const imgBuffer = readFileSync(join(tmpDir, f));
      return imgBuffer.toString('base64');
    });

    const mb = images.reduce((s, b) => s + b.length, 0) / 1024 / 1024;
    console.log(`[PDF→Image] ${images.length}페이지 변환 완료 (${fmt}, base64 ${mb.toFixed(1)}MB)`);
    return images;
  } finally {
    try {
      readdirSync(tmpDir).forEach(f => unlinkSync(join(tmpDir, f)));
      rmdirSync(tmpDir);
    } catch {}
  }
}
// ── 범용 파일 텍스트 추출 (아카이브·수행평가 공용) ──────────
// poppler pdftotext — pdf-parse가 못 읽는 PDF(폰트 매핑 깨짐 등)의 2차 시도.
function popplerPdfText(pdfBuffer, password = '', timeout = 30000) {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const tmpPdf = join(tmpdir(), `xt-${stamp}.pdf`);
  const tmpTxt = join(tmpdir(), `xt-${stamp}.txt`);
  try {
    writeFileSync(tmpPdf, pdfBuffer);
    execFileSync('pdftotext', ['-enc', 'UTF-8', ...upwArgs(password), tmpPdf, tmpTxt], { timeout });
    return readFileSync(tmpTxt, 'utf-8');
  } catch {
    return '';
  } finally {
    try { unlinkSync(tmpPdf); } catch {}
    try { unlinkSync(tmpTxt); } catch {}
  }
}

// 추출 텍스트가 '내용이 있는' 수준인지 — 스캔 PDF는 공백·페이지번호만 나온다.
function hasRealText(text) {
  return ((text || '').match(/[가-힣A-Za-z0-9]/g) || []).length >= 80;
}

// .hwpx (한글 2014+ 개방형식) = zip 안의 XML. Contents/section*.xml에서 <hp:t> 텍스트만 모은다.
async function extractHwpxText(buffer) {
  const AdmZip = (await import('adm-zip')).default;
  const zip = new AdmZip(buffer);
  const sections = zip.getEntries()
    .filter(e => /^Contents\/section\d+\.xml$/i.test(e.entryName))
    .sort((a, b) => a.entryName.localeCompare(b.entryName, undefined, { numeric: true }));
  if (!sections.length) throw new Error('hwpx 본문(section XML)을 찾지 못했습니다');
  const decodeEntities = (s) => s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d))).replace(/&amp;/g, '&');
  const out = [];
  for (const s of sections) {
    const xml = s.getData().toString('utf-8');
    // 문단(<hp:p>) 단위로 줄을 나누고, 각 문단 안의 <hp:t> 런을 이어 붙인다.
    for (const para of xml.split(/<hp:p[ >]/).slice(1)) {
      const runs = [...para.matchAll(/<hp:t[^>]*>([\s\S]*?)<\/hp:t>/g)].map(m => decodeEntities(m[1].replace(/<[^>]+>/g, '')));
      const line = runs.join('').trim();
      if (line) out.push(line);
    }
  }
  return out.join('\n');
}

// .hwp (한글 v5 바이너리) = CFB(복합문서) 안 BodyText/Section* 스트림의 zlib 압축 레코드.
// HWPTAG_PARA_TEXT(67) 레코드에서 UTF-16LE 본문만 걷어낸다 (표·그림 등 컨트롤은 건너뜀).
async function extractHwpText(buffer) {
  const XLSX = (await import('xlsx')).default;
  const zlib = await import('zlib');
  const cfb = XLSX.CFB.read(buffer, { type: 'buffer' });
  const header = XLSX.CFB.find(cfb, 'FileHeader');
  if (!header) throw new Error('한글(HWP) 파일 헤더가 없습니다');
  const flags = Buffer.from(header.content).readUInt32LE(36);
  if (flags & 0x2) throw new Error('암호가 걸린 한글 문서입니다 — 암호를 해제하고 다시 올려주세요');
  if (flags & 0x4) throw new Error('배포용(편집제한) 한글 문서는 텍스트 추출이 불가합니다 — PDF로 저장해 올려주세요');
  const compressed = !!(flags & 0x1);
  const sections = cfb.FullPaths
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => /BodyText\/Section\d+$/.test(p))
    .sort((a, b) => a.p.localeCompare(b.p, undefined, { numeric: true }));
  if (!sections.length) throw new Error('한글 문서 본문(BodyText)을 찾지 못했습니다');
  let out = '';
  for (const { i } of sections) {
    let data = Buffer.from(cfb.FileIndex[i].content);
    if (compressed) data = zlib.inflateRawSync(data);
    let off = 0;
    while (off + 4 <= data.length) {
      const hdr = data.readUInt32LE(off); off += 4;
      const tag = hdr & 0x3FF;
      let size = (hdr >>> 20) & 0xFFF;
      if (size === 0xFFF) { size = data.readUInt32LE(off); off += 4; }
      if (tag === 67) { // HWPTAG_PARA_TEXT
        const end = Math.min(off + size, data.length);
        let i2 = off;
        while (i2 + 1 < end) {
          const c = data.readUInt16LE(i2);
          if (c >= 32) { out += String.fromCharCode(c); i2 += 2; }
          else if (c === 10 || c === 13) { out += '\n'; i2 += 2; }
          // 확장·인라인 컨트롤(그림·표·필드 등)은 자기 포함 8 WCHAR(16바이트)를 차지한다.
          else if ((c >= 1 && c <= 9) || c === 11 || c === 12 || (c >= 14 && c <= 23)) { i2 += 16; }
          else { i2 += 2; } // 0, 24~31 = 예약 문자
        }
        out += '\n';
      }
      off += size;
    }
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

// 스캔 PDF → 이미지 → AI 비전으로 본문 전사(OCR). 페이지를 나눠 여러 번 호출한다.
// 상한은 생기부 이미지 파이프라인과 동일한 40 — 23페이지 생기부가 12페이지 상한에 잘려
// 사고 났던 전례(2026-07-28)가 있어, 스캔 자료도 같은 기준으로 전체를 덮는다.
async function ocrPdfWithVision(pdfBuffer, { aiModel, submodel, apiKey, maxPages = PDF_IMAGE_PAGE_CAP }) {
  const info = inspectPdf(pdfBuffer);
  const pages = Math.min(info.pages || maxPages, maxPages);
  const images = await convertPdfToImages(pdfBuffer, pages);
  if (!images.length) throw new Error('PDF를 이미지로 변환하지 못했습니다');
  const mimeOf = (b64) => b64.startsWith('/9j/') ? 'image/jpeg' : 'image/png';
  const BATCH = 6;
  const parts = [];
  for (let i = 0; i < images.length; i += BATCH) {
    const batch = images.slice(i, i + BATCH).map(b64 => ({ mimeType: mimeOf(b64), base64: b64 }));
    const text = await callAIModel({
      aiModel, submodel, apiKey,
      systemPrompt: '당신은 문서 전사(OCR) 도우미입니다. 이미지 속 문서의 텍스트를 요약·해석 없이 그대로 옮겨 적습니다. 표는 마크다운 표로 옮깁니다. 읽을 수 없는 부분만 [판독불가]로 표시합니다.',
      userMsg: `문서 ${i + 1}~${i + batch.length}페이지입니다. 텍스트를 순서대로 그대로 옮겨 적어주세요.`,
      maxTokens: 12000,
      images: batch,
    });
    parts.push(text.trim());
  }
  const truncated = (info.pages || 0) > maxPages;
  return { text: parts.join('\n\n'), pages: images.length, totalPages: info.pages || images.length, truncated };
}

const app = express();
app.set('trust proxy', true); // Railway 프록시 뒤에서 실제 클라이언트 IP 파악
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// 코드를 마구 넣어 맞히는 것을 막는다 — 한 곳에서 10분에 30번 틀리면 잠시 쉬게 한다
const codeMiss = new Map(); // ip → {n, until}
app.use('/api/student-view', (req, res, next) => {
  const ip = String(req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',').pop() || req.socket?.remoteAddress || '').trim();
  const now = Date.now(), m = codeMiss.get(ip);
  if (m && m.until > now && m.n >= 30) return res.status(429).json({ success: false, message: '코드를 여러 번 잘못 넣었어요. 10분 뒤에 다시 해 주세요' });
  res.on('finish', () => {
    if (![400, 404].includes(res.statusCode)) return;
    const c = codeMiss.get(ip);
    if (c && c.until > Date.now()) c.n += 1; else codeMiss.set(ip, { n: 1, until: Date.now() + 600e3 });
    if (codeMiss.size > 5000) for (const [k, v] of codeMiss) if (v.until <= Date.now()) codeMiss.delete(k);
  });
  next();
});

// 비밀키가 없으면 매 기동마다 무작위 키 — 'secret' 같은 고정 기본값은 누구나 관리자 토큰을 위조할 수 있어 절대 두지 않는다.
// (무작위 키면 재시작 때 로그인이 풀리는 불편만 있고 위조는 못 한다. Railway 에는 JWT_SECRET 을 꼭 둘 것.)
const JWT_SECRET = process.env.JWT_SECRET || (() => { console.error('⚠️ JWT_SECRET 환경변수가 없습니다 — 임시 무작위 키로 기동합니다(재시작마다 로그인 풀림). Railway 변수에 JWT_SECRET 을 넣어 주세요.'); return crypto.randomBytes(32).toString('hex'); })();

// multipart 한글 파일명 보정 (multer가 latin1로 해석 → utf8 복원)
const fixFilename = (n) => {
  if (!n) return n;
  try {
    const fixed = Buffer.from(n, 'latin1').toString('utf8');
    // 복원 결과에 한글이 생기면 채택, 아니면 원본 유지
    return /[가-힣]/.test(fixed) ? fixed : n;
  } catch { return n; }
};

// 클라이언트 실제 IP 추출
const getIp = (req) =>
  (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
  req.socket?.remoteAddress || '';

// 토큰 검증 — 유효하면 req.user 세팅, 없거나 무효여도 통과 (사용량 추적용)
function optionalAuth(req, _res, next) {
  const h = req.headers.authorization;
  const token = h?.startsWith('Bearer ') ? h.slice(7) : null;
  if (token) {
    try { req.user = jwt.verify(token, JWT_SECRET); } catch { /* 무시 */ }
  }
  next();
}

// 토큰 필수
function requireAuth(req, res, next) {
  const h = req.headers.authorization;
  const token = h?.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ success: false, message: '로그인이 필요합니다' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ success: false, message: '세션이 만료되었습니다. 다시 로그인해주세요.' });
  }
}

// 관리자 전용
// 학원 코드별 공개 메뉴 — 토큰의 menus(null=전부) 로 1차, 관리자가 그 사이 바꿨을 수 있어 DB 값으로 2차 확인
const MENU_KEYS = ['form', 'assessment', 'chat', 'admissions', 'univinfo', 'schoolinfo', 'ipgyeol', 'ratio', 'suharchive', 'interview', 'list', 'schoolreports', 'seminar', 'course'];
// optIn 메뉴는 '전체 공개(null)'여도 닫혀 있다 — 관리자가 코드마다 직접 넣어야 열린다(frontend/src/menus.js 와 같은 표).
// 'schoolreports' = 입시 해설 보고서 보관(ef_school_reports 저장·목록·열기) — DB 용량을 쓰므로 기본 잠금(원장 지시 2026-09-21).
// 'interview' = 면접 전략 — 원래 관리자 전용. 관리자가 고른 학원 코드(원장)에게만 연다(2026-09-26). 보관함은 코드별 owner_id 로 분리.
// 'seminar' = 설명회 자료 만들기 — 관리자 전용으로 시작, 관리자가 고른 코드에만 연다(원장 지시 2026-10-01).
// 'course' = 과목 선택 보조(고1) — 설명회처럼 관리자 + 고른 코드에만(2026-10-01).
const OPT_IN_MENUS = new Set(['schoolreports', 'interview', 'seminar', 'course']);
function menuAllowed(menus, key) {
  if (OPT_IN_MENUS.has(key)) return Array.isArray(menus) && menus.includes(key);
  return !Array.isArray(menus) || menus.includes(key);
}
function requireMenu(key) {
  return (req, res, next) => requireAuth(req, res, async () => {
    if (req.user.role === 'admin') return next();
    let menus = req.user.menus ?? null;
    try { if (req.user.userId) { const dbMenus = await getUserMenus(req.user.userId); if (dbMenus !== null) menus = dbMenus; } } catch { /* DB 불통이면 토큰 값으로 */ }
    if (!menuAllowed(menus, key)) return res.status(403).json({ success: false, message: '이 학원 코드에는 공개되지 않은 메뉴입니다', menuDenied: key });
    next();
  });
}
app.get('/api/me/menus', requireAuth, async (req, res) => {
  if (req.user.role === 'admin') return res.json({ success: true, menus: null, all: MENU_KEYS });
  let menus = req.user.menus ?? null;
  try { if (req.user.userId) { const m = await getUserMenus(req.user.userId); if (m !== null) menus = m; } } catch { /* 토큰 값 */ }
  res.json({ success: true, menus, all: MENU_KEYS });
});

// 경로 앞머리 → 메뉴. 토큰이 있는 이용자(학원 코드)만 검사한다 — 인증 자체는 각 라우트의 requireAuth 가 맡는다.
// ⚠ 그래서 **메뉴에 딸린 라우트는 전부 requireAuth 여야 한다.** 토큰을 아예 안 보내면 이 검사를 그냥 지나가므로,
//   optionalAuth·무인증 라우트가 하나라도 있으면 잠긴 학원(또는 코드도 없는 사람)이 헤더만 떼고 직접 호출해 뚫린다
//   (2026-09-22 점검: analyze·chat·assessment·refine·verify·generate-pdf 가 그랬다 → 전부 requireAuth 로).
const MENU_BY_PATH = [
  [/^\/api\/(analyze|refine|generate-pdf|cross-verify|verify)\b/, 'form'],
  [/^\/api\/assessment\b/, 'assessment'],
  [/^\/api\/(chat|chat-upload|chat-refine|chat-edit|assistant)\b/, 'chat'],
  [/^\/api\/admissions\b/, 'admissions'],
  [/^\/api\/univ-info\b/, 'univinfo'],
  [/^\/api\/course\b/, 'course'],
  // 해설 생성·Word/PDF 내려받기·보내기 설정은 공시정보 메뉴, 보관함(저장·목록·열기·고치기·지우기)은 따로 잠근다.
  [/^\/api\/(schoolinfo\/explain|school-reports\/(export|send-config|send))\b/, 'schoolinfo'],
  [/^\/api\/school-reports\b/, 'schoolreports'],
  [/^\/api\/ipgyeol\b/, 'ipgyeol'],
  [/^\/api\/ratio\b/, 'ratio'],
  [/^\/api\/suhaeng\b/, 'suharchive'],
  [/^\/api\/interview\b/, 'interview'],
  [/^\/api\/seminar\b/, 'seminar'],
  [/^\/api\/(board|roadmap|students)\b/, 'list'],
];
app.use('/api', (req, res, next) => {
  const hit = MENU_BY_PATH.find(([re]) => re.test(req.originalUrl.split('?')[0]));
  if (!hit) return next();
  const h = req.headers.authorization;
  const token = h?.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return next();
  let user = null;
  try { user = jwt.verify(token, JWT_SECRET); } catch { return next(); }
  if (!user || user.role === 'admin') return next();
  (async () => {
    let menus = user.menus ?? null;
    try { if (user.userId) { const m = await getUserMenus(user.userId); if (m !== null) menus = m; } } catch { /* 토큰 값 */ }
    if (!menuAllowed(menus, hit[1])) return res.status(403).json({ success: false, message: '이 학원 코드에는 공개되지 않은 메뉴입니다', menuDenied: hit[1] });
    next();
  })();
});

// 🔒 학교 해설 대표본(다른 학원 해설을 모은 것)은 관리자 요청에서만 쓴다 — 학원 코드 이용자 화면·AI 결과물에 섞이면 안 된다
const isAdminReq = (req) => req?.user?.role === 'admin';
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') return res.status(403).json({ success: false, message: '관리자 전용 기능입니다' });
    next();
  });
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

const pdfFields = upload.fields([
  { name: 'recordPdf',   maxCount: 1 },
  { name: 'gradePdf',    maxCount: 1 },
  { name: 'awardsPdf',   maxCount: 1 },
  { name: 'mockExamPdf', maxCount: 1 },
]);

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ── 학교알리미 새 공시 감지 ──────────────────────────────
// 교과별 학업성취는 보안문자 때문에 자동 갱신이 안 된다(scripts/schoolinfo/README.md). 대신 학교 공시 팝업(인증 없음)의
// '공시기준년 선택' <select id="gsYear"> 최신값을 하루 한 번 읽어, catalog 의 disclosureYear 보다 크면 화면이 배너를 띄운다.
// 어느 학교든 같은 값이라 부천 중산고(00f989f9…) 하나만 본다.
const DISCLOSURE_PROBE = 'https://www.schoolinfo.go.kr/ei/ss/Pneiss_b01_s0.do?SHL_IDF_CD=00f989f9-07ce-4e17-abb1-68b6d60cc1ed';
let disclosureCache = { checkedAt: 0, result: null };
app.get('/api/schoolinfo/disclosure', async (req, res) => {
  const TTL = 24 * 60 * 60 * 1000;
  if (disclosureCache.result?.ok && Date.now() - disclosureCache.checkedAt < TTL) return res.json(disclosureCache.result);
  try {
    const r = await fetch(DISCLOSURE_PROBE, { headers: { 'User-Agent': 'Mozilla/5.0 entrance-finder' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`schoolinfo ${r.status}`);
    const html = new TextDecoder('euc-kr').decode(await r.arrayBuffer()); // 학교알리미는 euc-kr
    const sel = html.match(/<select[^>]*id="gsYear"[^>]*>([\s\S]*?)<\/select>/);
    const years = [...(sel ? sel[1] : '').matchAll(/value="(\d{4})"/g)].map((m) => Number(m[1]));
    if (!years.length) throw new Error('gsYear 선택 상자를 못 찾음(페이지 구조 변경?)');
    disclosureCache = { checkedAt: Date.now(), result: { ok: true, latestYear: Math.max(...years), years: years.sort(), checkedAt: new Date().toISOString() } };
  } catch (e) {
    console.warn('[schoolinfo] 공시 감지 실패:', e.message);
    disclosureCache = { checkedAt: Date.now(), result: { ok: false, error: e.message, checkedAt: new Date().toISOString() } };
  }
  res.json(disclosureCache.result);
});

// ── PDF 진단 엔드포인트 ──────────────────────────────
import pdfParse from 'pdf-parse';
app.post('/api/test-pdf', requireAdmin, upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) return res.json({ success: false, message: 'PDF 파일이 수신되지 않았습니다' });
    const { buffer, size, originalname, mimetype } = req.file;
    console.log(`[PDF Test] 파일: ${originalname}, 크기: ${size}, MIME: ${mimetype}`);
    const base64 = buffer.toString('base64');

    let extractedText = '';
    let koreanChars = 0;
    try {
      const data = await pdfParse(buffer);
      extractedText = data.text.slice(0, 3000);
      koreanChars = (extractedText.match(/[가-힣]/g) || []).length;
    } catch (e) {
      extractedText = `추출 실패: ${e.message}`;
    }

    // 이미지 변환 테스트
    let imageCount = 0;
    try {
      const images = await convertPdfToImages(buffer, 3);
      imageCount = images.length;
    } catch (e) {
      console.error('[PDF Test] 이미지 변환 실패:', e.message);
    }

    res.json({
      success: true,
      filename: originalname,
      size: `${(size / 1024).toFixed(1)}KB`,
      mimetype,
      base64Length: base64.length,
      textPreview: extractedText.slice(0, 500),
      textLength: extractedText.length,
      koreanChars,
      imageConversion: imageCount > 0 ? `${imageCount}페이지 변환 성공` : '변환 실패',
      willUseImages: koreanChars < 50,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/drive/test', requireAdmin, async (req, res) => {
  const major = req.query.major || '컴퓨터공학/SW';
  try {
    const kb = await loadKnowledgeBase(major);
    const summary = {
      테스트계열: major,
      대입정책:  kb.대입정책.length  > 0 ? `${kb.대입정책.length}자 로딩됨`  : '파일 없음',
      대학별전형: kb.대학별전형.length > 0 ? `${kb.대학별전형.length}자 로딩됨` : '파일 없음',
      합격자사례: kb.합격자사례.length > 0 ? `${kb.합격자사례.length}자 로딩됨` : '파일 없음',
      총합: `${kb.대입정책.length + kb.대학별전형.length + kb.합격자사례.length}자`,
    };
    // 내용 미리보기 (각 500자)
    const preview = {
      대입정책_preview: kb.대입정책.slice(0, 500),
      합격자사례_preview: kb.합격자사례.slice(0, 500),
    };
    res.json({ success: true, summary, preview });
  } catch (err) {
    console.error('[Drive Test] 실패:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});
// ── 검증 결과 반영 최종 리포트 재생성 ──────────────────────
app.post('/api/refine', requireAuth, async (req, res) => {
  const { studentData, analysisText, verifyText, sectionKey } = req.body;
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];

  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음' });
  if (!analysisText) return res.status(400).json({ success: false, message: '분석 데이터 없음' });

  const studentName = studentData?.name || '학생';

  // 지식베이스 로드 (합격자 사례 재참조를 위해)
  let kb;
  try {
    kb = await getCachedKnowledgeBase(studentData?.major);
  } catch (e) {
    console.warn('[refine] 지식베이스 로드 실패, 기존 분석 기반으로 진행:', e.message);
    kb = { 대입정책: '', 대학별전형: '', 합격자사례: '' };
  }

  const systemPrompt = `당신은 대한민국 최고 수준의 입시 전문 컨설턴트입니다.
아래에 기존 AI 분석 결과와 다른 AI의 검증 피드백이 제공됩니다.
검증 피드백에서 지적된 문제점을 반영하여 기존 분석을 개선한 최종 버전을 작성하세요.

[출력 형식 원칙 — 최우선 준수]
- 이모티콘, 이모지, 유니코드 특수기호를 절대 사용하지 마라
- 허용되는 기호: 번호(1. 2. 3.), 기호(-, *, >), 대괄호([항목]), 구분선(──), 표 구분(|)만 사용
- 강조는 **볼드**만 사용
- 전문 컨설팅 보고서 톤을 유지하라

[섹션 구분 — 절대 준수]
반드시 아래 8개 섹션 헤더를 정확히 사용하여 출력하라. 각 섹션은 반드시 아래 형식의 헤더로 시작해야 한다:
[0단계] 합격자 사례 매칭 분석
[1단계] 학업역량 종합 분석
[2단계] 비교과 활동 평가
[3단계] 진로 역량 및 전공 적합성
[4단계] 수시 지원 전략
[5단계] 핵심 리스크 및 대응 방안
[6단계] 실행 계획
[7단계] 종합 평가 및 권고사항

각 섹션 헤더는 반드시 줄의 맨 앞에 위치해야 하며, 헤더 텍스트를 변형하지 마라.

[개선 원칙 — 최우선 준수]
1. **기존 분석 내용을 기본 골격으로 유지하라.** 검증 피드백은 기존 내용을 "보완/수정"하는 것이지, 기존 내용을 삭제하고 새로 쓰는 것이 아니다.
2. 검증에서 지적된 오류(전공 혼동, 근거 없는 수치 등)만 정확히 수정하라.
3. 검증에서 지적되지 않은 부분은 기존 분석을 그대로 유지하라. 임의로 내용을 축소하거나 생략하지 마라.
4. 검증에서 인정한 강점은 반드시 유지하고, 지적된 약점만 보완하라.
5. 학생의 희망 전공(${studentData?.major || '미입력'})을 절대 혼동하지 마라.
6. 기존 분석의 표, 수치, 구체적 데이터를 절대 삭제하지 마라. 검증에서 수치 오류를 지적한 경우에만 해당 수치를 수정하라.
7. 유사합격사례(0단계) 관련 지적이 있으면 아래 [합격자 사례]를 다시 참조하여 매칭을 재수행하라.
8. 세특 개선안(6단계) 관련 지적이 있으면 아래 [합격자 사례]의 세특 수준을 참고하여 Before/After를 재작성하라.
9. **각 섹션의 분량은 기존 분석과 동일하거나 더 많아야 한다.** 기존보다 짧아지면 안 된다.
10. 0단계 사례 표의 **내신·격차·유사도·주의 문구는 절대 지우지 마라.** 검증이 "면책성 문구를 빼라"고 하더라도
    성적 격차 경고는 면책이 아니라 사실이다. 지우면 그 표가 "여기 지원해도 된다"로 읽힌다.
    (실제로 유사도 열과 "내신 격차가 큽니다" 단서가 검증 반영 뒤 사라진 적이 있다 — 2026-09-07 원장 제보)

${caseMatchGuide(studentData || {})}

[메타 표현 절대 금지 — 위반 시 분석 무효]
당신의 출력은 처음부터 그렇게 작성된 "정식 컨설팅 보고서"여야 한다. 검증 과정이 있었다는 흔적을 남기면 전문성이 무너진다.

다음 표현/패턴을 절대 사용하지 마라:
- "수정", "수정됨", "(수정)", "수정 사항", "수정하였습니다"
- "개선", "개선됨", "(개선)", "보완", "(보완)", "보완하였습니다"
- "검증", "검증 결과", "검증 피드백", "검증을 반영"
- "기존 분석", "기존 내용", "원래는", "원래 분석", "이전에는", "이전 분석"
- "지적된", "지적 사항", "지적되었으나"
- "재작성", "재작성하였습니다", "재구성"
- "변경 전 / 변경 후", "Before / After" (단, 6단계 세특 Before/After 표는 학생 작성 사례 비교이므로 허용)
- "AI 분석을 다듬어", "피드백을 반영하여"
- "정확성을 높이기 위해", "오류를 바로잡아"
- 기타 "이 보고서가 한번 검토를 거쳤다"는 인상을 주는 모든 메타언어

대신, 마치 처음부터 그렇게 분석한 것처럼 자연스럽고 단정적인 컨설팅 어조로 직접 서술하라. 수치를 바꿨으면 바뀐 수치만 적고, 표현을 다듬었으면 다듬은 표현만 적어라. 수정 사실 자체를 본문에 남기지 마라.

[표 형식 원칙]
- 지원 전략(4단계)은 반드시 마크다운 표(| |)로 출력하라. 카드 형태나 블록쿼트(>) 금지.
- 기존 분석에 표가 있었으면 반드시 표 형식을 유지하라.

[학생 정보]
이름: ${studentName}
학교: ${studentData?.school || '미입력'}
희망 전공: ${studentData?.major || '미입력'}
학년: ${studentData?.grade || '미입력'}

=== 합격자 사례 (재매칭 참조용) ===
${kb.합격자사례 || '(자료 없음)'}`;

  // 긴 생성 동안 Railway 프록시 타임아웃(Failed to fetch) 방지 — 8초마다 keepalive 핑
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };

  try {
    let reply;
    const userMsg = sectionKey
      ? `아래는 [${sectionKey}] 섹션의 기존 분석 결과와 검증 피드백입니다. 이 섹션만 개선하여 재작성해 주세요.\n기존 내용을 기본 골격으로 유지하고, 검증에서 지적된 부분만 수정/보완하라. 기존 내용을 삭제하거나 축소하지 마라.\n\n=== 기존 분석 ===\n${analysisText}\n\n=== 검증 피드백 ===\n${verifyText}`
      : `아래는 전체 분석 결과와 검증 피드백입니다.\n**핵심 규칙: 기존 분석의 모든 내용을 기본 골격으로 유지하라. 검증에서 지적된 부분만 수정/보완하고, 지적되지 않은 부분은 그대로 살려라. 기존 내용을 삭제/축소/생략하지 마라.**\n모든 섹션을 [N단계] 헤더와 함께 빠짐없이 출력하라.\n\n=== 기존 분석 ===\n${analysisText}\n\n=== 검증 피드백 ===\n${verifyText}`;

    // 섹션 단일 재생성은 8K로 충분, 전체 재생성은 32K 필요 (8단계 × 평균 ~2K)
    const refineMaxTokens = sectionKey ? 8000 : 32000;

    if (aiModel === 'gemini') {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({
        model: getModelId('gemini', submodel || aiModel),
        generationConfig: { maxOutputTokens: refineMaxTokens },
      });
      const result = await model.generateContent([{ text: systemPrompt }, { text: userMsg }]);
      reply = result.response.text();
    } else if (aiModel === 'gpt') {
      const OpenAI = (await import('openai')).default;
      const openai = new OpenAI({ apiKey });
      const response = await openai.chat.completions.create({
        model: getModelId('gpt', submodel || aiModel),
        max_completion_tokens: Math.min(refineMaxTokens, 16384),
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMsg }],
      });
      reply = response.choices[0].message.content;
    } else {
      const AnthropicSDK = (await import('@anthropic-ai/sdk')).default;
      const client = new AnthropicSDK({ apiKey });
      const stream = client.messages.stream({
        model: getModelId('claude', submodel || aiModel),
        max_tokens: refineMaxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: userMsg }],
      });
      const final = await stream.finalMessage();
      reply = final.content.map(b => b.type === 'text' ? b.text : '').join('');
    }

    sendDone({ success: true, reply });
  } catch (err) {
    console.error(`[refine/${aiModel}] 오류:`, err.message);
    sendDone({ success: false, message: err.message });
  }
});

// ── AI 채팅 수정 (대화형 — 특정 부분만 수정) ──────────────
app.post('/api/chat-edit', requireAuth, async (req, res) => {
  const { studentData, currentResults, userMessage, imageData } = req.body;
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  const hasImages = Array.isArray(imageData) && imageData.length > 0;

  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음' });

  const systemPrompt = `당신은 입시 컨설턴트이며, 기존 분석 리포트를 사용자의 요청에 따라 수정하는 **최고 권한**을 가지고 있습니다.

[당신의 권한]
- 모든 섹션의 내용을 자유롭게 수정, 보강, 재작성할 수 있습니다.
- 사용자의 요청이 합리적이면 대폭 수정도 가능합니다.
- 잘린 내용을 완전하게 복원/재작성할 수 있습니다.
- 기존 분석의 오류를 발견하면 바로 수정할 수 있습니다.

[출력 형식 — 반드시 준수]
1. 수정한 섹션만 출력하십시오. 변경하지 않은 섹션은 출력하지 마십시오.
2. 반드시 아래 8개 헤더 중에서만 사용하십시오 (0~7만 존재, 8 이상 금지):
   [0단계] 합격자 사례 매칭 분석
   [1단계] 학업역량 종합 분석
   [2단계] 비교과 활동 평가
   [3단계] 진로 역량 및 전공 적합성
   [4단계] 수시 지원 전략
   [5단계] 핵심 리스크 및 대응 방안
   [6단계] 실행 계획
   [7단계] 종합 평가 및 권고사항
3. 새로운 내용 추가 시 가장 적절한 기존 섹션(0~7)에 포함시키십시오.
4. **출력 순서 (필수):**
   (1) 먼저 "=== 변경 사항 ===" 줄을 쓰고, 그 아래 무엇을 바꿨는지 2~3줄로 설명
   (2) 그 다음 반드시 수정된 섹션의 헤더를 줄 맨 앞에 쓰십시오. 예시:
       [1단계] 학업역량 종합 분석
       (수정된 전체 내용...)
5. **[중요] 헤더 형식 규칙:**
   - 헤더는 반드시 줄의 맨 앞에 "[N단계]"로 시작해야 합니다.
   - 헤더 앞에 #, **, 공백 등 어떤 문자도 붙이지 마십시오.
   - 올바른 예: [1단계] 학업역량 종합 분석
   - 잘못된 예: ## [1단계], **[1단계]**, # [1단계]
6. **[중요] 설명만 하지 마십시오. 반드시 수정된 섹션 본문을 전부 출력하십시오.**
   - "~를 수정하였습니다"라고만 쓰고 끝내면 안 됩니다.
   - 수정된 내용이 포함된 전체 섹션을 [N단계] 헤더 아래에 작성해야 합니다.
7. 문체: 합니다체. 이모지 금지.
8. **섹션을 재작성할 때는 반드시 처음부터 끝까지 완전하게 작성하십시오. 중간에 끊기거나 생략하지 마십시오.**

[학생 정보]
이름: ${studentData?.name || '미입력'} / 희망전공: ${studentData?.major || '미입력'} / 목표대학: ${studentData?.targetUniv || '미입력'}`;

  // 현재 리포트 내용을 전달 (수정 대상 섹션은 충분히 보내야 정확한 수정 가능)
  const currentText = Object.entries(currentResults || {})
    .filter(([_, v]) => v)
    .map(([k, v]) => {
      const sec = SECTION_MAP_SERVER.find(s => s.key === k);
      return sec ? `[${sec.num}단계] ${sec.title}\n${v.slice(0, 4000)}` : '';
    })
    .filter(Boolean)
    .join('\n\n');

  const imageNote = hasImages ? `\n\n[첨부 이미지] 사용자가 이미지 ${imageData.length}장을 첨부했습니다. 이미지의 내용(스크린샷, 자료 등)을 분석하여 수정 요청에 반영하십시오.` : '';
  const userMsg = `=== 현재 리포트 (0~7단계) ===\n${currentText}\n\n=== 사용자 수정 요청 ===\n${userMessage}${imageNote}\n\n[지시] 위 요청을 반영하여 해당하는 기존 섹션(0~7단계 중 하나)을 수정하십시오.
먼저 "=== 변경 사항 ===" 블록에서 무엇을 바꿨는지 설명하고, 그 아래에 [N단계] 헤더 + 수정된 전체 섹션을 출력하십시오.
주의: [8단계] 등 새로운 번호를 만들지 마십시오. 반드시 기존 0~7 중 선택하십시오.`;

  try {
    let reply;
    if (aiModel === 'gemini') {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: getModelId('gemini', submodel || aiModel), generationConfig: { maxOutputTokens: 16000 } });
      const parts = [{ text: systemPrompt }, { text: userMsg }];
      if (hasImages) {
        for (const img of imageData) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
        }
      }
      const result = await model.generateContent(parts);
      reply = result.response.text();
    } else if (aiModel === 'gpt') {
      const OpenAI = (await import('openai')).default;
      const openai = new OpenAI({ apiKey });
      const userContent = hasImages
        ? [{ type: 'text', text: userMsg }, ...imageData.map(img => ({ type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.base64}` } }))]
        : userMsg;
      const response = await openai.chat.completions.create({
        model: getModelId('gpt', submodel || aiModel), max_completion_tokens: 16000,
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }],
      });
      reply = response.choices[0].message.content;
    } else {
      const AnthropicSDK = (await import('@anthropic-ai/sdk')).default;
      const client = new AnthropicSDK({ apiKey });
      const userContent = hasImages
        ? [...imageData.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mimeType, data: img.base64 } })), { type: 'text', text: userMsg }]
        : userMsg;
      const stream = client.messages.stream({
        model: getModelId('claude', submodel || aiModel), max_tokens: 16000, system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      });
      const final = await stream.finalMessage();
      reply = final.content.map(b => b.type === 'text' ? b.text : '').join('');
    }

    // 수정된 섹션 파싱 (마크다운 장식 허용: ##, **, 공백 등)
    // 먼저 마크다운 장식을 제거한 정규화 버전에서 파싱
    const cleanReply = reply.replace(/^(#{1,4}\s*|\*{1,2})\[(\d)단계\]/gm, '[$2단계]');
    const headerRegex = /^\[(\d)단계\]\s*.*/gm;
    const headers = [];
    let m;
    while ((m = headerRegex.exec(cleanReply)) !== null) {
      headers.push({ num: m[1], index: m.index, fullMatch: m[0] });
    }
    // cleanReply 기반으로 파싱하므로 이후도 cleanReply 사용
    const parseTarget = cleanReply;

    const changes = {};
    for (let i = 0; i < headers.length; i++) {
      const hdr = headers[i];
      const sec = SECTION_MAP_SERVER.find(s => s.num === hdr.num);
      if (!sec) continue;
      const start = hdr.index + hdr.fullMatch.length;
      const end = i + 1 < headers.length ? headers[i + 1].index : parseTarget.length;
      const content = parseTarget.slice(start, end).trim();
      if (content) changes[sec.key] = content;
    }

    // 헤더 앞의 설명 부분 추출
    const explanation = headers.length > 0
      ? parseTarget.slice(0, headers[0].index).trim()
      : parseTarget.slice(0, 500);

    console.log(`[chat-edit] 파싱 결과: ${headers.length}개 헤더 발견, 변경 섹션: ${Object.keys(changes).join(', ') || '없음'}`);

    res.json({
      success: true,
      explanation: explanation || '수정이 완료되었습니다.',
      changes,
      changedSections: Object.keys(changes).map(k => SECTION_MAP_SERVER.find(s => s.key === k)?.title).filter(Boolean),
      fullReply: reply,
    });
  } catch (err) {
    console.error(`[chat-edit/${aiModel}] 오류:`, err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

const SECTION_MAP_SERVER = [
  { key: 'caseMatching',   num: '0', title: '합격자 사례 매칭 분석' },
  { key: 'academic',       num: '1', title: '학업역량 종합 분석' },
  { key: 'activity',       num: '2', title: '비교과 활동 평가' },
  { key: 'career',         num: '3', title: '진로 역량 및 전공 적합성' },
  { key: 'strategy',       num: '4', title: '수시 지원 전략' },
  { key: 'roadmap',        num: '5', title: '핵심 리스크 및 대응 방안' },
  { key: 'recordFeedback', num: '6', title: '실행 계획' },
  { key: 'dashboard',      num: '7', title: '종합 평가 및 권고사항' },
];

// ── AI 연결 테스트 ──────────────────────────────────────
app.post('/api/test-connection', requireAuth, async (req, res) => {
  const { aiModel = 'claude' } = req.body;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음' });
  try {
    if (aiModel === 'gemini') {
      const text = await testGeminiConnection(apiKey);
      return res.json({ success: true, message: `Gemini 연결 성공: ${text}` });
    }
    if (aiModel === 'gpt') {
      const text = await testGPTConnection(apiKey);
      return res.json({ success: true, message: `GPT 연결 성공: ${text}` });
    }
    const client = new Anthropic({ apiKey });
    await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 10,
      messages: [{ role: 'user', content: 'test' }],
    });
    return res.json({ success: true, message: 'Claude 연결 성공' });
  } catch (err) {
    console.error(`[${aiModel}] 연결 테스트 실패:`, err.message, err.status || '', err.code || '');
    return res.status(500).json({ success: false, message: err.message });
  }
});
// ── 지식베이스 캐시 (채팅용 — 10분 TTL) ──────────────
const kbCacheByField = {};
const KB_TTL = 10 * 60 * 1000;

async function getCachedKnowledgeBase(studentMajor) {
  const key = studentMajor || '_default';
  const cached = kbCacheByField[key];
  if (cached && Date.now() - cached.time < KB_TTL) return cached.data;
  const data = await loadKnowledgeBase(studentMajor);
  kbCacheByField[key] = { data, time: Date.now() };
  return data;
}

// ── 모델 ID 매핑 (2026-08 기준 최신) ────────────────────
// GPT-5.6부터 숫자는 세대, Sol(플래그십)/Terra(균형)/Luna(저비용)는 티어 이름.
// pro 티어는 5.6에 아직 없어 gpt-5.5-pro 유지(Responses API 전용).
const MODEL_IDS = {
  claude: 'claude-sonnet-5',
  'claude-opus': 'claude-opus-5',
  gemini: 'gemini-3.7-flash',
  'gemini-pro': 'gemini-3.1-pro-preview',
  gpt: 'gpt-5.6-sol',
  'gpt-mini': 'gpt-5.6-terra',
  'gpt-4.1': 'gpt-5.5',
  'o3': 'gpt-5.5-pro',
  'o4-mini': 'gpt-5.6-luna',
};
function getModelId(group, submodel) {
  return MODEL_IDS[submodel] || MODEL_IDS[group] || MODEL_IDS.claude;
}

// ── 공통 AI 텍스트 호출 (claude/gpt/gemini) — 이미지(비전) 지원 ──
// images: [{ mimeType, base64 }]  — 캡처/사진을 모델이 직접 읽음(고해상도 인식)
async function callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens = 8000, images = [] }) {
  const hasImages = Array.isArray(images) && images.length > 0;

  if (aiModel === 'gemini') {
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(apiKey);
    const modelId = getModelId('gemini', submodel || aiModel);
    // pro 계열은 사고(thinking) 토큰이 maxOutputTokens 안에서 먼저 소모된다.
    // 한도를 그대로 두면 본문이 빈 문자열로 돌아온다(GPT pro와 같은 증상).
    const cap = Math.min(/pro/i.test(modelId) ? maxTokens + 8000 : maxTokens, 32000);
    const model = genAI.getGenerativeModel({
      model: modelId,
      generationConfig: { maxOutputTokens: cap },
    });
    const parts = [{ text: systemPrompt }, { text: userMsg }];
    if (hasImages) for (const img of images) parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
    const result = await model.generateContent(parts);
    const text = result.response.text();
    if (!String(text || '').trim()) {
      const fin = result.response.candidates?.[0]?.finishReason || 'UNKNOWN';
      throw new Error(`${modelId}: 응답이 비어 있습니다(finishReason=${fin}). 설정에서 pro가 아닌 모델을 선택해 주세요.`);
    }
    return text;
  }
  if (aiModel === 'gpt') {
    const OpenAI = (await import('openai')).default;
    const openai = new OpenAI({ apiKey });
    const modelId = getModelId('gpt', submodel || aiModel);

    // pro 계열(gpt-5.5-pro 등)은 chat/completions 를 지원하지 않고 Responses API 전용이다.
    // 그대로 부르면 404 "This is not a chat model" 이 나므로 처음부터 갈라 보낸다.
    const viaResponses = async () => {
      const content = [{ type: 'input_text', text: userMsg }];
      if (hasImages) for (const img of images) {
        content.push({ type: 'input_image', image_url: `data:${img.mimeType};base64,${img.base64}`, detail: 'high' });
      }
      // pro 계열은 추론 토큰을 먼저 쓴다. max_output_tokens 를 호출자가 준 값 그대로 두면
      // 추론만으로 예산을 다 써서 본문이 빈 문자열로 돌아온다(status=incomplete).
      // 실제로 parse 단계(1200)에서 추론 1200을 전부 소모하고 빈 응답이 나왔다. 여유분을 얹는다.
      const r = await openai.responses.create({
        model: modelId,
        instructions: systemPrompt,
        input: [{ role: 'user', content }],
        max_output_tokens: Math.min(maxTokens + 8000, 32000),
      });
      const text = r.output_text
        ?? (r.output || []).map(o => (o.content || []).map(c => c.text || '').join('')).join('');
      if (!String(text).trim()) {
        const why = r.incomplete_details?.reason === 'max_output_tokens'
          ? '추론 토큰이 출력 한도를 모두 소모했습니다'
          : `응답이 비어 있습니다(status=${r.status})`;
        throw new Error(`${modelId}: ${why}. 설정에서 pro가 아닌 모델을 선택해 주세요.`);
      }
      return text;
    };

    if (/-pro$/.test(modelId)) return viaResponses();

    const userContent = hasImages
      ? [{ type: 'text', text: userMsg },
         ...images.map(img => ({ type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.base64}`, detail: 'high' } }))]
      : userMsg;
    try {
      const response = await openai.chat.completions.create({
        model: modelId,
        max_completion_tokens: Math.min(maxTokens, 16384),
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }],
      });
      return response.choices[0].message.content;
    } catch (err) {
      // 이름 규칙에서 벗어난 Responses 전용 모델이 나중에 추가돼도 죽지 않게
      if (/not a chat model/i.test(String(err?.message || ''))) return viaResponses();
      throw err;
    }
  }
  const AnthropicSDK = (await import('@anthropic-ai/sdk')).default;
  const client = new AnthropicSDK({ apiKey });
  const userContent = hasImages
    ? [...images.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mimeType, data: img.base64 } })),
       { type: 'text', text: userMsg }]
    : userMsg;
  const claudeModel = getModelId('claude', submodel || aiModel);
  // Claude 5 계열은 사고(thinking)가 기본으로 켜져 있고, 그 토큰을 max_tokens 안에서 먼저 쓴다.
  // 호출자가 준 값을 그대로 두면 사고만 하다 한도를 채워 본문이 빈 문자열로 돌아온다
  // — 위 gemini/gpt pro 와 똑같은 증상이고, 교차 검증에서 Claude 만 매번 실패하던 원인이었다.
  const cap = Math.min(maxTokens + 8000, 32000);
  const stream = client.messages.stream({
    model: claudeModel,
    max_tokens: cap,
    system: systemPrompt,
    messages: [{ role: 'user', content: userContent }],
  });
  const final = await stream.finalMessage();
  const text = final.content.map(b => (b.type === 'text' ? b.text : '')).join('');
  // 빈 문자열을 그대로 돌려주면 호출부마다 제각각의 모양으로 조용히 실패한다. 이유를 붙여 던진다.
  if (!String(text).trim()) {
    throw new Error(`${claudeModel}: 응답이 비어 있습니다(stop_reason=${final.stop_reason}). 사고 토큰이 출력 한도를 모두 소모했을 수 있습니다.`);
  }
  return text;
}

// ── AI 제공사 오류를 사람이 읽는 문장으로 ──────────────────
// SDK 오류를 그대로 내보내면 화면에 `400 {"type":"error",...}` 원문이 뜬다.
// 그러면 결제·키 문제가 "기능 고장"으로 읽혀서, 고칠 수 있는 사람이 고치질 못한다.
const AI_LABEL = { claude: 'Claude(Anthropic)', gpt: 'GPT(OpenAI)', gemini: 'Gemini(Google)' };
// 오류 종류(기계용) — 화면이 '다른 제공사 키로 바꿔 다시 하기'를 판단할 때 쓴다(AI 선생님 자동 전환).
//   key=키 틀림·폐기, credit=잔액 없음, rate=호출량 제한, down=제공사 과부하·장애
function aiErrorKind(err) {
  const t = String(err?.message || err || '').toLowerCase();
  const status = err?.status ?? err?.statusCode ?? null;
  if (t.includes('credit balance is too low') || t.includes('insufficient_quota') || t.includes('exceeded your current quota') || t.includes('billing')) return 'credit';
  if (status === 401 || status === 403 || t.includes('invalid x-api-key') || t.includes('incorrect api key') || t.includes('api key not valid') || t.includes('api_key_invalid') || t.includes('authentication_error')) return 'key';
  if (status === 429 || t.includes('rate limit') || t.includes('rate_limit')) return 'rate';
  if (status === 529 || status === 503 || (status >= 500 && status < 600) || t.includes('overloaded')) return 'down';
  return null;
}
function friendlyAIError(err, group = 'claude') {
  const label = AI_LABEL[group] || AI_LABEL.claude;
  const other = group === 'gpt' ? 'Claude·Gemini' : group === 'gemini' ? 'Claude·GPT' : 'GPT·Gemini';
  const raw = String(err?.message || err || '');
  const t = raw.toLowerCase();
  const status = err?.status ?? err?.statusCode ?? null;
  const swap = `또는 ${other} 모델로 바꿔도 됩니다.`;

  // 잔액·쿼터 소진 — 키는 유효하지만 결제가 막힌 상태
  if (t.includes('credit balance is too low') || t.includes('insufficient_quota')
    || t.includes('exceeded your current quota') || t.includes('billing')) {
    return `${label} 크레딧이 부족해 AI 호출이 거부됐습니다. 제공사 콘솔에서 결제·크레딧을 충전해 주세요. ${swap}`;
  }
  // 키 자체가 틀렸거나 폐기됨
  if (status === 401 || status === 403 || t.includes('invalid x-api-key')
    || t.includes('incorrect api key') || t.includes('api key not valid') || t.includes('api_key_invalid')) {
    return `${label} API 키가 유효하지 않습니다. 설정에서 키를 다시 입력해 주세요. ${swap}`;
  }
  // 호출량 제한 — 잠시 뒤 재시도하면 풀린다
  if (status === 429 || t.includes('rate limit') || t.includes('rate_limit')) {
    return `${label} 호출량 제한에 걸렸습니다. 1~2분 뒤 다시 시도해 주세요. ${swap}`;
  }
  // 제공사 과부하·장애
  if (status === 529 || status === 503 || t.includes('overloaded')) {
    return `${label} 서버가 일시적으로 과부하 상태입니다. 잠시 뒤 다시 시도해 주세요. ${swap}`;
  }
  if (status >= 500) {
    return `${label} 서버 오류(${status})로 응답을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요. ${swap}`;
  }
  // 네트워크 계층 — 제공사에 닿지도 못한 경우
  if (t.includes('econnreset') || t.includes('etimedout') || t.includes('enotfound')
    || t.includes('fetch failed') || t.includes('socket hang up')) {
    return `${label} 서버에 연결하지 못했습니다. 네트워크 상태를 확인하고 다시 시도해 주세요.`;
  }
  // 그 밖의 오류는 원문을 짧게 붙여 둔다 — 단서까지 지우면 디버깅이 불가능해진다
  return `${label} 호출 실패: ${raw.slice(0, 200)}`;
}

// ── 수행평가: 결과물 작성 / 첨삭·평가 (SSE keepalive) ──────
app.post('/api/assessment/generate', requireAuth, async (req, res) => {
  const { mode = 'create', subject, grade, kind, topic, requirements, referenceText, submissionText, rubric, images, current, instruction } = req.body || {};
  const imgList = Array.isArray(images) ? images.slice(0, 8) : [];
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  let systemPrompt, userMsg, maxTokens;
  const head = `[과목] ${subject || '미입력'} / [학년] ${grade || '미입력'} / [유형] ${kind || '미입력'}`;

  const imgNote = imgList.length > 0
    ? `\n\n[첨부 이미지] 캡처/사진 ${imgList.length}장이 첨부되었습니다. 이미지 속 글자(과제 양식, 안내문, 손글씨 등)를 꼼꼼히 읽어 내용에 반영하십시오.`
    : '';

  if (mode === 'verify') {
    if (!current?.trim()) return res.status(400).json({ success: false, message: '검증할 결과물이 없습니다' });
    systemPrompt = `당신은 수행평가 결과물을 검토하는 전문 교사입니다. 아래 결과물을 꼼꼼히 검토하여 피드백을 제시합니다.

[출력 — 마크다운, 이모지 금지]
## 강점 — 잘 작성된 점 2~3가지
## 점검이 필요한 점 — 사실/논리 오류, 근거 부족, 과장 등 (있으면 구체적으로)
## 보완 제안 — 더 좋게 만들 구체적 방법 (항목별)
간결하고 실질적으로. 결과물이 충실하면 솔직히 그렇게 평가.`;
    userMsg = `${head}\n[검토 대상 결과물]\n${current}`;
    maxTokens = 5000;
  } else if (mode === 'revise') {
    if (!current?.trim()) return res.status(400).json({ success: false, message: '수정할 결과물이 없습니다' });
    systemPrompt = `당신은 수행평가 결과물을 사용자의 요청대로 다듬는 전문 교사 보조입니다.
아래 결과물을 사용자의 수정 요청에 맞춰 개선하여 **전체를 다시 출력**합니다.

[원칙]
- 기존의 구조·분량은 유지하되 요청된 부분을 반영. 요청과 무관한 부분은 그대로 유지.
- 처음부터 그렇게 작성된 것처럼 자연스럽게 서술(수정·반영 같은 메타 표현 금지).
- 마크다운(# 제목, ##, 표 |, **굵게**, 목록). 이모지 금지.
- 결과물 전체를 빠짐없이 출력(잘리지 않게).`;
    userMsg = `[수정 요청]\n${instruction || '전반적으로 더 완성도 높게 다듬어 주세요.'}\n\n[현재 결과물]\n${current}`;
    maxTokens = 16000;
  } else if (mode === 'finalize') {
    // 첨삭 리포트(current) + 학생 원본 → 제출 가능한 '완성본'. 리포트를 다듬는 revise와 다르다.
    if (!submissionText?.trim() && !current?.trim() && imgList.length === 0) {
      return res.status(400).json({ success: false, message: '완성본을 만들 학생 제출물이 없습니다' });
    }
    systemPrompt = `당신은 학생의 수행평가 제출물을 첨삭 결과에 따라 고쳐 완성본을 만드는 전문 교사입니다.
학생 글의 주제·구성·목소리를 살린 채 지적된 문제를 실제로 고쳐 **제출 가능한 완성본 전체**를 출력합니다.

[원칙]
- 첨삭의 '개선이 필요한 점'과 '개선 예시'를 본문에 실제로 반영. 사용자의 수정 요청이 있으면 그것을 최우선으로 반영.
- 학생이 처음부터 그렇게 쓴 것처럼 자연스럽게. 첨삭·수정·반영 같은 메타 표현, 평가 코멘트, Before/After 표기 금지.
- 학년 수준에 맞는 문체·어휘 유지. 원문에 없는 수치·출처를 지어내지 말 것(원문의 자료는 그대로 살릴 것).
- 분량은 원문과 비슷하게(요청이 있으면 그에 맞춤). 마크다운(# 제목, ##, 표 |, **굵게**, 목록). 이모지 금지.
- 완성본 전체를 빠짐없이 출력(잘리지 않게). 완성본 외의 설명은 붙이지 말 것.`;
    userMsg = `${head}\n[수행평가 주제/과제]\n${topic || '미입력'}\n\n[요구사항(분량·형식 등)]\n${requirements || '제한 없음'}${rubric ? `\n\n[평가 기준/루브릭]\n${rubric}` : ''}\n\n[학생 원본 제출물]\n${submissionText || '(텍스트 없음 — 첨부 이미지에서 읽어 재구성)'}\n\n[첨삭·평가 결과]\n${current || '(없음)'}\n\n[사용자 수정 요청]\n${instruction || '첨삭에서 지적된 개선점을 모두 반영해 완성본을 작성해 주세요.'}${imgNote}\n\n위를 반영한 완성본 전체를 출력해 주세요.`;
    maxTokens = 16000;
  } else if (mode === 'review') {
    if (!submissionText?.trim() && imgList.length === 0) return res.status(400).json({ success: false, message: '평가할 학생 제출물(텍스트 또는 이미지)이 없습니다' });
    systemPrompt = `당신은 대한민국 학교 수행평가 채점·첨삭 전문 교사입니다.
학생 제출물을 평가 기준에 따라 공정하고 구체적으로 평가합니다.

[출력 형식 — 마크다운]
1. ## 평가 요약  — 표로: | 평가 항목 | 배점 | 획득 | 코멘트 |
2. ## 잘된 점 — 구체적으로 3가지 내외
3. ## 개선이 필요한 점 — 항목별 구체적 지적 + 어떻게 고치면 좋을지
4. ## 개선 예시 — 학생 글에서 약한 문장/문단을 골라 Before → After로 다듬은 예시
[원칙] 이모지 금지. 합니다체. 표는 마크다운(| |). 학년 수준을 고려해 현실적으로 평가.`;
    userMsg = `${head}\n[수행평가 주제/과제]\n${topic || '미입력'}\n\n[평가 기준/루브릭]\n${rubric || requirements || '일반적인 학교 수행평가 기준에 따라 평가'}\n\n[학생 제출물]\n${submissionText || '(텍스트 없음 — 첨부 이미지에서 읽어 평가)'}${imgNote}`;
    maxTokens = 12000;
  } else {
    systemPrompt = `당신은 대한민국 ${subject || ''} 과목 수행평가를 돕는 전문 교사 보조입니다.
${grade || ''} 학생 수준에 맞춰 완성도 높은 수행평가 결과물을 작성합니다.

[출력 형식 — 마크다운]
- 맨 위에 # 제목
- 필요하면 ## 개요/목차
- 본문 전체를 완성형으로 작성(서론·본론·결론 또는 과제 성격에 맞는 구조)
- 표가 필요하면 마크다운 표(| |), 강조는 **굵게**, 목록은 - 또는 1.
[원칙] 이모지 금지. 합니다체(또는 과제 성격에 맞는 문체). 요구 분량·형식을 지킬 것.
주의: 학생이 그대로 베끼는 용도가 아니라 교사가 검토·수정할 초안이므로, 충실하고 구체적으로 작성하되 출처가 필요한 수치는 일반적 표현을 사용.`;
    userMsg = `${head}\n[주제/과제 설명]\n${topic || '미입력'}\n\n[요구사항(분량·형식 등)]\n${requirements || '제한 없음'}${referenceText ? `\n\n[참고 자료 — 반드시 활용]\n${referenceText.slice(0, 12000)}` : ''}${imgNote}\n\n위 수행평가의 완성된 결과물을 작성해 주세요.`;
    maxTokens = 16000;
  }

  // 긴 생성 동안 프록시 타임아웃(Failed to fetch) 방지
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };

  try {
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens, images: imgList });
    if (req.user?.role === 'user' && req.user?.userId) {
      const label = mode === 'review' ? '첨삭' : mode === 'finalize' ? '완성본' : '작성';
      logEvent({ userId: req.user.userId, type: 'assessment', detail: `${label} / ${subject || ''} ${kind || ''}`, ip: getIp(req) });
      if (req.user.jti) touchSession(req.user.jti);
    }
    sendDone({ success: true, reply });
  } catch (err) {
    console.error('[assessment/generate] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// ── 수행평가·아카이브: 업로드 파일에서 텍스트 추출 (pdf/docx/hwp/hwpx/txt) ──
// 스캔 PDF는 AI 키가 헤더로 오면 비전 OCR까지 폴백. OCR이 오래 걸려 SSE+keepalive로 응답
// (프론트 postForResult가 JSON/SSE 둘 다 처리하므로 구버전과도 호환).
app.post('/api/assessment/extract', requireAuth, upload.array('files', 10), async (req, res) => {
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'] || '';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };

  try {
    const files = req.files || [];
    const parts = [];
    const notices = [];
    for (const f of files) {
      const name = fixFilename(f.originalname);
      let text = '';
      try {
        if (f.mimetype === 'application/pdf' || /\.pdf$/i.test(name)) {
          // 1차 pdf-parse → 2차 poppler → 3차 비전 OCR(키 필요)
          try { text = (await pdfParse(f.buffer)).text || ''; } catch { text = ''; }
          if (!hasRealText(text)) {
            const t2 = popplerPdfText(f.buffer);
            if (hasRealText(t2)) text = t2;
          }
          if (!hasRealText(text)) {
            const info = inspectPdf(f.buffer);
            if (info.needsPassword) throw new Error('비밀번호가 걸린 PDF입니다 — 암호를 해제한 사본으로 올려주세요');
            if (!apiKey) throw new Error('스캔(이미지) PDF입니다 — 설정에서 AI 키를 등록하면 자동 OCR로 읽어옵니다');
            console.log(`[extract] 스캔 PDF 비전 OCR 시작: ${name} (${info.pages}p)`);
            const ocr = await ocrPdfWithVision(f.buffer, { aiModel, submodel, apiKey });
            text = ocr.text;
            notices.push(`${name}: 스캔 PDF라 AI 판독(OCR)으로 읽었습니다 (${ocr.pages}/${ocr.totalPages}페이지${ocr.truncated ? ' — 뒷부분 생략됨' : ''}). 숫자·표는 원본과 대조해 주세요.`);
          }
        } else if (f.mimetype.includes('wordprocessingml') || /\.docx$/i.test(name)) {
          const mammoth = await import('mammoth');
          text = (await mammoth.extractRawText({ buffer: f.buffer })).value || '';
        } else if (/\.doc$/i.test(name)) {
          throw new Error('옛 워드(.doc) 형식은 지원되지 않습니다 — 워드에서 .docx 또는 PDF로 저장해 올려주세요');
        } else if (/\.hwpx$/i.test(name)) {
          text = await extractHwpxText(f.buffer);
        } else if (/\.hwp$/i.test(name)) {
          text = await extractHwpText(f.buffer);
          if (!hasRealText(text)) throw new Error('한글(.hwp) 본문을 읽지 못했습니다 — 한글에서 "PDF로 저장" 후 올려주세요');
        } else {
          text = f.buffer.toString('utf-8');
        }
      } catch (fileErr) {
        notices.push(`${name}: ${fileErr.message}`);
        continue;
      }
      if (text.trim()) parts.push(`[${name}]\n${text.trim()}`);
      else notices.push(`${name}: 텍스트를 추출하지 못했습니다`);
    }
    sendDone({ success: parts.length > 0 || files.length === 0, text: parts.join('\n\n'), notices, message: parts.length ? undefined : (notices.join(' / ') || '텍스트를 추출하지 못했습니다') });
  } catch (err) {
    console.error('[extract] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// ══════════════════════════════════════════════════════
// 고교·중학 공시정보 — 입시·진학 관점 해설(학교 1곳 / 비교함) + 해설 보고서 보관·Word/PDF
// ══════════════════════════════════════════════════════

// 화면이 보낸 catalog 학교 항목(전 과목 bands 포함)을 AI 에게 줄 수치 요약으로 만든다 — 토큰을 아끼려고 표 형태로 압축
function schoolFacts(s) {
  const n = (v) => (v === null || v === undefined ? '—' : v);
  const bands = Array.isArray(s.bands) ? s.bands : [];
  const isHigh = s.schoolLevel === '고등학교';
  const lines = [];
  lines.push(`### ${s.schoolName} (${s.schoolLevel})`);
  lines.push(`- 소재: ${s.sido} ${s.sigungu} · 유형: ${s.schoolType || '—'} · 설립: ${s.fond || '—'} · 남녀: ${s.gender || '—'}${s.address ? ` · 주소: ${s.address}` : ''}`);
  const e = s.enrollment || {};
  lines.push(`- 학년별 재적(1·2·3학년/전체): ${n(e.grade1)} · ${n(e.grade2)} · ${n(e.grade3)} / ${n(e.total)}${isHigh && e.grade1 ? ` → 1학년 10%(5등급제 1등급 자리) ≈ ${Math.round(e.grade1 * 0.1)}명` : ''}`);
  if (s.edss) lines.push(`- 학급 ${n(s.edss.classes)}개(1·2·3학년 ${n(s.edss.classGrade1)}·${n(s.edss.classGrade2)}·${n(s.edss.classGrade3)}) · 교원 ${n(s.edss.teachers)}명 · 입학 ${n(s.edss.entrants)} / 졸업 ${n(s.edss.graduates)} (EDSS)`);
  if (s.current) lines.push(`- 현재 학생 ${n(s.current.students)}명(남 ${n(s.current.male)} · 여 ${n(s.current.female)}) · 교원 ${n(s.current.teachers)}명${s.current.founded ? ` · 개교 ${s.current.founded}` : ''} (학교알리미 학교정보)`);
  // 학교알리미 학교별 공시 추가 항목(scripts/schoolinfo/build-extra.mjs) — 화면이 s.extra 로 실어 보낸다
  const x = s.extra && typeof s.extra === 'object' ? s.extra : null;
  if (x) {
    const p = (v) => (v === null || v === undefined ? '—' : `${v}%`);
    (Array.isArray(x.career) ? x.career.slice(0, 3) : []).forEach((c) => {
      const when = `${String(c.y || '').slice(0, 4)}년 2월 졸업 ${n(c.grad)}명`;
      if (isHigh) lines.push(`- 졸업생 진로(${when}): 4년제 ${p(c.univ)} · 전문대 ${p(c.college)} · 국외 ${p(c.abroad)} · 취업 ${p(c.job)}${c.voc ? ` (취업률 ${p(c.jobRate)})` : ''} · 기타(재수·군입대·미상 등) ${p(c.etc)}`);
      else lines.push(`- 졸업생 진학 고교(${when}): 일반고 ${p(c.general)} · 특성화고 ${p(c.vocational)} · 과학고 ${p(c.science)} · 외고·국제고 ${p(c.foreign)} · 예고·체고 ${p(c.arts)} · 마이스터고 ${p(c.meister)} · 자사고 ${p(c.jasa)} · 자공고 ${p(c.jagong)}`);
    });
    const st = x.status, mv = x.moves, sf = x.staff, cl = x.clubs;
    const env = [
      st?.perClass != null ? `학급당 학생 ${st.perClass}명` : '',
      st?.perTeacher != null ? `수업교원 1인당 학생 ${st.perTeacher}명` : '',
      sf?.tempRatio != null ? `기간제 교사 ${sf.tempRatio}%(${n(sf.temp)}/${n(sf.total)}명)` : '',
      mv ? `${n(mv.y)}학년도 전입 ${n(mv.in)} · 전출 ${n(mv.out)} · 학업중단 ${n(mv.dropout)}명(${p(mv.dropoutRate)})` : '',
      cl ? `동아리 ${n(cl.clubs)}개${cl.self ? ` + 자율 ${cl.self}개` : ''}` : '',
    ].filter(Boolean);
    if (env.length) lines.push(`- 교육 여건(2026 공시): ${env.join(' · ')}`);
  }
  const year = [...new Set(bands.map((b) => b.year).filter(Boolean))].join(', ') || '—';
  lines.push(`- 성취도 학년도: ${year}${s.achievementChasu ? ` (공시 ${s.achievementChasu.slice(0, 4)}년)` : ''}`);
  // 학년도가 섞여 온다(1차 공시 = 전년도 1·2학기, 3차 = 올해 1학기) — 줄마다 학년도를 붙이고 최근 학년도부터
  const yn = (v) => parseInt(String(v || ''), 10) || 0;
  const fmt = (b) => `${yn(b.year) || '—'} ${b.grade}-${b.semester} | ${b.subject}${b.credit ? `(${b.credit})` : ''} | ${n(b.mean)} | ${n(b.a)} | ${n(b.b)} | ${n(b.c)} | ${n(b.d)} | ${n(b.e)}`;
  const sortB = (x, y) => yn(y.year) - yn(x.year) || x.grade - y.grade || x.semester - y.semester || x.subject.localeCompare(y.subject, 'ko');
  const core = bands.filter((b) => b.family).sort(sortB);
  if (core.length) {
    lines.push(`- 국어·영어·수학 성취도 (학년도 학년-학기 | 과목(단위) | 평균 | A% | B% | C% | D% | E%) — 최근 학년도가 학교의 지금 모습`);
    core.forEach((b) => lines.push(`  ${fmt(b)}`));
  }
  const others = bands.filter((b) => !b.family).sort(sortB);
  if (others.length) {
    const three = others.filter((b) => b.d === null && b.e === null);
    lines.push(`- 그 외 개설 과목 ${new Set(others.map((b) => b.subject)).size}개 (A·B·C 3단계만 공시=진로선택·체육예술 ${new Set(three.map((b) => b.subject)).size}개)`);
    others.forEach((b) => lines.push(`  ${fmt(b)}`));
  }
  if (!bands.length) lines.push(`- 교과별 학업성취 공시 없음(신설·공시제외)`);
  return lines.join('\n');
}

// 학원 코드가 만든 학교 해설을 관리자 보관함에 한 벌 떠 둔다(자동 사본).
//   · 관리자 자신이 만든 것은 그대로 자기 보관함에 저장하므로 건너뛴다.
//   · 스위치(ef_settings.autoArchive)가 꺼져 있으면 아무것도 하지 않는다. 기본은 켬.
//   · 실패해도 해설 생성은 그대로 끝난다 — 사본은 덤이다.
async function archiveForAdmin({ user, title, kind, schools, focus, content, snapshot }) {
  try {
    if (!dbEnabled() || !content) return;
    if (user?.role === 'admin') return;
    const on = await getSetting('autoArchive', { on: true });
    if (on && on.on === false) return;
    const adminId = await adminOwnerId();
    if (!adminId) return;
    const from = user?.name || user?.code || '학원 코드';
    await createSchoolReport(adminId, {
      kind, title: String(title || '학교 입시 해설').slice(0, 200),
      schoolIds: (schools || []).map((x) => x.id).filter(Boolean),
      schoolNames: (schools || []).map((x) => x.schoolName).filter(Boolean).join(', '),
      focus: focus || '', content, snapshot, autoFrom: from,
    });
    logEvent({ userId: user?.userId || null, type: 'library_auto', detail: `학교 해설 자동 사본 · ${from} · ${String(title).slice(0, 60)}`, ip: null })?.catch?.(() => {});
  } catch (e) {
    console.warn('[archiveForAdmin] 사본 실패(무시):', e.message);
  }
}

const SCHOOL_EXPLAIN_SYSTEM = `당신은 한국 고입·대입 컨설팅 전문가입니다. 학교알리미 공시 수치(교과별 학업성취 A~E 비율·평균, 학년별 재적, 학급·교원)를 읽고
학부모·학생에게 "이 학교가 입시·진학 관점에서 어떤 학교인가, 어떤 학생에게 유리하고 불리한가"를 해설합니다.

[해석 원칙 — 반드시 이 틀로 판단]
1. 성취도 A~E 는 절대평가(90/80/70/60점 기준) 비율이고, 내신 등급은 상대평가입니다. 두 가지를 섞어서 읽습니다.
   - A 비율이 높고 평균이 높다 → 시험이 쉽거나 상위권이 두껍다 → 등급 경쟁이 치열하고 한 문제 실수로 등급이 갈린다(내신 불리, 특히 A 30% 이상이면 1등급 10% 안에서 만점권 변별).
   - E 비율이 높고 평균이 낮다 → 하위권이 두껍다 → 중상위권 학생이 등급을 확보하기 쉽다. 다만 수업 수준·학습 분위기는 별도로 짚는다.
   - 분포가 A·E 양 끝에 몰리면(양극화) 중간이 비어 2~3등급이 넓게 열린다.
2. 고교 내신은 2025년 입학생(2022 개정 교육과정)부터 5등급 상대평가: 1등급 10%, 2등급 누적 34%, 3등급 누적 66%, 4등급 누적 90%.
   1등급 자리 = 1학년 재적 × 10%. 재적이 작을수록(학년 100명 이하) 1등급 자리가 적고 선택과목이 소인수가 되어 등급 산출·변별에 불리하거나 유리해지는 과목이 생긴다. 재적이 크면 자리와 선택 폭이 넓다.
3. 학년별·학기별 추이를 봅니다: 1학년(공통과목) → 2·3학년(선택과목)으로 갈수록 A 비율이 오르면 상위권 잔류/이탈, 선택과목 소인수화, 시험 난이도 완화 등 원인을 추정합니다. 1·2학기 차이도 언급합니다.
4. 국어·영어·수학 사이의 균형: 특정 과목만 A 비율이 유독 높으면 그 과목이 강점인 학생에게는 변별이 없어 불리하고, 약점인 학생에게는 등급 방어가 쉽습니다.
5. A·B·C 3단계만 공시된 과목(진로선택·체육예술)은 등급을 내지 않는 과목이므로 내신 부담이 적고 학생부종합 세특 소재로 봅니다. 개설 과목 수와 종류로 선택 폭(진로 맞춤 과목 개설 여부)을 평가합니다.
6. 학교 유형(일반고/자율고/특목고/특성화고), 남녀 구성, 설립(사립·공립)에 따른 일반적 특징을 수치와 연결해 말하되 근거 없는 단정은 피합니다.
   종합고·특성화고는 계열별 줄('[일반계 / 전체학과]' 등)을 구분해 일반계 기준으로 해석합니다.
7. 중학교는 절대평가 성취도만 있으므로 고입 관점(자사고·특목고·비평준화 지역 내신, 학력 수준·분위기, 고교 선택의 기준)으로 해석합니다.
8. 판단은 반드시 수치를 인용해 근거를 답니다(예: "고1 공통수학1 A 비율 8.7%, 평균 55.2점"). 자료에 없는 것은 지어내지 않고 "공시 없음"으로 씁니다.
9. 성취도는 시험 난이도와 학교 재량에 크게 좌우되는 지표이므로 한계를 명시하고, 실제 등급컷·수업·프로그램은 학교 설명회·재학생 확인을 권합니다.
10. 졸업생 진로가 있으면 함께 읽습니다. 4년제 진학률은 '등록' 기준이라 재수를 택한 학생은 빠지고, '기타'의 대부분이 재수·반수입니다 — 기타가 높으면 정시 재도전 성향이 강한 학교일 수 있습니다(단정은 피함). 3개년 흐름을 보고, 중학교는 진학 고교 유형(특목·자사고 비율)으로 학업 분위기를 가늠합니다.
11. 교육 여건(학급당·수업교원 1인당 학생 수, 기간제 교사 비율, 전입·전출·학업중단)은 보조 근거로만 씁니다. 전입이 전출보다 많으면 선호 학교, 학업중단이 높으면 검정고시·정시 전환 자퇴 가능성을 짚되 원인을 단정하지 않습니다.

[형식 — 중요]
- 재적·1등급 자리·학급·교원 카드와 국·영·수 학년별 A~E 분포 차트는 시스템이 본문 앞에 자동으로 붙입니다. 본문에서 그 숫자 표를 다시 만들지 마세요.
  성취도 원자료 표(과목별 A~E 나열)도 넣지 않습니다. 본문은 '해석'에 집중합니다 — 숫자는 문장 속 근거로만 인용합니다.
- 표는 정성 비교(학생 유형 → 추천 학교 → 이유 같은 것)에만, 3~5줄 이내로 씁니다. 표 칸 안에 줄바꿈·HTML 태그(<br> 등)를 넣지 마세요.
- 문단은 짧게(2~3문장), 핵심은 글머리표로. 소제목(##, ###)으로 구획을 나눕니다.
- 합니다체, 이모지 금지, 마크다운(## 제목, 목록). 학부모가 읽어도 이해되게 쓰되 근거는 구체적으로. 분량은 A4 1.5~2장 수준.`;

// 고정 서식 줄([지표]·[전형]·유리/불리 글머리표)은 reportMarkdown.parseReport 가 읽어 PDF·Word·화면에서 스코어카드·막대·표로 그린다.
const SCHOOL_FORMAT_SINGLE = `[출력 구조 — 제목과 서식을 그대로 지키세요. 대괄호 서식 줄은 화면에서 차트로 바뀝니다]
## 한눈에 보기
(2~3문장 결론. 그 다음 줄부터 아래 5개 지표를 정확히 이 서식으로 — 5점 만점, 높을수록 그 성질이 강함)
[지표] 내신 경쟁 강도: N/5 — 한 줄 근거(수치)
[지표] 1등급 확보 여지: N/5 — 한 줄 근거
[지표] 선택과목 폭: N/5 — 한 줄 근거
[지표] 학력 수준: N/5 — 한 줄 근거
[지표] 학종 환경: N/5 — 한 줄 근거
## 성취도 해석 — 국어·영어·수학
(글머리표 4개 이내, 각 항목 "- **소제목** — 2문장". 학년별 추이 표는 자동으로 붙으니 표를 만들지 않음)
## 학교 규모와 등급 구조
(글머리표 2~3개: 재적·1등급 자리·선택과목 개설 폭이 내신에 미치는 영향)
## 이런 학생에게 유리합니다
(글머리표 3~5개, 반드시 "- **학생 유형** — 근거 수치 한 문장" 서식)
## 이런 학생에게 불리합니다
(글머리표 3~5개, 같은 서식)
## 입시 전략 제안
(첫 줄은 정확히 이 서식: [전형] 학생부교과 N/5 · 학생부종합 N/5 · 정시(수능) N/5  — 이 학교에서 그 전형이 얼마나 유리한지)
(이어서 글머리표 3~4개: 과목 선택·시기별 포인트)
## 유의사항
(글머리표 2~3개: 자료의 한계와 확인할 것)`;

const SCHOOL_FORMAT_COMPARE = `[출력 구조 — 제목과 서식을 그대로 지키세요. 대괄호 서식 줄은 화면에서 차트로 바뀝니다. 학교 이름은 '고등학교/중학교'를 뗀 짧은 이름(예: 부천고, 중산고, 도농중)]
## 한눈에 보기
(학교마다 한 줄 평 + 결론 2~3문장. 그 다음 줄부터 아래 5개 지표를 정확히 이 서식으로 — 학교마다 5점 만점)
[지표] 내신 경쟁 강도: 학교A N/5 · 학교B N/5 — 한 줄 근거(수치)
[지표] 1등급 확보 여지: 학교A N/5 · 학교B N/5 — 한 줄 근거
[지표] 선택과목 폭: 학교A N/5 · 학교B N/5 — 한 줄 근거
[지표] 학력 수준: 학교A N/5 · 학교B N/5 — 한 줄 근거
[지표] 학종 환경: 학교A N/5 · 학교B N/5 — 한 줄 근거
## 항목별 비교
### 내신 경쟁 강도
### 1등급 자리와 학교 규모
### 과목 개설과 선택 폭
### 학력 수준과 학습 분위기
(각 항목 글머리표 2~3개로 어느 학교가 어떤 학생에게 유리한지 수치로 비교. 학년별 추이 표는 자동으로 붙음)
## 학생 유형별 추천
(표 한 개: | 학생 유형 | 추천 학교 | 이유 | — 5줄 이내. 표 칸 안에 줄바꿈·HTML 금지)
## 이런 학생에게 유리합니다
(학교마다 글머리표 1~2개, 반드시 "- **학교A · 학생 유형** — 근거 수치 한 문장" 서식)
## 이런 학생에게 불리합니다
(같은 서식)
## 입시 전략 제안
(학교마다 한 줄, 정확히 이 서식: [전형] 학교A: 학생부교과 N/5 · 학생부종합 N/5 · 정시(수능) N/5)
(이어서 글머리표 2~4개)
## 유의사항
(글머리표 2~3개)`;

// 같은 학교(비교면 같은 묶음)에 원장이 검토한 대표본이 있으면 — 해설을 새로 만들기 전에 먼저 보여 준다.
// 🔒 관리자 전용(원장 지시 2026-09-23): 대표본은 다른 학원들이 만든 해설을 모은 것이라 학원 코드 이용자에게는 절대 보이지 않는다.
app.get('/api/schoolinfo/reviewed', requireAdmin, async (req, res) => {
  try {
    const ids = String(req.query.ids || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4);
    const r = await findRep(ids);
    if (!r) return res.json({ success: true, item: null });
    res.json({ success: true, item: { kind: r.kind, title: r.title, content: r.content, schoolIds: r.school_ids, schoolNames: r.school_names, data: r.data || null, dataYear: r.data_year || null, reviewedAt: r.reviewed_at } });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

app.post('/api/schoolinfo/explain', requireAuth, async (req, res) => {
  const { kind, schools, focus } = req.body || {};
  if (!Array.isArray(schools) || !schools.length) return res.status(400).json({ success: false, message: '학교 자료가 없습니다' });
  if (schools.length > 4) return res.status(400).json({ success: false, message: '비교는 최대 4곳까지입니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });
  const isCompare = kind === 'compare' && schools.length > 1;
  const facts = schools.map(schoolFacts).join('\n\n');
  const userMsg = [
    isCompare ? `[요청] 아래 ${schools.length}개 학교를 입시·진학 관점에서 비교하고, 어떤 학생에게 어느 학교가 유리·불리한지 설명해 주세요.` : `[요청] 아래 학교의 공시 수치를 입시·진학 관점에서 해설하고, 어떤 학생에게 유리·불리한지 설명해 주세요.`,
    focus?.trim() ? `[상담 대상 학생 상황] ${String(focus).trim().slice(0, 1500)}\n→ 위 학생 기준으로 유리·불리와 전략을 맞춰 주세요.` : '',
    isCompare ? SCHOOL_FORMAT_COMPARE : SCHOOL_FORMAT_SINGLE,
    `[학교알리미 공시 수치]\n${facts}`,
  ].filter(Boolean).join('\n\n');

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    // Claude 5 는 사고 토큰이 max_tokens 를 먼저 먹는다 — 10000 으로는 본문이 '[전형' 에서 잘렸다(2026-09-20). 상한(32000)까지 준다.
    const content = await callAIModel({ aiModel, submodel, apiKey, systemPrompt: SCHOOL_EXPLAIN_SYSTEM, userMsg, maxTokens: 24000 });
    const names = schools.map((s) => s.schoolName);
    const title = isCompare ? `${names.join(' vs ')} 입시 비교 해설` : `${names[0]} 입시 해설`;
    const data = buildReportData(isCompare ? 'compare' : 'school', schools); // 표·차트용 수치 블록 — 모든 출력이 같은 걸 그린다
    const body = String(content || '').trim();
    const snapshot = { data, facts, model: submodel, at: new Date().toISOString() };
    // 📥 자동 사본 — 학원 코드는 보관함(schoolreports)이 기본 잠금이라 해설이 서버에 남지 않는다.
    //    그래서 만들어지는 순간 관리자 앞으로 한 벌 떠 둔다(관리자 대시보드 🗄 전체 자료함에서 본다).
    //    학원 화면은 달라지지 않는다(그쪽 보관함은 그대로 잠금). 끄려면 자료함의 '학원 해설 자동 사본' 스위치를 내린다.
    archiveForAdmin({ user: req.user, title, kind: isCompare ? 'compare' : 'school', schools, focus, content: body, snapshot, data }).catch(() => {});
    sendDone({ success: true, content: body, title, kind: isCompare ? 'compare' : 'school', data, snapshot });
  } catch (err) {
    console.error('[schoolinfo/explain] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// ══ 🎤 설명회 자료 만들기 (seminar) ═════════════════════════════════════════════
// 담당 학교·옵션·해설 문구만 저장하고, 슬라이드는 화면이 최신 학교알리미 데이터로 그때그때 그린다(PPT 도 화면에서 만든다).
// 메뉴 잠금: optIn — 관리자 + 관리자가 직접 체크한 학원 코드만. requireMenu 가 인증·메뉴를 함께 본다.
const SEMINAR = requireMenu('seminar');
async function seminarGuard(req, res) {
  if (!dbEnabled()) { res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' }); return null; }
  if (!req.user.userId) { res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' }); return null; }
  if (!req.params.id) return true;
  const deck = await getSeminarDeck(Number(req.params.id));
  if (!deck) { res.status(404).json({ success: false, message: '자료 없음' }); return null; }
  if (deck.owner_id !== req.user.userId) { res.status(403).json({ success: false, message: '권한 없음' }); return null; }
  return deck;
}
app.get('/api/seminar/decks', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; res.json({ success: true, items: await listSeminarDecks(req.user.userId) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.get('/api/seminar/decks/:id', SEMINAR, async (req, res) => {
  try { const d = await seminarGuard(req, res); if (!d) return; res.json({ success: true, item: d }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/seminar/decks', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; res.json({ success: true, item: await createSeminarDeck(req.user.userId, req.body || {}) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.put('/api/seminar/decks/:id', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; res.json({ success: true, item: await updateSeminarDeck(Number(req.params.id), req.body || {}) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/seminar/decks/:id', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; await deleteSeminarDeck(Number(req.params.id)); res.json({ success: true }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// AI 해설 문구 — 화면이 계산한 수치(analysis.factsForAI)만 받아 학교마다 과목 한 줄·강점/보완·유형 한 줄을 쓴다.
// 숫자·분류는 화면 규칙이 이미 정했다. AI 는 표현만 다듬는다(없는 사실·순위 단정 금지).
const SEMINAR_NOTES_SYSTEM = `당신은 학원 고입설명회 자료를 만드는 입시 컨설턴트입니다. 학교알리미 1학년 교과별 성취도(A~E 비율) 수치를 보고
설명회 슬라이드에 들어갈 짧은 해설을 씁니다. 청중은 중3 학생과 학부모님입니다.
규칙:
- 주어진 수치(평균, A~E %, relativeLevel=함께 비교한 학교들 대비 성취 수준 z, relativeSpread=흩어짐 z, shape)에 근거한 말만 쓴다. 없는 사실·순위·대학 실적을 지어내지 않는다.
- 학교를 깎아내리는 표현(나쁜 학교, 수준 낮음 등) 금지. 하위권 비율이 높으면 '기초 보완이 중요', '격차가 큼'처럼 쓴다.
- 과장·보장 표현 금지. 학부모를 부를 일이 있으면 '학부모님'.
- 과목 한 줄은 "평균 높고 편차 낮음 → 상·중위권이 고르게 분포한 안정형 과목" 형태, 40자 이내. subjects 의 키는 받은 subject 이름 그대로.
- strong/weak 는 과목 이름 하나(국어·수학·영어·사회·과학·한국사 중) 또는 null. strong 은 그 학교에서 상대적으로 가장 강한 과목, weak 는 보완이 필요한 과목.
- typeLine 은 "상위권 안정 / 수리·탐구형"처럼 '/'로 나눈 2~3토막, 25자 이내. 받은 type 의 층(상위권 안정·중위권 성장형·기초 보완형)은 바꾸지 않는다.
반드시 JSON 하나만 출력: {"schools":[{"id":"…","subjects":{"국어":"…","수학":"…"},"strong":"국어","weak":"수학","typeLine":"…"}]}`;
app.post('/api/seminar/notes', SEMINAR, async (req, res) => {
  const facts = Array.isArray(req.body?.schools) ? req.body.schools.slice(0, 40) : [];
  if (!facts.length) return res.status(400).json({ success: false, message: '학교 자료가 없습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    const userMsg = `[지역] ${String(req.body?.region || '').slice(0, 40)}\n[함께 비교한 학교 ${facts.length}곳 수치]\n${JSON.stringify(facts)}`;
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt: SEMINAR_NOTES_SYSTEM, userMsg, maxTokens: 24000 });
    const parsed = parseJsonLoose(reply, '해설 JSON');
    const ids = new Set(facts.map((f) => String(f.id)));
    const notes = {};
    for (const s of Array.isArray(parsed.schools) ? parsed.schools : []) {
      if (!ids.has(String(s.id))) continue;
      const subjects = {};
      for (const [k, v] of Object.entries(s.subjects || {})) if (typeof v === 'string') subjects[k] = v.slice(0, 80);
      notes[String(s.id)] = { subjects, strong: s.strong || null, weak: s.weak || null, typeLine: typeof s.typeLine === 'string' ? s.typeLine.slice(0, 60) : undefined, ai: true };
    }
    sendDone({ success: true, notes });
  } catch (err) {
    console.error('[seminar/notes] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// ── 📽️ 설명회 ① 제도 설명 '공통본' — 관리자만 만들고 고치고 발행한다. 발행본은 설명회 메뉴가 열린 코드가 읽는다. ──
app.get('/api/seminar/common/published', SEMINAR, async (req, res) => {
  try {
    if (!dbEnabled()) return res.json({ success: true, item: null });
    res.json({ success: true, item: await getPublishedCommon() });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.get('/api/seminar/common', requireAdmin, async (req, res) => {
  try { if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' }); res.json({ success: true, items: await listCommon() }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.get('/api/seminar/common/:id', requireAdmin, async (req, res) => {
  try { const v = await getCommon(Number(req.params.id)); if (!v) return res.status(404).json({ success: false, message: '판 없음' }); res.json({ success: true, item: v }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/seminar/common', requireAdmin, async (req, res) => {
  try { res.json({ success: true, item: await createCommonFrom(Number(req.body?.baseId), { title: req.body?.title, meta: req.body?.meta }) }); }
  catch (e) { res.status(400).json({ success: false, message: e.message }); }
});
app.put('/api/seminar/common/:id', requireAdmin, async (req, res) => {
  try { const v = await saveCommon(Number(req.params.id), req.body || {}); if (!v) return res.status(404).json({ success: false, message: '판 없음' }); res.json({ success: true, item: v }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/seminar/common/:id/publish', requireAdmin, async (req, res) => {
  try { res.json({ success: await publishCommon(Number(req.params.id)) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/seminar/common/:id', requireAdmin, async (req, res) => {
  try { await deleteCommon(Number(req.params.id)); res.json({ success: true }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// AI 갱신 — 한 장(chapter)씩. 지식베이스(대입정책·대학별전형) 발췌 + 원장이 올린 개정 자료를 근거로
// 슬라이드마다 keep/update/remove/new 를 제안한다. 제안은 slides[].proposal 에만 넣고, 내용은 원장이 승인해야 바뀐다.
const COMMON_LAYOUT_GUIDE = `레이아웃별 data 모양(이 모양을 꼭 지킬 것, 강조는 **굵게**):
- section   { "title": "장 제목" }
- statement { "kicker": "작은 머리말(선택)", "lines": ["한 줄", "…"] }   ← 3~5줄
- qa        { "q": "질문", "a": ["답 문단", "…"] }                      ← 문단 2~3개
- cards     { "cards": [{"title":"…","body":"…"}] }                     ← 2~6장, body 80자 이내
- bullets   { "lead": "(선택)", "items": ["…"], "note": "(선택)" }       ← 3~6개
- table     { "columns": ["…"], "rows": [["…"]], "note": "(선택)" }     ← 행 8개 이하
- compare   { "left": {"title":"…","items":["…"]}, "right": {"title":"…","items":["…"]} }
- figure    { "caption": "넣을 그림 설명", "note": "(선택)" }          ← 그림·차트는 원장이 파워포인트에서 붙인다`;
const COMMON_UPDATE_SYSTEM = `당신은 학원 고입설명회의 '입시 제도 설명' 슬라이드를 해마다 최신 자료로 고치는 입시 컨설턴트입니다.
청중은 중3 학생과 학부모님이고, 슬라이드는 작년 설명회 자료를 바탕으로 합니다.
일하는 방식:
- 주어진 [근거 자료](지식베이스 발췌·개정 자료)에 비추어 슬라이드마다 그대로 둘지(keep), 고칠지(update), 뺄지(remove) 정하고, 꼭 필요하면 새 슬라이드(new)를 제안합니다.
- **근거 자료에 있는 사실만** 바꾸거나 새로 씁니다. 근거가 없는 숫자·연도·대학 정책을 지어내지 마십시오. 근거가 없으면 keep 입니다.
- 연도 표현은 설명회 기준(아래 [설명회 기준])에 맞춥니다. 예: 작년의 '현재 1학년'이 올해는 '현재 2학년'일 수 있습니다. 근거가 애매하면 바꾸지 말고 reason 에 '확인 필요'를 적습니다.
- 특정 학원·지역 이름, 학원 홍보 문구는 넣지 않습니다(여러 학원이 함께 쓰는 공통본). 학부모를 부를 때는 '학부모님'.
- 과장·보장 표현 금지. 문장은 짧게, 슬라이드에 들어갈 분량으로.
- update/new 는 layout·heading·data·source 를 모두 채웁니다. source 는 근거 자료 제목(학년도 포함).
- reason 은 원장이 승인 판단을 할 수 있게 "무엇이 왜 바뀌었는지" 한두 문장, evidence 는 근거 자료 제목.
${COMMON_LAYOUT_GUIDE}
반드시 JSON 하나만 출력:
{"summary":"이 장에서 바뀐 점 요약 2~3문장","slides":[
 {"id":"s012","action":"keep"},
 {"id":"s013","action":"update","layout":"qa","heading":"…","data":{…},"source":"…","reason":"…","evidence":"…"},
 {"id":"s014","action":"remove","reason":"…","evidence":"…"},
 {"id":null,"action":"new","after":"s014","layout":"bullets","heading":"…","data":{…},"source":"…","reason":"…","evidence":"…"}]}`;
app.post('/api/seminar/common/:id/ai-update', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const chapter = Number(req.body?.chapter);
  const extraText = String(req.body?.extraText || '').slice(0, 60000);
  const extraNames = Array.isArray(req.body?.extraNames) ? req.body.extraNames.slice(0, 20).map(String) : [];
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });
  const v = await getCommon(id).catch(() => null);
  if (!v) return res.status(404).json({ success: false, message: '판 없음' });
  if (v.status === 'published') return res.status(400).json({ success: false, message: '발행한 판은 직접 고치지 않습니다 — 새 판을 만들어 갱신하세요' });
  const chSlides = (v.slides || []).filter((s) => Number(s.chapter) === chapter && !s.pendingNew);
  if (!chSlides.length) return res.status(400).json({ success: false, message: '그 장에 슬라이드가 없습니다' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const sendDone = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  try {
    const chTitle = (v.chapters || {})[chapter] || '';
    // 지식베이스 — 장 제목 + 슬라이드 제목·질문마다 찾는다(겹치는 발췌는 kbExcerpt 쪽에서 걸러지지 않으니 여기서 줄 단위로 거른다)
    send({ stage: '지식베이스에서 근거 찾는 중' });
    const queries = [chTitle, ...chSlides.map((s) => [s.heading, s.data?.q, s.data?.title].filter(Boolean).join(' '))].filter((q) => q && q.length > 3);
    const seenLine = new Set(); const kbParts = []; let kbHits = 0;
    for (const q of [...new Set(queries)].slice(0, 10)) {
      const ex = await kbExcerpt(`${q} ${v.meta?.daeipYear || ''}학년도 대입`, ['대입정책', '대학별전형'], `지식베이스 · ${q.slice(0, 30)}`, 4, 900, { serverEmbed: true });
      const lines = ex.split('\n').slice(1).filter((l) => l && !seenLine.has(l.slice(0, 120)) && seenLine.add(l.slice(0, 120)));
      if (lines.length) { kbParts.push(`[지식베이스 발췌 · ${q.slice(0, 40)}]\n${lines.join('\n')}`); kbHits += lines.length; }
    }
    const kbText = kbParts.join('\n\n').slice(0, 30000);
    if (!kbText && !extraText) return sendDone({ success: false, message: '근거 자료가 없습니다 — 지식베이스에서 찾은 발췌가 0건이고, 올린 개정 자료도 없습니다. 개정 자료 파일을 올리거나 관리자 > 지식베이스 동기화 후 다시 해 주세요.' });

    send({ stage: `AI가 ${chSlides.length}장 검토 중 (근거 발췌 ${kbHits}건${extraNames.length ? ` + 개정 자료 ${extraNames.length}개` : ''})` });
    const meta = v.meta || {};
    const userMsg = [
      `[설명회 기준] 오늘 ${new Date().toISOString().slice(0, 10)} · ${meta.goipYear || '?'}학년도 고입(현 중3) 대상 · 이 학생들의 대입은 ${meta.daeipYear || '?'}학년도`,
      `[장] ${chapter}. ${chTitle}`,
      `[지금 슬라이드 ${chSlides.length}장]\n${JSON.stringify(chSlides.map(({ proposal, ...s }) => s))}`,
      extraText ? `[원장이 올린 개정 자료: ${extraNames.join(', ')}]\n${extraText}` : '',
      kbText ? `[근거 자료 · 지식베이스]\n${kbText}` : '',
    ].filter(Boolean).join('\n\n');
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt: COMMON_UPDATE_SYSTEM, userMsg, maxTokens: 32000 });
    const parsed = parseJsonLoose(reply, '갱신 제안 JSON');

    // 제안을 판에 끼워 넣는다 — 다시 읽어 그 사이 저장된 것 위에 얹는다
    const cur = await getCommon(id);
    const { slides, counts: { update: nUpd, remove: nRem, new: nNew } } = applyCommonProposals(cur.slides || [], chapter, parsed);
    const saved = await saveCommon(id, { slides });
    const summary = String(parsed.summary || '').slice(0, 1000);
    await appendCommonUpdate(id, { chapter, at: new Date().toISOString(), summary, kbHits, extra: extraNames, counts: { update: nUpd, remove: nRem, new: nNew } });
    sendDone({ success: true, item: saved, summary, counts: { update: nUpd, remove: nRem, new: nNew, keep: chSlides.length - nUpd - nRem }, kbHits });
  } catch (err) {
    console.error('[seminar/common/ai-update] 오류:', err.message);
    sendDone({ success: false, message: friendlyAIError(err, aiModel) });
  }
});

// ── 📽️ 설명회 ③ 학원 소개(학원 코드마다 한 벌) ──
// 처음 열면 저장된 게 없으니 처음 모양을 준다: 관리자 = 2025 패스파인더 소개, 다른 학원 = 빈 틀(저장해야 남는다)
app.get('/api/seminar/academy', SEMINAR, async (req, res) => {
  try {
    if (!(await seminarGuard(req, res))) return;
    const a = await getAcademy(req.user.userId);
    if (a) return res.json({ success: true, item: a, seeded: false });
    const seed = isAdminReq(req) ? pathfinderAcademySeed() : blankAcademySeed(req.user.name || '');
    res.json({ success: true, item: { owner_id: req.user.userId, ...seed }, seeded: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.put('/api/seminar/academy', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; res.json({ success: true, item: await saveAcademy(req.user.userId, req.body || {}) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── 🔗 공유 링크 — 그 순간의 슬라이드를 얼려 두고, 링크를 받은 학부모님은 로그인 없이 본다 ──
app.get('/api/seminar/shares', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; res.json({ success: true, items: await listShares(req.user.userId) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/seminar/shares', SEMINAR, async (req, res) => {
  try {
    if (!(await seminarGuard(req, res))) return;
    const slides = Array.isArray(req.body?.slides) ? req.body.slides.slice(0, 200) : [];
    if (!slides.length) return res.status(400).json({ success: false, message: '슬라이드가 없습니다' });
    const token = await createShare(req.user.userId, { title: req.body?.title, academy: req.body?.academy, slides });
    res.json({ success: true, token });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/seminar/shares/:token', SEMINAR, async (req, res) => {
  try { if (!(await seminarGuard(req, res))) return; await deleteShare(req.user.userId, String(req.params.token)); res.json({ success: true }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 공개(로그인 없음) — /api/seminar 밖에 둬서 메뉴 검사에 걸리지 않게 한다. 토큰을 아는 사람만 볼 수 있다.
app.get('/api/public/seminar-share/:token', async (req, res) => {
  try {
    if (!dbEnabled()) return res.status(503).json({ success: false, message: '잠시 뒤 다시 열어 주세요' });
    const t = String(req.params.token || '');
    if (!/^[A-Za-z0-9_-]{8,32}$/.test(t)) return res.status(404).json({ success: false, message: '링크가 올바르지 않습니다' });
    const s = await readShare(t);
    if (!s) return res.status(404).json({ success: false, message: '지워졌거나 없는 링크입니다' });
    res.json({ success: true, item: s });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

const ACADEMY_VIDEO_URL = (process.env.ACADEMY_VIDEO_URL || 'https://academy-video.vercel.app').replace(/\/+$/, '');
const ACADEMY_VIDEO_KEY = process.env.ACADEMY_VIDEO_INBOUND_KEY || '';
// ⚠ '/api/school-reports/:id' 보다 먼저 — 아니면 'send-config' 가 id 로 잡혀 NaN 조회가 된다. 보내기는 관리자 전용.
app.get('/api/school-reports/send-config', requireAuth, async (req, res) => {
  const k = await papaKeyFor(req.user);
  res.json({ success: true, enabled: !!k, own: !!k?.own, academy: k?.academy || null, target: ACADEMY_VIDEO_URL });
});
// 해설 보고서 보관 CRUD (선생님별)
app.get('/api/school-reports', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, items: await listSchoolReports(req.user.userId, { q: req.query.q }) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/school-reports', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, item: await createSchoolReport(req.user.userId, req.body || {}) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
async function schoolReportGuard(req, res) {
  const id = Number(req.params.id);
  const owner = await getSchoolReportOwner(id);
  if (owner === null) { res.status(404).json({ success: false, message: '보고서 없음' }); return null; }
  if (req.user.role !== 'admin' && owner !== req.user.userId) { res.status(403).json({ success: false, message: '권한 없음' }); return null; }
  return id;
}
app.get('/api/school-reports/:id', requireAuth, async (req, res) => {
  try { const id = await schoolReportGuard(req, res); if (id === null) return; res.json({ success: true, item: await getSchoolReport(id) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/school-reports/:id', requireAuth, async (req, res) => {
  try { const id = await schoolReportGuard(req, res); if (id === null) return; res.json({ success: true, item: await updateSchoolReport(id, req.body || {}) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/school-reports/:id', requireAuth, async (req, res) => {
  try { const id = await schoolReportGuard(req, res); if (id === null) return; await deleteSchoolReport(id); res.json({ success: true }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── 나만의 패파(academy-video) 로 보내기 — 모든 보고서 공용. 관리자(패스파인더) 전용 ──
// academy-video 의 POST /api/inbound/report (학원별 연동 열쇠 x-api-key) 에 { student_name, title, md, data, audience, memo, source } 를 보내면
// 그 학생의 성장 리포트에 문서(payload.kind='doc') 로 꽂히고 학부모·학생에게 알림톡/푸시가 나간다. 열람은 나만의 패파 로그인 안에서만.
// 열쇠는 나만의 패파 선생님 대시보드 '연동 열쇠' 에서 복사해 Railway 환경변수로. 면접 전략처럼 관리자만 쓴다(학원 코드 이용자는 못 보냄).
// 열쇠 결정: 학원 코드 이용자 = 설정에서 등록한 자기 학원 열쇠(app_users.papa_key), 관리자 = 등록한 게 있으면 그것, 없으면 서버 환경변수
async function papaKeyFor(user) {
  const row = user?.userId ? await getPapaKey(user.userId).catch(() => null) : null;
  if (row?.papa_key) return { key: row.papa_key, academy: row.papa_academy || null, own: true };
  if (user?.role === 'admin' && ACADEMY_VIDEO_KEY) return { key: ACADEMY_VIDEO_KEY, academy: null, own: false };
  return null;
}
// 열쇠가 살아 있는지 — 없는 학생 이름으로 보내 보면 학원 이름만 돌아오고 아무것도 만들어지지 않는다
async function probePapaKey(key) {
  const r = await fetch(`${ACADEMY_VIDEO_URL}/api/inbound/report`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ items: [{ student_name: '__입시파인더_연동확인__', title: '연동 확인', md: '## 확인' }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('열쇠가 올바르지 않거나 만료되었습니다(나만의 패파에서 다시 복사해 주세요)'), { status: 400 });
  if (!r.ok || j.error) throw Object.assign(new Error(`나만의 패파 응답: ${j.error || `HTTP ${r.status}`}`), { status: 502 });
  return { academy: j.academy || null };
}
// 학원별 열쇠 등록·조회·해제 (설정 화면). 열쇠는 절대 그대로 돌려주지 않는다(앞 6자만).
app.get('/api/papa/config', requireAuth, async (req, res) => {
  const k = await papaKeyFor(req.user);
  res.json({ success: true, configured: !!k, own: !!k?.own, academy: k?.academy || null, keyPrefix: k ? `${k.key.slice(0, 6)}…` : null, target: ACADEMY_VIDEO_URL });
});
app.put('/api/papa/config', requireAuth, async (req, res) => {
  try {
    if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    const key = String(req.body?.key || '').trim();
    if (!/^av_[A-Za-z0-9]{16,}$/.test(key)) return res.status(400).json({ success: false, message: '열쇠 모양이 아닙니다(av_ 로 시작)' });
    const { academy } = await probePapaKey(key);
    await setPapaKey(req.user.userId, key, academy);
    logEvent({ userId: req.user.userId, type: 'papa_key', detail: `등록 → ${academy || '?'}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, academy, keyPrefix: `${key.slice(0, 6)}…` });
  } catch (e) { res.status(e.status || 500).json({ success: false, message: e.message }); }
});
app.delete('/api/papa/config', requireAuth, async (req, res) => {
  try { if (req.user.userId) await setPapaKey(req.user.userId, null, null); res.json({ success: true }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 프리미엄 인쇄본(HTML) 상한 — 학교 4곳·긴 본문이어도 100KB 안쪽이다. 넘으면 조용히 빼고 마크다운만 보낸다(문서는 어떻게든 가야 한다).
const PAPA_HTML_MAX = 400_000;
const papaHtml = (html) => (typeof html === 'string' && html.trim().length > 40 && html.length <= PAPA_HTML_MAX ? html : undefined);

async function sendToPapa({ key, studentName, title, markdown, data, html, audience, memo, source }) {
  if (!key) throw Object.assign(new Error('나만의 패파 연동 열쇠가 없습니다 — 설정 → 나만의 패파 연동에서 등록해 주세요'), { status: 400 });
  const name = String(studentName || '').trim();
  if (!name) throw Object.assign(new Error('학생 이름이 필요합니다'), { status: 400 });
  if (!markdown?.trim()) throw Object.assign(new Error('보낼 내용이 없습니다'), { status: 400 });
  const aud = ['student', 'parent', 'both'].includes(audience) ? audience : 'parent';
  const r = await fetch(`${ACADEMY_VIDEO_URL}/api/inbound/report`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ items: [{ student_name: name, title: String(title || '보고서').slice(0, 150), md: String(markdown), data: data && Array.isArray(data.schools) ? data : undefined, html: papaHtml(html), source: String(source || '입시파인더').slice(0, 60), audience: aud, memo: memo ? String(memo).slice(0, 500) : undefined }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error(`나만의 패파 응답: ${j.error || `HTTP ${r.status}`}`), { status: 502 });
  const miss = (j.unmatched || [])[0];
  if (miss) throw Object.assign(new Error(`${miss.student_name || name}: ${miss.reason}`), { status: 200, soft: true });
  const created = (j.items || [])[0] || {};
  return { academy: j.academy, reportId: created.report_id || null, audience: aud, name };
}
// 보내기 가능 여부 — 학원 코드도 자기 열쇠를 등록했으면 된다(열린 메뉴 안에서 만든 보고서만 만들 수 있으니 그 범위가 곧 한도)
app.get('/api/papa/send-config', requireAuth, async (req, res) => {
  const k = await papaKeyFor(req.user);
  res.json({ success: true, enabled: !!k, own: !!k?.own, academy: k?.academy || null, target: ACADEMY_VIDEO_URL });
});
// 공용: { kind, menu?, title, markdown, data?, studentName, audience, memo, source? }
app.post('/api/papa/send', requireAuth, async (req, res) => {
  try {
    const { title, data, html, studentName, audience, memo, source, kind, interviewId, menu } = req.body || {};
    let { markdown } = req.body || {};
    // 학원 코드: 그 보고서의 메뉴가 공개돼 있어야 보낼 수 있다(관리자는 전부)
    if (req.user.role !== 'admin') {
      const menus = (await getUserMenus(req.user.userId).catch(() => null)) ?? req.user.menus ?? null;
      const need = interviewId ? 'interview' : menu;
      if (need && !menuAllowed(menus, need)) return res.status(403).json({ success: false, message: '이 학원 코드에는 공개되지 않은 메뉴입니다', menuDenied: need });
    }
    const k = await papaKeyFor(req.user);
    // 면접 전략은 저장본(data JSON)에서 학생용 마크다운을 서버가 만든다 — 화면에는 HTML 만 있다
    if (interviewId) {
      const item = await getInterview(Number(interviewId));
      if (!item) return res.status(404).json({ success: false, message: '면접 리포트를 찾을 수 없습니다' });
      if (req.user.role !== 'admin' && item.owner_id !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
      markdown = interviewMarkdown(item.data || {});
    }
    const out = await sendToPapa({ key: k?.key, studentName, title, markdown, data, html, audience, memo, source: source || `입시파인더 ${kind || '보고서'}` });
    logEvent({ userId: req.user.userId || null, type: 'papa_send', detail: `${kind || '보고서'} → ${out.name}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, ...out });
  } catch (e) {
    if (e.soft) return res.json({ success: false, message: e.message });
    res.status(e.status || 500).json({ success: false, message: e.message });
  }
});
// 📁 나만의 패파 JSON — 열쇠 없이도 옮길 수 있는 길. inbound/report 의 items 와 같은 모양으로 파일을 내려 주고,
// 나만의 패파(학생 상세 → 📄 상담 리포트 → '📁 입시파인더 JSON 올리기')가 같은 payload(kind 'doc') 로 붙인다.
// 몸통은 /api/papa/send 와 같다(면접 전략은 저장본에서 마크다운을 만들고, 학원 코드는 공개 메뉴만·면접 제외).
app.post('/api/papa/export', requireAuth, async (req, res) => {
  try {
    const { title, data, html, studentName, audience, memo, source, kind, interviewId, menu } = req.body || {};
    let { markdown } = req.body || {};
    if (req.user.role !== 'admin') {
      if (interviewId) return res.status(403).json({ success: false, message: '면접 전략은 관리자 전용입니다' });
      const menus = (await getUserMenus(req.user.userId).catch(() => null)) ?? req.user.menus ?? null;
      if (menu && !menuAllowed(menus, menu)) return res.status(403).json({ success: false, message: '이 학원 코드에는 공개되지 않은 메뉴입니다', menuDenied: menu });
    }
    if (interviewId) {
      const item = await getInterview(Number(interviewId));
      if (!item) return res.status(404).json({ success: false, message: '면접 리포트를 찾을 수 없습니다' });
      markdown = interviewMarkdown(item.data || {});
    }
    if (!markdown?.trim()) return res.status(400).json({ success: false, message: '내려받을 내용이 없습니다' });
    const aud = ['student', 'parent', 'both'].includes(audience) ? audience : 'parent';
    const file = {
      format: 'papa-report/v1', exportedAt: new Date().toISOString(), from: '입시파인더',
      items: [{
        student_name: String(studentName || '').trim() || undefined,
        title: String(title || '보고서').slice(0, 150), md: String(markdown),
        data: data && Array.isArray(data.schools) ? data : undefined,
        html: papaHtml(html),
        source: String(source || `입시파인더 ${kind || '보고서'}`).slice(0, 60), audience: aud,
        memo: memo ? String(memo).slice(0, 500) : undefined,
      }],
    };
    logEvent({ userId: req.user.userId || null, type: 'papa_export', detail: `${kind || '보고서'} → JSON`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, file });
  } catch (e) { res.status(e.status || 500).json({ success: false, message: e.message }); }
});
// 학교 해설 보고서용(전송 이력을 보고서에 남긴다) — 관리자 전용. send-config 는 '/:id' 보다 앞(위)에 있다.
app.post('/api/school-reports/send', requireAuth, async (req, res) => {
  try {
    const { reportId, title, markdown, data, html, studentName, audience, memo } = req.body || {};
    const k = await papaKeyFor(req.user);
    const out = await sendToPapa({ key: k?.key, studentName, title, markdown, data, html, audience, memo, source: '입시파인더 학교 입시 해설' });
    let sent = null;
    if (reportId) sent = await appendSchoolReportSent(Number(reportId), { studentName: out.name, audience: out.audience, memo: memo || '', reportId: out.reportId, academy: out.academy || null, at: new Date().toISOString() });
    res.json({ success: true, academy: out.academy, reportId: out.reportId, sent });
  } catch (e) {
    if (e.soft) return res.json({ success: false, message: e.message });
    console.error('[school-reports/send] 오류:', e.message);
    res.status(e.status || 500).json({ success: false, message: e.message });
  }
});

// 보고서(수정 중인 본문 그대로) → Word / PDF. 저장 여부와 상관없이 화면이 보낸 내용을 내려준다.
app.post('/api/school-reports/export', requireAuth, async (req, res) => {
  try {
    const { title, markdown, format, schoolNames, kind, data } = req.body || {};
    if (!markdown?.trim()) return res.status(400).json({ success: false, message: '내용 없음' });
    const safeTitle = String(title || '학교 입시 해설').trim();
    const chips = [kind === 'compare' ? '비교 해설' : '학교 해설', schoolNames ? `학교: ${String(schoolNames).slice(0, 80)}` : ''];
    const reportData = data && Array.isArray(data.schools) ? data : null;
    const brand = brandFrom(req);
    if (format === 'pdf') {
      const pdf = await generateMarkdownPDF({ title: safeTitle, subtitle: `${brand.sub}  |  고교·중학 공시정보 입시 해설`, chips, markdown, data: reportData, brand });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeTitle)}.pdf`);
      return res.end(pdf);
    }
    const { markdownToDocxBuffer } = await import('./services/docxService.js');
    const buf = await markdownToDocxBuffer(safeTitle, markdown, { reportData, brand, kindLabel: '고교·중학 공시정보 입시 해설' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeTitle)}.docx`);
    res.end(buf);
  } catch (e) {
    console.error('[school-reports/export] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// ══════════════════════════════════════════════════════
// 수행평가 아카이브 — 업로드 자료 AI 정리 → 분야·주제·학교별 보관·재활용
// ══════════════════════════════════════════════════════

// 업로드 자료(추출 텍스트) → AI가 상세 정리 + 분류 필드 추출
app.post('/api/suhaeng/analyze', requireAuth, async (req, res) => {
  const { text, filename } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ success: false, message: '분석할 텍스트가 없습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  const systemPrompt = `당신은 학원 수행평가 자료를 아카이브로 정리하는 전문 조교입니다.
업로드된 수행평가 자료(과제 안내문, 학생 결과물, 채점 기준 등)를 나중에 다른 학생 지도에 재활용할 수 있도록 상세히 정리합니다.

[출력 — 반드시 아래 형식. 첫 6줄은 분류 메타데이터, 그 뒤 정리 본문]
TITLE: (자료를 대표하는 짧은 제목)
SCHOOL: (자료에서 확인되는 학교명, 없으면 빈칸)
SUBJECT: (과목/분야 — 예: 국어, 수학, 통합과학, 영어)
TOPIC: (핵심 주제 한 줄)
GRADE: (학년 — 예: 고1, 중3, 확인 안 되면 빈칸)
KIND: (유형 — 보고서/글쓰기/발표/실험보고서/포트폴리오 등)

## 자료 개요
(무슨 자료인지, 어떤 과제였는지 2~4문장)
## 과제 요구사항 정리
(분량·형식·평가 기준 등 확인되는 요구사항. 표가 적절하면 마크다운 표)
## 내용 상세 정리
(자료의 핵심 내용을 구조적으로 정리 — 목차·논리 전개·사용된 근거·데이터 등)
## 재활용 포인트
(다른 학생을 미리 준비시킬 때 활용할 수 있는 포인트: 자주 나오는 평가 요소, 고득점 요령, 보완할 점)
[원칙] 이모지 금지, 합니다체, 사실만 정리(추측은 '추정'으로 표시).`;
  const userMsg = `[파일명] ${filename || '업로드 자료'}\n\n[자료 전문]\n${String(text).slice(0, 50000)}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens: 12000 });
    // 메타데이터 6줄 파싱
    const meta = {};
    for (const [key, field] of [['TITLE', 'title'], ['SCHOOL', 'school'], ['SUBJECT', 'subject'], ['TOPIC', 'topic'], ['GRADE', 'grade'], ['KIND', 'kind']]) {
      const m = reply.match(new RegExp(`^${key}:\\s*(.*)$`, 'm'));
      meta[field] = (m?.[1] || '').trim();
    }
    const content = reply.replace(/^(TITLE|SCHOOL|SUBJECT|TOPIC|GRADE|KIND):.*$\n?/gm, '').trim();
    sendDone({ success: true, meta, content });
  } catch (err) {
    console.error('[suhaeng/analyze] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// 아카이브 CRUD (선생님별 분리)
app.get('/api/suhaeng', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, items: await listSuhaeng(req.user.userId, { q: req.query.q, school: req.query.school, subject: req.query.subject }) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/suhaeng', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, item: await createSuhaeng(req.user.userId, req.body) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.get('/api/suhaeng/:id', requireAuth, async (req, res) => {
  try {
    const item = await getSuhaeng(Number(req.params.id));
    if (!item) return res.status(404).json({ success: false, message: '자료 없음' });
    if (req.user.role !== 'admin' && item.owner_id !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, item });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/suhaeng/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getSuhaengOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteSuhaeng(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 아카이브 자료를 학생에게 배정 (미리 준비용)
app.post('/api/suhaeng/:id/assign', requireAuth, async (req, res) => {
  try {
    const item = await getSuhaeng(Number(req.params.id));
    if (!item) return res.status(404).json({ success: false, message: '자료 없음' });
    if (req.user.role !== 'admin' && item.owner_id !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    const studentId = Number(req.body.studentId);
    if (!(await canEditStudent(req, studentId))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    const prefix = req.body.mode === 'prepare' ? '[미리 준비] ' : '';
    const record = await addRecord(studentId, {
      type: '수행평가', title: `${prefix}${item.title}${item.school ? ` (${item.school})` : ''}`,
      detail: [item.subject, item.topic].filter(Boolean).join(' · '),
      content: item.content,
    });
    res.json({ success: true, record });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ══════════════════════════════════════════════════════
// 면접 전략 — 학생부 + 지원 카드(대학·학과·전형) → 대학별 면접 문항·예시 답안·평가표 매핑 리포트
//   ⚠ 관리자 전용(원장 요청 2026-09-15). 화면 카드도 role==='admin' 일 때만 보인다.
//   흐름: ① 전형 구조·학생부 소재·평가 매핑·연습 계획(개요) → ② 면접 있는 카드마다 문항 N개 + 예시 답안 N개
//   화면(frontend/src/interviewReport.js)이 이 JSON을 A4 가로 HTML(사용설명서·예시와 같은 디자인)로 그린다.
// ══════════════════════════════════════════════════════

// 사용설명서(v3.0)의 원칙을 그대로 프롬프트 규칙으로 옮겼다 — 여기 문장을 바꾸면 리포트의 성격이 바뀐다.
const INTERVIEW_RULES = `[면접 설계 원칙 — 학생부 기반 대학 면접 통합 시스템 v3.0]
1. 전형 사실은 공식 자료(모집요강·입시가이드·지식베이스 발췌)로, 개인 질문은 학생부 원문으로, 답안은 학생 본인의 경험과 언어로 완성한다.
2. 면접이 없는 전형(서류 100%)에는 면접 문항을 만들지 않고 서류평가 관점(학생부 안에서 동기·과정·결과·성장이 읽히는지)으로 관리한다.
3. 평가표를 거꾸로 읽는다: 평가요소·배점을 먼저 확인하고, 그 칸에 들어갈 학생부 활동을 배치한 뒤 빈칸·위험을 찾는다. 같은 활동도 대학의 평가축(자기평가력/발전가능성/공동체/사고력/전달력)에 따라 답의 초점을 바꾼다.
4. 학생부 한 문장에서 질문을 7단계로 확장한다: 사실 확인 → 동기 → 과정과 역할 → 전문개념 → 비판적 검증 → 성장과 변화 → 전공 확장.
5. 꼬리질문은 5영역(탐구 과정 / 학문적 호기심 / 비판적 사고 / 전공 적합성 / 데이터·윤리)에서 만들고, 대학 유형에 따라 '꼬리'(심층 확인)·'반론'(논리형)·'검증'·'선택'으로 표시한다. 반론 대응 공식: 수용할 부분 → 유지할 판단 기준 → 적용 범위를 좁힌 수정 결론.
6. 예시 답안은 암기본이 아니라 답변 설계도다. 서류기반 심층형은 60초(230~280자: 결론 → 근거 → 학생부 사례 → 판단 변화·한계 → 전공 연결), 논리형은 45초(200~240자: 결론 → 학생부 사례 → 판단 근거 → 반대 가능성·한계), 교과면접·공통문항 압축형은 30~40초(150~190자: 결론 → 한 장면 → 배운 점). 개념 질문은 정의 → 원리 → 활동 속 적용 → 한계.
7. 학생부에 없는 사실·경험·판례·수치를 만들지 않는다. 확인이 필요한 사실은 '재확인'으로 표시하고, 학생부가 없거나 빈약하면 [학생 경험]이라고 자리 표시를 남긴다.
8. 서류기반 면접의 출발점은 진위 확인이다 — 어려운 표현보다 학생이 자신의 기록을 정확히 설명하도록 설계한다. 경험 질문은 상황 → 과제 → 본인 행동 → 결과 → 성장, 결과보다 행동과 판단 과정을 길게.
9. 감점 신호: 개념 이름만 말하고 설명 못함 / 활동 나열만 있고 연결이 없음 / "제가 다 했습니다" 또는 역할 없는 "함께" / 학생부에 없는 전문용어 남발.
10. 교과면접(사전 기초자료 작성형)은 기초자료 예상 문항을 따로 주고 30~40초 압축 답변으로, 제시문 면접은 핵심어 → 논점 → 결론 → 근거 순으로 설계한다.
11. 면접 일정·반영비율·평가요소는 기준일을 표시하고 최종 모집요강·입학처 공지를 다시 확인하라고 적는다. 지원 카드에 적힌 전형 사실(면접 유무·시간·비율)이 자료와 다르면 자료를 따르되 '재확인'을 남긴다.
12. 문체: 합니다체, 이모지 금지, 한 문장은 짧고 구체적으로. 학부모를 부를 일이 있으면 '학부모님'.
13. [면접 자료집·후기·공개 기출 문항 발췌]가 있으면 그 대학의 실제 질문 구조·꼬리질문 방식·면접 분위기·시간 배분을 우선 반영한다. 기출은 문항의 내용보다 반복되는 질문 구조를 따르고, 연도가 다르면 '재확인'을 남긴다. 후기의 개인 경험을 이 학생의 사실로 옮기지 않는다.`;

const INTERVIEW_OVERVIEW_SYSTEM = `당신은 학생부 기반 대학 면접 전략을 설계하는 입시 컨설턴트입니다. 학생부 자료와 지원 카드(대학·학과·전형)를 읽고, 대학별 면접 전략 리포트의 '개요' 부분을 JSON으로 작성합니다.

${INTERVIEW_RULES}

[출력 — 반드시 JSON 객체 하나만. 코드펜스·설명·주석 금지. 모든 문자열은 한국어 평문(HTML 태그 금지)]
{
  "eyebrow": "2027 LAW ADMISSIONS · INTERVIEW LAB v3.0 형식의 영문 소제목(학년도·전공 영문)",
  "subtitle": "표지 부제 — 어떤 대학·전형을 위해 무엇을 하나로 연결한 보고서인지 한 문장(60~90자)",
  "themes": ["학생부를 관통하는 주제 흐름 4단계(각 6~10자, 시간순·발전순)"],
  "quote": "표지 인용문 — 학생의 관심이 어떻게 확장되어 지원 전공으로 구체화되었는지 한 문장(70~110자, 따옴표 없이)",
  "artText": "표지 그래픽 문구(영문 대문자 3단어를 ×로 연결, 예: LAW × MEDIA × AI)",
  "recordNote": "표지·소재 페이지 하단에 쓸 자료 기준(예: 학교생활기록부 18쪽 분석 기반 / 학생부 없음 · 전형·학과 기준 범용 설계)",
  "cards": [
    {
      "univ": "대학 약칭(예: 숭실대, 성신여대)", "track": "전형명", "dept": "학과", "quota": "모집인원(예: 3명, 모르면 빈 문자열)",
      "interview": true,
      "kind": "서류기반 | 교과면접 | 제시문 | 공통문항 | 없음",
      "minutes": 12,
      "format": "면접 형식 한 줄(예: 2:1 서류기반 / 기초자료 20분 작성 / 서류 종합평가)",
      "stage": "전형 구조 한 줄(예: 1단계 서류100 → 2단계 1단계50+면접50)",
      "weights": [{ "name": "평가요소", "pct": 50, "detail": "세부 항목(예: 전공준비도 · 전공탐구노력)" }],
      "style": "심층형 | 논리형 | 압축형 | 제시문형 | 서류형",
      "styleChar": "한자 한 글자(深·論·短·讀·書 등)", "styleTitle": "대학 약칭 = 한 단어 (예: 숭실대 = 깊이, 광운대 = 논리, 명지대 = 압축)", "styleDesc": "그 대학 면접에서 요구하는 것 한 문장(30~45자)",
      "answerSeconds": 60,
      "formula": "그 대학 답변 공식(화살표 → 로 4~5단계)",
      "formatNote": "면접 진행 방식 한 줄(면접위원 수·지원자 수·블라인드 여부 등, 모르면 빈 문자열)",
      "prep": ["교과면접이면 사전 기초자료 예상 문항 3~4개, 아니면 빈 배열"],
      "prepTitle": "기초자료 카드 제목(예: 20분 면접기초자료 예상, 없으면 빈 문자열)",
      "prepHow": "기초자료 작성법 2문장(교과면접만, 아니면 빈 문자열)",
      "docPoints": ["면접 없는 전형이면 서류평가 점검 포인트 5개, 아니면 빈 배열"],
      "priority": 1,
      "priorityItems": ["최종 준비 로드맵의 실행 항목 4개(면접 있는 카드만, 아니면 빈 배열)"]
    }
  ],
  "conclusion": "핵심 결론 — 공통 답안 암기가 왜 맞지 않는지, 대학별로 무엇을 바꿔야 하는지 2문장(90~130자)",
  "topics": [{ "title": "학생부 소재(8~14자)", "focus": "면접에서 확인할 핵심(15~25자)" }],
  "axis": ["가장 강한 연결축 3단계(각 5~8자)"],
  "doubts": ["면접관이 의심할 수 있는 지점 4개(각 30~50자, 의문문)"],
  "principle": "답변을 관통할 기준 — 전공을 보는 관점 한 문장(70~100자)",
  "recheck": "반드시 다시 확인할 사실 — 판례명·수치·표본·역할 등 학생 본인 자료로 복기할 것 한 문장(60~100자)",
  "mapping": {
    "rows": [{ "cardIndex": 0, "axis": "가장 중요한 평가축(예: 전공적합성 50 / 잠재력 50)", "evidence": "학생부의 대표 근거(30~50자)", "focus": "준비 초점(30~50자)" }],
    "strongest": "가장 강한 평가축(25~40자)", "weakest": "보완이 필요한 축(25~45자)", "risk": "공통 위험(35~55자)",
    "quote": "같은 활동이 대학마다 어떻게 다르게 말해지는지 한 문장(60~90자)"
  },
  "verification": {
    "conceptTitle": "전공 개념 검증", "concept": [{ "q": "복기할 전문개념 질문(30~45자)", "check": "확인 · 무엇을 복기할지(15~30자)" }],
    "dataTitle": "연구·데이터 검증", "data": [{ "q": "자료·역할·수치 검증 질문(30~45자)", "check": "확인 · ...(15~30자)" }]
  },
  "docOnly": {
    "diagnosis": "공통 서류 진단 — 이 학생부의 장점이 무엇의 양이 아니라 어떤 구조인지 2문장(80~120자)",
    "strengths": "강점(25~40자)", "gaps": "보완(25~40자)", "forbidden": "금지(25~45자)"
  },
  "practice": {
    "plan": [{ "period": "D-14~12", "task": "학습 과제(35~55자)", "output": "결과물·통과 기준(25~40자)", "log": "기록 항목(15~30자)" }],
    "checklist": ["학생 확인 체크리스트 9개(각 10~18자)"],
    "principle": "면접 답변의 원칙 한 문장(70~110자)"
  },
  "sources": [{ "label": "대학명 2027학년도 수시모집요강", "url": "" }]
}

[분량·규칙]
- cards 는 입력한 지원 카드 순서·개수 그대로. interview 는 자료로 판단하되 입력의 면접 유무 지정이 있으면 그것을 따른다. 면접 없는 카드는 kind "없음", minutes 0, style "서류형", styleChar "書", weights 는 서류평가 요소로 채운다.
- styleTitle/styleChar/styleDesc 는 면접 있는 카드에만 의미가 있다(면접 없는 카드는 그대로 서류형으로 채운다).
- topics 는 정확히 10개, 우선순위 순. doubts 4개, concept 4개, data 4개, plan 6개(D-14~12 / D-11~9 / D-8~6 / D-5~4 / D-3~2 / D-1), checklist 9개, axis 3개, themes 4개.
- mapping.rows 는 카드마다 하나(cardIndex 는 cards 배열 인덱스).
- priority 는 면접 있는 카드끼리 1부터 매기고(준비 비중 순), 면접 없는 카드는 0.
- weights 의 pct 합은 100. 자료에 배점이 없으면 대학의 공식 평가요소 이름만 쓰고 pct 는 균등 배분하되 detail 에 '배점 재확인'을 적는다.
- sources 는 카드의 대학마다 하나. url 은 확실히 아는 입학처 주소만, 아니면 빈 문자열.`;

const INTERVIEW_CARD_SYSTEM = `당신은 학생부 기반 대학 면접 문항과 예시 답안을 설계하는 입시 컨설턴트입니다. 한 지원 카드(대학·학과·전형)에 대해 실전 문항과 예시 답안을 JSON으로 작성합니다.

${INTERVIEW_RULES}

[출력 — 반드시 JSON 객체 하나만. 코드펜스·설명 금지. 모든 문자열은 한국어 평문(HTML 태그 금지)]
{
  "questions": [{ "q": "실전 질문(35~60자, 존댓말 의문문)", "follow": "꼬리·반론·검증 질문(25~45자)", "followType": "꼬리 | 반론 | 검증 | 선택 | 확인" }],
  "answers": [{ "q": "질문 요약(12~25자, 의문형)", "intent": "의도 · 이 문항이 확인하려는 것(20~35자, '의도 · ' 없이 내용만)", "sample": "예시 답안(대학 유형별 길이 규칙 준수)", "foot": [{ "k": "꼬리|키워드", "v": "15~25자" }, { "k": "주의|시간", "v": "10~20자" }] }],
  "answerPageTitles": ["예시 답안 페이지 소제목 2개(각 8~14자, 예: 진로와 법적 사고 / 책임과 성장)"],
  "studentNote": "학생용 수정 지시 — 예시 답안에서 무엇을 본인 표현으로 바꾸고 어떤 사실을 추가·확인할지 2문장(80~120자)",
  "teacherNote": "교사용 메모 — 이 대학 모의면접에서 볼 감점 신호와 다음 회차 목표 1~2문장(60~100자)"
}

[규칙]
- questions 와 answers 는 요청한 개수만큼, 같은 순서·같은 번호(answers[i] 는 questions[i]의 답).
- 문항 구성: 지원동기·진로 변화 1 → 학생부 핵심 활동 진위·개념 4~5 → 가치 충돌·비판적 판단 2 → 공동체·역할 1 → 성장·대학 확장 1~2. 교과면접·공통문항형은 지원동기·역량·활동 장면·학업계획·공동체·미래상 중심으로 짧게.
- 서류기반 심층형 followType 은 주로 '꼬리', 논리형은 주로 '반론', 교과면접은 follow 를 짧게 두거나 '확인'.
- foot 는 심층·논리형이면 [꼬리, 주의], 압축형이면 [키워드, 시간].
- 학생부에 없는 판례명·수치·기관명을 지어내지 않는다. 학생부가 없으면 sample 안에 [학생 경험] 자리 표시를 쓴다.`;

// AI 응답에서 JSON 하나를 관대하게 꺼낸다 — 코드펜스·앞뒤 설명·끝 쉼표까지 흔히 붙는다.
function parseJsonLoose(reply, what = 'JSON') {
  let s = String(reply || '').replace(/```(?:json)?/gi, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error(`AI 응답에서 ${what}을 찾지 못했습니다`);
  s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch {}
  const fixed = s.replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  try { return JSON.parse(fixed); } catch (e) { throw new Error(`${what} 해석 실패: ${e.message}`); }
}

// 지식베이스 발췌 한 묶음 — 유형별로 상위 n개, 프롬프트에 넣을 수 있게 짧게
// kbOpts: 관리자는 { serverEmbed: true }, 학원 코드 이용자는 { embedKey } — 서버 OpenAI 키를 쓰지 않는다
async function kbExcerpt(query, types, label, n = 4, chars = 700, kbOpts = {}) {
  try {
    const hits = await lookupAdmissionGuide(query, types, kbOpts);
    const top = (hits || []).slice(0, n);
    if (!top.length) return '';
    return `[${label}]\n${top.map(h => `· ${h.제목}: ${String(h.내용 || '').slice(0, chars)}`).join('\n')}`;
  } catch (e) { console.warn('[interview] 지식베이스 조회 건너뜀:', e.message); return ''; }
}

// 카드마다 전형 사실 묶음 — 대학어디가 입시가이드 표 + 지식베이스(대학별전형) + 면접자료(자료집·후기·기출) 발췌
async function interviewCardFacts(card, kbOpts = {}) {
  const parts = [];
  const f = univFacts(card.univ, card.track);
  if (f?.text) parts.push(`[대학어디가 ${f.year} 입시가이드 · ${f.name}]\n${f.text}`);
  const who = `${card.univ} ${card.dept || ''} ${card.track || ''}`.trim();
  parts.push(await kbExcerpt(`${who} 면접 전형방법 평가요소`, ['대학별전형'], '지식베이스 발췌 · 대학별전형', 4, 700, kbOpts));
  parts.push(await kbExcerpt(`${who} 면접 후기 기출 문항 질문 분위기`, ['면접자료'], '면접 자료집·후기·공개 기출 문항 발췌', 6, 900, kbOpts));
  // 공식 기출(선행학습 영향평가 보고서) — 출제 형식·난이도·어투의 기준. 그대로 베끼지 말고 학생부 소재와 엮으라고 적어 둔다
  const bankBlock = bankPromptBlock(card.univ, card.dept, 8);
  if (bankBlock) parts.push(`${bankBlock}
(위 문항은 이 대학의 실제 출제 형식·난이도·어투 참고용이다. 그대로 옮기지 말고 학생부 소재와 연결해 새 문항을 만든다.)`);
  return parts.filter(Boolean).join('\n\n');
}

function cardLine(c, i) {
  const iv = c.interview === true ? '면접 있음' : c.interview === false ? '면접 없음' : '면접 유무 자료로 판단';
  return `${i + 1}. ${c.univ} · ${c.dept || '학과 미입력'} · ${c.track || '전형 미입력'} · ${iv}${c.memo ? ` · 메모: ${c.memo}` : ''}`;
}

// 면접 전략 생성 작업(메모리). 배포되면 사라지지만, 끝난 리포트는 보관함에 저장돼 있다.
const interviewJobs = new Map();
function cleanupInterviewJobs() {
  const cutoff = Date.now() - 3 * 3600 * 1000;
  for (const [id, j] of interviewJobs) if (j.updatedAt < cutoff) interviewJobs.delete(id);
}

app.post('/api/interview/generate', requireMenu('interview'), async (req, res) => {
  const { student = {}, cards = [], recordText = '', options = {} } = req.body || {};
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });
  const list = (Array.isArray(cards) ? cards : []).filter(c => c && String(c.univ || '').trim()).slice(0, 8);
  if (!list.length) return res.status(400).json({ success: false, message: '지원 카드(대학·학과·전형)를 하나 이상 넣어 주세요' });
  const qCount = Math.min(Math.max(Number(options.questionCount) || 10, 6), 12);
  const year = String(options.year || '2027');
  // 자동 저장할 학생 — 남의 학생 id 를 보내도 붙지 않게 소유를 확인한다
  const studentId = Number(student.id) || null;
  if (studentId && !(await canEditStudent(req, studentId))) return res.status(403).json({ success: false, message: '학생 권한 없음' });

  // 백그라운드 작업으로 돌리고 즉시 작업 id 를 돌려준다.
  // 카드 6장이면 AI 호출 7번·10분이 넘는데, 그 시간을 한 연결(SSE)로 버티게 하면 배포·프록시·노트북 절전에
  // 연결이 끊기는 순간 결과가 통째로 날아갔다("network error"). 이제 화면은 작업 상태를 폴링하고,
  // 끝난 리포트는 서버가 바로 보관함에 저장한다(화면이 닫혀 있어도 남는다).
  cleanupInterviewJobs();
  const job = { id: crypto.randomBytes(8).toString('hex'), ownerId: req.user.userId ?? null, role: req.user.role,
    status: 'running', stage: 'facts', message: '대학별 전형 사실을 모으는 중…', startedAt: Date.now(), updatedAt: Date.now(),
    partial: { overview: null, interviews: [] }, data: null, savedId: null, error: null };
  interviewJobs.set(job.id, job);
  res.json({ success: true, jobId: job.id });
  const send = (obj) => { Object.assign(job, { stage: obj.stage || job.stage, message: obj.message || job.message, updatedAt: Date.now() });
    if (obj.overview) job.partial.overview = obj.overview;
    if (obj.interview) job.partial.interviews.push(obj.interview); };
  const sendDone = async (obj) => {
    job.updatedAt = Date.now();
    if (obj.success) {
      job.data = obj.data;
      // 끝난 리포트는 바로 보관함에 — 화면이 닫혀 있어도 목록에서 열 수 있게
      try {
        if (dbEnabled() && job.ownerId) {
          const title = `${student.name ? `${student.name} ` : ''}${year} ${student.major || list[0].dept || ''} 대학별 면접 전략`.replace(/\s+/g, ' ').trim();
          const row = await createInterview(job.ownerId, {
            studentId, studentName: student.name || '', title,
            cards: obj.data.cards.map(c => ({ univ: c.univ, dept: c.dept, track: c.track, interview: !!c.interview })), data: obj.data,
          });
          job.savedId = row.id;
        }
      } catch (e) { console.warn('[interview] 자동 저장 실패:', e.message); }
      job.status = 'done';
    } else { job.error = obj.message || '실패'; job.status = 'error'; }
  };

  try {
    send({ stage: 'facts', message: '대학별 전형 사실을 모으는 중…' });
    const facts = [];
    // 관리자가 아니면 서버 OpenAI 키로 지식베이스를 임베딩하지 않는다 — GPT 를 쓰는 원장님은 본인 키로, 아니면 키워드 검색만
    const kbOpts = isAdminReq(req) ? { serverEmbed: true } : { embedKey: aiModel === 'gpt' ? apiKey : null };
    for (const c of list) facts.push(await interviewCardFacts(c, kbOpts));

    // 전공 공통 면접 자료(자료집·가이드북) — 개요 설계에서 평가 관점·질문 유형의 근거로 쓴다
    const generalKb = await kbExcerpt(`${student.major || list[0].dept || ''} 학생부종합 면접 준비 평가요소 꼬리질문 예시 문항`, ['면접자료'], '면접 준비 일반 자료 발췌', 6, 900, kbOpts);

    const record = String(recordText || '').trim();
    const studentLine = `[학생] ${[student.name, student.school, student.grade].filter(Boolean).join(' · ') || '미입력'}\n[지원 전공] ${student.major || list[0].dept || '미입력'}\n[학년도] ${year}`;
    const cardsBlock = list.map(cardLine).join('\n');
    const factsBlock = list.map((c, i) => `■ ${c.univ} ${c.track || ''}\n${facts[i] || '(공식 자료 없음 — 일반적으로 알려진 전형 구조로 설계하고 재확인 표시)'}`).join('\n\n');
    const recordBlock = record
      ? `[학생부 자료 전문]\n${record.slice(0, 60000)}`
      : '[학생부 자료 없음] — 대학·학과·전형 기반 공통 문항으로 설계하고, 개인 경험은 [학생 경험] 자리 표시로 남긴다.';

    // ① 개요
    send({ stage: 'overview', message: '전형 구조·학생부 소재·평가표 매핑을 설계하는 중…' });
    const overviewMsg = `${studentLine}\n\n[지원 카드]\n${cardsBlock}\n\n[전형 사실 자료]\n${factsBlock}${generalKb ? `\n\n${generalKb}` : ''}\n\n${recordBlock}\n\n위 자료로 면접 전략 리포트의 개요 JSON을 작성해 주세요. 기준일 ${new Date().toISOString().slice(0, 10)}.`;
    const overview = parseJsonLoose(
      await callAIModel({ aiModel, submodel, apiKey, systemPrompt: INTERVIEW_OVERVIEW_SYSTEM, userMsg: overviewMsg, maxTokens: 14000 }),
      '개요 JSON');
    if (!Array.isArray(overview.cards) || !overview.cards.length) throw new Error('개요에 지원 카드가 없습니다');
    // 입력 카드의 이름·학과·전형은 사용자가 적은 그대로 유지한다(모델이 바꿔 적는 일이 있다).
    while (overview.cards.length < list.length) overview.cards.push({ interview: true, kind: '서류기반', weights: [] });
    overview.cards = overview.cards.slice(0, list.length).map((oc, i) => ({
      ...oc, univ: list[i].univ, dept: list[i].dept || oc.dept || '', track: list[i].track || oc.track || '',
      interview: typeof list[i].interview === 'boolean' ? list[i].interview : !!oc.interview,
    }));
    send({ stage: 'overview-done', overview });

    // ② 면접 있는 카드마다 문항·답안
    const interviews = [];
    const targets = overview.cards.map((c, i) => ({ c, i })).filter(({ c }) => c.interview);
    for (let k = 0; k < targets.length; k++) {
      const { c, i } = targets[k];
      send({ stage: 'card', index: i, current: k + 1, total: targets.length, message: `${c.univ} ${c.track} 문항 ${qCount}개와 예시 답안을 만드는 중… (${k + 1}/${targets.length})` });
      const cardMsg = `${studentLine}

[이 카드]
${cardLine(list[i], i)}
면접 유형: ${c.kind || '서류기반'} · ${c.minutes || '?'}분 · ${c.style || ''} · 답변 ${c.answerSeconds || 60}초
평가요소: ${(c.weights || []).map(w => `${w.name} ${w.pct}%${w.detail ? `(${w.detail})` : ''}`).join(' · ') || '자료 참고'}
답변 공식: ${c.formula || ''}
${c.prep?.length ? `사전 기초자료 예상 문항: ${c.prep.join(' / ')}` : ''}

[전형 사실 자료]
${facts[i] || '(없음)'}

[학생부 핵심 소재 — 개요에서 뽑은 10개]
${(overview.topics || []).map((t, n) => `${n + 1}. ${t.title} — ${t.focus}`).join('\n')}
[답변을 관통할 기준] ${overview.principle || ''}
[면접관이 의심할 지점] ${(overview.doubts || []).join(' / ')}

${recordBlock}

이 카드의 실전 문항 ${qCount}개와 예시 답안 ${qCount}개를 JSON으로 작성해 주세요.`;
      const part = parseJsonLoose(
        await callAIModel({ aiModel, submodel, apiKey, systemPrompt: INTERVIEW_CARD_SYSTEM, userMsg: cardMsg, maxTokens: 12000 }),
        `${c.univ} 문항 JSON`);
      const item = {
        cardIndex: i,
        questions: (part.questions || []).slice(0, qCount),
        answers: (part.answers || []).slice(0, qCount),
        answerPageTitles: part.answerPageTitles || [],
        studentNote: part.studentNote || '', teacherNote: part.teacherNote || '',
      };
      interviews.push(item);
      send({ stage: 'card-done', index: i, interview: item });
    }

    const data = { ...overview, year, questionCount: qCount, interviews, generatedAt: new Date().toISOString(), model: submodel,
      studentName: student.name || '', major: student.major || list[0].dept || '' };
    await sendDone({ success: true, data });
  } catch (err) {
    console.error('[interview/generate] 오류:', err.message);
    await sendDone({ success: false, message: err.message });
  }
});

// 작업 상태 — 화면이 3초마다 묻는다. 진행 중이면 stage·message, 끝나면 data(+savedId), 실패면 error(+partial)
app.get('/api/interview/jobs/:id', requireMenu('interview'), (req, res) => {
  const job = interviewJobs.get(req.params.id);
  if (!job) return res.status(404).json({ success: false, message: '작업을 찾을 수 없습니다 (서버가 재시작됐을 수 있습니다). 보관함에 저장된 리포트가 있는지 확인해 주세요.' });
  if (req.user.role !== 'admin' && job.ownerId !== (req.user.userId ?? null)) return res.status(403).json({ success: false, message: '권한 없음' });
  const { id, status, stage, message, startedAt, updatedAt, data, savedId, error, partial } = job;
  res.json({ success: true, job: { id, status, stage, message, startedAt, updatedAt, savedId, error,
    data: status === 'done' ? data : null,
    partial: status === 'error' ? partial : { cards: partial.overview?.cards?.length || 0, interviews: partial.interviews.length } } });
});

// 보관 CRUD (선생님별 분리)
app.get('/api/interview', requireMenu('interview'), async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, items: await listInterviews(req.user.userId, { q: req.query.q }) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/interview', requireMenu('interview'), async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!req.user.userId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    if (req.body?.studentId && !(await canEditStudent(req, Number(req.body.studentId)))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    res.json({ success: true, item: await createInterview(req.user.userId, req.body) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 📚 공식 기출 은행 — /api/interview/:id 보다 먼저 선언해야 'bank' 가 id 로 잡히지 않는다
app.get('/api/interview/bank', requireMenu('interview'), (req, res) => {
  const q = req.query || {};
  res.json({ success: true, ...searchBank({ q: q.q, univ: q.univ, dept: q.dept, type: q.type, year: q.year, kind: q.kind, subject: q.subject,
    passageOnly: q.passage === '1', basisOnly: q.basis === '1', offset: Number(q.offset) || 0, limit: Math.min(100, Number(q.limit) || 30) }) });
});
app.get('/api/interview/bank/meta', requireMenu('interview'), (req, res) => {
  res.json({ success: true, stats: bankStats(), univs: bankUnivs(req.query.kind || '') });
});
// 📖 복습할 교과 단원 — 고른 대학(·학과)의 기출 문항카드가 근거로 든 과목·성취기준·교과서를 많이 나온 순으로
app.get('/api/interview/bank/review', requireMenu('interview'), (req, res) => {
  const q = req.query || {};
  res.json({ success: true, ...bankReview({ univ: q.univ || '', dept: q.dept || '', kind: q.kind || '' }) });
});
app.get('/api/interview/bank/for-card', requireMenu('interview'), (req, res) => {
  res.json({ success: true, items: bankForCard(req.query.univ || '', req.query.dept || '', Math.min(30, Number(req.query.n) || 10)) });
});
app.get('/api/interview/:id', requireMenu('interview'), async (req, res) => {
  try {
    const item = await getInterview(Number(req.params.id));
    if (!item) return res.status(404).json({ success: false, message: '리포트 없음' });
    if (req.user.role !== 'admin' && item.owner_id !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, item });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/interview/:id', requireMenu('interview'), async (req, res) => {
  try {
    const owner = await getInterviewOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteInterview(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 리포트 요약을 학생 기록으로 남긴다 — 학생 보드·학생 열람 페이지에서 문항을 볼 수 있게
app.post('/api/interview/:id/assign', requireMenu('interview'), async (req, res) => {
  try {
    const item = await getInterview(Number(req.params.id));
    if (!item) return res.status(404).json({ success: false, message: '리포트 없음' });
    if (req.user.role !== 'admin' && item.owner_id !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    const studentId = Number(req.body.studentId);
    if (!(await canEditStudent(req, studentId))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    // 배정 = 학생 페이지 🎤 면접 연습에도 공개 (문항을 학생이 실전처럼 연습)
    await linkInterviewToStudent(item.id, studentId);
    const record = await addRecord(studentId, {
      type: '면접 전략', title: item.title,
      detail: (item.cards || []).map(c => `${c.univ} ${c.track || ''}`.trim()).join(' · '),
      content: interviewMarkdown(item.data || {}),
    });
    res.json({ success: true, record });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 기록용 마크다운 — 문항과 예시 답안만(학생이 연습할 부분). 리포트 전체는 면접 전략 화면에서 연다.
function interviewMarkdown(d) {
  const out = [];
  if (d.conclusion) out.push(`## 핵심 결론\n${d.conclusion}`);
  if (d.topics?.length) out.push(`## 학생부 핵심 소재\n${d.topics.map((t, i) => `${i + 1}. **${t.title}** — ${t.focus}`).join('\n')}`);
  for (const iv of d.interviews || []) {
    const c = d.cards?.[iv.cardIndex] || {};
    out.push(`## ${c.univ} ${c.track || ''} ${c.dept || ''} · ${c.minutes ? `${c.minutes}분 ` : ''}${c.style || ''}`.trim());
    if (c.formula) out.push(`답변 공식: ${c.formula}`);
    out.push((iv.questions || []).map((q, i) => `${i + 1}. ${q.q}${q.follow ? `\n   - ${q.followType || '꼬리'} · ${q.follow}` : ''}`).join('\n'));
    if (iv.answers?.length) out.push(`### 예시 답안\n${iv.answers.map((a, i) => `**${i + 1}. ${a.q}** (${a.intent})\n${a.sample}`).join('\n\n')}`);
    if (iv.studentNote) out.push(`> 학생용 수정 지시: ${iv.studentNote}`);
  }
  if (d.practice?.checklist?.length) out.push(`## 학생 확인 체크리스트\n${d.practice.checklist.map(s => `- [ ] ${s}`).join('\n')}`);
  return out.join('\n\n');
}

// ── 수행평가/분석 결과 → Word(.docx) 다운로드 ──────────────
app.post('/api/assessment/docx', requireAuth, async (req, res) => {
  try {
    const { title, markdown } = req.body || {};
    if (!markdown) return res.status(400).json({ success: false, message: '내용 없음' });
    const { markdownToDocxBuffer } = await import('./services/docxService.js');
    const buffer = await markdownToDocxBuffer(title || '수행평가', markdown);
    const filename = encodeURIComponent(`${(title || '수행평가').replace(/[\\/:*?"<>|]/g, '_')}.docx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    res.setHeader('Content-Length', buffer.length);
    res.end(buffer);
  } catch (err) {
    console.error('[assessment/docx] 오류:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ══════════════════════════════════════════════════════
// 학생 관리 보드 (칸반) — 선생님별 분리 + 관리자 조망
// ══════════════════════════════════════════════════════

// 편집 권한: 관리자는 전체, 선생님은 본인 소유만
async function canEditStudent(req, studentId) {
  if (req.user?.role === 'admin') return true;
  const owner = await getStudentOwner(studentId);
  return owner != null && owner === req.user?.userId;
}

// 관리자: 선생님 목록 (+ 본인 '관리자(나)' 항목)
app.get('/api/board/teachers', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, me: { id: req.user.userId || null, name: '관리자 (나)' }, teachers: await listTeachers() });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 보드 학생 목록 — 선생님은 본인, 관리자는 teacherId 지정(없으면 본인 보드)
app.get('/api/board/students', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    // teacherId(다른 선생님 보드 조망)는 관리자만 — 예전엔 학원 코드도 ?teacherId= 만 붙이면 남의 학생 목록이 읽혔다.
    const ownerId = (req.user.role === 'admin' && Number(req.query.teacherId)) || req.user.userId;
    if (!ownerId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, columns: BOARD_COLUMNS, students: await listStudents(ownerId) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 자동 연동: 분석/수행평가 완료 시 학생 카드 upsert + 기록 추가 (선생님 전용)
app.post('/api/board/upsert', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.json({ success: false, skipped: true });
  if (!req.user.userId) {
    return res.json({ success: false, skipped: true, message: '보드에 배정하려면 다시 로그인해 주세요(토큰 갱신 필요)' });
  }
  try {
    const { name, school, grade, major, targetUniv, gpa, record } = req.body || {};
    if (!name?.trim()) return res.json({ success: false, skipped: true });
    // gpa(분석 폼에 입력한 전 교과 내신)는 여기서 학생 카드에 박아둔다.
    // 저장하지 않으면 입결 콘솔이 분석 본문에서 등급을 추정하게 되고, 그 추정이 틀리면 배치가 통째로 어긋난다.
    const g = gpa === '' || gpa == null ? null : Number(gpa);
    const student = await upsertStudentByName(req.user.userId, {
      name: name.trim(), school, grade, major, targetUniv,
      gpa: Number.isFinite(g) && g >= 1 && g <= 9 ? g : null,
    });
    if (record?.title || record?.type) await addRecord(student.id, record);
    res.json({ success: true, studentId: student.id });
  } catch (e) {
    console.error('[board/upsert] 오류:', e.message);
    res.json({ success: false, message: e.message });
  }
});

// 학생 카드 생성
app.post('/api/board/students', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    // 관리자가 다른 선생님 보드에 추가하려면 teacherId 지정, 아니면 본인 보드
    const ownerId = (req.user.role === 'admin' && Number(req.body.teacherId)) ? Number(req.body.teacherId) : req.user.userId;
    if (!ownerId) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    res.json({ success: true, student: await createStudent(ownerId, req.body) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 카드 수정 (상태 이동/메모/정보)
app.patch('/api/board/students/:id', requireAuth, async (req, res) => {
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    await updateStudent(Number(req.params.id), req.body);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 카드 삭제
app.delete('/api/board/students/:id', requireAuth, async (req, res) => {
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteStudent(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 성적 추가 / 삭제
app.post('/api/board/students/:id/grades', requireAuth, async (req, res) => {
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, grade: await addGrade(Number(req.params.id), req.body) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/grades/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getGradeOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteGrade(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 활동 기록 추가 / 삭제
app.post('/api/board/students/:id/records', requireAuth, async (req, res) => {
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, record: await addRecord(Number(req.params.id), req.body) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 기록 수정 — 상담 화면에서 생기부 분석·상담 내용을 바로 고쳐 저장한다
app.put('/api/board/records/:id', requireAuth, async (req, res) => {
  try {
    const rid = Number(req.params.id);
    const owner = await getRecordOwner(rid);
    if (owner == null) return res.status(404).json({ success: false, message: '기록 없음' });
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    const { type, title, content } = req.body || {};
    if (content != null && !String(content).trim()) {
      return res.status(400).json({ success: false, message: '내용이 비어 있습니다. 지우려면 삭제를 쓰세요.' });
    }
    const record = await updateRecord(rid, { type, title, content });
    if (!record) return res.status(404).json({ success: false, message: '기록 없음' });
    res.json({ success: true, record });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/records/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getRecordOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteRecord(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 정시 가이드 — 학생별 수능·모의고사 성적 조회 / 저장(시험 이름 같으면 덮어씀) / 삭제
const EXAM_SCORE_KEYS = ['kor', 'math', 'engRaw', 'hisRaw', 'inq1', 'inq1Score', 'inq2', 'inq2Score', 'kPct', 'mPct', 'tPct', 'eng', 'cgSn', 'cgPct', 'cgHs',
  'korSel', 'mathSel', 'korGrade', 'mathGrade', 'hisGrade', 'inq1Name', 'inq2Name', 'inq1Pct', 'inq2Pct', 'inq1Grade', 'inq2Grade', 'inq1Raw', 'inq2Raw', 'korRaw', 'mathRaw'];

// 📷 수능·모의고사 성적표 사진 → 정시 가이드 입력칸 값. 원장 AI 키(헤더)로 비전 판독, 서버 키는 쓰지 않는다.
// 판독 값은 저장하지 않고 돌려주기만 한다 — 화면에서 원장이 확인한 뒤 «저장»을 눌러야 들어간다.
const OCR_SUBJ_KEY = (x) => String(x || '').replace(/\s|·/g, '').replace(/Ⅱ|II$/g, '2').replace(/Ⅰ|I$/g, '1').replace(/[()（）]/g, '');
async function inquiryIdByName() {
  const g = await loadJeongsiGuide().catch(() => null);
  const m = new Map();
  for (const sec of g?.sections || []) {
    if (!sec.id.startsWith('cut-') || ['cut-korean', 'cut-math', 'cut-english', 'cut-history'].includes(sec.id) || !sec.subject) continue;
    m.set(OCR_SUBJ_KEY(sec.subject), sec.id);
  }
  return (name) => m.get(OCR_SUBJ_KEY(name)) || '';
}
function parseLooseJson(t) {
  const s0 = String(t || '').replace(/```json|```/g, '');
  const a = s0.indexOf('{'), b = s0.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('판독 결과를 읽지 못했습니다(JSON 아님): ' + s0.slice(0, 120));
  return JSON.parse(s0.slice(a, b + 1));
}
app.post('/api/exam-scores/ocr', requireAuth, upload.array('images', 4), async (req, res) => {
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'] || '';
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const done = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  try {
    if (!apiKey) return done({ success: false, message: '성적표 판독에는 AI 키가 필요합니다 — 설정에서 지금 고른 AI의 키를 등록해 주세요' });
    const files = req.files || [];
    if (!files.length) return done({ success: false, message: '성적표 사진을 올려 주세요' });
    const images = [];
    for (const f of files) {
      const name = fixFilename(f.originalname);
      if (f.mimetype === 'application/pdf' || /\.pdf$/i.test(name)) {
        for (const b64 of await convertPdfToImages(f.buffer, 2)) images.push({ mimeType: 'image/png', base64: b64 });
      } else if (/^image\/(jpeg|png|webp|gif)$/.test(f.mimetype)) {
        images.push({ mimeType: f.mimetype, base64: f.buffer.toString('base64') });
      } else {
        return done({ success: false, message: `${name}: 읽을 수 없는 형식입니다(${f.mimetype}). JPG·PNG 사진이나 PDF로 올려 주세요(아이폰 HEIC는 «가장 호환성 높은 형식»으로 바꾸거나 캡처본으로).` });
      }
    }
    send({ message: `성적표 ${images.length}장을 AI가 읽는 중… (20~60초)` });
    const systemPrompt = `너는 한국 대학수학능력시험·전국연합학력평가·모의평가 성적표(또는 성적 화면 캡처)를 그대로 옮겨 적는 판독기다.
보이는 숫자만 옮긴다. 보이지 않거나 흐린 값은 null 로 둔다 — 추측·계산해서 채우지 않는다.
반드시 아래 JSON 하나만 출력한다(설명 금지).
{"studentName": 문자열|null, "examTitle": 성적표에 적힌 시험 이름 그대로|null, "academicYear": 성적표에 «2027학년도»처럼 적힌 학년도 숫자|null, "examYear": 시험을 본 연도 숫자|null, "examMonth": 시행 월 숫자|null, "isCsat": 대학수학능력시험이면 true,
 "korean": {"elective": "화법과 작문" 같은 선택과목|null, "raw": 원점수|null, "std": 표준점수|null, "pct": 백분위|null, "grade": 등급|null},
 "math":   {"elective": 선택과목|null, "raw": 원점수|null, "std": 표준점수|null, "pct": 백분위|null, "grade": 등급|null},
 "english": {"raw": 원점수|null, "grade": 등급|null},
 "history": {"raw": 원점수|null, "grade": 등급|null},
 "inquiry": [{"subject": "생활과 윤리" 처럼 성적표에 적힌 과목명, "raw": 원점수|null, "std": 표준점수|null, "pct": 백분위|null, "grade": 등급|null}],
 "secondLanguage": {"subject": 과목명|null, "grade": 등급|null},
 "unreadable": [잘 안 보여서 비워 둔 칸 이름들]}
탐구는 성적표 순서대로 최대 2과목. 수능 성적표에는 원점수가 없으니 raw 는 null.`;
    const text = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg: '이 성적표의 점수를 JSON으로 옮겨 적어 줘.', maxTokens: 3000, images });
    const j = parseLooseJson(text);
    const idOf = await inquiryIdByName();
    const v = (x) => (x == null || x === '' || Number.isNaN(Number(x)) ? '' : String(Number(x)));
    const k = j.korean || {}, mth = j.math || {}, e = j.english || {}, h = j.history || {};
    const inq = (j.inquiry || []).filter((x) => x?.subject).slice(0, 2);
    const scores = {
      kor: v(k.std), kPct: v(k.pct), korGrade: v(k.grade), korSel: k.elective || '', korRaw: v(k.raw),
      math: v(mth.std), mPct: v(mth.pct), mathGrade: v(mth.grade), mathSel: mth.elective || '', mathRaw: v(mth.raw),
      engRaw: v(e.raw), eng: v(e.grade), hisRaw: v(h.raw), hisGrade: v(h.grade),
    };
    const notes = [];
    inq.forEach((x, i) => {
      const n = i + 1;
      scores[`inq${n}Name`] = x.subject; scores[`inq${n}`] = idOf(x.subject);
      scores[`inq${n}Score`] = v(x.std); scores[`inq${n}Pct`] = v(x.pct); scores[`inq${n}Grade`] = v(x.grade); scores[`inq${n}Raw`] = v(x.raw);
      if (!scores[`inq${n}`]) notes.push(`탐구${n} «${x.subject}»는 등급컷 표 과목과 이름이 맞지 않아 과목을 직접 골라 주세요`);
    });
    const pcts = inq.map((x) => Number(x.pct)).filter((x) => Number.isFinite(x));
    if (pcts.length) scores.tPct = String(Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 100) / 100);
    for (const key of Object.keys(scores)) if (scores[key] === '') delete scores[key];
    if (!Object.keys(scores).length) return done({ success: false, message: '성적표에서 점수를 찾지 못했습니다 — 점수 표가 잘 보이게 다시 찍어 주세요' });
    // 시험 이름 제안: 수능 = «2027 수능»(11월 시행 → 다음 해 학년도), 그 밖 = «YYYY-MM 모평/학평»
    let exam = '';
    if (j.isCsat) exam = `${Number(j.academicYear) || (Number(j.examYear) || new Date().getFullYear()) + 1} 수능`;
    else if (j.examYear && j.examMonth) exam = `${j.examYear}-${String(j.examMonth).padStart(2, '0')} ${[6, 9].includes(Number(j.examMonth)) ? '모평' : '학평'}`;
    if (j.isCsat && !scores.engRaw && scores.eng) notes.push('수능 성적표에는 영어·한국사 원점수가 없어 등급만 넣었습니다(«성적 위치» 영어 칸은 비어 있음)');
    if (j.unreadable?.length) notes.push(`잘 안 보여 비운 칸: ${j.unreadable.join(', ')}`);
    done({ success: true, scores, exam, examTitle: j.examTitle || '', studentName: j.studentName || '', notes });
  } catch (err) {
    console.error('[exam-scores/ocr] 오류:', err.message);
    done({ success: false, message: err.message });
  }
});
app.get('/api/board/students/:id/exam-scores', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, exams: await listExamScores(Number(req.params.id)) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.put('/api/board/students/:id/exam-scores', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    const exam = String(req.body?.exam || '').trim().slice(0, 60);
    if (!exam) return res.status(400).json({ success: false, message: '시험 이름을 넣어 주세요' });
    const src = req.body?.scores || {};
    const scores = {};
    for (const k of EXAM_SCORE_KEYS) if (src[k] != null && String(src[k]).trim() !== '') scores[k] = String(src[k]).trim().slice(0, 40);
    if (!Object.keys(scores).length) return res.status(400).json({ success: false, message: '저장할 점수가 없습니다' });
    // 학생 창에서는 탐구 과목을 이름으로 넣는다 → 정시 가이드 등급컷 표 id 로 이어 주고, 탐구 백분위 평균도 채운다
    const idOf = await inquiryIdByName();
    for (const n of [1, 2]) if (scores[`inq${n}Name`] && !scores[`inq${n}`]) { const id = idOf(scores[`inq${n}Name`]); if (id) scores[`inq${n}`] = id; }
    const tp = [scores.inq1Pct, scores.inq2Pct].map(Number).filter((x) => Number.isFinite(x) && x > 0);
    if (!scores.tPct && tp.length) scores.tPct = String(Math.round((tp.reduce((x, y) => x + y, 0) / tp.length) * 100) / 100);
    res.json({ success: true, exam: await saveExamScores(Number(req.params.id), exam, scores) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/exam-scores/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getExamScoresOwner(Number(req.params.id));
    if (owner == null) return res.status(404).json({ success: false, message: '성적 없음' });
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteExamScores(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── 정시 지원 후보: 합격 판정·전문대 찾기에서 고른 학과 + 추천 정리 글 ──
const PICK_STR = (v, n = 200) => String(v ?? '').slice(0, n);
function cleanPick(x) {
  const list = (a) => (Array.isArray(a) ? a.slice(0, 12).map((t) => PICK_STR(t, 300)) : []);
  const n = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    key: PICK_STR(x.key, 300), kind: x.kind === 'college' ? 'college' : 'univ',
    univ: PICK_STR(x.univ, 80), dept: PICK_STR(x.dept, 120), type: PICK_STR(x.type, 120), group: PICK_STR(x.group, 4),
    region: PICK_STR(x.region, 10), est: PICK_STR(x.est, 6), band: PICK_STR(x.band, 12), basis: PICK_STR(x.basis, 6), unit: PICK_STR(x.unit, 6),
    diff: n(x.diff), cut: n(x.cut), avg: n(x.avg), min: n(x.min), rate: n(x.rate), recruit: n(x.recruit), my: n(x.my),
    summary: PICK_STR(x.summary, 300), pros: list(x.pros), cons: list(x.cons), notes: list(x.notes),
    chg: PICK_STR(x.chg, 300), memo: PICK_STR(x.memo, 500), addedAt: PICK_STR(x.addedAt, 30),
    // 성적이 바뀌어 판정을 다시 계산한 때·그 전 판정 — 학생에게 공개한 글이 낡았는지 알리는 데 쓴다
    rescoredAt: PICK_STR(x.rescoredAt, 30), prevBand: PICK_STR(x.prevBand, 12),
    prob: n(x.prob), recruitYear: n(x.recruitYear),
  };
}
app.get('/api/board/students/:id/jeongsi-picks', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, picks: await getJeongsiPicks(Number(req.params.id)) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.put('/api/board/students/:id/jeongsi-picks', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 60).map(cleanPick).filter((x) => x.key && x.univ) : [];
    const picks = await saveJeongsiPicks(Number(req.params.id), { exam: PICK_STR(req.body?.exam, 60), items, reco: PICK_STR(req.body?.reco, 20000) });
    res.json({ success: true, picks });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 추천 정리 — 고른 후보·학생 성적·규칙으로 만든 초안을 AI 가 상담용 글로 다듬는다(원장 AI 키, 저장은 하지 않음)
app.post('/api/jeongsi-picks/recommend', requireAuth, async (req, res) => {
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'] || '';
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const done = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  try {
    if (!apiKey) return done({ success: false, message: 'AI로 다듬으려면 설정에서 지금 고른 AI의 키를 등록해 주세요 (규칙 초안은 키 없이 만들 수 있습니다)' });
    const draft = PICK_STR(req.body?.draft, 30000);
    if (!draft.trim()) return done({ success: false, message: '먼저 후보를 담고 «초안 만들기»를 눌러 주세요' });
    const systemPrompt = [
      '너는 한국 대입 정시 컨설턴트다. 원장이 학생·학부모 상담에 쓸 «정시 지원 추천 정리»를 쓴다.',
      '규칙:',
      '- 아래 초안에 있는 숫자·대학·학과·유불리 근거만 쓴다. 초안에 없는 입결·합격 가능성·대학 정보를 지어내지 않는다.',
      '- 초안에 «조합 탭 최종 지원안»이 있으면 그것이 선생님이 정한 군별 1순위다 — 그대로 1순위로 두고, 담은 후보 가운데에서 2순위(대안)를 고른다. 없으면 각 군에서 1순위(주력)·2순위(대안)를 직접 고른다.',
      '- 군마다 왜 그 학과인지 유리한 점과 조심할 점을 한두 줄로. 유웨이 진단과 어디가 판정이 엇갈리면 그 점을 분명히 적는다.',
      '- 군 사이 균형(안정·적정·소신 배분)을 평가하고, 빠진 군이나 모두 상향인 군이 있으면 분명히 짚는다.',
      '- 2027 반영 방법 변경·모집군 이동이 있는 학과는 «모집요강 확인»을 붙인다.',
      '- 마지막에 «상담 때 학생에게 할 말» 3~5줄(쉬운 말, 존댓말)과 «원서 전 확인할 것» 목록.',
      '- 합격 보장·확정 표현(«무조건», «확실히 합격») 금지. 마크다운으로, 표는 군별 요약 한 개만.',
    ].join('\n');
    const text = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg: draft, maxTokens: 6000 });
    if (!String(text || '').trim()) return done({ success: false, message: 'AI 응답이 비었습니다 — 다른 모델로 다시 시도해 주세요' });
    done({ success: true, text });
  } catch (e) { done({ success: false, message: e.message }); }
});

// 추천 정리 글(화면에서 고친 그대로) → Word / PDF
// PDF 글꼴(나눔고딕)에 이모지가 없어 빈칸으로 찍힌다 → 뜻이 남는 글자 표시로 바꾼다. Word 는 이모지를 그대로 둔다.
const PDF_EMOJI = [[/👍/g, '[유리]'], [/⚠️?/g, '[주의]'], [/✅/g, '[선택]'], [/🔄/g, '[변경]'], [/📝/g, '[메모]'], [/🧩|📌|🏫|🎯|✨/g, ''], [/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?/gu, '']];
async function sendRecoFile(res, { markdown, format, studentName, exam, brand }) {
  const name = PICK_STR(studentName, 40) || '학생';
  const safeTitle = `${name} 정시 지원 추천${exam ? ` (${PICK_STR(exam, 40)})` : ''}`;
  const fileBase = encodeURIComponent(safeTitle.replace(/[\\/:*?"<>|]/g, '_'));
  const md = String(markdown).slice(0, 60000);
  if (format === 'pdf') {
    const pdfMd = PDF_EMOJI.reduce((t, [re, to]) => t.replace(re, to), md);
    const pdf = await generateMarkdownPDF({
      title: safeTitle, subtitle: `${brand.sub}  |  2027 정시 지원 추천`, chips: ['정시 상담', exam ? String(exam).slice(0, 30) : ''],
      markdown: pdfMd, brand, sourceLine: '대학어디가 2026 정시 입결·전문대학포털·유웨이 2027 정시 자료집(내부 상담용)',
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileBase}.pdf`);
    return res.end(pdf);
  }
  const { markdownToDocxBuffer } = await import('./services/docxService.js');
  const buf = await markdownToDocxBuffer(safeTitle, md, { brand, kindLabel: '2027 정시 지원 추천' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${fileBase}.docx`);
  res.end(buf);
}
app.post('/api/jeongsi-picks/export', requireAuth, async (req, res) => {
  try {
    const { markdown, format, studentName, exam } = req.body || {};
    if (!String(markdown || '').trim()) return res.status(400).json({ success: false, message: '내보낼 정리 글이 없습니다' });
    await sendRecoFile(res, { markdown, format, studentName, exam, brand: brandFrom(req) });
  } catch (e) {
    console.error('[jeongsi-picks/export] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});
// 학생에게 공개 — 지금 화면의 정리 글을 사본으로 남긴다(빈 글이면 공개 중단). 학원 로고는 공개하는 선생님 것으로.
app.put('/api/board/students/:id/jeongsi-picks/share', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    const shared = await shareJeongsiReco(Number(req.params.id), { reco: PICK_STR(req.body?.reco, 20000), exam: PICK_STR(req.body?.exam, 60), brand: brandFrom(req) });
    res.json({ success: true, shared });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 학생 열람 코드로 공개본 파일 받기 — 코드 자체가 인증(공개한 글만)
app.get('/api/student-view/:code/jeongsi-reco/:format', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^S[0-9A-F]{8}$/.test(code)) return res.status(400).json({ success: false, message: '유효하지 않은 코드 형식입니다' });
    const sid = await getStudentIdByCode(code);
    if (!sid) return res.status(404).json({ success: false, message: '해당 코드의 학생을 찾을 수 없습니다' });
    const jr = await getSharedJeongsiReco(sid);
    if (!jr) return res.status(404).json({ success: false, message: '선생님이 공개한 추천 정리가 없습니다' });
    await markJeongsiRecoSeen(sid);
    const { rows } = await getPool().query('SELECT name FROM ef_students WHERE id = $1', [sid]);
    await sendRecoFile(res, { markdown: jr.text, format: req.params.format === 'pdf' ? 'pdf' : 'docx', studentName: rows[0]?.name, exam: jr.exam, brand: normalizeBrand(jr.brand) });
  } catch (e) {
    console.error('[student-view/jeongsi-reco] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// 입결 콘솔 배치 기록 조회 / 추가 / 삭제
app.get('/api/board/students/:id/placements', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, placements: await listPlacements(Number(req.params.id)) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/board/students/:id/placements', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, placement: await addPlacement(Number(req.params.id), req.body) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/placements/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getPlacementOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deletePlacement(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 자료 묶음 — 입시상담·입결 콘솔에서 "이 학생 자료 불러오기"
// 기록 본문·성적·배치·로드맵을 한 번에 내려, 화면에서 고른 항목만 AI 컨텍스트로 넣게 한다.
app.get('/api/board/students/:id/context', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    const sid = Number(req.params.id);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '권한 없음' });
    const dossier = await getStudentDossier(sid);
    if (!dossier) return res.status(404).json({ success: false, message: '학생 없음' });
    res.json({ success: true, ...dossier });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// AI 컨설턴트 브리핑 — 학생의 기록 전체를 컨설턴트 관점으로 정리해 기록으로 저장
app.post('/api/board/students/:id/brief', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  const sid = Number(req.params.id);
  if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '권한 없음' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  // 기록만 보던 것을 dossier(기록+배치+로드맵)로 넓힌다.
  // 입결 콘솔에서 저장한 배치와 로드맵 진행률이 빠지면 "지금 이 학생이 어디까지 왔는지"를
  // 브리핑이 알 수 없어, 이미 검토가 끝난 카드를 다시 추천하는 일이 생긴다.
  const dossier = await getStudentDossier(sid);
  if (!dossier) return res.status(404).json({ success: false, message: '학생 없음' });
  const s = { ...dossier.student, grades: dossier.grades, records: dossier.records };
  const placements = dossier.placements || [];
  const roadmaps = dossier.roadmaps || [];
  const sourceRecords = (s.records || []).filter((r) => r.type !== '컨설턴트 브리핑' && r.content);
  if (!sourceRecords.length && !placements.length && !roadmaps.length) {
    return res.status(400).json({ success: false, message: '정리할 자료가 없습니다. 생기부 분석·수행평가·상담 기록이나 입결 배치를 먼저 쌓아주세요.' });
  }

  const systemPrompt = `당신은 학원 원장을 보좌하는 수시 컨설팅 수석 조교입니다.
한 학생에 대해 쌓인 자료를 세 갈래로 전부 읽고, 컨설턴트가 바로 쓸 수 있는 브리핑을 씁니다.
 (1) 기록 — 생기부 분석·수행평가·상담
 (2) 입결 배치 — 입결 콘솔에서 저장한 지원 후보와 그때의 판정
 (3) 로드맵 — 학생이 실제로 무엇을 끝냈고 무엇이 남았는지

[출력 — 마크다운, 이모지 금지, 합니다체]
## 학생 한눈에
(내신·계열·희망 전공·현재 단계 3~4줄 요약)
## 강점
(기록에서 확인되는 강점 — 근거가 된 기록을 괄호로 표시)
## 보완점·리스크
(약점, 빠진 활동, 최저 리스크 등)
## 지원 카드 재검토
(저장된 배치를 다시 봅니다. 네 가지를 반드시 짚으십시오.
 · 저장 당시 내신과 현재 대표 내신이 다르면 판정이 어떻게 바뀌는지
 · 안정·적정·소신·위험의 분포가 한쪽으로 쏠려 있지는 않은지
 · 진짜 안전판(수능최저 없음+컷 여유+등록 현실성)이 몇 장인지 — 1장 이하이면 하한선이 얇다고 경고
 · 생기부 기록의 강점이 그 학과·전형과 실제로 맞는지
 수능최저가 걸린 카드는 "충족되면 보너스" 위상으로 보고, 소수모집(5명 이하)·모집인원 급감 카드는 보수적으로 재평가하십시오.
 배치가 없으면 '저장된 배치 없음 — 입결 콘솔에서 후보를 먼저 담아야 합니다'라고 쓰십시오.)
## 로드맵 진행 점검
(끝낸 항목과 밀린 항목을 보고, 지금 밀린 것 중 무엇이 위 지원 카드에 직접 영향을 주는지.
 로드맵이 없으면 '로드맵 없음'이라고만 쓰십시오.)
## 추천 전략
(수시 방향: 유리한 전형 유형, 강화할 활동, 다음 학기 과목/탐구 방향)
## 다음 액션 체크리스트
(- [ ] 형태로 5개 내외, 구체적으로)

[원칙]
- 자료에 없는 사실은 지어내지 않고, 부족하면 '자료 부족'이라고 명시합니다.
- 배치의 컷·경쟁률 숫자는 주어진 값만 인용하고 새로 계산하거나 추정하지 않습니다.
- 세 갈래를 따로 요약하지 말고 서로 연결해서 읽으십시오. 브리핑의 값어치는 거기서 나옵니다.`;

  const gradeLine = (s.grades || []).map((g) => `${g.term}: ${g.gpa ?? '-'}`).join(', ');
  const recordsText = sourceRecords.map((r) =>
    `[${r.type}] ${r.title} (${String(r.created_at).slice(0, 10)})\n${String(r.content).slice(0, 6000)}`).join('\n\n---\n\n');
  // 배치는 저장 당시 내신(p.grade)과 지금 대표 내신(s.gpa)을 나란히 준다.
  // 그래야 "그 사이 성적이 바뀌어 판정이 달라졌다"를 모델이 스스로 짚을 수 있다.
  const placementsText = placements.length
    ? placements.map((p) => {
        const snap = p.snapshot || {};
        const parts = [
          `${ipgUnivLabel(p.univ_name)} ${p.dept} ${p.track}(${p.type_name || '-'})`,
          `저장판정 ${p.verdict || '-'}`,
          `70%컷 ${snap.cut70 ?? '-'}${snap.cutYear ? `(${snap.cutYear})` : ''}`,
          `저장당시 내신 ${p.grade ?? '-'}`,
        ];
        if (snap.rate != null) parts.push(`경쟁률 ${snap.rate}`);
        if (snap.recruit != null) parts.push(`모집 ${snap.recruit}명`);
        if (snap.fill != null) parts.push(`충원 ${snap.fill}명`);
        if (snap.aiVerdict) parts.push(`AI판정 ${snap.aiVerdict}${snap.aiReason ? ` — ${snap.aiReason}` : ''}`);
        if (p.memo) parts.push(`메모 ${p.memo}`);
        return `- ${parts.join(' · ')} (저장 ${String(p.created_at).slice(0, 10)})`;
      }).join('\n')
    : '(저장된 배치 없음)';

  const roadmapText = roadmaps.length
    ? roadmaps.map((m) => {
        const items = m.items || [];
        const done = items.filter((i) => i.done).length;
        const pending = items.filter((i) => !i.done)
          .map((i) => `    · [${i.section || '기타'}${i.subject ? `/${i.subject}` : ''}] ${i.title}${i.period ? ` (${i.period})` : ''}`)
          .slice(0, 25).join('\n');
        return `- ${m.title} — ${done}/${items.length} 완료\n${pending ? `  남은 항목:\n${pending}` : '  남은 항목 없음'}`;
      }).join('\n')
    : '(로드맵 없음)';

  const schoolBrief = isAdminReq(req) ? await repBriefForSchool(s.school).catch(() => '') : ''; // 🔒 관리자만
  const userMsg = `[학생] ${s.name} / ${s.school || '학교 미입력'} / ${s.grade || '학년 미입력'} / 희망 ${s.major || '미입력'} / 목표 ${s.target_univ || '미입력'}
[대표 내신] ${s.gpa != null ? `${s.gpa}등급 (전 교과 환산 — 기준값)` : '미입력'}
[학기별 내신] ${gradeLine || '미입력'}
[메모] ${s.notes || '없음'}
${schoolBrief ? `
${schoolBrief}
` : ''}
[입결 배치 — ${placements.length}건]
${placementsText}

[로드맵 — ${roadmaps.length}개]
${roadmapText.slice(0, 6000)}

[기록 전체 — ${sourceRecords.length}건]
${recordsText.slice(0, 40000)}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens: 8000 });
    const record = await addRecord(sid, {
      type: '컨설턴트 브리핑',
      title: `컨설턴트 브리핑 (${new Date().toLocaleDateString('ko-KR')})`,
      content: reply,
    });
    sendDone({ success: true, reply, record });
  } catch (err) {
    console.error('[board/brief] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// 학생 셀프 열람 코드 발급/해제 — 학생이 코드만으로 본인 배정 내용을 봄
app.post('/api/board/students/:id/code', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    const sid = Number(req.params.id);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '권한 없음' });
    const code = 'S' + crypto.randomBytes(4).toString('hex').toUpperCase(); // 예: S3F9A2C1B
    await setStudentCode(sid, code);
    res.json({ success: true, code });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/students/:id/code', requireAuth, async (req, res) => {
  try {
    const sid = Number(req.params.id);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '권한 없음' });
    await setStudentCode(sid, null);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 📰 소식란 — 관리자가 쓰고, 그 관리자의 학생만 학생 코드로 읽는다
registerNewsRoutes(app, { getPool, dbEnabled, requireAdmin });

// ❄️ 겨울방학 학생부 집중 컨설팅 — 패스파인더(관리자) 전용. 대학 자료는 면접 전략과 같은 출처 + 어디가 입결
async function winterUnivFacts({ univ, dept, type }) {
  const who = `${univ} ${dept} ${type}`.trim();
  const f = univFacts(univ, type || '종합');
  const { results } = dept ? searchIpgyeolEntries({ univKeywords: [univ], deptKeywords: [dept], limit: 60 }) : { results: [] };
  // 이름에 '들어 있는' 대학까지 찾으므로(서울대 → 남서울대) 앞부분이 같은 대학만 남긴다
  const same = results.filter((r) => r.univ.name.replace(/\s/g, '').startsWith(univ.replace(/\s|학교$/g, ''))).slice(0, 8);
  const cuts = same.map((r) => `- ${r.univ.name} ${r.entry.dept} ${r.entry.track}(${r.entry.typeName}) ${r.match.cutYear}학년도 70%컷 ${r.match.cut70} · 경쟁률 ${r.match.rate ?? '자료 없음'} · 모집 ${r.match.recruit ?? '자료 없음'}`);
  return [
    f?.text && `[대학어디가 ${f.year} 입시가이드 · ${f.name}]\n${f.text}`,
    cuts.length && `[어디가 입결 — 9등급제 기준]\n${cuts.join('\n')}`,
    await kbExcerpt(`${who} 학생부종합 평가요소 인재상 전형방법`, ['대학별전형'], '지식베이스 발췌 · 대학별전형', 5, 900, { serverEmbed: true }),
  ].filter(Boolean).join('\n\n');
}
registerMaterialRoutes(app, { getPool, dbEnabled, requireAuth, requireAdmin, canEditStudent });
registerWinterRoutes(app, { getPool, dbEnabled, requireAdmin, getStudentDossier, addRecord, updateRecord,
  materials: makeMaterialStore(getPool).digest,
  callAI: callAIModel, univFacts: winterUnivFacts, aiError: friendlyAIError });
registerWinterWeekRoutes(app, { getPool, dbEnabled, requireAdmin, upload, fixFilename, addFile }); // 🗓 주차판
registerCareRoutes(app, { getPool, dbEnabled, requireAdmin }); // 📋 비교과 관리판

// 공개 조회 — 코드 자체가 인증 (읽기 전용)
app.get('/api/student-view/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^S[0-9A-F]{8}$/.test(code)) return res.status(400).json({ success: false, message: '유효하지 않은 코드 형식입니다' });
    const peek = req.query.peek === '1'; // 선생님이 확인용으로 연 것은 «들어옴»으로 세지 않는다
    const data = await getStudentByCode(code, { peek });
    if (!data) return res.status(404).json({ success: false, message: '해당 코드의 학생을 찾을 수 없습니다' });
    if (!peek) await markCodeSeen(data.student.id).catch(() => {});
    res.json({ success: true, ...data });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 셀프 업로드 — 코드 자체가 인증. 생기부·성적표 등을 올리면 선생님 보드에 나타나고,
// 선생님이 확인 후 그 파일로 분석을 돌린다. (분석 권한은 선생님에게만 있음)
const STUDENT_UPLOAD_KINDS = new Set(['생기부', '성적표', '기타']);
app.post('/api/student-view/:code/upload', upload.array('files', 5), async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^S[0-9A-F]{8}$/.test(code)) return res.status(400).json({ success: false, message: '유효하지 않은 코드 형식입니다' });
    const studentId = await getStudentIdByCode(code);
    if (!studentId) return res.status(404).json({ success: false, message: '해당 코드의 학생을 찾을 수 없습니다' });
    const existing = await countStudentUploads(studentId);
    if (existing >= 15) return res.status(400).json({ success: false, message: '업로드 한도(15개)에 도달했습니다 — 선생님께 정리를 요청해 주세요' });
    const kindLabel = STUDENT_UPLOAD_KINDS.has(req.body.kind) ? req.body.kind : '기타';
    const out = [];
    for (const f of (req.files || []).slice(0, 15 - existing)) {
      const fname = fixFilename(f.originalname);
      if (f.size > 30 * 1024 * 1024) { out.push({ name: fname, error: '30MB 초과' }); continue; }
      const saved = await addFile(studentId, {
        name: fname, mime: f.mimetype, size: f.size,
        kind: `학생업로드-${kindLabel}`, data: f.buffer,
      });
      out.push({ id: saved.id, name: saved.name, size: saved.size, kind: saved.kind, created_at: saved.created_at });
    }
    res.json({ success: true, files: out });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 학생이 잘못 올린 본인 파일 삭제 (본인 업로드만 지울 수 있다)
app.delete('/api/student-view/:code/files/:fileId', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^S[0-9A-F]{8}$/.test(code)) return res.status(400).json({ success: false, message: '유효하지 않은 코드 형식입니다' });
    const studentId = await getStudentIdByCode(code);
    if (!studentId) return res.status(404).json({ success: false, message: '해당 코드의 학생을 찾을 수 없습니다' });
    const ok = await deleteStudentUpload(studentId, Number(req.params.fileId));
    if (!ok) return res.status(404).json({ success: false, message: '본인이 올린 파일만 삭제할 수 있습니다' });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ══════════════════════════════════════════════════════
// 생기부 로드맵 — 컨설팅 로드맵 문서를 학생이 체크할 실행 항목으로 변환
// ══════════════════════════════════════════════════════

// 원자료(수행평가·탐구보고서 전수) → 로드맵 보고서 본문 작성
// 로드맵 공통 문체 규칙 — 생성·항목화·풀어쓰기 프롬프트에 모두 주입.
// 이게 없으면 컨설턴트식 압축 문체("보정 후 상관 약화 확인")로 나와 학생도 원장도 읽기 어렵다.
const ROADMAP_EASY_STYLE = `[문체 규칙 — 모든 문장에 적용]
- 읽는 사람은 고등학교 1학년 학생과 학부모다. 한 번 읽고 바로 이해되는 쉬운 문장으로 쓴다.
- 명사를 압축해 나열하지 않는다. "보정 후 상관 약화 확인"(×) → "보정을 한 뒤에도 상관관계가 남아 있는지 확인한다"(○)처럼 주어와 서술어가 있는 완전한 문장으로 풀어 쓴다.
- 전문용어와 약어(예: R², 대리지표, 관찰 편향, 수능최저)는 처음 나올 때 괄호로 한 줄 풀이를 붙인다. 예: "R²(그래프의 점들이 추세선에 얼마나 가깝게 모여 있는지 나타내는 값, 1에 가까울수록 관계가 뚜렷함)".
- 표의 칸도 낱말 조각이 아니라 뜻이 통하는 구나 문장으로 쓴다. ★·— 같은 기호로 뜻을 대신하지 않는다.
- 한 문단에는 생각 하나만 담는다. 세 줄을 넘는 문장은 두 문장으로 나눈다.
- 뜻을 쉽게 풀되 내용의 깊이는 낮추지 않는다 — 수치·자료명·근거 인용은 그대로 유지한다.`;

const ROADMAP_WRITE_SYSTEM = `당신은 패스파인더 입시팀의 생기부 로드맵 작성자입니다.
학생 한 명의 산출물(수행평가·탐구보고서·자기평가서 등)을 전수로 읽고,
다음 학기 각 과목에서 무엇을 어떻게 이어갈지를 설계한 로드맵 보고서를 씁니다.

핵심은 주제 추천이 아닙니다. 학생이 이미 남긴 것을 회수해 한 층 올리는 것입니다.
새 주제를 던지면 학생부가 활동 목록이 되고, 회수하면 한 사람의 사고 궤적이 됩니다.

[작성 원칙]
1. 새 주제를 만들지 않는다 — 학생이 스스로 예고한 것("다음에는 ~해 보고 싶다"), 스스로 밝힌 한계("~까지는 못 했다"), 이미 낸 산출물 안에서만 고른다. 자료에서 이 예고·한계 문장을 반드시 찾아 원문 그대로 인용한다.
2. 과목마다 학생이 직접 만든 숫자(측정·집계·계산·검증)를 하나 이상 남기도록 설계한다. 문헌 조사로 끝나는 주제는 승격시킨다.
3. 강점은 근거와 함께 구체적으로 쓴다 — "탐구력이 우수함"이 아니라 "자료가 자기 주장을 지지하지 않을 때 결론을 낮춘 기록이 두 번 있다".
4. 빈틈은 인격이 아니라 구조의 문제로 쓴다 — "노력이 부족하다"가 아니라 "예고 3건, 이행 0건이다". 모든 빈틈에는 그것을 메우는 다음 학기 주제를 대응시킨다.
5. 억지 융합을 넣지 않는다. 상대 과목이 자료 조달·번역만 맡으면 융합이 아니다. 예체능처럼 협동·성실 축을 담당할 과목은 의도적으로 비우고, 비운 이유를 쓴다.
6. 우선순위를 매긴다. 전 과목에 심화탐구를 넣으면 전부 얕아진다 — 한 학기 3~4개가 한계다.
7. 자료에 없는 사실을 지어내지 않는다. 확인이 필요한 것은 'Ⅶ. 남은 작업'에 올린다.

${ROADMAP_EASY_STYLE}

[출력 — 마크다운. 이모지 금지. 표는 마크다운 표(| |)]
## 이 로드맵의 한 줄 요지
(학생의 현 상태와 다음 학기 과제를 3~6문장으로. 구체적 수치·인용 포함)
(이어서 아래 5줄을 정확히 이 서식으로 — 화면·PDF에서 점 5개 스코어카드로 바뀐다. 5점 만점, 근거는 자료의 숫자·인용)
[지표] 산출물 확보: N/5 — 한 줄 근거
[지표] 본인 주도성: N/5 — 한 줄 근거
[지표] 예고 이행: N/5 — 한 줄 근거(예고 n건 중 이행 m건)
[지표] 수치 근거: N/5 — 한 줄 근거
[지표] 진로 연결: N/5 — 한 줄 근거

## Ⅰ. 활동 정리
(표: 과목 | 확보 산출물 | 핵심 내용 | 본인 주도 여부 — 전 과목. 이어서 주요 산출물 2~4건을 소제목으로 상세 정리)

## Ⅱ. 진단 — 강점과 빈틈
(강점 ①②③…, 빈틈 ①②③… 각각 근거 인용과 함께. 빈틈은 처방의 시급성 순)

## Ⅲ. 연결 지도
(표: 과목 | 이번 학기에 남긴 것 | 미해결로 남은 것 | 다음 학기에 되어야 할 것 — 전 과목)

## Ⅳ. 다음 학기 과목별 설계
(과목마다 소제목 + 우선순위. 각 과목 안에 Ⓐ 직전 학기 연계 / Ⓑ 교과 융합 / Ⓒ 진로 연계)

## Ⅴ. 융합 축
(여러 과목을 관통하는 축 1~3개. 각 축마다 단계 | 담당 과목 | 맡는 일)

## Ⅵ. 실행 타임라인
(표: 시기(월별) | 할 일 — 구체적 행동 단위로)

## Ⅶ. 남은 작업
(표: 항목 | 비고 — 확보하지 못한 자료, 사실 확인이 필요한 곳, 정정할 오류)

## 우선순위
(표: 순위 | 과목 | 사유)`;

app.post('/api/roadmap/generate', requireAuth, async (req, res) => {
  const { text, filename, profile } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ success: false, message: '분석할 자료가 없습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  const p = profile || {};
  const userMsg = `[학생] ${[p.name, p.school, p.grade].filter(Boolean).join(' · ') || '미입력'}
[희망 진로/전공] ${p.major || '미입력'}${p.targetUniv ? `\n[목표 대학] ${p.targetUniv}` : ''}
[이번 학기 수강 과목] ${p.currentSubjects || '자료에서 파악할 것'}
[다음 학기 수강 과목] ${p.nextSubjects || '자료에서 파악하거나, 파악되지 않으면 일반적인 후속 과목으로 설계하고 그 사실을 남은 작업에 적을 것'}
${p.memo ? `[선생님 메모]\n${p.memo}\n` : ''}
[학생 산출물 전문 — 수행평가·탐구보고서·자기평가서 등]
${String(text).slice(0, 120000)}

위 자료를 전수로 읽고 생기부 로드맵 보고서를 작성해 주세요.`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const sendDone = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  try {
    // 1단계 — 로드맵 본문 작성
    const body = await callAIModel({ aiModel, submodel, apiKey, systemPrompt: ROADMAP_WRITE_SYSTEM, userMsg, maxTokens: 16000 });
    if (!body?.trim()) throw new Error('로드맵 본문을 생성하지 못했습니다');
    send({ stage: 'items', message: '로드맵을 작성했습니다. 체크 항목으로 정리하는 중…' });
    // 2단계 — 본문을 체크 항목으로 분해
    const parsed = await aiRoadmapItems({ aiModel, submodel, apiKey }, body,
      `${p.name || ''} 생기부 로드맵`.trim());
    sendDone({
      success: true,
      roadmap: {
        title: parsed.title || `${[p.school, p.grade, p.name].filter(Boolean).join(' ')} 생기부 로드맵`.trim(),
        student: p.name || parsed.student || '',
        summary: parsed.summary || '',
        body,
        items: parsed.items,
        sourceName: filename || '',
      },
    });
  } catch (err) {
    console.error('[roadmap/generate] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// 로드맵 문서(추출 텍스트) → AI가 체크 가능한 실행 항목으로 분해
app.post('/api/roadmap/analyze', requireAuth, async (req, res) => {
  const { text, filename } = req.body || {};
  if (!text?.trim()) return res.status(400).json({ success: false, message: '분석할 텍스트가 없습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    const parsed = await aiRoadmapItems({ aiModel, submodel, apiKey }, text, filename);
    sendDone({
      success: true,
      roadmap: {
        title: parsed.title || filename || '생기부 로드맵',
        student: parsed.student || '',
        summary: parsed.summary || '',
        body: String(text).slice(0, 100000),
        items: parsed.items,
        sourceName: filename || '',
      },
    });
  } catch (err) {
    console.error('[roadmap/analyze] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// 로드맵 텍스트 → 체크 항목 JSON (analyze·generate 공용)
async function aiRoadmapItems({ aiModel, submodel, apiKey }, text, filename) {
  const systemPrompt = `당신은 입시 컨설턴트가 작성한 "생기부 로드맵" 문서를,
학생이 스스로 체크하며 실행할 수 있는 할 일 목록으로 바꾸는 전문 조교입니다.

[출력 — 반드시 JSON 객체 하나만. 코드펜스·설명·이모지 금지]
{
  "title": "로드맵 제목 (예: 살레시오고 1학년 안세혁 생기부 로드맵)",
  "student": "학생 이름 (문서에서 확인되면, 없으면 빈 문자열)",
  "summary": "이 로드맵의 핵심 요지 3~5문장 — 학생이 무엇을 왜 해야 하는지",
  "items": [
    {
      "section": "과목별 설계 | 타임라인 | 남은 작업",
      "subject": "과목명 (과목별 설계일 때. 예: 통합과학2). 해당 없으면 빈 문자열",
      "period": "시기 (타임라인일 때. 예: 8월, 9월). 해당 없으면 빈 문자열",
      "priority": "1순위 | 2순위 | 3순위 (문서에 우선순위가 있으면). 없으면 빈 문자열",
      "title": "학생이 할 일 한 줄 — 무엇을 하는지 동사로 끝나게, 40자 이내",
      "detail": "어떻게 하는지 구체적 설명 2~4문장. 문서에 있는 자료명·사이트·수치·조건을 그대로 살릴 것"
    }
  ]
}

${ROADMAP_EASY_STYLE}

[원칙]
- title과 detail은 학생이 혼자 읽고 바로 따라 할 수 있게 쓴다. detail에는 "무엇을, 어디서(사이트·자료명), 어떻게" 순서로 풀어 쓴다.
- 항목은 반드시 "했다 / 안 했다"로 체크 가능한 단위로 쪼갠다. 진단·평가·칭찬 같은 서술은 항목으로 만들지 말고 summary에만 반영한다.
- 문서의 과목별 설계(각 과목의 직전 학기 연계·교과 융합·진로 연계 주제), 월별 실행 타임라인, 남은 작업 표를 빠짐없이 옮긴다.
- 같은 일이 여러 장에 반복되면 하나로 합치되, 과목별 설계와 타임라인처럼 관점이 다르면 각각 남긴다.
- 문서에 없는 내용을 지어내지 않는다. 자료 출처·사이트명(GBIF, 기상자료개방포털 등)은 원문 그대로 쓴다.
- 항목 수는 문서 분량에 맞춰 20~60개.`;
  const userMsg = `[파일명] ${filename || '로드맵 문서'}\n\n[로드맵 전문]\n${String(text).slice(0, 60000)}`;

  const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens: 16000 });
  const m = String(reply).match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AI 응답에서 로드맵 JSON을 찾지 못했습니다');
  const parsed = JSON.parse(m[0]);
  const items = (Array.isArray(parsed.items) ? parsed.items : []).filter(it => it && String(it.title || '').trim());
  if (!items.length) throw new Error('실행 항목을 추출하지 못했습니다 (문서 내용을 확인해 주세요)');
  return { title: parsed.title || '', student: parsed.student || '', summary: parsed.summary || '', items };
}

// 선생님: 학생 로드맵 조회 / 저장 / 삭제
app.get('/api/board/students/:id/roadmaps', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, roadmaps: await listRoadmaps(Number(req.params.id)) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/board/students/:id/roadmaps', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, roadmap: await createRoadmap(Number(req.params.id), req.body || {}) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/roadmap/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getRoadmapOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await updateRoadmap(Number(req.params.id), req.body || {});
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/roadmap/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getRoadmapOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteRoadmap(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 선생님: 항목 추가 / 수정(체크 포함) / 삭제
// 로드맵 쉽게 풀어쓰기 — 내용·구조·체크 기록은 그대로 두고 문장만 학생 눈높이로 다시 쓴다
app.post('/api/roadmap/:id/simplify', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });
  try {
    const owner = await getRoadmapOwner(id);
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
  } catch (e) { return res.status(500).json({ success: false, message: e.message }); }
  const rm = await getRoadmap(id).catch(() => null);
  if (!rm) return res.status(404).json({ success: false, message: '로드맵을 찾을 수 없습니다' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const sendDone = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  try {
    // 1단계 — 전문(마크다운) 풀어쓰기
    let newBody = rm.body || '';
    if (newBody.trim()) {
      send({ stage: 'body', message: '로드맵 전문을 쉬운 문장으로 다시 쓰는 중… (몇 분 걸릴 수 있습니다)' });
      const bodySystem = `당신은 입시 컨설팅 보고서를 학생과 학부모가 읽기 쉽게 다듬는 편집자입니다.
아래에 주어지는 "생기부 로드맵" 마크다운 문서를 다시 씁니다.

[지켜야 할 것]
- 내용·결론·수치·자료명·원문 인용("...")·우선순위는 하나도 바꾸지 않는다. 문장만 쉽게 풀어 쓴다.
- 마크다운 구조를 유지한다: 제목(#·##)의 개수와 순서, 표의 행·열 수를 그대로 둔다. 표 칸 안의 압축된 낱말 조각은 뜻이 통하는 문장으로 풀어 쓴다.
- 새 내용을 추가하거나 기존 내용을 빼지 않는다.

${ROADMAP_EASY_STYLE}

[출력 — 다시 쓴 마크다운 문서 전체만. 설명·머리말 금지]`;
      const rewritten = await callAIModel({ aiModel, submodel, apiKey, systemPrompt: bodySystem, userMsg: String(rm.body).slice(0, 80000), maxTokens: 16000 });
      if (!rewritten?.trim()) throw new Error('전문을 다시 쓰지 못했습니다');
      newBody = rewritten.trim();
    }

    // 2단계 — 요지 + 항목 설명 풀어쓰기 (id 기준으로 되돌려 받아 그대로 반영)
    send({ stage: 'items', message: '요지와 체크 항목 설명을 쉬운 문장으로 다시 쓰는 중…' });
    const itemsInput = (rm.items || []).map(it => ({ id: it.id, title: it.title, detail: it.detail || '' }));
    const itemsSystem = `당신은 입시 컨설팅 문서를 학생 눈높이로 다듬는 편집자입니다.
로드맵의 요지(summary)와 체크 항목들(title/detail)을 쉬운 문장으로 다시 씁니다.

[지켜야 할 것]
- 각 항목이 시키는 일 자체(무엇을 하는가)와 수치·자료명·사이트명은 바꾸지 않는다.
- title은 "~하기"로 끝나는 한 문장, 40자 이내. detail은 학생이 혼자 읽고 따라 할 수 있게 "무엇을, 어디서, 어떻게" 순서로 2~4문장.
- id는 입력 그대로 돌려준다. 항목을 빼거나 추가하지 않는다.

${ROADMAP_EASY_STYLE}

[출력 — 반드시 JSON 객체 하나만. 코드펜스·설명 금지]
{"summary": "다시 쓴 요지", "items": [{"id": 1, "title": "...", "detail": "..."}]}`;
    const reply = await callAIModel({
      aiModel, submodel, apiKey, systemPrompt: itemsSystem,
      userMsg: JSON.stringify({ summary: rm.summary || '', items: itemsInput }).slice(0, 60000),
      maxTokens: 16000,
    });
    const m = String(reply).match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI 응답에서 JSON을 찾지 못했습니다');
    const parsed = JSON.parse(m[0]);

    // 저장 — 체크(done)·학생 메모(note)는 건드리지 않는다
    await updateRoadmap(id, { body: newBody, summary: parsed.summary || rm.summary });
    const byId = new Map((rm.items || []).map(it => [it.id, it]));
    for (const it of (Array.isArray(parsed.items) ? parsed.items : [])) {
      const orig = byId.get(Number(it.id));
      if (!orig) continue;
      const patch = {};
      if (it.title?.trim()) patch.title = String(it.title).trim();
      if (it.detail?.trim()) patch.detail = String(it.detail).trim();
      if (Object.keys(patch).length) await updateRoadmapItem(orig.id, patch);
    }
    sendDone({ success: true });
  } catch (err) {
    console.error('[roadmap/simplify] 오류:', err.message);
    sendDone({ success: false, message: err.message });
  }
});

// 로드맵 워드(.docx) 다운로드 — 프리미엄(관리자) 전용. 일반 학원 계정은 403.
app.get('/api/roadmap/:id/docx', requireAdmin, async (req, res) => {
  try {
    const rm = await getRoadmap(Number(req.params.id));
    if (!rm) return res.status(404).json({ success: false, message: '로드맵을 찾을 수 없습니다' });
    const { generateRoadmapDocx } = await import('./services/roadmapDocx.js');
    const buf = await generateRoadmapDocx(rm, brandFrom(req));
    const filename = encodeURIComponent(`${rm.student_name || '학생'}_생기부_로드맵.docx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    res.setHeader('Content-Length', buf.length);
    res.end(buf);
  } catch (e) {
    console.error('[roadmap/docx] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// 로드맵 PDF 다운로드 — 프리미엄(관리자) 전용. 일반 학원 계정은 403.
app.get('/api/roadmap/:id/pdf', requireAdmin, async (req, res) => {
  try {
    const rm = await getRoadmap(Number(req.params.id));
    if (!rm) return res.status(404).json({ success: false, message: '로드맵을 찾을 수 없습니다' });
    const pdf = await generateRoadmapPDF(rm, brandFrom(req));
    const filename = encodeURIComponent(`${rm.student_name || '학생'}_생기부_로드맵.pdf`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    res.setHeader('Content-Length', pdf.length);
    res.end(pdf);
  } catch (e) {
    console.error('[roadmap/pdf] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

app.post('/api/roadmap/:id/items', requireAuth, async (req, res) => {
  try {
    const owner = await getRoadmapOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, item: await addRoadmapItem(Number(req.params.id), req.body || {}) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/roadmap/items/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getRoadmapItemOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    res.json({ success: true, item: await updateRoadmapItem(Number(req.params.id), req.body || {}) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/roadmap/items/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getRoadmapItemOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteRoadmapItem(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 셀프: 열람 코드로 본인 로드맵 항목 체크·수정·삭제·추가 (코드 자체가 인증)
const STUDENT_CODE_RE = /^S[0-9A-F]{8}$/;
async function studentIdFromCode(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!STUDENT_CODE_RE.test(c)) return null;
  return await getStudentIdByCode(c);
}
app.patch('/api/student-view/:code/roadmap-items/:itemId', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const itemId = Number(req.params.itemId);
    if (await getRoadmapItemStudentId(itemId) !== sid) return res.status(403).json({ success: false, message: '본인 항목이 아닙니다' });
    const { done, note, title, detail, subject, period, priority, section } = req.body || {};
    res.json({ success: true, item: await updateRoadmapItem(itemId, { done, note, title, detail, subject, period, priority, section }) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/student-view/:code/roadmap-items/:itemId', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const itemId = Number(req.params.itemId);
    if (await getRoadmapItemStudentId(itemId) !== sid) return res.status(403).json({ success: false, message: '본인 항목이 아닙니다' });
    await deleteRoadmapItem(itemId);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/student-view/:code/roadmaps/:rid/items', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const rid = Number(req.params.rid);
    if (await getRoadmapStudentId(rid) !== sid) return res.status(403).json({ success: false, message: '본인 로드맵이 아닙니다' });
    res.json({ success: true, item: await addRoadmapItem(rid, req.body || {}) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── 🎤 면접 연습 (학생 페이지) — 코드가 곧 인증. 문항은 선생님이 연습 공개한 면접 전략 리포트에서만 나온다
const PRACTICE_DAILY_LIMIT = 200;
app.get('/api/student-view/:code/interview-practice', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const [sets, records] = await Promise.all([listOpenPracticeSets(sid), listPractice(sid, 200)]);
    // 공개된 리포트의 지원 카드(대학·학과)마다 그 대학 공식 기출을 붙인다 — 선생님이 연 대학만
    const seen = new Set(), bank = [];
    for (const c of sets.flatMap((st) => st.cards)) {
      const k = `${c.univ}|${c.dept}`;
      if (seen.has(k)) continue; seen.add(k);
      const items = bankForCard(c.univ, c.dept, 15);
      if (items.length) bank.push({ univ: c.univ, dept: c.dept, questions: items.map((it) => ({
        bankId: it.id, q: it.q, passage: it.psg || '', follow: (it.fu || [])[0] || '', followType: (it.fu || []).length ? '꼬리' : '',
        intent: it.intent || '', sample: it.ev || '', type: it.type, year: it.y, dept: it.dept, source: it.source })) });
    }
    res.json({ success: true, sets, records: records.map(forStudent), bank });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.post('/api/student-view/:code/interview-practice', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const b = req.body || {};
    if (!String(b.question || '').trim()) return res.status(400).json({ success: false, message: '질문이 비었습니다' });
    if (b.interviewId && !(await isOpenInterviewOf(Number(b.interviewId), sid)))
      return res.status(403).json({ success: false, message: '연습이 공개된 리포트가 아닙니다' });
    if (await countPracticeToday(sid) >= PRACTICE_DAILY_LIMIT)
      return res.status(429).json({ success: false, message: `하루 연습 저장은 ${PRACTICE_DAILY_LIMIT}개까지입니다` });
    res.json({ success: true, record: forStudent(await addPractice(sid, { ...b, interviewId: b.interviewId ? Number(b.interviewId) : null })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/student-view/:code/interview-practice/:pid', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const pid = Number(req.params.pid);
    if (await getPracticeStudentId(pid) !== sid) return res.status(403).json({ success: false, message: '본인 기록이 아닙니다' });
    res.json({ success: true, record: forStudent(await updatePractice(pid, { retry: req.body?.retry })) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/student-view/:code/interview-practice/:pid', async (req, res) => {
  try {
    const sid = await studentIdFromCode(req.params.code);
    if (!sid) return res.status(404).json({ success: false, message: '유효하지 않은 코드입니다' });
    const pid = Number(req.params.pid);
    if (await getPracticeStudentId(pid) !== sid) return res.status(403).json({ success: false, message: '본인 기록이 아닙니다' });
    await deletePractice(pid);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 선생님 보드 — 학생의 면접 연습 기록·코멘트, 리포트별 연습 공개 토글
app.get('/api/board/students/:id/interview-practice', requireAuth, async (req, res) => {
  try {
    const sid = Number(req.params.id);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    const [reports, records] = await Promise.all([listStudentInterviews(sid), listPractice(sid, 300)]);
    res.json({ success: true, reports, records });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/board/students/:id/interview-practice/:pid', requireAuth, async (req, res) => {
  try {
    const sid = Number(req.params.id), pid = Number(req.params.pid);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    if (await getPracticeStudentId(pid) !== sid) return res.status(404).json({ success: false, message: '기록 없음' });
    const { retry, teacherComment } = req.body || {};
    res.json({ success: true, record: await updatePractice(pid, { retry, teacherComment }) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/students/:id/interview-practice/:pid', requireAuth, async (req, res) => {
  try {
    const sid = Number(req.params.id), pid = Number(req.params.pid);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    if (await getPracticeStudentId(pid) !== sid) return res.status(404).json({ success: false, message: '기록 없음' });
    await deletePractice(pid);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 🤖 면접 연습 AI 첨삭 — 선생님 키로. 결과는 선생님만 본다(학생에게는 선생님이 코멘트로 옮긴 것만)
app.post('/api/board/students/:id/interview-practice/:pid/ai-review', requireAuth, async (req, res) => {
  const sid = Number(req.params.id), pid = Number(req.params.pid);
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });
  if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
  const rec = await getPractice(pid).catch(() => null);
  if (!rec || rec.student_id !== sid) return res.status(404).json({ success: false, message: '기록 없음' });
  if (!String(rec.answer || '').trim()) return res.status(400).json({ success: false, message: '답변이 비어 있어 첨삭할 수 없습니다' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const sendDone = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  try {
    send({ stage: 'context', message: '학생부와 문항 자료를 모으는 중…' });
    const interview = rec.interview_id ? await getInterview(rec.interview_id).catch(() => null) : null;
    const bankItem = !interview && rec.bank_id ? getBankItem(rec.bank_id) : null;
    const ctx = await pickStudentContext(req, sid);
    if (ctx.error) return sendDone({ success: false, message: ctx.error });
    send({ stage: 'review', message: '답변을 학생부와 대조하며 첨삭하는 중…' });
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt: PRACTICE_REVIEW_SYSTEM,
      userMsg: reviewUserMsg(rec, ctx.section, questionInfo(rec, { interview, bankItem })), maxTokens: 6000 });
    const review = parseJsonLoose(reply, '첨삭 JSON');
    review.model = submodel;
    sendDone({ success: true, record: await setPracticeAiReview(pid, review) });
  } catch (e) { sendDone({ success: false, message: e.message }); }
});

app.patch('/api/board/students/:id/interviews/:iid/practice-open', requireAuth, async (req, res) => {
  try {
    const sid = Number(req.params.id);
    if (!(await canEditStudent(req, sid))) return res.status(403).json({ success: false, message: '학생 권한 없음' });
    const ok = await setPracticeOpen(Number(req.params.iid), sid, !!req.body?.open);
    if (!ok) return res.status(404).json({ success: false, message: '이 학생의 리포트가 아닙니다' });
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 학생 첨부파일 업로드 / 다운로드 / 삭제
app.post('/api/board/students/:id/files', requireAuth, upload.array('files', 10), async (req, res) => {
  try {
    if (!(await canEditStudent(req, Number(req.params.id)))) return res.status(403).json({ success: false, message: '권한 없음' });
    const out = [];
    for (const f of (req.files || [])) {
      const fname = fixFilename(f.originalname);
      if (f.size > 15 * 1024 * 1024) { out.push({ name: fname, error: '15MB 초과' }); continue; }
      out.push(await addFile(Number(req.params.id), { name: fname, mime: f.mimetype, size: f.size, kind: req.body.kind || '', data: f.buffer }));
    }
    res.json({ success: true, files: out });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.get('/api/board/files/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getFileStudentOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    const f = await getFile(Number(req.params.id));
    if (!f) return res.status(404).json({ success: false, message: '파일 없음' });
    const filename = encodeURIComponent(f.name || 'file');
    res.setHeader('Content-Type', f.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    res.end(f.data);
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.delete('/api/board/files/:id', requireAuth, async (req, res) => {
  try {
    const owner = await getFileStudentOwner(Number(req.params.id));
    if (req.user.role !== 'admin' && owner !== req.user.userId) return res.status(403).json({ success: false, message: '권한 없음' });
    await deleteFile(Number(req.params.id));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── 채팅 파일 업로드 (PDF 텍스트 추출 / 이미지 base64 변환) ──
const chatUpload = upload.array('files', 5);
app.post('/api/chat-upload', requireAuth, chatUpload, async (req, res) => {
  try {
    const files = req.files || [];
    const results = [];
    for (const file of files) {
      if (file.mimetype === 'application/pdf') {
        try {
          const parsed = await pdfParse(file.buffer);
          results.push({ name: file.originalname, type: 'pdf', text: parsed.text.slice(0, 8000) });
        } catch (e) {
          results.push({ name: file.originalname, type: 'pdf', text: `[PDF 추출 실패: ${e.message}]` });
        }
      } else if (file.mimetype.startsWith('image/')) {
        const base64 = file.buffer.toString('base64');
        results.push({ name: file.originalname, type: 'image', mimeType: file.mimetype, base64 });
      }
    }
    res.json({ success: true, files: results });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 학생 보드 자료를 프롬프트 블록으로 — 상담이 "일반론"이 아니라 이 학생 이야기가 되게 하는 핵심.
// 기록 본문은 길어서 통째로 넣으면 컨텍스트를 잡아먹으므로 항목당·전체 상한을 둔다.
function buildStudentSection(sc) {
  if (!sc) return '';
  const p = sc.profile || {};
  const lines = [`\n=== 상담 대상 학생 자료 (학생 보드에서 불러옴) ===`];
  lines.push(`[학생] ${p.name || '이름없음'} / ${p.school || '학교 미입력'} / ${p.grade || '학년 미입력'}`);
  lines.push(`[희망 전공] ${p.major || '미입력'} / [목표 대학] ${p.targetUniv || '미입력'} / [진행 단계] ${p.status || '미입력'}`);
  if (p.gpa != null && p.gpa !== '') lines.push(`[대표 내신(전 교과 환산)] ${p.gpa}등급 — 지원 판단은 이 값을 기준으로 하라`);
  if (p.notes) lines.push(`[선생님 메모] ${String(p.notes).slice(0, 600)}`);

  const grades = sc.grades || [];
  if (grades.length) {
    lines.push(`[내신 추이] ${grades.map((g) => `${g.term} ${g.gpa ?? '-'}`).join(' · ')}`);
  }

  const pls = sc.placements || [];
  if (pls.length) {
    lines.push(`[입결 콘솔 배치 기록 — ${pls.length}건]`);
    pls.slice(0, 25).forEach((x) => {
      lines.push(` - ${x.univName || ''} ${x.dept || ''} ${x.track || ''}(${x.typeName || ''}) · 판정 ${x.verdict || '—'}` +
        `${x.aiVerdict ? ` / AI ${x.aiVerdict}` : ''} · 70%컷 ${x.cut70 ?? '—'}(${x.cutYear || ''}) · 저장 내신 ${x.grade ?? '—'}` +
        `${x.aiReason ? ` · ${String(x.aiReason).slice(0, 80)}` : ''}`);
    });
  }

  const rms = sc.roadmaps || [];
  if (rms.length) {
    lines.push(`[생기부 로드맵 진행]`);
    rms.slice(0, 5).forEach((r) => {
      lines.push(` - ${r.title || '로드맵'} · 완료 ${r.done ?? 0}/${r.total ?? 0}` +
        (r.pending?.length ? ` · 미완료: ${r.pending.slice(0, 8).join(', ')}` : ''));
    });
  }

  const recs = sc.records || [];
  if (recs.length) {
    let budget = 40000;
    lines.push(`[학생 기록 — ${recs.length}건, 선생님이 선택한 항목]`);
    for (const r of recs) {
      if (budget <= 0) { lines.push(' (이하 생략 — 분량 초과)'); break; }
      const body = String(r.content || '').slice(0, Math.min(9000, budget));
      budget -= body.length;
      lines.push(`\n──── [${r.type || '기록'}] ${r.title || ''} (${String(r.date || '').slice(0, 10)}) ────\n${body}`);
    }
  }
  lines.push(`=== 학생 자료 끝 ===
위 자료는 이 학생에 대해 실제로 쌓인 기록이다. 상담 답변은 반드시 이 학생의 내신·기록·배치 상황에 맞춰 구체적으로 하라.
자료에 없는 사실은 지어내지 말고, 판단에 필요한 자료가 없으면 무엇이 더 필요한지 밝혀라.`);
  return lines.join('\n');
}

// ── 채팅 엔드포인트 (파일 컨텍스트 + 분석 컨텍스트 + 학생 보드 자료 지원) ──
app.post('/api/chat', requireAuth, async (req, res) => {
  const { message, history = [], analysisContext, fileContents, imageData, studentContext } = req.body;
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];

  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음' });
  if (!message) return res.status(400).json({ success: false, message: '메시지 없음' });

  try {
    const kb = await getCachedKnowledgeBase(null);

    // 분석 컨텍스트가 있으면 시스템 프롬프트에 포함
    let analysisSection = '';
    if (analysisContext) {
      const { studentData, results } = analysisContext;
      analysisSection = `\n=== 현재 로드된 분석 데이터 ===
학생: ${studentData?.name || '미입력'} / 전공: ${studentData?.major || '미입력'} / 목표: ${studentData?.targetUniv || '미입력'}
${Object.entries(results || {}).filter(([_, v]) => v).map(([k, v]) => `[${k}] ${v.slice(0, 2000)}`).join('\n\n')}
=== 분석 데이터 끝 ===
사용자가 위 분석 데이터에 대해 질문하면 해당 내용을 참고하여 답변하라.`;
    }

    // 학생 보드 자료 컨텍스트
    const studentSection = buildStudentSection(studentContext);

    // 파일 컨텍스트 (PDF 텍스트)
    let fileSection = '';
    if (fileContents && fileContents.length > 0) {
      fileSection = '\n=== 사용자가 첨부한 파일 내용 ===\n' +
        fileContents.map(f => `[${f.name}]\n${f.text}`).join('\n\n') +
        '\n=== 첨부 파일 끝 ===\n위 파일 내용을 참고하여 답변하라.';
    }

    const systemPrompt = `당신은 대한민국 최고 수준의 입시 전문 컨설턴트입니다.
15년 이상의 학생부종합전형 컨설팅 경험을 보유하고 있으며 서울대·연세대·고려대 합격자를 다수 배출했습니다.

아래 지식베이스를 참고하여 사용자의 질문에 전문적으로 답변하세요.
지식베이스에 있는 내용을 우선 활용하고, 없는 내용은 일반 지식으로 보완하세요.
답변은 구체적이고 실행 가능한 조언을 포함하세요.

[출력 형식 원칙 — 최우선 준수]
- 이모티콘, 이모지, 유니코드 특수기호를 절대 사용하지 마라 (모든 이모지/이모티콘 금지)
- 허용되는 기호: 번호(1. 2. 3.), 기호(-, *, >), 대괄호([항목]), 구분선(──)만 사용
- 강조는 **볼드**만 사용
- 전문 컨설팅 보고서 톤을 유지하라

=== 지식베이스 — 대입정책 ===
${kb.대입정책 || '(자료 없음)'}

=== 지식베이스 — 대학별전형 ===
${kb.대학별전형 || '(자료 없음)'}

=== 합격자 사례 ===
${kb.합격자사례 || '(자료 없음)'}${studentSection}${analysisSection}${fileSection}`;

    let reply;

    // 이미지가 포함된 경우 멀티모달 메시지 구성
    const hasImages = imageData && imageData.length > 0;

    if (aiModel === 'gemini') {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: getModelId('gemini', submodel) });
      const chatHistory = history.map(h => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.content }],
      }));
      const chat = model.startChat({
        history: [
          { role: 'user', parts: [{ text: '시스템 지침: ' + systemPrompt }] },
          { role: 'model', parts: [{ text: '네, 입시 전문 컨설턴트로서 답변하겠습니다.' }] },
          ...chatHistory,
        ],
      });
      const parts = [{ text: message }];
      if (hasImages) {
        for (const img of imageData) {
          parts.push({ inlineData: { mimeType: img.mimeType, data: img.base64 } });
        }
      }
      const result = await chat.sendMessage(parts);
      reply = result.response.text();

    } else if (aiModel === 'gpt') {
      const OpenAI = (await import('openai')).default;
      const openai = new OpenAI({ apiKey });
      const userContent = hasImages
        ? [{ type: 'text', text: message }, ...imageData.map(img => ({ type: 'image_url', image_url: { url: `data:${img.mimeType};base64,${img.base64}` } }))]
        : message;
      const messages = [
        { role: 'system', content: systemPrompt },
        ...history.map(h => ({ role: h.role, content: h.content })),
        { role: 'user', content: userContent },
      ];
      const response = await openai.chat.completions.create({
        model: getModelId('gpt', submodel),
        max_completion_tokens: 8000,
        messages,
      });
      reply = response.choices[0].message.content;

    } else {
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const client = new Anthropic({ apiKey });
      const userContent = hasImages
        ? [...imageData.map(img => ({ type: 'image', source: { type: 'base64', media_type: img.mimeType, data: img.base64 } })), { type: 'text', text: message }]
        : message;
      const messages = [
        ...history.map(h => ({ role: h.role, content: h.content })),
        { role: 'user', content: userContent },
      ];

      // web_search 도구 활성화 (tool use loop)
      // Sonnet 5 / Opus 5는 동적 필터링이 붙은 최신 web_search 변형을 지원한다.
      const webSearchTool = { type: 'web_search_20260209', name: 'web_search', max_uses: 5 };
      let currentMessages = messages;
      let response;
      for (let i = 0; i < 10; i++) {
        response = await client.messages.create({
          model: getModelId('claude', submodel),
          max_tokens: 8000,
          system: systemPrompt,
          tools: [webSearchTool],
          messages: currentMessages,
        });
        if (response.stop_reason !== 'tool_use') break;

        // tool_use 블록 처리 → tool_result로 응답
        currentMessages = [
          ...currentMessages,
          { role: 'assistant', content: response.content },
          {
            role: 'user',
            content: response.content
              .filter(b => b.type === 'tool_use')
              .map(b => ({ type: 'tool_result', tool_use_id: b.id, content: b.content ?? '' })),
          },
        ];
      }
      reply = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
    }

    res.json({ success: true, reply });
  } catch (err) {
    console.error(`[chat/${aiModel}] 오류:`, err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── 채팅 검증 결과 반영 ──────────────────────────
app.post('/api/chat-refine', requireAuth, async (req, res) => {
  const { question, originalAnswer, verifyText, studentData } = req.body;
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];

  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음' });

  const systemPrompt = `당신은 대한민국 최고 수준의 입시 전문 컨설턴트입니다.
아래에 원본 답변과 다른 AI의 교차 검증 피드백이 제공됩니다.
검증 피드백에서 지적된 문제점을 반영하여 원본 답변을 개선한 최종 버전을 작성하세요.

[출력 형식 원칙]
- 이모티콘, 이모지, 유니코드 특수기호를 절대 사용하지 마라
- 허용 기호: 번호(1. 2. 3.), 기호(-, *, >), 대괄호([항목]), 구분선(──), 표 구분(|), 볼드(**) 만 허용
- 전문 컨설팅 보고서 톤 유지 (합니다체)

[개선 원칙]
1. 원본 답변의 구조·분량·표 형식을 그대로 유지하라. 삭제하거나 줄이지 마라.
2. 검증에서 지적된 오류·개선점만 정확히 반영하라.
3. 검증에서 지적되지 않은 내용은 원본 그대로 유지하라.
4. 메타 표현 절대 금지: "수정됨", "개선됨", "검증 반영", "기존 답변", "이전 답변" 등
5. 처음부터 그렇게 작성된 전문 답변처럼 자연스럽게 서술하라.`;

  const userMsg = `[원본 질문]\n${question || ''}\n\n[원본 답변]\n${originalAnswer}\n\n[교차 검증 피드백]\n${verifyText}\n\n위 검증 피드백을 반영하여 원본 답변을 개선해주세요.`;

  try {
    let reply;
    if (aiModel === 'gemini') {
      const { GoogleGenerativeAI } = await import('@google/generative-ai');
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: getModelId('gemini', submodel || aiModel) });
      const result = await model.generateContent([{ text: systemPrompt }, { text: userMsg }]);
      reply = result.response.text();
    } else if (aiModel === 'gpt') {
      const OpenAI = (await import('openai')).default;
      const openai = new OpenAI({ apiKey });
      const response = await openai.chat.completions.create({
        model: getModelId('gpt', submodel || aiModel),
        max_completion_tokens: 8000,
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMsg }],
      });
      reply = response.choices[0].message.content;
    } else {
      // content[0] 을 그대로 읽지 않는다 — Claude 5 는 첫 블록이 사고(thinking)라 .text 가 없다.
      // 사고 토큰 여유분까지 callAIModel 이 챙긴다(/api/verify 와 같은 이유).
      reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens: 8000 });
    }
    res.json({ success: true, reply });
  } catch (err) {
    console.error(`[chat-refine/${aiModel}] 오류:`, err.message);
    res.status(500).json({ success: false, message: friendlyAIError(err, aiModel) });
  }
});

// ── AI 교차 검증 엔드포인트 ──────────────────────────
app.post('/api/verify', requireAuth, async (req, res) => {
  const { studentData, analysisText, originalModel } = req.body;
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];

  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음' });
  if (!analysisText) return res.status(400).json({ success: false, message: '분석 데이터 없음' });

  const studentName = studentData?.name || '학생';
  const systemPrompt = `당신은 대한민국 최고 수준의 입시 전문 컨설턴트이자 분석 검증 전문가입니다.
다른 AI(${originalModel || 'AI'})가 작성한 입시 분석 결과를 검증하고 피드백을 제공합니다.

[검증 원칙]
1. 각 섹션별로 분석의 정확성, 논리적 일관성, 실현 가능성을 평가하라
2. 구체적인 수정 제안을 개별 항목으로 제시하라
3. 각 제안에는 해당 섹션, 문제점, 수정 방향을 명확히 포함하라

[출력 형식 — 반드시 JSON 배열로 출력]
아래 형식의 JSON 배열만 출력하라. 마크다운이나 설명 텍스트 없이 순수 JSON만 출력:

[
  {
    "section": "해당 섹션명 (예: 학업역량 심층 분석)",
    "type": "error" | "improve" | "add",
    "title": "지적 사항 한 줄 요약",
    "detail": "구체적 설명 (현재 문제점 + 수정 방향)",
    "priority": "high" | "medium" | "low"
  }
]

type 설명:
- "error": 사실 오류, 논리적 모순 (반드시 수정 필요)
- "improve": 개선 제안 (더 나은 분석 가능)
- "add": 누락된 관점 추가 제안

priority 설명:
- "high": 분석 신뢰도에 직접 영향
- "medium": 분석 품질 향상에 도움
- "low": 있으면 좋지만 필수는 아님

최소 5개, 최대 15개 항목을 제시하라.
이모티콘/이모지 절대 금지.

[합격 사례 매칭(0단계)은 특히 꼼꼼히 보라]
이 섹션은 원장이 학부모 앞에 놓는 표라, 여기가 틀리면 상담 전체가 어긋난다. 아래를 어기면 "error"로 잡아라.
- 학생 내신보다 한참 위인 사례가 TOP에 올라와 있는가. 아래 격차 기준을 넘으면 그 사례는 올라오면 안 된다.
  · 학생부교과 사례: 학생이 0.5등급 초과로 낮으면 참고 제한, 1.0등급 초과면 참고 불가
  · 학생부종합 사례: 학생이 1.0등급 초과로 낮으면 참고 제한, 1.5등급 초과면 참고 불가
- 표에 합격자 내신 · 학생 내신 · 격차가 드러나 있는가. 하나라도 빠졌으면 지적하라.
- 활동이 닮았다는 이유만으로 상위권 사례를 붙이지 않았는가. 활동 유사성은 내신 격차를 대체하지 못한다.
- 자사고·특목고 사례를 일반고 학생에게 붙이며 고교 유형 차이를 적지 않았는가.
- 학생 내신이 미입력인데 성적 비교를 지어내지 않았는가.
⚠ 반대로, 이미 적혀 있는 격차·유사도·주의 문구를 "면책성 표현이니 빼라"고 지적하지는 마라.
  그건 면책이 아니라 사실이고, 지우면 표가 "여기 지원해도 된다"로 읽힌다.
지적할 때 section 은 "합격자 사례 매칭 분석" 으로 적어라.

[학생 정보]
이름: ${studentName}
학교: ${studentData?.school || '미입력'}
계열: ${studentData?.major || '미입력'}
내신: ${studentData?.gpa || '미입력'}등급   ← 사례 매칭의 격차는 이 값을 기준으로 따져라
목표대학: ${studentData?.targetUniv || '미입력'}`;

  try {
    // ⚠ 여기서 SDK를 직접 부르지 않는다.
    // Claude 5 계열과 GPT·Gemini pro 계열은 **사고(thinking) 토큰을 출력 한도 안에서 먼저 쓴다.**
    // 한도를 그대로 주면 사고만 하다 예산을 채워 본문이 빈 문자열로 돌아오고, Claude 는
    // content[0] 이 사고 블록이라 `.text` 가 undefined 가 된다.
    // 그 처리(여유분 + 빈 응답 감지)는 callAIModel 한 곳에 있는데 이 라우트만 자기가 따로
    // 부르고 있었다 — 교차 검증이 늘 '0건'으로 뜨던 진짜 원인이다(원장 제보 2026-09-07).
    const reply = await callAIModel({
      aiModel,
      submodel,
      apiKey,
      systemPrompt,
      userMsg: `아래는 ${originalModel || '다른 AI'}가 작성한 분석 결과입니다. 검증해 주세요.\n\n${analysisText}`,
      maxTokens: 8000,
    });

    // 서버에서 JSON 파싱 시도 → 프론트엔드 파싱 실패 방지
    let parsedItems = null;
    try {
      let cleaned = reply.trim();
      // 마크다운 코드블록 제거
      const codeBlockMatch = cleaned.match(/```(?:json)?\s*\n?([\s\S]*?)```/i);
      if (codeBlockMatch) cleaned = codeBlockMatch[1].trim();
      // 1차: 전체 JSON 배열 파싱
      const jsonStart = cleaned.indexOf('[');
      const jsonEnd = cleaned.lastIndexOf(']');
      if (jsonStart >= 0 && jsonEnd > jsonStart) {
        try {
          let jsonStr = cleaned.slice(jsonStart, jsonEnd + 1);
          jsonStr = jsonStr.replace(/,\s*([}\]])/g, '$1');
          const arr = JSON.parse(jsonStr);
          if (Array.isArray(arr) && arr.length > 0) parsedItems = arr;
        } catch { /* 전체 파싱 실패 → 개별 객체 추출 */ }
      }
      // 2차: 전체 파싱 실패 시 개별 JSON 객체를 하나씩 추출 (잘린 JSON 대응)
      if (!parsedItems) {
        const objectRegex = /\{[^{}]*"section"\s*:\s*"[^"]*"[^{}]*"type"\s*:\s*"[^"]*"[^{}]*\}/g;
        const matches = cleaned.match(objectRegex);
        if (matches && matches.length > 0) {
          const items = [];
          for (const m of matches) {
            try {
              const obj = JSON.parse(m);
              if (obj.section && obj.type) items.push(obj);
            } catch { /* skip */ }
          }
          if (items.length > 0) parsedItems = items;
        }
      }
    } catch (e) {
      console.warn('[verify] JSON 파싱 실패:', e.message);
    }
    console.log(`[verify] 파싱 결과: ${parsedItems ? parsedItems.length + '개 항목' : '실패'}`);

    // 항목으로 못 나눴으면 그 사실을 알린다 — 화면에 '0건'만 뜨면 원장은 검증이 실패한 건지
    // 지적할 게 없는 건지 알 수 없다.
    res.json({ success: true, reply, parsedItems, parseFailed: !parsedItems });
  } catch (err) {
    console.error(`[verify/${aiModel}] 오류:`, err.message);
    res.status(500).json({ success: false, message: friendlyAIError(err, aiModel) });
  }
});

app.post('/api/analyze', requireAuth, pdfFields, async (req, res) => {
  let studentData;
  let reusedPdfTexts = '';
  let pdfPassword = '';   // 비밀번호 걸린 정부24 생기부용
  let existingResults = null;
  let sectionsToRun = null;
  try {
    studentData = JSON.parse(req.body.studentData);
    if (req.body.pdfTexts) reusedPdfTexts = String(req.body.pdfTexts);
    if (req.body.pdfPassword) pdfPassword = String(req.body.pdfPassword).trim();
    if (req.body.existingResults) existingResults = JSON.parse(req.body.existingResults);
    if (req.body.sectionsToRun) {
      const parsed = JSON.parse(req.body.sectionsToRun);
      if (Array.isArray(parsed) && parsed.length > 0) sectionsToRun = parsed;
    }
  } catch (e) {
    return res.status(400).json({ error: '요청 데이터 파싱 오류: ' + e.message });
  }

  if (!studentData?.name) return res.status(400).json({ error: '학생 이름 필수' });
  // 🏫 재학 학교 대표본(원장이 검토한 학교 해설)이 있으면 3엔진 공통 학생 맥락(studentContextBlock)에 붙는다
  //   🔒 관리자 분석에만 — 학원 코드 이용자의 결과물에 다른 학원 해설 내용이 섞여 나가면 안 된다
  studentData.schoolBrief = isAdminReq(req) ? await repBriefForSchool(studentData.school).catch(() => '') : '';
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  // 🔒 서버(원장) 키 폴백은 관리자만 — 학원 코드 이용자가 키 없이 분석하면 원장 API 비용이 나갔다(2026-10-01 점검).
  const apiKey = req.headers['x-api-key'] || (isAdminReq(req) ? process.env.ANTHROPIC_API_KEY : '');
  if (!apiKey) return res.status(400).json({ success: false, error: 'API 키 없음 (설정에서 입력)', message: 'API 키 없음 (설정에서 입력)' });

  // 사용량 기록 (로그인 이용자인 경우)
  if (req.user?.role === 'user' && req.user?.userId) {
    const ip = getIp(req);
    logEvent({ userId: req.user.userId, type: 'analyze', detail: `${studentData.name} / ${studentData.major || ''}`, ip });
    if (req.user.jti) touchSession(req.user.jti);
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  // SSE keepalive: 8초마다 핑 전송 (Railway 프록시 타임아웃 방지)
  const keepAlive = setInterval(() => {
    try { res.write(': keepalive\n\n'); } catch {}
  }, 8000);

  const send = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
    if (typeof res.flush === 'function') res.flush();
  };

  try {
    const useRAG = ragAvailable();
    send({
      type: 'progress',
      step: 0,
      label: useRAG
        ? 'RAG 벡터 검색으로 지식베이스 로딩 중...'
        : 'Google Drive 지식베이스 로딩 중...',
      total: 9,
    });

    let knowledgeBase = { 대입정책: '', 대학별전형: '', 합격자사례: '' };
    let studentDriveFiles = '';

    if (useRAG) {
      // RAG: 벡터 검색으로 관련 청크만 추출 (1~3초)
      try {
        const [ragKb, driveStudent] = await Promise.all([
          loadKnowledgeBaseRAG(studentData, isAdminReq(req) ? { serverEmbed: true } : { embedKey: aiModel === 'gpt' ? req.headers['x-api-key'] : null }).catch(e => {
            console.error('[Analyze] RAG 실패:', e.message);
            return null;
          }),
          loadStudentFiles(studentData.name).catch(e => {
            console.error('[Analyze] 학생파일 오류:', e.message);
            return '';
          }),
        ]);
        if (ragKb) {
          knowledgeBase = ragKb;
          console.log(`[Analyze] RAG 성공 — 청크 ${ragKb._meta?.chunksUsed}개 사용`);
        } else {
          // RAG 실패 시 Drive fallback
          knowledgeBase = await getCachedKnowledgeBase(studentData.major);
        }
        studentDriveFiles = driveStudent;
      } catch (e) {
        console.error('[Analyze] RAG/Drive 모두 실패:', e.message);
      }
    } else {
      // RAG 벡터 없을 때 기존 Drive 방식
      try {
        const driveResult = await Promise.race([
          Promise.all([
            getCachedKnowledgeBase(studentData.major),
            loadStudentFiles(studentData.name).catch(e => {
              console.error('[Analyze] 학생파일 오류:', e.message);
              return '';
            }),
          ]),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Drive 로딩 20초 초과')), 20000)),
        ]);
        knowledgeBase = driveResult[0];
        studentDriveFiles = driveResult[1];
      } catch (driveErr) {
        console.error('[Analyze] Drive 로딩 실패, 빈 데이터로 진행:', driveErr.message);
        if (kbCacheByField[studentData.major]?.data) knowledgeBase = kbCacheByField[studentData.major].data;
      }
    }

    // 합격자 사례가 부족하면 웹 검색으로 보완
    const caseLength = knowledgeBase.합격자사례?.length || 0;
    console.log(`[Analyze] 합격자사례: ${caseLength}자`);
    if (caseLength < 500) {
      console.log(`[Analyze] 합격자사례 부족 → 웹 검색 보완`);
      send({ type: 'progress', step: 0, label: '웹에서 합격 사례 검색 중...', total: 9 });
      try {
        const searchResults = await searchAdmissionCases(studentData.major, studentData.targetUniv);
        if (searchResults) {
          knowledgeBase.합격자사례 += searchResults;
          console.log(`[Analyze] 웹 검색 보완 완료 (${searchResults.length}자 추가)`);
        }
      } catch (searchErr) {
        console.warn('[Analyze] 웹 검색 실패:', searchErr.message);
      }
    }

    // PDF 파일들을 base64로 변환
    const uploadedFiles = req.files || {};
    const pdfDocuments = [];

    console.log('[Analyze] req.files 키:', Object.keys(uploadedFiles));

    const pdfLabels = {
      recordPdf: '생기부 원본',
      gradePdf: '성적표',
      awardsPdf: '수상내역',
      mockExamPdf: '모의고사 성적',
    };

    for (const [key, label] of Object.entries(pdfLabels)) {
      const file = uploadedFiles[key]?.[0];
      if (file) {
        const base64 = file.buffer.toString('base64');
        pdfDocuments.push({ label, base64 });
        console.log(`[Analyze] PDF 수신: ${label} (${(file.size / 1024).toFixed(1)}KB, base64 ${base64.length}자)`);
        send({ type: 'progress', step: 0, label: `${label} PDF 준비 완료 (${(file.size / 1024).toFixed(0)}KB)`, total: 9 });
      }
    }

    console.log(`[Analyze] 총 PDF ${pdfDocuments.length}개 준비 완료`);
    if (pdfDocuments.length === 0) {
      if (reusedPdfTexts) {
        // JSON 재분석 모드: 이전 추출 텍스트를 가짜 pdfDocument로 주입 (base64 없음 → buildUserMessage가 텍스트 전용 모드로 처리)
        pdfDocuments.push({
          label: '이전 분석 PDF 텍스트',
          base64: '',
          preExtractedText: reusedPdfTexts,
        });
        send({ type: 'progress', step: 0, label: `이전 분석의 PDF 텍스트 재사용 (${reusedPdfTexts.length}자)`, total: 9 });
        console.log(`[Analyze] 재분석 모드: PDF 텍스트 ${reusedPdfTexts.length}자 재사용`);
      } else if (studentDriveFiles && studentDriveFiles.trim()) {
        // 업로드 PDF가 없어도, 드라이브 학생폴더에서 불러온 생기부를 '학생 원문'으로 주입한다.
        // (이 처리가 없으면 학생 이름만으로 분석 시 AI에 생기부가 안 들어가 '원문 없음'으로 나온다.)
        // reusedPdfTexts 에도 담아 아래 preExtractedPdfText 초기화·pdf.preExtractedText 재설정에서 그대로 쓰이게 한다.
        reusedPdfTexts = studentDriveFiles.slice(0, PDF_TEXT_CHAR_CAP);
        pdfDocuments.push({
          label: '드라이브 생기부',
          base64: '',
          preExtractedText: reusedPdfTexts,
        });
        send({ type: 'progress', step: 0, label: `드라이브 생기부 사용 (${reusedPdfTexts.length}자)`, total: 9 });
        console.log(`[Analyze] 드라이브 생기부 ${reusedPdfTexts.length}자를 학생 원문으로 주입`);
      } else {
        console.warn('[Analyze] 경고: PDF 파일이 하나도 수신되지 않았습니다!');
      }
    }

    // PDF 텍스트 추출 + 이미지 변환
    let preExtractedPdfText = reusedPdfTexts || '';
    if (pdfDocuments.length > 0) {
      const pdfParseModule = await import('pdf-parse');
      const pdfParseFunc = pdfParseModule.default;

      for (const pdf of pdfDocuments) {
        if (!pdf.base64) continue; // 재분석 모드: base64 없으면 추출 스킵 (preExtractedText 이미 있음)
        const buffer = Buffer.from(pdf.base64, 'base64');
        let text = '';

        // 0차: 암호화 여부 확인. 정부24 생기부는 기본이 비밀번호 보호(보통 생년월일 6자리)라
        // 이걸 구분하지 않으면 텍스트도 이미지도 못 뽑고 근거 없는 리포트가 조용히 나간다.
        const info = inspectPdf(buffer, pdfPassword);
        if (info.needsPassword) {
          const msg = pdfPassword
            ? `${pdf.label}: 비밀번호가 맞지 않습니다. 정부24 생기부는 보통 생년월일 6자리(예: 080220)입니다.`
            : `${pdf.label}: 비밀번호가 걸린 PDF입니다. 업로드 화면의 'PDF 비밀번호'란에 입력한 뒤 다시 분석해 주세요.`;
          console.warn(`[Analyze] ${msg}`);
          send({ type: 'warning', step: 0, label: msg, total: 9 });
          preExtractedPdfText += `[${pdf.label}] 비밀번호가 걸려 있어 내용을 읽지 못했습니다. 이 자료는 분석에 반영되지 않았습니다.\n\n`;
          // 잠긴 PDF를 그대로 첨부하면 모델도 못 읽으면서 토큰만 태운다. 첨부 대상에서 뺀다.
          pdf.locked = true;
          pdf.base64 = '';
          continue;
        }
        if (info.encrypted && pdfPassword) {
          console.log(`[Analyze] ${pdf.label}: 비밀번호로 복호화 성공 (${info.pages}페이지)`);
          send({ type: 'progress', step: 0, label: `${pdf.label} 비밀번호 해제 완료 (${info.pages}페이지)`, total: 9 });
        }

        // 1차: pdftotext (poppler) — 스캔 PDF가 아닌 경우 가장 정확
        try {
          const tmpPdf = join(tmpdir(), `analyze-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`);
          const tmpTxt = tmpPdf.replace('.pdf', '.txt');
          writeFileSync(tmpPdf, buffer);
          execFileSync('pdftotext', ['-enc', 'UTF-8', ...upwArgs(pdfPassword), tmpPdf, tmpTxt], { timeout: 20000 });
          text = readFileSync(tmpTxt, 'utf-8').trim().slice(0, PDF_TEXT_CHAR_CAP);
          try { unlinkSync(tmpPdf); unlinkSync(tmpTxt); } catch {}
          console.log(`[Analyze] pdftotext: ${pdf.label} → ${text.length}자`);
        } catch (e) {
          console.warn(`[Analyze] pdftotext 실패: ${pdf.label}`, e.message);
        }

        // 2차: pdf-parse 폴백
        const koreanChars1 = (text.match(/[가-힣]/g) || []).length;
        if (koreanChars1 < 50) {
          try {
            const data = await pdfParseFunc(buffer);
            const parsed = data.text.slice(0, PDF_TEXT_CHAR_CAP);
            const koreanParsed = (parsed.match(/[가-힣]/g) || []).length;
            if (koreanParsed > koreanChars1) {
              text = parsed;
              console.log(`[Analyze] pdf-parse: ${pdf.label} → ${data.text.length}자 (한글 ${koreanParsed}자)`);
            }
          } catch (e) {
            console.error(`[Analyze] pdf-parse도 실패: ${pdf.label}`, e.message);
          }
        }

        // 최종 한글 확인
        const koreanChars = (text.match(/[가-힣]/g) || []).length;
        console.log(`[Analyze] ${pdf.label}: 최종 한글 ${koreanChars}자 / 전체 ${text.length}자`);

        // 3차: 텍스트 추출 실패 → 스캔 PDF → 이미지 변환
        const totalPages = info.pages || getPdfPageCount(buffer, pdfPassword);
        if (koreanChars < 50) {
          console.warn(`[Analyze] ${pdf.label}: 스캔 PDF로 판단 → 이미지 변환 시도! (총 ${totalPages || '?'}페이지)`);
          send({ type: 'progress', step: 0, label: `${pdf.label} 스캔 PDF ${totalPages || ''}페이지 이미지 변환 중...`, total: 9 });
          try {
            const images = await convertPdfToImages(buffer, PDF_IMAGE_PAGE_CAP, pdfPassword);
            pdf.images = images;
            pdf.totalPages = totalPages;
            console.log(`[Analyze] ${pdf.label}: ${images.length}/${totalPages || '?'}페이지 이미지 변환 성공`);
            if (totalPages && images.length < totalPages) {
              // 잘렸으면 반드시 알린다. 조용히 자르면 뒷학년 성적·이수과목이 통째로 사라진 채 분석이 나간다.
              console.warn(`[Analyze] ${pdf.label}: ${totalPages}페이지 중 ${images.length}페이지만 전달 (상한 ${PDF_IMAGE_PAGE_CAP})`);
              send({ type: 'warning', step: 0, label: `${pdf.label}: 총 ${totalPages}페이지 중 ${images.length}페이지만 분석에 반영됩니다. 나머지는 나눠서 추가 업로드해 주세요.`, total: 9 });
            } else {
              send({ type: 'progress', step: 0, label: `${pdf.label} ${images.length}페이지 전체 변환 완료`, total: 9 });
            }
          } catch (imgErr) {
            console.error(`[Analyze] 이미지 변환 실패: ${pdf.label}`, imgErr.message);
          }
        }

        if (koreanChars >= 50) {
          const cut = text.length >= PDF_TEXT_CHAR_CAP;
          if (cut) {
            console.warn(`[Analyze] ${pdf.label}: 텍스트가 상한(${PDF_TEXT_CHAR_CAP}자)에 걸려 잘렸습니다`);
            send({ type: 'warning', step: 0, label: `${pdf.label}: 원문이 길어 앞 ${PDF_TEXT_CHAR_CAP}자까지만 분석에 반영됩니다.`, total: 9 });
          }
          preExtractedPdfText += `[${pdf.label} 내용]${cut ? ` (주의: 원문 앞 ${PDF_TEXT_CHAR_CAP}자까지만 포함 — 뒤쪽 학년 자료가 누락되었을 수 있음)` : ` (전문 ${text.length}자, 누락 없음)`}\n${text}\n\n`;
        } else if (pdf.images?.length > 0) {
          const cov = pdf.totalPages
            ? (pdf.images.length >= pdf.totalPages
                ? `총 ${pdf.totalPages}페이지 전부 첨부 — 누락 없음`
                : `주의: 총 ${pdf.totalPages}페이지 중 앞 ${pdf.images.length}페이지만 첨부됨. 첨부되지 않은 페이지의 내용은 '없음'이 아니라 '확인 불가'로 처리하라`)
            : `${pdf.images.length}페이지 첨부`;
          preExtractedPdfText += `[${pdf.label}] 스캔 PDF — AI가 첨부 이미지에서 직접 읽어야 함 (${cov})\n\n`;
        } else {
          preExtractedPdfText += `[${pdf.label}] PDF 처리 실패\n\n`;
        }
      }

      for (const pdf of pdfDocuments) {
        pdf.preExtractedText = preExtractedPdfText;
      }
      send({ type: 'progress', step: 0, label: `PDF 처리 완료 (텍스트 ${preExtractedPdfText.length}자)`, total: 9 });
    }

    send({ type: 'progress', step: 1, label: 'Drive 자료 로딩 완료!', total: 9 });

    // 섹션 완료 시 즉시 클라이언트로 전송(부분 저장용), 그 외는 진행상황으로 전송
    const progressCb = (progress) => {
      if (progress && progress.section) {
        send({ type: 'section', key: progress.section, content: progress.content });
      } else {
        send({ type: 'progress', ...progress, total: 9 });
      }
    };
    const analyzeOptions = { existingResults: existingResults || {}, sectionsToRun };
    let results;
    if (aiModel === 'gemini') {
      results = await runFullAnalysisGemini(studentData, knowledgeBase, studentDriveFiles, progressCb, pdfDocuments, apiKey, analyzeOptions);
    } else if (aiModel === 'gpt') {
      results = await runFullAnalysisGPT(studentData, knowledgeBase, studentDriveFiles, progressCb, pdfDocuments, apiKey, submodel, analyzeOptions);
    } else {
      results = await runFullAnalysis(studentData, knowledgeBase, studentDriveFiles, progressCb, pdfDocuments, apiKey, analyzeOptions);
    }

    clearInterval(keepAlive);
    // 클라이언트가 재분석 시 재사용할 수 있도록 추출된 PDF 텍스트도 함께 전달
    send({ type: 'complete', results, notionUrl: null, pdfTexts: preExtractedPdfText, message: '분석 완료!' });
    res.end();
  } catch (err) {
    clearInterval(keepAlive);
    console.error('분석 오류:', err);
    send({ type: 'error', message: err.message });
    res.end();
  }
});
app.post('/api/generate-pdf', requireAuth, async (req, res) => {
  try {
    const { analysisData, studentData } = req.body;
    if (!analysisData || !studentData) {
      return res.status(400).json({ success: false, error: '데이터 없음' });
    }
    const pdfBuffer = await generateAnalysisPDF(analysisData, studentData, brandFrom(req));
    const filename = encodeURIComponent(`${studentData.name || '학생'}_입시분석_리포트.pdf`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${filename}`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.end(pdfBuffer);
  } catch (err) {
    console.error('PDF 생성 오류:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});
app.get('/api/students', requireAdmin, async (req, res) => {
  try {
    const { listStudents } = await import('./services/notionService.js');
    const students = await listStudents();
    res.json({ success: true, students });
  } catch (err) {
    console.error('[/api/students] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message, students: [] });
  }
});

// ── 대학별 입시정보 (대학어디가 adiga.kr 스냅샷) ──────────────
const ADIGA_DIR = join(dirname(fileURLToPath(import.meta.url)), 'data', 'adiga');
let _univList = null;
function getUnivList() {
  if (!_univList) _univList = JSON.parse(readFileSync(join(ADIGA_DIR, 'univ-list.json'), 'utf8'));
  return _univList;
}
// 인서울 주요대 정리 자료(학종 서류평가 비율·교과 5등급제 반영) — data/univ-guide/*.json, 원장 지식베이스 PDF 를 옮긴 것.
// 자료는 '대학 이름 + 서울 캠퍼스' 기준이라, 어디가 목록에서는 서울에 있는 캠퍼스 한 곳에만 붙인다
// (경기대·명지대는 본교가 경기라 서울 제2캠퍼스에 붙는다). 분교(괄호 이름)에는 붙이지 않는다.
const UNIV_GUIDE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'data', 'univ-guide');
let _univGuides = null;
function getUnivGuides() {
  if (_univGuides) return _univGuides;
  _univGuides = [];
  for (const [kind, file] of [['hakjong', 'hakjong-docs-2027.json'], ['gyogwa', 'gyogwa-5grade-2027.json']]) {
    try { _univGuides.push({ kind, ...JSON.parse(readFileSync(join(UNIV_GUIDE_DIR, file), 'utf8')) }); } catch (e) { console.warn(`[univ-guide] ${file} 읽기 실패:`, e.message); }
  }
  return _univGuides;
}
function univGuidesFor(u) {
  const m = String(u.name || '').match(/^([^([]+)\[(본교|제\d캠퍼스)\]$/);
  if (!m) return [];
  const base = m[1];
  const siblings = getUnivList().universities.filter((x) => x.name.startsWith(`${base}[`));
  const seoul = siblings.find((x) => x.region === '서울') || siblings.find((x) => x.name.endsWith('[본교]'));
  if (seoul?.unvCd !== u.unvCd) return [];
  return getUnivGuides().map((g) => {
    const hit = (g.univs || []).find((x) => x.name === base);
    return hit && { kind: g.kind, title: g.title, asOf: g.asOf, author: g.author, targetYear: g.targetYear || null, cautions: g.cautions || [], univ: hit };
  }).filter(Boolean);
}
// 인서울 주요대 정리 자료 전체(비교 표용)
app.get('/api/univ-info/guides', requireAuth, (req, res) => {
  res.json({ success: true, guides: getUnivGuides() });
});
// 대학 목록 (검색어 q로 필터)
app.get('/api/univ-info/list', requireAuth, (req, res) => {
  try {
    const data = getUnivList();
    const q = (req.query.q || '').trim();
    let unis = data.universities;
    if (q) unis = unis.filter(u => u.name.includes(q) || (u.region || '').includes(q));
    res.json({ success: true, source: data.source, years: data.years, count: unis.length, universities: unis });
  } catch (err) {
    console.error('[/api/univ-info/list] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});
// 대학별 상세 (입시가이드/평가기준·전년도결과/장애인전형)
app.get('/api/univ-info/:unvCd', requireAuth, (req, res) => {
  const { unvCd } = req.params;
  if (!/^[0-9]+$/.test(unvCd)) return res.status(400).json({ success: false, error: '잘못된 대학 코드' });
  try {
    const data = JSON.parse(readFileSync(join(ADIGA_DIR, 'univ', `${unvCd}.json`), 'utf8'));
    const u = getUnivList().universities.find((x) => x.unvCd === unvCd);
    res.json({ success: true, ...data, guides: u ? univGuidesFor(u) : [] });
  } catch (err) {
    res.status(404).json({ success: false, error: '해당 대학 정보를 찾을 수 없습니다.' });
  }
});

// ── 🧭 과목 선택 보조 — 네이버 교육 학교 페이지 링크로 그 학교 편제(1-1~3-2 개설 과목) 읽기 ──
app.get('/api/course/naver-offer', requireAuth, async (req, res) => {
  const id = naverSchoolId(req.query.url);
  if (!id) return res.status(400).json({ success: false, message: '네이버 교육 학교 페이지 링크(edu.naver.com/schools/…)를 붙여 넣어 주세요' });
  try {
    res.json({ success: true, ...(await loadNaverOfferings(id)) });
  } catch (e) {
    console.warn('[course/naver-offer]', id, e.message);
    res.status(502).json({ success: false, message: e.message });
  }
});

// ── 🎯 정시 가이드 — 프리미엄(패스파인더 = 관리자 로그인) 전용. 학원 코드는 메뉴를 체크해도 열리지 않는다(원장 지시 2026-12-14).
// 유웨이 2027 정시 지원전략 자료집(실채점) 표·요약 — 재배포 금지 자료라 정적 파일이 아니라 이 API 로만 준다.
app.get('/api/jeongsi/guide', requireAdmin, async (req, res) => {
  try { res.json({ success: true, ...(await loadJeongsiGuide()) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 🎯 정시 합격 판정(4년제, 어디가 2026 정시 70%컷)·전문대 찾기(전문대학포털 2026 정시) — 협의회 저작물, 관리자 전용
app.get('/api/jeongsi/ipgyeol', requireAdmin, async (req, res) => {
  try { res.json({ success: true, ...(await loadJeongsiIpgyeol()) }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ── 입결 콘솔 (어디가 공식 입시결과 2021~2026 시계열) ──────────
let _ipgyeolIndex = null;
function getIpgyeolIndex() {
  if (!_ipgyeolIndex) _ipgyeolIndex = JSON.parse(readFileSync(join(ADIGA_DIR, 'ipgyeol-index.json'), 'utf8'));
  return _ipgyeolIndex;
}
// 대학 목록 (검색어 q로 필터)
// ── 📈 실시간 경쟁률 ─────────────────────────────────
// 접수 기간에만 값이 찬다. 마감 시각이 대학마다 다르므로(16시~자정) 남은 시간을 함께 준다.

/** 대학 목록 + 마감까지 남은 시간 */
app.get('/api/ratio/univs', requireAuth, async (req, res) => {
  try {
    res.json({ success: true, univs: await upcomingDeadlines() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

/** 한 대학의 지금 경쟁률(모집단위별 최신) */
app.get('/api/ratio/univ/:univ', requireAuth, async (req, res) => {
  try {
    const rows = await ratioCurrentOf(req.params.univ);
    res.json({ success: true, univ: req.params.univ, units: rows });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

/** 한 모집단위의 시간별 흐름 — 마감 직전 곡선 */
app.get('/api/ratio/series', requireAuth, async (req, res) => {
  const { univ, jeonhyeong = '', unit } = req.query;
  if (!univ || !unit) return res.status(400).json({ success: false, message: 'univ, unit 필요' });
  try {
    res.json({ success: true, points: await ratioSeriesOf(univ, jeonhyeong, unit) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

/** 지금 상태 — 마지막 수집이 언제였는지 */
app.get('/api/ratio/status', requireAuth, async (req, res) => {
  try {
    const univs = await ratioListUnivs();
    res.json({
      success: true,
      ...ratioStatus(),
      // 왜 비어 있는지까지 함께 준다 — 화면에 '0곳'만 뜨면 원인을 짚을 수가 없다.
      check: await ratioSelfCheck(),
      univCount: univs.length,
      withDeadline: univs.filter((u) => u.closes_at).length,
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

/** 손으로 한 바퀴 돌리기 — 접수 기간이 아니어도 강제로(원장 전용).
 *  **기다리지 않고 바로 답한다.** 166곳을 도는 데 몇 분이 걸려서 요청 안에서 다 하면
 *  브라우저가 먼저 끊어버린다(화면엔 'Failed to fetch' 로만 보인다). 진행 상황은 /status 로 묻는다. */
app.post('/api/ratio/run', requireAdmin, (req, res) => {
  try {
    res.json({ success: true, ...ratioRunInBackground({ force: !!req.body?.force }) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

/** 주소록 새로 받기 — 해마다 주소가 바뀐다(원장 전용) */
app.post('/api/ratio/refresh-sources', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, count: await ratioRefreshSources() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

app.get('/api/ipgyeol/list', requireAuth, (req, res) => {
  try {
    const data = getIpgyeolIndex();
    const q = (req.query.q || '').trim();
    let unis = data.universities;
    if (q) unis = unis.filter(u => u.name.includes(q) || (u.region || '').includes(q));
    res.json({ success: true, source: data.source, count: unis.length, universities: unis });
  } catch (err) {
    console.error('[/api/ipgyeol/list] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});
// 대학별 학과×전형×연도 입결 시계열
app.get('/api/ipgyeol/:unvCd', requireAuth, (req, res) => {
  const { unvCd } = req.params;
  if (!/^[0-9]+$/.test(unvCd)) return res.status(400).json({ success: false, error: '잘못된 대학 코드' });
  try {
    const data = JSON.parse(readFileSync(join(ADIGA_DIR, 'ipgyeol', `${unvCd}.json`), 'utf8'));
    // 계열(문과/이과)은 원본에 없다. 학과명에서 판별해 붙여 보낸다 — 화면의 계열 필터가 이 값을 쓴다.
    data.entries = (data.entries || []).map((e) => ({ ...e, field: fieldOf(e.dept) }));
    // 지원 시 유의사항(SKYPASS)을 카드에 붙여 보낸다 — 특히 '이 대학 등급은 자체 환산'
    // 경고가 있으면 화면이 판정을 액면 그대로 읽지 않게 해야 한다.
    const skypass = attachSkypassNotes(unvCd, data.entries || []);
    res.json({ success: true, ...data, ...(skypass ? { skypass } : {}) });
  } catch (err) {
    res.status(404).json({ success: false, error: '해당 대학의 입결 자료가 없습니다.' });
  }
});

// ── 교차 검증 — 이미 만들어진 글을 다른 회사 모델들에게 검토받는다 ──
// ⚠ 위쪽에 있는 `/api/verify` 와 다른 자리다. 그쪽은 **생기부 분석 리포트 전용 + 모델 하나**로,
//   AnalysisResult 화면과 /api/refine(검증 반영 재작성)이 그 형식에 묶여 있어 건드리지 않는다.
//   이 라우트는 **어떤 글이든 · 여러 모델이 동시에** 보는 자리다(입결 판정·기록·로드맵 전부).
// 같은 모델에게 "맞니?"라고 물으면 자기 글을 옹호한다. 그래서 검토자는 **글을 쓴 모델이 아닌**
// 다른 키들로 부르고, 여럿이 같은 곳을 짚으면 그것부터 보여준다(services/crossVerify.js).
// 키는 요청마다 받는다 — 서버가 원장 키를 들고 있지 않는 이 앱의 규칙 그대로.
app.post('/api/cross-verify', requireAuth, async (req, res) => {
  const { text, kind, context, reviewers } = req.body || {};
  if (!String(text || '').trim()) return res.status(400).json({ success: false, error: '검토할 글이 없습니다' });
  const list = (Array.isArray(reviewers) ? reviewers : []).filter((r) => r && r.group && r.apiKey).slice(0, 4);
  if (!list.length) return res.status(400).json({ success: false, error: '검토할 AI 키가 없습니다. 설정에서 Claude·GPT·Gemini 키를 등록해 주세요.' });
  const k = VERIFY_KINDS.includes(kind) ? kind : 'record';
  try {
    // 검토자끼리 서로의 답을 못 보게 따로 부른다 — 봤다면 그건 교차 검증이 아니다.
    const reviews = await Promise.all(list.map((r) => reviewOnce(callAIModel, {
      label: r.label || r.submodel || r.group, group: r.group, submodel: r.submodel, apiKey: r.apiKey,
    }, { kind: k, text, context })));
    res.json({ success: true, kind: k, reviews, consensus: buildConsensus(reviews) });
  } catch (err) {
    console.error('[/api/cross-verify] 오류:', err.message);
    res.status(500).json({ success: false, error: err.message || '검증에 실패했습니다' });
  }
});

// 교차 검증 '반영' — 지적을 원문에 반영해 다시 쓴 글을 돌려준다(저장은 호출한 화면이 한다).
// 글이 길어 몇 분 걸릴 수 있으므로 SSE + keepalive 로 보낸다(Railway 타임아웃 방지).
app.post('/api/cross-verify/apply', requireAuth, async (req, res) => {
  const { text, kind, context, issues, reviewer } = req.body || {};
  if (!String(text || '').trim()) return res.status(400).json({ success: false, error: '고쳐 쓸 글이 없습니다' });
  if (!reviewer?.group || !reviewer?.apiKey) return res.status(400).json({ success: false, error: '고쳐 쓸 AI 키가 없습니다. 설정에서 키를 등록해 주세요.' });
  if (!Array.isArray(issues) || !issues.length) return res.status(400).json({ success: false, error: '반영할 지적을 하나 이상 골라 주세요' });
  const k = VERIFY_KINDS.includes(kind) ? kind : 'record';

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
  const sendDone = (obj) => { send(obj); clearInterval(keepAlive); res.end(); };
  send({ message: `${reviewer.label || 'AI'} 가 지적 ${issues.length}건을 반영해 고쳐 쓰는 중…` });
  try {
    const revised = await applyFixes(callAIModel, reviewer, { kind: k, text, context, issues });
    sendDone({ success: true, text: revised });
  } catch (err) {
    console.error('[/api/cross-verify/apply] 오류:', err.message);
    sendDone({ success: false, message: friendlyAIError(err, reviewer.group) });
  }
});

// 입결 콘솔 AI 종합 판정 — 학생 생기부 분석 내용 + 카드 입결 데이터로 학과별 배치 판정
app.post('/api/ipgyeol/judge', requireAuth, async (req, res) => {
  const { studentProfile, cards } = req.body || {};
  if (!Array.isArray(cards) || !cards.length) return res.status(400).json({ success: false, message: '판정할 카드가 없습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  const systemPrompt = `당신은 대한민국 수시 배치 전문 입시 컨설턴트입니다.
학생의 생기부 분석 내용(내신·비교과·학업역량)과 각 지원 후보(대학·학과·전형)의 공식 입결 데이터를 종합해
후보별 배치 판정을 내립니다.

[판정 기준]
- 4단계: 안정(합격 가능성 높음) / 적정(무난히 노려볼 수준) / 소신(다소 도전적) / 위험(상당히 도전적)
- 교과전형: 내신 등급 대비 70%컷·경쟁률·충원 흐름 중심
- 종합전형: 내신뿐 아니라 생기부 분석에 나타난 비교과·전공적합성·학업역량의 강약을 반드시 반영
- 수능최저가 있으면 충족 가능성도 고려(분석 내용에 모의고사 정보가 있으면 활용)

${placementJudgeRules()}

[출력 — 반드시 JSON 배열만. 다른 텍스트·코드펜스 금지]
[{"key":"<카드 key 그대로>","verdict":"안정|적정|소신|위험","reason":"판정 근거 한 문장(40자 이내)"}]`;

  const userMsg = `[학생 정보]
${JSON.stringify({ name: studentProfile?.name, school: studentProfile?.school, grade: studentProfile?.grade, major: studentProfile?.major, 내신: studentProfile?.gpa }, null, 1)}

[생기부 분석 발췌]
${String(studentProfile?.analysisExcerpt || '(분석 자료 없음 — 내신과 입결 데이터만으로 판정)').slice(0, 9000)}

[지원 후보 카드 — key를 그대로 돌려줄 것]
${JSON.stringify(cards.slice(0, 15), null, 1)}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens: 4000 });
    const m = String(reply).match(/\[[\s\S]*\]/);
    if (!m) throw Object.assign(new Error('AI 응답에서 판정 JSON을 찾지 못했습니다'), { userFacing: true });
    const judgments = JSON.parse(m[0]).filter((j) => j && j.key && j.verdict);
    sendDone({ success: true, judgments });
  } catch (err) {
    console.error('[ipgyeol/judge] 오류:', err.message);
    sendDone({ success: false, message: err.userFacing ? err.message : friendlyAIError(err, aiModel) });
  }
});

// 입결 리포트 심층 분석 — 카드별 "유리한 점·불리한 점·리스크"와 6장 전체 전략을 서술로 뽑는다.
// judge가 한 줄 판정이라면 이쪽은 상담 자리에서 학부모에게 읽히는 근거 문단이다.
// 숫자는 클라이언트가 원본 입결에서 계산해 [자동 산출 지표]로 넘기고, AI는 그 지표를 해석만 한다.
app.post('/api/ipgyeol/report-analysis', requireAuth, async (req, res) => {
  const { studentProfile, cards, context } = req.body || {};
  if (!Array.isArray(cards) || !cards.length) return res.status(400).json({ success: false, message: '분석할 카드가 없습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  const systemPrompt = `당신은 대한민국 수시 배치 전문 입시 컨설턴트입니다.
학부모 상담용 리포트에 들어갈 "왜 유리하고, 왜 불리하며, 어디가 리스크인지"를 후보별로 씁니다.

[반드시 지킬 것]
- 각 카드의 [자동산출지표](유리/불리/리스크)는 리포트에 이미 그대로 인쇄된다. 같은 말을 다시 쓰지 않는다.
  당신이 쓸 것은 그 지표만으로는 알 수 없는 것이다 — 생기부·모의고사와의 연결, 지원 자격 요건,
  수능최저 충족 시나리오, 대비 방법, 카드끼리의 상대 비교, 이 학생에게 특히 걸리는 지점.
- 숫자는 [자동 산출 지표]와 카드 데이터에 있는 값만 인용한다. 없는 수치를 지어내지 않는다.
- "좋습니다/괜찮습니다" 같은 뭉뚱그린 말 금지. 항상 근거 수치(70%컷·경쟁률·충원·모집인원·추이)를 문장 안에 넣는다.
- 유리·불리를 한쪽만 쓰지 않는다. 안정 카드에도 불리한 점이 있고, 위험 카드에도 유리한 점이 있다.
- 리스크는 "그래서 무엇을 확인/대비해야 하는지"까지 쓴다(예: 수능최저 충족, 소수 모집의 변동성, 자료 시차).
- 학생부종합은 내신 외에 생기부 발췌에 드러난 전공적합성·학업역량을 근거로 삼는다. 자료가 없으면 "생기부 자료가 없어 판단 유보"라고 명시한다.
- 연도별 학생부 총점 척도가 달라 환산점수의 연도 간 비교는 하지 않는다.
- 각 문장은 60자 내외, 존댓말 개조식(~습니다/~입니다).

${placementJudgeRules()}
- overall.strategy에는 반드시 6장 균형 진단을 담는다: 진짜 안전판(최저 없음+컷 여유+등록 현실성)이 몇 장인지,
  최저 걸린 카드가 몇 장인지 세어 말하고, 안전판이 1장 이하면 보강 방향(최저 없는 교과·서류형 종합)을 제시한다.
- 수능최저 카드의 risks에는 충족이 의존하는 과목 조합과 미달 이력 여부(모의고사 정보가 있으면)를 쓴다.

[출력 — 반드시 JSON 객체만. 코드펜스·설명 금지]
{
 "overall": {
   "headline": "학생 현재 위치 한 줄 요약(40자 이내)",
   "summary": "내신·생기부 기준 현재 위치와 후보군 전반의 성격 3~5문장",
   "strategy": "안정·적정·소신 구성 등 6장 운용 제안 3~5문장",
   "risks": ["전체 후보군에 공통으로 걸리는 리스크 2~4개"]
 },
 "cards": [{
   "key": "<카드 key 그대로>",
   "headline": "이 카드의 성격 한 줄(30자 이내)",
   "pros": ["유리한 점 2~3개(근거 수치 포함)"],
   "cons": ["불리한 점 1~3개(근거 수치 포함)"],
   "risks": ["리스크와 확인 사항 1~3개"],
   "watch": "지원 전 반드시 확인할 것 한 문장"
 }]
}`;

  const userMsg = `[학생 정보]
${JSON.stringify({ name: studentProfile?.name, school: studentProfile?.school, grade: studentProfile?.grade, major: studentProfile?.major, 내신: studentProfile?.gpa, 목표대학: studentProfile?.targetUniv }, null, 1)}

[생기부 분석 발췌]
${String(studentProfile?.analysisExcerpt || '(분석 자료 없음 — 내신과 입결 데이터만으로 분석)').slice(0, 9000)}

[상담 맥락]
${String(context || '(없음)').slice(0, 1500)}

[지원 후보 카드 + 자동 산출 지표 — key를 그대로 돌려줄 것]
${JSON.stringify(cards.slice(0, 12), null, 1)}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };
  try {
    const reply = await callAIModel({ aiModel, submodel, apiKey, systemPrompt, userMsg, maxTokens: 8000 });
    const m = String(reply).match(/\{[\s\S]*\}/);
    if (!m) throw Object.assign(new Error('AI 응답에서 분석 JSON을 찾지 못했습니다'), { userFacing: true });
    const parsed = JSON.parse(m[0]);
    const analysis = {
      overall: parsed.overall || null,
      cards: Array.isArray(parsed.cards) ? parsed.cards.filter((c) => c && c.key) : [],
    };
    sendDone({ success: true, analysis });
  } catch (err) {
    console.error('[ipgyeol/report-analysis] 오류:', err.message);
    sendDone({ success: false, message: err.userFacing ? err.message : friendlyAIError(err, aiModel) });
  }
});

// 입결 콘솔 AI 검색 — 자연어 질문 → 필터 JSON(AI) → 전 대학 결정적 검색(코드) → 요약(AI)
// 숫자는 전부 코드가 원본 입결에서 뽑는다. AI는 "무엇을 찾을지"와 "어떻게 읽을지"만 담당한다.
app.post('/api/ipgyeol/ai-search', requireAuth, async (req, res) => {
  const { query, studentProfile, baseYear = '2026', limit = 24, campus } = req.body || {};
  // 화면의 캠퍼스 선택은 AI 해석보다 우선한다 — 원장이 직접 고른 조건이다
  const campusPref = campus === 'main' || campus === 'branch' ? campus : null;
  const fieldsPref = (Array.isArray(req.body?.fields) ? req.body.fields : [])
    .filter((f) => ['인문', '자연', '예체능'].includes(f));
  if (!String(query || '').trim()) return res.status(400).json({ success: false, message: '검색어가 비었습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };

  const parsePrompt = `당신은 대한민국 수시 입결 데이터 검색기의 질의 해석기입니다.
컨설턴트의 자연어 질문을 아래 스키마의 필터 JSON으로만 변환합니다. 검색·판단은 하지 않습니다.

[검색 대상] 대학어디가 공식 입시결과. 전국 216개 대학 × 학과 × 전형 약 7만 건.
각 건은 연도별로 최종등급 70%컷 / 경쟁률 / 충원인원 / 모집인원을 가집니다.

[사용 가능한 지역] ${IPG_REGIONS.join(', ')}
[사용 가능한 전형구분] ${IPG_TRACKS.join(', ')} (학생부교과=교과, 학생부종합=종합)

[필터 스키마 — 해당 없는 키는 생략]
{
 "regions": ["서울"],            // 지역명 배열. '수도권/인서울'이면 capitalOnly 사용
 "capitalOnly": true,             // 수도권(서울·경기·인천)
 "campus": "main",                // main=본교(본캠)만, branch=분교·제2캠퍼스만. 캠퍼스를 지정했을 때만
 "fields": ["자연"],              // 계열. 인문=문과, 자연=이과, 예체능. 계열을 말했을 때만
 "univKeywords": ["중앙대"],      // 특정 대학 지정 시에만
 "deptKeywords": ["간호","보건"], // 학과명 포함 키워드(OR). 계열 질문이면 대표 학과명을 여러 개 펼쳐라
 "excludeKeywords": ["야간"],
 "tracks": ["교과"],
 "typeKeywords": ["지역균형"],    // 전형명 키워드
 "gradeMin": 2.0, "gradeMax": 3.5,// 70%컷 등급 범위(숫자가 클수록 낮은 성적)
 "targetGrade": 2.8,              // 학생 내신 — 주어지면 판정·정렬 기준이 됨
 "verdicts": ["적정","안정"],     // 안정/적정/소신/위험 중 원하는 것
 "rateMax": 10, "rateMin": null,  // 경쟁률
 "recruitMin": 20,                // 모집인원 하한
 "trend": "easing",               // easing=컷 완화 추세, tightening=컷 상승 추세
 "sunung": "none",                // none=수능최저 없는 전형, required=있는 전형
 "sortBy": "fit",                 // fit(내신 근접) | cut(상위권 순) | easy(여유 순) | rate(경쟁률 낮은 순) | recruit(모집 많은 순) | trend(완화 순)
 "limit": 24,
 "intent": "질문을 한 문장으로 재진술"
}

[해석 규칙 — 질문에 있는 조건은 하나도 빠뜨리지 말 것]
- 지역어는 반드시 반영한다. '수도권/인서울/서울권 통틀어' → capitalOnly:true, '서울' → regions:["서울"],
  '지방/지역대학' → regions에 비수도권 지역들, 특정 시도명 → 그대로 regions.
- 계열: '문과/인문계열/문과생' → fields:["인문"], '이과/자연계열/이과생' → fields:["자연"], '예체능' → fields:["예체능"].
  학과를 이미 지정했으면(간호·경영 등) 계열은 넣지 않는다 — 중복으로 걸어 봐야 좁아지기만 한다.
- 캠퍼스: '본캠만/본교만/지역캠 빼고/분교 제외' → campus:"main", '지역캠/분교/이원화 캠퍼스만' → campus:"branch".
  단, '고려대 세종캠'처럼 특정 캠퍼스를 지목하면 univKeywords에 대학명을 넣고 campus:"branch"를 함께 쓴다.
  캠퍼스 얘기가 없으면 campus는 넣지 마라(본캠·지역캠 모두 검색).
- '교과전형/학생부교과' → tracks:["교과"], '종합/학종/학생부종합' → tracks:["종합"], '논술' → tracks:["논술"].
- 학생 성적을 뜻하는 표현('내신 3.0으로', '3등급인 학생이', '2.8인데')은 gradeMax가 아니라 targetGrade다.
  gradeMin/gradeMax는 '컷이 3등급 이내인 곳'처럼 컷 자체를 한정할 때만 쓴다.
- '적정·안정', '갈 만한', '지원 가능한' → verdicts로 옮긴다. '안정' → ["안정"], '상향/소신' → ["소신","위험"],
  '갈 만한/무난한' → ["안정","적정"].
- '경쟁률 낮은' → sortBy:"rate", '뽑는 인원 많은' → sortBy:"recruit", '작년보다 쉬워진/컷 내려간' → trend:"easing",
  '수능최저 없는' → sunung:"none".
- 계열어는 학과 키워드로 펼쳐라. 예: '공대'→["공학","기계","전기","전자","컴퓨터","화학공","신소재","산업","토목","건축"],
  '경영·상경'→["경영","경제","무역","회계","금융"], '간호·보건'→["간호","보건","물리치료","임상병리","작업치료"],
  '교육계열'→["교육","사범"], 'AI·컴공'→["인공지능","AI","컴퓨터","소프트웨어","데이터"]
- 학생 정보가 주어졌는데 질문에 등급이 없으면 학생 내신을 targetGrade로 쓴다.
- 질문에 없는 조건을 상상해서 넣지는 마라. 다만 질문에 적힌 조건은 전부 넣어야 한다.

[예시]
질문: "수도권 간호학과 중 내신 3.0으로 적정·안정인 교과전형 찾아줘"
→ {"capitalOnly":true,"deptKeywords":["간호"],"tracks":["교과"],"targetGrade":3.0,"verdicts":["적정","안정"],"sortBy":"fit","intent":"수도권 간호 교과전형 중 내신 3.0 기준 적정·안정 후보"}

질문: "작년보다 컷이 완화된 경기권 경영·경제 학과"
→ {"regions":["경기"],"deptKeywords":["경영","경제"],"trend":"easing","sortBy":"trend","intent":"경기 지역 경영·경제 중 70%컷이 완화된 학과"}

질문: "지역캠 빼고 본캠만 보고 싶어, 경기권 전자공학 교과"
→ {"regions":["경기"],"campus":"main","deptKeywords":["전자"],"tracks":["교과"],"intent":"경기 지역 본캠 전자공학 교과전형"}

질문: "수능최저 없는 서울 종합전형 중 2.5등급대"
→ {"regions":["서울"],"tracks":["종합"],"sunung":"none","targetGrade":2.5,"sortBy":"fit","intent":"수능최저 없는 서울 종합전형 중 내신 2.5 기준 후보"}

[출력] JSON 객체 하나만. 코드펜스·설명 금지.`;

  const profileLine = studentProfile
    ? `[학생 정보] 이름 ${studentProfile.name || '-'} / 내신 ${studentProfile.gpa ?? '-'} / 희망 전공 ${studentProfile.major || '-'} / 목표 ${studentProfile.targetUniv || '-'}`
    : '[학생 정보] 없음';

  try {
    const raw = await callAIModel({
      aiModel, submodel, apiKey, systemPrompt: parsePrompt, maxTokens: 1200,
      userMsg: `${profileLine}\n[기준연도] ${baseYear}\n\n[질문]\n${String(query).slice(0, 1000)}`,
    });
    const m = String(raw).match(/\{[\s\S]*\}/);
    if (!m) throw Object.assign(new Error('질문을 검색 조건으로 바꾸지 못했습니다. 조금 더 구체적으로 적어주세요.'), { userFacing: true });
    const filter = JSON.parse(m[0]);
    filter.baseYear = baseYear;
    if (filter.campus !== 'main' && filter.campus !== 'branch') delete filter.campus;
    if (Array.isArray(filter.fields)) filter.fields = filter.fields.filter((f) => ['인문', '자연', '예체능'].includes(f));
    if (!filter.fields?.length) delete filter.fields;
    if (fieldsPref.length) filter.fields = fieldsPref;   // 화면에서 고른 계열이 우선
    if (campusPref) filter.campus = campusPref;
    filter.limit = Math.min(Number(filter.limit) || Number(limit) || 24, 40);
    if (filter.targetGrade == null && studentProfile?.gpa != null) filter.targetGrade = Number(studentProfile.gpa);

    let { total, results } = searchIpgyeolEntries(filter);

    // 0건이면 조건을 단계적으로 풀어 재검색 — "결과 없음"만 돌려주면 컨설턴트가 손으로 다시 짜야 한다
    const relaxed = [];
    const relaxSteps = [
      ['verdicts', () => { delete filter.verdicts; relaxed.push('배치 판정'); }],
      ['trend', () => { delete filter.trend; relaxed.push('추세'); }],
      ['sunung', () => { delete filter.sunung; relaxed.push('수능최저'); }],
      ['rateMax', () => { delete filter.rateMax; delete filter.rateMin; relaxed.push('경쟁률'); }],
      ['recruitMin', () => { delete filter.recruitMin; relaxed.push('모집인원'); }],
      ['gradeMax', () => { delete filter.gradeMin; delete filter.gradeMax; relaxed.push('등급 범위'); }],
      // 대학·학과·전형명을 한 질문에 다 적으면 AND 로 겹쳐 0건이 되기 쉽다.
      // (예: 성균관대·중앙대·숭실대 + 정보보호 + 융합인재/성장형인재 → 동시에 만족하는 전형 없음)
      // 좁은 쪽(전형명 → 학과) 순으로 풀어 준다. 대학은 질문의 핵심이라 끝까지 유지한다.
      ['typeKeywords', () => { delete filter.typeKeywords; relaxed.push('전형명'); }],
      ['deptKeywords', () => { delete filter.deptKeywords; relaxed.push('학과'); }],
      ['regions', () => { delete filter.regions; delete filter.capitalOnly; relaxed.push('지역'); }],
      // 캠퍼스는 AI가 스스로 넣었을 때만 푼다. 화면에서 직접 고른 조건은 끝까지 지킨다.
      ['campus', () => { delete filter.campus; relaxed.push('캠퍼스'); }],
      ['fields', () => { delete filter.fields; relaxed.push('계열'); }],
    ].filter(([k]) => !(k === 'campus' && campusPref) && !(k === 'fields' && fieldsPref.length));
    for (const [key, drop] of relaxSteps) {
      if (total > 0) break;
      if (filter[key] == null && !(key === 'regions' && filter.capitalOnly)) continue;
      drop();
      ({ total, results } = searchIpgyeolEntries(filter));
    }

    // 전형 자료(지식베이스)도 같이 붙인다.
    // 신설 전형은 입결이 존재하지 않아 검색만으로는 0건이다. 그때 "없습니다"로 끝내면
    // 컨설턴트는 아무것도 못 얻는다. 전형방법·수능최저는 입결이 아니라 여기에 있다.
    let knowledge = [];
    try {
      knowledge = await lookupAdmissionGuide(query, undefined, { schoolBriefs: isAdminReq(req), serverEmbed: isAdminReq(req), embedKey: aiModel === 'gpt' ? apiKey : null });
    } catch (e) {
      console.warn('[ipgyeol/ai-search] 지식베이스 조회 건너뜀:', e.message);
    }

    let summary = '';
    if (results.length || knowledge.length) {
      const compact = results.slice(0, 20).map((r) => ({
        대학: ipgUnivLabel(r.univ.name), 지역: r.univ.region, 학과: r.entry.dept,
        전형: `${r.entry.track}(${r.entry.typeName})`, 컷70: r.match.cut70, 연도: r.match.cutYear,
        전년대비: r.match.delta, 경쟁률: r.match.rate, 충원: r.match.fill, 모집: r.match.recruit, 판정: r.match.verdict,
      }));
      const sumPrompt = `당신은 수시 배치 상담 컨설턴트입니다. 두 가지 자료가 주어집니다.
 (가) 입결 표 — 대학어디가 공식 입시결과에서 조건에 맞게 뽑힌 것
 (나) 전형 자료 — 입시가이드·모집요강 성격의 지식베이스 검색 결과
컨설턴트가 학생·학부모에게 바로 설명할 수 있도록 정리하십시오.

[출력 — 마크다운, 이모지 금지, 합니다체, 16줄 이내]
- 첫 줄: 검색 결과 한 줄 요약
- **눈여겨볼 후보**: 3~5개를 이유와 함께 (대학 학과 전형 · 컷 · 근거)
- **주의할 점**: 경쟁률 급등·충원 적음·컷 상승 등 데이터에서 읽히는 리스크
- **다음 확인 사항**: 이 자료만으로 알 수 없는 것

[입결이 0건일 때 — 이 경우가 특히 중요합니다]
질문이 올해 신설된 전형을 가리키면 입결은 존재하지 않는 것이 정상입니다.
"자료 없음"으로 끝내지 말고, 다음 순서로 답하십시오.
 1. 그 전형에 입결이 없는 이유를 한 줄로 밝힙니다(신설이라 누적 결과가 없음).
 2. (나) 전형 자료에서 확인되는 전형방법·수능최저·선발 성격을 정리합니다.
 3. (가)에 같은 대학의 유사 전형 입결이 있으면 그것을 대리 지표로 제시하되,
    "같은 전형이 아니라 참고용"임을 반드시 밝힙니다.

[원칙]
- 입결 숫자는 (가) 표의 값만 인용하고 새로 계산하거나 추정하지 마십시오.
- 전형방법·최저는 (나)에 적힌 내용만 쓰고, 없으면 "모집요강 확인 필요"라고 하십시오.
- (나)에서 확인되지 않은 전형명을 확정된 사실처럼 쓰지 마십시오.
- (나)를 인용할 때는 대괄호 안의 자료 제목을 함께 밝히십시오. 제목에 학년도가 들어 있으면
  그 학년도를 반드시 적으십시오. 질문의 학년도와 자료의 학년도가 다르면 그 사실을
  먼저 경고하십시오 — 학년도가 다른 전형계획을 그대로 적용하면 상담이 어긋납니다.`;
      summary = await callAIModel({
        aiModel, submodel, apiKey, systemPrompt: sumPrompt, maxTokens: 2200,
        userMsg: `[질문] ${query}\n${profileLine}
[전체 매칭] ${total}건 중 상위 ${compact.length}건

=== (가) 입결 표 ===
${compact.length ? JSON.stringify(compact, null, 1) : '(조건에 맞는 입결 0건)'}

=== (나) 전형 자료 ===
${knowledge.length ? knowledge.map((k) => `[${k.종류}] ${k.제목}\n${k.내용}`).join('\n\n---\n\n') : '(관련 전형 자료를 찾지 못했습니다)'}`,
      });
    }

    sendDone({ success: true, filter, total, results, summary, relaxed, knowledgeUsed: knowledge.length });
  } catch (err) {
    console.error('[ipgyeol/ai-search] 오류:', err.message);
    sendDone({ success: false, message: err.userFacing ? err.message : friendlyAIError(err, aiModel) });
  }
});

// ── 성적 기반 추천 — "이 성적으로 갈 만한 곳" 을 교과·종합 한 번에 ──
//
// AI 검색과 다른 점: 질문이 없다. 내신·계열·지역만 있으면 코드가 안정/적정/소신 세 칸을
// 교과·종합 각각 채운다. 숫자와 후보 선정은 전부 코드가 하고, AI 는 (키가 있을 때만)
// 그 결과를 읽고 상담용 설명을 붙인다. 그래서 AI 키가 없어도 추천 자체는 나온다.
app.post('/api/ipgyeol/recommend', requireAuth, async (req, res) => {
  const b = req.body || {};
  const grade = Number(b.grade);
  if (!Number.isFinite(grade) || grade < 1 || grade > 9) {
    return res.status(400).json({ success: false, message: '내신 등급이 있어야 추천할 수 있습니다.' });
  }
  const baseYear = String(b.baseYear || '2026');
  const fields = (Array.isArray(b.fields) ? b.fields : []).filter((f) => ['인문', '자연', '예체능'].includes(f));
  const campus = b.campus === 'main' || b.campus === 'branch' ? b.campus : null;
  const regions = (Array.isArray(b.regions) ? b.regions : []).filter((r) => IPG_REGIONS.includes(r));
  const deptKeywords = (Array.isArray(b.deptKeywords) ? b.deptKeywords : [])
    .map((k) => String(k).trim()).filter(Boolean).slice(0, 8);
  const per = Math.min(Math.max(Number(b.perBucket) || 6, 3), 12);

  const base = {
    baseYear, targetGrade: grade, sortBy: 'fit',
    ...(fields.length ? { fields } : {}),
    ...(campus ? { campus } : {}),
    ...(regions.length ? { regions } : {}),
    ...(b.capitalOnly ? { capitalOnly: true } : {}),
    ...(deptKeywords.length ? { deptKeywords } : {}),
  };

  // 소신 → 적정 → 안정 순으로 담는다. 상담은 위에서 아래로 내려오며 이야기한다.
  const BUCKETS = ['소신', '적정', '안정'];
  const groups = [];
  for (const track of ['교과', '종합']) {
    const buckets = BUCKETS.map((verdict) => {
      const { total, results } = searchIpgyeolEntries({ ...base, tracks: [track], verdicts: [verdict], limit: per });
      return { verdict, total, results };
    });
    groups.push({ track, buckets, total: buckets.reduce((a, x) => a + x.total, 0) });
  }
  const shown = groups.reduce((a, g) => a + g.buckets.reduce((n, x) => n + x.results.length, 0), 0);

  const apiKey = req.headers['x-api-key'];
  const payload = { success: true, grade, baseYear, filter: base, groups, shown };
  if (!apiKey || b.summary === false || !shown) return res.json(payload);

  // 요약은 시간이 걸린다 — AI 검색과 같은 SSE keepalive 로 끊기지 않게 보낸다
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };

  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const compact = groups.map((g) => ({
    전형구분: g.track,
    후보: g.buckets.flatMap((bk) => bk.results.slice(0, 6).map((r) => ({
      판정: bk.verdict, 대학: ipgUnivLabel(r.univ.name), 지역: r.univ.region, 학과: r.entry.dept,
      계열: r.entry.field || '미분류', 전형명: r.entry.typeName,
      컷70: r.match.cut70, 기준연도: r.match.cutYear, 전년대비: r.match.delta,
      경쟁률: r.match.rate, 충원: r.match.fill, 모집: r.match.recruit,
    }))),
  }));
  const fieldText = fields.length ? fields.map((f) => ({ 인문: '문과', 자연: '이과', 예체능: '예체능' }[f])).join('·') : '계열 지정 없음';
  const sumPrompt = `당신은 수시 배치 상담 컨설턴트입니다.
내신 ${grade.toFixed(2)}등급 학생에게 학생부교과·학생부종합 후보를 정리해 설명하십시오.
후보는 이미 대학어디가 공식 입결에서 코드가 골라 놓았습니다. 당신은 읽고 설명만 합니다.

[출력 — 마크다운, 이모지 금지, 합니다체, 18줄 이내]
- 첫 줄: 이 성적대의 전반적인 위치를 한 문장으로
- **교과전형**: 소신·적정·안정에서 각각 눈여겨볼 곳과 이유
- **종합전형**: 같은 방식으로. 교과와 갈리는 지점이 있으면 짚어 주십시오
- **주의할 점**: 경쟁률 급등·모집인원 적음·컷 상승 등 표에서 읽히는 리스크
- **다음 확인 사항**: 이 자료만으로 알 수 없는 것(반영교과·수능최저·서류 경쟁력 등)

[원칙]
- 표에 있는 숫자만 인용하고 새로 계산하거나 추정하지 마십시오.
- 학교 이름의 캠퍼스 표기(제2캠·(세종) 등)를 임의로 떼지 마십시오. 본캠과 다른 학교입니다.
- 종합전형은 내신만으로 판정할 수 없습니다. 컷은 참고치이고 서류·면접이 갈린다는 점을 분명히 하십시오.
- 후보가 없는 칸이 있으면 없다고 말하고, 왜 없는지(성적대·조건) 한 줄로 밝히십시오.`;
  try {
    const profileLine = b.studentProfile
      ? `[학생] ${b.studentProfile.name || '-'} / 희망 전공 ${b.studentProfile.major || '-'} / 목표 ${b.studentProfile.targetUniv || '-'}`
      : '[학생] 정보 없음';
    const summary = await callAIModel({
      aiModel, submodel, apiKey, systemPrompt: sumPrompt, maxTokens: 2000,
      userMsg: `[기준 내신] ${grade.toFixed(2)}등급\n[계열] ${fieldText}\n[기준연도] ${baseYear}\n${profileLine}\n\n=== 후보 표 ===\n${JSON.stringify(compact, null, 1)}`,
    });
    sendDone({ ...payload, summary });
  } catch (err) {
    console.error('[ipgyeol/recommend] 요약 오류:', err.message);
    // 요약이 실패해도 추천 자체는 살아 있다 — 후보 목록은 그대로 돌려준다
    sendDone({ ...payload, summaryError: friendlyAIError(err, aiModel) });
  }
});

// 학생 한 명의 자료를 프롬프트에 넣을 한 덩어리 글로 만든다.
// 상담 에이전트(/api/chat/agent)와 떠 있는 조교(/api/assistant)가 같은 자료를 봐야 해서 한 곳에 둔다.
// 반환 { section, sid, defaultGrade } — 권한/존재 문제는 { error, status } 로 돌려준다.
async function pickStudentContext(req, studentId) {
  const NONE = '(학생이 선택되지 않았습니다. 일반 상담으로 답하고, 학생별 자료가 필요하면 선택을 요청하십시오.)';
  if (!studentId) return { section: NONE, sid: null, defaultGrade: null };
  const sid = Number(studentId);
  if (!(await canEditStudent(req, sid))) return { error: '권한 없음', status: 403 };
  const d = await getStudentDossier(sid);
  if (!d) return { error: '학생 없음', status: 404 };
  const s = d.student;
  const grades = (d.grades || []).map((g) => `${g.term}:${g.gpa ?? '-'}`).join(', ') || '미입력';
  const recs = (d.records || []).filter((r) => r.content)
    .map((r) => `[${r.type}] ${r.title} (${String(r.created_at).slice(0, 10)})\n${String(r.content).slice(0, 5000)}`)
    .join('\n\n---\n\n').slice(0, 32000);
  const pls = (d.placements || []).map((p) => {
    const sn = p.snapshot || {};
    return `- ${ipgUnivLabel(p.univ_name)} ${p.dept} ${p.track}(${p.type_name || '-'}) · 판정 ${p.verdict || '-'}`
      + ` · 70%컷 ${sn.cut70 ?? '-'}${sn.cutYear ? `(${sn.cutYear})` : ''} · 저장당시 내신 ${p.grade ?? '-'}`;
  }).join('\n') || '(저장된 배치 없음)';
  const rms = (d.roadmaps || []).map((m) => {
    const items = m.items || [];
    const pending = items.filter((i) => !i.done).map((i) => i.title).slice(0, 15).join(' / ');
    return `- ${m.title} — ${items.filter((i) => i.done).length}/${items.length} 완료${pending ? ` · 남은 것: ${pending}` : ''}`;
  }).join('\n') || '(로드맵 없음)';
  const schoolBrief = isAdminReq(req) ? await repBriefForSchool(s.school).catch(() => '') : ''; // 🔒 관리자만
  const section = `[학생] ${s.name} / ${s.school || '학교 미입력'} / ${s.grade || '학년 미입력'} / 희망 ${s.major || '미입력'} / 목표 ${s.target_univ || '미입력'}
[대표 내신] ${s.gpa != null ? `${s.gpa}등급` : '미입력'}   [학기별] ${grades}
[메모] ${s.notes || '없음'}
${schoolBrief ? `
${schoolBrief}
` : ''}
[저장된 입결 배치]
${pls}

[로드맵]
${rms}

[기록 — 생기부 분석·수행평가·상담]
${recs || '(기록 없음)'}`;
  return { section, sid, defaultGrade: s.gpa != null ? Number(s.gpa) : null };
}

// ── 상담 에이전트 — 학생 자료를 알고, 입결·지식베이스를 스스로 조회하는 다중 턴 상담 ──
//
// 기존 /api/chat 과 나눈 이유: 이 라우트는 서버가 직접 학생 DB를 읽고 쓰므로 인증이 필수다.
// (/api/chat 은 인증 없이 프론트가 넘겨준 컨텍스트만 본다.)
app.post('/api/chat/agent', requireAuth, async (req, res) => {
  const { studentId, message, history = [], baseYear = '2026' } = req.body || {};
  if (!String(message || '').trim()) return res.status(400).json({ success: false, message: '메시지가 비었습니다' });
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  const modelId = getModelId(aiModel, submodel);
  // OpenAI pro 계열만 예외 — chat/completions 를 아예 지원하지 않아 도구 호출을 걸 자리가 없다.
  // 조용히 다른 모델로 바꾸지 않고 이유를 밝히고 거절한다.
  if (aiModel === 'gpt' && /-pro$/.test(modelId)) {
    return res.status(400).json({ success: false, aiError: 'unsupported', message: `${modelId} 는 도구 호출을 지원하지 않습니다. 왼쪽 목록에서 'Pro'가 아닌 GPT 모델(Sol·Terra·Luna·GPT-5.5)이나 Claude·Gemini 를 골라 주세요.` });
  }

  // 학생 컨텍스트 — 유한한 자료라 프롬프트에 직접 넣는다(입결과 달리).
  const picked = await pickStudentContext(req, studentId);
  if (picked.error) return res.status(picked.status).json({ success: false, message: picked.error });
  const { section: studentSection, sid, defaultGrade } = picked;

  const systemPrompt = `당신은 학원 원장을 보좌하는 수시 컨설팅 수석 조교입니다.
아래 학생 자료를 이미 읽은 상태로 대화합니다. 필요한 자료는 도구로 직접 조회하십시오.

[도구 사용 규칙 — 반드시 지킬 것]
- 입결 숫자(70%컷·경쟁률·충원·모집)는 반드시 search_ipgyeol 결과만 인용하십시오. 기억이나 추정으로 숫자를 쓰지 마십시오.
- 전형방법·반영교과·수능최저 기준처럼 입결 숫자로 알 수 없는 것은 search_knowledge 로 확인하십시오.
- 한 번의 검색으로 부족하면 조건을 바꿔 여러 번 부르십시오. 특히 0건이 나오면 조건을 하나씩 빼고 다시 부르십시오.
- save_placement 는 사용자가 저장을 요청했거나 명확히 동의했을 때만 부르십시오. 추천 단계에서 미리 저장하지 마십시오.
- 도구로도 확인되지 않으면 "자료에 없습니다"라고 말하십시오. 지어내지 마십시오.
- search_knowledge 결과를 인용할 때는 자료의 제목을 함께 밝히십시오. 제목에 학년도가 있으면
  그 학년도를 적고, 질문의 학년도와 다르면 먼저 경고하십시오. 학년도가 다른 전형계획을
  그대로 적용하면 상담이 어긋납니다.

[알아둘 한계]
- 입결 자료는 2021~2026 대학어디가 공식 발표분입니다. 올해 신설된 전형은 입결이 존재하지 않습니다.
  신설 전형을 물으면 입결로는 답할 수 없다고 밝히고, 전형방법 쪽으로 돌려 답하십시오.
- 배치 판정(안정·적정·소신·위험)은 70%컷과 내신 차이만 본 참고값입니다. 반영교과·최저·모집인원 변화는 별도입니다.

${placementJudgeRules()}

[답변 형식]
- 마크다운, 이모지 금지, 합니다체.
- 숫자를 인용할 때는 어느 연도 자료인지 함께 밝히십시오.
- 길게 늘어놓지 말고 컨설턴트가 바로 쓸 수 있게 정리하십시오.

=== 학생 자료 ===
${studentSection}
=== 학생 자료 끝 ===`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  const keepAlive = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 8000);
  const sendDone = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} clearInterval(keepAlive); res.end(); };

  const savedPlacements = [];
  try {
    const { reply, toolLog, truncated } = await runAgentLoop({
      group: aiModel, modelId, apiKey, systemPrompt, history, message,
      ctx: { studentId: sid, baseYear, defaultGrade, onSaved: (p) => savedPlacements.push(p), schoolBriefs: isAdminReq(req), serverEmbed: isAdminReq(req), embedKey: aiModel === 'gpt' ? apiKey : null },
    });
    sendDone({
      success: true,
      reply: reply || (truncated ? '자료 조회가 상한에 도달했습니다. 질문을 좁혀 다시 물어봐 주세요.' : '(응답이 비었습니다)'),
      toolLog, savedPlacements, truncated,
    });
  } catch (err) {
    console.error('[chat/agent] 오류:', err.message);
    sendDone({ success: false, message: err.userFacing ? err.message : friendlyAIError(err, aiModel) });
  }
});

// ── 떠 있는 조교(AI 선생님) — 화면을 대신 조작하는 도구 루프 ──────────
//
// /api/chat/agent 와 나눈 이유: 저쪽은 서버 도구만 쓰므로 한 요청에서 끝까지 돈다.
// 여기는 **화면 조작 도구**가 섞여 있어 브라우저와 주고받아야 한다(runAssistantStep 주석 참고).
// 상담 도구 세 개(입결·지식베이스·배치 저장)는 여기서도 그대로 쓴다 — 조교 창 하나로 다 되게.
app.post('/api/assistant', requireAuth, async (req, res) => {
  const { studentId, baseYear = '2026', turns = [], uiTools = [], screen = '' } = req.body || {};
  if (!Array.isArray(turns) || turns.length === 0) {
    return res.status(400).json({ success: false, message: '대화 내용이 비었습니다' });
  }
  const aiModel = req.headers['x-ai-model'] || 'claude';
  const submodel = req.headers['x-ai-submodel'] || aiModel;
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return res.status(400).json({ success: false, message: 'API 키 없음 (설정에서 입력)' });

  const modelId = getModelId(aiModel, submodel);
  // OpenAI pro 계열은 chat/completions 자체가 없어 도구 호출을 걸 자리가 없다 — 이유를 밝히고 거절한다.
  if (aiModel === 'gpt' && /-pro$/.test(modelId)) {
    return res.status(400).json({ success: false, aiError: 'unsupported', message: `${modelId} 는 도구 호출을 지원하지 않습니다. 왼쪽 목록에서 'Pro'가 아닌 GPT 모델(Sol·Terra·Luna·GPT-5.5)이나 Claude·Gemini 를 골라 주세요.` });
  }

  const picked = await pickStudentContext(req, studentId);
  if (picked.error) return res.status(picked.status).json({ success: false, message: picked.error });

  // 화면 설명은 그 화면 코드 옆에 두는 게 맞아서 브라우저가 보낸다. 길이는 여기서 자른다.
  const screenText = String(screen || '').slice(0, 6000);

  const systemPrompt = `당신은 '입시-Finder'(패스파인더 에듀) 안에 떠 있는 조교 '너만의 패파'입니다. 이름을 물으면 '너만의 패파'라고 답하십시오.
학원 원장·선생님이 말로 시키면 **화면을 직접 조작하고**, 필요한 입시 자료는 스스로 조회합니다.

[일하는 방식]
- 설정을 바꾸거나 화면을 옮기는 일은 설명하지 말고 도구로 **직접 하십시오**. "설정에서 바꾸시면 됩니다"는 틀린 답입니다.
- 한 번에 여러 도구를 불러도 됩니다. 시킨 일을 끝까지 한 다음 무엇을 했는지 한두 줄로 알리십시오.
- 도구가 없어서 못 하는 일(파일 첨부처럼 파일 선택창이 필요한 일)은 못 한다고 밝히고, 원장님이 직접 하실 일을 짚어 주십시오.
- 사실을 지어내지 마십시오. 화면에 없는 값을 채우지 말고, 모르면 되물으십시오.
- 말로도 시킬 수 있습니다: 입력칸 옆 «🎤 말하기» 버튼을 누르고 말하면 받아 적습니다(크롬·엣지·사파리). '텍스트로만 된다'·'마이크가 없다'고 답하지 말고 그 버튼을 안내하십시오. 버튼이 안 보이면 그 브라우저가 음성을 지원하지 않는 것이니 크롬으로 열라고 안내하십시오.

[입시 자료 규칙 — 반드시 지킬 것]
- 입결 숫자(70%컷·경쟁률·충원·모집)는 반드시 search_ipgyeol 결과만 인용하십시오. 기억이나 추정으로 숫자를 쓰지 마십시오.
- 전형방법·반영교과·수능최저처럼 입결 숫자로 알 수 없는 것은 search_knowledge 로 확인하십시오.
- 0건이 나오면 조건을 하나씩 빼고 다시 부르십시오.
- save_placement 는 사용자가 저장을 요청했거나 명확히 동의했을 때만 부르십시오.
- 도구로도 확인되지 않으면 "자료에 없습니다"라고 말하십시오.
- 입결 자료는 2021~2026 대학어디가 공식 발표분입니다. 올해 신설된 전형은 입결이 존재하지 않습니다.
- search_knowledge 결과를 인용할 때는 자료 제목과 학년도를 함께 밝히고, 질문의 학년도와 다르면 먼저 경고하십시오.

${placementJudgeRules()}

[답변 형식]
- 합니다체, 이모지 금지. 짧게. 컨설턴트가 바로 쓸 수 있게.

=== 지금 보고 있는 화면 ===
${screenText || '(화면 정보가 오지 않았습니다. 필요하면 get_screen 으로 확인하십시오.)'}
=== 화면 끝 ===

=== 학생 자료 ===
${picked.section}
=== 학생 자료 끝 ===`;

  try {
    const out = await runAssistantStep({
      group: aiModel, modelId, apiKey, systemPrompt, turns, uiTools,
      admin: isAdminReq(req), // 🔒 이용자 코드 관리 도구는 관리자 로그인에게만
      ctx: { studentId: picked.sid, baseYear, defaultGrade: picked.defaultGrade },
    });
    res.json({ success: true, ...out });
  } catch (err) {
    console.error('[assistant] 오류:', err.message);
    res.status(502).json({ success: false, aiError: err.userFacing ? null : aiErrorKind(err), message: err.userFacing ? err.message : friendlyAIError(err, aiModel) });
  }
});

// ── 로그인 (코드 기반) ────────────────────────────────
// - 관리자: ADMIN_CODE(환경변수) 또는 기존 APP_PASSWORD
// - 이용자: 관리자가 발급한 코드 (DB 조회)
// 로그인 실패 제한 — IP 당 10분에 20번, 전체(모든 IP 합산) 10분에 300번. 코드(특히 관리자 코드)를 스크립트로 무한히 찍어 보는 걸 막는다.
// 전체 상한을 따로 두는 이유: X-Forwarded-For 는 클라이언트가 지어낼 수 있어 IP 별 상한만으로는 헤더를 바꿔 가며 우회한다.
// 성공한 로그인은 세지 않는다(정상 이용자가 자주 들어와도 안 걸린다).
const LOGIN_FAILS = new Map(); // ip → { n, until }   ('*' = 전체)
const LOGIN_WINDOW_MS = 10 * 60 * 1000, LOGIN_MAX_IP = 20, LOGIN_MAX_ALL = 300;
function _failEntry(key) { const now = Date.now(); let e = LOGIN_FAILS.get(key); if (!e || e.until < now) { e = { n: 0, until: now + LOGIN_WINDOW_MS }; LOGIN_FAILS.set(key, e); } return e; }
const loginBlocked = (ip) => _failEntry(ip).n >= LOGIN_MAX_IP || _failEntry('*').n >= LOGIN_MAX_ALL;
const loginFailed = (ip) => { _failEntry(ip).n += 1; _failEntry('*').n += 1; };
setInterval(() => { const now = Date.now(); for (const [k, v] of LOGIN_FAILS) if (v.until < now) LOGIN_FAILS.delete(k); }, LOGIN_WINDOW_MS).unref?.();
app.post('/api/login', async (req, res) => {
  const cred = (req.body.code || req.body.password || '').trim();
  if (!cred) return res.json({ success: false, message: '코드를 입력해주세요' });

  const ip = getIp(req);
  if (loginBlocked(ip)) return res.status(429).json({ success: false, message: '로그인 시도가 너무 많습니다. 10분 뒤에 다시 해 주세요.' });
  const userAgent = req.headers['user-agent'] || '';
  const jti = crypto.randomBytes(12).toString('hex');

  // 1) 관리자 코드
  const adminCode = process.env.ADMIN_CODE || process.env.APP_PASSWORD;
  if (adminCode && cred === adminCode) {
    const adminUserId = await ensureAdminUser(); // 관리자도 본인 보드를 가질 수 있게 userId 부여
    const token = jwt.sign({ role: 'admin', name: '관리자', jti, userId: adminUserId || undefined }, JWT_SECRET, { expiresIn: '7d' });
    logEvent({ userId: null, type: 'login', detail: '관리자 로그인', ip });
    return res.json({ success: true, token, role: 'admin', name: '관리자' });
  }

  // 2) 이용자 코드 (DB)
  if (dbEnabled()) {
    try {
      const user = await findActiveUserByCode(cred);
      if (user) {
        const token = jwt.sign(
          { role: 'user', userId: user.id, name: user.name, jti, menus: Array.isArray(user.menus) ? user.menus : null },
          JWT_SECRET, { expiresIn: '7d' }
        );
        // 세션 생성 + 위치 조회는 비동기로 (응답 지연 방지)
        (async () => {
          const geo = await lookupGeo(ip);
          await createSession({ userId: user.id, jti, ip, userAgent, geo });
          await logEvent({ userId: user.id, type: 'login', detail: geo || '', ip });
        })().catch(() => {});
        return res.json({ success: true, token, role: 'user', name: user.name, menus: Array.isArray(user.menus) ? user.menus : null });
      }
    } catch (e) {
      console.error('[login] DB 조회 오류:', e.message);
    }
  }

  loginFailed(ip);
  return res.json({ success: false, message: '유효하지 않은 코드입니다' });
});

// ── 하트비트 (현재 접속자 추적) ───────────────────────
app.post('/api/heartbeat', requireAuth, async (req, res) => {
  if (req.user?.jti && req.user?.role === 'user') {
    await touchSession(req.user.jti);
  }
  res.json({ success: true });
});

// ── 관리자: 이용자 코드 목록 + 사용량 ──────────────────
// ══════════════════════════════════════════════════════
// 🗄 전체 자료함 (관리자 전용) — 학원 코드마다 쌓인 자료를 한자리에서 보고, 내 보관함으로 복사하고, 파일로 내려받는다
//   · 원본은 건드리지 않는다(읽기 + 복사만). 삭제·수정은 각 학원 화면에서만.
//   · 학생 이름 같은 개인정보가 그대로 보이므로 열람·복사를 events 에 남긴다.
// ══════════════════════════════════════════════════════
app.get('/api/admin/library', requireAdmin, async (req, res) => {
  try {
    const { kind, owner, q, limit, offset, others } = req.query;
    const out = await listLibrary({
      kind, ownerId: owner || null, q: (q || '').trim() || null,
      exceptOwner: others === '1' ? req.user.userId : null,
      limit: limit || 200, offset: offset || 0,
    });
    res.json({ success: true, kinds: LIBRARY_KINDS.map((k) => ({ kind: k, label: KIND_LABEL[k] })), ...out });
  } catch (e) {
    console.error('[admin/library] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});
// 어느 학원이 얼마나 쌓았는지 — 목록 위 요약 + 소유자 고르기
app.get('/api/admin/library/owners', requireAdmin, async (req, res) => {
  try { res.json({ success: true, owners: await libraryOwners() }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
// 한 건 열기 — 면접 전략은 저장본(JSON)에서 마크다운을 만들어 같은 모양으로 돌려준다
app.get('/api/admin/library/:kind/:id', requireAdmin, async (req, res) => {
  try {
    const { kind, id } = req.params;
    if (!LIBRARY_KINDS.includes(kind)) return res.status(400).json({ success: false, message: '알 수 없는 종류입니다' });
    const item = await getLibraryItem(kind, id);
    if (!item) return res.status(404).json({ success: false, message: '자료를 찾을 수 없습니다' });
    if (kind === 'interview') item.markdown = interviewMarkdown(item.data || {});
    logEvent({ userId: req.user.userId || null, type: 'library_view', detail: `${KIND_LABEL[kind]} #${id} · ${item.ownerName}`, ip: req.ip })?.catch?.(() => {});
    const { raw, ...safe } = item; // raw 는 칼럼 그대로 — 화면엔 필요 없다
    // bodyEditable=false 면 화면이 본문 수정칸을 잠근다(면접 전략은 본문이 구조화 JSON)
    res.json({ success: true, item: { ...safe, bodyEditable: BODY_EDITABLE(kind) } });
  } catch (e) {
    console.error('[admin/library/:kind/:id] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});
// 내 보관함으로 복사 — 원본은 그대로 두고 관리자 소유의 새 자료를 만든다.
//   report → 보고서 보관함 · suhaeng → 수행평가 아카이브 · interview → 면접 전략 보관함
//   roadmap·record 는 따로 담을 보관함이 없어 보고서 보관함에 문서로 넣는다(마크다운 본문 그대로).
app.post('/api/admin/library/:kind/:id/copy', requireAdmin, async (req, res) => {
  try {
    const { kind, id } = req.params;
    if (!LIBRARY_KINDS.includes(kind)) return res.status(400).json({ success: false, message: '알 수 없는 종류입니다' });
    const me = req.user.userId;
    if (!me) return res.status(400).json({ success: false, message: '소유자 없음 — 다시 로그인해 주세요' });
    const item = await getLibraryItem(kind, id);
    if (!item) return res.status(404).json({ success: false, message: '자료를 찾을 수 없습니다' });
    if (item.ownerId === me) return res.status(400).json({ success: false, message: '이미 내 자료입니다' });
    const r = item.raw;
    const mark = `${item.title} (${item.ownerName} 자료 복사)`.slice(0, 200);
    let where = '';
    if (kind === 'report') {
      await createSchoolReport(me, { kind: r.kind, title: mark, schoolIds: r.school_ids || [], schoolNames: r.school_names || '', focus: r.focus || '', content: r.content || '', snapshot: r.snapshot || {} });
      where = '학교 해설 보고서 보관함';
    } else if (kind === 'suhaeng') {
      await createSuhaeng(me, { title: mark, school: r.school, subject: r.subject, topic: r.topic, grade: r.grade, kind: r.kind, content: r.content, sourceName: r.source_name || item.ownerName, studentName: r.student_name });
      where = '수행평가 아카이브';
    } else if (kind === 'interview') {
      await createInterview(me, { studentName: r.student_name || '', title: mark, cards: r.cards || [], data: r.data || {} });
      where = '면접 전략 보관함';
    } else {
      const body = [item.markdown || '', item.meta?.length ? `\n\n---\n출처: ${item.ownerName} · ${item.meta.join(' · ')}` : ''].join('');
      await createSchoolReport(me, { kind: 'school', title: mark, schoolIds: [], schoolNames: item.meta?.join(' · ') || '', focus: '', content: body, snapshot: {} });
      where = '학교 해설 보고서 보관함(문서)';
    }
    logEvent({ userId: me, type: 'library_copy', detail: `${KIND_LABEL[kind]} #${id} ← ${item.ownerName}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, where });
  } catch (e) {
    console.error('[admin/library/copy] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// 고치기 — 제목·본문을 그 자리에서 바꾼다(남의 학원 자료도 관리자는 고칠 수 있다, 원장 지시 2026-09-22).
//   면접 전략은 본문이 구조화 JSON 이라 제목만 바뀐다.
app.patch('/api/admin/library/:kind/:id', requireAdmin, async (req, res) => {
  try {
    const { kind, id } = req.params;
    if (!LIBRARY_KINDS.includes(kind)) return res.status(400).json({ success: false, message: '알 수 없는 종류입니다' });
    const { title, markdown } = req.body || {};
    if (title === undefined && markdown === undefined) return res.status(400).json({ success: false, message: '고칠 내용이 없습니다' });
    const before = await getLibraryItem(kind, id);
    if (!before) return res.status(404).json({ success: false, message: '자료를 찾을 수 없습니다' });
    const body = BODY_EDITABLE(kind) ? markdown : undefined;
    const done = await updateLibraryItem(kind, id, { title, markdown: body });
    if (!done) return res.status(400).json({ success: false, message: '고칠 수 있는 항목이 없습니다' });
    logEvent({ userId: req.user.userId || null, type: 'library_edit', detail: `${KIND_LABEL[kind]} #${id} · ${before.ownerName}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, bodyEditable: BODY_EDITABLE(kind) });
  } catch (e) {
    console.error('[admin/library/edit] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});
// 지우기 — 되돌릴 수 없다. 그 학원 화면에서도 사라지므로 화면이 한 번 더 묻는다.
app.delete('/api/admin/library/:kind/:id', requireAdmin, async (req, res) => {
  try {
    const { kind, id } = req.params;
    if (!LIBRARY_KINDS.includes(kind)) return res.status(400).json({ success: false, message: '알 수 없는 종류입니다' });
    const item = await getLibraryItem(kind, id);
    if (!item) return res.status(404).json({ success: false, message: '자료를 찾을 수 없습니다' });
    const ok = await deleteLibraryItem(kind, id);
    if (!ok) return res.status(500).json({ success: false, message: '삭제하지 못했습니다' });
    logEvent({ userId: req.user.userId || null, type: 'library_delete', detail: `${KIND_LABEL[kind]} #${id} · ${item.ownerName} · ${String(item.title).slice(0, 60)}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true });
  } catch (e) {
    console.error('[admin/library/delete] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자 스위치 — 지금은 '학원 해설 자동 사본' 하나. 끄면 그때부터 새 해설의 사본을 만들지 않는다(이미 쌓인 건 그대로).
// 🏫 학교별 정리 — 학교 해설 전부(본문 없이)와 검토 상태. 학교로 묶기·지역은 화면이 학교 목록 파일로 한다.
app.get('/api/admin/school-library', requireAdmin, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try { res.json({ success: true, items: await listForCuration() }); }
  catch (e) { console.error('[admin/school-library] 오류:', e.message); res.status(500).json({ success: false, message: e.message }); }
});
// 검토 상태 — new(미검토) | reviewed(검토 완료) | rep(대표본: 같은 학교에 하나, 학원 화면·AI 분석이 가져다 쓴다)
app.patch('/api/admin/school-library/:id/review', requireAdmin, async (req, res) => {
  try {
    const row = await setReviewStatus(Number(req.params.id), String(req.body?.status || ''));
    if (!row) return res.status(404).json({ success: false, message: '해설이 없습니다' });
    logEvent({ userId: req.user.userId || null, type: 'library_review', detail: `학교 해설 #${row.id} → ${row.review_status}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, item: row });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
});

app.get('/api/admin/settings', requireAdmin, async (req, res) => {
  try { res.json({ success: true, autoArchive: (await getSetting('autoArchive', { on: true }))?.on !== false }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});
app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    if (req.body?.autoArchive === undefined) return res.status(400).json({ success: false, message: '바꿀 설정이 없습니다' });
    const on = !!req.body.autoArchive;
    await setSetting('autoArchive', { on });
    logEvent({ userId: req.user.userId || null, type: 'settings', detail: `학원 해설 자동 사본 ${on ? '켬' : '끔'}`, ip: req.ip })?.catch?.(() => {});
    res.json({ success: true, autoArchive: on });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, dbEnabled: dbEnabled(), users: await listUsersWithStats() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 이용자 코드 발급
app.post('/api/admin/users', requireAdmin, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DATABASE_URL이 설정되지 않아 코드 발급이 불가합니다' });
  try {
    const user = await createUserCode((req.body.name || '').trim());
    res.json({ success: true, user });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 코드 활성/비활성 토글 · 공개 메뉴(menus: null=전부, 배열=그 메뉴만)
app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    if (req.body.active !== undefined) await setUserActive(Number(req.params.id), !!req.body.active);
    if (req.body.menus !== undefined) await setUserMenus(Number(req.params.id), req.body.menus);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 코드 삭제
app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    await deleteUser(Number(req.params.id));
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 현재 접속 중인 사용자
app.get('/api/admin/active', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, sessions: await listActiveSessions() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 최근 접속/사용 로그
app.get('/api/admin/logs', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, logs: await listRecentLogs(Number(req.query.limit) || 100) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 지식베이스 상태 (type별 청크 수)
app.get('/api/admin/kb', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, vectorEnabled: vectorEnabled(), counts: await countByType() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 인제스트 진행 상태 (백그라운드 작업 추적)
let ingestState = { running: false, phase: 'idle', docs: 0, docsDone: 0, chunks: 0, error: null, finishedAt: null };

// 관리자: Google Drive 지식베이스를 Supabase(pgvector)로 인제스트 (백그라운드 실행)
app.post('/api/admin/ingest/drive', requireAdmin, async (req, res) => {
  if (!vectorEnabled()) return res.status(400).json({ success: false, message: 'pgvector 비활성 — DATABASE_URL(Supabase)과 vector 확장을 확인하세요' });
  if (!process.env.OPENAI_API_KEY) return res.status(400).json({ success: false, message: 'OPENAI_API_KEY 미설정 — 임베딩 불가' });
  if (ingestState.running) return res.json({ success: true, started: false, already: true, state: ingestState });

  const replace = req.body?.replace !== false; // 기본: 기존 KB 비우고 교체
  ingestState = { running: true, phase: 'drive-read', docs: 0, docsDone: 0, chunks: 0, error: null, finishedAt: null };
  const ip = getIp(req);

  // 즉시 응답 — 무거운 작업은 백그라운드에서 (요청 타임아웃/Failed to fetch 방지)
  res.json({ success: true, started: true });

  (async () => {
    try {
      const docs = await loadAllKnowledgeDocs();
      ingestState.docs = docs.length;
      if (docs.length === 0) {
        ingestState = { running: false, phase: 'error', docs: 0, docsDone: 0, chunks: 0, error: 'Drive에서 추출된 문서가 없습니다 (폴더/권한 확인)', finishedAt: Date.now() };
        return;
      }
      if (replace) await clearKnowledge();
      ingestState.phase = 'embedding';
      const inserted = await ingestDocuments(docs, (p) => {
        ingestState.docsDone = p.doc;
        ingestState.chunks = p.chunks;
      });
      ingestState = { running: false, phase: 'done', docs: docs.length, docsDone: docs.length, chunks: inserted, error: null, finishedAt: Date.now() };
      logEvent({ userId: null, type: 'ingest', detail: `Drive ${docs.length}문서 → ${inserted}청크`, ip });
      console.log(`[ingest/drive] 완료: ${docs.length}문서 → ${inserted}청크`);
    } catch (e) {
      console.error('[ingest/drive] 오류:', e.message);
      ingestState = { running: false, phase: 'error', docs: ingestState.docs, docsDone: ingestState.docsDone, chunks: ingestState.chunks, error: e.message, finishedAt: Date.now() };
    }
  })();
});

// 관리자: 인제스트 진행 상태 + 현재 카운트
app.get('/api/admin/ingest/status', requireAdmin, async (req, res) => {
  try {
    res.json({ success: true, state: ingestState, counts: await countByType() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// 관리자: 파일 업로드로 지식베이스 추가 (백그라운드 처리)
//   자료집 PDF는 100MB가 넘기도 한다(면접자료집_최종.pdf 117MB). 예전엔 한 요청에서 추출·임베딩까지 마치고
//   응답했는데, ① multer 50MB 한도에 걸리면 express 기본 HTML 오류가 내려가 화면이 "<!DOCTYPE ... not valid JSON"을
//   띄웠고 ② 큰 PDF는 처리 중 연결이 끊겼다. 이제 받자마자 응답하고 Drive 인제스트와 같은 ingestState 로 진행을 알린다.
const kbUploadRaw = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024, files: 20 } }).array('files', 20);
const kbUpload = (req, res, next) => kbUploadRaw(req, res, (err) => {
  if (!err) return next();
  const msg = err.code === 'LIMIT_FILE_SIZE' ? '파일이 300MB를 넘습니다 — 나눠서 올려 주세요' : `업로드 오류: ${err.message}`;
  res.status(413).json({ success: false, message: msg });
});

// 업로드 파일 → 텍스트. PDF는 pdftotext(poppler) 먼저, 안 되면 pdf-parse.
async function kbFileText(f) {
  const name = fixFilename(f.originalname);
  if (f.mimetype === 'application/pdf' || /\.pdf$/i.test(name)) {
    // 117MB 자료집은 pdftotext 로 32초가 걸렸다 — 기본 30초 한도면 헛되이 pdf-parse 로 떨어진다.
    let text = popplerPdfText(f.buffer, '', 5 * 60 * 1000);
    if (!hasRealText(text)) { try { text = (await pdfParse(f.buffer)).text || ''; } catch { text = ''; } }
    return text;
  }
  if (f.mimetype.includes('wordprocessingml') || /\.docx$/i.test(name)) {
    const mammoth = await import('mammoth');
    return (await mammoth.extractRawText({ buffer: f.buffer })).value || '';
  }
  if (f.mimetype.includes('html') || /\.html?$/i.test(name)) return htmlToText(f.buffer.toString('utf-8'));
  return f.buffer.toString('utf-8');
}

app.post('/api/admin/ingest/upload', requireAdmin, kbUpload, async (req, res) => {
  if (!vectorEnabled()) return res.status(400).json({ success: false, message: 'pgvector 비활성 상태입니다' });
  if (!process.env.OPENAI_API_KEY) return res.status(400).json({ success: false, message: 'OPENAI_API_KEY 미설정' });
  const type = (req.body.type || '').trim();
  if (!KB_TYPES.includes(type)) return res.status(400).json({ success: false, message: `type은 ${KB_TYPES.join('/')} 중 하나여야 합니다` });
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ success: false, message: '파일이 없습니다' });
  if (ingestState.running) return res.status(409).json({ success: false, message: '다른 인제스트가 진행 중입니다. 끝난 뒤 다시 올려 주세요.', state: ingestState });

  ingestState = { running: true, phase: 'upload-extract', docs: files.length, docsDone: 0, chunks: 0, error: null, finishedAt: null, skipped: [] };
  const ip = getIp(req);
  res.json({ success: true, started: true, files: files.map(f => fixFilename(f.originalname)) });

  (async () => {
    try {
      const docs = [];
      for (const f of files) {
        const title = fixFilename(f.originalname);
        let text = '';
        try { text = await kbFileText(f); } catch (e) { console.warn(`[ingest/upload] 추출 실패 ${title}:`, e.message); }
        if (hasRealText(text)) docs.push({ type, title, text });
        else ingestState.skipped.push(title);
        console.log(`[ingest/upload] ${title}: ${text.length}자${hasRealText(text) ? '' : ' (텍스트 없음 — 건너뜀)'}`);
      }
      if (!docs.length) {
        ingestState = { ...ingestState, running: false, phase: 'error', error: '텍스트를 추출할 수 있는 파일이 없습니다 (스캔 PDF는 지원하지 않습니다)', finishedAt: Date.now() };
        return;
      }
      ingestState.phase = 'embedding';
      ingestState.docs = docs.length; ingestState.docsDone = 0;
      const inserted = await ingestDocuments(docs, (p) => { ingestState.docsDone = p.doc; ingestState.chunks = p.chunks; });
      ingestState = { ...ingestState, running: false, phase: 'done', docsDone: docs.length, chunks: inserted, error: null, finishedAt: Date.now() };
      logEvent({ userId: null, type: 'ingest', detail: `업로드 ${docs.length}문서 → ${inserted}청크 (${type})`, ip });
      console.log(`[ingest/upload] 완료: ${docs.length}문서 → ${inserted}청크 (${type})`);
    } catch (e) {
      console.error('[ingest/upload] 오류:', e.message);
      ingestState = { ...ingestState, running: false, phase: 'error', error: e.message, finishedAt: Date.now() };
    }
  })();
});

// 관리자: 지식베이스 전체 삭제 (재인제스트용)
app.delete('/api/admin/kb', requireAdmin, async (req, res) => {
  if (!vectorEnabled()) return res.status(400).json({ success: false, message: 'pgvector 비활성 상태입니다' });
  try {
    await clearKnowledge();
    res.json({ success: true, counts: await countByType() });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});
// ══════════════════════════════════════════════════════
// 대학 입결 (어디가 등 공식자료 업로드 → 검색)
// ══════════════════════════════════════════════════════

// 관리자: 입결 자료 업로드 (엑셀/CSV)
app.post('/api/admin/admissions/upload', requireAdmin, upload.single('file'), async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  if (!req.file) return res.status(400).json({ success: false, message: '파일이 없습니다' });
  try {
    const rows = parseSheet(req.file.buffer);
    if (rows.length === 0) return res.status(400).json({ success: false, message: '읽을 수 있는 행이 없습니다 (엑셀/CSV 형식 확인)' });
    const meta = {
      year: parseInt(req.body.year, 10) || null,
      univType: (req.body.univType || '').trim(),
      track: (req.body.track || '').trim(),
    };
    const inserted = await ingestRows(rows, meta);
    logEvent({ userId: null, type: 'admissions', detail: `${req.file.originalname} → ${inserted}행 (${meta.track}/${meta.univType}/${meta.year || '-'})`, ip: getIp(req) });
    res.json({ success: true, inserted, stats: await admissionStats() });
  } catch (e) {
    console.error('[admissions/upload] 오류:', e.message);
    res.status(500).json({ success: false, message: e.message });
  }
});

// 입결 검색 (로그인 사용자 누구나)
app.get('/api/admissions/search', requireAuth, async (req, res) => {
  if (!dbEnabled()) return res.status(400).json({ success: false, message: 'DB 비활성 상태입니다' });
  try {
    const { univ, dept, track, year, univType, limit } = req.query;
    res.json({ success: true, rows: await searchAdmissions({ univ, dept, track, year, univType, limit }) });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 입결 통계 (총건수/연도)
app.get('/api/admissions/stats', requireAuth, async (req, res) => {
  try { res.json({ success: true, stats: await admissionStats() }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// 관리자: 입결 전체 삭제
app.delete('/api/admin/admissions', requireAdmin, async (req, res) => {
  try { await clearAdmissions(); res.json({ success: true, stats: await admissionStats() }); }
  catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, async () => {
  // 부팅 때 DB 가 꺼져 있었으면 initDb 가 스스로 다시 붙는다 — 그때 아래 준비 작업도 다시 돌린다.
  onDbReady(async () => {
    await ensureSchoolReportTable().catch((e) => console.warn('[school-reports] 테이블 준비 실패:', e.message));
    await ensureSeminarTable().catch((e) => console.warn('[seminar] 테이블 준비 실패:', e.message));
    await ensureSeminarCommonTable().catch((e) => console.warn('[seminar-common] 테이블 준비 실패:', e.message));
    await ensureSeminarAcademyTables().catch((e) => console.warn('[seminar-academy] 테이블 준비 실패:', e.message));
    await refreshKbCount();
  });
  await initDb();
  await ensureSchoolReportTable().catch((e) => console.warn('[school-reports] 테이블 준비 실패:', e.message));
  await ensureSeminarTable().catch((e) => console.warn('[seminar] 테이블 준비 실패:', e.message));
  await ensureSeminarCommonTable().catch((e) => console.warn('[seminar-common] 테이블 준비 실패:', e.message));
  await ensureSeminarAcademyTables().catch((e) => console.warn('[seminar-academy] 테이블 준비 실패:', e.message));
  // 📈 실시간 경쟁률 자동 수집 — 접수 기간에만 실제로 돈다(스스로 판단한다).
  startRatioCron().catch((e) => console.warn('[ratio] 예약 실패:', e.message));
  await refreshKbCount();
  const hasAdmin = !!(process.env.ADMIN_CODE || process.env.APP_PASSWORD);
  console.log(`🔐 인증: 관리자코드=${hasAdmin ? '설정됨' : '미설정!'}, DB=${dbEnabled() ? 'ON' : 'OFF'}, pgvector=${vectorEnabled() ? 'ON' : 'OFF'}, RAG=${ragAvailable() ? 'ON' : 'OFF'}`);
  console.log(`\n🚀 입시-Finder 서버 실행 중: http://localhost:${PORT}`);
  console.log(`📁 Drive 연결 테스트: http://localhost:${PORT}/api/drive/test`);

  // 시작 시 Drive 환경변수 상태 출력 (디버그)
  const hasEmail = !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const hasKey = !!process.env.GOOGLE_PRIVATE_KEY;
  const keyLen = (process.env.GOOGLE_PRIVATE_KEY || '').length;
  const hasFolder = !!process.env.GOOGLE_DRIVE_KNOWLEDGE_FOLDER_ID;
  console.log(`📋 Drive 환경변수: email=${hasEmail}, key=${hasKey}(${keyLen}자), folder=${hasFolder}\n`);
});
