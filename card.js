// Ghép hai mặt thẻ (CCCD, giấy phép lái xe...) vào một trang A4, đúng kích thước thật
import { $, on, job, toBlob, toCanvas, fullQuad, askSave, unsaved } from './ui.js';
import { cvReady, findQuad, renderPage } from './image.js';
import { pickQuad } from './crop.js';
import { pdfLib } from './pdfkit.js';

const sides = {}; // cF: mặt trước, cB: mặt sau
async function draw(k) {
  const s = sides[k], c = renderPage(s.src, s.quad, { mode: 'orig', fit: true });
  const o = document.createElement('canvas'), tall = c.height > c.width, g = o.getContext('2d'); // thẻ chụp dọc thì xoay ngang
  [o.width, o.height] = tall ? [c.height, c.width] : [c.width, c.height];
  g.translate(o.width / 2, o.height / 2); g.rotate((tall ? -Math.PI / 2 : 0) + (s.flip ? Math.PI : 0)); g.drawImage(c, -c.width / 2, -c.height / 2);
  s.out = await toBlob(o, 0.92);
  const im = new Image(); im.alt = k === 'cF' ? 'Mặt trước' : 'Mặt sau'; im.src = URL.createObjectURL(s.out); im.onload = () => URL.revokeObjectURL(im.src);
  $(k + 'Img').replaceChildren(im);
  $(k + 'Fix').disabled = $(k + 'Rot').disabled = false; $('cGo').disabled = !(sides.cF && sides.cB);
}
for (const k of ['cF', 'cB']) {
  on(k, async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    $('cMsg').textContent = 'Đang tìm mép thẻ…';
    await cvReady;
    const src = await toCanvas(f, 2600), quad = findQuad(src);
    sides[k] = { src, quad: quad ?? fullQuad(src), flip: false }; unsaved.add('card');
    await draw(k);
    $('cMsg').textContent = quad ? '' : 'Chưa nhận ra mép thẻ, cậu bấm Chỉnh góc nhé.';
  }, 'change');
  on(k + 'Fix', async () => { const q = await pickQuad(sides[k].src, sides[k].quad); if (q) { sides[k].quad = q; $('cMsg').textContent = ''; await draw(k); } });
  on(k + 'Rot', () => { sides[k].flip = !sides[k].flip; return draw(k); });
}
job('cGo', 'cMsg', async (say) => {
  const { PDFDocument } = await pdfLib(), doc = await PDFDocument.create(), W = 595.28, H = 841.89, mm = 72 / 25.4, w = 85.6 * mm, h = 53.98 * mm; // khổ thẻ chuẩn ISO
  const pg = doc.addPage([W, H]);
  for (const [i, k] of ['cF', 'cB'].entries()) pg.drawImage(await doc.embedJpg(await sides[k].out.arrayBuffer()), { x: (W - w) / 2, y: H - 110 - h - i * (h + 40), width: w, height: h });
  say('Khi in, cậu chọn tỷ lệ 100% (Actual size) để đúng kích thước thẻ.'); unsaved.delete('card');
  askSave([{ name: 'CCCD_2 mat', ext: 'pdf', data: await doc.save() }]);
});
