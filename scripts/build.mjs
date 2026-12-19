// Static build: copy allowlisted inputs to dist/. No bundler (zero
// dependencies, reproducible). dist/ is what manual deploy publishes.
// Obsolete legacy files on main are excluded by allowlist and verified
// absent from the output; the build fails if any leak in.
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BUILD_INPUTS, isObsoletePath } from './build-manifest.mjs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });
for (const p of BUILD_INPUTS) {
  if (!existsSync(p)) { console.error('missing build input', p); process.exit(1); }
  cpSync(p, `dist/${p}`, { recursive: true });
}
writeFileSync('dist/release.txt', 'phase2-ui-preview-not-for-publication\n');

function walk(dir, prefix = '') {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    if (statSync(p).isDirectory()) out.push(...walk(p, rel));
    else out.push(rel);
  }
  return out;
}
const leaked = walk('dist').filter((p) => isObsoletePath(p));
if (leaked.length) {
  console.error('obsolete files leaked into production build:', leaked.join(', '));
  process.exit(1);
}
console.log('build OK -> dist/ (index.html, src/, vendor/; obsolete excluded)');
