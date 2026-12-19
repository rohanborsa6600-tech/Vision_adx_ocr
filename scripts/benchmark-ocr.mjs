// Headless OCR benchmark + UI smoke test (Phase 4). Not part of CI
// (heavy WASM OCR); run locally with a Chromium binary:
//   CHROME_BIN=/path/to/chrome-headless-shell bun scripts/benchmark-ocr.mjs
//   CHROME_BIN=... bun scripts/benchmark-ocr.mjs --smoke
// Serves this repo on localhost only, drives the real app modules in
// headless Chromium over CDP, and prints CER/WER using the Phase 0.1
// normalization (NFC + whitespace collapse). No network beyond
// localhost; documents never leave the machine.
//
// Dev/holdout split (Phase 4, documented in BENCHMARKS.md): tuning
// used dev only; holdout is reported untouched. Full corpus and
// validation are also reported for Phase 3 regression comparison.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, join, normalize } from 'node:path';

export const SPLIT = {
  dev: ['clean', 'blur', 'letters0', 'letters32', 'sparse', 'shree0708', 'blank',
    'river', 'marks', 'vowels', 'single', 'velanti', 'market', 'train',
    'old_ovi', 'smoke', 'lan54'],
  holdout: ['skew', 'faint', 'letters16',
    'rain', 'reph', 'anusvara', 'library', 'clinic', 'old_dasbodh', 'mill', 'lan70'],
};

const CHROME = process.env.CHROME_BIN;
if (!CHROME) {
  console.error('Set CHROME_BIN to a Chromium / chrome-headless-shell binary.');
  process.exit(2);
}
const smoke = process.argv.includes('--smoke');
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.pdf': 'application/pdf', '.gz': 'application/gzip',
  '.woff2': 'font/woff2', '.txt': 'text/plain', '.md': 'text/plain',
  '.b64': 'text/plain',
};
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http' + '://localhost').pathname);
    if (p === '/') p = '/index.html';
    const file = join(process.cwd(), normalize(p).replace(/^(\.\.[/\\])+/, ''));
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': MIME[extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const origin = 'http' + '://127.0.0.1:' + port;

const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
  '--remote-debugging-port=0',
  '--user-data-dir=/tmp/vision-adx-ocr-bench-' + Date.now(),
  'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let wsBrowser = null;
chrome.stderr.on('data', (d) => {
  const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
  if (m) wsBrowser = m[1];
});
for (let i = 0; i < 200 && !wsBrowser; i++) {
  await new Promise((r) => setTimeout(r, 100));
}
if (!wsBrowser) { console.error('Chromium DevTools did not start'); process.exit(1); }
const dbgPort = new URL(wsBrowser).port;
const targets = await (await fetch('http' + '://127.0.0.1:' + dbgPort + '/json/list')).json();
const target = targets.find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let seq = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(JSON.stringify(m.params).slice(0, 400));
  }
};
const send = (method, params = {}) => new Promise((res) => {
  const id = ++seq;
  pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: origin + '/index.html' });
await new Promise((r) => setTimeout(r, 1000));

const BENCH_EXPR = `(async () => {
  const SPLIT = ${JSON.stringify(SPLIT)};
  const { TesseractOcrEngine, grayToCanvas } = await import('/src/ocr/engine.js');
  const { toGrayscale } = await import('/src/ocr/preprocess.js');
  const { cerWer, aggregateMetrics } = await import('/src/ocr/metrics.js');
  async function loadGray(path) {
    const blob = await (await fetch(path)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const out = { gray: toGrayscale(img.data, c.width, c.height),
      width: c.width, height: c.height };
    c.width = 0; bmp.close();
    return out;
  }
  const corpus = await (await fetch('/tests/corpus/cases.json')).json();
  const validation = await (await fetch('/tests/validation/cases.json')).json();
  const engine = new TesseractOcrEngine();
  const grays = {};
  for (const c of corpus) grays[c.name] = await loadGray('/tests/corpus/' + c.name + '.png');
  for (const c of validation) grays[c.name] = await loadGray('/tests/validation/' + c.name + '.png');
  const splitOf = (name) => SPLIT.dev.includes(name) ? 'dev'
    : SPLIT.holdout.includes(name) ? 'holdout' : 'unknown';
  async function runSet(setName, cases, langs, multipass) {
    await engine.init(langs);
    const perCase = [];
    const t0 = performance.now();
    for (const c of cases) {
      const r = await engine.recognizeGray({ ...grays[c.name], page: 1,
        mode: 'auto', psm: 'auto', dpi: 300, multipass,
        canvasFactory: grayToCanvas });
      perCase.push({ name: c.name, group: c.group || null, split: splitOf(c.name),
        ...cerWer(c.text, r.text), ms: r.ms, confidence: r.confidence,
        mode: r.mode, psm: r.psm, text: r.text,
        replacements: r.replacements, passes: r.passes });
    }
    const agg = (list) => aggregateMetrics(list);
    return { set: setName, langs, multipass,
      totalMs: Math.round(performance.now() - t0),
      aggregate: agg(perCase),
      dev: agg(perCase.filter((p) => p.split === 'dev')),
      holdout: agg(perCase.filter((p) => p.split === 'holdout')),
      perCase };
  }
  const results = [];
  results.push(await runSet('corpus', corpus, ['mar'], true));
  results.push(await runSet('validation', validation, ['mar'], true));
  results.push(await runSet('corpus', corpus, ['mar'], false));
  results.push(await runSet('validation', validation, ['mar'], false));
  // Sanskrit primary on the real scan-sa + historical samples.
  const saCases = validation.filter((c) => ['lan54', 'lan70', 'old_ovi', 'old_dasbodh'].includes(c.name));
  results.push(await runSet('sanskrit-scan', saCases, ['san'], false));
  results.push(await runSet('sanskrit-scan', saCases, ['san', 'mar'], false));
  // Synthetic Sanskrit shloka rendered with the vendor Noto font.
  // Labelled synthetic: not a real scan, not a certification.
  await document.fonts.load('56px "Noto Sans Devanagari"');
  await document.fonts.ready;
  const shloka = 'वक्रतुण्ड महाकाय सूर्यकोटि समप्रभ ।\\nनिर्विघ्नं कुरु मे देव सर्वकार्येषु सर्वदा ॥';
  const c = document.createElement('canvas');
  const ctx0 = c.getContext('2d');
  const font = '56px "Noto Sans Devanagari", sans-serif';
  ctx0.font = font;
  const lines = shloka.split('\\n');
  c.width = Math.ceil(Math.max(...lines.map((l) => ctx0.measureText(l).width))) + 80;
  c.height = 95 * lines.length + 60;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#000'; ctx.font = font; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, 40, 30 + 95 * i + 47));
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const synthGray = { gray: toGrayscale(img.data, c.width, c.height),
    width: c.width, height: c.height };
  for (const langs of [['san'], ['mar'], ['san', 'mar']]) {
    await engine.init(langs);
    const r = await engine.recognizeGray({ ...synthGray, page: 1,
      mode: 'auto', psm: 'auto', dpi: 300, multipass: false,
      canvasFactory: grayToCanvas });
    results.push({ set: 'sanskrit-synthetic', langs, multipass: false,
      totalMs: r.ms, aggregate: cerWer(shloka, r.text),
      perCase: [{ name: 'synthetic-shloka', split: 'synthetic',
        ...cerWer(shloka, r.text), ms: r.ms, confidence: r.confidence, text: r.text }] });
  }
  await engine.terminate();
  return results;
})()`;

const SMOKE_EXPR = `(async () => {
  const waitFor = async (fn, label, timeout = 120000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn();
      if (v) return v;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('timeout: ' + label);
  };
  const app = await waitFor(() => globalThis.__visionAdxOcr, 'app boot');
  const out = {};
  const imgBlob = await (await fetch('/tests/corpus/clean.png')).blob();
  await app.viewer.openFile(new File([imgBlob], 'clean.png', { type: 'image/png' }));
  out.imageImported = app.viewer.state.hasDocument;
  document.getElementById('ocr-btn').click();
  await waitFor(() => document.getElementById('ocr-text').value.length > 50, 'image OCR');
  out.imageText = document.getElementById('ocr-text').value;
  out.imageMeta = document.getElementById('ocr-meta').textContent;
  out.lowConfSpans = document.querySelectorAll('#ocr-highlight .low-conf').length;
  out.sanskritEnabled = !document.querySelector('input[value="san"]').disabled;
  const blankBlob = await (await fetch('/tests/corpus/blank.png')).blob();
  await app.viewer.openFile(new File([blankBlob], 'blank.png', { type: 'image/png' }));
  document.getElementById('ocr-btn').click();
  await waitFor(() => document.getElementById('ocr-meta').textContent.includes('रिकामे'),
    'blank OCR');
  out.blankText = document.getElementById('ocr-text').value;
  out.blankMeta = document.getElementById('ocr-meta').textContent;
  const pdfBlob = await (await fetch('/tests/corpus/stress-251.pdf')).blob();
  await app.viewer.openFile(new File([pdfBlob], 'stress-251.pdf',
    { type: 'application/pdf' }));
  out.pdfPages = app.viewer.state.pageCount;
  document.getElementById('ocr-btn').click();
  await waitFor(() => document.getElementById('ocr-meta').textContent.includes('आत्मविश्वास'),
    'pdf OCR', 180000);
  out.pdfTextStart = document.getElementById('ocr-text').value.slice(0, 200);
  out.pdfMeta = document.getElementById('ocr-meta').textContent;
  out.error = document.getElementById('error').textContent;
  return out;
})()`;

const reply = await send('Runtime.evaluate', {
  expression: smoke ? SMOKE_EXPR : BENCH_EXPR,
  awaitPromise: true,
  returnByValue: true,
});
const { result, exceptionDetails } = reply.result || {};
if (exceptionDetails) {
  console.error('EVAL FAILED', JSON.stringify(exceptionDetails).slice(0, 2000));
  process.exitCode = 1;
} else if (smoke) {
  console.log(JSON.stringify(result.value, null, 1));
} else {
  const fmt = (a) => a && a.refChars
    ? `CER ${(a.cer * 100).toFixed(2)}% (${a.charEdits}/${a.refChars}) WER ${(a.wer * 100).toFixed(2)}% (${a.wordEdits}/${a.refWords})`
    : 'n/a';
  for (const r of result.value) {
    console.log(`${r.set}\t${r.langs.join('+')}\tmultipass=${r.multipass}\t${fmt(r.aggregate)}`
      + (r.dev ? `\tdev ${fmt(r.dev)}\tholdout ${fmt(r.holdout)}` : '')
      + `\t${(r.totalMs / 1000).toFixed(1)}s`);
    for (const p of r.perCase) {
      console.log(`  ${p.name}\t${p.split}\t${p.charEdits}/${p.refChars}\t${p.wordEdits}/${p.refWords}`
        + `\t${p.ms}ms\tconf=${p.confidence === null ? 'null' : p.confidence.toFixed(1)}`
        + (p.replacements?.length ? `\treplaced=${p.replacements.length}` : ''));
    }
  }
  console.log(JSON.stringify(result.value));
}
if (consoleErrors.length) console.error('page exceptions:', consoleErrors.join('\n'));
ws.close();
chrome.kill();
server.close();
process.exit(process.exitCode || 0);
