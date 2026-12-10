/**
 * Capture raw Yahoo chart responses into test/fixtures/ (run: `npm run fixtures`).
 * Unit tests read these files only; they never touch the network.
 *
 * `npm run fixtures -- AAPL-5D BTC-USD-1Y` captures only the named fixtures.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DATA_CONFIG } from '../src/shared/ranges.ts';
import type { RangeKey } from '../src/shared/ranges.ts';
import { YAHOO_HEADERS, chartUrl } from '../src/shared/yahoo.ts';

const LIVE_SYMBOLS = ['AAPL', 'SPY', '^GSPC', 'BTC-USD', 'ZZZZNOTREAL'];
const RANGE_SYMBOLS = ['AAPL', 'BTC-USD'];
const HISTORY_RANGES: RangeKey[] = ['5D', '1M', '6M', '1Y'];
const outDir = path.join(import.meta.dirname, '..', 'test', 'fixtures');

/** `^GSPC` -> `GSPC`; range fixtures get a suffix: `AAPL-5D`. */
function fixtureName(symbol: string, range: RangeKey = '1D'): string {
  const base = symbol.replace(/[^A-Za-z0-9-]/g, '');
  return range === '1D' ? base : `${base}-${range}`;
}

const jobs: { symbol: string; range: RangeKey }[] = [
  ...LIVE_SYMBOLS.map((symbol): { symbol: string; range: RangeKey } => ({ symbol, range: '1D' })),
  ...RANGE_SYMBOLS.flatMap((symbol) => HISTORY_RANGES.map((range) => ({ symbol, range }))),
];
const only = process.argv.slice(2);
const selected = only.length ? jobs.filter((j) => only.includes(fixtureName(j.symbol, j.range))) : jobs;

fs.mkdirSync(outDir, { recursive: true });
let failed = selected.length === 0;
for (const { symbol, range } of selected) {
  const name = `${fixtureName(symbol, range)}.json`;
  const res = await fetch(chartUrl(symbol, DATA_CONFIG.query[range]), {
    headers: { ...YAHOO_HEADERS },
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  try {
    const json: unknown = JSON.parse(text);
    fs.writeFileSync(path.join(outDir, name), `${JSON.stringify(json, null, 2)}\n`);
    console.log(`${symbol} ${range}: HTTP ${res.status} -> test/fixtures/${name}`);
  } catch {
    failed = true;
    console.error(`${symbol} ${range}: HTTP ${res.status}, body is not JSON`);
  }
}
process.exitCode = failed ? 1 : 0;
