/**
 * `npm run smoke:ui`: drives the real UI (live data) through the manual
 * acceptance checks, then restarts the app on the same user data dir to
 * verify persistence. Phase 1 starts from a v0.1 (version 1) settings.json
 * to check the migration. Prints `SMOKE-UI OK` on success.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findLine, runApp } from './lib/electron.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-smoke-ui-'));
const v1Settings = { version: 1, symbols: ['AAPL', 'SPY'], compact: false, opacity: 0.95, launchAtLogin: false, bounds: null };
fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(v1Settings, null, 2));

let ok = true;
for (const phase of [1, 2]) {
  const r = await runApp([`--smoke-ui=${phase}`, '--assume-focused', `--user-data-dir=${dir}`], 180_000);
  const line = findLine(r.stdout, 'SMOKE-UI ');
  console.log(line ?? `SMOKE-UI FAIL phase ${phase}: ${r.timedOut ? 'timed out' : `exit ${r.code}`} without a result`);
  if (!line?.includes('OK') || r.code !== 0) {
    if (r.stderr.trim()) console.error(r.stderr.trim());
    ok = false;
    break;
  }
}
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(ok ? 'SMOKE-UI OK' : 'SMOKE-UI FAIL');
process.exitCode = ok ? 0 : 1;
