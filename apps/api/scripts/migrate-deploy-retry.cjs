/**
 * rt349b: `prisma migrate deploy`, tried up to three times.
 *
 * Render builds a push on lumio-api-vn while the previous build may still be
 * migrating, or a dropped build left its session holding Prisma's advisory
 * lock. Prisma then gives up after 10 s ("Timed out trying to acquire a
 * postgres advisory lock") and the whole deploy fails though nothing is wrong.
 * Waiting and trying again lets the other migrate finish (or the dead session
 * close). Any other error fails at once, exactly as before.
 */
const { spawnSync } = require('node:child_process');

const TRIES = 3;
const WAIT_MS = Number(process.env.MIGRATE_RETRY_WAIT_MS) || 30_000;
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

for (let i = 1; i <= TRIES; i++) {
  const r = spawnSync('npx', ['prisma', 'migrate', 'deploy'], { encoding: 'utf8', shell: process.platform === 'win32' });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  if (r.status === 0) process.exit(0);
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const lock = /advisory lock|P1002|timed out/i.test(out);
  if (!lock || i === TRIES) process.exit(r.status || 1);
  console.log(`[migrate] database busy (advisory lock) — try ${i + 1}/${TRIES} in ${WAIT_MS / 1000}s`);
  sleep(WAIT_MS);
}
