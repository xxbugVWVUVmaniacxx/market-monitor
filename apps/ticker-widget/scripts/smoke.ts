/**
 * `npm run smoke`: three launches of the built app against one temp user
 * data dir (live network):
 * 1. `--smoke`: seeded sections Tech (5D: AAPL, MSFT) and Macro (1Y: SPY,
 *    BTC-USD) render with prices and range-specific change -> `SMOKE OK …`.
 * 2. `--smoke=cache`: restart; range series come from the disk cache, only
 *    live 1D requests are made -> `SMOKE CACHE OK …`.
 * 3. `--smoke=gate` (no --assume-focused): zero requests for 20 s while the
 *    window is visible but unfocused, a fetch right after focus -> `SMOKE GATE OK …`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findLine, runApp } from './lib/electron.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-smoke-'));
const phases: { args: string[]; expect: string }[] = [
  { args: ['--smoke', '--assume-focused'], expect: 'SMOKE OK' },
  { args: ['--smoke=cache', '--assume-focused'], expect: 'SMOKE CACHE OK' },
  { args: ['--smoke=gate'], expect: 'SMOKE GATE OK' },
];

let ok = true;
for (const phase of phases) {
  const r = await runApp([...phase.args, `--user-data-dir=${dir}`], 60_000);
  const line = findLine(r.stdout, 'SMOKE ');
  if (line?.startsWith(phase.expect) && r.code === 0) {
    console.log(line);
    continue;
  }
  const how = r.timedOut ? 'timed out' : `exited with code ${r.code}`;
  if (line?.startsWith('SMOKE FAIL')) console.log(line);
  else if (line) console.log(`SMOKE FAIL app printed "${line}" but ${how}`);
  else console.log(`SMOKE FAIL ${phase.args.join(' ')} ${how} without a result`);
  if (r.stderr.trim()) console.error(r.stderr.trim());
  ok = false;
  break;
}
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
process.exitCode = ok ? 0 : 1;
