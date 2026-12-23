import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { API_BASE } from '../apiBase';
import { analyzeAnswer, pickFollowUp, lengthBand } from '../interviewPractice/ruleAnalysis';

// 면접 연습 — 학생 페이지(열람 코드) 안의 연습 화면.
// 문항은 선생님이 '연습 공개'한 면접 전략 리포트에서 온다(내 생기부로 만든 질문).
// 준비 타이머 → 답변 타이머(받아쓰기·녹음) → 규칙 점검 → 의도·예시 답안 비교 → 꼬리질문 → 저장.
// 녹음은 이 기기에만 남고 서버로 보내지 않는다. 기록(글)은 선생님이 보고 코멘트를 단다.

const PREP_OPTIONS = [0, 15, 30, 60, 90];
const fmtSec = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const cardLabel = (c) => [c.univ, c.dept, c.track].filter(Boolean).join(' · ');

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15;
    o.connect(g); g.connect(ctx.destination); o.start();
    setTimeout(() => { o.stop(); ctx.close(); }, 350);
  } catch { /* 소리 못 내는 환경 */ }
}

// 받아쓰기 — 크롬·엣지·사파리의 음성인식. 말이 멈추면 브라우저가 끊으므로 켜 둔 동안은 다시 잇는다
function useDictation(onFinal) {
  const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  const recRef = useRef(null), wantRef = useRef(false), cbRef = useRef(onFinal);
  cbRef.current = onFinal;
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const start = useCallback(() => {
    if (!SR || recRef.current) return;
    wantRef.current = true;
    const r = new SR();
    r.lang = 'ko-KR'; r.interimResults = true; r.continuous = true;
    r.onresult = (ev) => {
      let tmp = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) cbRef.current?.(t.trim()); else tmp += t;
      }
      setInterim(tmp);
    };
    r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') wantRef.current = false; };
    r.onend = () => {
      recRef.current = null; setInterim('');
      if (wantRef.current) { try { start(); } catch { setListening(false); } } else setListening(false);
    };
    recRef.current = r; setListening(true);
    try { r.start(); } catch { recRef.current = null; setListening(false); }
  }, [SR]);
  const stop = useCallback(() => { wantRef.current = false; try { recRef.current?.stop(); } catch { /* 이미 끝남 */ } setListening(false); }, []);
  useEffect(() => () => { wantRef.current = false; try { recRef.current?.abort(); } catch { /* */ } }, []);
  return { supported: !!SR, listening, interim, start, stop };
}

// 녹음 — 이 기기에서만. 끝나면 들어 보거나 내려받을 수 있다
function useRecorder() {
  const [rec, setRec] = useState(null);
  const [url, setUrl] = useState('');
  const chunks = useRef([]);
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunks.current = [];
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(new Blob(chunks.current, { type: mr.mimeType || 'audio/webm' })); });
      };
      mr.start(); setRec(mr);
      return true;
    } catch { return false; }
  };
  const stop = () => { if (rec && rec.state !== 'inactive') rec.stop(); setRec(null); };
  const reset = () => { setUrl((old) => { if (old) URL.revokeObjectURL(old); return ''; }); };
  return { recording: !!rec, url, start, stop, reset };
}

export default function InterviewPractice({ code, major }) {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [sets, setSets] = useState([]);
  const [bank, setBank] = useState([]); // 지원 대학의 공식 기출(선행학습 영향평가 보고서)
  const [records, setRecords] = useState([]);
  const [tab, setTab] = useState('home'); // home | session | history

  const call = useCallback(async (path = '', opts = {}) => {
    const res = await fetch(`${API_BASE}/api/student-view/${encodeURIComponent(code)}/interview-practice${path}`, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const j = await res.json().catch(() => ({ success: false, message: '서버 응답 오류' }));
    if (!j.success) throw new Error(j.message || '처리 실패');
    return j;
  }, [code]);

  const load = useCallback(async () => {
    try { const j = await call(); setSets(j.sets || []); setBank(j.bank || []); setRecords(j.records || []); setErr(''); }
    catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }, [call]);
  useEffect(() => { load(); }, [load]);

  // ── 세션 설정 ──
  const [setId, setSetId] = useState(null);
  const set = sets.find((s) => s.id === setId) || sets[0] || null;
  const [cardSel, setCardSel] = useState(null); // null = 전체
  const [count, setCount] = useState(5);
  const [prep, setPrep] = useState(30);
  const [limitMode, setLimitMode] = useState('card'); // card | 숫자
  const [shuffle, setShuffle] = useState(true);
  const [retryOnly, setRetryOnly] = useState(false);
  const [queue, setQueue] = useState([]);

  const [source, setSource] = useState('report'); // report = 내 리포트 문항 | bank = 공식 기출
  const allTopics = useMemo(() => [...new Set(sets.flatMap((st) => st.topics || []))], [sets]);
  // 기출 묶음도 리포트 카드와 같은 모양으로 — 답변 시간은 60초 기준
  const bankCards = useMemo(() => bank.map((g, gi) => ({
    cardIndex: gi, univ: g.univ, dept: g.dept, track: '공식 기출', kind: '공식 기출', answerSeconds: 60, formula: '', questions: g.questions,
  })), [bank]);
  const cardsNow = source === 'bank' ? bankCards : (set?.cards || []);
  const keyOf = (it) => (it.q.bankId ? `b:${it.q.bankId}` : `${it.set?.id}:${it.card.cardIndex}:${it.q.qIndex}`);
  const retryKeys = useMemo(() => new Set(records.filter((r) => r.retry).map((r) => (r.bank_id ? `b:${r.bank_id}` : `${r.interview_id}:${r.card_index}:${r.q_index}`))), [records]);
  const pool = useMemo(() => cardsNow
    .filter((c) => !cardSel || cardSel.includes(c.cardIndex))
    .flatMap((c) => c.questions.map((q) => ({ set: source === 'bank' ? null : set, card: c, q, topics: source === 'bank' ? allTopics : (set?.topics || []) })))
    .filter((it) => !retryOnly || retryKeys.has(keyOf(it))), [cardsNow, source, set, allTopics, cardSel, retryOnly, retryKeys]);

  const startSession = (items) => {
    const list = shuffle ? [...items].sort(() => Math.random() - 0.5) : items;
    setQueue(list.slice(0, Math.max(1, count)));
    setTab('session');
  };

  const retryCount = records.filter((r) => r.retry).length;
  const comments = records.filter((r) => r.teacher_comment).length;

  if (loading) return <p className="sv-note">불러오는 중…</p>;
  if (err) return <p role="alert" className="sv-msg bad">⚠ {err}</p>;

  if (tab === 'session' && queue.length) {
    return <Session queue={queue} prep={prep} limitMode={limitMode} major={major} call={call}
      onDone={async () => { setTab('home'); await load(); }} />;
  }

  const bankCount = bank.reduce((n, g) => n + g.questions.length, 0);
  return (
    <div className="iv">
      <div className="iv-seg">
        <button type="button" aria-pressed={tab === 'home'} onClick={() => setTab('home')}>연습하기</button>
        <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>
          내가 한 연습{records.length ? ` ${records.length}` : ''}
        </button>
      </div>

      {tab === 'history' && <History records={records} call={call} reload={load} />}

      {tab === 'home' && (!sets.length ? (
        <p className="sv-note">아직 연습할 질문이 없어. 선생님이 질문을 열어 주면 여기에 보여.</p>
      ) : (
        <>
          <p className="iv-lead">질문을 보고 잠깐 준비한 다음, 소리 내어 답해 봐.</p>
          {comments > 0 && <p className="iv-ok">선생님이 말을 남긴 연습이 {comments}개 있어. «내가 한 연습»에서 봐.</p>}

          {bank.length > 0 && (
            <fieldset className="iv-pick">
              <legend>어떤 질문으로 할까?</legend>
              <button type="button" aria-pressed={source === 'report'} onClick={() => { setSource('report'); setCardSel(null); }}><b>내 기록으로 만든 질문</b></button>
              <button type="button" aria-pressed={source === 'bank'} onClick={() => { setSource('bank'); setCardSel(null); }}><b>대학이 공개한 질문</b><small>{bankCount}개 · 선행학습 영향평가 보고서에 실린 것</small></button>
            </fieldset>
          )}

          {source === 'report' && sets.length > 1 && (
            <label className="iv-field">질문 묶음
              <select value={set?.id || ''} onChange={(e) => { setSetId(Number(e.target.value)); setCardSel(null); }}>
                {sets.map((s) => <option key={s.id} value={s.id}>{s.title} ({String(s.createdAt).slice(0, 10)})</option>)}
              </select>
            </label>
          )}

          <fieldset className="iv-pick">
            <legend>연습할 대학{cardsNow.length > 1 && <small> 여러 곳을 골라도 돼</small>}</legend>
            {cardsNow.map((c) => {
              const on = !cardSel || cardSel.includes(c.cardIndex);
              return (
                <button key={c.cardIndex} type="button" aria-pressed={on}
                  onClick={() => {
                    const all = cardsNow.map((x) => x.cardIndex);
                    const cur = cardSel || all;
                    const nx = on ? cur.filter((i) => i !== c.cardIndex) : [...cur, c.cardIndex];
                    setCardSel(nx.length === all.length ? null : nx.length ? nx : cur);
                  }}>
                  <b>{[c.univ, c.dept].filter(Boolean).join(' ')}</b>
                  <small>{[c.track, `질문 ${c.questions.length}개`, `답변 ${c.answerSeconds}초`].filter(Boolean).join(' · ')}</small>
                </button>
              );
            })}
          </fieldset>

          {retryCount > 0 && (
            <label className="iv-check"><input type="checkbox" checked={retryOnly} onChange={(e) => setRetryOnly(e.target.checked)} /> 다시 하기로 표시한 질문만 ({retryCount}개)</label>
          )}
          <details className="iv-opt">
            <summary>질문 {count}개 · 준비 {prep ? `${prep}초` : '없음'} · 답변 {limitMode === 'card' ? '대학에 맞춤' : `${limitMode}초`}<i>바꾸기</i></summary>
            <div className="iv-grid">
              <label className="iv-field">질문 수
                <input type="number" min={1} max={30} value={count}
                  onChange={(e) => setCount(Math.min(30, Math.max(1, Number(e.target.value) || 1)))} />
              </label>
              <label className="iv-field">준비 시간
                <select value={prep} onChange={(e) => setPrep(Number(e.target.value))}>
                  {PREP_OPTIONS.map((s) => <option key={s} value={s}>{s ? `${s}초` : '없음'}</option>)}
                </select>
              </label>
              <label className="iv-field">답변 시간
                <select value={limitMode} onChange={(e) => setLimitMode(e.target.value)}>
                  <option value="card">대학에 맞춤</option>
                  {[30, 45, 60, 90, 120].map((s) => <option key={s} value={s}>{s}초</option>)}
                </select>
              </label>
            </div>
            <label className="iv-check"><input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /> 질문 순서 섞기</label>
          </details>
          <button type="button" className="sv-btn iv-go" disabled={!pool.length} onClick={() => startSession(pool)}>
            {pool.length ? `질문 ${Math.min(count, pool.length)}개로 시작` : '조건에 맞는 질문이 없어'}
          </button>
        </>
      ))}
    </div>
  );
}

// ── 실전 연습 세션 ─────────────────────────────────────
function Session({ queue, prep, limitMode, major, call, onDone }) {
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState(prep ? 'prep' : 'answer'); // prep | answer | review | end
  const limitOf = (item) => (limitMode === 'card' ? (item?.card.answerSeconds || 60) : Number(limitMode));
  const [deadline, setDeadline] = useState(() => Date.now() + (prep || limitOf(queue[0])) * 1000);
  const [now, setNow] = useState(Date.now());
  const [answer, setAnswer] = useState('');
  const [usedVoice, setUsedVoice] = useState(false);
  const [answerStart, setAnswerStart] = useState(prep ? 0 : Date.now());
  const [duration, setDuration] = useState(0);
  const [analysis, setAnalysis] = useState(null);
  const [follow, setFollow] = useState(null);
  const [followAnswer, setFollowAnswer] = useState('');
  const [showSample, setShowSample] = useState(false);
  const [retry, setRetry] = useState(false);
  const [withRec, setWithRec] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState([]);
  const target = useRef('answer'); // 받아쓰기가 채울 칸

  const it = queue[idx];
  const limit = limitOf(it);
  const band = lengthBand(it?.card.answerSeconds || limit);

  const dict = useDictation((t) => {
    if (!t) return;
    if (target.current === 'follow') setFollowAnswer((a) => (a ? `${a} ${t}` : t));
    else { setAnswer((a) => (a ? `${a} ${t}` : t)); setUsedVoice(true); }
  });
  const rec = useRecorder();

  useEffect(() => {
    if (phase !== 'prep' && phase !== 'answer') return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [phase]);

  // 단계가 바뀌면 질문부터 보이게 — 다른 메뉴를 보고 있을 때는 건드리지 않는다
  const box = useRef(null);
  useEffect(() => { if (box.current?.offsetParent) window.scrollTo(0, 0); }, [idx, phase]);

  const left = Math.ceil((deadline - now) / 1000);

  const beginAnswer = useCallback(async () => {
    target.current = 'answer';
    setPhase('answer'); setAnswerStart(Date.now()); setDeadline(Date.now() + limit * 1000); setNow(Date.now());
    if (withRec && !(await rec.start())) setMsg('마이크를 쓸 수 없어서 녹음은 안 해.');
  }, [limit, withRec, rec]);

  const finishAnswer = useCallback(() => {
    dict.stop(); rec.stop();
    const dur = Math.round((Date.now() - answerStart) / 1000);
    const a = analyzeAnswer({
      question: it.q.q, answer, durationSec: dur, targetSec: it.card.answerSeconds || limit,
      inputMode: usedVoice ? 'voice' : 'text', topics: it.topics || [], major,
    });
    setDuration(dur); setAnalysis(a); setFollow(pickFollowUp(it.q, a)); setPhase('review');
  }, [dict, rec, answerStart, it, answer, limit, usedVoice, major]);

  // 시간 끝 — 준비가 끝나면 답변 시작, 답변 시간이 끝나면 종료음 후 점검
  useEffect(() => {
    if (left > 0) return;
    if (phase === 'prep') beginAnswer();
    else if (phase === 'answer') { beep(); finishAnswer(); }
  }, [left, phase, beginAnswer, finishAnswer]);

  const next = async (save) => {
    setMsg('');
    if (save) {
      setSaving(true);
      try {
        await call('', { method: 'POST', body: {
          interviewId: it.set?.id || null, bankId: it.q.bankId || null,
          cardIndex: it.q.bankId ? null : it.card.cardIndex, qIndex: it.q.bankId ? null : it.q.qIndex,
          cardLabel: it.q.bankId ? `기출 · ${it.card.univ}${it.q.dept ? ` · ${it.q.dept}` : ''} · ${it.q.year}학년도` : cardLabel(it.card),
          question: it.q.q, answer, inputMode: usedVoice ? 'voice' : 'text', prepSec: prep, limitSec: limit,
          durationSec: duration, analysis, followUp: follow?.text || '', followAnswer, retry,
        } });
        setDone((d) => [...d, { q: it.q.q, chars: analysis?.chars || 0, retry }]);
      } catch (e) { setMsg('⚠ 저장하지 못했어. ' + e.message); setSaving(false); return; }
      setSaving(false);
    }
    dict.stop(); rec.reset();
    if (idx + 1 >= queue.length) { setPhase('end'); return; }
    setIdx(idx + 1); setAnswer(''); setFollowAnswer(''); setUsedVoice(false); setAnalysis(null); setFollow(null);
    setShowSample(false); setRetry(false);
    if (prep) { setPhase('prep'); setDeadline(Date.now() + prep * 1000); setNow(Date.now()); }
    else { target.current = 'answer'; setPhase('answer'); setAnswerStart(Date.now()); setDeadline(Date.now() + limit * 1000); }
  };

  if (phase === 'end') {
    return (
      <div className="iv">
        <h3>{done.length ? `연습 끝. ${done.length}개 저장했어` : '연습 끝'}</h3>
        {done.map((d, i) => (
          <div key={i} className="sv-line"><span className="grow">{d.q}</span><span className="sv-note">{d.retry ? '다시 하기' : `${d.chars}자`}</span></div>
        ))}
        {done.length > 0 && <p className="sv-note" style={{ margin: '12px 0' }}>저장한 답은 «내가 한 연습»에 있어. 선생님도 볼 수 있어.</p>}
        <button type="button" className="sv-btn iv-go" onClick={onDone}>처음으로</button>
      </div>
    );
  }

  const mic = (to) => dict.supported && (
    <button type="button" className={`sv-btn2${dict.listening ? ' iv-live' : ''}`} onClick={() => { target.current = to; dict.listening ? dict.stop() : dict.start(); }}>
      {dict.listening ? '받아쓰기 멈추기' : '말로 답하기'}
    </button>
  );
  const danger = phase === 'answer' && left <= 10;
  return (
    <div className="iv" ref={box}>
      <div className="iv-top">
        <span><b>{queue.length}개 중 {idx + 1}번째</b><small>{cardLabel(it.card)}</small></span>
        <button type="button" className="sv-btn2" onClick={() => { dict.stop(); rec.stop(); done.length ? setPhase('end') : onDone(); }}>그만하기</button>
      </div>

      {it.q.passage && <div className="iv-passage"><b>제시문</b>{it.q.passage}</div>}
      <h3 className="iv-q">{it.q.q}</h3>
      {it.q.source?.name && (
        <p className="sv-note">출처: {it.q.source.name}{it.q.source.page ? ` ${it.q.source.page}쪽` : ''}{it.q.type ? ` · ${it.q.type}` : ''}</p>
      )}

      {(phase === 'prep' || phase === 'answer') && (
        <p className={`iv-time ${danger ? 'last' : phase}`} role="timer"><span>{phase === 'prep' ? '준비 시간' : '답변 시간'}</span>{fmtSec(left)}</p>
      )}

      {phase === 'prep' && (
        <>
          <p className="iv-tip"><b>이 순서로 말해 봐</b>{it.card.formula || '결론 → 한 장면 → 배운 점'}</p>
          <label className="iv-check"><input type="checkbox" checked={withRec} onChange={(e) => setWithRec(e.target.checked)} /> 내 목소리 녹음하기</label>
          {withRec && <p className="sv-note">녹음은 이 기기에만 남아. 선생님에게도 가지 않아.</p>}
          <button type="button" className="sv-btn iv-go" onClick={beginAnswer}>바로 답하기</button>
        </>
      )}

      {phase === 'answer' && (
        <>
          <textarea rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} aria-label="내 답"
            placeholder={dict.supported ? '«말로 답하기»를 누르고 말하면 글로 적혀. 직접 써도 돼.' : '말한 내용을 여기에 적어.'} />
          {dict.interim && <p className="sv-note">…{dict.interim}</p>}
          <p className="sv-note iv-count">{answer.replace(/\s+/g, ' ').trim().length}자 · {band.lo}~{band.hi}자가 알맞아{rec.recording ? ' · 녹음 중' : ''}</p>
          <div className="iv-two">{mic('answer')}<button type="button" className="sv-btn" onClick={finishAnswer}>답변 끝</button></div>
        </>
      )}

      {phase === 'review' && analysis && (
        <>
          <h4>내 답</h4>
          <p className="iv-mine">{answer || '적은 답이 없어.'}</p>
          <p className="sv-note">{analysis.chars}자 · 걸린 시간 {fmtSec(duration)}{analysis.rate != null ? ` · 1분에 ${analysis.rate}자` : ''}</p>
          {rec.url && (
            <div className="iv-audio">
              <audio controls src={rec.url} />
              <a className="sv-btn2" href={rec.url} download={`면접연습_${idx + 1}.webm`}>녹음 받기</a>
            </div>
          )}

          {analysis.good.length > 0 && <FbList title="잘한 점" kind="good" items={analysis.good} />}
          {analysis.fix.length > 0 && <FbList title="고칠 점" kind="fix" items={analysis.fix} />}
          {analysis.next.length > 0 && <FbList title="다음에는 이렇게" items={analysis.next} />}
          <p className="sv-note">글자 수와 낱말만 보고 자동으로 알려 주는 거야. 점수나 합격 가능성은 아니야.</p>

          {(it.q.intent || it.q.sample) && (
            <details className="iv-opt" open={showSample} onToggle={(e) => setShowSample(e.currentTarget.open)}>
              <summary>{it.q.bankId ? '대학이 밝힌 출제 의도와 채점 기준' : '질문의 의도와 예시 답'}<i>{showSample ? '닫기' : '보기'}</i></summary>
              {it.q.intent && <p><b>의도</b> {it.q.intent}</p>}
              {it.q.sample && <p>{it.q.sample}</p>}
              <p className="sv-note">외우지 말고 내 답과 비교만 해 봐.</p>
            </details>
          )}

          {follow && (
            <div className="iv-follow">
              <h4>이어서 물어볼 수 있는 질문</h4>
              <p>{follow.text}</p>
              <textarea rows={3} value={followAnswer} onChange={(e) => setFollowAnswer(e.target.value)} aria-label="이어진 질문에 대한 답" placeholder="짧게 답해 봐. 안 해도 돼." />
              {mic('follow')}
            </div>
          )}
          <label className="iv-check"><input type="checkbox" checked={retry} onChange={(e) => setRetry(e.target.checked)} /> 이 질문은 다시 해 볼래</label>
          {msg && <p role="alert" className="sv-msg bad">{msg}</p>}
          <button type="button" className="sv-btn iv-go" disabled={saving} onClick={() => next(true)}>
            {saving ? '저장하는 중…' : idx + 1 >= queue.length ? '저장하고 끝내기' : '저장하고 다음 질문'}
          </button>
          <button type="button" className="iv-skip" disabled={saving} onClick={() => next(false)}>저장하지 않고 넘어가기</button>
        </>
      )}
      {msg && phase !== 'review' && <p role="status" className="sv-msg bad">{msg}</p>}
    </div>
  );
}

function FbList({ title, kind = '', items }) {
  return <div className={`iv-fb ${kind}`}><h4>{title}</h4><ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>;
}

// ── 내가 한 연습 ──────────────────────────────────────
function History({ records, call, reload }) {
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const act = async (fn) => { setMsg(''); try { await fn(); await reload(); } catch (e) { setMsg('⚠ ' + e.message); } };
  if (!records.length) return <p className="sv-note">아직 저장한 연습이 없어.</p>;
  return (
    <div>
      {msg && <p role="alert" className="sv-msg bad">{msg}</p>}
      {records.map((r) => {
        const a = r.analysis || {}, on = open === r.id;
        return (
          <div key={r.id}>
            <button type="button" className="sv-rec" aria-expanded={on} onClick={() => setOpen(on ? null : r.id)}>
              <span className="grow"><b>{r.question}</b>
                <small>{new Date(r.created_at).toLocaleDateString('ko-KR')}{r.retry ? ' · 다시 하기' : ''}</small>
                {r.teacher_comment && <small className="iv-has">선생님이 말을 남겼어</small>}
              </span>
              <i>{on ? '닫기' : '보기'}</i>
            </button>
            {on && (
              <div className="iv-past">
                {r.teacher_comment && <div className="sv-reply"><b>선생님 말</b>{r.teacher_comment}</div>}
                <h4>내 답</h4>
                <p className="iv-mine">{r.answer || '적은 답이 없어.'}</p>
                <p className="sv-note">{[r.card_label, a.chars != null && `${a.chars}자`, `걸린 시간 ${fmtSec(r.duration_sec || 0)}`].filter(Boolean).join(' · ')}</p>
                {r.follow_up && <><h4>이어진 질문</h4><p>{r.follow_up}</p></>}
                {r.follow_answer && <p className="iv-mine">{r.follow_answer}</p>}
                {(a.fix || []).length > 0 && <FbList title="그때 고칠 점" kind="fix" items={a.fix} />}
                <div className="sv-row">
                  <button type="button" className="sv-btn2" onClick={() => act(() => call(`/${r.id}`, { method: 'PATCH', body: { retry: !r.retry } }))}>
                    {r.retry ? '다시 하기 표시 빼기' : '다시 하기로 표시'}
                  </button>
                  <button type="button" className="sv-del" onClick={() => window.confirm('이 연습을 지울까?') && act(() => call(`/${r.id}`, { method: 'DELETE' }))}>지우기</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
