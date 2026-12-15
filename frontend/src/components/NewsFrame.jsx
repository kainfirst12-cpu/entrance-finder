import { useEffect, useMemo, useRef } from 'react';
import { newsDocument } from '../newsHtml';

// 소식 글을 앱과 떨어진 틀(iframe) 안에 그린다 — 올린 HTML 의 스타일이 앱 화면을 깨지 않고, 스크립트는 실행되지 않는다.
// allow-same-origin 은 높이를 재려고 필요하다. ⚠ allow-scripts 를 함께 넣으면 격리가 풀리므로 절대 추가하지 말 것.
export default function NewsFrame({ item }) {
  const ref = useRef(null);
  const doc = useMemo(() => newsDocument(item), [item]);
  const fit = () => {
    const f = ref.current, b = f?.contentDocument?.body;
    if (!b) return;
    const h = `${Math.ceil(Math.max(b.getBoundingClientRect().height, b.offsetHeight)) + 24}px`;
    if (f.style.height !== h) f.style.height = h;
  };
  useEffect(() => { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }, []);
  return (
    <iframe ref={ref} title={item.title || '소식'} srcDoc={doc} onLoad={fit}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      style={{ width: '100%', height: 300, border: 0, display: 'block', background: '#fff' }} />
  );
}
