// Lưu app và thư viện trên máy để chạy khi mất mạng.
// Thư viện: lấy trong lib/ nếu có, không có thì tải đúng phiên bản từ kho npm (jsDelivr).
// Đổi phiên bản thư viện thì đổi cả tên LIB.
const LIB = 'lib-1', APP = 'app', CDN = 'https://cdn.jsdelivr.net/npm/';
const app = ['./', 'app.js', 'ui.js', 'image.js', 'crop.js', 'ocr.js', 'util.js', 'pdfkit.js', 'table.js', 'convert.js', 'tools.js', 'fill.js', 'card.js', 'theme.js', 'protect.js', 'compare.js', 'diff.js',
  'style.css', 'tools.css', 'manifest.webmanifest', 'icon.svg'];
const from = {
  'opencv.js': '@techstark/opencv-js@4.10.0-release.1/dist/opencv.js',
  'pdf-lib.esm.min.js': 'pdf-lib@1.17.1/dist/pdf-lib.esm.min.js',
  'fflate.js': 'fflate@0.8.4/esm/browser.js',
  'tesseract.esm.min.js': 'tesseract.js@7.0.0/dist/tesseract.esm.min.js',
  'worker.min.js': 'tesseract.js@7.0.0/dist/worker.min.js',
  'qpdf.': '@jspawn/qpdf-wasm@0.0.2/qpdf.',
  'core/': 'tesseract.js-core@7.0.0/',
  'lang/vie': '@tesseract.js-data/vie@1.0.0/4.0.0_best_int/vie',
  'lang/eng': '@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng',
  'pdfjs/pdf.': 'pdfjs-dist@4.10.38/legacy/build/pdf.',
  'pdfjs/': 'pdfjs-dist@4.10.38/',
};
self.addEventListener('install', (e) => e.waitUntil(caches.open(APP).then((c) => c.addAll(app)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // chỉ dọn cache của app này: tên miền github.io dùng chung cho các kho khác
  for (const k of await caches.keys()) if (k.startsWith('lib-') && k !== LIB) await caches.delete(k);
  await self.clients.claim();
})()));

async function getLib(url, path) {
  const c = await caches.open(LIB), hit = await c.match(url);
  if (hit) return hit;
  let r = await fetch(url);
  const k = Object.keys(from).find((x) => path.startsWith(x));
  if (!r.ok && k) r = await fetch(CDN + from[k] + path.slice(k.length));
  if (!r.ok) return r;
  const type = /\.m?js$/.test(path) ? 'text/javascript' : /\.wasm$/.test(path) ? 'application/wasm' : 'application/octet-stream';
  const res = new Response(await r.blob(), { headers: { 'Content-Type': type } });
  await c.put(url, res.clone());
  return res;
}
async function getApp(req) {
  const c = await caches.open(APP);
  try {
    // no-cache ở cả hai chiều: nếu không, bản cũ còn hiện tới 10 phút sau khi cập nhật
    const r = await fetch(req, { cache: 'no-cache', signal: AbortSignal.timeout(4000) });
    if (!r.ok) return r;
    const headers = new Headers(r.headers); headers.set('Cache-Control', 'no-cache');
    const res = new Response(r.body, { headers });
    await c.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}
self.addEventListener('fetch', (e) => {
  const base = new URL('./', location.href).href, url = e.request.url;
  if (e.request.method !== 'GET' || !url.startsWith(base)) return;
  const path = url.slice(base.length);
  e.respondWith(path.startsWith('lib/') ? getLib(url, path.slice(4)) : getApp(e.request));
});
