// Bàn làm việc theo trang: gộp, tách, sắp xếp, xoay, xóa, đánh số, đóng dấu chữ. File gốc không bị sửa.
import { $, askSave, unsaved } from './ui.js';
import { openDoc, pdfLib, renderPdf, crop, place, textPng, signedNote, norm, zip } from './pdfkit.js';
import { safeName, parseRanges } from './util.js';

let docs = [], pages = [], hist = [], busy = false, drag = null, uid = 0;
const thumbs = new Map(); // "id:góc xoay" -> ảnh xem trước

const say = (t, err = false) => { $('tMsg').textContent = t; $('tMsg').classList.toggle('err', err); };
const snap = () => { hist.push(pages.map((p) => ({ ...p }))); if (hist.length > 30) hist.shift(); };

/* ---------- Mở file, xem trước ---------- */
async function addFiles(list) {
  if (busy || !list.length) return;
  busy = true; state();
  const add = [], bad = [], first = !pages.length;
  for (const f of list) {
    say(`Đang đọc "${f.name}"…`);
    try {
      const doc = await openDoc(f), d = docs.push(doc) - 1;
      for (let i = 0; i < doc.n; i++) add.push({ id: ++uid, d, i, rot: 0, sel: false });
    } catch (e) { console.error(e); bad.push(e.message); }
  }
  if (add.length) {
    snap(); pages.push(...add);
    if (first) $('tName').value = `${safeName(docs[add[0].d].name).replace(/\.\w{3,4}$/, '')}_moi`;
  }
  say([add.length && `Đã thêm ${add.length} trang.`, ...bad].filter(Boolean).join('\n'), bad.length > 0);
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
      const c = await renderPdf(pg, Math.min(280 / v.width, 352 / v.height), rotation);
      thumbs.set(key, c.toDataURL('image/jpeg', 0.8)); c.width = 0; // iPhone giới hạn bộ nhớ canvas, trả lại ngay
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
function state() {
  if (pages.length) unsaved.add('tools'); else unsaved.delete('tools');
  const s = pages.filter((p) => p.sel).length;
  $('tWork').hidden = $('tBar').hidden = !pages.length && !hist.length;
  $('tCount').textContent = `${pages.length} trang, đang chọn ${s}`;
  $('tRot').disabled = $('tDel').disabled = $('tNone').disabled = busy || !s;
  $('tAll').disabled = $('tClear').disabled = $('tGo').disabled = busy || !pages.length;
  $('tUndo').disabled = busy || !hist.length; $('tIn').disabled = busy;
  $('tRange').hidden = $('tMode').value !== 'range';
  const names = [...new Set(pages.map((p) => p.d))].filter((d) => docs[d].signed).map((d) => docs[d].name);
  $('tWarn').textContent = names.length ? signedNote(names.join(', ')) : '';
}

/* ---------- Xuất file ---------- */
async function build(list) {
  const { PDFDocument, StandardFonts, degrees } = await pdfLib(), out = await PDFDocument.create(), res = [];
  for (const d of new Set(list.map((p) => p.d))) { // chép mỗi file nguồn một lần để font, ảnh dùng chung không bị nhân bản
    const at = list.flatMap((p, k) => (p.d === d ? [k] : []));
    (await out.copyPages(docs[d].lib, at.map((k) => list[k].i))).forEach((pg, j) => { res[at[j]] = pg; });
  }
  res.forEach((pg, k) => { pg.setRotation(degrees(norm(pg.getRotation().angle + list[k].rot))); out.addPage(pg); });
  const txt = $('tsText').value.trim();
  if ($('tsOn').checked && txt) {
    const corner = $('tsPos').value === 'corner', s = textPng(txt, $('tsColor').value, { frame: corner }), img = await out.embedPng(s.url);
    for (const pg of res) {
      const { W, H } = crop(pg);
      if (corner) {
        const w = Math.min(30 * s.ar, W * 0.45), h = w / s.ar, q = place(pg, W - w - 22, H - h - 20);
        pg.drawImage(img, { x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r), opacity: 0.9 });
      } else {
        const a = $('tsPos').value === 'flat' ? 0 : Math.atan2(H, W), w = Math.min((a ? Math.hypot(W, H) : W) * 0.62, s.ar * 110), h = w / s.ar;
        const q = place(pg, W / 2 - w / 2 * Math.cos(a) + h / 2 * Math.sin(a), H / 2 - w / 2 * Math.sin(a) - h / 2 * Math.cos(a));
        pg.drawImage(img, { x: q.x, y: q.y, width: w, height: h, rotate: degrees(q.r + a * 180 / Math.PI), opacity: +$('tsOp').value });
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
function outputs(name) {
  const mode = $('tMode').value;
  if (mode === 'sel') {
    const s = pages.filter((p) => p.sel);
    if (!s.length) throw new Error('Chưa chọn trang nào');
    return [[name, s]];
  }
  if (mode === 'each') return pages.map((p, k) => [`${name}_trang ${String(k + 1).padStart(String(pages.length).length, '0')}`, [p]]);
  if (mode === 'range') return parseRanges($('tRange').value, pages.length).map(([a, b], k) => [`${name}_${k + 1}_trang ${a}-${b}`, pages.slice(a - 1, b)]);
  return [[name, pages]];
}
async function go() {
  if (busy) return;
  const name = safeName($('tName').value, 'Tai_lieu');
  let file;
  busy = true; state();
  try {
    const sets = outputs(name), made = {};
    for (const [i, [n, list]] of sets.entries()) { say(`Đang tạo file ${i + 1}/${sets.length}…`); made[`${n}.pdf`] = await build(list); }
    file = sets.length === 1 ? { name, ext: 'pdf', data: Object.values(made)[0] } : { name, ext: 'zip', data: await zip(made) };
    say(sets.length === 1 ? 'Đã tạo file.' : `Đã tạo ${sets.length} file, nằm chung trong một file .zip.`);
  } catch (e) { console.error(e); say(e.message || 'Chưa tạo được file, vui lòng thử lại', true); }
  busy = false; state();
  if (file) { unsaved.delete('tools'); askSave([file]); }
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

// Các ô Gộp, Tách, Sắp xếp, Đánh số, Ảnh sang PDF dùng chung màn hình này, chỉ khác tùy chọn mở sẵn
let last = '';
function preset() {
  const r = location.hash.slice(1);
  if (!['gop', 'tach', 'trang', 'so', 'chim', 'anh'].includes(r)) return;
  $('tMode').value = r === 'tach' ? 'range' : 'one';
  $('tOpts').open = r === 'so' || r === 'chim';
  // vào mục Dấu chìm thì bật sẵn, sang mục khác thì tắt để không đóng dấu nhầm khi gộp, tách
  if (r === 'chim') { $('tsOn').checked = true; $('tsPos').value = 'cross'; } else if (last === 'chim') { $('tsOn').checked = false; $('tsPos').value = 'corner'; }
  last = r; $('tNum').hidden = r === 'chim' && !$('tnOn').checked;
  state();
}
addEventListener('hashchange', preset);
preset(); state();
