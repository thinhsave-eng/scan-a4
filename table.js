// Dựng lại dòng, cột từ chữ trong PDF và ghi file Excel. Hàm thuần, kiểm tra bằng: node test.mjs

// items: [{str, x, y, w, h}], y tính từ trên xuống -> các dòng, mỗi dòng gồm các ô cách nhau rõ
export function toLines(items) {
  const lines = [];
  for (const it of items.filter((i) => i.str.trim()).sort((a, b) => a.y - b.y)) {
    const l = lines.at(-1);
    if (l && Math.abs(it.y - l.y) <= 0.4 * Math.max(it.h, l.h)) { l.items.push(it); l.h = Math.max(l.h, it.h); } else lines.push({ y: it.y, h: it.h, items: [it] });
  }
  return lines.map((l) => {
    const cells = [];
    for (const it of l.items.sort((a, b) => a.x - b.x)) {
      const c = cells.at(-1), gap = c ? it.x - c.x1 : Infinity;
      if (gap > 0.7 * l.h) cells.push({ text: it.str, x0: it.x, x1: it.x + it.w });
      else { c.text += (gap > 0.12 * l.h && !/\s$/.test(c.text) && !/^\s/.test(it.str) ? ' ' : '') + it.str; c.x1 = Math.max(c.x1, it.x + it.w); }
    }
    cells.forEach((c) => { c.text = c.text.replace(/\s+/g, ' ').trim(); });
    return { y: l.y, h: l.h, cells };
  });
}

// Đổi sang dạng khối của blocksToText; dòng nhiều ô (bảng) đứng riêng một đoạn
export function linesToBlocks(lines) {
  const paragraphs = [];
  let prev = null;
  for (const l of lines) {
    const line = { text: l.cells.map((c) => c.text).join('    '), bbox: { x0: l.cells[0].x0, x1: l.cells.at(-1).x1 } };
    const joins = prev && l.cells.length === 1 && prev.cells.length === 1 && l.y - prev.y < 2 * Math.max(l.h, prev.h);
    if (joins) paragraphs.at(-1).lines.push(line); else paragraphs.push({ lines: [line] });
    prev = l;
  }
  return [{ paragraphs }];
}

// "1.234.567", "1,234,567.50", "(1.200)" -> số; mã số, số tài khoản, ngày tháng -> null (giữ dạng chữ)
export function parseNumber(s) {
  let t = s.trim(), sign = 1;
  if (/^\(.*\)$/.test(t)) { sign = -1; t = t.slice(1, -1).trim(); } else if (/^-/.test(t)) { sign = -1; t = t.slice(1).trim(); }
  if (/^(0|[1-9]\d{0,8})$/.test(t)) return sign * t;
  let m = t.match(/^([1-9]\d{0,2}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d{1,4}))?$/);
  if (m) return sign * Number(m[1].replace(/[.,]/g, '') + (m[3] ? '.' + m[3] : ''));
  m = t.match(/^(0|[1-9]\d{0,8})[.,](\d{1,2}|\d{4})$/);
  return m ? sign * Number(`${m[1]}.${m[2]}`) : null;
}

// Các dòng -> hàng của bảng tính. Cột suy ra từ những dòng có từ 3 ô trở lên
export function linesToRows(lines) {
  const isTab = (l) => l.cells.length >= 3, over = (a, b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const cols = [];
  for (const l of lines.filter(isTab).sort((a, b) => b.cells.length - a.cells.length)) for (const c of l.cells) {
    const hit = cols.filter((k) => over(k, c) > 0);
    if (!hit.length) cols.push({ x0: c.x0, x1: c.x1 });
    else if (hit.length === 1) { hit[0].x0 = Math.min(hit[0].x0, c.x0); hit[0].x1 = Math.max(hit[0].x1, c.x1); } // ô vắt qua nhiều cột thì không nới cột
  }
  cols.sort((a, b) => a.x0 - b.x0);
  if (!cols.length) return lines.map((l) => ({ cells: [l.cells.map((c) => c.text).join('  ')], table: false }));
  const first = lines.findIndex(isTab), last = lines.findLastIndex(isTab);
  return lines.map((l, n) => {
    const cells = Array(cols.length).fill('');
    for (const c of l.cells) {
      const o = cols.map((k) => over(k, c)), hits = o.filter((v) => v > 0).length;
      const i = hits > 1 && !isTab(l) ? o.findIndex((v) => v > 0) : o.indexOf(Math.max(...o)); // tiêu đề dài đặt ở cột đầu nó chạm
      cells[i] += (cells[i] && ' ') + c.text;
    }
    return { cells, table: n >= first && n <= last, head: n === first && cells.every((c) => parseNumber(c) === null) };
  });
}

const esc = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = (i) => (i > 25 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
// sheets: [{name, rows}] -> các file bên trong .xlsx, kẻ bảng tone xanh, in vừa bề ngang A4, có số trang
export function xlsxParts(sheets) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const side = ['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FF9DB8DC"/></${s}>`).join('');
  const xf = (num, font, fill, border, al = '') => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${al}/></xf>`;
  const parts = {
    '[Content_Types].xml': `${head}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${P}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    // kiểu ô: 0 thường, 1 chữ trong bảng, 2 số nguyên, 3 số lẻ, 4 tiêu đề, 5 số nguyên và 6 số lẻ ngoài bảng
    'xl/styles.xml': `${head}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Times New Roman"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F4FA8"/></patternFill></fill></fills><borders count="2"><border/><border>${side}</border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7">${xf(0, 0, 0, 0)}${xf(0, 0, 0, 1, ' wrapText="1"')}${xf(3, 0, 0, 1)}${xf(4, 0, 0, 1)}${xf(0, 1, 2, 1, ' horizontal="center" wrapText="1"')}${xf(3, 0, 0, 0)}${xf(4, 0, 0, 0)}</cellXfs></styleSheet>`,
  };
  sheets.forEach((s, i) => {
    const n = Math.max(1, ...s.rows.map((r) => r.cells.length));
    const width = (c) => Math.min(48, Math.max(8, ...s.rows.filter((r) => r.table || n === 1).map((r) => (r.cells[c] ?? '').length + 3)));
    const rows = s.rows.map((r, y) => `<row r="${y + 1}">${r.cells.map((v, x) => {
      const at = `${colName(x)}${y + 1}`, num = r.head ? null : parseNumber(v), dec = num !== null && !Number.isInteger(num);
      if (num !== null) return `<c r="${at}" s="${(r.table ? 2 : 5) + dec}"><v>${num}</v></c>`;
      if (!v) return r.table ? `<c r="${at}" s="${r.head ? 4 : 1}"/>` : '';
      return `<c r="${at}" s="${r.head ? 4 : r.table ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    parts[`xl/worksheets/sheet${i + 1}.xml`] = `${head}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><cols>${Array.from({ length: n }, (_, c) => `<col min="${c + 1}" max="${c + 1}" width="${width(c)}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData><pageMargins left="0.5" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${n > 5 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;CTrang &amp;P/&amp;N</oddFooter></headerFooter></worksheet>`;
  });
  return parts;
}
