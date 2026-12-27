// Nhận diện chữ bằng Tesseract, chạy ngay trên máy
import { load } from './ui.js';
export async function ocrWorker(lang, progress) {
  const { default: Tesseract } = await load('./lib/tesseract.esm.min.js');
  const at = (p) => new URL(p, location.href).href;
  return Tesseract.createWorker(lang, 1, {
    workerPath: at('lib/worker.min.js'), corePath: at('lib/core'), langPath: at('lib/lang'), workerBlobURL: false, cacheMethod: 'none',
    logger: (m) => { if (m.status === 'recognizing text') progress(Math.round(m.progress * 100)); },
  });
}
