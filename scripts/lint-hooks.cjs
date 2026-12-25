/**
 * `npm run lint:hooks` — React's rule on the order of hooks (react-hooks/rules-of-hooks) over every screen of the web
 * app. Part of the deploy gate (scripts/test-guards.cjs).
 *
 * Why it exists: a `useState` placed below `if (!view) return null` crashed /salon/content for every shop for ten
 * hours (React #310, 25/12/2026). The app type-checks and builds with that mistake in it; only this rule sees it.
 *
 * It checks that ONE rule and nothing else — it is not a style linter and must never block a deploy over taste.
 * If the tool itself cannot run (not installed, crashed), that is said and the build continues: a broken checker
 * must not stop a fix from going out.
 */
const { spawnSync } = require('child_process');
const path = require('path');

function run() {
  const root = path.join(__dirname, '..');
  let bin;
  try { bin = path.join(path.dirname(require.resolve('eslint/package.json', { paths: [root] })), 'bin', 'eslint.js'); } catch { return { code: 0, report: '', skipped: 'eslint is not installed — the hook-order check did not run\n' }; }
  const r = spawnSync(process.execPath, [bin, '--no-eslintrc', '-c', path.join(__dirname, 'hooks.eslintrc.json'), '--resolve-plugins-relative-to', root,
    '--ext', '.tsx,.ts', '--no-inline-config', '-f', 'json', path.join(root, 'apps', 'web', 'src')], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  let files;
  try { files = JSON.parse(r.stdout); } catch { return { code: 0, report: '', skipped: `the hook-order check could not run (${String(r.stderr || r.error || 'no output').slice(0, 300)})\n` }; }
  const found = [];
  for (const f of files) for (const m of f.messages) if (m.ruleId === 'react-hooks/rules-of-hooks') found.push(`${path.relative(root, f.filePath)}:${m.line}  ${m.message}`);
  if (!found.length) return { code: 0, report: '', checked: files.length };
  return {
    code: 1, checked: files.length,
    report: ['', '================ WHY THE DEPLOY GATE FAILED: a React hook is called out of order ================',
      'A hook (useState, useEffect, useMemo…) after an early return, or inside a condition or a loop, crashes the page',
      'for everyone as soon as its data loads ("Minified React error #310"). Move it above the return.', '', ...found,
      '===================================================================================================', ''].join('\n'),
  };
}
module.exports = { run };

if (require.main === module) {
  const r = run();
  if (r.skipped) process.stdout.write(`lint:hooks — ${r.skipped}`);
  else if (r.code === 0) process.stdout.write(`lint:hooks — ${r.checked} files, no hook out of order\n`);
  else process.stdout.write(r.report);
  process.exit(r.code);
}
