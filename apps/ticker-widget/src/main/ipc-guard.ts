/** The parts of a BrowserWindow the sender check needs (kept structural so it is unit-testable). */
export interface SenderWindow {
  isDestroyed(): boolean;
  readonly webContents: { isDestroyed(): boolean };
}

/**
 * True only if `sender` is the live widget window's own webContents.
 * Never throws: on a destroyed BrowserWindow even reading `webContents`
 * throws, and a throw inside an `ipcMain.on` listener becomes an uncaught
 * exception (Electron shows a blocking error dialog). Late IPC from a
 * renderer that is shutting down is simply ignored.
 */
export function isTrustedSender(win: SenderWindow | null | undefined, sender: unknown): boolean {
  try {
    if (!win || win.isDestroyed()) return false;
    const wc = win.webContents;
    return !wc.isDestroyed() && sender === wc;
  } catch {
    return false;
  }
}
