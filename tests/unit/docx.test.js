// Phase 6 DOCX export tests: synthetic structure fixtures (labelled
// synthetic — they verify export fidelity, not OCR accuracy).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  buildDocxParts, generateDocx, planPage, authoritativeUnits,
} from '../../src/docx/docx.js';
import { validateDocx, extractParagraphs, checkXmlWellFormed }
  from '../../src/docx/validate.js';
import { buildPageStructure, detectRuledTable }
  from '../../src/layout/layout.js';

// Load vendor JSZip UMD without require(): package type is module,
// so Node require() of the .js vendor file would treat it as ESM.
const JSZip = (() => {
  const code = readFileSync(new URL('../../vendor/zip/jszip.min.js', import.meta.url), 'utf8');
  const sandbox = { module: { exports: {} }, exports: {}, console,
    Buffer, setImmediate, clearImmediate, Uint8Array, ArrayBuffer };
  sandbox.self = sandbox; sandbox.global = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.module.exports.default || sandbox.module.exports;
})();

const page = (n, blocks, extra = {}) => ({
  page: n, width: 1000, height: 1400, blocks, ...extra,
});
const doc = (...pages) => ({ schema: 'vision-adx-ocr/structure@1', pages });

const marathiBook = () => doc(
  page(1, [
    { type: 'header', text: 'मराठी साहित्य' },
    { type: 'heading', level: 1, text: 'प्रकरण पहिले', bbox: { x0: 300, y0: 80, x1: 700, y1: 130 } },
    { type: 'paragraph', text: 'हा पहिला परिच्छेद आहे. वाङ्मय आणि क्षत्रिय हे जोडाक्षर शब्द आहेत.' },
    { type: 'list', ordered: true, items: [
      { text: 'पहिला मुद्दा', rawText: '१. पहिला मुद्दा' },
      { text: 'दुसरा मुद्दा', rawText: '२. दुसरा मुद्दा' }] },
    { type: 'quotation', text: '“ज्ञान हेच खरे धन आहे.”' },
    { type: 'footnote', text: '* तळटीप: ही टीप आहे.' },
    { type: 'page-number', text: '१' },
  ]),
  page(2, [
    { type: 'header', text: 'मराठी साहित्य' },
    { type: 'heading', level: 2, text: 'उपप्रकरण' },
    { type: 'paragraph', text: 'दुसऱ्या पानाचा मजकूर, English mixed शब्दासह.' },
    { type: 'unassigned', text: 'अवर्गीकृत शब्द' },
    { type: 'page-number', text: '२' },
  ]),
);

test('marathi book: parts, styles, header/footer, footnote, TOC, validation', async () => {
  const { parts, plan, report } = await buildDocxParts(marathiBook(),
    { mode: 'publication', title: 'माझे पुस्तक' });
  for (const p of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml',
    'word/_rels/document.xml.rels', 'word/styles.xml', 'word/numbering.xml',
    'word/settings.xml', 'word/fontTable.xml', 'word/header1.xml',
    'word/footer1.xml', 'word/footnotes.xml', 'docProps/core.xml']) {
    assert.ok(parts.has(p), `missing ${p}`);
  }
  const styles = parts.get('word/styles.xml');
  for (const s of ['Title', 'Subtitle', 'Heading1', 'Heading6', 'Normal',
    'Quote', 'ListBullet', 'ListNumber', 'FootnoteText', 'FootnoteReference']) {
    assert.ok(styles.includes(`w:styleId="${s}"`), s);
  }
  assert.ok(styles.includes('Noto Serif Devanagari'));
  assert.ok(styles.includes('w:szCs'));
  const document = parts.get('word/document.xml');
  assert.ok(document.includes('mr-IN'));
  assert.ok(document.includes('TOC \\o'));
  assert.ok(document.includes('<w:footnoteReference'));
  assert.ok(parts.get('word/settings.xml').includes('updateFields'));
  assert.ok(parts.get('word/footer1.xml').includes('PAGE'));
  assert.ok(parts.get('word/header1.xml').includes('मराठी साहित्य'));
  // Header text must not also be duplicated in the body.
  assert.equal(document.split('मराठी साहित्य').length - 1, 0);
  assert.equal(report.footnotes, 1);
  assert.equal(report.pageNumberBlocks, 2);
  const v = validateDocx(parts, plan);
  assert.equal(v.ok, true, v.summary + JSON.stringify(v.passes[0]));
  assert.equal(v.passes[0].missingCount, 0);
  assert.equal(v.passes[0].extraCount, 0);
  assert.equal(v.passes[4].verified, false); // rendering not claimed
});

test('modes change typography only, never text', async () => {
  const texts = {};
  for (const mode of ['original', 'clean', 'publication']) {
    const { parts, plan } = await buildDocxParts(marathiBook(), { mode });
    const v = validateDocx(parts, plan);
    assert.equal(v.passes[0].ok, true, `${mode}: ${v.summary}`);
    texts[mode] = authoritativeUnits(plan).map((u) => u.text).join('|');
  }
  assert.equal(texts.original, texts.clean);
  assert.equal(texts.clean, texts.publication);
  const clean = await buildDocxParts(marathiBook(), { mode: 'clean' });
  assert.ok(clean.parts.get('word/styles.xml').includes('Noto Sans Devanagari'));
});

test('header/footer off keeps margin text in body (zero loss)', async () => {
  const { parts, plan } = await buildDocxParts(marathiBook(),
    { includeHeaderFooter: false, includeToc: false });
  assert.ok(!parts.has('word/header1.xml'));
  const v = validateDocx(parts, plan);
  assert.equal(v.passes[0].ok, true, v.summary);
});

test('sanskrit verse + mixed script languages', async () => {
  const d = doc(page(1, [
    { type: 'heading', level: 1, text: 'शान्तिपाठः' },
    { type: 'paragraph', text: 'ॐ सह नाववतु । सह नौ भुनक्तु ।\nसह वीर्यं करवावहै ।' },
    { type: 'paragraph', text: 'This is English with मराठी mixed.' },
  ]));
  const { parts, plan } = await buildDocxParts(d, { language: 'san' });
  const document = parts.get('word/document.xml');
  assert.ok(document.includes('sa-IN'));
  assert.ok(document.includes('en-US'));
  assert.ok(document.includes('<w:br/>')); // verse line break kept
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('table with colSpan + rowSpan (vMerge), bullet list', async () => {
  const d = doc(page(1, [
    { type: 'table', rows: 3, cols: 3, cells: [
      { row: 0, col: 0, rowSpan: 1, colSpan: 2, text: 'एकूण' },
      { row: 0, col: 2, rowSpan: 2, colSpan: 1, text: 'बेरीज' },
      { row: 1, col: 0, rowSpan: 1, colSpan: 1, text: 'अ' },
      { row: 1, col: 1, rowSpan: 1, colSpan: 1, text: 'ब' },
      { row: 2, col: 0, rowSpan: 1, colSpan: 1, text: 'ड' },
      { row: 2, col: 1, rowSpan: 1, colSpan: 1, text: 'इ' },
      { row: 2, col: 2, rowSpan: 1, colSpan: 1, text: 'फ' }] },
    { type: 'list', ordered: false, items: [
      { text: 'गोळी एक', rawText: '• गोळी एक' },
      { text: 'गोळी दोन', rawText: '• गोळी दोन' }] },
  ]));
  const { parts, plan } = await buildDocxParts(d, {});
  const document = parts.get('word/document.xml');
  assert.ok(document.includes('<w:gridSpan w:val="2"/>'));
  assert.ok(document.includes('<w:vMerge w:val="restart"/>'));
  assert.ok(document.includes('<w:vMerge/>'));
  assert.ok(document.includes('<w:tblGrid>'));
  assert.equal(validateDocx(parts, plan).ok, true,
    validateDocx(parts, plan).summary);
});

test('layout detects rowSpan from missing horizontal ruling', () => {
  const w = 900; const h = 600;
  const gray = new Uint8Array(w * h).fill(255);
  const hline = (y, x0, x1) => { for (let x = x0; x < x1; x++) gray[y * w + x] = 0; };
  const vline = (x, y0, y1) => { for (let y = y0; y < y1; y++) gray[y * w + x] = 0; };
  hline(100, 100, 800); hline(300, 100, 800); hline(400, 100, 800);
  hline(200, 100, 600); // missing under col 3 -> vertical merge there
  [100, 400, 600, 800].forEach((x) => vline(x, 100, 400));
  const W = (text, x0, y0) => ({ text, confidence: 90, bbox: { x0, y0, x1: x0 + 50, y1: y0 + 30 } });
  const words = [W('अ', 150, 130), W('ब', 450, 130), W('बेरीज', 650, 180),
    W('ड', 150, 230), W('इ', 450, 230), W('फ', 150, 330), W('ग', 450, 330), W('ह', 650, 330)];
  const table = detectRuledTable(gray, w, h, words);
  assert.ok(table);
  const merged = table.cells.find((c) => c.row === 0 && c.col === 2);
  assert.equal(merged.rowSpan, 2, JSON.stringify(table.cells));
  assert.equal(merged.text, 'बेरीज');
});

test('multi-column reading order preserved from structure', async () => {
  const L = (text, x0, y0, x1, y1) => ({ text, confidence: 90, bbox: { x0, y0, x1, y1 } });
  const lines = [
    L('डावा स्तंभ ओळ एक', 80, 200, 440, 232), L('उजवा स्तंभ ओळ एक', 560, 200, 920, 232),
    L('डावा स्तंभ ओळ दोन', 80, 242, 440, 274), L('उजवा स्तंभ ओळ दोन', 560, 242, 920, 274),
    L('डावा स्तंभ ओळ तीन', 80, 284, 440, 316), L('उजवा स्तंभ ओळ तीन', 560, 284, 920, 316)];
  const words = lines.flatMap((l) => l.text.split(/\s+/).map((t, i) => ({
    text: t, confidence: 90,
    bbox: { x0: l.bbox.x0 + i * 60, y0: l.bbox.y0, x1: l.bbox.x0 + i * 60 + 50, y1: l.bbox.y1 },
  })));
  const s = buildPageStructure({ page: 1, text: '', words, lines },
    { width: 1000, height: 1400 });
  const { parts, plan } = await buildDocxParts(doc(s), {});
  const text = extractParagraphs(parts.get('word/document.xml'))
    .map((p) => p.text).join(' ');
  assert.ok(text.indexOf('डावा स्तंभ ओळ तीन') < text.indexOf('उजवा स्तंभ ओळ एक'), text);
  assert.equal(validateDocx(parts, plan).passes[0].ok, true);
});

test('edited text: unchanged / mapped / diverged fallback, zero loss', async () => {
  const base = marathiBook();
  // Unchanged edit -> structure route.
  assert.equal(planPage(base.pages[0], 'मराठी साहित्य\nप्रकरण पहिले\nहा पहिला परिच्छेद आहे. वाङ्मय आणि क्षत्रिय हे जोडाक्षर शब्द आहेत.\n१. पहिला मुद्दा\n२. दुसरा मुद्दा\n“ज्ञान हेच खरे धन आहे.”\n* तळटीप: ही टीप आहे.\n१',
    undefined).route, 'structure');
  // Paragraph-mapped edit wins verbatim, heading style kept.
  const edited = 'प्रकरण पहिले (दुरुस्त)\n\nहा दुरुस्त परिच्छेद आहे.\n\n१. पहिला मुद्दा\n२. दुसरा मुद्दा\n\n“ज्ञान हेच खरे धन आहे.”\n\n* तळटीप: ही टीप आहे.';
  const { parts, plan, report } = await buildDocxParts(
    doc(base.pages[0]), { editedTexts: { 1: edited } });
  assert.equal(report.routes['edited-mapped'], 1);
  assert.ok(parts.get('word/document.xml').includes('प्रकरण पहिले (दुरुस्त)'));
  assert.equal(validateDocx(parts, plan).passes[0].ok, true,
    validateDocx(parts, plan).summary);
  // Completely diverged edit -> fallback paragraphs, every word kept.
  const diverged = 'हे पूर्णपणे नवीन लेखन आहे.\n\nदुसरा परिच्छेद इथे.\nओळ दोन.';
  const fb = await buildDocxParts(doc(base.pages[0]),
    { editedTexts: { 1: diverged } });
  assert.equal(fb.report.routes['edited-fallback'], 1);
  const v = validateDocx(fb.parts, fb.plan);
  assert.equal(v.passes[0].ok, true, v.summary);
  assert.ok(fb.parts.get('word/document.xml').includes('हे पूर्णपणे नवीन लेखन आहे.'));
  // User deletes everything: respected, no resurrection of OCR text.
  const empty = await buildDocxParts(doc(base.pages[0]),
    { editedTexts: { 1: '' } });
  assert.ok(!empty.parts.get('word/document.xml').includes('प्रकरण पहिले'));
});

test('illustration: embedded image and explicit placeholder', async () => {
  // 1x1 transparent PNG.
  const png = Uint8Array.from(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64'));
  const d = doc(page(1, [
    { type: 'paragraph', text: 'चित्रापूर्वी मजकूर.' },
    { type: 'illustration', bbox: { x0: 100, y0: 300, x1: 900, y1: 800 },
      image: { data: png, ext: 'png', width: 800, height: 500 } },
    { type: 'illustration', bbox: { x0: 100, y0: 900, x1: 900, y1: 1200 } },
    { type: 'paragraph', text: 'चित्रानंतर मजकूर.' },
  ]));
  const { parts, plan, report } = await buildDocxParts(d, {});
  assert.ok(parts.has('word/media/image1.png'));
  assert.ok(parts.get('word/document.xml').includes('<a:blip'));
  assert.ok(parts.get('word/document.xml').includes('Illustration'));
  assert.equal(report.illustrationsEmbedded, 1);
  assert.equal(report.illustrationsPlaceholder, 1);
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('explicit runs carry bold/italic/underline; none invented', async () => {
  const d = doc(page(1, [
    { type: 'paragraph', text: 'सामान्य ठळक तिरके', runs: [
      { text: 'सामान्य ' }, { text: 'ठळक ', bold: true },
      { text: 'तिरके', italic: true, underline: true }] },
    { type: 'paragraph', text: 'फक्त सामान्य मजकूर.' },
  ]));
  const { parts, plan } = await buildDocxParts(d, {});
  const document = parts.get('word/document.xml');
  assert.ok(document.includes('<w:b/><w:bCs/>'));
  assert.ok(document.includes('<w:i/><w:iCs/>'));
  assert.ok(document.includes('<w:u w:val="single"/>'));
  assert.equal(validateDocx(parts, plan).passes[0].ok, true);
});

test('generateDocx with vendor JSZip round-trips through unzip', async () => {
  const { blob, plan } = await generateDocx(marathiBook(),
    { JSZip, output: 'uint8array', mode: 'clean' });
  assert.ok(blob.length > 1000);
  assert.equal(String.fromCharCode(blob[0], blob[1]), 'PK');
  const zip = await JSZip.loadAsync(blob);
  const names = Object.keys(zip.files);
  assert.ok(names.includes('word/document.xml'));
  const parts = new Map();
  for (const n of names) {
    if (!zip.files[n].dir) {
      parts.set(n, n.endsWith('.png')
        ? await zip.files[n].async('uint8array')
        : await zip.files[n].async('string'));
    }
  }
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('XML checker rejects malformed markup', () => {
  assert.equal(checkXmlWellFormed('<a><b>x</b></a>').ok, true);
  assert.equal(checkXmlWellFormed('<a><b></a>').ok, false);
  assert.equal(checkXmlWellFormed('<a>&nbsp;</a>').ok, false);
});

test('251-page synthetic export: timing, cancel, repeat', async () => {
  const pages = Array.from({ length: 251 }, (_, i) => page(i + 1, [
    { type: 'heading', level: 2, text: `प्रकरण ${i + 1}` },
    { type: 'paragraph', text: `पान ${i + 1} चा मजकूर. `.repeat(20) },
    { type: 'list', ordered: false, items: [
      { text: 'मुद्दा एक', rawText: '• मुद्दा एक' }] },
  ]));
  const t0 = Date.now();
  const { blob, plan, report } = await generateDocx(doc(...pages),
    { JSZip, output: 'uint8array', mode: 'clean' });
  const ms = Date.now() - t0;
  assert.ok(blob.length > 10000);
  assert.equal(report.pages, 251);
  const v = validateDocx((await buildDocxParts(doc(...pages), {})).parts, plan);
  assert.equal(v.passes[0].ok, true, v.summary);
  assert.equal(v.passes[2].pageBreaks, 250);
  // Cancel mid-export rejects with DOCX_CANCELLED.
  let calls = 0;
  await assert.rejects(
    generateDocx(doc(...pages), {
      JSZip, output: 'uint8array',
      shouldCancel: () => ++calls > 5,
    }),
    (err) => err.code === 'DOCX_CANCELLED');
  // Repeat export after cancel works (no poisoned state).
  const again = await generateDocx(doc(...pages),
    { JSZip, output: 'uint8array' });
  assert.ok(again.blob.length > 10000);
  console.log(`251-page DOCX: ${blob.length} bytes in ${ms}ms`);
});
