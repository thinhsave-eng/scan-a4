// So hai đoạn văn bản theo từng từ. Hàm thuần, kiểm tra bằng: node test.mjs
export const words = (s) => s.normalize('NFC').match(/\S+/g) ?? [];
export const isPageNo = (s) => /^(trang\s*)?[-–]?\s*\d+\s*[-–]?(\s*\/\s*\d+)?$/i.test(s.trim());

// Thuật toán Myers. Trả về [{a0,a1,b0,b1}]: đoạn a[a0..a1) đổi thành b[b0..b1)
export function diff(a, b, max = 4000) {
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) s++;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - s, m = eb - s, off = Math.min(max, n + m) + 1, v = new Int32Array(2 * off + 1), trace = [];
  if (!n && !m) return [];
  let d = 0, done = false;
  for (; d < off && !done; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      while (x < n && x - k < m && a[s + x] === b[s + x - k]) x++;
      v[off + k] = x;
      if (x >= n && x - k >= m) { done = true; break; }
    }
  }
  if (!done) return null; // hai bản khác nhau quá nhiều, so từng từ không còn ý nghĩa
  const ops = []; let x = n, y = m;
  for (d--; d > 0; d--) {
    const t = trace[d], at = (k) => t[k + d + 1], k = x - y, down = k === -d || (k !== d && at(k - 1) < at(k + 1)), pk = down ? k + 1 : k - 1, px = at(pk), py = px - pk;
    ops.push(down ? [px, px, py, py + 1] : [px, px + 1, py, py]);
    x = px; y = py;
  }
  const out = [];
  for (const [a0, a1, b0, b1] of ops.reverse()) {
    const l = out.at(-1);
    if (l && a0 + s - l.a1 <= 1 && b0 + s - l.b1 <= 1) { l.a1 = a1 + s; l.b1 = b1 + s; } else out.push({ a0: a0 + s, a1: a1 + s, b0: b0 + s, b1: b1 + s });
  }
  return out;
}
