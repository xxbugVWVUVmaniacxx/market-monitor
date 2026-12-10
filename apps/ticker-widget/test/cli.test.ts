import { describe, expect, it } from 'vitest';
import { parseCli, parseSeedSections } from '../src/shared/cli';

describe('parseCli', () => {
  it('defaults to normal mode', () => {
    expect(parseCli(['electron', '.'])).toEqual({
      smoke: null,
      smokeUi: null,
      screenshot: null,
      sections: null,
      collapsed: [],
      addCell: null,
      theme: null,
      compact: false,
      userDataDir: null,
      assumeFocused: false,
    });
  });
  it('parses smoke and screenshot flags in both --k=v and --k v forms', () => {
    const o = parseCli([
      'x', '--smoke', '--user-data-dir=C:\\tmp\\a b', '--screenshot', 'out.png',
      '--sections=Tech:5D:AAPL, msft;Macro:1y:SPY,^GSPC,BTC-USD', '--theme', 'dark', '--compact',
      '--collapsed=Macro', '--add-cell', 'Tech', '--assume-focused',
    ]);
    expect(o).toEqual({
      smoke: 'fetch',
      smokeUi: null,
      screenshot: 'out.png',
      sections: [
        { name: 'Tech', range: '5D', symbols: ['AAPL', 'MSFT'] },
        { name: 'Macro', range: '1Y', symbols: ['SPY', '^GSPC', 'BTC-USD'] },
      ],
      collapsed: ['Macro'],
      addCell: 'Tech',
      theme: 'dark',
      compact: true,
      userDataDir: 'C:\\tmp\\a b',
      assumeFocused: true,
    });
  });
  it('parses the smoke phases and does not confuse --smoke-ui with --smoke', () => {
    expect(parseCli(['--smoke=cache']).smoke).toBe('cache');
    expect(parseCli(['--smoke=gate']).smoke).toBe('gate');
    expect(parseCli(['--smoke-ui=1']).smoke).toBeNull();
  });
  it('rejects unknown theme and smoke-ui values', () => {
    const o = parseCli(['--theme=sepia', '--smoke-ui=3']);
    expect(o.theme).toBeNull();
    expect(o.smokeUi).toBeNull();
    expect(parseCli(['--smoke-ui=2']).smokeUi).toBe(2);
  });
  it('skips malformed seed sections', () => {
    expect(parseSeedSections('Tech:2W:AAPL;:5D:SPY;Ok:1m:bad symbol,SPY')).toEqual([{ name: 'Ok', range: '1M', symbols: ['SPY'] }]);
  });
});
