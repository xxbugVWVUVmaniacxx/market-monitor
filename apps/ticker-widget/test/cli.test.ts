import { describe, expect, it } from 'vitest';
import { parseCli } from '../src/shared/cli';

describe('parseCli', () => {
  it('defaults to normal mode', () => {
    expect(parseCli(['electron', '.'])).toEqual({
      smoke: false,
      smokeUi: null,
      screenshot: null,
      symbols: null,
      theme: null,
      compact: false,
      userDataDir: null,
    });
  });
  it('parses smoke and screenshot flags in both --k=v and --k v forms', () => {
    const o = parseCli(['x', '--smoke', '--user-data-dir=C:\\tmp\\a b', '--screenshot', 'out.png', '--symbols=AAPL, ^GSPC,BTC-USD', '--theme', 'dark', '--compact']);
    expect(o).toEqual({
      smoke: true,
      smokeUi: null,
      screenshot: 'out.png',
      symbols: ['AAPL', '^GSPC', 'BTC-USD'],
      theme: 'dark',
      compact: true,
      userDataDir: 'C:\\tmp\\a b',
    });
  });
  it('rejects unknown theme and smoke-ui values', () => {
    const o = parseCli(['--theme=sepia', '--smoke-ui=3']);
    expect(o.theme).toBeNull();
    expect(o.smokeUi).toBeNull();
    expect(parseCli(['--smoke-ui=2']).smokeUi).toBe(2);
  });
});
