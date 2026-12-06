// No local imports: this file is also loaded directly by Node in scripts/.

export const YAHOO_USER_AGENT = 'Mozilla/5.0 (compatible; market-monitor/0.1)';

export function chartUrl(symbol: string): string {
  return (
    'https://query1.finance.yahoo.com/v8/finance/chart/' +
    encodeURIComponent(symbol) +
    '?range=1d&interval=5m&includePrePost=false'
  );
}
