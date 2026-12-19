import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPageStructure, buildDocumentStructure, classifyLine,
  detectRuledTable, completeness,
} from '../../src/layout/layout.js';

const W = (text, x0, y0, x1, y1, confidence = 90) =>
  ({ text, confidence, bbox: { x0, y0, x1, y1 } });
const L = (text, x0, y0, x1, y1) =>
  ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
function resultFrom(lines) {
  const words = lines.flatMap((l) => {
    const parts = l.text.split(/\s+/);
    const w = (l.bbox.x1 - l.bbox.x0) / parts.length;
    return parts.map((t, i) => W(t, l.bbox.x0 + i * w, l.bbox.y0,
      l.bbox.x0 + (i + 1) * w - 4, l.bbox.y1));
  });
  return { page: 1, text: lines.map((l) => l.text).join('\n'), words, lines };
}
const page = { width: 1000, height: 1400 };

test('heading, paragraph, list, footnote, page number classified', () => {
  const lines = [
    L('प्रकरण पहिले', 300, 80, 700, 130),               // tall, short
    L('हा पहिला परिच्छेद आहे आणि तो', 100, 200, 900, 232),
    L('दुसऱ्या ओळीत पुढे चालू आहे.', 100, 242, 700, 274),
    L('१. पहिला मुद्दा', 140, 330, 600, 362),
    L('२. दुसरा मुद्दा', 140, 372, 600, 404),
    L('* टीप: ही तळटीप आहे.', 100, 1180, 600, 1206),  // small, bottom
    L('१२', 480, 1330, 520, 1360),                      // page number
  ];
  const s = buildPageStructure(resultFrom(lines), page);
  const types = s.blocks.map((b) => b.type);
  assert.ok(types.includes('heading'), types.join(','));
  assert.ok(types.includes('paragraph'));
  assert.ok(types.includes('list'));
  assert.ok(types.includes('footnote'));
  assert.ok(types.includes('page-number'));
  const list = s.blocks.find((b) => b.type === 'list');
  assert.equal(list.items.length, 2);
  assert.equal(list.items[0].text, 'पहिला मुद्दा');
  assert.equal(s.completeness.ok, true, JSON.stringify(s.completeness));
});

test('two columns read left column fully before right', () => {
  const lines = [
    L('डावा स्तंभ ओळ एक', 80, 200, 440, 232),
    L('उजवा स्तंभ ओळ एक', 560, 200, 920, 232),
    L('डावा स्तंभ ओळ दोन', 80, 242, 440, 274),
    L('उजवा स्तंभ ओळ दोन', 560, 242, 920, 274),
    L('डावा स्तंभ ओळ तीन', 80, 284, 440, 316),
    L('उजवा स्तंभ ओळ तीन', 560, 284, 920, 316),
  ];
  const s = buildPageStructure(resultFrom(lines), page);
  assert.equal(s.columns, 2);
  const text = s.blocks.map((b) => b.text).join(' | ');
  assert.ok(text.indexOf('डावा स्तंभ ओळ तीन') < text.indexOf('उजवा स्तंभ ओळ एक'), text);
  assert.equal(s.completeness.ok, true);
});

test('ruled table with merged cell reconstructed, words kept once', () => {
  const w = 900; const h = 600;
  const gray = new Uint8Array(w * h).fill(255);
  const hline = (y, x0, x1) => { for (let x = x0; x < x1; x++) gray[y * w + x] = 0; };
  const vline = (x, y0, y1) => { for (let y = y0; y < y1; y++) gray[y * w + x] = 0; };
  [100, 200, 300, 400].forEach((y) => hline(y, 100, 800));
  vline(100, 100, 400); vline(800, 100, 400);
  vline(400, 200, 400);           // missing in first row -> merged header
  vline(600, 100, 400);
  const words = [
    W('एकूण', 200, 130, 300, 165), W('बेरीज', 650, 130, 750, 165),
    W('अ', 150, 230, 200, 265), W('ब', 450, 230, 500, 265), W('क', 650, 230, 700, 265),
    W('ड', 150, 330, 200, 365), W('इ', 450, 330, 500, 365), W('फ', 650, 330, 700, 365),
  ];
  const table = detectRuledTable(gray, w, h, words);
  assert.ok(table);
  assert.equal(table.rows, 3);
  assert.equal(table.cols, 3);
  const merged = table.cells.find((c) => c.row === 0 && c.col === 0);
  assert.equal(merged.colSpan, 2);
  assert.equal(merged.text, 'एकूण');
  assert.equal(table.cells.filter((c) => c.text).length, 8);
});

test('unassigned words are kept in explicit bucket, never dropped', () => {
  const lines = [L('सामान्य ओळ इथे आहे', 100, 200, 800, 232)];
  const r = resultFrom(lines);
  r.words.push({ text: 'एकटा', confidence: 50, bbox: null });
  const s = buildPageStructure(r, page);
  assert.equal(s.completeness.ok, true);
  assert.ok(s.blocks.some((b) => b.type === 'unassigned' && b.text.includes('एकटा')));
});

test('repeated header across pages marked, not deleted', () => {
  const mk = (n) => buildPageStructure(resultFrom([
    L('दासबोध', 420, 40, 580, 70),
    L(`पान ${n} चा मजकूर इथे आहे`, 100, 200, 900, 232),
    L('आणखी एक ओळ मजकूर', 100, 242, 800, 274),
    L('तिसरी ओळ मजकूर इथे', 100, 284, 800, 316),
  ]), page);
  const doc = buildDocumentStructure([mk(1), mk(2)]);
  const headers = doc.pages.flatMap((p) => p.blocks.filter((b) => b.type === 'header'));
  assert.equal(headers.length, 2);
  assert.ok(headers.every((b) => b.repeated === true && b.text === 'दासबोध'));
});

test('classifyLine: quotation indent, header zone', () => {
  const ctx = { pageHeight: 1400, medH: 32, textBox: { x0: 100, y0: 100, x1: 900, y1: 1200 } };
  assert.equal(classifyLine(L('“उद्धरण मजकूर इथे”', 220, 400, 780, 432), ctx).type, 'quotation');
  assert.equal(classifyLine(L('ग्रंथ नाव', 400, 30, 600, 58), ctx).type, 'header');
});

test('completeness detects missing and duplicated words', () => {
  const w1 = W('अ', 0, 0, 10, 10); const w2 = W('ब', 20, 0, 30, 10);
  const c = completeness([w1, w2], [{ words: [w1, w1] }]);
  assert.equal(c.ok, false);
  assert.deepEqual(c.missing, ['ब']);
  assert.deepEqual(c.duplicated, ['अ']);
});
