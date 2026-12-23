// Hàm thuần, không đụng giao diện. Kiểm tra bằng: node test.mjs
export function safeName(s, fallback = 'Scan') {
  const n = String(s).normalize('NFC').trim().replace(/\.(pdf|docx)$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ')
    .trim().replace(/^\.+|\.+$/g, '').slice(0, 120).trim();
  return n || fallback;
}

export function defaultName(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `Scan_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

// "1-3, 5" -> [[1,3],[5,5]]; sai thì ném lỗi có lời giải thích
export function parseRanges(text, total) {
  const parts = text.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Cậu nhập khoảng trang cần tách, ví dụ 1-3, 5');
  return parts.map((p) => {
    const m = p.match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!m) throw new Error(`"${p}" không đúng dạng. Ví dụ đúng: 1-3, 5`);
    const a = +m[1], b = +(m[2] ?? m[1]);
    if (a < 1 || b > total || a > b) throw new Error(`"${p}" không hợp lệ, file có ${total} trang`);
    return [a, b];
  });
}

// Nối các dòng OCR thành đoạn: dòng trải gần hết từ lề trái sang lề phải thì coi như còn tiếp
export function blocksToText(blocks) {
  const paras = [];
  const lines = blocks.flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
  const right = Math.max(0, ...lines.map((l) => l.bbox.x1));
  const left = Math.min(right, ...lines.map((l) => l.bbox.x0));
  for (const b of blocks) for (const p of b.paragraphs) {
    let cur = '';
    for (const l of p.lines) {
      cur += (cur && ' ') + l.text.trim();
      const gap = (right - left) * 0.12;
      if (l.bbox.x1 < right - gap || l.bbox.x0 > left + gap) { paras.push(cur); cur = ''; }
    }
    if (cur) paras.push(cur);
  }
  return paras.filter(Boolean).join('\n');
}

const esc = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// texts: nội dung từng trang -> các file bên trong .docx (khổ A4, Times New Roman 13)
export function docxParts(texts) {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const body = texts.map((t, i) => t.split('\n').map((line, j) =>
    `<w:p>${i && !j ? '<w:pPr><w:pageBreakBefore/></w:pPr>' : ''}<w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`).join('')).join('');
  return {
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml': `${head}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    'word/document.xml': `${head}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="851" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  };
}
