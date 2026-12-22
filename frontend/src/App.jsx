import Settings from './components/Settings';
import Login from './components/Login';
import { useState, useRef, useEffect } from 'react';
import StudentForm from './components/StudentForm';
import AnalysisProgress from './components/AnalysisProgress';
import AnalysisResult from './components/AnalysisResult';
import StudentsPage from './components/StudentsPage';
import ChatInterface from './components/ChatInterface';
import Assessment from './components/Assessment';
import Board from './components/Board';
import Admissions from './components/Admissions';
import UnivInfo from './components/UnivInfo';
import SchoolInfo from './components/SchoolInfo';
import IpgyeolConsole from './components/IpgyeolConsole';
import RatioLive from './components/RatioLive';
import SuhaengArchive from './components/SuhaengArchive';
import { menuAllowed, readMenus } from './menus';
import InterviewStrategy from './components/InterviewStrategy';
import SeminarDeck from './components/SeminarDeck';
import JeongsiGuide from './components/JeongsiGuide';
import NewsManager from './components/NewsManager';
import WinterConsult from './components/WinterConsult';
import CourseHelper from './components/CourseHelper';
import Dashboard from './components/Dashboard';
import AdminDashboard from './components/AdminDashboard';
import AssistantPanel from './components/AssistantPanel';
import ErrorBoundary from './components/ErrorBoundary';
import { useAppAgent } from './assistant/useAppAgent';
import { API_BASE } from './apiBase';
import './App.css';

const INPROGRESS_KEY = 'ef_inprogress';

// 모듈 최상단에 둔다 — 렌더마다 새로 만들 이유가 없고, 로그인 전 조기 return 위에서
// 조교 훅이 이 값을 쓴다(훅은 조건부로 부를 수 없다).
const modelConfig = {
  claude:       { icon: '🔵', label: 'Claude Sonnet 5',   color: '#7c6af7', group: 'claude' },
  'claude-opus':{ icon: '🔷', label: 'Claude Opus 5',     color: '#5b21b6', group: 'claude' },
  gemini:       { icon: '🟢', label: 'Gemini 3.7 Flash',  color: '#4caf50', group: 'gemini' },
  'gemini-pro': { icon: '🟩', label: 'Gemini 3.1 Pro',    color: '#166534', group: 'gemini' },
  gpt:          { icon: '🟡', label: 'GPT-5.6 Sol',       color: '#f0a500', group: 'gpt' },
  'gpt-mini':   { icon: '🟠', label: 'GPT-5.6 Terra',     color: '#ea580c', group: 'gpt' },
  'gpt-4.1':    { icon: '🟤', label: 'GPT-5.5',           color: '#78350f', group: 'gpt' },
  'o3':         { icon: '⚪', label: 'GPT-5.5 Pro',       color: '#374151', group: 'gpt' },
  'o4-mini':    { icon: '🔘', label: 'GPT-5.6 Luna',      color: '#6b7280', group: 'gpt' },
};

export default function App() {
  const [isLoggedIn, setIsLoggedIn]   = useState(!!localStorage.getItem('ef_token'));
  const [role, setRole]               = useState(localStorage.getItem('ef_role') || 'user');
  const [menus, setMenus]             = useState(readMenus()); // 학원 코드별 공개 메뉴(null=전부)
  // 새로고침/끊김 복구: 진행 중이던 분석이 저장돼 있으면 결과화면으로 복원
  const recovered = (() => {
    try {
      const raw = localStorage.getItem(INPROGRESS_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (d?.results && Object.keys(d.results).length > 0) return d;
    } catch {}
    return null;
  })();
  const [view, setView]               = useState(recovered ? 'result' : 'dashboard');
  const [analysisData, setAnalysisData] = useState(recovered);
  const partialRef = useRef(null);
  // 🔑 로그인 만료(7일)로 막힌 분석 — 입력·파일을 들고 있다가 다시 로그인하면 이어서 시작한다(재입력 없게).
  const pendingAnalysisRef = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [progressSteps, setProgressSteps] = useState([]);
  // 자료 누락 경고(페이지 잘림 등) — 조용히 삼키면 잘린 줄 모르고 리포트가 나간다.
  const [analysisWarnings, setAnalysisWarnings] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [formPrefill, setFormPrefill] = useState(null); // JSON 불러오기 시 폼에 미리 채울 데이터
  const [apiKey, setApiKey]           = useState(localStorage.getItem('ef_apikey')    || '');
  const [geminiKey, setGeminiKey]     = useState(localStorage.getItem('ef_geminikey') || '');
  const [gptKey, setGptKey]           = useState(localStorage.getItem('ef_gptkey')    || '');
  const [selectedModel, setSelectedModel] = useState(
    localStorage.getItem('ef_model') || 'claude'
  );

  // 현재 접속 추적용 하트비트 (60초마다)
  useEffect(() => {
    if (!isLoggedIn) return;
    const ping = () => {
      const token = localStorage.getItem('ef_token');
      if (!token) return;
      fetch(`${API_BASE}/api/heartbeat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).then(res => {
        // 만료된 토큰을 들고 앱에 남아 있으면 분석을 눌러서야 오류를 만난다 — 목록 화면에서 미리 로그인으로 보낸다.
        // 입력·진행 중인 화면은 여기서 끊지 않는다(글이 날아간다). 분석은 시작할 때 따로 처리한다.
        if (res.status === 401 && ['dashboard', 'list'].includes(viewRef.current)) handleLogout();
      }).catch(() => {});
    };
    ping();
    const id = setInterval(ping, 60000);
    return () => clearInterval(id);
  }, [isLoggedIn]);

  // 공개 메뉴 새로고침 — 관리자가 코드에 메뉴를 열거나 닫으면 다시 로그인하지 않아도 1분 안(창으로 돌아오면 바로)에 반영된다.
  // 예전엔 로그인 때 받은 값(localStorage ef_menus)만 써서, 허락받은 메뉴가 재로그인 전까지 안 보였다(원장 지시 2026-10-01).
  useEffect(() => {
    if (!isLoggedIn || role === 'admin') return;
    const sync = () => {
      const token = localStorage.getItem('ef_token');
      if (!token) return;
      fetch(`${API_BASE}/api/me/menus`, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (!j?.success) return;
          const next = j.menus ?? null;
          const raw = next === null ? null : JSON.stringify(next);
          if (raw === localStorage.getItem('ef_menus')) return;
          if (raw === null) localStorage.removeItem('ef_menus'); else localStorage.setItem('ef_menus', raw);
          setMenus(next);
        })
        .catch(() => {});
    };
    sync();
    const id = setInterval(sync, 60000);
    window.addEventListener('focus', sync);
    return () => { clearInterval(id); window.removeEventListener('focus', sync); };
  }, [isLoggedIn, role]);

  const handleLogout = () => {
    localStorage.removeItem('ef_token');
    localStorage.removeItem('ef_role');
    localStorage.removeItem('ef_name');
    localStorage.removeItem('ef_menus');
    setIsLoggedIn(false);
    setRole('user');
  };

  // 제공사별 키 — AI 선생님이 고른 모델이 막히면 다른 제공사 키로 넘어갈 때 쓴다
  const getKeyFor = (group) => (group === 'gemini' ? geminiKey : group === 'gpt' ? gptKey : apiKey);
  const getActiveKey = () => {
    const group = modelConfig[selectedModel]?.group || selectedModel;
    if (group === 'gemini') return geminiKey;
    if (group === 'gpt')    return gptKey;
    return apiKey;
  };

  // 만료로 막혔던 분석 — 다시 로그인하면 이어서 시작
  useEffect(() => {
    if (!isLoggedIn || !pendingAnalysisRef.current) return;
    const { studentData, files, extras } = pendingAnalysisRef.current;
    pendingAnalysisRef.current = null;
    startAnalysis(studentData, files, extras);
  }, [isLoggedIn]);

  const startAnalysis = async (studentData, files, extras = {}) => {
    // extras = { pdfTexts, existingResults, sectionsToRun, pdfPassword }
    setView('analyzing');
    setProgressSteps([]);
    setAnalysisWarnings([]);
    setCurrentStep(0);

    const pdfCountInit = Object.values(files).filter(Boolean).length;
    // 부분 저장용 누적 버퍼 — 재분석이면 기존 결과 위에 덮어씀
    partialRef.current = {
      results: { ...(extras.existingResults || {}) },
      studentData,
      pdfCount: pdfCountInit,
      analyzedModel: selectedModel,
      pdfTexts: extras.pdfTexts || '',
    };
    const persistPartial = () => {
      try { localStorage.setItem(INPROGRESS_KEY, JSON.stringify(partialRef.current)); } catch {}
    };

    try {
      const formData = new FormData();
      formData.append('studentData', JSON.stringify(studentData));

      if (files.recordPdf)   { formData.append('recordPdf',   files.recordPdf);   console.log('[Upload] recordPdf:', files.recordPdf.name, files.recordPdf.size, 'bytes'); }
      if (files.gradePdf)    { formData.append('gradePdf',    files.gradePdf);    console.log('[Upload] gradePdf:', files.gradePdf.name, files.gradePdf.size, 'bytes'); }
      if (files.awardsPdf)   { formData.append('awardsPdf',   files.awardsPdf);   console.log('[Upload] awardsPdf:', files.awardsPdf.name, files.awardsPdf.size, 'bytes'); }
      if (files.mockExamPdf) { formData.append('mockExamPdf', files.mockExamPdf); console.log('[Upload] mockExamPdf:', files.mockExamPdf.name, files.mockExamPdf.size, 'bytes'); }

      // 재분석 모드: 이전 PDF 텍스트 / 기존 결과 / 부분 섹션
      if (extras.pdfTexts) formData.append('pdfTexts', extras.pdfTexts);
      if (extras.existingResults) formData.append('existingResults', JSON.stringify(extras.existingResults));
      if (extras.sectionsToRun?.length) formData.append('sectionsToRun', JSON.stringify(extras.sectionsToRun));
      // 비밀번호 걸린 정부24 생기부 해제용. 서버는 poppler에 인자로만 넘기고 저장하지 않는다.
      if (extras.pdfPassword) formData.append('pdfPassword', extras.pdfPassword);

      const pdfCount = Object.values(files).filter(Boolean).length;
      console.log(`[Upload] 총 ${pdfCount}개 PDF 첨부 (재분석: ${!!extras.pdfTexts}, 부분: ${extras.sectionsToRun?.length || '전체'})`);
      const token = localStorage.getItem('ef_token');

      const response = await fetch(`${API_BASE}/api/analyze`, {
        method: 'POST',
        headers: {
          'x-api-key':  getActiveKey(),
          'x-ai-model': modelConfig[selectedModel]?.group || selectedModel,
          'x-ai-submodel': selectedModel,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      });

      // 401 = 로그인 만료 — '다시 시도'로는 풀리지 않는다. 입력을 들고 로그인 화면으로.
      if (response.status === 401) {
        pendingAnalysisRef.current = { studentData, files, extras };
        alert('로그인이 만료되었습니다. 학원 코드로 다시 로그인하시면 입력하신 내용 그대로 분석을 이어서 시작합니다.');
        handleLogout();
        return;
      }

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(errBody?.error || errBody?.message || `서버 응답 오류: ${response.status}`);
      }

      const reader  = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completed = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'progress') {
              setCurrentStep(data.step);
              setProgressSteps(prev => [
                ...prev.filter(s => s.step !== data.step),
                { step: data.step, label: data.label, total: data.total },
              ]);
            }
            if (data.type === 'warning') {
              setAnalysisWarnings(prev => prev.includes(data.label) ? prev : [...prev, data.label]);
            }
            if (data.type === 'section') {
              // 한 섹션이 완료될 때마다 즉시 누적 + 로컬 저장 (중간에 끊겨도 보존)
              partialRef.current.results[data.key] = data.content;
              persistPartial();
            }
            if (data.type === 'complete') {
              completed = true;
              const finalData = {
                results: { ...partialRef.current.results, ...data.results },
                notionUrl: data.notionUrl,
                studentData,
                pdfCount,
                analyzedModel: selectedModel,
                pdfTexts: data.pdfTexts || extras.pdfTexts || '',
              };
              setAnalysisData(finalData);
              localStorage.removeItem(INPROGRESS_KEY); // 정상 완료 → 임시 저장 삭제
              setFormPrefill(null); // 사용 완료된 prefill 해제
              setView('result');
              // 학생 보드에 자동 기록 (선생님 코드 로그인 시) — 분석 본문까지 저장
              if (token) {
                const analysisText = Object.entries(finalData.results || {})
                  .filter(([, v]) => v).map(([, v]) => String(v)).join('\n\n---\n\n');
                fetch(`${API_BASE}/api/board/upsert`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                  body: JSON.stringify({
                    name: studentData.name, school: studentData.school, grade: studentData.grade,
                    major: studentData.major, targetUniv: studentData.targetUniv,
                    gpa: studentData.gpa, // 입결 콘솔이 이 값을 그대로 쓴다 (본문 추정 불필요)
                    record: { type: '생기부 분석', title: `${selectedModel} 분석${pdfCount ? ` · PDF ${pdfCount}건` : ''}`, content: analysisText },
                  }),
                }).catch(() => {});
              }
            }
            if (data.type === 'error') {
              completed = true;
              finishWithPartial(`분석 중 오류가 발생했습니다: ${data.message}`);
            }
          } catch {}
        }
      }

      if (!completed) finishWithPartial('서버 연결이 끊어졌습니다.');
    } catch (err) {
      finishWithPartial('서버 연결 오류: ' + err.message);
    }

    // 오류/끊김 시: 그때까지 완료된 섹션이 있으면 결과화면으로 보존, 없으면 폼으로
    function finishWithPartial(msg) {
      const got = partialRef.current?.results || {};
      const doneCount = Object.values(got).filter(Boolean).length;
      if (doneCount > 0) {
        setAnalysisData({ ...partialRef.current, partial: true, notionUrl: null });
        setView('result');
        alert(`${msg}\n\n완료된 ${doneCount}개 항목은 저장되어 결과 화면에 표시됩니다. 누락된 항목은 "이 데이터로 재분석"으로 이어서 분석할 수 있습니다.`);
      } else {
        alert(msg + '\n\n다시 시도해주세요.');
        setView('form');
      }
    }
  };

  const handleApiKeySave = (keys) => {
    setApiKey(keys.anthropic);
    setGeminiKey(keys.gemini);
    setGptKey(keys.gpt);
    localStorage.setItem('ef_apikey',    keys.anthropic);
    localStorage.setItem('ef_geminikey', keys.gemini);
    localStorage.setItem('ef_gptkey',    keys.gpt);
    setView('list');
  };

  const handleModelChange = (model) => {
    setSelectedModel(model);
    localStorage.setItem('ef_model', model);
  };

  // JSON 불러오기
  const fileInputRef = useRef(null);
  const handleImportJSON = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = JSON.parse(evt.target.result);
        if (!data.results || !data.studentData) {
          alert('유효하지 않은 분석 파일입니다. results와 studentData가 필요합니다.');
          return;
        }
        setAnalysisData({
          results: data.results,
          studentData: data.studentData,
          pdfCount: data.pdfCount || 0,
          analyzedModel: data.analyzedModel || 'claude',
          pdfTexts: data.pdfTexts || '',
        });
        if (data.analyzedModel && modelConfig[data.analyzedModel]) {
          setSelectedModel(data.analyzedModel);
        }
        setView('result');
      } catch (err) {
        alert('JSON 파일 파싱 오류: ' + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // 보드에 저장된 파일(학생 셀프 업로드 포함)을 내려받아 생기부 PDF로 넣고 분석 폼 오픈.
  // 대시보드에 박힌 보드와 단독 보드가 같은 동작을 해야 해서 이름 있는 함수로 둔다.
  const analyzeBoardFile = async (student, file) => {
    try {
      const token = localStorage.getItem('ef_token');
      const res = await fetch(`${API_BASE}/api/board/files/${file.id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(`파일을 불러오지 못했습니다 (HTTP ${res.status})`);
      const blob = await res.blob();
      const f = new File([blob], file.name || 'record.pdf', { type: file.mime || 'application/pdf' });
      setFormPrefill({
        recordFile: f,
        studentData: {
          name: student.name || '', school: student.school || '', grade: student.grade || '',
          major: student.major || '', targetUniv: student.target_univ || '',
        },
      });
      setView('form');
    } catch (e) { alert(e.message); }
  };

  // 학생에게 배정해 둔 생기부 분석을 언제든 분석 화면으로 되살린다.
  // 리포트(HTML 인쇄·PDF·워드)는 results 와 studentData 만 있으면 다시 만들 수 있다.
  const openSavedAnalysis = (d) => {
    if (!d?.results || !Object.keys(d.results).length) {
      alert('이 기록에서는 분석 섹션을 찾지 못했습니다. 분석 화면에서 배정한 기록만 되살릴 수 있습니다.');
      return;
    }
    setAnalysisData(d);
    if (d.analyzedModel && modelConfig[d.analyzedModel]) setSelectedModel(d.analyzedModel);
    setView('result');
  };

  // 조교(AI 선생님)에게 '어디로든 갈 수 있는' 도구를 등록한다.
  // ⚠ 조기 return 위에서 불러야 한다 — 훅은 조건부로 부를 수 없다.
  useAppAgent({
    view, setView, selectedModel, setModel: handleModelChange,
    modelConfig, role, menus, hasResult: !!analysisData,
  });

  // 학생 보드 «🎯 합격 판정 보기» — 정시 가이드(관리자 전용)를 이 학생·시험으로 «4년제 합격 판정» 탭부터 연다
  const openJeongsi = role === 'admin' ? (student, x) => {
    try {
      const cur = JSON.parse(localStorage.getItem('ef_jeongsi_plan') || '{}');
      // x.scores 가 없으면(지원 후보 칸에서 열 때) 보던 성적을 그대로 두고, openTab 으로 열 탭을 고른다
      localStorage.setItem('ef_jeongsi_plan', JSON.stringify({ ...cur, student: { id: student.id, name: student.name, school: student.school || '' }, exam: x.exam || cur.exam, sc: x.scores ? { ...x.scores } : (cur.sc || {}), openTab: x.openTab || 'predict' }));
    } catch { /* 저장소 막힘 */ }
    setView('jeongsi');
  } : undefined;

  if (!isLoggedIn) {
    return <Login onLogin={() => { setIsLoggedIn(true); setRole(localStorage.getItem('ef_role') || 'user'); setMenus(readMenus()); }} />;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="logo" style={{ cursor: 'pointer' }} onClick={() => setView('dashboard')} title="대시보드로">
          <img className="logo-mark" src="/icons/pathfinder-logo-white.png" alt="PATHFINDER" />
          <div>
            <div className="logo-title">입시-Finder</div>
            <div className="logo-sub">패스파인더 에듀</div>
          </div>
        </div>

        {/* AI 모델 선택 */}
        <div className="model-selector">
          <div className="model-selector-label">AI 모델 선택</div>
          {Object.entries(modelConfig).map(([key, cfg]) => (
            <button
              key={key}
              className={`model-btn ${selectedModel === key ? 'active' : ''}`}
              style={selectedModel === key ? { borderColor: cfg.color, color: cfg.color } : {}}
              onClick={() => handleModelChange(key)}
            >
              {cfg.icon} {cfg.label}
            </button>
          ))}
        </div>

        <nav className="nav">
          <button className={`nav-item ${view === 'dashboard' ? 'active' : ''}`} onClick={() => setView('dashboard')}>
            <span>🏠</span> 대시보드
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={handleImportJSON}
          />
          <button className={`nav-item ${view === 'settings' ? 'active' : ''}`} onClick={() => setView('settings')}>
            <span>⚙️</span> 설정
          </button>
          {role === 'admin' && (
            <button className={`nav-item ${view === 'admin' ? 'active' : ''}`} onClick={() => setView('admin')}>
              <span>🛡️</span> 관리자
            </button>
          )}
          <button className="nav-item" onClick={handleLogout}>
            <span>🚪</span> 로그아웃
          </button>
        </nav>

        <div className="sidebar-footer">
          {/* 이 화면이 어느 빌드인지 — 새로고침이 먹었는지 한눈에 확인하는 자리 */}
          <div className="drive-status" title="이 화면을 그린 빌드 시각(한국시간). 최신이 아니면 Ctrl+F5로 새로고침하세요.">
            <span className="status-dot green"></span>
            <span>빌드 {typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : '-'}</span>
          </div>
          <div className="drive-status">
            <span className="status-dot green"></span>
            <span>Drive 연결됨</span>
          </div>
          <div className="drive-status">
            <span className="status-dot green"></span>
            <span>Notion 연결됨</span>
          </div>
        </div>
      </aside>

      <main className="main">
        {/* 학원 코드에 공개되지 않은 메뉴로 들어오면(저장된 화면 복구 등) 안내만 — 서버도 같은 표로 막는다 */}
        {!menuAllowed(menus, role, view) && (
          <div style={{ padding: 40 }}>
            <h2 style={{ margin: '0 0 8px' }}>🔒 공개되지 않은 메뉴입니다</h2>
            <p style={{ color: 'var(--text3, #9aa4b2)' }}>이 학원 코드에는 이 메뉴가 열려 있지 않습니다. 필요하시면 패스파인더에 문의해 주세요.</p>
            <button className="nav-item" onClick={() => setView('dashboard')}>대시보드로</button>
          </div>
        )}
        {menuAllowed(menus, role, view) && view === 'dashboard' && (
          <Dashboard onNav={setView} onImport={() => fileInputRef.current?.click()} onAuthError={handleLogout} menus={menus}
            onOpenAnalysis={openSavedAnalysis} onAnalyzeFile={analyzeBoardFile} role={role} />
        )}
        {menuAllowed(menus, role, view) && view === 'list'      && (
          <StudentsPage
            onNewAnalysis={() => setView('form')}
            onAuthError={handleLogout}
            onOpenAnalysis={openSavedAnalysis}
            onAnalyzeFile={analyzeBoardFile}
            onOpenJeongsi={openJeongsi}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'form'      && (
          <StudentForm
            onSubmit={startAnalysis}
            onCancel={() => { setFormPrefill(null); setView('list'); }}
            prefill={formPrefill}
            onClearPrefill={() => setFormPrefill(null)}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'analyzing' && <AnalysisProgress steps={progressSteps} currentStep={currentStep} warnings={analysisWarnings} />}
        {menuAllowed(menus, role, view) && view === 'result' && analysisData && (
          <AnalysisResult
            data={analysisData}
            onBack={() => setView('list')}
            onNewAnalysis={() => { setFormPrefill(null); setView('form'); }}
            onReanalyze={(prefillData) => {
              setFormPrefill(prefillData);
              setView('form');
            }}
            selectedModel={selectedModel}
            apiKey={apiKey}
            geminiKey={geminiKey}
            gptKey={gptKey}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'chat' && (
          <ChatInterface getActiveKey={getActiveKey} selectedModel={selectedModel} analysisData={analysisData} />
        )}
        {menuAllowed(menus, role, view) && view === 'assessment' && (
          <Assessment
            getActiveKey={getActiveKey}
            selectedModel={selectedModel}
            aiGroup={modelConfig[selectedModel]?.group || selectedModel}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'settings' && (
          <Settings apiKey={apiKey} geminiKey={geminiKey} gptKey={gptKey} onSave={handleApiKeySave} />
        )}
        {menuAllowed(menus, role, view) && view === 'board' && (
          <Board
            onAuthError={handleLogout}
            onOpenAnalysis={openSavedAnalysis}
            onAnalyzeFile={analyzeBoardFile}
            onOpenJeongsi={openJeongsi}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'admissions' && (
          <Admissions onAuthError={handleLogout} />
        )}
        {menuAllowed(menus, role, view) && view === 'univinfo' && (
          <UnivInfo onAuthError={handleLogout} />
        )}
        {menuAllowed(menus, role, view) && view === 'schoolinfo' && (
          <SchoolInfo
            getActiveKey={getActiveKey}
            selectedModel={selectedModel}
            aiGroup={modelConfig[selectedModel]?.group || selectedModel}
            onAuthError={handleLogout}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'ipgyeol' && (
          <IpgyeolConsole onAuthError={handleLogout} />
        )}
        {menuAllowed(menus, role, view) && view === 'ratio' && (
          <RatioLive onAuthError={handleLogout} />
        )}
        {menuAllowed(menus, role, view) && view === 'suharchive' && (
          <SuhaengArchive
            getActiveKey={getActiveKey}
            selectedModel={selectedModel}
            aiGroup={modelConfig[selectedModel]?.group || selectedModel}
            onAuthError={handleLogout}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'interview' && (
          <InterviewStrategy
            getActiveKey={getActiveKey}
            selectedModel={selectedModel}
            aiGroup={modelConfig[selectedModel]?.group || selectedModel}
            onAuthError={handleLogout}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'course' && (
          <CourseHelper onAuthError={handleLogout} />
        )}
        {menuAllowed(menus, role, view) && view === 'seminar' && (
          <SeminarDeck
            getActiveKey={getActiveKey}
            selectedModel={selectedModel}
            aiGroup={modelConfig[selectedModel]?.group || selectedModel}
            onAuthError={handleLogout}
          />
        )}
        {view === 'news' && role === 'admin' && (
          <NewsManager onAuthError={handleLogout} />
        )}
        {view === 'winter' && role === 'admin' && (
          <WinterConsult
            getActiveKey={getActiveKey}
            selectedModel={selectedModel}
            aiGroup={modelConfig[selectedModel]?.group || selectedModel}
            onAuthError={handleLogout}
          />
        )}
        {menuAllowed(menus, role, view) && view === 'jeongsi' && role === 'admin' && (
          <JeongsiGuide onAuthError={handleLogout} />
        )}
        {menuAllowed(menus, role, view) && view === 'admin' && role === 'admin' && (
          <AdminDashboard onAuthError={handleLogout} />
        )}
      </main>

      {/* 떠 있는 창이 터져도 본 화면은 살아 있게 — 이 창만 사라진다 */}
      <ErrorBoundary name="assistant" fallback={null}>
        <AssistantPanel
          getActiveKey={getActiveKey}
          getKeyFor={getKeyFor}
          selectedModel={selectedModel}
          aiGroup={modelConfig[selectedModel]?.group || selectedModel}
          onAuthError={handleLogout}
        />
      </ErrorBoundary>
    </div>
  );
}