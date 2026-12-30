// So sánh hai bản văn bản (PDF, Word): khác chữ và khác hình
import { $, on, job, load, isPdf, toBlob, toast } from './ui.js';
import { openView, renderPdf } from './pdfkit.js';
import { linesOf, hasText, ocrScale } from './convert.js';
import { ocrWorker } from './ocr.js';
import { blocksToText } from './util.js';
import { words, isPageNo, diff } from './diff.js';

const side = {};
for (const k of ['A', 'B']) on('k' + k, async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  side[k]?.view?.destroy(); delete side[k]; reset(); $('k' + k + 'Info').textContent = `Đang mở "${f.name}"…`;
  try {
    if (isPdf(f)) { const view = await openView(await f.arrayBuffer(), f.name); side[k] = { name: f.name, view }; $('k' + k + 'Info').textContent = `${f.name}: ${view.numPages} trang`; }
    else if (/\.docx$/i.test(f.name)) { side[k] = { name: f.name, texts: [await docxText(f)] }; $('k' + k + 'Info').textContent = f.name; }
    else throw new Error('Chỉ nhận file PDF hoặc Word .docx');
  } catch (err) { console.error(err); $('k' + k + 'Info').textContent = err.message; }
  $('kGo').disabled = !(side.A && side.B); $('kSee').disabled = !(side.A?.view && side.B?.view);
}, 'change');
function reset() { $('kGo').disabled = $('kSee').disabled = true; $('kOut').hidden = $('kPic').hidden = true; $('kMsg').textContent = ''; }

async function docxText(f) {
  const { unzipSync, strFromU8 } = await load('./lib/fflate.js');
  let xml;
  try { xml = strFromU8(unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (x) => x.name === 'word/document.xml' })['word/document.xml']); } catch { throw new Error(`Không đọc được "${f.name}"`); }
  const out = [], walk = (n) => {
    for (const c of n.children) {
      if (c.localName === 't') out.push(c.textContent); else if (['tab', 'br', 'cr'].includes(c.localName) && n.localName === 'r') out.push(' ');
      else if (!['del', 'moveFrom', 'Fallback'].includes(c.localName)) walk(c); // chữ đã xóa bằng Track Changes thì bỏ qua
    }
    if (n.localName === 'p') out.push('\n');
  };
  walk(new DOMParser().parseFromString(xml, 'application/xml').documentElement);
  return out.join('');
}
async function readPdf(s, say, label) {
  if (s.texts) return 0;
  const texts = []; let worker, scanned = 0;
  try {
    for (let i = 1; i <= s.view.numPages; i++) {
      say(`Đang đọc ${label}, trang ${i}/${s.view.numPages}…`);
      const pg = await s.view.getPage(i), lines = (await linesOf(pg)).map((l) => l.cells.map((c) => c.text).join(' '));
      if (lines.length && isPageNo(lines[0])) lines.shift(); if (lines.length && isPageNo(lines.at(-1))) lines.pop();
      if (lines.join('').length >= 30) { texts.push(lines.join('\n')); continue; }
      scanned++; worker ??= await ocrWorker('vie', (p) => say(`Đang nhận diện chữ ${label}, trang ${texts.length + 1}: ${p}%`));
      const c = await renderPdf(pg, ocrScale(pg)), { data } = await worker.recognize(await toBlob(c, 0.95), {}, { blocks: true }); c.width = 0;
      texts.push(blocksToText(data.blocks ?? []));
    }
  } finally { await worker?.terminate(); }
  s.texts = texts; s.scanned = scanned;
  return scanned;
}
const flat = (s) => { const w = [], page = []; s.texts.forEach((t, i) => { for (const x of words(t)) { w.push(x); page.push(i + 1); } }); return { w, page, paged: !!s.view }; };

let found = [];
job('kGo', 'kMsg', async (say) => {
  $('kOut').hidden = true;
  await readPdf(side.A, say, 'bản cũ'); await readPdf(side.B, say, 'bản mới');
  const a = flat(side.A), b = flat(side.B), list = diff(a.w, b.w);
  if (!a.w.length || !b.w.length) throw new Error('Có file không đọc được chữ. Thử nút So hình');
  if (!list) throw new Error('Hai bản khác nhau quá nhiều nên không so từng chỗ được. Kiểm tra lại đã chọn đúng hai bản của cùng một văn bản chưa');
  found = list.map((d) => {
    const del = a.w.slice(d.a0, d.a1).join(' '), ins = b.w.slice(d.b0, d.b1).join(' ');
    return { del, ins, num: /\d/.test(del + ins), kind: !del ? 'Thêm' : !ins ? 'Bỏ' : 'Sửa', pre: b.w.slice(Math.max(0, d.b0 - 8), d.b0).join(' '), post: b.w.slice(d.b1, d.b1 + 8).join(' '),
      where: b.paged && b.page.length ? `trang ${b.page[Math.min(d.b0, b.page.length - 1)]} bản mới` : a.paged ? `trang ${a.page[Math.min(d.a0, a.page.length - 1)]} bản cũ` : '' };
  }).sort((x, y) => y.num - x.num); // chỗ có con số lên trước, còn lại giữ thứ tự trong văn bản
  const scan = side.A.scanned || side.B.scanned;
  say(`${found.length ? `Có ${found.length} chỗ khác, ${found.filter((x) => x.num).length} chỗ liên quan con số.` : 'Phần chữ của hai bản giống hệt nhau.'}${scan ? '\nCó trang scan phải nhận diện chữ, chỗ báo khác có thể do đọc nhầm.' : ''}\nHình ảnh, con dấu, chữ ký, đầu trang và chân trang của Word không nằm trong phần so chữ.`);
  $('kList').replaceChildren(...found.slice(0, 500).map((x) => {
    const li = document.createElement('li'), h = document.createElement('small'), p = document.createElement('p'), el = (t, s) => { const n = document.createElement(t); n.textContent = s; return n; };
    h.textContent = [x.kind + (x.num ? ' con số' : ''), x.where].filter(Boolean).join(', ');
    p.append(x.pre && `…${x.pre} `); if (x.del) p.append(el('del', x.del), ' '); if (x.ins) p.append(el('ins', x.ins), ' '); p.append(x.post && `${x.post}…`);
    li.append(h, p); return li;
  }));
  $('kOut').hidden = !found.length;
});
on('kCopy', async () => {
  await navigator.clipboard.writeText(`So sánh "${side.A.name}" với "${side.B.name}": ${found.length} chỗ khác\n` + found.map((x, i) => `${i + 1}. ${x.kind}${x.where ? ` (${x.where})` : ''}: ${x.del ? `"${x.del}"` : ''}${x.del && x.ins ? ' thành ' : ''}${x.ins ? `"${x.ins}"` : ''}`).join('\n'));
  toast('Đã chép danh sách thay đổi');
});

/* ---------- So hình ---------- */
let at = 1, run = 0;
async function pic() {
  const me = ++run, n = Math.max(side.A.view.numPages, side.B.view.numPages), W = 1000;
  $('kNo').textContent = `Trang ${at}/${n}`; $('kPrev').disabled = at === 1; $('kNext').disabled = at === n; $('kPicMsg').textContent = 'Đang so…';
  const cs = [];
  for (const k of ['A', 'B']) {
    if (at > side[k].view.numPages) { cs.push(null); continue; }
    const pg = await side[k].view.getPage(at), v = pg.getViewport({ scale: 1 }); cs.push(await renderPdf(pg, W / v.width));
  }
  if (me !== run) return;
  const [a, b] = cs, c = document.createElement('canvas');
  if (!a || !b) { $('kCanvas').replaceChildren(a ?? b); $('kPicMsg').textContent = `Trang này chỉ có ở ${a ? 'bản cũ' : 'bản mới'}.`; return; }
  c.width = b.width; c.height = b.height;
  const g = c.getContext('2d', { willReadFrequently: true }), px = (s) => { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.filter = 'blur(1px)'; g.drawImage(s, 0, 0, c.width, c.height); g.filter = 'none'; return g.getImageData(0, 0, c.width, c.height).data; };
  const p = px(a), q = px(b), w = c.width, cell = 8, hit = new Set();
  for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 210) { const n4 = i / 4; hit.add(Math.floor((n4 % w) / cell) + ',' + Math.floor(n4 / w / cell)); }
  g.drawImage(b, 0, 0); g.fillStyle = '#ff2d3d59';
  for (const h of hit) { const [x, y] = h.split(','); g.fillRect(x * cell - 2, y * cell - 2, cell + 4, cell + 4); }
  $('kCanvas').replaceChildren(c);
  $('kPicMsg').textContent = hit.size ? 'Vùng tô đỏ là chỗ khác, hiện trên bản mới. Bản scan lệch vài milimét cũng bị tô.' : 'Trang này hai bản giống nhau.';
}
on('kSee', () => { at = 1; $('kPic').hidden = false; return pic(); });
on('kPrev', () => { at--; return pic(); });
on('kNext', () => { at++; return pic(); });
