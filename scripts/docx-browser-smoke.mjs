// Phase 6 headless browser smoke: real UI path image -> local OCR ->
// structure -> DOCX download blob -> reparse with vendor JSZip.
//   CHROME_BIN=/path/to/chrome bun scripts/docx-browser-smoke.mjs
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
  '.woff2': 'font/woff2', '.txt': 'text/plain', '.md': 'text/plain',
  '.b64': 'text/plain',
};
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http' + '://localhost').pathname);
    if (p === '/') p = '/index.html';
    const body = await readFile(join(process.cwd(),
      normalize(p).replace(/^(\.\.[/\\])+/, '')));
    res.writeHead(200, {
      'content-type': MIME[extname(p)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = 'http' + '://127.0.0.1:' + server.address().port;
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu',
  '--disable-dev-shm-usage', '--remote-debugging-port=0',
  '--user-data-dir=/tmp/vision-adx-docx-' + Date.now(), 'about:blank'],
  { stdio: ['ignore', 'pipe', 'pipe'] });
let wsBrowser = null;
chrome.stderr.on('data', (d) => {
  const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
  if (m) wsBrowser = m[1];
});
for (let i = 0; i < 200 && !wsBrowser; i++) {
  await new Promise((r) => setTimeout(r, 100));
}
if (!wsBrowser) { console.error('Chromium did not start'); process.exit(1); }
const dbgPort = new URL(wsBrowser).port;
const targets = await (await fetch(
  'http' + '://127.0.0.1:' + dbgPort + '/json/list')).json();
const ws = new WebSocket(
  targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let seq = 0; const pending = new Map(); const consoleErrors = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(JSON.stringify(m.params).slice(0, 300));
  }
};
const send = (method, params = {}) => new Promise((res) => {
  const id = ++seq; pending.set(id, res);
  ws.send(JSON.stringify({ id, method, params }));
});
await send('Page.enable'); await send('Runtime.enable');
await send('Page.navigate', { url: origin + '/index.html' });
await new Promise((r) => setTimeout(r, 1000));

const EXPR = `(async () => {
  const waitFor = async (fn, label, timeout = 240000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const v = fn(); if (v) return v;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('timeout: ' + label);
  };
  const app = await waitFor(() => globalThis.__visionAdxOcr, 'boot');
  const out = { cases: [] };
  // Capture the download blob instead of writing to disk.
  let captured = null;
  const origCreate = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => { captured = blob; return origCreate(blob); };
  for (const [name, path] of [['clean', '/tests/corpus/clean.png'], ['market', '/tests/validation/market.png']]) {
    captured = null;
    const blob = await (await fetch(path)).blob();
    await app.viewer.openFile(new File([blob], name + '.png', { type: 'image/png' }));
    document.getElementById('ocr-btn').click();
    await waitFor(() => app.panel._results.size > 0
      && app.panel._structures.size > 0
      && !document.getElementById('ocr-btn').disabled
      && !document.getElementById('docx-btn').disabled, name + ' OCR');
    const ocrText = document.getElementById('ocr-text').value;
    document.getElementById('docx-mode').value = 'publication';
    document.getElementById('docx-btn').click();
    await waitFor(() => captured
      && document.getElementById('docx-progress').textContent.includes('DOCX तयार'),
      name + ' DOCX');
    const bytes = new Uint8Array(await captured.arrayBuffer());
    if (bytes[0] !== 0x50) throw new Error('captured not zip: ' + captured.type + ' ' + bytes.length + ' ' + new TextDecoder().decode(bytes.slice(0,80))); const zip = await globalThis.JSZip.loadAsync(bytes);
    const documentXml = await zip.file('word/document.xml').async('string')
      + (zip.file('word/header1.xml')
        ? await zip.file('word/header1.xml').async('string') : '');
    const firstWord = ocrText.trim().split(/\\s+/)[0] || '';
    out.cases.push({
      name,
      ocrChars: ocrText.length,
      docxBytes: bytes.length,
      pkHeader: String.fromCharCode(bytes[0], bytes[1]),
      parts: Object.keys(zip.files).filter((n) => !zip.files[n].dir),
      firstWord,
      firstOcrWordInDocx: firstWord
        ? documentXml.replace(/<[^>]+>/g, ' ').includes(firstWord) : null,
      validation: document.getElementById('docx-validation').textContent
        .replace(/\\s+/g, ' ').slice(0, 400),
      progress: document.getElementById('docx-progress').textContent,
    });
    // Repeat export must also work (state/memory cleanup).
    captured = null;
    document.getElementById('docx-btn').click();
    await waitFor(() => captured
      && !document.getElementById('docx-btn').disabled, name + ' repeat');
    out.cases[out.cases.length - 1].repeatBytes = captured.size;
  }
  out.error = document.getElementById('error').textContent;
  return out;
})()`;

const reply = await send('Runtime.evaluate', {
  expression: EXPR, awaitPromise: true, returnByValue: true,
});
const { result, exceptionDetails } = reply.result || {};
let failed = false;
if (exceptionDetails) {
  console.error('EVAL FAILED', JSON.stringify(exceptionDetails).slice(0, 2000));
  failed = true;
} else {
  console.log(JSON.stringify(result.value, null, 1));
  for (const c of result.value.cases) {
    if (c.pkHeader !== 'PK' || !c.firstOcrWordInDocx || !c.repeatBytes) {
      failed = true;
    }
  }
}
if (consoleErrors.length) {
  console.error('page exceptions:', consoleErrors.join('\n'));
}
ws.close(); chrome.kill(); server.close();
process.exit(failed ? 1 : 0);
