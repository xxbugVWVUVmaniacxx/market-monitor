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

  const handle = (channel: string, fn: (...args: unknown[]) => unknown) => {
    ipcMain.handle(channel, (e, ...args: unknown[]) => {
      if (!trusted(e)) throw new Error('Untrusted sender');
      return fn(...args);
    });
  };
  const on = (channel: string, fn: (...args: unknown[]) => void) => {
    ipcMain.on(channel, (e, ...args: unknown[]) => {
      if (!trusted(e)) return;
      try {
        fn(...args);
      } catch (err) {
        // A throw here would surface as an uncaught exception (blocking dialog).
        console.error(`IPC ${channel} failed:`, err);
      }
    });
  };

  handle(IPC.getState, () => ctrl.state());
  handle(IPC.createSection, () => ctrl.createSection());
  handle(IPC.renameSection, (id, name) => ctrl.renameSection(id, name));
  handle(IPC.deleteSection, (id) => ctrl.deleteSection(id));
  handle(IPC.setSectionRange, (id, range) => ctrl.setSectionRange(id, range));
  handle(IPC.setSectionCollapsed, (id, collapsed) => ctrl.setSectionCollapsed(id, collapsed));
  handle(IPC.reorderSections, (ids) => ctrl.reorderSections(ids));
  handle(IPC.addSymbol, (sectionId, input) => ctrl.addSymbol(sectionId, input));
  handle(IPC.removeSymbol, (sectionId, symbol) => ctrl.removeSymbol(sectionId, symbol));
  handle(IPC.moveSymbol, (from, to, symbol, toIndex) => ctrl.moveSymbol(from, to, symbol, toIndex));
  handle(IPC.reorderSymbols, (sectionId, symbols) => ctrl.reorderSymbols(sectionId, symbols));
  handle(IPC.setCompact, (value) => ctrl.setCompact(value));
  handle(IPC.setOpacity, (value) => ctrl.setOpacity(value));
  handle(IPC.setLaunchAtLogin, (value) => ctrl.setLaunchAtLogin(value));
  handle(IPC.setBackgroundUpdates, (value) => ctrl.setBackgroundUpdates(value));
  handle(IPC.checkForUpdates, () => ctrl.checkForUpdates());
  on(IPC.openUpdatePage, () => ctrl.openUpdatePage());
  on(IPC.resizeToContent, (height) => ctrl.resizeToContent(height));
  on(IPC.reportVisibility, (visible) => ctrl.reportVisibility(visible));
  on(IPC.hide, () => ctrl.hideWindow());
  on(IPC.quit, () => ctrl.quit());
  on(IPC.reportRendered, (report) => ctrl.reportRendered(report));
}
