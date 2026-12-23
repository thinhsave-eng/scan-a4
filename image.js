// Xử lý ảnh bằng OpenCV: tìm tờ A4, nắn thẳng, làm sạch nền giữ màu dấu
export const A4 = [1654, 2339]; // A4 ở 200 dpi
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const cvReady = (async () => {
  while (!window.cv) await new Promise((r) => setTimeout(r, 50));
  if (window.cv instanceof Promise) window.cv = await window.cv;
  while (!window.cv.Mat) await new Promise((r) => setTimeout(r, 50));
})();

// Giải phóng Mat kể cả khi lỗi, tránh tràn bộ nhớ trên điện thoại
function scoped(fn) {
  const all = [];
  try { return fn((m) => (all.push(m), m)); } finally { all.forEach((m) => m.delete()); }
}

function order(p) { // trên-trái, trên-phải, dưới-phải, dưới-trái
  const c = { x: 0, y: 0 };
  p.forEach((q) => { c.x += q.x / 4; c.y += q.y / 4; });
  const s = [...p].sort((a, b) => Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x));
  const i = s.reduce((m, q, k) => (q.x + q.y < s[m].x + s[m].y ? k : m), 0);
  return [...s.slice(i), ...s.slice(0, i)];
}

function looksA4(q, w, h) {
  const m = 3;
  if (q.some((p) => p.x < m || p.y < m || p.x > w - m || p.y > h - m)) return false; // tờ giấy bị lọt ra ngoài khung
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
    const cos = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / (dist(a, b) * dist(c, b) || 1);
    if (Math.abs(cos) > 0.45) return false;
  }
  const s1 = dist(q[0], q[1]) + dist(q[2], q[3]), s2 = dist(q[1], q[2]) + dist(q[3], q[0]);
  const r = Math.max(s1, s2) / Math.min(s1, s2);
  return r > 1.15 && r < 1.8; // A4 là 1,41, nới ra vì chụp nghiêng
}

const probe = document.createElement('canvas');
// Trả về 4 góc theo tọa độ của canvas truyền vào, hoặc null
export function findQuad(canvas) {
  const k = 480 / Math.max(canvas.width, canvas.height);
  const c = probe;
  c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, 0, 0, c.width, c.height);
  return scoped((t) => {
    const src = t(cv.imread(c)), gray = t(new cv.Mat()), mask = t(new cv.Mat());
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    const k3 = t(cv.Mat.ones(3, 3, cv.CV_8U)), k9 = t(cv.Mat.ones(9, 9, cv.CV_8U));
    let best = null, area = c.width * c.height * 0.18;
    const scan = () => {
      const list = t(new cv.MatVector()), hier = t(new cv.Mat());
      cv.findContours(mask, list, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < list.size(); i++) {
        const cnt = t(list.get(i)), r = cv.boundingRect(cnt);
        if (r.width * r.height <= area) continue;
        const hull = t(new cv.Mat()), ap = t(new cv.Mat());
        cv.convexHull(cnt, hull);
        const ha = cv.contourArea(hull);
        if (ha <= area) continue;
        const len = cv.arcLength(hull, true);
        for (const e of [0.02, 0.035, 0.05]) {
          cv.approxPolyDP(hull, ap, e * len, true);
          if (ap.rows > 4) continue;
          if (ap.rows === 4) {
            const q = order([0, 1, 2, 3].map((j) => ({ x: ap.data32S[j * 2], y: ap.data32S[j * 2 + 1] })));
            const qa = cv.contourArea(ap);
            if (qa > area && qa > ha * 0.93 && looksA4(q, c.width, c.height)) { best = q; area = qa; }
          }
          break;
        }
      }
    };
    for (const [lo, hi] of [[60, 160], [20, 60], [8, 24]]) {
      cv.Canny(gray, mask, lo, hi);
      cv.dilate(mask, mask, k3);
      scan();
    }
    cv.threshold(gray, mask, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
    cv.morphologyEx(mask, mask, cv.MORPH_CLOSE, k9);
    scan();
    if (!best) return null;
    // viền dò được nằm ngoài mép giấy khoảng 1,5 điểm ảnh, kéo vào cho sạch mép
    const cx = best.reduce((s, p) => s + p.x / 4, 0), cy = best.reduce((s, p) => s + p.y / 4, 0);
    return best.map((p) => ({
      x: (p.x - Math.sign(p.x - cx) * 1.5) / k, y: (p.y - Math.sign(p.y - cy) * 1.5) / k,
    }));
  });
}

function warpMat(src, quad, w, h, t) {
  const a = t(cv.matFromArray(4, 1, cv.CV_32FC2, quad.flatMap((p) => [p.x, p.y])));
  const b = t(cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, w, 0, w, h, 0, h]));
  const M = t(cv.getPerspectiveTransform(a, b)), out = t(new cv.Mat());
  cv.warpPerspective(src, out, M, new cv.Size(w, h), cv.INTER_LINEAR, cv.BORDER_REPLICATE);
  return out;
}

// "Dấu vân tay" của trang, để không tự chụp hai lần cùng một tờ
export function signature(canvas, quad) {
  return scoped((t) => {
    const w = 105, h = 148, k = 2;
    const g = t(new cv.Mat()), bg = t(new cv.Mat()), s = t(new cv.Mat());
    cv.cvtColor(warpMat(t(cv.imread(canvas)), quad, w * k, h * k, t), g, cv.COLOR_RGBA2GRAY);
    cv.resize(g, s, new cv.Size(w, h), 0, 0, cv.INTER_AREA);
    cv.GaussianBlur(s, s, new cv.Size(5, 5), 0);
    cv.GaussianBlur(s, bg, new cv.Size(31, 31), 0);
    const v = Float32Array.from(s.data, (x, i) => x - bg.data[i]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 4 || y < 4 || x > w - 5 || y > h - 5) v[y * w + x] = 0;
    const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
    return v.map((x) => x / n);
  });
}
export const similarity = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

const clamp = (x) => (x < 0 ? 0 : x > 255 ? 255 : x);

/* mode: color (giữ màu dấu) | bw (đen trắng) | orig (ảnh gốc) | ocr (bỏ dấu đỏ để đọc chữ)
   fit: giữ tỷ lệ gốc thay vì ép về A4 (ảnh chưa rõ mép, trang PDF); ink: -1 nhạt ... 1 đậm; rot: số lần xoay 90 độ */
export function renderPage(canvas, quad, { mode, ink = 0, rot = 0, fit = false }) {
  const qw = dist(quad[0], quad[1]) + dist(quad[2], quad[3]), qh = dist(quad[1], quad[2]) + dist(quad[3], quad[0]);
  let [w, h] = qw > qh ? [A4[1], A4[0]] : A4;
  if (fit) { const k = Math.min(w / qw, h / qh); w = Math.max(1, Math.round(qw * k)); h = Math.max(1, Math.round(qh * k)); }
  return scoped((t) => {
    const img = warpMat(t(cv.imread(canvas)), quad, w, h, t);
    if (mode !== 'orig') clean(img, w, h, mode, ink, t);
    if (rot) cv.rotate(img, img, [0, cv.ROTATE_90_CLOCKWISE, cv.ROTATE_180, cv.ROTATE_90_COUNTERCLOCKWISE][rot]);
    const out = document.createElement('canvas');
    cv.imshow(out, img);
    return out;
  });
}

function clean(img, w, h, mode, ink, t) {
  // Nền giấy: thu nhỏ, xóa nét chữ, làm mượt, rồi chia ảnh cho nền để mất bóng và ám màu
  const s = t(new cv.Mat()), bgM = t(new cv.Mat());
  cv.resize(img, s, new cv.Size(w >> 3, h >> 3), 0, 0, cv.INTER_AREA);
  cv.cvtColor(s, s, cv.COLOR_RGBA2RGB);
  cv.morphologyEx(s, s, cv.MORPH_CLOSE, t(cv.Mat.ones(15, 15, cv.CV_8U)));
  cv.GaussianBlur(s, s, new cv.Size(9, 9), 0);
  cv.cvtColor(s, s, cv.COLOR_RGB2RGBA);
  cv.resize(s, bgM, new cv.Size(w, h), 0, 0, cv.INTER_LINEAR);
  const d = img.data, bg = bgM.data;
  const bp = (mode === 'bw' ? 95 : 70) + 40 * ink, wp = (mode === 'bw' ? 195 : 208) + 25 * ink, span = 255 / (wp - bp);
  const edge = 10;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    if (x < edge || y < edge || x >= w - edge || y >= h - edge) { d[i] = d[i + 1] = d[i + 2] = 255; continue; }
    const r = Math.min(255, d[i] * 255 / (bg[i] || 1)), g = Math.min(255, d[i + 1] * 255 / (bg[i + 1] || 1)), b = Math.min(255, d[i + 2] * 255 / (bg[i + 2] || 1));
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, v = clamp((lum - bp) * span);
    if (mode === 'ocr' && r - Math.max(g, b) > 35) { d[i] = d[i + 1] = d[i + 2] = 255; continue; }
    let m = 0;
    if (mode === 'color') m = Math.min(1, Math.max(0, (Math.max(r, g, b) - Math.min(r, g, b) - 26) / 28));
    if (!m) { d[i] = d[i + 1] = d[i + 2] = v; continue; }
    const L = clamp((lum - 25 - 25 * ink) * 1.17); // vùng có màu: tăng đậm vừa phải, giữ nguyên sắc
    d[i] = clamp(v + m * (L + (r - lum) * 1.4 - v));
    d[i + 1] = clamp(v + m * (L + (g - lum) * 1.4 - v));
    d[i + 2] = clamp(v + m * (L + (b - lum) * 1.4 - v));
  }
}
