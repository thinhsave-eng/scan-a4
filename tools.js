// Thẻ "Hộp PDF": sắp xếp, xoay, xóa trang, đánh số, đóng dấu chữ, gộp và tách. File gốc không bị sửa.
import { safeName, parseRanges } from './util.js';

const $ = (id) => document.getElementById(id);
const norm = (a) => ((a % 360) + 360) % 360;
let docs = [], pages = [], hist = [], busy = false, drag = null, uid = 0, ready = null, dirty = false;
const thumbs = new Map(); // "id:góc xoay" -> ảnh xem trước

const say = (t, err = false) => { $('tMsg').textContent = t; $('tMsg').classList.toggle('err', err); };
const load = (src) => import(src).catch(() => { throw new Error('Chưa tải được thư viện, cậu kiểm tra mạng rồi thử lại nhé'); });
const pdfLib = () => load('./lib/pdf-lib.esm.min.js');
const snap = () => { hist.push(pages.map((p) => ({ ...p }))); if (hist.length > 30) hist.shift(); };
// Chữ ký số luôn có /ByteRange nằm ngoài phần nén của PDF
const isSigned = (u8) => /\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(u8));

/* ---------- Mở file, xem trước ---------- */
async function addFiles(list) {
  if (busy || !list.length) return;
  busy = true; state();
  const add = [], bad = [], first = !pages.length;
  try {
    say('Đang nạp thư viện…');
    const { PDFDocument } = await pdfLib(), js = await load('./lib/pdfjs/pdf.min.mjs'), base = new URL('lib/pdfjs/', location.href).href;
    js.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
    for (const f of list) {
      say(`Đang đọc "${f.name}"…`);
      try {
        const u8 = new Uint8Array(await f.arrayBuffer()), lib = await PDFDocument.load(u8, { updateMetadata: false }), signed = isSigned(u8);
        const view = await js.getDocument({ data: u8, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/' }).promise;
        const d = docs.push({ name: f.name, lib, view, signed }) - 1;
        lib.getPageIndices().forEach((i) => add.push({ id: ++uid, d, i, rot: 0, sel: false }));
      } catch (e) {
        console.error(e);
        bad.push(`${f.name}: ${/encrypt/i.test(e.message) ? 'đang đặt mật khẩu hoặc khóa quyền, cậu gỡ trước nhé' : 'không đọc được, file hỏng hoặc không phải PDF'}`);
      }
    }
    if (add.length) {
      snap(); pages.push(...add);
      if (first) $('tName').value = `${safeName(docs[add[0].d].name)}_moi`;
    }
    say([add.length && `Đã thêm ${add.length} trang.`, bad.length && `Không thêm được:\n${bad.join('\n')}`].filter(Boolean).join('\n'), bad.length > 0);
  } catch (e) { say(e.message, true); }
  busy = false; draw();
}

const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { seen.unobserve(e.target); thumb(e.target); } }), { rootMargin: '300px' });
async function thumb(box) {
  const p = pages.find((x) => x.id === +box.dataset.id);
  if (!p) return;
  const key = `${p.id}:${p.rot}`;
  try {
    if (!thumbs.has(key)) {
      const pg = await docs[p.d].view.getPage(p.i + 1), rotation = norm(pg.rotate + p.rot), v = pg.getViewport({ scale: 1, rotation });
      const viewport = pg.getViewport({ scale: Math.min(280 / v.width, 352 / v.height), rotation }), c = document.createElement('canvas');
      c.width = Math.ceil(viewport.width); c.height = Math.ceil(viewport.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport }).promise;
      thumbs.set(key, c.toDataURL('image/jpeg', 0.8));
      c.width = 0; pg.cleanup(); // iPhone giới hạn bộ nhớ canvas, trả lại ngay
    }
    const im = new Image(); im.alt = ''; im.draggable = false; im.src = thumbs.get(key); box.replaceChildren(im);
  } catch (e) { console.error(e); box.textContent = 'Không xem trước được'; }
}

/* ---------- Danh sách trang ---------- */
function draw(focus, act) {
  $('tGrid').replaceChildren(...pages.map((p, n) => {
    const li = document.createElement('li'), box = document.createElement('div'), lb = document.createElement('label'), ck = document.createElement('input'), nm = document.createElement('span'), r = document.createElement('div');
    li.draggable = true; li.classList.toggle('sel', p.sel);
    box.className = 'th'; box.dataset.id = p.id; box.textContent = 'Đang vẽ…'; box.onclick = () => ck.click();
    ck.type = 'checkbox'; ck.checked = p.sel; ck.onchange = () => { p.sel = ck.checked; li.classList.toggle('sel', p.sel); state(); };
    nm.textContent = `${n + 1} · ${docs[p.d].name}`; nm.title = `${docs[p.d].name}, trang ${p.i + 1}`; lb.append(ck, nm);
    r.className = 'r';
    const b = (k, t, label, fn, off = false) => { const x = document.createElement('button'); x.textContent = t; x.dataset.k = k; x.title = label; x.setAttribute('aria-label', `${label} trang ${n + 1}`); x.disabled = off; x.onclick = () => { if (!busy) fn(); }; r.append(x); };
    b('l', '◀', 'Lên trước', () => move(n, n - 1, 'l'), n === 0);
    b('r', '↻', 'Xoay', () => { snap(); p.rot = norm(p.rot + 90); draw(p.id, 'r'); });
    b('d', '✕', 'Xóa', () => { snap(); pages.splice(n, 1); draw(); });
    b('n', '▶', 'Ra sau', () => move(n, n + 1, 'n'), n === pages.length - 1);
    li.ondragstart = (e) => { drag = n; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
    li.ondragend = () => { drag = null; document.querySelectorAll('#tGrid .to').forEach((x) => x.classList.remove('to')); };
    li.ondragover = (e) => { if (drag !== null) { e.preventDefault(); li.classList.add('to'); } };
    li.ondragleave = () => li.classList.remove('to');
    li.ondrop = (e) => { if (drag === null || busy) return; e.preventDefault(); const a = drag; drag = null; move(a, n); };
    li.append(box, lb, r); seen.observe(box);
    if (p.id === focus) queueMicrotask(() => { const x = r.querySelector(`[data-k=${act}]`); (x.disabled ? ck : x).focus({ preventScroll: true }); });
    return li;
  }));
  state();
}
function move(a, b, act) { if (a === b) return; snap(); const [p] = pages.splice(a, 1); pages.splice(b, 0, p); draw(act && p.id, act); }
function state() { // mọi thay đổi đều đi qua đây nên file đã tạo trước đó bị bỏ
  ready = null; dirty = pages.length > 0;
  const s = pages.filter((p) => p.sel).length;
  $('tWork').hidden = $('tBar').hidden = !pages.length && !hist.length;
  $('tCount').textContent = `${pages.length} trang, đang chọn ${s}`;
  $('tRot').disabled = $('tDel').disabled = $('tNone').disabled = busy || !s;
  $('tAll').disabled = $('tClear').disabled = $('tGo').disabled = busy || !pages.length;
  $('tUndo').disabled = busy || !hist.length; $('tIn').disabled = busy;
  $('tRange').hidden = $('tMode').value !== 'range';
  $('tGo').textContent = 'Xuất PDF';
  const names = [...new Set(pages.map((p) => p.d))].filter((d) => docs[d].signed).map((d) => docs[d].name);
  $('tWarn').textContent = names.length ? `File có chữ ký số: ${names.join(', ')}.\nBản xuất ra từ đây không còn giá trị chữ ký số. Cậu giữ và gửi file gốc khi cần bản có giá trị pháp lý.` : '';
}

/* ---------- Xuất file ---------- */
const crop = (pg) => { const c = pg.getCropBox(), r = norm(pg.getRotation().angle); return { c, r, W: r % 180 ? c.height : c.width, H: r % 180 ? c.width : c.height }; };
// Tọa độ theo mắt nhìn (gốc trái dưới) sang tọa độ PDF, vì trang có thể đã xoay hoặc bị cắt lề
function place(pg, vx, vy) {
  const { c, r } = crop(pg), W = c.width, H = c.height;
  const [x, y] = r === 90 ? [W - vy, vx] : r === 180 ? [W - vx, H - vy] : r === 270 ? [vy, H - vx] : [vx, vy];
  return { x: c.x + x, y: c.y + y, r };
}
// Vẽ dấu bằng canvas để đủ dấu tiếng Việt mà không phải nhúng font
function stampPng(txt, color, frame) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = 'bold 120px "Times New Roman",serif';
  g.font = font; c.width = Math.ceil(g.measureText(txt).width + (frame ? 90 : 20)); c.height = frame ? 230 : 190;
  g.font = font; g.fillStyle = g.strokeStyle = color; g.textAlign = 'center';
  g.fillText(txt, c.width / 2, frame ? 160 : 145);
  if (frame) { g.lineWidth = 9; g.strokeRect(6, 6, c.width - 12, c.height - 12); }
  return { url: c.toDataURL('image/png'), ar: c.width / c.height };
}
async function build(list) {
  const { PDFDocument, StandardFonts, degrees } = await pdfLib(), out = await PDFDocument.create(), res = [];
  for (const d of new Set(list.map((p) => p.d))) { // chép mỗi file nguồn một lần để font, ảnh dùng chung không bị nhân bản
    const at = list.flatMap((p, k) => (p.d === d ? [k] : []));
    (await out.copyPages(docs[d].lib, at.map((k) => list[k].i))).forEach((pg, j) => { res[at[j]] = pg; });
  }
  res.forEach((pg, k) => { pg.setRotation(degrees(norm(pg.getRotation().angle + list[k].rot))); out.addPage(pg); });
  const txt = $('tsText').value.trim();
  if ($('tsOn').checked && txt) {
    const corner = $('tsPos').value === 'corner', s = stampPng(txt, $('tsColor').value, corner), img = await out.embedPng(s.url);
    for (const pg of res) {
      const { W, H } = crop(pg);
      if (corner) {
        const w = Math.min(30 * s.ar, W * 0.45), h = w / s.ar, q = place(pg, W - w - 22, H - h - 20);
        pg.drawImage(img, { x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r), opacity: 0.9 });
      } else {
        const a = Math.atan2(H, W), w = Math.min(Math.hypot(W, H) * 0.62, s.ar * 110), h = w / s.ar;
        const q = place(pg, W / 2 - w / 2 * Math.cos(a) + h / 2 * Math.sin(a), H / 2 - w / 2 * Math.sin(a) - h / 2 * Math.cos(a));
        pg.drawImage(img, { x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r + a * 180 / Math.PI), opacity: 0.22 });
      }
    }
  }
  if ($('tnOn').checked) {
    const font = await out.embedFont(StandardFonts.TimesRoman), size = 13, start = Math.max(1, parseInt($('tnStart').value, 10) || 1), pos = $('tnPos').value;
    res.forEach((pg, k) => {
      if (!k && $('tnSkip').checked && res.length > 1) return;
      const { W, H } = crop(pg), t = $('tnFmt').value === 'full' ? `Trang ${start + k}/${start + res.length - 1}` : `${start + k}`, w = font.widthOfTextAtSize(t, size);
      const q = place(pg, pos === 'br' ? W - w - 40 : (W - w) / 2, pos === 'tc' ? H - 32 : 22);
      pg.drawText(t, { x: q.x, y: q.y, size, font, rotate: degrees(q.r) });
    });
  }
  return out.save();
}
function outputs() {
  const name = safeName($('tName').value, 'Tai_lieu'), mode = $('tMode').value;
  if (mode === 'sel') {
    const s = pages.filter((p) => p.sel);
    if (!s.length) throw new Error('Cậu chưa chọn trang nào');
    return [[name, s]];
  }
  if (mode === 'each') return pages.map((p, k) => [`${name}_trang ${String(k + 1).padStart(String(pages.length).length, '0')}`, [p]]);
  if (mode === 'range') return parseRanges($('tRange').value, pages.length).map(([a, b], k) => [`${name}_${k + 1}_trang ${a}-${b}`, pages.slice(a - 1, b)]);
  return [[name, pages]];
}
function download(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  dirty = false; say(`Đã gửi "${file.name}" vào mục Tải về.`);
}
async function go() {
  if (busy) return;
  if (ready) { // iPhone chỉ cho chia sẻ ngay sau khi chạm nên lưu ở lần bấm thứ hai
    try { await navigator.share({ files: [ready] }); dirty = false; say('Đã lưu xong.'); } catch (e) { if (e.name !== 'AbortError') download(ready); }
    return;
  }
  let file;
  busy = true; state();
  try {
    const sets = outputs(), made = {};
    for (const [i, [n, list]] of sets.entries()) { say(`Đang tạo file ${i + 1}/${sets.length}…`); made[`${n}.pdf`] = await build(list); }
    if (sets.length === 1) file = new File(Object.values(made), Object.keys(made)[0], { type: 'application/pdf' });
    else {
      const { zipSync } = await load('./lib/fflate.js');
      file = new File([zipSync(made, { level: 0 })], `${safeName($('tName').value, 'Tai_lieu')}.zip`, { type: 'application/zip' });
    }
  } catch (e) { console.error(e); say(e.message || 'Chưa tạo được file, cậu thử lại nhé', true); }
  busy = false; state();
  if (!file) return;
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    ready = file; $('tGo').textContent = 'Lưu, chia sẻ file'; say(`Đã tạo "${file.name}". Cậu bấm "Lưu, chia sẻ file" để lưu.`);
  } else download(file);
}

/* ---------- Nút bấm ---------- */
const click = (id, fn) => { $(id).onclick = fn; };
$('tIn').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); };
click('tAll', () => { pages.forEach((p) => { p.sel = true; }); draw(); });
click('tNone', () => { pages.forEach((p) => { p.sel = false; }); draw(); });
click('tRot', () => { snap(); pages.forEach((p) => { if (p.sel) p.rot = norm(p.rot + 90); }); draw(); });
click('tDel', () => { snap(); pages = pages.filter((p) => !p.sel); draw(); });
click('tUndo', () => { pages = hist.pop(); draw(); });
click('tClear', () => {
  if (!confirm('Bỏ hết các trang đang mở? File gốc không bị ảnh hưởng.')) return;
  docs.forEach((d) => d.view.destroy()); docs = []; pages = []; hist = []; thumbs.clear(); say(''); draw();
});
click('tGo', go);
$('viewTools').addEventListener('input', (e) => { if (!e.target.closest('#tGrid') && e.target.id !== 'tIn') state(); });
addEventListener('dragover', (e) => { if (!$('viewTools').hidden) e.preventDefault(); });
addEventListener('drop', (e) => { if ($('viewTools').hidden) return; e.preventDefault(); if (drag === null) addFiles([...e.dataTransfer.files]); });
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// app.js tự đổi hai thẻ cũ, ở đây chỉ thêm thẻ thứ ba
click('tabTools', () => {
  for (const id of ['viewScan', 'bar', 'viewPdf']) $(id).hidden = true;
  for (const id of ['tabScan', 'tabPdf']) $(id).setAttribute('aria-selected', false);
  $('viewTools').hidden = false; $('tabTools').setAttribute('aria-selected', true);
});
for (const id of ['tabScan', 'tabPdf']) $(id).addEventListener('click', () => { $('viewTools').hidden = true; $('tabTools').setAttribute('aria-selected', false); });
state();
