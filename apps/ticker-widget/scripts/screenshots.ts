/**
 * `npm run screenshots`: render the review set with live data into review/
 * (gitignored). Sections: Tech · 5D (AAPL, MSFT, NVDA) and Macro · 1Y
 * (SPY, ^GSPC, BTC-USD).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { appDir, findLine, runApp } from './lib/electron.ts';

const SECTIONS = 'Tech:5D:AAPL,MSFT,NVDA;Macro:1Y:SPY,^GSPC,BTC-USD';
const reviewDir = path.join(appDir, 'review');
const shots: { file: string; args: string[] }[] = [
  { file: 'full-light.png', args: ['--theme=light'] },
  { file: 'full-dark.png', args: ['--theme=dark'] },
  { file: 'compact-light.png', args: ['--theme=light', '--compact'] },
  { file: 'compact-dark.png', args: ['--theme=dark', '--compact'] },
  { file: 'collapsed-light.png', args: ['--theme=light', '--collapsed=Macro'] },
  { file: 'add-cell-light.png', args: ['--theme=light', '--add-cell=Tech'] },
];

fs.mkdirSync(reviewDir, { recursive: true });
let failed = false;
for (const shot of shots) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-shot-'));
  const file = path.join(reviewDir, shot.file);
  const r = await runApp(
    [`--screenshot=${file}`, `--sections=${SECTIONS}`, '--assume-focused', ...shot.args, `--user-data-dir=${dir}`],
    60_000,
  );
  const line = findLine(r.stdout, 'SCREENSHOT ');
  console.log(line ?? `SCREENSHOT FAIL ${shot.file}: ${r.timedOut ? 'timed out' : `exit ${r.code}`}`);
  if (!line?.startsWith('SCREENSHOT OK') || r.code !== 0) {
    failed = true;
    if (r.stderr.trim()) console.error(r.stderr.trim());
  }
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exitCode = failed ? 1 : 0;
