// Nén, chuyển đổi, thêm lớp chữ cho PDF
import { $, on, job, toBlob, askSave, sizeText } from './ui.js';
import { openDoc, pdfLib, renderPdf, crop, place, signedNote, zip } from './pdfkit.js';
import { ocrWorker } from './ocr.js';
import { safeName, blocksToText, docxParts } from './util.js';
import { toLines, linesToBlocks, linesToRows, parseNumber, xlsxParts } from './table.js';

const picked = {};
async function pick(key, f) { // key: tiền tố id của công cụ
  const info = $(key + 'Info'), btn = $(key + 'Go');
  btn.disabled = true; info.textContent = `Đang mở "${f.name}"…`; $(key + 'Msg').textContent = '';
  picked[key]?.view.destroy(); delete picked[key];
  try {
    const d = picked[key] = await openDoc(f);
    info.textContent = `${d.name}: ${d.n} trang, ${sizeText(d.size)}${d.signed && key !== 'd' ? '\n' + signedNote(d.name) : ''}`;
    btn.disabled = false;
  } catch (e) { console.error(e); info.textContent = e.message; }
}
for (const key of ['n', 'd', 'o']) on(key + 'In', (e) => { const f = e.target.files[0]; e.target.value = ''; return f && pick(key, f); }, 'change');
const checked = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const nameOf = (d) => safeName(d.name).replace(/\.\w{3,4}$/, '');

/* ---------- Nén: vẽ lại từng trang thành ảnh JPG ---------- */
const LEVEL = { nhe: [200, 0.8], vua: [150, 0.65], manh: [105, 0.5] }; // điểm ảnh/inch, chất lượng
job('nGo', 'nMsg', async (say) => {
  const d = picked.n, [dpi, q] = LEVEL[checked('nLevel')], { PDFDocument } = await pdfLib(), out = await PDFDocument.create();
  for (let i = 1; i <= d.n; i++) {
    say(`Đang nén trang ${i}/${d.n}…`);
    const pg = await d.view.getPage(i), v = pg.getViewport({ scale: 1 }), c = await renderPdf(pg, dpi / 72);
    const im = await out.embedJpg(await (await toBlob(c, q)).arrayBuffer()); c.width = 0;
    out.addPage([v.width, v.height]).drawImage(im, { x: 0, y: 0, width: v.width, height: v.height });
  }
  const data = await out.save();
  if (data.length >= d.size * 0.95) { say(`File này vốn đã gọn (${sizeText(d.size)}), nén ở mức này không nhẹ hơn. Cậu thử mức mạnh hơn hoặc dùng luôn file gốc.`); return; }
  say(`${sizeText(d.size)} còn ${sizeText(data.length)}, giảm ${Math.round(100 - data.length / d.size * 100)}%. Trang đã thành ảnh nên không bôi đen chép chữ được.`);
  askSave([{ name: `${nameOf(d)}_nen`, ext: 'pdf', data }]);
});

/* ---------- Chuyển đổi ---------- */
async function linesOf(pg) {
  const v = pg.getViewport({ scale: 1 }), { items } = await pg.getTextContent();
  return toLines(items.map((t) => {
    const [x, y] = v.convertToViewportPoint(t.transform[4], t.transform[5]);
    return { str: t.str, x, y, w: t.width, h: Math.hypot(t.transform[2], t.transform[3]) || t.height };
  }));
}
const hasText = (lines) => lines.reduce((s, l) => s + l.cells.reduce((a, c) => a + c.text.length, 0), 0) >= 30; // ít hơn coi là trang scan
const ocrScale = (pg) => { const v = pg.getViewport({ scale: 1 }); return 3000 / Math.max(v.width, v.height); };

const TO = {
  async jpg(d, say, ext = 'jpg') {
    const files = {};
    for (let i = 1; i <= d.n; i++) {
      say(`Đang xuất trang ${i}/${d.n}…`);
      const c = await renderPdf(await d.view.getPage(i), 200 / 72), b = await toBlob(c, 0.9, ext === 'png' ? 'image/png' : 'image/jpeg'); c.width = 0;
      files[`${nameOf(d)}_trang ${String(i).padStart(String(d.n).length, '0')}.${ext}`] = new Uint8Array(await b.arrayBuffer());
    }
    say(`Đã xuất ${d.n} ảnh.`);
    const [[name, data]] = Object.entries(files);
    askSave([d.n === 1 ? { name: name.slice(0, -4), ext, data } : { name: `${nameOf(d)}_anh`, ext: 'zip', data: await zip(files) }]);
  },
  png: (d, say) => TO.jpg(d, say, 'png'),
  async docx(d, say) {
    const texts = []; let worker, scanned = 0;
    try {
      for (let i = 1; i <= d.n; i++) {
        say(`Đang đọc trang ${i}/${d.n}…`);
        const pg = await d.view.getPage(i), lines = await linesOf(pg);
        if (hasText(lines)) { texts.push(blocksToText(linesToBlocks(lines))); continue; }
        scanned++;
        worker ??= await ocrWorker('vie', (p) => say(`Đang nhận diện chữ trang ${texts.length + 1}/${d.n}: ${p}%`));
        const c = await renderPdf(pg, ocrScale(pg)), { data } = await worker.recognize(await toBlob(c, 0.95), {}, { blocks: true }); c.width = 0;
        texts.push(blocksToText(data.blocks ?? []));
      }
    } finally { await worker?.terminate(); }
    say(`Đã chuyển ${d.n} trang${scanned ? `, trong đó ${scanned} trang scan phải nhận diện chữ` : ''}. Bảng biểu và bố cục cần chỉnh lại. Cậu đối chiếu số tiền, ngày tháng với bản gốc.`);
    askSave([{ name: nameOf(d), ext: 'docx', data: await zip(docxParts(texts)) }]);
  },
  async xlsx(d, say) {
    const sheets = [], skipped = []; let nums = 0;
    for (let i = 1; i <= d.n; i++) {
      say(`Đang đọc trang ${i}/${d.n}…`);
      const lines = await linesOf(await d.view.getPage(i));
      if (!hasText(lines)) { skipped.push(i); continue; }
      const rows = linesToRows(lines); sheets.push({ name: `Trang ${i}`, rows });
      nums += rows.reduce((s, r) => s + r.cells.filter((c) => parseNumber(c) !== null).length, 0);
    }
    if (!sheets.length) throw new Error('File này là bản scan, chưa chuyển sang Excel được. Cậu dùng bản PDF xuất từ phần mềm nhé.');
    say(`Đã chuyển ${sheets.length} trang, mỗi trang một sheet, có ${nums} ô số.${skipped.length ? ` Bỏ qua trang scan: ${skipped.join(', ')}.` : ''} Cậu cộng lại các cột tiền để đối chiếu với tổng trên bản gốc.`);
    askSave([{ name: nameOf(d), ext: 'xlsx', data: await zip(xlsxParts(sheets)) }]);
  },
};
job('dGo', 'dMsg', (say) => TO[checked('dTo')](picked.d, say));

/* ---------- Thêm lớp chữ ẩn ---------- */
job('oGo', 'oMsg', async (say) => {
  const d = picked.o, { PDFDocument, degrees } = await pdfLib();
  const out = await PDFDocument.load(await d.lib.save()); // làm trên bản sao để chạy lại không bị chồng hai lớp chữ
  let worker, done = 0, low = 0;
  try {
    for (let i = 0; i < d.n; i++) {
      const pg = await d.view.getPage(i + 1);
      if (hasText(await linesOf(pg))) continue;
      say(`Đang chuẩn bị trang ${i + 1}/${d.n}…`);
      worker ??= await ocrWorker($('oLang').value, (p) => say(`Đang đọc trang ${$('oMsg').dataset.at}/${d.n}: ${p}%`));
      $('oMsg').dataset.at = i + 1;
      const c = await renderPdf(pg, ocrScale(pg)), { data } = await worker.recognize(await toBlob(c, 0.95), { pdfTextOnly: true }, { pdf: true }); c.width = 0;
      const [layer] = await out.embedPdf(new Uint8Array(data.pdf)), p = out.getPage(i), { W, H } = crop(p), q = place(p, 0, 0);
      p.drawPage(layer, { x: q.x, y: q.y, width: W, height: H, rotate: degrees(q.r) });
      done++; if (data.confidence < 80) low++;
    }
  } finally { await worker?.terminate(); }
  if (!done) { say('Mọi trang trong file này đã có chữ, cậu tìm kiếm được luôn, không cần thêm.'); return; }
  say(`Đã thêm lớp chữ cho ${done} trang.${low ? ` Có ${low} trang mờ, chữ chép ra dễ sai.` : ''} Chữ nhận diện chỉ để tìm và chép, cậu vẫn đối chiếu số với hình.`);
  askSave([{ name: `${nameOf(d)}_co chu`, ext: 'pdf', data: await out.save() }]);
});
// Nhận file từ phần Quét
export function findable(file) { location.hash = 'timchu'; return pick('o', file); }
