// Phase 7 DOCX adversarial audit tests (synthetic fixtures; export
// fidelity only, not OCR accuracy). Each test pins a defect found by
// character-level audit of the Phase 6 generator/validator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDocxParts, listNumberingSpec } from '../../src/docx/docx.js';
import { validateDocx, extractParagraphs } from '../../src/docx/validate.js';

const page = (n, blocks) => ({ page: n, width: 1000, height: 1400, blocks });
const doc = (...pages) => ({ schema: 'vision-adx-ocr/structure@1', pages });
const bodyText = (parts) => extractParagraphs(parts.get('word/document.xml'))
  .map((p) => p.text).join('\n');

const richBook = () => doc(
  page(1, [
    { type: 'header', text: 'मराठी साहित्य' },
    { type: 'heading', level: 1, text: 'प्रकरण पहिले' },
    { type: 'paragraph', text: 'अ & ब <क> "ड" क्\u200Dष क्\u200Cष क\u093Cिला '
      + 'क्ष ज्ञ 😀\tटॅब\u00A0जागा  दुहेरी । ₹१२३' },
    { type: 'list', ordered: true, items: [
      { text: 'तिसरा मुद्दा', rawText: '३. तिसरा मुद्दा' },
      { text: 'चौथा मुद्दा', rawText: '४. चौथा मुद्दा' }] },
    { type: 'list', ordered: true, items: [
      { text: 'alpha', rawText: 'b) alpha' }, { text: 'beta', rawText: 'c) beta' }] },
    { type: 'table', rows: 2, cols: 2, cells: [
      { row: 0, col: 0, colSpan: 2, text: 'एकूण' },
      { row: 1, col: 0, text: 'अ' }, { row: 1, col: 1, text: 'ब' }] },
    { type: 'illustration', text: 'चित्र १: नकाशा', bbox: { x0: 0, y0: 0, x1: 9, y1: 9 } },
    { type: 'footnote', text: '* तळटीप मजकूर.' },
    { type: 'unassigned', text: 'अवर्गीकृत शब्द' },
    { type: 'page-number', text: '१' },
  ]),
  page(2, [
    { type: 'heading', level: 1, text: 'प्रकरण पहिले' }, // duplicate heading
    { type: 'paragraph', text: 'दुसरे पान.\r\nनवी ओळ.' },
  ]),
);

test('char-level completeness in all 3 modes (missing/dup/altered = 0)', async () => {
  for (const mode of ['original', 'clean', 'publication']) {
    const { parts, plan } = await buildDocxParts(richBook(),
      { mode, title: 'माझे पुस्तक' });
    const v = validateDocx(parts, plan);
    assert.equal(v.ok, true, `${mode}: ${v.summary}`);
    assert.equal(v.passes[0].charMissingCount, 0, mode);
    assert.equal(v.passes[0].charExtraCount, 0, mode);
    assert.equal(v.passes[0].expectedChars, v.passes[0].exportedChars, mode);
    assert.equal(v.passes[1].zwjExported, 1, mode);
    assert.equal(v.passes[1].zwnjExported, 1, mode);
    assert.equal(v.passes[1].nuktaExported, 1, mode);
    console.log(`${mode}: ${v.summary}`);
  }
});

test('special chars escaped, CRLF/tab explicit, invalid XML chars flagged', async () => {
  const { parts, plan } = await buildDocxParts(doc(page(1, [
    { type: 'paragraph', text: 'अ & <ब> "क"\r\nओळ\tटॅब' },
  ])), { includeToc: false });
  const xml = parts.get('word/document.xml');
  assert.ok(xml.includes('&amp;') && xml.includes('&lt;ब&gt;'));
  assert.ok(!xml.includes('\r'));
  assert.ok(xml.includes('<w:tab/>'));
  assert.equal(validateDocx(parts, plan).passes[0].ok, true);
  // Control / lone-surrogate text: package stays openable, loss flagged.
  const bad = await buildDocxParts(doc(page(1, [
    { type: 'paragraph', text: 'अ\u0007ब\uD800क' },
  ])), { includeToc: false });
  assert.ok(!bad.parts.get('word/document.xml').includes('\u0007'));
  assert.equal(validateDocx(bad.parts, bad.plan).passes[0].ok, false);
});

test('edited table text wins over stale cell runs', async () => {
  const d = doc(page(1, [
    { type: 'paragraph', text: 'प्रस्तावना मजकूर इथे आहे' },
    { type: 'table', rows: 1, cols: 2, cells: [
      { row: 0, col: 0, text: 'जुना अ', runs: [{ text: 'जुना अ', bold: true }] },
      { row: 0, col: 1, text: 'जुना ब', runs: [{ text: 'जुना ब' }] }] },
  ]));
  const { parts, plan, report } = await buildDocxParts(d,
    { editedTexts: { 1: 'प्रस्तावना मजकूर इथे आहे\n\nनवा अ | नवा ब' } });
  assert.equal(report.routes['edited-mapped'], 1);
  assert.ok(bodyText(parts).includes('नवा अ'));
  assert.ok(!bodyText(parts).includes('जुना'));
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('table grid normalisation: oob, overspan, duplicate, rowspan overflow', async () => {
  const cases = [
    { type: 'table', rows: 1, cols: 1, cells: [
      { row: 0, col: 0, text: 'आत' }, { row: 5, col: 3, text: 'बाहेरचा' }] },
    { type: 'table', rows: 1, cols: 2, cells: [
      { row: 0, col: 0, colSpan: 5, text: 'रुंद कोश' }] },
    { type: 'table', rows: 1, cols: 1, cells: [
      { row: 0, col: 0, text: 'पहिला' }, { row: 0, col: 0, text: 'दुसरा' }] },
    { type: 'table', rows: 1, cols: 1, cells: [
      { row: 0, col: 0, rowSpan: 4, text: 'उंच कोश' }] },
  ];
  for (const table of cases) {
    const { parts, plan } = await buildDocxParts(doc(page(1, [table])), {});
    const v = validateDocx(parts, plan);
    assert.equal(v.ok, true, v.summary);
    for (const c of table.cells) assert.ok(bodyText(parts).includes(c.text), c.text);
  }
  // Long table: header row repeats, rows do not split.
  const cells = Array.from({ length: 200 }, (_, r) =>
    ({ row: r, col: 0, text: `ओळ ${r}` }));
  const { parts, plan } = await buildDocxParts(
    doc(page(1, [{ type: 'table', rows: 200, cols: 1, cells }])), {});
  const xml = parts.get('word/document.xml');
  assert.equal((xml.match(/<w:tblHeader/g) || []).length, 1);
  assert.equal((xml.match(/<w:cantSplit\/>/g) || []).length, 200);
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('list numbering: Devanagari digits/letters, alpha, start value', async () => {
  assert.deepEqual(
    (({ fmt, lvlText, start }) => ({ fmt, lvlText, start }))(
      listNumberingSpec({ ordered: true, items: [{ rawText: '३. अ' }] })),
    { fmt: 'hindiNumbers', lvlText: '%1.', start: 3 });
  assert.equal(listNumberingSpec(
    { ordered: true, items: [{ rawText: '(२) अ' }] }).lvlText, '(%1)');
  assert.equal(listNumberingSpec(
    { ordered: true, items: [{ rawText: 'b) अ' }] }).fmt, 'lowerLetter');
  assert.equal(listNumberingSpec(
    { ordered: true, items: [{ rawText: 'ग. अ' }] }).fmt, 'hindiConsonants');
  assert.equal(listNumberingSpec(
    { ordered: true, items: [{ rawText: 'इ. अ' }] }).fmt, 'hindiVowels');
  const { parts, plan, report } = await buildDocxParts(richBook(),
    { mode: 'publication' });
  const numbering = parts.get('word/numbering.xml');
  assert.ok(numbering.includes('hindiNumbers'));
  assert.ok(numbering.includes('<w:startOverride w:val="3"/>'));
  assert.ok(numbering.includes('lowerLetter'));
  assert.ok(report.substitutions.some((s) => s.includes('hindiNumbers')));
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('TOC entries inside field result; TOC heading cannot list itself', async () => {
  const { parts, plan } = await buildDocxParts(richBook(), { mode: 'publication' });
  const xml = parts.get('word/document.xml');
  const separate = xml.indexOf('fldCharType="separate"');
  const end = xml.indexOf('fldCharType="end"');
  const entry = xml.indexOf('प्रकरण पहिले');
  assert.ok(entry > separate && entry < end, 'entry inside field result');
  assert.ok(xml.includes('<w:pStyle w:val="TOCHeading"/>'));
  assert.ok(parts.get('word/styles.xml').includes('w:styleId="TOCHeading"'));
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('OOXML child order: rPr, style pPr, settings', async () => {
  const { parts } = await buildDocxParts(doc(page(1, [
    { type: 'paragraph', text: 'ठळक', runs: [
      { text: 'ठळक', bold: true, italic: true, underline: true }] },
    { type: 'quotation', text: 'उद्धरण' },
  ])), { mode: 'publication' });
  const rPr = parts.get('word/document.xml')
    .match(/<w:rPr>([\s\S]*?)<\/w:rPr>/g).find((s) => s.includes('<w:u'));
  const order = ['w:rFonts', 'w:b/>', 'w:i/>', 'w:sz ', 'w:szCs', 'w:u ', 'w:cs/>', 'w:lang'];
  const idx = order.map((t) => rPr.indexOf(t));
  assert.ok(idx.every((v, i) => i === 0 || v > idx[i - 1]), idx.join(','));
  const styles = parts.get('word/styles.xml');
  assert.ok(styles.indexOf('<w:pBdr>') < styles.indexOf('<w:ind w:left="720" w:right'));
  const settings = parts.get('word/settings.xml');
  assert.ok(settings.indexOf('defaultTabStop') < settings.indexOf('updateFields'));
  assert.ok(settings.indexOf('characterSpacingControl')
    < settings.indexOf('updateFields'));
});

test('no XML injection via align, run size, image ext/dimensions', async () => {
  const { parts, plan } = await buildDocxParts(doc(page(1, [
    { type: 'paragraph', text: 'मजकूर', align: 'center"/><w:evil a="', runs: [
      { text: 'मजकूर', size: '24"/><w:evil/>' }] },
    { type: 'illustration', image: {
      data: new Uint8Array([137, 80, 78, 71]),
      ext: 'png"/><evil', width: -5, height: 0 } },
  ])), {});
  const xml = parts.get('word/document.xml');
  assert.ok(!xml.includes('<w:evil'));
  assert.ok(![...parts.keys()].some((k) => k.includes('evil')));
  assert.ok(!/cx="-/.test(xml));
  assert.equal(validateDocx(parts, plan).passes[3].ok, true);
});

test('blind spots: list/table text-only, caption, rawText-only item', async () => {
  const cases = [
    [{ type: 'list', ordered: false, text: '• यादी एक\n• यादी दोन', items: [] }, 'यादी एक'],
    [{ type: 'table', rows: 1, cols: 1, text: 'तक्ता मजकूर', cells: [] }, 'तक्ता मजकूर'],
    [{ type: 'illustration', text: 'चित्र शीर्षक', bbox: { x0: 0, y0: 0, x1: 9, y1: 9 } }, 'चित्र शीर्षक'],
    [{ type: 'list', ordered: true, items: [{ rawText: '१. फक्त raw' }] }, 'फक्त raw'],
  ];
  for (const [block, expect] of cases) {
    const { parts, plan } = await buildDocxParts(doc(page(1, [block])), {});
    assert.ok(bodyText(parts).includes(expect), expect);
    assert.equal(validateDocx(parts, plan).ok, true,
      validateDocx(parts, plan).summary);
  }
});

test('footnote anchor at page end, after table', async () => {
  const { parts, plan } = await buildDocxParts(doc(page(1, [
    { type: 'paragraph', text: 'आधीचा परिच्छेद' },
    { type: 'table', rows: 1, cols: 1, cells: [{ row: 0, col: 0, text: 'कोश' }] },
    { type: 'footnote', text: 'तक्त्यानंतरची टीप' },
  ])), {});
  const xml = parts.get('word/document.xml');
  assert.ok(xml.indexOf('footnoteReference') > xml.indexOf('</w:tbl>'));
  assert.equal(validateDocx(parts, plan).ok, true);
});

test('empty and edge documents', async () => {
  for (const d of [doc(), doc(page(1, [])),
    doc(page(1, [{ type: 'paragraph', text: '   ' }])),
    doc(page(1, [{ type: 'footnote', text: 'एकटी तळटीप' }])),
    doc(page(1, [{ type: 'unassigned', text: 'एकटे शब्द' }]))]) {
    const { parts, plan } = await buildDocxParts(d, {});
    assert.equal(validateDocx(parts, plan).ok, true,
      validateDocx(parts, plan).summary);
  }
  // Empty edit deletes body text but keeps illustration placeholder.
  const { parts, report } = await buildDocxParts(doc(page(1, [
    { type: 'heading', level: 1, text: 'शीर्षक' },
    { type: 'illustration', bbox: { x0: 0, y0: 0, x1: 9, y1: 9 } },
  ])), { editedTexts: { 1: '' } });
  assert.equal(report.routes['edited-fallback'], 1);
  assert.ok(!bodyText(parts).includes('शीर्षक'));
  assert.ok(bodyText(parts).includes('Illustration'));
});

test('validator catches dangling references (pass 4)', async () => {
  const { parts, plan } = await buildDocxParts(richBook(), {});
  const broken = new Map(parts);
  broken.set('word/document.xml', broken.get('word/document.xml')
    .replace('<w:numId w:val="1"/>', '<w:numId w:val="99"/>'));
  const v = validateDocx(broken, plan);
  assert.equal(v.passes[3].ok, false);
  assert.deepEqual(v.passes[3].danglingNumIds, ['99']);
});
