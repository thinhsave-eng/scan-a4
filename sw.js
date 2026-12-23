// Đổi LIB khi thay thư viện trong lib/. File của app tự cập nhật khi có mạng.
const LIB = 'lib-1', APP = 'app';
const libs = ['opencv.js', 'pdf-lib.esm.min.js', 'fflate.js', 'tesseract.esm.min.js', 'worker.min.js', 'pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs', 'core/tesseract-core-simd-lstm.wasm.js',
  'core/tesseract-core-relaxedsimd-lstm.wasm.js', 'lang/vie.traineddata.gz', 'lang/eng.traineddata.gz'].map((f) => 'lib/' + f);
const app = ['./', 'app.js', 'image.js', 'util.js', 'style.css', 'manifest.webmanifest', 'icon-180.png'];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(APP)).addAll(app);
  const c = await caches.open(LIB);
  for (const f of libs) if (!await c.match(f)) await c.add(f);
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // chỉ dọn cache của app này: tên miền github.io dùng chung cho các kho khác
  for (const k of await caches.keys()) if (k.startsWith('lib-') && k !== LIB) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    if (u.pathname.includes('/lib/')) {
      const c = await caches.open(LIB), hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(c.put(e.request, r.clone()));
      return r;
    }
    const c = await caches.open(APP);
    try {
      const r = await fetch(e.request, { signal: AbortSignal.timeout(4000) });
      if (r.ok) await c.put(e.request, r.clone());
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
