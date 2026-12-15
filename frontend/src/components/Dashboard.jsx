
const ACTIONS = [
  { key: 'form', icon: '✨', label: '새 분석', desc: '생기부 종합 분석 시작', color: '#5b86d6', bg: 'rgba(91,134,214,0.16)' },
  { key: 'assessment', icon: '📝', label: '수행평가 도우미', desc: '작성·첨삭·문서화', color: '#9070d8', bg: 'rgba(144,112,216,0.16)' },
  { key: 'chat', icon: '💬', label: '입시 상담', desc: '학생 자료 불러와 맞춤 상담', color: '#46a571', bg: 'rgba(70,165,113,0.16)' },
  { key: 'admissions', icon: '🎓', label: '대학 입결 조회', desc: '정시·수시·논술 입결', color: '#e0993f', bg: 'rgba(224,153,63,0.16)' },
  { key: 'univinfo', icon: '🏫', label: '대학별 입시정보', desc: '전형방법·평가기준·장애인전형', color: '#3f9ee0', bg: 'rgba(63,158,224,0.16)' },
  { key: 'schoolinfo', icon: '🏫', label: '고교·중학 공시정보', desc: '전국 학교 성취도·1등급 자리·비교', color: '#2dd4bf', bg: 'rgba(45,212,191,0.14)' },
  { key: 'ipgyeol', icon: '📈', label: '입결 콘솔', desc: 'AI 검색·다개년 추이·배치 판정', color: '#3f6fe0', bg: 'rgba(63,111,224,0.16)' },
  { key: 'ratio', icon: '⏱️', label: '실시간 경쟁률', desc: '마감 남은 시간·전형별 현황·흐름', color: '#e05b7a', bg: 'rgba(224,91,122,0.16)' },
  { key: 'suharchive', icon: '🗂️', label: '수행평가 아카이브', desc: '자료 분석·분류 보관·재활용 배정', color: '#c46ad6', bg: 'rgba(196,106,214,0.16)' },
  { key: 'interview', icon: '🎤', label: '면접 전략', desc: '대학별 문항·예시 답안·평가표 매핑', color: '#d6a24a', bg: 'rgba(214,162,74,0.16)' },
  { key: 'jeongsi', icon: '🎯', label: '정시 가이드', desc: '실채점 위치·대학별 반영·가나다군 조합 (패스파인더 전용)', color: '#d4a640', bg: 'rgba(212,166,64,0.16)', adminOnly: true, hideWhenLocked: true },
  { key: 'news', icon: '📰', label: '소식란', desc: '뉴스·메시지·보고서를 내 학생에게 공개 (패스파인더 전용)', color: '#C9A45C', bg: 'rgba(201,164,92,0.16)', adminOnly: true, hideWhenLocked: true },
  { key: 'winter', icon: '❄️', label: '겨울방학 컨설팅', desc: '예비 고2·고3 학생부 5단계 → 결과물 6종 (패스파인더 전용)', color: '#8fb3ff', bg: 'rgba(143,179,255,0.16)', adminOnly: true, hideWhenLocked: true },
  { key: 'seminar', icon: '📽️', label: '설명회 자료 만들기', desc: '담당 학교 성취도 분석 → 설명회 PPT', color: '#00b765', bg: 'rgba(0,183,101,0.14)', hideWhenLocked: true },
  { key: 'course', icon: '🧭', label: '과목 선택 보조', desc: '목표 학과 권장과목 → 2·3학년 이수 계획', color: '#8b5cf6', bg: 'rgba(139,92,246,0.14)', hideWhenLocked: true },
  { key: 'list', icon: '👥', label: '학생 목록', desc: '저장된 분석 목록', color: '#5b86d6', bg: 'rgba(91,134,214,0.16)' },
  { key: 'import', icon: '📂', label: '분석 불러오기', desc: 'JSON 파일 열기', color: '#8a857c', bg: 'rgba(255,255,255,0.05)' },
];

import { useState } from 'react';
import DisclosureNotice from './DisclosureNotice';
import { menuAllowed } from '../menus';

export default function Dashboard({ onNav, onImport, onAuthError, onOpenAnalysis, onAnalyzeFile, role, menus }) {
  // 학원 코드에 열리지 않은 메뉴도 카드는 **보이되 잠긴 채**로 둔다(원장 지시 2026-09-22) — 나중에 추가 신청을 하려면
  // 어떤 메뉴가 있는지 보여야 하기 때문. 누르면 화면 전환 없이 안내만. 열리는 건 관리자가 코드별로 체크했을 때뿐이고,
  // 서버도 같은 표(MENU_BY_PATH·requireAdmin)로 막으니 화면을 억지로 열어도 자료는 나오지 않는다.
  const [lockedMsg, setLockedMsg] = useState('');
  const isLocked = (a) => (a.adminOnly && role !== 'admin') || !(a.key === 'import' ? menuAllowed(menus, role, 'form') : menuAllowed(menus, role, a.key));
  // hideWhenLocked: 잠긴 코드에는 카드 자체를 숨긴다 — 설명회 자료는 관리자 + 관리자가 연 코드에만 보인다(원장 지시 2026-10-01).
  const actions = ACTIONS.map(a => ({ ...a, locked: isLocked(a) })).filter(a => !(a.hideWhenLocked && a.locked));
  const onCard = (a) => {
    if (a.locked) { setLockedMsg(`🔒 '${a.label}' 메뉴는 이 학원 코드에 아직 열려 있지 않습니다. 이용을 원하시면 패스파인더에 추가 신청해 주세요.`); return; }
    setLockedMsg('');
    if (a.key === 'import') onImport?.(); else onNav?.(a.key);
  };
  return (
    <div style={S.page}>
      <h2 style={S.h2}>대시보드</h2>
      <p style={S.lead}>분석·수행평가·상담·입결·실시간 경쟁률을 한 곳에서.</p>
      <DisclosureNotice />

      <div style={S.actions}>
        {actions.map(a => (
          <button key={a.key} style={{ ...S.actionCard, background: a.bg, ...(a.locked ? S.actionLocked : {}) }} aria-disabled={a.locked}
            title={a.locked ? '열려 있지 않은 메뉴 — 패스파인더에 추가 신청' : undefined}
            onClick={() => onCard(a)}>
            {a.locked && <span style={S.lockBadge}>🔒 신청 필요</span>}
            <span style={{ ...S.actionIcon, color: a.color }}>{a.icon}</span>
            <span style={S.actionLabel}>{a.label}</span>
            <span style={S.actionDesc}>{a.locked ? '이 학원 코드에는 열려 있지 않은 메뉴' : a.desc}</span>
          </button>
        ))}
      </div>
      {lockedMsg && <p style={S.lockedMsg}>{lockedMsg}</p>}

      {/* 학생 관리 보드는 여기 있지 않다 — 대시보드가 끝없이 길어져서 '학생 목록' 안으로 옮겼다
          (원장 요청 2026-09-07). 없어진 게 아니라 자리를 옮긴 것이므로 그렇다고 적어 둔다. */}
      <p style={S.moved}>
        📋 학생 관리 보드는 <b style={S.movedLink} onClick={() => onCard(actions.find(a => a.key === 'list'))}>학생 목록</b> 안으로 옮겼습니다 — 목록과 보드를 위에서 골라 보세요.
      </p>
    </div>
  );
}

const S = {
  page: { padding: '24px 28px 8px' },
  h2: { fontSize: 24, fontWeight: 800, margin: '0 0 4px', color: '#e8eef3' },
  lead: { color: '#9db0bd', fontSize: 13.5, margin: '0 0 18px' },
  actions: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12, marginBottom: 10 },
  actionCard: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3, border: '1px solid #e8e6df', borderRadius: 14, padding: '16px 16px', cursor: 'pointer', textAlign: 'left', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' },
  actionIcon: { fontSize: 24 },
  actionLabel: { fontSize: 15, fontWeight: 700, color: '#e8eef3', marginTop: 4 },
  actionDesc: { fontSize: 12, color: '#9db0bd' },
  actionLocked: { position: 'relative', opacity: 0.45, filter: 'grayscale(0.7)', cursor: 'not-allowed', borderStyle: 'dashed' },
  lockBadge: { position: 'absolute', top: 10, right: 10, fontSize: 10.5, fontWeight: 800, color: '#fbbf24', background: 'rgba(0,0,0,0.45)', borderRadius: 999, padding: '2px 8px' },
  lockedMsg: { margin: '0 0 8px', padding: '10px 12px', borderRadius: 10, fontSize: 12.5, color: '#fbbf24', background: 'rgba(251,191,36,0.1)', border: '1px solid rgba(251,191,36,0.4)' },
  moved: { marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.08)', color: '#7f93a3', fontSize: 12.5 },
  movedLink: { color: '#5b86d6', cursor: 'pointer' },
};
