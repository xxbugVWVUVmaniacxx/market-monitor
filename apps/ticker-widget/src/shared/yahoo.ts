// No local imports: this file is also loaded directly by Node in scripts/.

export const YAHOO_USER_AGENT = 'Mozilla/5.0 (compatible; market-monitor/0.1)';

/** Request headers for every chart request (gzip keeps the transfer small; fetch decodes it). */
export const YAHOO_HEADERS: Readonly<Record<string, string>> = {
  'User-Agent': YAHOO_USER_AGENT,
  Accept: 'application/json',
  'Accept-Encoding': 'gzip',
};

/** Chart URL for `symbol`; defaults to the live 1D query (`range=1d&interval=5m`). */
export function chartUrl(symbol: string, query: { range: string; interval: string } = { range: '1d', interval: '5m' }): string {
  return (
    'https://query1.finance.yahoo.com/v8/finance/chart/' +
    encodeURIComponent(symbol) +
    `?range=${encodeURIComponent(query.range)}&interval=${encodeURIComponent(query.interval)}&includePrePost=false`
  );
}
