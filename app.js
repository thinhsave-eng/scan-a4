import { cvReady, findQuad, renderPage, signature, similarity } from './image.js';
import { safeName, defaultName, parseRanges, blocksToText, docxParts } from './util.js';

const $ = (id) => document.getElementById(id);
const pages = []; // {src: ảnh gốc, quad: 4 góc, mode, ink, rot, out: ảnh đã làm sạch, url}
const PDF = 'application/pdf', DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

let toastTimer;
function toast(msg) {
  $('toast').textContent = msg; $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
}
const on = (id, fn, ev = 'click') => $(id).addEventListener(ev, async (e) => {
  try { await fn(e); } catch (err) { console.error(err); toast(err.message || 'Có lỗi, cậu thử lại nhé'); }
});
// Thư viện nặng chỉ nạp khi cần
const load = (src) => import(src).catch(() => { throw new Error('Chưa tải được thư viện, cậu kiểm tra mạng rồi thử lại nhé'); });
const toBlob = (c, q = 0.88) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Máy hết bộ nhớ, cậu lưu bớt trang rồi thử lại nhé'))), 'image/jpeg', q));

async function toCanvas(blob, max = 3500) {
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
const fullQuad = (c) => [{ x: 0, y: 0 }, { x: c.width, y: 0 }, { x: c.width, y: c.height }, { x: 0, y: c.height }];

/* ---------- Trang quét ---------- */
let importing = false; // đang mở file thì khóa nút xuất, tránh thiếu trang
let queue = Promise.resolve();
// Xếp hàng xử lý từng trang một để điện thoại không hết bộ nhớ
function process(page, canvas) {
  page.busy = (page.busy ?? 0) + 1; drawGrid();
  const job = queue.then(async () => {
    const c = canvas ?? await toCanvas(page.src);
    const out = renderPage(c, page.quad, page), blob = await toBlob(out);
    c.width = out.width = 0; // iPhone giới hạn bộ nhớ canvas, trả lại ngay
    if (page.url) URL.revokeObjectURL(page.url);
    page.out = blob; page.url = URL.createObjectURL(blob);
  }).finally(() => { page.busy--; drawGrid(); drawEditor(); });
  queue = job.catch(() => {});
  return job;
}
async function addPage(canvas, quad, replace, pdf = false) {
  const src = await toBlob(canvas, 0.92);
  const last = pages.findLast((p) => !p.pdf); // trang mới theo chế độ của trang quét gần nhất
  const page = replace && !replace.pdf ? replace : Object.assign(replace ?? {}, pdf ? { mode: 'orig', ink: 0 } : { mode: last?.mode ?? 'color', ink: last?.ink ?? 0 });
  Object.assign(page, { src, pdf, fit: pdf || !quad, quad: quad ?? fullQuad(canvas), rot: 0 });
  if (!replace) pages.push(page);
  return process(page, canvas);
}
function drawGrid() {
  $('empty').hidden = pages.length > 0;
  $('exports').hidden = !pages.length;
  $('toPdf').disabled = $('toWord').disabled = $('imgIn').disabled = importing || pages.some((p) => !p.out || p.busy);
  $('camCount').textContent = pages.length ? `(${pages.length})` : '';
  $('grid').replaceChildren(...pages.map((p, i) => {
    const li = document.createElement('li'), b = document.createElement('button'), box = document.createElement('span'), s = document.createElement('small');
    if (p.url) { const im = new Image(); im.src = p.url; im.alt = ''; box.append(im); } else box.textContent = 'Đang xử lý…';
    s.textContent = `Trang ${i + 1}`; b.append(box, s); b.onclick = () => openEditor(p); li.append(b);
    return li;
  }));
}
const isPdf = (f) => f.type === PDF || /\.pdf$/i.test(f.name);
async function importPdf(f) {
  toast(`Đang mở "${f.name}"…`);
  const lib = await load('./lib/pdfjs/pdf.min.mjs'), base = new URL('lib/pdfjs/', location.href).href;
  lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  const task = lib.getDocument({ data: await f.arrayBuffer(), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/' });
  try {
    const doc = await task.promise.catch((e) => { throw new Error(e.name === 'PasswordException' ? `"${f.name}" đang đặt mật khẩu, cậu gỡ mật khẩu trước nhé` : `Không đọc được "${f.name}"`); });
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), v = pg.getViewport({ scale: 1 });
      const viewport = pg.getViewport({ scale: 2339 / Math.max(v.width, v.height) }), c = document.createElement('canvas');
      c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport }).promise;
      await addPage(c, null, null, true);
      pg.cleanup();
    }
  } finally { $('toast').hidden = true; await task.destroy(); }
}
on('imgIn', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  let missed = 0;
  const bad = [];
  importing = true; drawGrid();
  try {
    for (const f of files) {
      try {
        if (isPdf(f)) { await importPdf(f); continue; }
        const c = await toCanvas(f), q = findQuad(c);
        if (!q) missed++;
        await addPage(c, q);
      } catch (err) { console.error(err); bad.push(`${f.name}: ${err.message}`); }
    }
  } finally { importing = false; drawGrid(); }
  if (bad.length) { toast(bad.join('. ')); return; }
  if (missed) toast(`${missed} ảnh chưa nhận ra mép giấy. Cậu mở trang đó, bấm Chỉnh góc nhé`);
}, 'change');

/* ---------- Camera ---------- */
let stream, timer, autoOn = true, retake = null, lastSig = null, steady = null, saving = false;
const video = $('video');
async function startStream() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Trình duyệt này không mở được camera. Cậu dùng Safari hoặc bấm Chọn ảnh, PDF nhé');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Camera đang bị chặn. Cậu cho phép camera với trang này trong cài đặt Safari nhé' : 'Không mở được camera. Cậu dùng nút Chọn ảnh, PDF nhé');
  }
  video.srcObject = stream;
  await video.play();
}
function stopStream() { clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
async function openCamera(page = null) {
  await startStream();
  retake = page; lastSig = null; steady = null;
  $('camera').hidden = false; $('hint').textContent = 'Đưa cả tờ A4 vào khung';
  tick();
}
function closeCamera() { stopStream(); $('camera').hidden = true; }
document.addEventListener('visibilitychange', () => {
  if ($('camera').hidden) return;
  if (document.hidden) stopStream();
  else startStream().then(tick).catch((e) => { closeCamera(); toast(e.message); });
});
const small = document.createElement('canvas'); // dùng lại cho mọi khung hình dò mép
function grab(max = Infinity, c = document.createElement('canvas')) {
  const k = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
  c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, c.width, c.height);
  return c;
}
function tick() {
  clearTimeout(timer);
  if (!stream) return;
  try { if (video.videoWidth && !saving) look(); } catch (e) { console.error(e); }
  timer = setTimeout(tick, 110);
}
function look() {
  const c = grab(960, small), quad = findQuad(c), now = performance.now(), hint = $('hint');
  drawOverlay(c, quad);
  if (!quad) {
    if (steady && now - steady.seen < 300) return; // hụt một nhịp thì bỏ qua
    steady = null; hint.textContent = 'Đưa cả tờ A4 vào khung'; return;
  }
  const move = steady ? Math.max(...quad.map((p, i) => Math.hypot(p.x - steady.quad[i].x, p.y - steady.quad[i].y))) : Infinity;
  if (move > 14) { steady = { quad, since: now, seen: now }; hint.textContent = 'Đã thấy tờ giấy, giữ yên máy'; return; }
  steady.seen = now;
  if (!autoOn) { hint.textContent = 'Đã thấy tờ giấy, bấm nút để chụp'; return; }
  if (now - steady.since < 900) return;
  const sig = signature(c, quad);
  if (lastSig && similarity(sig, lastSig) > SAME) { hint.textContent = 'Đã chụp trang này, cậu đổi trang khác nhé'; return; }
  lastSig = sig;
  shoot(quad.map((p) => ({ x: p.x * video.videoWidth / c.width, y: p.y * video.videoHeight / c.height })));
}
const SAME = 0.8; // giống trên mức này coi là cùng một trang
function drawOverlay(c, q) {
  const o = $('overlay'), g = o.getContext('2d');
  if (o.width !== c.width || o.height !== c.height) { o.width = c.width; o.height = c.height; }
  g.clearRect(0, 0, o.width, o.height);
  if (!q) return;
  g.beginPath(); q.forEach((p) => g.lineTo(p.x, p.y)); g.closePath();
  g.fillStyle = '#3d8bff33'; g.strokeStyle = '#5ea2ff'; g.lineWidth = 6; g.lineJoin = 'round'; g.fill(); g.stroke();
}
async function shoot(seen = null) { // seen: 4 góc vừa thấy, dùng khi ảnh nét không dò lại được
  if (saving || !video.videoWidth) return;
  saving = true;
  try {
    const c = grab(), quad = findQuad(c) ?? seen;
    if (!seen) { const s = grab(960, small), q = findQuad(s); if (q) lastSig = signature(s, q); } // so trang trên cùng cỡ ảnh 960
    steady = null;
    $('overlay').animate([{ background: '#fff' }, { background: '#fff0' }], 250);
    const done = addPage(c, quad, retake);
    if (retake) { closeCamera(); await done; return; }
    await done;
    $('hint').textContent = quad ? `Đã chụp trang ${pages.length}` : 'Đã chụp, nhưng chưa rõ mép giấy. Cậu chỉnh góc sau nhé';
  } catch (e) { console.error(e); toast(e.message); } finally { saving = false; }
}
on('openCam', () => openCamera());
on('camDone', closeCamera);
on('shutter', () => shoot());
on('auto', () => { autoOn = !autoOn; $('auto').textContent = `Tự chụp: ${autoOn ? 'bật' : 'tắt'}`; $('auto').setAttribute('aria-pressed', autoOn); });

/* ---------- Sửa từng trang ---------- */
let cur = null;
function openEditor(p) { cur = p; $('toast').hidden = true; $('editor').hidden = false; drawEditor(); }
function drawEditor() {
  if (!cur) return;
  const i = pages.indexOf(cur);
  $('edTitle').textContent = cur.busy ? 'Đang xử lý…' : `Trang ${i + 1}/${pages.length}`;
  if (cur.url) $('edImg').src = cur.url;
  $('ink').value = cur.ink; $('ink').disabled = cur.mode === 'orig';
  $('edLeft').disabled = i === 0; $('edRight').disabled = i === pages.length - 1;
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === cur.mode));
}
const change = (o) => { Object.assign(cur, o); const p = process(cur); drawEditor(); return p; };
const move = (d) => { const i = pages.indexOf(cur); pages.splice(i, 1); pages.splice(i + d, 0, cur); drawGrid(); drawEditor(); };
const closeEditor = () => { cur = null; $('editor').hidden = true; };
on('modes', (e) => { const m = e.target.dataset.mode; if (m) return change({ mode: m }); });
on('ink', (e) => change({ ink: +e.target.value }), 'change');
on('edRot', () => change({ rot: (cur.rot + 1) % 4 }));
on('edLeft', () => move(-1));
on('edRight', () => move(1));
on('edBack', closeEditor);
on('edRe', () => openCamera(cur));
let delArmed = 0;
on('edDel', () => {
  if (Date.now() - delArmed > 3000) { delArmed = Date.now(); toast('Bấm Xóa lần nữa để xóa trang này'); return; }
  delArmed = 0; $('toast').hidden = true;
  pages.splice(pages.indexOf(cur), 1);
  if (cur.url) URL.revokeObjectURL(cur.url);
  closeEditor(); drawGrid();
});

/* ---------- Chỉnh 4 góc ---------- */
let crop = null;
on('edCrop', async () => {
  const c = await toCanvas(cur.src);
  crop = { c, q: cur.quad.map((p) => ({ ...p })), hold: -1 };
  $('crop').hidden = false; drawCrop();
});
function cropView() { // ảnh nằm giữa khung, chừa lề để dễ kéo góc
  const cv = $('cropCv'), r = cv.getBoundingClientRect(), pad = 28;
  const k = Math.min((r.width - 2 * pad) / crop.c.width, (r.height - 2 * pad) / crop.c.height);
  return { r, k, x: (r.width - crop.c.width * k) / 2, y: (r.height - crop.c.height * k) / 2 };
}
function drawCrop() {
  if (!crop) return;
  const cv = $('cropCv'), { r, k, x, y } = cropView(), dpr = devicePixelRatio, g = cv.getContext('2d');
  cv.width = r.width * dpr; cv.height = r.height * dpr; g.scale(dpr, dpr);
  g.drawImage(crop.c, x, y, crop.c.width * k, crop.c.height * k);
  const s = crop.q.map((p) => ({ x: x + p.x * k, y: y + p.y * k }));
  g.beginPath(); s.forEach((p) => g.lineTo(p.x, p.y)); g.closePath(); g.strokeStyle = '#5ea2ff'; g.lineWidth = 2; g.stroke();
  s.forEach((p) => { g.beginPath(); g.arc(p.x, p.y, 13, 0, 7); g.fillStyle = '#ffffff66'; g.fill(); g.lineWidth = 3; g.stroke(); });
  if (crop.hold < 0) return;
  const p = crop.q[crop.hold], R = 56, cx = s[crop.hold].x < r.width / 2 ? r.width - R - 10 : R + 10, cy = R + 10, z = Math.max(k * 3, 1); // kính lúp
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip(); g.fillStyle = '#070d16'; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  g.drawImage(crop.c, cx - p.x * z, cy - p.y * z, crop.c.width * z, crop.c.height * z);
  g.strokeStyle = '#c81e28'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 14, cy); g.lineTo(cx + 14, cy); g.moveTo(cx, cy - 14); g.lineTo(cx, cy + 14); g.stroke();
  g.restore(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.strokeStyle = '#fff'; g.stroke();
}
const cropPos = (e) => { const v = cropView(); return { x: (e.clientX - v.r.left - v.x) / v.k, y: (e.clientY - v.r.top - v.y) / v.k, k: v.k }; };
$('cropCv').addEventListener('pointerdown', (e) => {
  const p = cropPos(e), d = crop.q.map((q) => Math.hypot(q.x - p.x, q.y - p.y)), i = d.indexOf(Math.min(...d));
  if (d[i] * p.k > 48) return;
  crop.hold = i; crop.dx = crop.q[i].x - p.x; crop.dy = crop.q[i].y - p.y;
  e.target.setPointerCapture(e.pointerId); drawCrop();
});
$('cropCv').addEventListener('pointermove', (e) => {
  if (!crop || crop.hold < 0) return;
  const p = cropPos(e), lim = (v, m) => Math.min(m, Math.max(0, v));
  crop.q[crop.hold] = { x: lim(p.x + crop.dx, crop.c.width), y: lim(p.y + crop.dy, crop.c.height) }; drawCrop();
});
for (const ev of ['pointerup', 'pointercancel']) $('cropCv').addEventListener(ev, () => { if (crop) { crop.hold = -1; drawCrop(); } });
addEventListener('resize', drawCrop);
const closeCrop = () => { crop = null; $('crop').hidden = true; };
on('crCancel', closeCrop);
on('crOk', () => {
  const q = crop.q, turn = q.map((p, i) => { const a = q[(i + 1) % 4], b = q[(i + 2) % 4]; return (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x); });
  if (turn.some((t) => t <= 0)) throw new Error('4 góc đang bị chéo nhau, cậu kéo lại giúp tớ nhé');
  closeCrop(); return change({ quad: q, fit: !!cur.pdf });
});

/* ---------- Lưu file, đổi tên ---------- */
// files: [{name, ext, data}]. Tạo xong mới hiện nút lưu vì iPhone chỉ cho chia sẻ ngay sau khi chạm.
let toSave = [];
function askSave(files) {
  toSave = files;
  $('names').replaceChildren(...files.map((f) => {
    const l = document.createElement('label'), i = document.createElement('input');
    i.value = f.name; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Tên file'); i.enterKeyHint = 'done';
    f.input = i; l.append(i, '.' + f.ext); return l;
  }));
  $('saveMsg').textContent = '';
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
    return new File([f.data], `${n}.${f.ext}`, { type: f.ext === 'pdf' ? PDF : DOCX });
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
const pdfLib = () => load('./lib/pdf-lib.esm.min.js');
async function addImage(doc, blob) {
  const im = await doc.embedJpg(await blob.arrayBuffer()), land = im.width > im.height;
  const [W, H] = land ? [841.89, 595.28] : [595.28, 841.89], k = Math.min(W / im.width, H / im.height);
  doc.addPage([W, H]).drawImage(im, { x: (W - im.width * k) / 2, y: (H - im.height * k) / 2, width: im.width * k, height: im.height * k });
}
on('toPdf', async () => {
  const { PDFDocument } = await pdfLib(), doc = await PDFDocument.create();
  for (const p of pages) await addImage(doc, p.out);
  askSave([{ name: defaultName(), ext: 'pdf', data: await doc.save() }]);
});

/* ---------- Gộp, tách ---------- */
const openPdf = async (f) => {
  const { PDFDocument } = await pdfLib();
  try { return await PDFDocument.load(await f.arrayBuffer()); } catch (e) {
    throw new Error(/encrypt/i.test(e.message) ? `"${f.name}" đang đặt mật khẩu, cậu gỡ mật khẩu trước nhé` : `Không đọc được "${f.name}"`);
  }
};
const merge = [];
function drawMerge() {
  $('mergeGo').disabled = merge.length < 2;
  $('mergeList').replaceChildren(...merge.map((m, i) => {
    const li = document.createElement('li'), s = document.createElement('span');
    s.textContent = `${m.name} (${m.count} trang)`; li.append(s);
    const b = (t, label, fn, off) => { const x = document.createElement('button'); x.textContent = t; x.setAttribute('aria-label', `${label} ${m.name}`); x.disabled = off; x.onclick = () => { fn(); drawMerge(); }; li.append(x); };
    b('↑', 'Lên trước', () => merge.splice(i - 1, 0, ...merge.splice(i, 1)), i === 0);
    b('↓', 'Ra sau', () => merge.splice(i + 1, 0, ...merge.splice(i, 1)), i === merge.length - 1);
    b('×', 'Bỏ', () => merge.splice(i, 1), false);
    return li;
  }));
}
on('mergeIn', async (e) => {
  const files = [...e.target.files]; e.target.value = '';
  const bad = [];
  for (const f of files) {
    try {
      if (isPdf(f)) { const doc = await openPdf(f); merge.push({ name: f.name, doc, count: doc.getPageCount() }); }
      else merge.push({ name: f.name, jpg: await toBlob(await toCanvas(f, 2400)), count: 1 });
    } catch (err) { bad.push(err.message); }
  }
  drawMerge();
  if (bad.length) toast(bad.join('. '));
}, 'change');
on('mergeGo', async () => {
  const { PDFDocument } = await pdfLib(), out = await PDFDocument.create();
  for (const m of merge) {
    if (m.jpg) await addImage(out, m.jpg);
    else (await out.copyPages(m.doc, m.doc.getPageIndices())).forEach((p) => out.addPage(p));
  }
  askSave([{ name: `${safeName(merge[0].name).replace(/\.\w{3,4}$/, '')}_gop`, ext: 'pdf', data: await out.save() }]);
});
let split = null;
on('splitIn', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const doc = await openPdf(f);
  split = { name: safeName(f.name), doc, n: doc.getPageCount() };
  $('splitInfo').textContent = `${f.name}: ${split.n} trang`;
  $('ranges').disabled = $('splitGo').disabled = false;
}, 'change');
on('splitGo', async () => {
  const { PDFDocument } = await pdfLib(), files = [];
  for (const [a, b] of parseRanges($('ranges').value, split.n)) {
    const out = await PDFDocument.create();
    (await out.copyPages(split.doc, Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i))).forEach((p) => out.addPage(p));
    files.push({ name: `${split.name}_trang ${a === b ? a : `${a}-${b}`}`, ext: 'pdf', data: await out.save() });
  }
  askSave(files);
});

/* ---------- Nhận diện chữ, xuất Word ---------- */
let ocrRun = 0;
on('toWord', async () => {
  const run = ++ocrRun, msg = $('ocMsg');
  $('ocr').hidden = false; $('ocSave').disabled = true; $('ocPages').replaceChildren();
  msg.textContent = 'Đang chuẩn bị bộ nhận diện chữ…';
  let worker, now = 0;
  try {
    const { default: Tesseract } = await load('./lib/tesseract.esm.min.js');
    const at = (p) => new URL(p, location.href).href;
    worker = await Tesseract.createWorker($('lang').value, 1, {
      workerPath: at('lib/worker.min.js'), corePath: at('lib/core'), langPath: at('lib/lang'), workerBlobURL: false, cacheMethod: 'none',
      logger: (m) => { if (run === ocrRun && m.status === 'recognizing text') msg.textContent = `Đang đọc trang ${now}/${pages.length}: ${Math.round(m.progress * 100)}%`; },
    });
    let low = false;
    for (const p of [...pages]) {
      if (run !== ocrRun) return;
      now++;
      const c = renderPage(await toCanvas(p.src), p.quad, { mode: 'ocr', rot: p.rot, fit: p.fit });
      const { data } = await worker.recognize(await toBlob(c, 0.95), {}, { text: true, blocks: true });
      if (run !== ocrRun) return;
      const l = document.createElement('label'), t = document.createElement('textarea');
      t.id = `text${now}`; l.htmlFor = t.id; t.value = blocksToText(data.blocks ?? []);
      l.textContent = `Trang ${now}, độ tin cậy ${Math.round(data.confidence)}%`; low ||= data.confidence < 80;
      $('ocPages').append(l, t);
    }
    msg.textContent = low ? 'Có trang đọc chưa chắc. Cậu đối chiếu kỹ với bản gốc trước khi lưu.' : 'Cậu đối chiếu lại số tiền, ngày tháng, mã số trước khi lưu.';
    $('ocSave').disabled = false;
  } catch (e) {
    console.error(e); if (run === ocrRun) msg.textContent = 'Chưa nhận diện được chữ. Cậu kiểm tra mạng (lần đầu cần tải dữ liệu) rồi thử lại nhé.';
  } finally { await worker?.terminate(); }
});
on('lang', () => $('toWord').click(), 'change');
on('ocBack', () => { ocrRun++; $('ocr').hidden = true; });
on('ocSave', async () => {
  const fflate = await load('./lib/fflate.js');
  const parts = docxParts([...document.querySelectorAll('#ocPages textarea')].map((t) => t.value));
  const data = fflate.zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, fflate.strToU8(v)])));
  askSave([{ name: defaultName(), ext: 'docx', data }]);
});

/* ---------- Khởi động ---------- */
function tab(scan) {
  $('viewScan').hidden = $('bar').hidden = !scan; $('viewPdf').hidden = scan;
  $('tabScan').setAttribute('aria-selected', scan); $('tabPdf').setAttribute('aria-selected', !scan);
}
on('tabScan', () => tab(true));
on('tabPdf', () => tab(false));
addEventListener('beforeunload', (e) => { if (pages.length) e.preventDefault(); });
// Biểu tượng khi thêm vào màn hình chính: iPhone cần ảnh PNG nên vẽ từ SVG
(async () => {
  const im = new Image(); im.src = 'icon.svg'; await im.decode();
  const c = document.createElement('canvas'); c.width = c.height = 180; c.getContext('2d').drawImage(im, 0, 0, 180, 180);
  document.querySelector('link[rel=apple-touch-icon]').href = c.toDataURL();
})().catch(console.error);

const OFFLINE = ['pdf-lib.esm.min.js', 'fflate.js', 'tesseract.esm.min.js', 'worker.min.js', 'pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs',
  'lang/vie.traineddata.gz', 'lang/eng.traineddata.gz', 'core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'];
(async () => {
  const sw = navigator.serviceWorker, msg = $('load');
  if (sw && !sw.controller) { // thư viện đi qua sw.js nên chờ nó chạy trước
    const ready = new Promise((r) => { sw.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 8000); });
    await sw.register('sw.js'); await ready;
  } else sw?.register('sw.js').catch(console.error);
  const s = document.createElement('script'); s.src = 'lib/opencv.js';
  await new Promise((ok, no) => { s.onload = ok; s.onerror = no; document.head.append(s); });
  await cvReady;
  $('openCam').disabled = $('imgIn').disabled = false;
  msg.textContent = 'Đang tải thêm dữ liệu để dùng khi mất mạng…';
  try {
    for (const f of OFFLINE) if (!(await fetch('lib/' + f)).ok) throw new Error(f);
    msg.textContent = 'Đã tải đủ, dùng được cả khi mất mạng.';
  } catch (e) { console.error(e); msg.textContent = 'Chưa tải đủ dữ liệu để dùng khi mất mạng. Lần mở sau app sẽ tải tiếp.'; }
})().catch((e) => { console.error(e); $('load').textContent = 'Chưa tải được bộ xử lý ảnh. Cậu kiểm tra mạng, mở bằng cửa sổ Safari thường (không phải Riêng tư) rồi thử lại nhé.'; });
