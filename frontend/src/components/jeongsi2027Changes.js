// 🎯 4년제 합격 판정 목록에 «유웨이 2027 정시 자료집»의 변경 사항을 붙인다.
// 판정 자료(어디가 2026 정시 입결)는 작년 결과라, 올해 모집군이 바뀌었거나 반영 방법이 바뀐 학과는 따로 알려야 한다.
//   학과 단위: 모집군 변경(group-change-major·group-change-med) → 2027 모집군으로 바꿔 거르고 «⚠ 군 이동» 표시
//   대학 단위: 선발 방법 변화(univ-changes)·반영 영역(area-change)·군 구성(group-change-all)·수학/탐구 지정(math-sci-change)
//             ·학생부 반영(hakseng-ratio) → «⚠ 2027 변경» 표시, 누르면 내용
// 자료집은 주요대 위주라, 표시가 없다고 변경이 없는 것은 아니다.

const CAMPUS = { 서울: '', 죽전: '', 와이즈: 'WISE', WISE: 'WISE', 천안: '제2캠퍼스', 세종: '세종', ERICA: 'ERICA', 에리카: 'ERICA', 미래: '미래', 글로컬: '글로컬' };
const CAMPUS_RE = new RegExp(`\\((${Object.keys(CAMPUS).join('|')})\\)`);
// 이름 줄임: «이화여자대학교» → 이화여대, «한국외국어대학교» → 한국외대, «국립금오공과대학교» → 국립금오공대 (유웨이 표기에 맞춤)
const base = (s) => String(s || '').replace(/\s/g, '').replace(/\(.*?\)|\[.*?\]/g, '')
  .replace(/여자대학교$/, '여대').replace(/외국어대학교$/, '외대').replace(/공과대학교$/, '공대').replace(/대학교$/, '대');
const squash = (s) => String(s || '').replace(/[\s・·&]/g, '');

// 어디가 대학 이름 → { base, campus }. «고려대학교(세종)[분교]» → 세종, «상명대학교[제2캠퍼스]» → 제2캠퍼스, «[본교]»·없음 → ''
export function adigaUniv(name) {
  const paren = (String(name).match(/\(([^)]*)\)/) || [])[1];
  const bracket = (String(name).match(/\[(제\d캠퍼스)\]/) || [])[1];
  return { base: base(name), campus: paren ? (CAMPUS[paren] ?? paren) : bracket || '' };
}

// 유웨이 표기(«건국대(서울)», «동국대(와이즈)», «가톨릭대») → 그 이름이 가리키는 대학인지
export function sameUniv(yuwei, adiga) {
  const a = typeof adiga === 'string' ? adigaUniv(adiga) : adiga;
  if (base(yuwei) !== a.base) return false;
  const m = String(yuwei).match(CAMPUS_RE);
  if (!m) return a.campus === '' || /^제\d캠퍼스$/.test(a.campus); // 캠퍼스 표시 없음 → 본교·제N캠퍼스(분교 제외)
  return CAMPUS[m[1]] === a.campus;
}

// 학과 이름 비교: 같거나, 짧은 쪽 뒤에 «과·학과·학부·전공»이나 괄호만 붙은 경우
//   «약학» = «약학전공», «국어국문학부» = «국어국문학부(국어국문학전공)», «수학» ≠ «수학교육과», «의예과» ≠ «수의예과»
const DEPT_SUFFIX = /^(과|학과|학부|부|전공|계열)?(\(.*)?$/;
//   «컴퓨터공학과» = «컴퓨터공학부»(과·학부만 바뀜), «지능형반도체전공» = «첨단융합학부 지능형반도체전공»(앞 단과대 이름)
const stem = (s) => s.replace(/\(.*$/, '').replace(/(학과|학부|과|부|전공)$/, '');
const sameDeptOne = (x, y) => {
  if (!x || !y) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return (l.startsWith(s) && DEPT_SUFFIX.test(l.slice(s.length))) || (stem(x).length >= 2 && stem(x) === stem(y));
};
const sameDept = (a, b) => {
  const last = (t) => String(t || '').trim().split(/\s+/).pop();
  return sameDeptOne(squash(a), squash(b)) || sameDeptOne(squash(last(a)), squash(last(b)));
};

// «부산대 수학교육, 물리교육, 수학 / 전남대 인공지능학부» 같은 칸 → [{ univ, rest }] (대학 이름 없는 조각은 앞 대학에 붙인다)
export function splitUnivList(text) {
  const out = [];
  for (const raw of String(text || '').split(/[,/\n]/)) {
    const t = raw.trim();
    if (!t) continue;
    const m = t.match(/^([가-힣A-Za-z]+대)(\([^)]*\))?\s*(.*)$/);
    if (m && m[1].length >= 2) out.push({ univ: m[1] + (CAMPUS_RE.test(m[2] || '') ? m[2] : ''), rest: CAMPUS_RE.test(m[2] || '') ? m[3] : `${m[2] || ''} ${m[3]}`.trim() });
    else if (out.length) out.push({ univ: out[out.length - 1].univ, rest: t });
  }
  return out;
}

// 자료집 sections → 행마다 물어볼 수 있는 찾기 함수
export function buildChangeIndex(sections) {
  const sec = (id) => (sections || []).find((s) => s.id === id);
  const groupMoves = []; // { univ, dept, from, to, text }
  const gm = sec('group-change-major');
  for (const r of gm?.rows || []) {
    for (const d of String(r[3] || '').split(/[,/]/).map((x) => x.trim()).filter(Boolean))
      groupMoves.push({ univ: r[2], dept: d, from: String(r[1]).trim()[0], to: String(r[0]).trim()[0], text: `${r[2]} ${r[3]} (${r[1]}→${r[0]})` });
  }
  const med = sec('group-change-med');
  for (const r of med?.rows || []) {
    for (const m of String(r[2] || '').matchAll(/([가-힣]+대)\(([^)]*)\)/g)) {
      for (const part of m[2].split('/')) {
        const d = (part.trim().match(/^[가-힣]+/) || [])[0];
        if (d) groupMoves.push({ univ: m[1], dept: d, from: String(r[1]).trim()[0], to: String(r[0]).trim()[0], text: `${m[1]} ${part.trim()} (${r[1]}→${r[0]})` });
      }
    }
  }
  const univRows = []; // { univ, title, text, dept? }
  const byFirstCol = (id, fmt) => { const s = sec(id); for (const r of s?.rows || []) univRows.push({ univ: r[0], title: s.title, text: fmt(r, s) }); };
  byFirstCol('univ-changes', (r) => r[1]);
  byFirstCol('area-change', (r, s) => `${s.columns[1]}: ${r[1]}\n${s.columns[2]}: ${r[2]}`);
  byFirstCol('group-change-all', (r, s) => [1, 2, 3].filter((j) => r[j]).map((j) => `${s.columns[j]}: ${r[j]}`).join(' · '));
  const msc = sec('math-sci-change');
  for (const r of msc?.rows || []) for (const p of splitUnivList(r[2])) univRows.push({ univ: p.univ, dept: p.rest, title: msc.title, text: `${r[0]}: ${r[1]}${p.rest ? ` — ${p.rest}` : ''}` });
  const hr = sec('hakseng-ratio');
  for (const r of hr?.rows || []) {
    hr.columns.forEach((col, j) => {
      if (!j || !r[j]) return;
      const grp = (col.match(/^[가나다]/) || [])[0] || null;
      for (const p of splitUnivList(r[j])) univRows.push({ univ: p.univ, group: grp, title: hr.title, text: `${col} 학생부 ${r[0]} 반영${p.rest ? ` (${p.rest})` : ''}` });
    });
  }

  // row: 어디가 정시 행 { univ(이름), dept, group(2026 군) }
  return function changesFor(row) {
    const a = adigaUniv(row.univ);
    const move = groupMoves.find((g) => sameUniv(g.univ, a) && sameDept(g.dept, row.dept) && (!row.group || g.from === row.group));
    const items = [];
    if (move) items.push({ title: '2027 모집군 변경', text: move.text, strong: true });
    for (const u of univRows) {
      if (!sameUniv(u.univ, a)) continue;
      if (u.group && row.group && u.group !== (move?.to || row.group)) continue;
      // «부산대 수학교육» 처럼 학과가 적힌 조각은 그 학과일 때만(«자연 일부»처럼 계열이면 대학 전체에 붙인다)
      if (u.dept && /[과부공]$|교육|학$/.test(squash(u.dept)) && !/계열|자연|인문|일부|제외/.test(u.dept) && !sameDept(u.dept, row.dept)) continue;
      // «자연(약학 제외)» → 약학 학과에는 붙이지 않는다
      const ex = (String(u.dept || '').match(/\(([^)]*)제외\)/) || [])[1];
      if (ex && ex.split(/[,·]/).some((e) => squash(row.dept).startsWith(squash(e).replace(/(과|학과|학부)$/, '')))) continue;
      items.push({ title: u.title, text: u.text, strong: !!u.dept && sameDept(u.dept, row.dept) });
    }
    return { group2027: move?.to || row.group, move, items };
  };
}
