// Phase 6 rendering-compatibility check (pass 5) + sample generator.
// Generates a labelled synthetic Marathi-book DOCX, validates passes
// 1-4 in-process, then — if LibreOffice is available — converts it
// headlessly to PDF and TXT and compares the extracted text with the
// authoritative text. Word/Pages are NOT claimed unless actually run.
// Usage: bun scripts/docx-check.mjs [out.docx]
import { writeFileSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { generateDocx, authoritativeUnits, normWs } from '../src/docx/docx.js';
import { validateDocx } from '../src/docx/validate.js';

// Load vendor JSZip UMD without require(): package type is module,
// so Node require() of the .js vendor file would treat it as ESM.
const JSZip = (() => {
  const code = readFileSync(new URL('../vendor/zip/jszip.min.js', import.meta.url), 'utf8');
  const sandbox = { module: { exports: {} }, exports: {}, console,
    Buffer, setImmediate, clearImmediate, Uint8Array, ArrayBuffer };
  sandbox.self = sandbox; sandbox.global = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.module.exports.default || sandbox.module.exports;
})();
const out = process.argv[2] || 'vision-adx-ocr-phase6-sample.docx';

// 1x1 PNG placeholder image so the sample exercises media embedding.
const png = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64'));

const structure = {
  schema: 'vision-adx-ocr/structure@1',
  pages: [
    { page: 1, width: 1000, height: 1400, blocks: [
      { type: 'header', text: 'VISION ADX OCR — नमुना (synthetic)' },
      { type: 'heading', level: 1, text: 'प्रकरण पहिले: प्रस्तावना',
        bbox: { x0: 250, y0: 80, x1: 750, y1: 130 } },
      { type: 'paragraph', text: 'हा नमुना दस्तऐवज synthetic रचनेवरून तयार केला आहे. '
        + 'वाङ्मय, क्षत्रिय, ज्ञानी हे जोडाक्षर शब्द आणि ॐ चिन्ह तपासणीसाठी आहेत.' },
      { type: 'list', ordered: true, items: [
        { text: 'पहिला मुद्दा', rawText: '१. पहिला मुद्दा' },
        { text: 'दुसरा मुद्दा', rawText: '२. दुसरा मुद्दा' }] },
      { type: 'quotation', text: '“ज्ञान हेच खरे धन आहे.”' },
      { type: 'table', rows: 3, cols: 3, cells: [
        { row: 0, col: 0, rowSpan: 1, colSpan: 2, text: 'एकूण' },
        { row: 0, col: 2, rowSpan: 2, colSpan: 1, text: 'बेरीज' },
        { row: 1, col: 0, rowSpan: 1, colSpan: 1, text: 'अ' },
        { row: 1, col: 1, rowSpan: 1, colSpan: 1, text: 'ब' },
        { row: 2, col: 0, rowSpan: 1, colSpan: 1, text: 'ड' },
        { row: 2, col: 1, rowSpan: 1, colSpan: 1, text: 'इ' },
        { row: 2, col: 2, rowSpan: 1, colSpan: 1, text: 'फ' }] },
      { type: 'illustration', bbox: { x0: 100, y0: 900, x1: 900, y1: 1200 },
        image: { data: png, ext: 'png', width: 800, height: 300 } },
      { type: 'footnote', text: '* तळटीप: ही synthetic टीप आहे.' },
      { type: 'page-number', text: '१' },
    ] },
    { page: 2, width: 1000, height: 1400, blocks: [
      { type: 'header', text: 'VISION ADX OCR — नमुना (synthetic)' },
      { type: 'heading', level: 2, text: 'उपप्रकरण: संस्कृत श्लोक' },
      { type: 'paragraph', text: 'ॐ सह नाववतु । सह नौ भुनक्तु ।\nसह वीर्यं करवावहै ।' },
      { type: 'paragraph', text: 'Mixed English and मराठी text in one paragraph.' },
      { type: 'unassigned', text: 'अवर्गीकृत शब्द येथे' },
      { type: 'page-number', text: '२' },
    ] },
  ],
};

const { blob, parts, plan, report } = await generateDocx(structure, {
  JSZip, output: 'uint8array', mode: 'publication',
  title: 'नमुना पुस्तक', subtitle: 'VISION ADX OCR Phase 6 — synthetic sample',
});
writeFileSync(out, blob);
const validation = validateDocx(parts, plan);
console.log(`sample: ${out} (${blob.length} bytes)`);
console.log(`report: ${JSON.stringify({ ...report, parts: undefined })}`);
console.log(`passes 1-4: ${validation.summary}`);

const soffice = ['soffice', 'libreoffice'].find((c) =>
  spawnSync('which', [c]).status === 0);
if (!soffice) {
  console.log('pass 5 rendering: UNVERIFIED (LibreOffice not available)');
  process.exit(validation.ok ? 0 : 1);
}
const dir = mkdtempSync(join(tmpdir(), 'docx-check-'));
for (const fmt of ['pdf', 'txt:Text (encoded):UTF8']) {
  const r = spawnSync(soffice, ['--headless', '--norestore',
    '--convert-to', fmt, '--outdir', dir, out],
    { encoding: 'utf8', timeout: 120000 });
  if (r.status !== 0) {
    console.log(`pass 5 rendering: FAILED (${fmt}) ${r.stderr || r.stdout}`);
    process.exit(1);
  }
}
const base = out.split('/').pop().replace(/\.docx$/, '');
const pdf = join(dir, `${base}.pdf`);
const txt = join(dir, `${base}.txt`);
let rendered = existsSync(txt) ? readFileSync(txt, 'utf8') : '';
// LibreOffice TXT export omits header/footer/footnote text; the PDF
// includes them. Prefer pdftotext when available. PDF extraction may
// split conjuncts with spaces, so compare whitespace-insensitively.
const pdfText = spawnSync('pdftotext', [pdf, '-'], { encoding: 'utf8' });
if (pdfText.status === 0 && pdfText.stdout) rendered = pdfText.stdout;
const squash = (t) => normWs(t).replace(/ /g, '');
const authoritative = authoritativeUnits(plan).map((u) => u.text).join(' ');
const missing = normWs(authoritative).split(' ')
  .filter((t) => t && !squash(rendered).includes(squash(t)));
console.log(`pass 5 rendering: LibreOffice converted to PDF `
  + `(${existsSync(pdf) ? readFileSync(pdf).length : 0} bytes) + TXT; `
  + `authoritative tokens missing in rendered text: ${missing.length}`
  + (missing.length ? ` (${[...new Set(missing)].slice(0, 10).join(', ')})` : ''));
console.log('Word/Pages: UNVERIFIED (not available in this environment)');
process.exit(validation.ok && missing.length === 0 ? 0 : 1);
