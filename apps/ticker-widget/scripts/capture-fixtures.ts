/**
 * Capture raw Yahoo chart responses into test/fixtures/ (run: `npm run fixtures`).
 * Unit tests read these files only; they never touch the network.
 */
import fs from 'node:fs';
import path from 'node:path';
import { YAHOO_USER_AGENT, chartUrl } from '../src/shared/yahoo.ts';

const SYMBOLS = ['AAPL', 'SPY', '^GSPC', 'BTC-USD', 'ZZZZNOTREAL'];
const outDir = path.join(import.meta.dirname, '..', 'test', 'fixtures');

function fixtureName(symbol: string): string {
  return `${symbol.replace(/[^A-Za-z0-9-]/g, '')}.json`;
}

fs.mkdirSync(outDir, { recursive: true });
let failed = false;
for (const symbol of SYMBOLS) {
  const res = await fetch(chartUrl(symbol), {
    headers: { 'User-Agent': YAHOO_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  try {
    const json: unknown = JSON.parse(text);
    const file = path.join(outDir, fixtureName(symbol));
    fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
    console.log(`${symbol}: HTTP ${res.status} -> test/fixtures/${fixtureName(symbol)}`);
  } catch {
    failed = true;
    console.error(`${symbol}: HTTP ${res.status}, body is not JSON`);
  }
}
process.exitCode = failed ? 1 : 0;
