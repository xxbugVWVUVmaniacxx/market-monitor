import { describe, expect, it } from 'vitest';
import { isTrustedSender } from '../src/main/ipc-guard';
import type { SenderWindow } from '../src/main/ipc-guard';

/** Mimics a BrowserWindow: after destroy(), reading `webContents` throws. */
function fakeWindow() {
  let destroyed = false;
  let wcDestroyed = false;
  const wc = { isDestroyed: () => wcDestroyed };
  const win: SenderWindow & { destroy(): void; destroyContents(): void } = {
    isDestroyed: () => destroyed,
    get webContents() {
      if (destroyed) throw new TypeError('Object has been destroyed');
      return wc;
    },
    destroy: () => {
      destroyed = true;
      wcDestroyed = true;
    },
    destroyContents: () => {
      wcDestroyed = true;
    },
  };
  return { win, wc };
}

describe('isTrustedSender', () => {
  it('accepts only the live window own webContents', () => {
    const { win, wc } = fakeWindow();
    expect(isTrustedSender(win, wc)).toBe(true);
    expect(isTrustedSender(win, { isDestroyed: () => false })).toBe(false);
    expect(isTrustedSender(null, wc)).toBe(false);
    expect(isTrustedSender(undefined, wc)).toBe(false);
  });

  it('returns false (does not throw) once the window is destroyed', () => {
    const { win, wc } = fakeWindow();
    win.destroy();
    expect(() => win.webContents).toThrow('Object has been destroyed');
    expect(() => isTrustedSender(win, wc)).not.toThrow();
    expect(isTrustedSender(win, wc)).toBe(false);
  });

  it('returns false when only the webContents is destroyed', () => {
    const { win, wc } = fakeWindow();
    win.destroyContents();
    expect(isTrustedSender(win, wc)).toBe(false);
  });

  it('never throws even if the window itself misbehaves', () => {
    const broken: SenderWindow = {
      isDestroyed: () => {
        throw new Error('boom');
      },
      webContents: { isDestroyed: () => false },
    };
    expect(isTrustedSender(broken, {})).toBe(false);
  });
});
