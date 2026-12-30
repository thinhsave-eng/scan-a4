// Dùng chung cho các công cụ PDF: mở file, vẽ trang, đặt hình lên trang
import { load, toBlob, toCanvas, isPdf } from './ui.js';

export const norm = (a) => ((a % 360) + 360) % 360;
export const pdfLib = () => load('./lib/pdf-lib.esm.min.js');
// Chữ ký số luôn có /ByteRange nằm ngoài phần nén của PDF
export const isSigned = (u8) => /\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(u8));
export const signedNote = (names) => `File có chữ ký số: ${names}.\nBản xuất ra từ đây không còn giá trị chữ ký số. Giữ và gửi file gốc khi cần bản có giá trị pháp lý.`;

export async function addImage(doc, blob) { // mỗi ảnh một trang A4
  const im = await doc.embedJpg(await blob.arrayBuffer()), land = im.width > im.height;
  const [W, H] = land ? [841.89, 595.28] : [595.28, 841.89], k = Math.min(W / im.width, H / im.height);
  doc.addPage([W, H]).drawImage(im, { x: (W - im.width * k) / 2, y: (H - im.height * k) / 2, width: im.width * k, height: im.height * k });
}
export async function openView(data, name, password) {
  const js = await load('./lib/pdfjs/pdf.min.mjs'), base = new URL('lib/pdfjs/', location.href).href;
  js.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  return js.getDocument({ data, password, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/' }).promise.catch((e) => {
    throw new Error(e.name === 'PasswordException' ? `"${name}" đang đặt mật khẩu. Mở khóa file ở mục Mở khóa PDF trước` : `Không đọc được "${name}"`);
  });
}
// Ảnh được đổi thành PDF một trang để các công cụ xử lý như nhau
export async function openDoc(f) {
  const { PDFDocument } = await pdfLib();
  let u8, lib;
  if (isPdf(f)) u8 = new Uint8Array(await f.arrayBuffer());
  else { const d = await PDFDocument.create(); await addImage(d, await toBlob(await toCanvas(f, 2400))); u8 = await d.save(); }
  try { lib = await PDFDocument.load(u8, { updateMetadata: false }); } catch (e) {
    throw new Error(/encrypt/i.test(e.message) ? `"${f.name}" đang đặt mật khẩu hoặc bị chặn quyền. Mở khóa file ở mục Mở khóa PDF trước` : `Không đọc được "${f.name}"`);
  }
  const signed = isSigned(u8);
  return { name: f.name, size: f.size, n: lib.getPageCount(), lib, signed, view: await openView(u8, f.name) };
}
export async function renderPdf(pg, scale, rotation = pg.rotate) {
  const v = pg.getViewport({ scale: 1, rotation }), k = Math.min(scale, 4000 / Math.max(v.width, v.height)); // iPhone giới hạn cỡ canvas
  const viewport = pg.getViewport({ scale: k, rotation }), c = document.createElement('canvas');
  c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
  await pg.render({ canvasContext: c.getContext('2d'), viewport }).promise;
  pg.cleanup();
  return c;
}

// Khổ trang theo mắt nhìn, vì trang có thể đã xoay hoặc bị cắt lề
export const crop = (pg) => { const c = pg.getCropBox(), r = norm(pg.getRotation().angle); return { c, r, W: r % 180 ? c.height : c.width, H: r % 180 ? c.width : c.height }; };
// Tọa độ theo mắt nhìn (gốc trái dưới) sang tọa độ PDF
export function place(pg, vx, vy) {
  const { c, r } = crop(pg), W = c.width, H = c.height;
  const [x, y] = r === 90 ? [W - vy, vx] : r === 180 ? [W - vx, H - vy] : r === 270 ? [vy, H - vx] : [vx, vy];
  return { x: c.x + x, y: c.y + y, r };
}
// Vẽ chữ bằng canvas để đủ dấu tiếng Việt mà không phải nhúng font. Cỡ chữ 120, cao 190 (có khung 230)
export function textPng(txt, color, { frame = false, bold = true } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = `${bold ? 'bold ' : ''}120px "Times New Roman",serif`;
  g.font = font; c.width = Math.ceil(g.measureText(txt).width + (frame ? 90 : 20)); c.height = frame ? 230 : 190;
  g.font = font; g.fillStyle = g.strokeStyle = color; g.textAlign = 'center';
  g.fillText(txt, c.width / 2, frame ? 160 : 145);
  if (frame) { g.lineWidth = 9; g.strokeRect(6, 6, c.width - 12, c.height - 12); }
  return { url: c.toDataURL('image/png'), ar: c.width / c.height };
}
export async function zip(files) { // {tên: dữ liệu}
  const { zipSync, strToU8 } = await load('./lib/fflate.js');
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
}
