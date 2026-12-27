// Điền chữ, ngày, dấu tích, ảnh chữ ký lên PDF
import { $, on, job, toCanvas, askSave, unsaved } from './ui.js';
import { openDoc, pdfLib, renderPdf, crop, place, textPng, signedNote } from './pdfkit.js';
import { safeName } from './util.js';

let doc = null, page = 0, items = [], cur = null, run = 0;
// Mỗi mục là một ảnh: x, y, w tính theo tỷ lệ khổ trang (gốc trái trên) nên màn hình và file xuất ra khớp nhau
const size = () => crop(doc.lib.getPage(page));

async function show() {
  const me = ++run, c = await renderPdf(await doc.view.getPage(page + 1), 1500 / Math.max(size().W, size().H));
  if (me !== run) return;
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Trang ${page + 1}`);
  $('fPage').replaceChildren(c);
  $('fNo').textContent = `Trang ${page + 1}/${doc.n}`; $('fPrev').disabled = page === 0; $('fNext').disabled = page === doc.n - 1;
  select(null);
}
function draw() {
  $('fItems').replaceChildren(...items.filter((it) => it.page === page).map((it) => {
    const b = document.createElement('button'), im = new Image();
    im.src = it.url; im.alt = ''; im.draggable = false; b.append(im); b.type = 'button';
    b.setAttribute('aria-label', it.text ? `Chữ: ${it.text}` : 'Ảnh chữ ký'); b.setAttribute('aria-pressed', it === cur);
    const pos = () => { b.style.left = `${it.x * 100}%`; b.style.top = `${it.y * 100}%`; b.style.width = `${it.w * 100}%`; };
    const to = (x, y) => { it.x = Math.min(0.98, Math.max(0, x)); it.y = Math.min(0.98, Math.max(0, y)); pos(); };
    pos(); it.el = b;
    b.onpointerdown = (e) => {
      const r = $('fItems').getBoundingClientRect(), dx = e.clientX / r.width - it.x, dy = e.clientY / r.height - it.y;
      b.setPointerCapture(e.pointerId);
      b.onpointermove = (m) => to(m.clientX / r.width - dx, m.clientY / r.height - dy);
      if (cur !== it) { cur?.el?.setAttribute('aria-pressed', false); cur = it; b.setAttribute('aria-pressed', true); panel(); }
    };
    b.onpointerup = b.onpointercancel = () => { b.onpointermove = null; };
    b.onfocus = () => { if (cur !== it) { cur?.el?.setAttribute('aria-pressed', false); cur = it; b.setAttribute('aria-pressed', true); panel(); } };
    b.onkeydown = (e) => { const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (s) { e.preventDefault(); to(it.x + s[0] * 0.003, it.y + s[1] * 0.003); } if (e.key === 'Delete') remove(); };
    return b;
  }));
}
function panel() {
  $('fEdit').hidden = !cur;
  if (!cur) return;
  const isText = cur.pt !== undefined;
  $('fTextRow').hidden = $('fColorRow').hidden = !isText;
  if (isText) { $('fText').value = cur.text; $('fColor').value = cur.color; }
  Object.assign($('fSize'), isText ? { min: 7, max: 48, value: cur.pt } : { min: 4, max: 90, value: cur.w * 100 });
}
function select(it) { cur = it; draw(); panel(); }
function textItem(it) { // cỡ chữ theo điểm, ảnh chữ cao 190/120 cỡ chữ
  Object.assign(it, textPng(it.text || ' ', it.color, { bold: false }));
  it.w = it.pt * 190 / 120 * it.ar / size().W;
}
function add(it) { items.push({ page, x: 0.3, y: 0.2 + (items.filter((o) => o.page === page).length % 8) * 0.06, ...it }); it = items.at(-1); if (it.pt) textItem(it); unsaved.add('fill'); select(it); $('fStage').scrollIntoView({ block: 'start' }); }
function remove() { items = items.filter((x) => x !== cur); if (!items.length) unsaved.delete('fill'); select(null); }

on('fIn', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || (items.length && !confirm('Mở file khác sẽ bỏ các mục đang điền. Cậu tiếp tục nhé?'))) return;
  $('fInfo').textContent = `Đang mở "${f.name}"…`;
  let d;
  try { d = await openDoc(f); } catch (err) { $('fInfo').textContent = err.message; return; }
  doc?.view.destroy(); doc = d; page = 0; items = []; unsaved.delete('fill');
  $('fInfo').textContent = d.signed ? signedNote(d.name) : `${d.name}: ${d.n} trang`;
  $('fWork').hidden = false; await show();
}, 'change');
on('fPrev', () => { page--; return show(); });
on('fNext', () => { page++; return show(); });
on('fAddText', () => { add({ text: 'Nội dung', pt: 13, color: '#111111' }); if (matchMedia('(pointer:fine)').matches) $('fText').select(); }); // điện thoại: chưa bật bàn phím để còn thấy trang
on('fAddDate', () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); add({ text: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`, pt: 13, color: '#111111' }); });
on('fAddTick', () => add({ text: '✓', pt: 16, color: '#111111' }));
on('fText', (e) => { cur.text = e.target.value; textItem(cur); draw(); }, 'input');
on('fColor', (e) => { cur.color = e.target.value; textItem(cur); draw(); }, 'input');
on('fSize', (e) => { if (cur.pt) { cur.pt = +e.target.value; textItem(cur); } else cur.w = e.target.value / 100; draw(); }, 'input');
on('fDel', remove);
on('fSign', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (f) add({ ...inkOnly(await toCanvas(f, 1200)), w: 0.25 });
}, 'change');

// Bỏ nền giấy, chỉ giữ nét mực, cắt sát nét
function inkOnly(c) {
  const g = c.getContext('2d', { willReadFrequently: true }), im = g.getImageData(0, 0, c.width, c.height), p = im.data, low = (i) => Math.min(p[i], p[i + 1], p[i + 2]);
  let clear = false; const hist = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 200) clear = true; hist[low(i)]++; }
  if (!clear) { // độ sáng nền: mức mà 30% điểm ảnh sáng hơn
    let bg = 255, n = 0; while (bg > 1 && (n += hist[bg]) < p.length / 4 * 0.3) bg--;
    for (let i = 0; i < p.length; i += 4) p[i + 3] = 255 * Math.min(1, Math.max(0, (bg * 0.82 - low(i)) / (bg * 0.3)));
  }
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (p[i] > 90) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) throw new Error('Không thấy nét chữ ký trong ảnh, cậu chụp rõ hơn trên giấy trắng nhé');
  g.putImageData(im, 0, 0);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, -x0, -y0);
  return { url: o.toDataURL('image/png'), ar: o.width / o.height };
}

job('fGo', 'fMsg', async (say) => {
  const list = items.filter((it) => it.pt === undefined || it.text.trim());
  if (!list.length) throw new Error('Cậu chưa thêm mục nào lên trang');
  say('Đang tạo file…');
  const { PDFDocument, degrees } = await pdfLib(), out = await PDFDocument.load(await doc.lib.save()); // bản sao, để sửa tiếp rồi xuất lại được
  for (const it of list) {
    const pg = out.getPage(it.page), { W, H } = crop(pg), w = it.w * W, h = w / it.ar, q = place(pg, it.x * W, H - it.y * H - h);
    pg.drawImage(await out.embedPng(it.url), { x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r) });
  }
  say(`Đã đặt ${list.length} mục lên file.`); unsaved.delete('fill');
  askSave([{ name: `${safeName(doc.name).replace(/\.\w{3,4}$/, '')}_da dien`, ext: 'pdf', data: await out.save() }]);
});
