// Foundation lint: syntax + security invariants. Zero dependencies.
// (ESLint can be added later without changing these invariants.)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const fail = [];
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const jsFiles = [...walk('src'), ...walk('scripts'), ...walk('tests/unit')]
  .filter((p) => p.endsWith('.js') || p.endsWith('.mjs'));
const isBun = Boolean(process.versions.bun);
for (const f of jsFiles) {
  if (isBun) break; // bun has no --check; CI (Node) performs syntax check
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) fail.push(`syntax: ${f}: ${r.stderr.trim()}`);
}
// No external URLs in app source (local-only invariant). Allow XML namespaces.
for (const f of [...jsFiles.filter((p) => !p.endsWith('lint.mjs')), 'index.html']) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/https?:\/\/[^\s"'\\)]+/g)) {
    // XML namespace identifiers (OOXML/DC) are not network fetches.
    if (!/^http:\/\/(www\.w3\.org|schemas\.openxmlformats\.org|schemas\.microsoft\.com|purl\.org)\//.test(m[0])) {
      fail.push(`external URL in ${f}: ${m[0]}`);
    }
  }
  if (/localStorage|sessionStorage/.test(text) && f.startsWith('src/')) {
    fail.push(`web storage use in ${f} (document content must never persist)`);
  }
  const codeOnly = text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/cdn\.jsdelivr|cdnjs|googleapis|drive\.google|generativelanguage/i.test(codeOnly)) {
    fail.push(`forbidden external OCR/CDN reference in ${f}`);
  }
}
const html = readFileSync('index.html', 'utf8');
if (!html.includes("connect-src 'self' blob:")) fail.push('CSP connect-src must be self/blob only');
if (!html.includes("object-src 'none'")) fail.push("CSP object-src 'none' missing");
if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
console.log(`lint OK (${jsFiles.length} JS files, CSP + local-only invariants)`);
