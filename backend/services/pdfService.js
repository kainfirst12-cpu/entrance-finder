import PDFDocument from 'pdfkit';
import { parseReport, stripStructured } from './reportMarkdown.js';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

// ESM에는 __dirname이 없다 — import.meta.url 로 직접 만든다(안 하면 PDF 생성이 ReferenceError로 실패).
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const C = {
  NAVY: '#1a2744', BLUE: '#2563eb', ACCENT: '#3b82f6',
  LIGHT: '#eff6ff', GOLD: '#f59e0b', RED: '#ef4444',
  GREEN: '#10b981', GRAY: '#6b7280', LGRAY: '#f3f4f6',
  BORDER: '#e5e7eb', WHITE: '#ffffff', BLACK: '#111827',
};

function findKoreanFont() {
  const candidates = [
    // 레포에 번들한 나눔고딕(OFL) — 맥·리눅스·Railway 어디서든 동일하게 잡히도록 최우선.
    path.join(__dirname, '../fonts/NanumGothic.ttf'),
    // 시스템 설치 폰트 폴백 (리눅스)
    '/usr/share/fonts/truetype/nanum/NanumGothic.ttf',
    '/usr/share/fonts/truetype/nanum/NanumBarunGothic.ttf',
    '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    // macOS(로컬 개발) 폴백
    '/System/Library/Fonts/Supplemental/AppleGothic.ttf',
    '/Library/Fonts/AppleGothic.ttf',
  ];
  for (const p of candidates) { if (fs.existsSync(p)) return p; }
  return null;
}

// ── 학원 브랜드(설정 → 브랜드) — 머리말 첫 줄·꼬리말·표지 로고. 화면(localStorage)에서 요청마다 실어 보낸다.
//    브랜드를 안 보내면 예전처럼 패스파인더 이름이 찍힌다. 로고는 PNG/JPG data URL 만(pdfkit 이 그 둘만 그린다).
const BRAND_DEFAULT = { name: 'PATHFINDER EDU', sub: '패스파인더 에듀', reportTitle: 'PATHFINDER REPORT' };
export function normalizeBrand(brand) {
  const str = (v, d) => { const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : ''; return t ? t.slice(0, 60) : d; };
  const b = { name: str(brand?.name, BRAND_DEFAULT.name), sub: str(brand?.sub, BRAND_DEFAULT.sub), reportTitle: str(brand?.reportTitle, BRAND_DEFAULT.reportTitle), logo: null };
  const m = typeof brand?.logo === 'string' ? brand.logo.match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/) : null;
  if (m && m[2].length < 1_000_000) { try { b.logo = Buffer.from(m[2], 'base64'); } catch { b.logo = null; } }
  return b;
}
// 머리말 첫 줄 "학원 이름  |  문서 종류", 꼬리말 "한글 이름  |  영문 이름"(둘이 같으면 하나만)
const _brandLine = (b, kind) => `${b.sub}  |  ${kind}`;
const _brandFoot = (b) => (b.name && b.name.toLowerCase() !== b.sub.toLowerCase() ? `${b.sub}  |  ${b.name}` : b.sub);
// 표지(남색 머리띠) 오른쪽 위에 로고 — 머리띠 높이에 맞춰 세로 최대 h, 가로 최대 120. 그리기에 실패해도 문서는 계속 만든다.
function _drawLogo(doc, b, pw, mr, h) {
  if (!b?.logo) return;
  try { doc.image(b.logo, pw - mr - 120, 12, { fit: [120, h], align: 'right', valign: 'top' }); } catch (e) { console.warn('[pdf] 로고 그리기 실패:', e.message); }
}

function scoreColor(score, max) {
  const pct = score / max;
  if (pct >= 0.7) return C.GREEN;
  if (pct >= 0.5) return C.GOLD;
  return C.RED;
}

function generateAnalysisPDF(analysisData, studentData, brandIn) {
  return new Promise((resolve, reject) => {
    try {
      const brand = normalizeBrand(brandIn);
      const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 20, bottom: 20, left: 20, right: 20 },
        bufferPages: true,
      });

      const fontPath = findKoreanFont();
      if (fontPath) { doc.registerFont('Korean', fontPath); doc.font('Korean'); }

      const chunks = [];
      doc.on('data', chunk => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const PW = doc.page.width;
      const ML = 20, MR = 20, BODY_W = PW - ML - MR;

      // ── 커버 헤더 ──
      doc.rect(0, 0, PW, 180).fill(C.NAVY);
      doc.rect(0, 0, 8, 180).fill(C.BLUE);
      doc.fontSize(8).fillColor(C.ACCENT).text(_brandLine(brand, '생기부 종합 분석 리포트'), ML + 8, 18);
      _drawLogo(doc, brand, PW, MR, 56);
      doc.fontSize(22).fillColor(C.WHITE).text(`${studentData.name || ''} 학생`, ML + 8, 40);
      doc.fontSize(14).fillColor('#93c5fd').text('입시 컨설팅 종합 리포트', ML + 8, 70);
      doc.moveTo(ML + 8, 92).lineTo(PW - MR, 92).strokeColor(C.ACCENT).lineWidth(1).stroke();

      const chips = [
        `학교: ${studentData.school || '-'}`,
        `학년: ${studentData.grade || '-'}`,
        `희망전공: ${studentData.major || '-'}`,
      ];
      let chipX = ML + 8;
      chips.forEach(chip => {
        const tw = doc.fontSize(7).widthOfString(chip) + 14;
        doc.roundedRect(chipX, 100, tw, 18, 3).fill('#1e3a6e');
        doc.fontSize(7).fillColor(C.WHITE).text(chip, chipX + 7, 106);
        chipX += tw + 6;
      });

      const dateStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
      doc.fontSize(7).fillColor(C.GRAY).text(`분석일: ${dateStr}`, ML + 8, 130);
      doc.fontSize(7).fillColor('#4b5563').text('정보 출처: 합격자 사례 기반 + 일반 입시 데이터 보완', ML + 8, 143);

      let curY = 190;

      // ── Executive Summary ──
      curY = _drawSectionHeader(doc, '요약', 'EXECUTIVE SUMMARY', curY, ML, BODY_W);
      curY += 6;

      // 역량 점수는 리포트 본문에 실제로 적혀 있을 때만 그린다(없으면 이 절을 통째로 건너뛴다)
      const scores = _extractScores(analysisData);
      if (scores) {
        const totalScore = Math.round(scores.reduce((s, i) => s + i.score, 0) * 10) / 10;
        const totalMax = scores.reduce((s, i) => s + i.max, 0);

        doc.roundedRect(ML, curY, BODY_W, 50, 4).fill(C.LIGHT);
        doc.fontSize(9).fillColor(C.NAVY).text('■  종합 평가 점수', ML + 12, curY + 10);
        doc.fontSize(24).fillColor(C.BLUE).text(`${totalScore} / ${totalMax}점`, PW - MR - 120, curY + 8, { width: 110, align: 'right' });
        doc.fontSize(8).fillColor(C.GRAY).text(`종합 평가: ${_gradeLabel(totalScore, totalMax)}`, ML + 12, curY + 30);
        curY += 58;

        curY = _drawScoreBars(doc, scores, ML, curY, BODY_W);
      }
      curY += 8;

      curY = _drawStrengthWeakness(doc, analysisData, ML, curY, BODY_W);
      curY += 8;

      const strategyText = _extractStrategy(analysisData);
      doc.roundedRect(ML, curY, BODY_W, 28, 3).fill('#fef9c3');
      doc.rect(ML, curY, 4, 28).fill(C.GOLD);
      doc.fontSize(8).fillColor(C.NAVY).text(`■ 전략적 권고사항   ${strategyText}`, ML + 12, curY + 10, { width: BODY_W - 24 });
      curY += 36;

      // ── 분석 섹션들 ──
      const sections = _parseSections(analysisData);
      sections.forEach((section, idx) => {
        // 단계마다 무조건 새 페이지를 열면 앞 페이지 아래쪽이 통째로 비어 종이가 낭비된다.
        // 남은 공간이 부족할 때(헤더+최소 본문이 안 들어갈 때)만 페이지를 넘긴다.
        if (curY > 660) { doc.addPage(); curY = 20; }
        else if (idx > 0) { curY += 16; }
        curY = _drawSectionHeader(doc, `제${idx + 1}장`, section.title, curY, ML, BODY_W);
        curY += 8;

        // 본문은 공용 문서 엔진으로 — 표(점수 칸은 막대)·[지표] 스코어카드·[전형] 막대·목록이 다른 보고서와 같은 모양
        curY = _drawStructuredBody(doc, _latin(section.raw).replace(/<br\s*\/?>/gi, ' / '), null, ML, curY, BODY_W);
      });

      _drawFooters(doc, ML, PW, MR, brand);
      doc.end();
    } catch (err) { reject(err); }
  });
}

function _drawSectionHeader(doc, chapterLabel, title, y, ml, bw) {
  doc.roundedRect(ml, y, bw, 32, 4).fill(C.NAVY);
  doc.roundedRect(ml, y, 48, 32, 4).fill(C.ACCENT);
  doc.rect(ml + 40, y, 10, 32).fill(C.ACCENT);
  doc.fontSize(8).fillColor(C.WHITE).text(chapterLabel, ml + 8, y + 12);
  doc.fontSize(12).fillColor(C.WHITE).text(title, ml + 56, y + 10);
  return y + 40;
}

function _drawSubHeader(doc, title, ml, y, bw) {
  doc.roundedRect(ml, y, bw, 22, 3).fill(C.LIGHT);
  doc.rect(ml, y, 4, 22).fill(C.BLUE);
  doc.fontSize(10).fillColor(C.NAVY).text(title, ml + 10, y + 6);
  return y + 28;
}

function _drawScoreBars(doc, scores, ml, y, bw) {
  const barW = bw - 110;
  scores.forEach(({ label, score, max }) => {
    const pct = Math.min(score / max, 1);
    const color = scoreColor(score, max);
    doc.fontSize(8).fillColor(C.BLACK).text(label, ml, y + 3, { width: 100 });
    doc.roundedRect(ml + 108, y, barW, 14, 3).fill(C.LGRAY);
    if (pct > 0) doc.roundedRect(ml + 108, y, barW * pct, 14, 3).fill(color);
    doc.fontSize(7).fillColor(C.WHITE).text(`${score}/${max}`, ml + 108 + barW * pct - 30, y + 4);
    y += 22;
  });
  return y;
}

function _drawStrengthWeakness(doc, analysisData, ml, y, bw) {
  const hw = (bw - 6) / 2;
  const strengths = _extractList(analysisData, /강점|강화|유지/);
  const weaknesses = _extractList(analysisData, /보완|약점|개선|부족/).filter(t => !strengths.includes(t));
  const maxItems = Math.max(strengths.length, weaknesses.length, 1);
  const boxH = maxItems * 16 + 28;

  doc.roundedRect(ml, y, hw, boxH, 3).fill('#f0fdf4');
  doc.fontSize(8).fillColor(C.GREEN).text('◆ 핵심 강점', ml + 10, y + 8);
  strengths.slice(0, 4).forEach((s, i) => {
    doc.fontSize(7.5).fillColor(C.BLACK).text(`✓  ${s}`, ml + 10, y + 22 + i * 16, { width: hw - 16 });
  });

  doc.roundedRect(ml + hw + 6, y, hw, boxH, 3).fill('#fef2f2');
  doc.fontSize(8).fillColor(C.RED).text('◆ 핵심 약점', ml + hw + 16, y + 8);
  weaknesses.slice(0, 4).forEach((w, i) => {
    doc.fontSize(7.5).fillColor(C.BLACK).text(`✗  ${w}`, ml + hw + 16, y + 22 + i * 16, { width: hw - 16 });
  });

  return y + boxH + 6;
}

function _extractScores(data) {
  // ⚠ 예전에는 못 찾으면 5.5/6.5/7.0 같은 **가짜 기본 점수**를 돌려줬고, 그 숫자가 학부모에게
  //   나가는 PDF의 '종합 평가 점수'로 찍혔다. 이제 못 찾으면 null 이고 호출부가 그 절을 뺀다.
  //   또 '학업'이 든 첫 줄의 첫 숫자를 집던 규칙 때문에 합격사례 표의 '2.2등급대'가 점수로
  //   둔갑했다. 항목명을 정확히 보고, 숫자가 '점수 자리'일 때만 인정한다.
  //   (프론트 analysisMetrics.js 와 같은 규칙 — 화면과 PDF의 숫자가 갈리면 안 된다)
  if (!data) return null;
  try {
    // 원본 텍스트로 본다(JSON.stringify 하면 개행이 이스케이프돼 줄 단위 표 파싱이 깨진다).
    const text = typeof data === 'string'
      ? data
      : Object.values(data).filter(v => typeof v === 'string').join('\n');
    const clean = text.replace(/\*\*/g, '');
    const LABELS = [
      { re: /학업\s*역량/, label: '학업역량' },
      { re: /비교과(\s*활동)?/, label: '비교과' },
      { re: /진로\s*역량/, label: '진로역량' },
      { re: /세특(\s*질)?|세부능력/, label: '세특 질' },
      { re: /전공\s*적합(성)?/, label: '전공적합성' },
    ];
    const NOT_SCORE = /등급|백분위|경쟁률|%/;   // 성적·비율 줄은 역량 점수가 아니다
    const scoreFromLine = (line) => {
      if (/^\s*\[지표\]/.test(line)) return null;  // 5점 스코어카드 줄은 따로 그린다 — 10점 표만 종합 점수로
      // "8/10" 같은 명시적 점수가 있으면 평가 칸에 '등급' 이 적혀 있어도 점수 줄이다(학업역량 줄이 '1~2등급' 때문에 빠지던 문제)
      if (NOT_SCORE.test(line) && !/\b\d+(?:\.\d+)?\s*점?\s*\/\s*10\b/.test(line)) return null;
      // ① 배점·획득 표: | 학업 역량 | 10점 | 8.0점 |
      let m = line.match(/\|\s*([0-9]+(?:\.[0-9]+)?)\s*점?\s*\|\s*([0-9]+(?:\.[0-9]+)?)\s*점?\s*(?=\||$)/);
      if (m) { const max = parseFloat(m[1]), score = parseFloat(m[2]); if (max >= 5 && score >= 0 && score <= max) return { score, max }; }
      // ② 8.0 / 10 · 8점/10점
      m = line.match(/([0-9]+(?:\.[0-9]+)?)\s*점?\s*\/\s*([0-9]+(?:\.[0-9]+)?)\s*점?/);
      if (m) { const score = parseFloat(m[1]), max = parseFloat(m[2]); if (max >= 5 && score >= 0 && score <= max) return { score, max }; }
      // ③ 점수 칸 하나: | 학업역량 | 8.5 | 우수 |
      m = line.match(/\|\s*([0-9]+(?:\.[0-9]+)?)\s*점?\s*(?=\||$)/);
      if (m) { const score = parseFloat(m[1]); if (score >= 0 && score <= 10) return { score, max: 10 }; }
      return null;
    };
    const lines = clean.split('\n');
    const found = [];
    for (const w of LABELS) {
      for (const line of lines) {
        if (!w.re.test(line)) continue;
        const sc = scoreFromLine(line);
        if (sc) { found.push({ label: w.label, ...sc }); break; }
      }
    }
    return found.length >= 3 ? found : null;
  } catch { return null; }
}

function _extractStrategy(data) {
  if (!data) return '학생부종합 3장 + 논술 3장 병행, 정시 안전망 필수';
  const text = typeof data === 'string' ? data : JSON.stringify(data);
  const m = text.match(/전략[^\n]{5,80}/);
  return m ? m[0].replace(/[*_#"\\]/g, '').trim().slice(0, 80) : '학생부종합 + 논술 병행, 정시 안전망 필수';
}

// 소제목(불릿이 아닌 짧은 줄) 아래의 불릿만 그 절의 항목으로 본다.
// 예전에는 키워드를 한 번 만나면 글 끝까지 불릿을 주워, 강점과 약점 칸에 같은 문장이 실렸다.
function _extractList(data, kwRe) {
  if (!data) return [];
  const text = typeof data === 'string'
    ? data
    : Object.values(data).filter(v => typeof v === 'string').join('\n');
  const out = [];
  let capture = false;
  for (const raw of text.split(/\n/)) {
    const line = raw.replace(/[*_#"]/g, '').trim();
    if (!line) continue;
    const isBullet = /^[-•]/.test(line);
    const looksHeading = !isBullet && line.length <= 30;
    if (looksHeading && kwRe.test(line)) { capture = true; continue; }
    if (!capture) continue;
    if (isBullet) {
      const item = line.replace(/^[-•]\s*/, '').trim();
      if (item.length > 3 && item.length < 70 && !out.includes(item)) out.push(item);
      if (out.length >= 4) break;
      continue;
    }
    if (looksHeading || out.length) break;   // 다음 소제목이거나 불릿이 끊기면 그 절은 끝
  }
  return out;
}

function _parseSections(data) {
  if (!data || typeof data !== 'object') return [];
  const nameMap = {
    caseMatching:   '합격자 사례 매칭',
    academic:       '학업역량 심층 분석',
    activity:       '비교과 활동 분석',
    career:         '진로 역량 및 전공 적합성',
    strategy:       '수시 지원 전략',
    roadmap:        '3년 로드맵 및 실행 계획',
    recordFeedback: '세부능력 및 특기사항 개선안',
    dashboard:      '종합 평가 및 최종 권고사항',
    fullText:       '분석 전문',
  };
  return Object.entries(nameMap)
    .filter(([k]) => data[k] && typeof data[k] === 'string')
    .map(([k, title]) => ({ title, raw: data[k], items: _parseItems(data[k]) }));
}

function _parseItems(text) {
  const items = [];
  const lines = text.split(/\n|\\n/);
  let listBuf = [];
  const flush = () => { if (listBuf.length) { items.push({ type: 'list', items: [...listBuf] }); listBuf = []; } };

  for (const raw of lines) {
    const line = raw.replace(/[*_]/g, '').trim();
    if (!line) continue;
    if (/^#+\s/.test(raw)) {
      flush();
      items.push({ type: 'subheader', text: line.replace(/^#+\s*/, '') });
    } else if (/^[-•]\s/.test(raw) || /^\d+\.\s/.test(raw)) {
      const item = line.replace(/^[-•\d.]\s*/, '');
      if (item.length > 3 && item.length < 100) listBuf.push(item);
    } else {
      flush();
      if (line.length > 2) items.push({ type: 'text', text: line });
    }
  }
  flush();
  return items;
}

function _gradeLabel(score, max) {
  const pct = score / max;
  if (pct >= 0.8) return '상';
  if (pct >= 0.6) return '중하 (내신 극복 시 중상 가능)';
  return '하 (전략적 접근 필요)';
}

// ══════════════════════════════════════════════════════
// 생기부 로드맵 PDF — 커버 + 진행 현황 + 섹션별 체크리스트 + 로드맵 전문
// rm: getRoadmap() 결과 (student_name/school/grade/major 조인 포함, items 배열)
// ══════════════════════════════════════════════════════

const RM_SECTION_ORDER = ['과목별 설계', '타임라인', '남은 작업', '기타'];
const PAGE_BOTTOM = 790; // 푸터(822) 위 여백

const _rmDate = (v) => { try { return v ? new Date(v).toLocaleDateString('ko-KR') : ''; } catch { return ''; } };

// 페이지 하단(마진 안쪽)에 텍스트를 쓰면 pdfkit이 자동으로 새 페이지를 만들어 빈 장이 생긴다.
// 푸터를 쓰는 동안만 하단 마진을 0으로 내리고 lineBreak를 끈다.
function _drawFooters(doc, ml, pw, mr, brand = normalizeBrand()) {
  const totalPages = doc.bufferedPageRange().count;
  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(i);
    const ob = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.moveTo(ml, 822).lineTo(pw - mr, 822).strokeColor(C.BORDER).lineWidth(0.4).stroke();
    doc.fontSize(7).fillColor(C.GRAY).text(_brandFoot(brand), ml, 826, { lineBreak: false });
    doc.fontSize(7).fillColor(C.GRAY).text(`${i + 1} / ${totalPages}`, pw - mr - 30, 826, { lineBreak: false });
    doc.page.margins.bottom = ob;
  }
}

function _rmEnsure(doc, y, need) {
  if (y + need > PAGE_BOTTOM) { doc.addPage(); return 20; }
  return y;
}

// 마크다운 인라인 정리 — pdfkit엔 굵게/기울임 변형 폰트가 없어 기호만 걷어낸다
const _rmInline = (s) => String(s || '')
  .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1')
  .replace(/`([^`]+)`/g, '$1').replace(/__([^_]+)__/g, '$1');

function _rmCheckbox(doc, x, y, done) {
  if (done) {
    doc.roundedRect(x, y, 11, 11, 2.5).fill(C.GREEN);
    doc.moveTo(x + 2.5, y + 5.5).lineTo(x + 4.5, y + 8).lineTo(x + 8.5, y + 3)
      .strokeColor(C.WHITE).lineWidth(1.4).stroke();
  } else {
    doc.roundedRect(x, y, 11, 11, 2.5).strokeColor(C.GRAY).lineWidth(1).stroke();
  }
}

// 로드맵 본문(마크다운) → 블록 구조로 파싱 (PDF·DOCX 공용)
// 블록: {type:'h',level,text} | {type:'p',text} | {type:'li',marker,text} | {type:'table',rows} | {type:'hr'} | {type:'gap'}
export function parseRoadmapMarkdown(md) {
  const blocks = [];
  let table = null;
  const flushTable = () => { if (table && table.length) blocks.push({ type: 'table', rows: table }); table = null; };
  for (const raw of String(md || '').split('\n')) {
    const trimmed = raw.trim();
    if (/^\|/.test(trimmed)) {
      if (/^\|[\s:|-]+\|$/.test(trimmed)) continue; // |---|---| 구분선
      const cells = trimmed.replace(/^\||\|$/g, '').split('|').map(c => _rmInline(c.trim()));
      (table ||= []).push(cells);
      continue;
    }
    flushTable();
    if (!trimmed) { blocks.push({ type: 'gap' }); continue; }
    if (/^-{3,}$/.test(trimmed)) { blocks.push({ type: 'hr' }); continue; }
    const h = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (h) { blocks.push({ type: 'h', level: h[1].length, text: _rmInline(h[2]) }); continue; }
    const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bullet) { blocks.push({ type: 'li', marker: '·', text: _rmInline(bullet[1]) }); continue; }
    const num = trimmed.match(/^(\d+\.)\s+(.*)$/);
    if (num) { blocks.push({ type: 'li', marker: num[1], text: _rmInline(num[2]) }); continue; }
    blocks.push({ type: 'p', text: _rmInline(trimmed) });
  }
  flushTable();
  return blocks;
}

// 마크다운 표 → 실제 표 (열 너비 비례 배분, 헤더 배경, 셀 줄바꿈, 페이지 넘김 시 헤더 반복)
// "7/10"·"4/5"·"65%" 꼴 점수 칸 — 표에서 막대로 그린다(생기부 분석 '5개 영역 평가'·'합격 가능성', 화면·Word 와 같은 규칙)
function _parseScore(text) {
  const t = String(text || '').trim().replace(/\*\*/g, '');
  let m = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(5|10|100)\s*(?:점)?$/);
  if (m) return { value: Number(m[1]), max: Number(m[2]), label: `${m[1]}/${m[2]}` };
  m = t.match(/^(\d+(?:\.\d+)?)\s*%$/);
  if (m) return { value: Number(m[1]), max: 100, label: `${m[1]}%` };
  return null;
}
const _scoreColor = (r) => (r >= 0.7 ? '#14b8a6' : r >= 0.4 ? '#f59e0b' : '#ef4444');
function _drawScoreBar(doc, sc, x, y, w, h) {
  const ratio = Math.max(0, Math.min(1, sc.value / sc.max));
  const barW = Math.max(30, w - 34);
  doc.roundedRect(x, y + (h - 6) / 2, barW, 6, 3).fill(C.LGRAY);
  doc.roundedRect(x, y + (h - 6) / 2, Math.max(2, barW * ratio), 6, 3).fill(_scoreColor(ratio));
  doc.fontSize(6.5).fillColor(_scoreColor(ratio)).text(sc.label, x + barW + 3, y + (h - 7) / 2, { lineBreak: false });
}

function _rmDrawTable(doc, rows, ml, y, bw) {
  if (!rows.length) return y;
  const cols = Math.max(...rows.map(r => r.length));
  const norm = rows.map(r => Array.from({ length: cols }, (_, i) => r[i] || ''));
  const FS = 7.5, PADX = 5, PADY = 3.5;
  const scoreCols = new Set();
  norm.slice(1).forEach(r => r.forEach((c, i) => { if (_parseScore(c)) scoreCols.add(i); }));

  doc.fontSize(FS);
  const natural = Array.from({ length: cols }, (_, i) =>
    scoreCols.has(i) ? 92 : Math.min(Math.max(...norm.map(r => doc.widthOfString(r[i] || ' ')), 18) + PADX * 2, bw * 0.6));
  const natSum = natural.reduce((a, b) => a + b, 0);
  const colW = natural.map(w => Math.max(30, (w / natSum) * bw));
  const wSum = colW.reduce((a, b) => a + b, 0);
  for (let i = 0; i < cols; i++) colW[i] = colW[i] * bw / wSum;

  const rowH = (r) => {
    doc.fontSize(FS);
    return Math.max(...r.map((c, i) => doc.heightOfString(c || ' ', { width: colW[i] - PADX * 2 }))) + PADY * 2;
  };
  const drawRow = (r, yy, header) => {
    const h = rowH(r);
    if (header) doc.rect(ml, yy, bw, h).fill(C.LIGHT);
    let x = ml;
    doc.fontSize(FS);
    r.forEach((c, i) => {
      const sc = !header && scoreCols.has(i) ? _parseScore(c) : null;
      if (sc) _drawScoreBar(doc, sc, x + PADX, yy, colW[i] - PADX * 2, h);
      else doc.fontSize(FS).fillColor(header ? C.NAVY : '#374151').text(c || '', x + PADX, yy + PADY, { width: colW[i] - PADX * 2 });
      x += colW[i];
    });
    doc.lineWidth(0.4).strokeColor(C.BORDER);
    x = ml;
    for (let i = 0; i <= cols; i++) { doc.moveTo(x, yy).lineTo(x, yy + h).stroke(); x += colW[i] || 0; }
    doc.moveTo(ml, yy).lineTo(ml + bw, yy).stroke();
    doc.moveTo(ml, yy + h).lineTo(ml + bw, yy + h).stroke();
    return yy + h;
  };

  const [head, ...body] = norm;
  y = _rmEnsure(doc, y, rowH(head) + (body.length ? rowH(body[0]) : 0) + 4);
  y = drawRow(head, y, true);
  for (const r of body) {
    if (y + rowH(r) > PAGE_BOTTOM) { doc.addPage(); y = 20; y = drawRow(head, y, true); }
    y = drawRow(r, y, false);
  }
  return y + 6;
}

// 로드맵 본문(마크다운) 조판
function _rmDrawMarkdown(doc, md, ml, y, bw) {
  for (const b of parseRoadmapMarkdown(md)) {
    if (b.type === 'gap') { y += 4; continue; }
    if (b.type === 'hr') {
      y = _rmEnsure(doc, y, 10);
      doc.moveTo(ml, y + 3).lineTo(ml + bw, y + 3).strokeColor(C.BORDER).lineWidth(0.5).stroke();
      y += 10; continue;
    }
    if (b.type === 'h') {
      const size = b.level === 1 ? 13 : b.level === 2 ? 11 : 9.5;
      const th = doc.fontSize(size).heightOfString(b.text, { width: bw });
      y = _rmEnsure(doc, y, th + 14);
      y += b.level <= 2 ? 8 : 5;
      doc.fontSize(size).fillColor(b.level === 1 ? C.NAVY : C.BLUE).text(b.text, ml, y, { width: bw });
      y += th + 4;
      if (b.level <= 2) { doc.moveTo(ml, y).lineTo(ml + bw, y).strokeColor(b.level === 1 ? C.ACCENT : C.BORDER).lineWidth(0.6).stroke(); y += 5; }
      continue;
    }
    if (b.type === 'table') { y = _rmDrawTable(doc, b.rows, ml, y, bw); continue; }
    if (b.type === 'li') {
      const th = doc.fontSize(8.5).heightOfString(b.text, { width: bw - 16 });
      y = _rmEnsure(doc, y, th + 4);
      doc.fontSize(8.5).fillColor(C.BLACK).text(b.marker, ml + 4, y);
      doc.fontSize(8.5).fillColor(C.BLACK).text(b.text, ml + 16, y, { width: bw - 16 });
      y += th + 3; continue;
    }
    const th = doc.fontSize(8.5).heightOfString(b.text, { width: bw });
    y = _rmEnsure(doc, y, th + 4);
    doc.fontSize(8.5).fillColor(C.BLACK).text(b.text, ml, y, { width: bw });
    y += th + 4;
  }
  return y;
}

function generateRoadmapPDF(rm, brandIn) {
  return new Promise((resolve, reject) => {
    try {
      const brand = normalizeBrand(brandIn);
      const doc = new PDFDocument({ size: 'A4', margins: { top: 20, bottom: 20, left: 20, right: 20 }, bufferPages: true });
      const fontPath = findKoreanFont();
      if (fontPath) { doc.registerFont('Korean', fontPath); doc.font('Korean'); }
      const chunks = [];
      doc.on('data', c => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const PW = doc.page.width;
      const ML = 20, MR = 20, BODY_W = PW - ML - MR;
      const items = rm.items || [];
      const doneCount = items.filter(i => i.done).length;
      const progress = items.length ? Math.round((doneCount / items.length) * 100) : 0;

      // ── 커버 헤더 ──
      doc.rect(0, 0, PW, 168).fill(C.NAVY);
      doc.rect(0, 0, 8, 168).fill(C.BLUE);
      doc.fontSize(8).fillColor(C.ACCENT).text(_brandLine(brand, '생기부 로드맵'), ML + 8, 18);
      _drawLogo(doc, brand, PW, MR, 56);
      doc.fontSize(18).fillColor(C.WHITE).text(rm.title || '생기부 로드맵', ML + 8, 38, { width: BODY_W - 16 });
      const chips = [
        `학생: ${rm.student_name || '-'}`,
        `학교: ${rm.student_school || '-'}`,
        `학년: ${rm.student_grade || '-'}`,
        `희망 진로: ${rm.student_major || '-'}`,
      ];
      let chipX = ML + 8;
      chips.forEach(chip => {
        const tw = doc.fontSize(7).widthOfString(chip) + 14;
        doc.roundedRect(chipX, 96, tw, 18, 3).fill('#1e3a6e');
        doc.fontSize(7).fillColor(C.WHITE).text(chip, chipX + 7, 102);
        chipX += tw + 6;
      });
      const dateStr = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
      doc.fontSize(7).fillColor('#93c5fd').text(`출력일: ${dateStr}${rm.created_at ? `   ·   작성일: ${_rmDate(rm.created_at)}` : ''}`, ML + 8, 126);
      // 진행률 바
      const barW = BODY_W - 120;
      doc.roundedRect(ML + 8, 140, barW, 9, 4).fill('#1e3a6e');
      if (progress > 0) doc.roundedRect(ML + 8, 140, Math.max(barW * progress / 100, 9), 9, 4).fill(progress === 100 ? C.GREEN : C.ACCENT);
      doc.fontSize(8).fillColor(C.WHITE).text(`달성 ${doneCount}/${items.length} · ${progress}%`, ML + 8 + barW + 8, 140);

      let y = 180;

      // ── 요지 ──
      if (rm.summary) {
        const sh = doc.fontSize(8.5).heightOfString(rm.summary, { width: BODY_W - 24 }) + 16;
        y = _rmEnsure(doc, y, sh + 4);
        doc.roundedRect(ML, y, BODY_W, sh, 3).fill('#f8fafc');
        doc.rect(ML, y, 3, sh).fill(C.BLUE);
        doc.fontSize(8.5).fillColor('#374151').text(rm.summary, ML + 12, y + 8, { width: BODY_W - 24 });
        y += sh + 10;
      }

      // ── 섹션별 체크리스트 ──
      const bySection = {};
      for (const it of items) (bySection[it.section || '기타'] ||= []).push(it);
      const sections = Object.keys(bySection).sort(
        (a, b) => (RM_SECTION_ORDER.indexOf(a) + 1 || 99) - (RM_SECTION_ORDER.indexOf(b) + 1 || 99));

      sections.forEach((sec, idx) => {
        y = _rmEnsure(doc, y, 80);
        if (idx > 0) y += 6;
        const secItems = bySection[sec];
        const secDone = secItems.filter(i => i.done).length;
        y = _drawSectionHeader(doc, `${secDone}/${secItems.length}`, sec, y, ML, BODY_W);
        y += 4;

        for (const it of secItems) {
          const meta = [it.subject, it.period, it.priority].filter(Boolean).join(' · ');
          const titleH = doc.fontSize(9).heightOfString(it.title || '', { width: BODY_W - 26 });
          const detailH = it.detail ? doc.fontSize(7.5).heightOfString(it.detail, { width: BODY_W - 26 }) + 3 : 0;
          const noteH = it.note ? doc.fontSize(7.5).heightOfString(`학생 메모: ${it.note}`, { width: BODY_W - 26 }) + 3 : 0;
          const metaH = meta || it.done ? 11 : 0;
          const blockH = titleH + metaH + detailH + noteH + 10;
          y = _rmEnsure(doc, y, blockH);

          _rmCheckbox(doc, ML + 2, y + 1, !!it.done);
          doc.fontSize(9).fillColor(it.done ? C.GRAY : C.BLACK).text(it.title || '', ML + 26, y, { width: BODY_W - 26, strike: !!it.done });
          let yy = y + titleH + 2;
          if (meta || it.done) {
            const parts = [];
            if (meta) parts.push(meta);
            if (it.done && it.done_at) parts.push(`✓ ${_rmDate(it.done_at)} 달성`);
            else if (it.done) parts.push('달성');
            doc.fontSize(7).fillColor(it.done ? C.GREEN : C.BLUE).text(parts.join('    '), ML + 26, yy);
            yy += 11;
          }
          if (it.detail) {
            doc.fontSize(7.5).fillColor('#4b5563').text(it.detail, ML + 26, yy, { width: BODY_W - 26 });
            yy += detailH;
          }
          if (it.note) {
            doc.fontSize(7.5).fillColor('#92400e').text(`학생 메모: ${it.note}`, ML + 26, yy, { width: BODY_W - 26 });
            yy += noteH;
          }
          y = yy + 6;
          doc.moveTo(ML + 26, y - 3).lineTo(ML + BODY_W, y - 3).strokeColor(C.LGRAY).lineWidth(0.4).stroke();
        }
        y += 4;
      });

      // ── 로드맵 전문 ──
      if (rm.body) {
        doc.addPage(); y = 20;
        y = _drawSectionHeader(doc, '전문', '로드맵 전문 (컨설팅 보고서)', y, ML, BODY_W);
        y += 6;
        y = _drawStructuredBody(doc, _latin(rm.body), null, ML, y, BODY_W);
      }

      _drawFooters(doc, ML, PW, MR, brand);
      doc.end();
    } catch (err) { reject(err); }
  });
}

// ── 학교 입시 해설 보고서의 수치 블록(schoolReportData.buildReportData) 그리기 ──
// 화면(SchoolReport.jsx ReportVisual)·Word(docxService)·나만의 패파와 같은 색·같은 순서: 학교 카드 → 국·영·수 학년별 A~E 분포 막대.
const BAND = { a: '#14b8a6', b: '#3b82f6', c: '#8b5cf6', d: '#f59e0b', e: '#ef4444' };
const SCHOOL_COLORS = ['#4f46e5', '#0d9488', '#d97706', '#e11d48'];
const _n = (v, unit = '') => (v === null || v === undefined ? '—' : `${Number(v).toLocaleString('ko-KR')}${unit}`);
// 나눔고딕에 로마숫자(Ⅰ·Ⅱ…) 글리프가 없다 → 라틴 문자로
const ROMAN = { 'Ⅰ': 'I', 'Ⅱ': 'II', 'Ⅲ': 'III', 'Ⅳ': 'IV', 'Ⅴ': 'V', 'Ⅵ': 'VI', 'Ⅶ': 'VII', 'Ⅷ': 'VIII', 'Ⅸ': 'IX', 'Ⅹ': 'X' };
const _latin = (t) => String(t || '').replace(/[Ⅰ-Ⅹ]/g, (c) => ROMAN[c] || c);
const _short = (name) => String(name || '').replace(/(고등|중)학교$/, '');

function _drawReportData(doc, data, ml, y, bw) {
  const schools = data?.schools || [];
  if (!schools.length) return y;
  const isHigh = schools.every((s) => s.level === '고등학교');
  const gradeLabel = (g) => `${isHigh ? '고' : '중'}${g}`;

  // ① 학교 카드 — 비교면 나란히
  const cardW = (bw - 8 * (schools.length - 1)) / schools.length;
  const cardH = 92;
  y = _rmEnsure(doc, y, cardH + 12);
  schools.forEach((s, i) => {
    const x = ml + i * (cardW + 8);
    const color = schools.length > 1 ? SCHOOL_COLORS[i % SCHOOL_COLORS.length] : C.NAVY;
    doc.roundedRect(x, y, cardW, cardH, 6).fill(C.LGRAY);
    doc.rect(x, y, 4, cardH).fill(color);
    doc.fontSize(11).fillColor(C.BLACK).text(s.name, x + 12, y + 9, { width: cardW - 20, lineBreak: false });
    doc.fontSize(7).fillColor(C.GRAY).text(s.chips.join(' · '), x + 12, y + 25, { width: cardW - 20, lineBreak: false });
    const st = s.stats;
    const cells = [
      ['재적', _n(st.total, '명'), `${_n(st.g1)}·${_n(st.g2)}·${_n(st.g3)}`],
      ...(isHigh ? [['1등급 자리', _n(st.seats, '개'), '1학년×10%']] : [['개설 과목', _n(s.subjects, '개'), `3단계 ${_n(s.threeStep)}개`]]),
      ['학급', _n(st.classes, '개'), 'EDSS'],
      ['교원', _n(st.teachers, '명'), st.students ? `학생 ${_n(st.students)}명` : ''],
    ];
    const cw = (cardW - 24) / cells.length;
    cells.forEach(([label, val, hint], j) => {
      const cx = x + 12 + j * cw;
      doc.fontSize(6.5).fillColor(C.GRAY).text(label, cx, y + 42, { width: cw, lineBreak: false });
      doc.fontSize(12).fillColor(color).text(val, cx, y + 52, { width: cw, lineBreak: false });
      doc.fontSize(6.5).fillColor(C.GRAY).text(hint, cx, y + 70, { width: cw, lineBreak: false });
    });
  });
  y += cardH + 10;

  // ② 국·영·수 학년별 A~E 분포 — 학년 → 과목 → (학교별) 막대
  const grades = [1, 2, 3].filter((g) => schools.some((s) => s.core?.[g]));
  if (!grades.length) return y;
  const labelW = 40;
  const meanW = schools.length > 1 ? 120 : 96;
  const barW = bw - labelW - meanW - 8;
  const rowH = 13, gap = 3;
  // 범례
  y = _rmEnsure(doc, y, 22);
  doc.fontSize(9).fillColor(C.BLACK).text(`국어·영어·수학 성취도 분포${data.year ? ` (${data.year})` : ''}`, ml, y);
  let lx = ml + bw - 5 * 34;
  for (const k of ['a', 'b', 'c', 'd', 'e']) { doc.rect(lx, y + 2, 7, 7).fill(BAND[k]); doc.fontSize(6.5).fillColor(C.GRAY).text(k.toUpperCase(), lx + 9, y + 1); lx += 34; }
  y += 16;
  for (const g of grades) {
    const fams = ['국어', '영어', '수학'].filter((f) => schools.some((s) => s.core?.[g]?.[f]));
    const need = 14 + fams.length * (schools.length * (rowH + gap) + 6);
    y = _rmEnsure(doc, y, need);
    doc.fontSize(8).fillColor(C.NAVY).text(`${gradeLabel(g)}`, ml, y);
    doc.moveTo(ml + 22, y + 5).lineTo(ml + bw, y + 5).strokeColor(C.BORDER).lineWidth(0.5).stroke();
    y += 12;
    for (const f of fams) {
      schools.forEach((s, i) => {
        const b = s.core?.[g]?.[f];
        const color = schools.length > 1 ? SCHOOL_COLORS[i % SCHOOL_COLORS.length] : C.GRAY;
        if (i === 0) doc.fontSize(7.5).fillColor(C.BLACK).text(f, ml, y + 2, { width: labelW, lineBreak: false });
        const who = schools.length > 1 ? `${_short(s.name)} · ` : '';
        if (!b) { doc.fontSize(6.5).fillColor(color).text(`${who}공시 없음`, ml + labelW, y + 3); y += rowH + gap; return; }
        let x = ml + labelW;
        for (const k of ['a', 'b', 'c', 'd', 'e']) {
          const w = Math.max(0, (Number(b[k]) || 0) / 100 * barW);
          if (w > 0) { doc.rect(x, y, w, rowH).fill(BAND[k]); if (w > 16) doc.fontSize(6).fillColor(C.WHITE).text(`${Math.round(b[k])}`, x + 2, y + 3.5, { width: w - 2, lineBreak: false }); x += w; }
        }
        doc.fontSize(6.5).fillColor(color).text(`${who}${_latin(b.subject.replace(/\s*\[.*\]$/, ''))} · 평균 ${_n(b.mean)}`, ml + labelW + barW + 4, y + 3.5, { width: meanW + 4, lineBreak: false });
        y += rowH + gap;
      });
      y += 3;
    }
    y += 2;
  }
  doc.fontSize(6.5).fillColor(C.GRAY).text('막대 = A~E 성취도 비율(%, 절대평가 90/80/70/60점 기준). 같은 학년은 뒤 학기 값. 종합고는 전체계열→일반계 순.', ml, y, { width: bw });
  y += 14;

  // ③ 학년별 추이 히트맵 — 과목(×학교) × 학년, 칸 = A%·평균, 바탕색 농도 = A 비율(상위권 두께)
  const trendRows = [];
  for (const f of ['국어', '영어', '수학']) schools.forEach((s, i) => { if (grades.some((g) => s.core?.[g]?.[f])) trendRows.push({ f, s, i }); });
  if (trendRows.length) {
    const rowH = 16, lw = schools.length > 1 ? 88 : 44, cw = (bw - lw) / grades.length;
    y = _rmEnsure(doc, y, 14 + rowH * (trendRows.length + 1) + 10);
    doc.fontSize(9).fillColor(C.BLACK).text('학년별 추이 — A 비율(상위권 두께)과 평균', ml, y); y += 13;
    grades.forEach((g, j) => { doc.rect(ml + lw + j * cw, y, cw - 2, rowH).fill(C.LGRAY); doc.fontSize(7.5).fillColor(C.NAVY).text(gradeLabel(g), ml + lw + j * cw, y + 4, { width: cw - 2, align: 'center' }); });
    y += rowH;
    trendRows.forEach(({ f, s, i }) => {
      const color = schools.length > 1 ? SCHOOL_COLORS[i % SCHOOL_COLORS.length] : C.BLACK;
      doc.fontSize(7.5).fillColor(color).text(schools.length > 1 ? `${f} · ${_short(s.name)}` : f, ml, y + 4, { width: lw - 4, lineBreak: false });
      grades.forEach((g, j) => {
        const b = s.core?.[g]?.[f]; const x = ml + lw + j * cw;
        if (!b) { doc.rect(x, y, cw - 2, rowH).fill('#fafafa'); doc.fontSize(6.5).fillColor(C.GRAY).text('—', x, y + 4, { width: cw - 2, align: 'center' }); return; }
        const t = Math.min(1, (Number(b.a) || 0) / 40); // A 40% 이상이면 가장 진하게
        doc.rect(x, y, cw - 2, rowH).fillOpacity(0.12 + 0.6 * t).fill(BAND.a).fillOpacity(1);
        doc.fontSize(7).fillColor(C.BLACK).text(`A ${_n(b.a)}%  ·  평균 ${_n(b.mean)}${b.e === null || b.e === undefined ? '' : `  ·  E ${_n(b.e)}%`}`, x, y + 4.5, { width: cw - 2, align: 'center', lineBreak: false });
      });
      y += rowH;
    });
    y += 8;
  }
  return y;
}

// ── 본문의 구조 서식([지표]·[전형]·유리/불리 글머리표) 그리기 ──
function _dot(doc, x, y, r, on, color) { doc.circle(x, y, r).lineWidth(0.6); if (on) doc.fill(color); else doc.strokeColor(color).fillColor(C.WHITE).fillAndStroke(); }
function _drawScorecard(doc, indicators, schools, ml, y, bw) {
  if (!indicators.length) return y;
  const many = schools.length > 1;
  const names = many ? schools.map((s) => _short(s.name)) : [null];
  const rowH = many ? 18 + 8 : 18;
  const labelW = 86, groupW = many ? Math.min(96, (bw - labelW - 120) / names.length) : 72;
  y = _rmEnsure(doc, y, rowH * indicators.length + 24);
  doc.roundedRect(ml, y, bw, rowH * indicators.length + 16, 6).fill(C.LGRAY);
  // 열 머리(비교면 학교 이름)
  let yy = y + 8;
  if (many) { names.forEach((n, i) => doc.fontSize(7).fillColor(SCHOOL_COLORS[i % SCHOOL_COLORS.length]).text(n, ml + labelW + i * groupW, yy, { width: groupW, lineBreak: false })); yy += 10; }
  for (const ind of indicators) {
    doc.fontSize(8).fillColor(C.BLACK).text(ind.label, ml + 8, yy + 3, { width: labelW - 10, lineBreak: false });
    names.forEach((n, i) => {
      const sc = many ? ind.scores.find((x) => x.who && (n.includes(x.who) || x.who.includes(n))) || ind.scores[i] : ind.scores[0];
      const color = many ? SCHOOL_COLORS[i % SCHOOL_COLORS.length] : C.BLUE;
      const x0 = ml + labelW + i * groupW;
      for (let d = 0; d < 5; d++) _dot(doc, x0 + 5 + d * 11, yy + 8, 3.6, sc && d < Math.round(sc.score), color);
      if (sc) doc.fontSize(6.5).fillColor(color).text(`${sc.score}/5`, x0 + 60, yy + 5, { lineBreak: false });
    });
    const nx = ml + labelW + names.length * groupW + 4;
    doc.fontSize(6.8).fillColor(C.GRAY).text(ind.note, nx, yy + 4, { width: ml + bw - nx - 8, height: rowH - 4, ellipsis: true, lineBreak: true });
    yy += rowH;
  }
  return y + rowH * indicators.length + 24;
}
function _drawTracks(doc, tracks, schools, ml, y, bw) {
  if (!tracks.length) return y;
  const many = schools.length > 1;
  const rowH = 14;
  const perRow = Math.min(4, Math.max(...tracks.map((t) => t.scores.length), 1)); // 학생부교과 · 학생부종합 · (논술) · 정시
  const nameW = many ? 56 : 0, labelW = perRow >= 4 ? 50 : 56, gap = perRow >= 4 ? 26 : 30;
  const barW = Math.floor((bw - nameW - perRow * (labelW + gap)) / perRow);
  y = _rmEnsure(doc, y, tracks.length * (rowH + 4) + 14);
  doc.fontSize(8.5).fillColor(C.BLACK).text('전형별 적합도', ml, y); y += 12;
  for (const t of tracks) {
    const i = many ? Math.max(0, schools.findIndex((s) => t.who && (_short(s.name).includes(t.who) || t.who.includes(_short(s.name))))) : 0;
    const color = many ? SCHOOL_COLORS[i % SCHOOL_COLORS.length] : C.BLUE;
    if (many) doc.fontSize(7.5).fillColor(color).text(t.who || _short(schools[i]?.name), ml, y + 3, { width: nameW - 4, lineBreak: false });
    t.scores.slice(0, perRow).forEach((sc, k) => {
      const x = ml + nameW + k * (labelW + barW + gap);
      doc.fontSize(7).fillColor(C.BLACK).text(sc.who || '', x, y + 3, { width: labelW - 2, lineBreak: false });
      doc.roundedRect(x + labelW, y + 2, barW, rowH - 4, 3).fill(C.LGRAY);
      const w = Math.max(2, barW * (sc.score / 5));
      doc.roundedRect(x + labelW, y + 2, w, rowH - 4, 3).fill(color);
      doc.fontSize(6.5).fillColor(C.GRAY).text(`${sc.score}/5`, x + labelW + barW + 3, y + 3, { lineBreak: false });
    });
    y += rowH + 4;
  }
  return y + 6;
}
function _drawWhoTable(doc, items, kind, ml, y, bw) {
  if (!items.length) return y;
  const good = kind === 'fav';
  const accent = good ? '#0f9d7a' : '#dc2626', tint = good ? '#ecfdf5' : '#fef2f2';
  const whoW = 150;
  for (const it of items) {
    const th = Math.max(doc.fontSize(8).heightOfString(it.who, { width: whoW - 16 }), doc.fontSize(8).heightOfString(it.why || '', { width: bw - whoW - 16 })) + 8;
    y = _rmEnsure(doc, y, th + 3);
    doc.rect(ml, y, bw, th).fill(tint);
    doc.rect(ml, y, 3, th).fill(accent);
    doc.fontSize(8).fillColor(accent).text(it.who, ml + 10, y + 4, { width: whoW - 16 });
    doc.fontSize(8).fillColor(C.BLACK).text(it.why || '', ml + whoW, y + 4, { width: bw - whoW - 8 });
    y += th + 3;
  }
  return y + 4;
}

// 본문 전체 — 섹션마다 헤딩을 그리고, 구조 서식이 있는 섹션은 차트·표로, 나머지 줄은 마크다운 그대로
function _drawStructuredBody(doc, md, data, ml, y, bw) {
  const rep = parseReport(md);
  const schools = data?.schools || [];
  for (const sec of rep.sections) {
    const isFav = /유리/.test(sec.title) && !/불리/.test(sec.title), isUnfav = /불리/.test(sec.title);
    // 표로 그린 글머리표(유리/불리)와 [지표]·[전형] 줄은 본문에서 뺀다
    const prose = stripStructured(sec.lines.filter((l) => !((isFav || isUnfav) && /^\s*[-*•]\s+/.test(l))).join('\n'));
    if (sec.title) { y = _rmEnsure(doc, y, 90); y = _rmDrawMarkdown(doc, `${'#'.repeat(sec.level)} ${sec.title}`, ml, y, bw); } // 제목만 남고 페이지가 넘어가지 않게
    const inds = rep.indicators.filter((x) => x.section === sec.title);
    const trs = rep.tracks.filter((x) => x.section === sec.title);
    if (isFav || isUnfav) { y = _drawWhoTable(doc, isFav ? rep.favorable : rep.unfavorable, isFav ? 'fav' : 'unfav', ml, y, bw); y = _rmDrawMarkdown(doc, prose, ml, y, bw); continue; }
    if (trs.length && !inds.length) { y = _drawTracks(doc, trs, schools, ml, y, bw); y = _rmDrawMarkdown(doc, prose, ml, y, bw); continue; }
    // 지표(스코어카드)가 있는 섹션: 요약 문장 → 스코어카드 → 전형 막대 → 나머지(표 등)
    const firstTable = prose.search(/^\s*\|/m);
    const lead = inds.length && firstTable > 0 ? prose.slice(0, firstTable) : prose;
    const rest = inds.length && firstTable > 0 ? prose.slice(firstTable) : '';
    y = _rmDrawMarkdown(doc, lead, ml, y, bw);
    if (inds.length) y = _drawScorecard(doc, inds, schools, ml, y, bw);
    if (trs.length) y = _drawTracks(doc, trs, schools, ml, y, bw);
    if (rest) y = _rmDrawMarkdown(doc, rest, ml, y, bw);
  }
  return y;
}

// 마크다운 보고서 → PDF (고교·중학 공시정보 '입시 해설 보고서' 등 본문이 마크다운 하나인 문서 공용)
//   { title, subtitle, chips: ['학교: …', …], markdown }
function generateMarkdownPDF({ title, subtitle, chips = [], markdown, data = null, brand: brandIn = null, sourceLine = null }) {
  return new Promise((resolve, reject) => {
    try {
      const brand = normalizeBrand(brandIn);
      const doc = new PDFDocument({ size: 'A4', margins: { top: 20, bottom: 20, left: 20, right: 20 }, bufferPages: true });
      const fontPath = findKoreanFont();
      if (fontPath) { doc.registerFont('Korean', fontPath); doc.font('Korean'); }
      const chunks = [];
      doc.on('data', c => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      const PW = doc.page.width;
      const ML = 20, MR = 20, BODY_W = PW - ML - MR;

      // 커버 헤더(로드맵 PDF 와 같은 톤)
      doc.rect(0, 0, PW, 120).fill(C.NAVY);
      doc.rect(0, 0, 8, 120).fill(C.BLUE);
      doc.fontSize(8).fillColor(C.ACCENT).text(subtitle || _brandLine(brand, '고교·중학 공시정보 해설'), ML + 8, 18);
      _drawLogo(doc, brand, PW, MR, 48);
      doc.fontSize(16).fillColor(C.WHITE).text(title || '학교 입시 해설 보고서', ML + 8, 34, { width: BODY_W - 16 });
      let chipX = ML + 8;
      chips.filter(Boolean).forEach(chip => {
        const tw = doc.fontSize(7).widthOfString(chip) + 14;
        if (chipX + tw > PW - MR) return;
        doc.roundedRect(chipX, 88, tw, 18, 3).fill('#1e3a6e');
        doc.fontSize(7).fillColor(C.WHITE).text(chip, chipX + 7, 94);
        chipX += tw + 6;
      });
      doc.fontSize(7).fillColor('#94a3b8').text(`작성 ${new Date().toLocaleDateString('ko-KR')} · 자료: ${sourceLine || '학교알리미 교과별 학업성취(절대평가 A~E 비율)·학년별 재적·EDSS'}`, ML + 8, 108, { lineBreak: false });

      let y = 136;
      if (data) y = _drawReportData(doc, data, ML, y, BODY_W);
      // 나눔고딕에 로마숫자 글리프가 없어 '수학Ⅰ' 이 빈칸으로 찍힌다 → 라틴 문자로. AI 가 표 칸에 넣는 <br> 은 ' / ' 로.
      const md = _latin(markdown).replace(/<br\s*\/?>/gi, ' / ');
      y = _drawStructuredBody(doc, md, data, ML, y, BODY_W);
      _drawFooters(doc, ML, PW, MR, brand);
      doc.end();
    } catch (err) { reject(err); }
  });
}

export { generateAnalysisPDF, generateRoadmapPDF, generateMarkdownPDF };