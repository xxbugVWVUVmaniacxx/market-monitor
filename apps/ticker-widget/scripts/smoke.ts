/**
 * `npm run smoke`: launch the built app with `--smoke` against a temp user
 * data dir; it fetches live AAPL + BTC-USD and must print `SMOKE OK …`.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findLine, runApp } from './lib/electron.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-smoke-'));
const r = await runApp(['--smoke', `--user-data-dir=${dir}`], 40_000);
const line = findLine(r.stdout, 'SMOKE ');
fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

if (line?.startsWith('SMOKE OK') && r.code === 0) {
  console.log(line);
} else {
  const how = r.timedOut ? 'timed out' : `exited with code ${r.code}`;
  if (line?.startsWith('SMOKE FAIL')) console.log(line);
  else if (line) console.log(`SMOKE FAIL app printed "${line}" but ${how}`);
  else console.log(`SMOKE FAIL ${how} without a result`);
  if (r.stderr.trim()) console.error(r.stderr.trim());
  process.exitCode = 1;
}
