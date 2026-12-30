// Dùng chung cho mọi công cụ: chuyển màn hình, thông báo, đọc ảnh, lưu file
import { safeName } from './util.js';

export const $ = (id) => document.getElementById(id);
export const PDF = 'application/pdf';
const OOXML = 'application/vnd.openxmlformats-officedocument.';
const TYPES = { pdf: PDF, docx: OOXML + 'wordprocessingml.document', xlsx: OOXML + 'spreadsheetml.sheet', jpg: 'image/jpeg', png: 'image/png', zip: 'application/zip' };

let toastTimer;
export function toast(msg) {
  $('toast').textContent = msg; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}
export const on = (id, fn, ev = 'click') => $(id).addEventListener(ev, async (e) => {
  try { await fn(e); } catch (err) { console.error(err); toast(err.message || 'Có lỗi xảy ra, vui lòng thử lại'); }
});
// Việc chạy lâu: khóa nút, báo tiến độ và lỗi ngay dưới nút
export const job = (btn, msg, fn) => on(btn, async () => {
  const say = (t) => { $(msg).textContent = t; };
  $(btn).disabled = true;
  try { await fn(say); } catch (e) { console.error(e); say(e.message || 'Có lỗi xảy ra, vui lòng thử lại'); } finally { $(btn).disabled = false; }
});
// Thư viện nặng chỉ nạp khi cần
export const load = (src) => import(src).catch(() => { throw new Error('Chưa tải được thư viện. Kiểm tra mạng rồi thử lại'); });
export const isPdf = (f) => f.type === PDF || /\.pdf$/i.test(f.name);
export const sizeText = (n) => (n < 1e6 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`);

export const toBlob = (c, q = 0.88, type = 'image/jpeg') => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Máy hết bộ nhớ. Lưu bớt trang rồi thử lại'))), type, q));
export async function toCanvas(blob, max = 3500) {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = url;
    await im.decode().catch(() => { throw new Error('Không đọc được ảnh này'); });
    const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
export const fullQuad = (c) => [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }];

/* ---------- Lưu file, đổi tên ---------- */
// files: [{name, ext, data}]. Tạo xong mới hiện nút lưu vì iPhone chỉ cho chia sẻ ngay sau khi chạm.
let toSave = [];
export function askSave(files) {
  toSave = files;
  const pdf = files.length === 1 && files[0].ext === 'pdf', want = printNext; printNext = false;
  if (want && pdf) { printPdf(files[0].data); return; }
  $('names').replaceChildren(...files.map((f) => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.value = f.name; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Tên file'); i.enterKeyHint = 'done';
    f.input = i; l.append(i, '.' + f.ext); return l;
  }));
  $('savePrint').hidden = !pdf;
  $('saveMsg').textContent = want ? 'Chỉ in được khi xuất thành một file PDF' : pdf && matchMedia('(pointer:coarse)').matches ? 'Để in: bấm Lưu, rồi chọn In trong bảng chia sẻ' : '';
  $('save').showModal();
}
$('save').querySelector('form').addEventListener('submit', (e) => { if (e.submitter?.value !== 'cancel') { e.preventDefault(); $('saveGo').click(); } });
$('names').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
on('saveGo', async () => {
  const used = new Set();
  const list = toSave.map((f) => {
    const base = safeName(f.input.value, f.name); let n = base, i = 2;
    while (used.has(n.toLowerCase() + f.ext)) n = `${base} (${i++})`;
    used.add(n.toLowerCase() + f.ext); f.input.value = n;
    return new File([f.data], `${n}.${f.ext}`, { type: TYPES[f.ext] });
  });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: list })) {
    try { await navigator.share({ files: list }); $('save').close(); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  for (const f of list) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    await new Promise((r) => setTimeout(r, 300));
  }
  $('saveMsg').textContent = 'Đã gửi file vào mục Tải về';
});

/* ---------- In ---------- */
// Nút data-print="id" chạy đúng việc của nút xuất đó, xong thì in thay vì hỏi lưu. Điện thoại in qua bảng chia sẻ nên ẩn các nút này
let printNext = false;
function printPdf(data) {
  document.querySelector('iframe')?.remove();
  const f = document.createElement('iframe'), url = URL.createObjectURL(new Blob([data], { type: PDF }));
  f.title = 'Bản in'; f.className = 'printer'; f.src = url;
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.error(e); window.open(url); } };
  document.body.append(f);
}
on('savePrint', () => printPdf(toSave[0].data));
document.addEventListener('click', () => { printNext = false; }, true);
document.querySelectorAll('[data-print]').forEach((b) => {
  const go = $(b.dataset.print), sync = () => { b.disabled = go.disabled; };
  new MutationObserver(sync).observe(go, { attributeFilter: ['disabled'] }); sync();
  b.addEventListener('click', () => { go.click(); printNext = true; });
});

// Việc đang dở của từng công cụ, để nhắc trước khi đóng trang
export const unsaved = new Set();
addEventListener('beforeunload', (e) => { if (unsaved.size) e.preventDefault(); });

/* ---------- Kéo thả file ---------- */
// Thả ở đâu trong màn hình cũng được; thiếu đoạn này trình duyệt sẽ rời trang để mở file. viewTools tự nhận file trong tools.js
const hasFiles = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.add('dragging'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => {
  document.body.classList.remove('dragging');
  if (!hasFiles(e)) return;
  e.preventDefault();
  const view = document.querySelector('main:not([hidden])'), all = 'input[type=file]';
  if (view.id === 'viewTools') return;
  const input = e.target.closest('label.btn, .card')?.querySelector(all) ?? (view.id === 'viewScan' ? $('imgIn') : view.querySelector(all));
  if (!input || input.disabled) return;
  input.files = e.dataTransfer.files; input.dispatchEvent(new Event('change'));
});

/* ---------- Chuyển màn hình ---------- */
// Mỗi ô ở màn hình chính là một liên kết #tên, nên nút Quay lại của trình duyệt dùng được
export const routes = {
  quet: ['viewScan', 'Quét văn bản'],
  cccd: ['viewCard', 'CCCD 2 mặt', 'Chụp hoặc chọn ảnh hai mặt thẻ, app ghép vào một trang A4 đúng kích thước thật để in.'],
  timchu: ['viewFind', 'PDF tìm được chữ', 'Thêm lớp chữ ẩn lên bản scan để tìm kiếm và chép được. Hình trang giữ nguyên.'],
  gop: ['viewTools', 'Gộp file', 'Chọn nhiều PDF hoặc ảnh, sắp thứ tự trang rồi gộp thành một PDF.'],
  tach: ['viewTools', 'Tách file', 'Chọn PDF, nhập khoảng trang, mỗi khoảng thành một file.'],
  trang: ['viewTools', 'Sắp xếp trang', 'Đổi thứ tự, xoay, xóa từng trang rồi xuất ra file mới.'],
  so: ['viewTools', 'Đánh số, đóng dấu', 'Thêm số trang và dấu chữ như BẢN SAO vào mọi trang.'],
  anh: ['viewTools', 'Ảnh sang PDF', 'Chọn ảnh, mỗi ảnh thành một trang A4.'],
  chim: ['viewTools', 'Dấu chìm', 'Thêm chữ mờ như BẢN SAO, NỘI BỘ lên mọi trang. Chọn nội dung, màu, độ đậm rồi xuất.'],
  dien: ['viewFill', 'Sửa, điền, ký PDF', 'Sửa chữ có sẵn, thêm chữ, chữ ký, che trắng, tô sáng, khoanh vùng hoặc xóa hẳn thông tin mật.'],
  khoa: ['viewLock', 'Đặt mật khẩu', 'Khóa file trước khi gửi. Chỉ người có mật khẩu mới mở được.'],
  mokhoa: ['viewUnlock', 'Mở khóa PDF', 'Lưu một bản không còn mật khẩu, không bị chặn in, sao chép. Chỉ dùng với file mình có quyền sử dụng.'],
  sosanh: ['viewCompare', 'So sánh hai bản', 'Tìm chỗ bị sửa giữa hai bản PDF hoặc Word: con số, điều khoản, câu thêm hoặc bỏ.'],
  nen: ['viewShrink', 'Nén PDF', 'Giảm dung lượng để gửi thư. Hiệu quả nhất với file scan.'],
  doi: ['viewConvert', 'Chuyển đổi PDF', 'Chuyển PDF sang Word, Excel hoặc ảnh.'],
};
function show() {
  const [id, title, help] = routes[location.hash.slice(1)] ?? ['home', 'PDF KIT'];
  document.querySelectorAll('main').forEach((m) => { m.hidden = m.id !== id; });
  $('bar').hidden = id !== 'viewScan'; $('back').hidden = id === 'home';
  $('title').textContent = title; $('theme').hidden = id !== 'home';
  const h = $(id).querySelector('.help'); if (h) h.textContent = help;
  scrollTo(0, 0);
}
addEventListener('hashchange', show);
show();

/* ---------- Tìm công cụ ---------- */
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const tiles = [...document.querySelectorAll('.tiles a')].map((a) => [a, plain(`${a.textContent} ${a.dataset.k ?? ''}`)]);
on('find', () => {
  const q = plain($('find').value).split(/\s+/).filter(Boolean);
  for (const [a, t] of tiles) a.hidden = !q.every((w) => t.includes(w));
  document.querySelectorAll('.tiles').forEach((g) => { g.hidden = g.previousElementSibling.hidden = !g.querySelector('a:not([hidden])'); });
  $('none').hidden = tiles.some(([a]) => !a.hidden);
}, 'input');
$('find').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('.tiles a:not([hidden])')?.click(); });
