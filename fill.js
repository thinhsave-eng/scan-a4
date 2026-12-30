// Điền chữ, ngày, dấu tích, ảnh chữ ký lên PDF
import { $, on, job, toBlob, toCanvas, askSave, unsaved } from './ui.js';
import { openDoc, openView, pdfLib, renderPdf, crop, place, textPng, signedNote } from './pdfkit.js';
import { linesOf } from './convert.js';
import { safeName } from './util.js';

let doc = null, page = 0, items = [], cur = null, run = 0, picking = false;
const SHAPES = { white: 'Che trắng', mark: 'Tô sáng', box: 'Khung', arrow: 'Mũi tên', redact: 'Xóa hẳn' };
// Mỗi mục là một ảnh, hoặc một hình có kind và h riêng: x, y, w, h tính theo tỷ lệ khổ trang (gốc trái trên) nên màn hình và file xuất ra khớp nhau
const size = () => crop(doc.lib.getPage(page));

async function show() {
  const me = ++run, c = await renderPdf(await doc.view.getPage(page + 1), 1500 / Math.max(size().W, size().H));
  if (me !== run) return;
  c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Trang ${page + 1}`);
  $('fPage').replaceChildren(c); pickText(false);
  $('fNo').textContent = `Trang ${page + 1}/${doc.n}`; $('fPrev').disabled = page === 0; $('fNext').disabled = page === doc.n - 1;
  select(null);
}
function draw() {
  $('fItems').replaceChildren(...items.filter((it) => it.page === page).map((it) => {
    const b = document.createElement('button'), im = new Image(); b.type = 'button';
    if (it.kind) { const h = document.createElement('i'); h.className = 'hd'; b.className = `sh ${it.kind}`; b.style.color = it.color; b.append(document.createElement('span'), h); } else { im.src = it.url; im.alt = ''; im.draggable = false; b.append(im); }
    b.setAttribute('aria-label', it.kind ? SHAPES[it.kind] : it.text ? `Chữ: ${it.text}` : 'Ảnh chữ ký'); b.setAttribute('aria-pressed', it === cur);
    const pos = () => {
      b.style.left = `${it.x * 100}%`; b.style.top = `${it.y * 100}%`; b.style.width = `${it.w * 100}%`;
      if (it.kind) b.style.height = `${it.h * 100}%`;
      if (it.kind === 'arrow') b.firstChild.innerHTML = arrowSvg(it);
    };
    const grow = (w, h) => { it.w = Math.min(1, Math.max(0.01, w)); it.h = Math.min(1, Math.max(0.006, h)); pos(); };
    const to = (x, y) => { it.x = Math.min(0.98, Math.max(0, x)); it.y = Math.min(0.98, Math.max(0, y)); pos(); };
    pos(); it.el = b;
    b.onpointerdown = (e) => {
      const r = $('fItems').getBoundingClientRect(), dx = e.clientX / r.width - it.x, dy = e.clientY / r.height - it.y;
      const size0 = e.target.classList.contains('hd') && { w: it.w - e.clientX / r.width, h: it.h - e.clientY / r.height };
      b.setPointerCapture(e.pointerId);
      b.onpointermove = (m) => size0 ? grow(size0.w + m.clientX / r.width, size0.h + m.clientY / r.height) : to(m.clientX / r.width - dx, m.clientY / r.height - dy);
      if (cur !== it) { cur?.el?.setAttribute('aria-pressed', false); cur = it; b.setAttribute('aria-pressed', true); panel(); }
    };
    b.onpointerup = b.onpointercancel = () => { b.onpointermove = null; };
    b.onfocus = () => { if (cur !== it) { cur?.el?.setAttribute('aria-pressed', false); cur = it; b.setAttribute('aria-pressed', true); panel(); } };
    b.onkeydown = (e) => { const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (s && e.shiftKey && it.kind) { e.preventDefault(); grow(it.w + s[0] * 0.005, it.h + s[1] * 0.005); } else if (s) { e.preventDefault(); to(it.x + s[0] * 0.003, it.y + s[1] * 0.003); } if (e.key === 'Delete') remove(); };
    return b;
  }));
}
function panel() {
  $('fEdit').hidden = !cur;
  if (!cur) return;
  const isText = cur.pt !== undefined, shape = cur.kind;
  $('fTextRow').hidden = !isText; $('fColorRow').hidden = !isText && !['box', 'arrow'].includes(shape);
  $('fDir').hidden = shape !== 'arrow'; $('fSize').parentElement.hidden = !!shape; $('fTip').hidden = !shape;
  if (shape) { $('fTip').textContent = shape === 'redact' ? 'Khi xuất, trang này được đổi thành ảnh nên chữ bên dưới mất hẳn, không khôi phục được.' : shape === 'white' ? 'Chỉ phủ lên, chữ cũ vẫn còn trong file. Thông tin mật thì dùng Xóa hẳn.' : 'Kéo góc phải dưới để đổi cỡ.'; $('fColor').value = cur.color; return; }
  if (isText) { $('fText').value = cur.text; $('fColor').value = cur.color; }
  Object.assign($('fSize'), isText ? { min: 7, max: 48, value: cur.pt } : { min: 4, max: 90, value: cur.w * 100 });
}
// Đầu mũi tên nằm ở góc dir: 0 phải dưới, 1 trái dưới, 2 trái trên, 3 phải trên. Đơn vị là điểm PDF, gốc trái trên
function arrowLines(it) {
  const w = it.w * size().W, h = it.h * size().H, right = it.dir === 0 || it.dir === 3, down = it.dir < 2;
  const [x1, y1] = [right ? w : 0, down ? h : 0], [x0, y0] = [w - x1, h - y1], a = Math.atan2(y1 - y0, x1 - x0), L = Math.min(12, Math.hypot(w, h) / 2);
  return [[x0, y0, x1, y1], ...[0.5, -0.5].map((t) => [x1, y1, x1 - L * Math.cos(a + t), y1 - L * Math.sin(a + t)])];
}
const arrowSvg = (it) => `<svg viewBox="0 0 ${it.w * size().W} ${it.h * size().H}" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round">${arrowLines(it).map(([a, b, c, d]) => `<path d="M${a} ${b}L${c} ${d}"/>`).join('')}</svg>`;

/* ---------- Sửa chữ có sẵn: bấm vào dòng chữ, app che chữ cũ và đặt chữ mới đúng chỗ ---------- */
async function pickText(want) {
  picking = want; $('fPick').setAttribute('aria-pressed', picking); $('fWords').replaceChildren(); $('fItems').hidden = picking;
  if (!picking) return;
  const no = page, lines = await linesOf(await doc.view.getPage(page + 1)), { W, H } = size();
  if (!picking || no !== page) return;
  const cells = lines.flatMap((l) => l.cells.map((c) => ({ ...c, y: l.y, h: l.h })));
  if (!cells.length) { pickText(false); throw new Error('Trang này là bản scan, không có chữ để sửa. Dùng Che trắng rồi Thêm chữ'); }
  $('fWords').replaceChildren(...cells.map((c) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', `Sửa: ${c.text}`);
    Object.assign(b.style, { left: `${c.x0 / W * 100}%`, top: `${(c.y - c.h) / H * 100}%`, width: `${(c.x1 - c.x0) / W * 100}%`, height: `${c.h * 1.3 / H * 100}%` });
    b.onclick = () => {
      pickText(false);
      items.push({ page, kind: 'white', color: '#111111', x: (c.x0 - 1) / W, y: (c.y - c.h) / H, w: (c.x1 - c.x0 + 2) / W, h: c.h * 1.28 / H });
      add({ text: c.text, pt: c.h, color: '#111111', x: (c.x0 - c.h * 10 / 120) / W, y: (c.y - c.h * 145 / 120) / H }, false); $('fText').select();
    };
    return b;
  }));
}
function select(it) { cur = it; draw(); panel(); }
function textItem(it) { // cỡ chữ theo điểm, ảnh chữ cao 190/120 cỡ chữ
  Object.assign(it, textPng(it.text || ' ', it.color, { bold: false }));
  it.w = it.pt * 190 / 120 * it.ar / size().W;
}
function add(it, scroll = true) { items.push({ page, x: 0.3, y: 0.2 + (items.filter((o) => o.page === page).length % 8) * 0.06, ...it }); it = items.at(-1); if (it.pt) textItem(it); unsaved.add('fill'); select(it); if (scroll) $('fStage').scrollIntoView({ block: 'start' }); }
function remove() { items = items.filter((x) => x !== cur); if (!items.length) unsaved.delete('fill'); select(null); }

on('fIn', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || (items.length && !confirm('Mở file khác sẽ bỏ các mục đang điền. Tiếp tục?'))) return;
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
on('fPick', () => pickText(!picking));
for (const kind of Object.keys(SHAPES)) on(`f_${kind}`, () => add({ kind, color: '#c81e28', dir: 0, w: kind === 'arrow' ? 0.18 : 0.3, h: kind === 'box' || kind === 'arrow' ? 0.07 : 0.025 }));
on('fDir', () => { cur.dir = (cur.dir + 1) % 4; draw(); });
on('fText', (e) => { cur.text = e.target.value; textItem(cur); draw(); }, 'input');
on('fColor', (e) => { cur.color = e.target.value; if (cur.pt) textItem(cur); draw(); }, 'input');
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
  if (x1 < 0) throw new Error('Không thấy nét chữ ký trong ảnh, cần chụp rõ hơn trên giấy trắng');
  g.putImageData(im, 0, 0);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext('2d').drawImage(c, -x0, -y0);
  return { url: o.toDataURL('image/png'), ar: o.width / o.height };
}

job('fGo', 'fMsg', async (say) => {
  const list = items.filter((it) => it.pt === undefined || it.text.trim());
  if (!list.length) throw new Error('Chưa thêm mục nào lên trang');
  say('Đang tạo file…');
  const { PDFDocument, PDFName, BlendMode, degrees, rgb } = await pdfLib(), out = await PDFDocument.load(await doc.lib.save()); // bản sao, để sửa tiếp rồi xuất lại được
  const at = page;
  for (const it of list) {
    const pg = out.getPage(it.page), { W, H } = crop(pg);
    if (it.kind) {
      const w = it.w * W, h = it.h * H, x = it.x * W, y = H - it.y * H, q = place(pg, x, y - h), ink = rgb(...[1, 3, 5].map((i) => parseInt(it.color.slice(i, i + 2), 16) / 255));
      const rect = (o) => pg.drawRectangle({ x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r), ...o });
      if (it.kind === 'white') rect({ color: rgb(1, 1, 1) }); else if (it.kind === 'redact') rect({ color: rgb(0, 0, 0) });
      else if (it.kind === 'mark') rect({ color: rgb(1, 0.92, 0.23), blendMode: BlendMode.Multiply }); else if (it.kind === 'box') rect({ borderColor: ink, borderWidth: 1.8 });
      else { page = it.page; for (const [a, b, c, d] of arrowLines(it)) pg.drawLine({ start: place(pg, x + a, y - b), end: place(pg, x + c, y - d), thickness: 2.2, color: ink, lineCap: 1 }); }
      continue;
    }
    const w = it.w * W, h = w / it.ar, q = place(pg, it.x * W, H - it.y * H - h);
    pg.drawImage(await out.embedPng(it.url), { x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r) });
  }
  page = at;
  const secret = [...new Set(list.filter((it) => it.kind === 'redact').map((it) => it.page))];
  const data = secret.length ? await burn(await out.save(), secret, say) : await out.save();
  say(`Đã đặt ${list.length} mục lên file.${secret.length ? ` Trang ${secret.map((p) => p + 1).join(', ')} đã đổi thành ảnh, chữ bên dưới không còn trong file.` : ''}`); unsaved.delete('fill');
  askSave([{ name: `${safeName(doc.name).replace(/\.\w{3,4}$/, '')}_da dien`, ext: 'pdf', data }]);

  // Trang có thông tin mật: đổi thành ảnh, rồi chép sang file mới để nội dung cũ không còn nằm lại ở bất kỳ chỗ nào
  async function burn(u8, secret, say) {
    const src = await PDFDocument.load(u8), view = await openView(u8.slice(), doc.name), pics = {};
    for (const i of secret) {
      say(`Đang xóa hẳn nội dung trang ${i + 1}…`);
      const c = await renderPdf(await view.getPage(i + 1), 200 / 72); pics[i] = await (await toBlob(c, 0.9)).arrayBuffer(); c.width = 0;
    }
    view.destroy();
    const dims = src.getPages().map((p) => crop(p));
    src.getPages().forEach((p, i) => {
      // trường biểu mẫu nối với cả biểu mẫu qua Parent, có thể kéo theo giá trị của trang mật
      const an = p.node.Annots(); if (an) for (let k = 0; k < an.size(); k++) an.lookup(k)?.delete?.(PDFName.of('Parent'));
      if (secret.includes(i)) for (const key of p.node.keys()) if (!['/Type', '/Parent', '/MediaBox'].includes(key.toString())) p.node.delete(key);
    });
    const fin = await PDFDocument.create(), keep = src.getPageIndices().filter((i) => !secret.includes(i)), got = await fin.copyPages(src, keep);
    for (const i of src.getPageIndices()) {
      if (!secret.includes(i)) { fin.addPage(got[keep.indexOf(i)]); continue; }
      const { W, H } = dims[i]; fin.addPage([W, H]).drawImage(await fin.embedJpg(pics[i]), { x: 0, y: 0, width: W, height: H });
    }
    return fin.save();
  }
});
