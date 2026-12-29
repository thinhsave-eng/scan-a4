import { $, PDF, on, toast, isPdf, toBlob, toCanvas, fullQuad, askSave, unsaved } from './ui.js';
import { cvReady, findQuad, renderPage, signature, similarity } from './image.js';
import { defaultName, blocksToText, docxParts } from './util.js';
import { pickQuad } from './crop.js';
import { pdfLib, openView, addImage, zip } from './pdfkit.js';
import { ocrWorker } from './ocr.js';
import { findable } from './convert.js';

const pages = []; // {src: ảnh gốc, quad: 4 góc, mode, ink, rot, out: ảnh đã làm sạch, url}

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
  if (pages.length) unsaved.add('scan'); else unsaved.delete('scan');
  $('empty').hidden = pages.length > 0;
  $('exports').hidden = $('scanHead').hidden = !pages.length;
  $('scanCount').textContent = `${pages.length} trang`;
  $('toPdf').disabled = $('toWord').disabled = $('toFind').disabled = $('newScan').disabled = $('imgIn').disabled = importing || pages.some((p) => !p.out || p.busy);
  $('camCount').textContent = pages.length ? `(${pages.length})` : '';
  $('grid').replaceChildren(...pages.map((p, i) => {
    const li = document.createElement('li'), b = document.createElement('button'), box = document.createElement('span'), s = document.createElement('small');
    if (p.url) { const im = new Image(); im.src = p.url; im.alt = ''; box.append(im); } else box.textContent = 'Đang xử lý…';
    s.textContent = `Trang ${i + 1}`; b.append(box, s); b.onclick = () => openEditor(p); li.append(b);
    return li;
  }));
}
async function importPdf(f) {
  toast(`Đang mở "${f.name}"…`);
  const doc = await openView(await f.arrayBuffer(), f.name);
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), v = pg.getViewport({ scale: 1 });
      const viewport = pg.getViewport({ scale: 2339 / Math.max(v.width, v.height) }), c = document.createElement('canvas');
      c.width = Math.round(viewport.width); c.height = Math.round(viewport.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport }).promise;
      await addPage(c, null, null, true);
      pg.cleanup();
    }
  } finally { $('toast').hidden = true; await doc.destroy(); }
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
  if (missed) toast(`${missed} ảnh chưa nhận ra mép giấy. Mở trang đó, bấm Chỉnh góc`);
}, 'change');

/* ---------- Camera ---------- */
let stream, timer, autoOn = true, retake = null, lastSig = null, steady = null, saving = false;
const video = $('video');
async function startStream() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Trình duyệt này không mở được camera. Dùng Safari hoặc bấm Chọn ảnh, PDF');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
  } catch (e) {
    throw new Error(e.name === 'NotAllowedError' ? 'Camera đang bị chặn. Cho phép camera với trang này trong cài đặt Safari' : 'Không mở được camera. Dùng nút Chọn ảnh, PDF');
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
  if (lastSig && similarity(sig, lastSig) > SAME) { hint.textContent = 'Đã chụp trang này. Đổi trang khác'; return; }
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
    $('hint').textContent = quad ? `Đã chụp trang ${pages.length}` : 'Đã chụp, nhưng chưa rõ mép giấy, cần chỉnh góc sau';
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

let newArmed = 0;
on('newScan', () => {
  if (Date.now() - newArmed > 4000) { newArmed = Date.now(); toast(`Bấm lần nữa để xóa cả ${pages.length} trang. Trang chưa lưu sẽ mất`); return; }
  newArmed = 0; $('toast').hidden = true;
  for (const p of pages.splice(0)) URL.revokeObjectURL(p.url);
  drawGrid();
});

on('edCrop', async () => {
  const page = cur, quad = await pickQuad(await toCanvas(page.src), page.quad);
  if (quad && cur === page) return change({ quad, fit: !!page.pdf });
});

/* ---------- Xuất file ---------- */
async function scanPdf() {
  const { PDFDocument } = await pdfLib(), doc = await PDFDocument.create();
  for (const p of pages) await addImage(doc, p.out);
  return doc.save();
}
on('toPdf', async () => askSave([{ name: defaultName(), ext: 'pdf', data: await scanPdf() }]));
on('toFind', async () => findable(new File([await scanPdf()], `${defaultName()}.pdf`, { type: PDF })));

/* ---------- Nhận diện chữ, xuất Word ---------- */
let ocrRun = 0;
on('toWord', async () => {
  const run = ++ocrRun, msg = $('ocMsg');
  $('ocr').hidden = false; $('ocSave').disabled = true; $('ocPages').replaceChildren();
  msg.textContent = 'Đang chuẩn bị bộ nhận diện chữ…';
  let worker, now = 0;
  try {
    worker = await ocrWorker($('lang').value, (p) => { if (run === ocrRun) msg.textContent = `Đang đọc trang ${now}/${pages.length}: ${p}%`; });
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
    msg.textContent = low ? 'Có trang đọc chưa chắc. Đối chiếu kỹ với bản gốc trước khi lưu.' : 'Đối chiếu lại số tiền, ngày tháng, mã số trước khi lưu.';
    $('ocSave').disabled = false;
  } catch (e) {
    console.error(e); if (run === ocrRun) msg.textContent = 'Chưa nhận diện được chữ. Kiểm tra mạng (lần đầu cần tải dữ liệu) rồi thử lại.';
  } finally { await worker?.terminate(); }
});
on('lang', () => $('toWord').click(), 'change');
on('ocBack', () => { ocrRun++; $('ocr').hidden = true; });
on('ocSave', async () => {
  const data = await zip(docxParts([...document.querySelectorAll('#ocPages textarea')].map((t) => t.value)));
  askSave([{ name: defaultName(), ext: 'docx', data }]);
});

/* ---------- Khởi động ---------- */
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
})().catch((e) => { console.error(e); $('load').textContent = 'Chưa tải được bộ xử lý ảnh. Kiểm tra mạng, mở bằng cửa sổ Safari thường (không phải Riêng tư) rồi thử lại.'; });
