import { ipcMain } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import { IPC } from '../shared/ipc';
import type { Controller } from './controller';
import { isTrustedSender } from './ipc-guard';

/**
 * Register IPC handlers. Messages are only accepted from the widget window's
 * own renderer; every argument is validated inside the controller.
 */
export function registerIpc(ctrl: Controller): void {
  const trusted = (e: IpcMainEvent | IpcMainInvokeEvent) => isTrustedSender(ctrl.win, e.sender);

  const handle = (channel: string, fn: (arg: unknown) => unknown) => {
    ipcMain.handle(channel, (e, arg: unknown) => {
      if (!trusted(e)) throw new Error('Untrusted sender');
      return fn(arg);
    });
  };
  const on = (channel: string, fn: (arg: unknown) => void) => {
    ipcMain.on(channel, (e, arg: unknown) => {
      if (!trusted(e)) return;
      try {
        fn(arg);
      } catch (err) {
        // A throw here would surface as an uncaught exception (blocking dialog).
        console.error(`IPC ${channel} failed:`, err);
      }
    });
  };

  handle(IPC.getState, () => ctrl.state());
  handle(IPC.addSymbol, (input) => ctrl.addSymbol(input));
  handle(IPC.removeSymbol, (symbol) => ctrl.removeSymbol(symbol));
  handle(IPC.reorder, (symbols) => ctrl.reorder(symbols));
  handle(IPC.setCompact, (value) => ctrl.setCompact(value));
  handle(IPC.setOpacity, (value) => ctrl.setOpacity(value));
  handle(IPC.setLaunchAtLogin, (value) => ctrl.setLaunchAtLogin(value));
  handle(IPC.checkForUpdates, () => ctrl.checkForUpdates());
  on(IPC.openUpdatePage, () => ctrl.openUpdatePage());
  on(IPC.resizeToContent, (height) => ctrl.resizeToContent(height));
  on(IPC.hide, () => ctrl.hideWindow());
  on(IPC.quit, () => ctrl.quit());
  on(IPC.reportRendered, (report) => ctrl.reportRendered(report));
}
