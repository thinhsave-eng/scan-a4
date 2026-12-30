// Đặt và gỡ mật khẩu PDF bằng qpdf, chạy ngay trên máy
import { $, on, job, load, askSave, sizeText } from './ui.js';
import { openView, isSigned, signedNote } from './pdfkit.js';
import { safeName } from './util.js';

const at = (p) => new URL(p, location.href).href;
async function qpdf(data, args) { // trả về null nếu sai mật khẩu hoặc file hỏng
  const had = globalThis.exports;
  if (!qpdf.make) { await load('./lib/qpdf.js'); qpdf.make = globalThis.exports.Module; globalThis.exports = had; }
  const m = await qpdf.make({ noInitialRun: true, locateFile: () => at('lib/qpdf.wasm'), print() {}, printErr() {} });
  m.FS.writeFile('/i.pdf', data);
  try { m.callMain([...args, '/i.pdf', '/o.pdf']); } catch (e) { if (e.status === undefined) throw e; }
  try { return m.FS.readFile('/o.pdf'); } catch { return null; }
}
const locked = (u8) => /\/Encrypt\b/.test(new TextDecoder('latin1').decode(u8));
const base = (f) => safeName(f.name).replace(/\.\w{3,4}$/, '');
const file = {};
async function pick(k, e) {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return null;
  $(k + 'Go').disabled = true; $(k + 'Msg').textContent = ''; delete file[k];
  const u8 = new Uint8Array(await f.arrayBuffer());
  if (!new TextDecoder('latin1').decode(u8.subarray(0, 1024)).includes('%PDF')) { $(k + 'Info').textContent = `"${f.name}" không phải file PDF`; return null; }
  return { f, u8, lock: locked(u8), sign: isSigned(u8) ? '\n' + signedNote(f.name) : '' };
}

/* ---------- Đặt mật khẩu ---------- */
on('pIn', async (e) => {
  const d = await pick('p', e); if (!d) return;
  if (d.lock) { $('pInfo').textContent = `"${d.f.name}" đang bị khóa sẵn. Mở khóa file ở mục Mở khóa PDF trước.`; return; }
  file.p = d; $('pInfo').textContent = `${d.f.name}: ${sizeText(d.f.size)}${d.sign}`; $('pGo').disabled = false;
}, 'change');
on('pShow', (e) => { $('pA').type = $('pB').type = e.target.checked ? 'text' : 'password'; }, 'change');
job('pGo', 'pMsg', async (say) => {
  const a = $('pA').value, d = file.p;
  if (a.length < 6) throw new Error('Mật khẩu cần ít nhất 6 ký tự');
  if (/[^\x21-\x7e]/.test(a)) throw new Error('Mật khẩu chỉ dùng chữ không dấu, số, ký hiệu, không có dấu cách, để phần mềm nào cũng mở được');
  if (a !== $('pB').value) throw new Error('Hai lần nhập mật khẩu chưa giống nhau');
  say('Đang khóa file…');
  // mật khẩu quản lý phải khác mật khẩu mở thì phần chặn in, sao chép mới có tác dụng
  const owner = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const data = await qpdf(d.u8, ['--encrypt', a, owner, '256', ...($('pPrint').checked ? ['--print=none'] : []), ...($('pCopy').checked ? ['--extract=n'] : []), ...($('pEdit').checked ? ['--modify=none'] : []), '--']);
  if (!data) throw new Error('Không khóa được file này, có thể file bị hỏng');
  (await openView(data.slice(), d.f.name, a)).destroy(); // mở thử bằng chính mật khẩu vừa đặt
  say('Đã khóa và mở thử được bằng mật khẩu vừa đặt. Quên mật khẩu thì không lấy lại được, nên giữ file gốc và báo mật khẩu cho người nhận qua kênh khác.');
  $('pA').value = $('pB').value = '';
  askSave([{ name: `${base(d.f)}_khoa`, ext: 'pdf', data }]);
});

/* ---------- Mở khóa ---------- */
on('uIn', async (e) => {
  $('uPassRow').hidden = true; $('uPass').value = '';
  const d = await pick('u', e); if (!d) return;
  if (!d.lock) { $('uInfo').textContent = `"${d.f.name}" không bị khóa, dùng được ngay.`; return; }
  $('uInfo').textContent = 'Đang kiểm tra file…';
  d.free = await qpdf(d.u8, ['--decrypt']); // không cần mật khẩu mở: file chỉ bị chặn in, sao chép, chỉnh sửa
  file.u = d; $('uPassRow').hidden = !!d.free; $('uGo').disabled = false;
  $('uInfo').textContent = (d.free ? `"${d.f.name}" chỉ bị chặn in, sao chép hoặc chỉnh sửa. Không cần mật khẩu.` : `"${d.f.name}" cần mật khẩu để mở. Nhập mật khẩu được cung cấp.`) + d.sign;
}, 'change');
job('uGo', 'uMsg', async (say) => {
  const d = file.u;
  if (!d.free && !$('uPass').value) throw new Error('Chưa nhập mật khẩu');
  say('Đang mở khóa…');
  const data = d.free ?? await qpdf(d.u8, ['--decrypt', `--password=${$('uPass').value}`]);
  if (!data) throw new Error('Mật khẩu chưa đúng. App không dò được mật khẩu đã quên.');
  say('Đã mở khóa. File gốc vẫn giữ nguyên mật khẩu.'); $('uPass').value = '';
  askSave([{ name: `${base(d.f)}_mo khoa`, ext: 'pdf', data }]);
});
