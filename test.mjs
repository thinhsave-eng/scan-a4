import assert from 'node:assert/strict';
import { safeName, defaultName, parseRanges, blocksToText, docxParts } from './util.js';
import { words, isPageNo, diff } from './diff.js';
import { toLines, linesToBlocks, linesToRows, parseNumber, xlsxParts } from './table.js';
assert.equal(safeName(' Công văn 405/VTNS.pdf '), 'Công văn 405-VTNS');
assert.equal(safeName('...'), 'Scan');
assert.equal(safeName('a\nb'), 'a-b');
assert.equal(defaultName(new Date(2026, 0, 5, 7, 3)), 'Scan_2026-01-05_0703');
assert.deepEqual(parseRanges('1-3, 5', 5), [[1, 3], [5, 5]]);
for (const bad of ['', '0', '3-1', '1-9', 'a', '1--2']) assert.throws(() => parseRanges(bad, 5));
const L = (text, x0, x1) => ({ text, bbox: { x0, x1 } });
assert.equal(blocksToText([{ paragraphs: [{ lines: [L('TIÊU ĐỀ', 40, 60), L('một hai', 0, 100), L('ba.', 0, 20)] }] }]), 'TIÊU ĐỀ\nmột hai ba.');
assert.equal(blocksToText([]), '');
assert.equal(blocksToText([{ paragraphs: [{ lines: [L('x', 0, 100)] }, { lines: [L('GIÁM ĐỐC', 60, 95), L('Nguyễn Văn A', 55, 98)] }] }]), 'x\nGIÁM ĐỐC\nNguyễn Văn A');
const doc = docxParts(['a & <b>\u0001', 'trang 2'])['word/document.xml'];
assert.ok(doc.includes('a &amp; &lt;b&gt;</w:t>') && doc.split('pageBreakBefore').length === 2);
for (const [s, n] of [['1.234.567', 1234567], ['1,234,567.50', 1234567.5], ['1.234,5', 1234.5], ['(1.200)', -1200], ['-300.000', -300000], ['0', 0], ['12,5', 12.5],
  ['00012', null], ['0123456789', null], ['19036912345678', null], ['01/12/2026', null], ['1.23.456', null], ['8%', null], ['', null]]) assert.equal(parseNumber(s), n, s);
const I = (str, x, y, w = str.length * 5) => ({ str, x, y, w, h: 10 });
const L2 = toLines([I('SAO KÊ TÀI KHOẢN DÀI', 100, 10), I('Ngày', 10, 30), I('Diễn giải', 80, 30), I('Nợ', 200, 30), I('Có', 300, 30),
  I('01/12', 10, 50), I('Thu', 80, 50), I('tiền', 98, 50.5), I('1.500.000', 290, 50), I('02/12', 10, 70), I('Phí', 80, 70), I('11.000', 190, 70), I('nối dòng', 80, 82)]);
const rows = linesToRows(L2);
assert.deepEqual(rows.map((r) => r.cells), [['', 'SAO KÊ TÀI KHOẢN DÀI', '', ''], ['Ngày', 'Diễn giải', 'Nợ', 'Có'], ['01/12', 'Thu tiền', '', '1.500.000'], ['02/12', 'Phí', '11.000', ''], ['', 'nối dòng', '', '']]);
assert.ok(rows[1].head && rows[3].table && !rows[4].table);
assert.ok(blocksToText(linesToBlocks(L2)).split('\n').length === 5);
const sh = xlsxParts([{ name: 'A&B', rows }])['xl/worksheets/sheet1.xml'];
assert.ok(sh.includes('<c r="D3" s="2"><v>1500000</v></c>') && sh.includes('<c r="C4" s="2"><v>11000</v></c>'));
const D = (a, b) => { const x = words(a), y = words(b); return diff(x, y).map((d) => [x.slice(d.a0, d.a1).join(' '), y.slice(d.b0, d.b1).join(' ')]); };
assert.deepEqual(D('giao hàng trong 15 ngày kể từ ngày ký', 'giao hàng trong 20 ngày kể từ ngày ký'), [['15', '20']]);
assert.deepEqual(D('a b c d e f', 'a b e f g'), [['c d', ''], ['', 'g']]);
assert.deepEqual(D('một', 'một'), []); assert.deepEqual(D('', 'x y'), [['', 'x y']]); assert.deepEqual(D('x', ''), [['x', '']]);
assert.equal(diff(Array.from({ length: 60 }, (_, i) => `a${i}`), Array.from({ length: 60 }, (_, i) => `b${i}`), 50), null);
for (let t = 0; t < 300; t++) { // ghép lại từ các chỗ khác phải ra đúng bản mới
  const w = () => Array.from({ length: Math.random() * 14 | 0 }, () => 'abc'[Math.random() * 3 | 0]), a = w(), b = w(), out = []; let i = 0;
  for (const d of diff(a, b)) { out.push(...a.slice(i, d.a0), ...b.slice(d.b0, d.b1)); i = d.a1; }
  assert.deepEqual([...out, ...a.slice(i)], b);
}
assert.ok(isPageNo('Trang 3/12') && isPageNo('- 5 -') && !isPageNo('12 tháng'));
console.log('OK');
