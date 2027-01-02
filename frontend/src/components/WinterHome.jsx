import { useState } from 'react';
import WinterBoard from './WinterBoard';
import StudentCodes from './StudentCodes';
import CareBoard from './CareBoard';
import WinterConsult from './WinterConsult';

// ❄️ 겨울방학 — «주차판»(매주 할 일), «비교과 관리판»(빈 곳과 확인), «학생 코드»(들어오는 코드), «결과물 6종»(문서). 쓰던 글이 사라지지 않게 숨기기만 한다.
export default function WinterHome(props) {
  const [tab, setTab] = useState('weeks');
  const [changed, setChanged] = useState(0);
  const btn = (key, label) => (
    <button type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
      style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid #33475a', cursor: 'pointer', font: 'inherit', fontWeight: 700, fontSize: 14.5, background: tab === key ? '#C9A45C' : '#1c2937', color: tab === key ? '#0E1A33' : '#e8eef3' }}>{label}</button>
  );
  return (
    <>
      <div role="tablist" aria-label="겨울방학 화면" style={{ display: 'flex', gap: 8, maxWidth: 1280, margin: '0 auto', padding: '18px 18px 0' }}>
        {btn('weeks', '주차판')}{btn('care', '비교과 관리판')}{btn('codes', '학생 코드')}{btn('docs', '결과물 6종')}
      </div>
      <div hidden={tab !== 'weeks'}><WinterBoard onAuthError={props.onAuthError} onCodes={() => setTab('codes')} reload={changed} /></div>
      {tab === 'care' && <CareBoard onAuthError={props.onAuthError} />}
      {tab === 'codes' && <StudentCodes onAuthError={props.onAuthError} onChanged={() => setChanged((n) => n + 1)} />}
      <div hidden={tab !== 'docs'}><WinterConsult {...props} /></div>
    </>
  );
}
