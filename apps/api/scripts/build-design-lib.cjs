/**
 * rt612 — the post designs are drawn by code that lives in the web app
 * (apps/web/src/lib/design-*.ts), because the browser drew them first. The
 * API now draws them too (src/content/design-server.ts), from the SAME files:
 * this step turns those files into plain JavaScript under dist/design-lib, so
 * there is one drawing code, not two that drift apart.
 *
 * It never fails the build. If the web files are not there or do not compile,
 * the API simply does not draw (the browser still does) — and says so in its log.
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', '..', 'web', 'src', 'lib');
const OUT = path.join(__dirname, '..', 'dist', 'design-lib');
const ENTRIES = ['design-recipe', 'design-recipes', 'design-wide', 'design-text-album', 'design-seal', 'photo-fix'];

try {
  const ts = require('typescript');
  const seen = new Set(); const todo = [...ENTRIES];
  fs.mkdirSync(OUT, { recursive: true });
  while (todo.length) {
    const name = todo.pop();
    if (seen.has(name)) continue; seen.add(name);
    const src = fs.readFileSync(path.join(SRC, `${name}.ts`), 'utf8');
    for (const m of src.matchAll(/from '\.\/([a-z0-9-]+)'/g)) todo.push(m[1]);
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText;
    fs.writeFileSync(path.join(OUT, `${name}.js`), js);
  }
  console.log(`design-lib: ${seen.size} file(s) -> dist/design-lib`);
} catch (e) {
  console.warn(`design-lib: skipped (${e && e.message ? e.message : e}) - the API will not draw designs itself`);
}
