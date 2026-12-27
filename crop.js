// Màn hình kéo 4 góc. pickQuad trả về 4 góc mới, hoặc null nếu bấm Hủy
import { $, on } from './ui.js';

let crop = null;
export const pickQuad = (c, quad) => new Promise((done) => {
  crop = { c, q: quad.map((p) => ({ ...p })), hold: -1, done };
  $('crop').hidden = false; draw();
});
function view() { // ảnh nằm giữa khung, chừa lề để dễ kéo góc
  const cv = $('cropCv'), r = cv.getBoundingClientRect(), pad = 28;
  const k = Math.min((r.width - 2 * pad) / crop.c.width, (r.height - 2 * pad) / crop.c.height);
  return { r, k, x: (r.width - crop.c.width * k) / 2, y: (r.height - crop.c.height * k) / 2 };
}
function draw() {
  if (!crop) return;
  const cv = $('cropCv'), { r, k, x, y } = view(), dpr = devicePixelRatio, g = cv.getContext('2d');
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
const pos = (e) => { const v = view(); return { x: (e.clientX - v.r.left - v.x) / v.k, y: (e.clientY - v.r.top - v.y) / v.k, k: v.k }; };
$('cropCv').addEventListener('pointerdown', (e) => {
  const p = pos(e), d = crop.q.map((q) => Math.hypot(q.x - p.x, q.y - p.y)), i = d.indexOf(Math.min(...d));
  if (d[i] * p.k > 48) return;
  crop.hold = i; crop.dx = crop.q[i].x - p.x; crop.dy = crop.q[i].y - p.y;
  e.target.setPointerCapture(e.pointerId); draw();
});
$('cropCv').addEventListener('pointermove', (e) => {
  if (!crop || crop.hold < 0) return;
  const p = pos(e), lim = (v, m) => Math.min(m, Math.max(0, v));
  crop.q[crop.hold] = { x: lim(p.x + crop.dx, crop.c.width), y: lim(p.y + crop.dy, crop.c.height) }; draw();
});
for (const ev of ['pointerup', 'pointercancel']) $('cropCv').addEventListener(ev, () => { if (crop) { crop.hold = -1; draw(); } });
addEventListener('resize', draw);
const close = (q) => { const { done } = crop; crop = null; $('crop').hidden = true; done(q); };
on('crCancel', () => close(null));
on('crOk', () => {
  const q = crop.q, turn = q.map((p, i) => { const a = q[(i + 1) % 4], b = q[(i + 2) % 4]; return (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x); });
  if (turn.some((t) => t <= 0)) throw new Error('4 góc đang bị chéo nhau, cậu kéo lại giúp tớ nhé');
  close(q);
});
