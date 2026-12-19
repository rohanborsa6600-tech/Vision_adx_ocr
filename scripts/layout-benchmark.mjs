// Headless layout benchmark (Phase 5). Synthetic fixtures are rendered
// in-page with the vendor font and labelled synthetic — they measure
// structure reconstruction, not real-book accuracy. Also checks the
// preserved market table image and 251-page cancel/memory behaviour.
//   CHROME_BIN=/path/to/chrome bun scripts/layout-benchmark.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { extname, join, normalize } from 'node:path';

const CHROME = process.env.CHROME_BIN;
if (!CHROME) { console.error('Set CHROME_BIN'); process.exit(2); }
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.pdf': 'application/pdf', '.gz': 'application/gzip',
  '.woff2': 'font/woff2', '.txt': 'text/plain', '.b64': 'text/plain',
};
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http' + '://localhost').pathname);
    if (p === '/') p = '/index.html';
    const body = await readFile(join(process.cwd(), normalize(p).replace(/^(\.\.[/\\])+/, '')));
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = 'http' + '://127.0.0.1:' + server.address().port;
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu',
  '--disable-dev-shm-usage', '--remote-debugging-port=0',
  '--user-data-dir=/tmp/vision-adx-layout-' + Date.now(), 'about:blank'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let wsBrowser = null;
chrome.stderr.on('data', (d) => {
  const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
  if (m) wsBrowser = m[1];
});
for (let i = 0; i < 200 && !wsBrowser; i++) await new Promise((r) => setTimeout(r, 100));
if (!wsBrowser) { console.error('Chromium did not start'); process.exit(1); }
const dbgPort = new URL(wsBrowser).port;
const targets = await (await fetch('http' + '://127.0.0.1:' + dbgPort + '/json/list')).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let seq = 0; const pending = new Map(); const consoleErrors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(JSON.stringify(m.params).slice(0, 300));
};
const send = (method, params = {}) => new Promise((res) => {
  const id = ++seq; pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url: origin + '/index.html' });
await new Promise((r) => setTimeout(r, 1000));

const EXPR = `(async () => {
  const { TesseractOcrEngine, grayToCanvas } = await import('/src/ocr/engine.js');
  const { toGrayscale } = await import('/src/ocr/preprocess.js');
  const { buildPageStructure, buildDocumentStructure } = await import('/src/layout/layout.js');
  await document.fonts.load('40px "Noto Sans Devanagari"');
  await document.fonts.ready;
  const engine = new TesseractOcrEngine();
  await engine.init(['mar']);
  function makePage(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#000'; ctx.textBaseline = 'top';
    draw(ctx);
    const img = ctx.getImageData(0, 0, w, h);
    return { gray: toGrayscale(img.data, w, h), width: w, height: h };
  }
  const F = (px, bold) => (bold ? '700 ' : '') + px + 'px "Noto Sans Devanagari", sans-serif';
  async function ocrLayout(pageImg, pageNo) {
    const r = await engine.recognizeGray({ ...pageImg, page: pageNo,
      mode: 'auto', psm: 'auto', dpi: 300, multipass: true, canvasFactory: grayToCanvas });
    const s = buildPageStructure(r, r.mode === 'grid' ? {} : pageImg);
    return { r, s };
  }
  const out = { fixtures: [] };
  const check = (name, cond, detail) => out.fixtures.push({ name, pass: Boolean(cond), detail });

  // 1. Two columns with spanning heading (synthetic)
  {
    const img = makePage(1240, 900, (ctx) => {
      ctx.font = F(64, true); ctx.textAlign = 'center';
      ctx.fillText('ग्राम विकास योजना', 620, 40); ctx.textAlign = 'left';
      ctx.font = F(38);
      const left = ['पहिला स्तंभ पहिली ओळ आहे', 'पहिला स्तंभ दुसरी ओळ आहे',
        'पहिला स्तंभ तिसरी ओळ आहे', 'पहिला स्तंभ चौथी ओळ आहे'];
      const right = ['दुसरा स्तंभ पहिली ओळ आहे', 'दुसरा स्तंभ दुसरी ओळ आहे',
        'दुसरा स्तंभ तिसरी ओळ आहे', 'दुसरा स्तंभ चौथी ओळ आहे'];
      left.forEach((t, i) => ctx.fillText(t, 70, 220 + i * 70));
      right.forEach((t, i) => ctx.fillText(t, 680, 220 + i * 70));
    });
    const { s } = await ocrLayout(img, 1);
    const text = s.blocks.map((b) => b.text).join(' | ');
    check('two-column detected', s.columns === 2, 'columns=' + s.columns);
    check('heading first', s.blocks[0]?.type === 'heading', s.blocks.map((b) => b.type).join(','));
    check('left column before right',
      text.indexOf('पहिला') >= 0 && text.lastIndexOf('पहिला') < text.indexOf('दुसरा'), text.slice(0, 160));
    check('two-column completeness', s.completeness.ok, JSON.stringify(s.completeness));
  }
  // 2. Heading + paragraph + list + footnote + page number (synthetic)
  {
    const img = makePage(1100, 1500, (ctx) => {
      ctx.font = F(34); ctx.textAlign = 'center';
      ctx.fillText('दासबोध', 550, 30); ctx.textAlign = 'left';
      ctx.font = F(66, true); ctx.fillText('प्रकरण पहिले', 90, 120);
      ctx.font = F(40);
      ctx.fillText('हा परिच्छेदाचा मजकूर आहे आणि तो', 90, 280);
      ctx.fillText('पुढील ओळीत चालू राहतो आहे.', 90, 345);
      ctx.fillText('१. पहिला मुद्दा इथे', 150, 480);
      ctx.fillText('२. दुसरा मुद्दा इथे', 150, 550);
      ctx.fillText('३. तिसरा मुद्दा इथे', 150, 620);
      ctx.font = F(30);
      ctx.fillText('* टीप: ही तळटीप आहे.', 90, 1280);
      ctx.font = F(38); ctx.textAlign = 'center';
      ctx.fillText('१२', 550, 1400); ctx.textAlign = 'left';
    });
    const { s } = await ocrLayout(img, 2);
    const types = s.blocks.map((b) => b.type);
    for (const t of ['heading', 'paragraph', 'list', 'footnote', 'page-number']) {
      check('fixture2 has ' + t, types.includes(t), types.join(','));
    }
    const list = s.blocks.find((b) => b.type === 'list');
    check('fixture2 list items', list && list.items.length === 3,
      list ? String(list.items.length) : 'no list');
    check('fixture2 completeness', s.completeness.ok, JSON.stringify(s.completeness));
    out.fixture2Types = types;
  }
  // 3. Ruled table with merged header cell (synthetic)
  {
    const img = makePage(1100, 800, (ctx) => {
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      const xs = [100, 450, 700, 1000]; const ys = [120, 260, 400, 540];
      for (const y of ys) { ctx.beginPath(); ctx.moveTo(100, y); ctx.lineTo(1000, y); ctx.stroke(); }
      for (const x of [100, 700, 1000]) { ctx.beginPath(); ctx.moveTo(x, 120); ctx.lineTo(x, 540); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(450, 260); ctx.lineTo(450, 540); ctx.stroke();
      ctx.font = F(42);
      ctx.fillText('एकूण बेरीज', 220, 160); ctx.fillText('शेरा', 780, 160);
      ctx.fillText('गहू', 150, 300); ctx.fillText('दहा', 500, 300); ctx.fillText('चांगला', 750, 300);
      ctx.fillText('तांदूळ', 150, 440); ctx.fillText('वीस', 500, 440); ctx.fillText('उत्तम', 750, 440);
    });
    const { s, r } = await ocrLayout(img, 3); out.tableDebug = { mode: r.mode, psm: r.psm, skew: r.skewDeg, text: r.text, conf: r.confidence };
    const table = s.blocks.find((b) => b.type === 'table');
    check('ruled table found', Boolean(table), s.blocks.map((b) => b.type).join(','));
    if (table) {
      check('table dims 3x3', table.rows === 3 && table.cols === 3, table.rows + 'x' + table.cols);
      const merged = table.cells.find((c) => c.row === 0 && c.col === 0);
      check('merged header colSpan=2', merged && merged.colSpan === 2,
        merged ? 'span=' + merged.colSpan + ' text=' + merged.text : 'none');
      const filled = table.cells.filter((c) => c.text.trim()).length;
      check('table cells filled >=7', filled >= 7, 'filled=' + filled
        + ' cells=' + table.cells.map((c) => c.text).join('/'));
    }
    check('table completeness', s.completeness.ok, JSON.stringify(s.completeness));
  }
  // 4. Quotation + paragraph (synthetic)
  {
    const img = makePage(1100, 900, (ctx) => {
      ctx.font = F(40);
      ctx.fillText('सामान्य परिच्छेद इथे सुरू होतो आणि', 90, 120);
      ctx.fillText('तो पुढे चालू राहतो आहे.', 90, 185);
      ctx.fillText('“हे एक उद्धरण आहे जे', 230, 340);
      ctx.fillText('आत घेतले आहे.”', 230, 405);
      ctx.fillText('पुन्हा सामान्य मजकूर इथे आहे.', 90, 560);
    });
    const { s } = await ocrLayout(img, 4);
    check('quotation detected', s.blocks.some((b) => b.type === 'quotation'),
      s.blocks.map((b) => b.type).join(','));
    check('quote completeness', s.completeness.ok, JSON.stringify(s.completeness));
  }
  // 5. Repeated header across two pages (synthetic)
  {
    const mk = () => makePage(1100, 1200, (ctx) => {
      ctx.font = F(34); ctx.textAlign = 'center';
      ctx.fillText('दासबोध', 550, 30); ctx.textAlign = 'left';
      ctx.font = F(40);
      ctx.fillText('पानाचा मजकूर इथे आहे आणि', 90, 220);
      ctx.fillText('तो पुढे चालू आहे इथे.', 90, 285);
      ctx.fillText('आणखी मजकूर या पानावर आहे.', 90, 350);
    });
    const a = await ocrLayout(mk(), 5); const b = await ocrLayout(mk(), 6);
    const doc = buildDocumentStructure([a.s, b.s]);
    const headers = doc.pages.flatMap((p) => p.blocks.filter((x) => x.type === 'header'));
    check('repeated header marked', headers.length === 2 && headers.every((x) => x.repeated),
      'headers=' + headers.length);
  }
  // 6. Preserved market table image (real dataset)
  {
    const blob = await (await fetch('/tests/validation/market.png')).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const pageImg = { gray: toGrayscale(img.data, c.width, c.height), width: c.width, height: c.height };
    const { s } = await ocrLayout(pageImg, 7);
    out.marketTypes = s.blocks.map((b) => b.type);
    check('market completeness', s.completeness.ok, JSON.stringify(s.completeness));
    const table = s.blocks.find((b) => b.type === 'table');
    out.marketTable = table ? { rows: table.rows, cols: table.cols, ruled: table.ruled } : null;
  }
  await engine.terminate();
  out.engineTerminated = true;
  return out;
})()`;


const SMOKE_EXPR = `(async () => {
  const waitFor = async (fn, label, timeout = 180000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn(); if (v) return v;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('timeout: ' + label);
  };
  const app = await waitFor(() => globalThis.__visionAdxOcr, 'boot');
  const out = {};
  const heap = () => performance.memory ? performance.memory.usedJSHeapSize : null;
  out.heapBefore = heap();
  const pdfBlob = await (await fetch('/tests/corpus/stress-251.pdf')).blob();
  await app.viewer.openFile(new File([pdfBlob], 'stress-251.pdf', { type: 'application/pdf' }));
  out.pdfPages = app.viewer.state.pageCount;
  document.getElementById('ocr-all-btn').click();
  await new Promise((r) => setTimeout(r, 6000));
  document.getElementById('ocr-cancel-btn').click();
  await waitFor(() => !document.getElementById('ocr-btn').disabled, 'cancel settle');
  out.afterCancelStatus = document.getElementById('status').textContent;
  out.pagesDoneBeforeCancel = app.panel._results.size;
  out.heapAfterCancel = heap();
  // Worker cleanup proof: a fresh page OCR must succeed after cancel.
  document.getElementById('ocr-btn').click();
  await waitFor(() => document.getElementById('ocr-text').value.length > 20, 'post-cancel OCR');
  out.postCancelTextStart = document.getElementById('ocr-text').value.slice(0, 80);
  out.outlineBlocks = document.querySelectorAll('#structure-outline .structure-list li').length;
  out.outlineMeta = document.querySelector('#structure-outline .ocr-note')?.textContent;
  out.structurePages = app.panel._structures.size;
  out.heapAfter = heap();
  out.error = document.getElementById('error').textContent;
  return out;
})()`;

const smokeMode = process.argv.includes('--smoke');
const reply = await send('Runtime.evaluate', {
  expression: smokeMode ? SMOKE_EXPR : EXPR, awaitPromise: true, returnByValue: true,
});
const { result, exceptionDetails } = reply.result || {};
if (exceptionDetails) {
  console.error('EVAL FAILED', JSON.stringify(exceptionDetails).slice(0, 2000));
  process.exitCode = 1;
} else if (smokeMode) {
  console.log(JSON.stringify(result.value, null, 1));
} else {
  const v = result.value;
  let pass = 0;
  for (const f of v.fixtures) {
    console.log(`${f.pass ? 'PASS' : 'FAIL'}\t${f.name}\t${f.detail || ''}`);
    if (f.pass) pass++;
  }
  console.log(`layout fixtures: ${pass}/${v.fixtures.length} pass`);
  console.log('table debug:', JSON.stringify(v.tableDebug)); console.log('market types:', JSON.stringify(v.marketTypes), 'table:', JSON.stringify(v.marketTable));
}
if (consoleErrors.length) console.error('page exceptions:', consoleErrors.join('\n'));
ws.close(); chrome.kill(); server.close();
process.exit(process.exitCode || 0);
