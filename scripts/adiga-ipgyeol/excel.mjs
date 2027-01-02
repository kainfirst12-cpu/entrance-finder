// 어디가 발표자료 취합 엑셀(2021~2025 수시입결) 읽기
import XLSX from "xlsx";
import { clean } from "./campus.mjs";

// full = 2023 시트에만 있는 '대학어디가' 정식 명칭 열
export const SHEETS = {
  "2025 수시입결": { name: 0, track: 1, type: 2, dept: 3, recruit: 4, rate: 5, fill: 6, s50: 7, s70: 8, total: 9, g50: 11, g70: 12, g85: 13, g90: 14, avg: 15 },
  "2024 수시입결": { name: 1, track: 2, type: 3, dept: 4, recruit: 5, rate: 6, fill: 7, s50: 8, s70: 9, total: 10, g50: 11, g70: 12, g90: 13, avg: 16 },
  "2023 수시입결": { full: 0, name: 1, track: 2, type: 3, dept: 4, recruit: 5, rate: 6, fill: 7, s50: 8, s70: 9, total: 10, g50: 11, g70: 12, g90: 13, avg: 16 },
  "2022 수시입결": { name: 0, track: 1, type: 2, dept: 3, recruit: 4, rate: 5, fill: 6, s50: 7, s70: 8, total: 9, g50: 10, g70: 11, g90: 12 },
  "2021 수시입결": { name: 0, track: 1, type: 2, dept: 3, recruit: 4, rate: 5, fill: 6, s50: null, s70: 7, total: 8, g50: 9, g70: 10 },
};

export const num = (s) => {
  const t = String(s ?? "").replace(/,/g, "").replace(/[Xx]$/, "").trim(); // 2021 자료의 마스킹(X) 제거
  if (!t || t === "-" || /미제출|비공개|해당없음|없음/.test(t)) return null;
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
};
// 전형명 정규화: "학생부교과(학생부우수자)"·"학생부우수자전형" → "학생부우수자"
export const normType = (s) => clean(s)
  .replace(/^학생부\s*(교과|종합)\s*[\(\[]?/, "").replace(/[\)\]]$/, "")
  .replace(/전형$/, "").replace(/\s/g, "").toLowerCase();

export function excelRows(wb) {
  const out = [];
  for (const [sheet, c] of Object.entries(SHEETS)) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, defval: "", range: 0 });
    for (const r of aoa.slice(4)) {
      const short = clean(r[c.name]), track = clean(r[c.track]), dept = clean(r[c.dept]);
      if (!short || !dept || !track) continue;
      const total = num(r[c.total]), s70 = num(r[c.s70]);
      out.push({
        year: sheet.slice(0, 4), short, full: c.full != null ? clean(r[c.full]) : "", track, dept, typeName: clean(r[c.type]),
        data: {
          recruit: num(r[c.recruit]), rate: num(r[c.rate]), fill: num(r[c.fill]),
          score50: c.s50 != null ? num(r[c.s50]) : null, score70: s70, scoreTotal: total,
          grade50: num(r[c.g50]), grade70: num(r[c.g70]),
          grade85: c.g85 != null ? num(r[c.g85]) : null, grade90: c.g90 != null ? num(r[c.g90]) : null,
          gradeAvg: c.avg != null ? num(r[c.avg]) : null,
          pct70: s70 != null && total ? Math.round((s70 / total) * 1000) / 10 : null,
        },
      });
    }
  }
  return out;
}
