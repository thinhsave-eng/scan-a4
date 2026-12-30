// Không bắt buộc. Tải sẵn thư viện vào lib/ để app không cần jsDelivr. Chạy: node build.mjs
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'scan-a4-')), nm = join(dir, 'node_modules');
writeFileSync(join(dir, 'package.json'), '{"private":true}');
execSync('npm install --ignore-scripts --no-audit --no-fund --save-exact @techstark/opencv-js@4.10.0-release.1 tesseract.js@7.0.0 tesseract.js-core@7.0.0 pdf-lib@1.17.1 @jspawn/qpdf-wasm@0.0.2 fflate@0.8.4 pdfjs-dist@4.10.38 @tesseract.js-data/vie@1.0.0 @tesseract.js-data/eng@1.0.0', { cwd: dir, stdio: 'inherit' });

const files = {
  '@techstark/opencv-js/dist/opencv.js': 'opencv.js',
  'pdf-lib/dist/pdf-lib.esm.min.js': 'pdf-lib.esm.min.js',
  'fflate/esm/browser.js': 'fflate.js',
  '@jspawn/qpdf-wasm/qpdf.js': 'qpdf.js',
  '@jspawn/qpdf-wasm/qpdf.wasm': 'qpdf.wasm',
  'tesseract.js/dist/tesseract.esm.min.js': 'tesseract.esm.min.js',
  'tesseract.js/dist/worker.min.js': 'worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js': 'core/tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'core/tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js': 'core/tesseract-core-relaxedsimd-lstm.wasm.js',
  '@tesseract.js-data/vie/4.0.0_best_int/vie.traineddata.gz': 'lang/vie.traineddata.gz',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'lang/eng.traineddata.gz',
  'pdfjs-dist/legacy/build/pdf.min.mjs': 'pdfjs/pdf.min.mjs',
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs': 'pdfjs/pdf.worker.min.mjs',
  'pdfjs-dist/cmaps': 'pdfjs/cmaps',
  'pdfjs-dist/standard_fonts': 'pdfjs/standard_fonts',
};
rmSync('lib', { recursive: true, force: true });
mkdirSync('lib');
for (const [from, to] of Object.entries(files)) cpSync(join(nm, from), join('lib', to), { recursive: true });
rmSync(dir, { recursive: true, force: true });
