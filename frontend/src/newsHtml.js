// 📰 소식 글 → HTML. 쉬운 서식(제목·표·목록·점검표·상자)을 남색·금색 문서로 그린다.
// 관리자 미리보기·학생 화면·내려받는 HTML 파일이 모두 이 함수 하나를 쓴다.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = (s) => esc(s)
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

const CHECK = /^[-*] \[ ?\]\s+/;
const BULLET = /^[-*]\s+(?!\[ ?\]\s)/;
const NUM = /^\d+\.\s+/;

export function newsBodyHtml(md) {
  const L = String(md || '').replace(/\r\n/g, '\n').split('\n').map((l) => l.trim());
  let out = '', i = 0;
  const take = (re) => { const a = []; while (i < L.length && re.test(L[i])) a.push(L[i++]); return a; };
  const items = (re) => take(re).map((l) => `<li>${inline(l.replace(re, ''))}</li>`).join('');
  while (i < L.length) {
    const t = L[i];
    if (!t) { i++; continue; }
    if (/^-{3,}$/.test(t)) { out += '<hr>'; i++; continue; }
    const h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const n = Math.min(h[1].length + 1, 4); out += `<h${n}>${inline(h[2])}</h${n}>`; i++; continue; }
    if (t.startsWith('|')) {
      const rows = take(/^\|/).filter((l) => !/^\|[\s:|-]+$/.test(l)).map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
      if (!rows.length) continue;
      const head = rows.shift();
      out += `<div class="tw"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>`
        + rows.map((r) => `<tr>${r.map((c, k) => `<td data-h="${esc(head[k] || '')}">${inline(c)}</td>`).join('')}</tr>`).join('') + '</tbody></table></div>';
      continue;
    }
    if (t.startsWith('>')) { out += `<div class="box">${take(/^>/).map((l) => `<p>${inline(l.replace(/^>\s?/, ''))}</p>`).join('')}</div>`; continue; }
    if (CHECK.test(t)) { out += `<ul class="check">${items(CHECK)}</ul>`; continue; }
    if (BULLET.test(t)) { out += `<ul>${items(BULLET)}</ul>`; continue; }
    if (NUM.test(t)) { out += `<ol>${items(NUM)}</ol>`; continue; }
    out += `<p>${inline(t)}</p>`; i++;
  }
  return out;
}

export const NEWS_CSS = `
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:#fff;color:#26313e;font:16px/1.75 Pretendard,'Apple SD Gothic Neo','Malgun Gothic','맑은 고딕',sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:760px;margin:0 auto;padding:24px 20px 32px}
header{border-bottom:2px solid #C9A45C;padding-bottom:16px;margin-bottom:22px}
header span{font-size:13px;color:#5c6b7c}h1{font-size:27px;line-height:1.35;color:#0E1A33;margin:4px 0 6px;text-wrap:balance}header p{margin:0;color:#48566a}
h2{font-size:20px;line-height:1.4;color:#0E1A33;margin:34px 0 10px}h3,h4{font-size:17px;color:#0E1A33;margin:24px 0 8px}
p{margin:0 0 12px}ul,ol{margin:0 0 14px;padding-left:22px}li{margin:5px 0}a{color:#1d5fb8}b{color:#0E1A33}
hr{border:0;border-top:1px solid #d7dfea;margin:24px 0}img{max-width:100%;height:auto}
.box{background:#F3F5F9;border:1px solid #d7dfea;border-radius:10px;padding:14px 18px;margin:0 0 16px}.box p{margin:4px 0}
.tw{overflow-x:auto;margin:0 0 16px}table{border-collapse:collapse;width:100%;font-size:15px;line-height:1.6}
th{background:#0E1A33;color:#fff;text-align:left;font-weight:600}th,td{border:1px solid #d7dfea;padding:8px 11px;vertical-align:top}td:first-child{background:#F3F5F9;font-weight:600}
ul.check{list-style:none;padding:0}ul.check li{position:relative;padding-left:28px}ul.check li:before{content:'';position:absolute;left:2px;top:6px;width:15px;height:15px;border:1.5px solid #0E1A33;border-radius:3px}
@media(max-width:560px){main{padding:18px 16px 26px}h1{font-size:23px}table,tbody,tr,td{display:block}thead{display:none}tr{border:1px solid #d7dfea;border-radius:8px;margin-bottom:10px;overflow:hidden}
td{border:0;border-top:1px solid #e8edf4;padding:7px 12px}td:first-child{border-top:0}td:before{content:attr(data-h);display:block;font-size:12.5px;font-weight:400;color:#5c6b7c}}
@media print{main{max-width:none;padding:0}h2{break-after:avoid}tr,.box{break-inside:avoid}body{font-size:11pt}th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

export function newsDate(d) {
  const x = d ? new Date(d) : null;
  return x && !Number.isNaN(+x) ? `${x.getFullYear()}. ${x.getMonth() + 1}. ${x.getDate()}.` : '';
}

/** 글 하나 → 완성된 HTML 문서. format 'html' 이면 올린 문서를 그대로 쓴다(링크만 새 창). */
export function newsDocument(n) {
  if (n.format === 'html') {
    const base = '<base target="_blank">', src = String(n.body || '');
    return /<head[^>]*>/i.test(src) ? src.replace(/<head[^>]*>/i, (m) => m + base)
      : `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">${base}<style>${NEWS_CSS}</style></head><body><main>${src}</main></body></html>`;
  }
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(n.title || '소식')}</title><style>${NEWS_CSS}</style></head>
<body><main><header><span>${[n.kind, newsDate(n.published_at)].filter(Boolean).map(esc).join(' · ')}</span><h1>${esc(n.title || '')}</h1>${n.summary ? `<p>${esc(n.summary)}</p>` : ''}</header>
${newsBodyHtml(n.body)}</main></body></html>`;
}
