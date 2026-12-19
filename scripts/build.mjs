// Static build: copy shell + src + vendor to dist/. No bundler in Phase 1
// (zero dependencies, reproducible). dist/ is what manual deploy publishes.
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
for (const p of ['index.html', 'src', 'vendor']) {
  if (!existsSync(p)) { console.error('missing build input', p); process.exit(1); }
  cpSync(p, `dist/${p}`, { recursive: true });
}
writeFileSync('dist/release.txt', 'phase1-foundation-not-for-publication\n');
console.log('build OK -> dist/ (index.html, src/, vendor/)');
