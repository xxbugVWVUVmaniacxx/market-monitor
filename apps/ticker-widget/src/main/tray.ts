import path from 'node:path';
import { Menu, Tray, app, nativeImage } from 'electron';
import type { Settings } from '../shared/types';

export interface TrayActions {
  isWindowVisible(): boolean;
  toggleWindow(): void;
  getSettings(): Settings;
  setCompact(on: boolean): void;
  setLaunchAtLogin(on: boolean): void;
  setBackgroundUpdates(on: boolean): void;
  checkForUpdates(): void;
  quit(): void;
}

export function trayIconPath(): string {
  const file = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
  return path.join(app.getAppPath(), 'build', file);
}

export class AppTray {
  private readonly tray: Tray;

  constructor(private readonly actions: TrayActions) {
    const image = nativeImage.createFromPath(trayIconPath());
    if (process.platform === 'darwin') image.setTemplateImage(true);
    this.tray = new Tray(image);
    this.tray.setToolTip('Ticker Widget');
    if (process.platform === 'darwin') {
      // Menu-bar convention: click shows the menu.
      this.refresh();
    } else {
      this.tray.on('click', () => actions.toggleWindow());
      this.tray.on('right-click', () => this.tray.popUpContextMenu(this.buildMenu()));
    }
  }

  /** Rebuild the menu so labels and checkboxes reflect current state. */
  refresh(): void {
    if (process.platform === 'darwin') this.tray.setContextMenu(this.buildMenu());
  }

  destroy(): void {
    this.tray.destroy();
  }

  private buildMenu(): Menu {
    const a = this.actions;
    const s = a.getSettings();
    return Menu.buildFromTemplate([
      { label: a.isWindowVisible() ? 'Hide Widget' : 'Show Widget', click: () => a.toggleWindow() },
      { type: 'separator' },
      { label: 'Compact Mode', type: 'checkbox', checked: s.compact, click: (item) => a.setCompact(item.checked) },
      {
        label: 'Launch at Login',
        type: 'checkbox',
        checked: s.launchAtLogin,
        click: (item) => a.setLaunchAtLogin(item.checked),
      },
      {
        label: 'Keep Updating in Background',
        type: 'checkbox',
        checked: s.backgroundUpdates,
        click: (item) => a.setBackgroundUpdates(item.checked),
      },
      { label: 'Check for Updates…', click: () => a.checkForUpdates() },
      { type: 'separator' },
      { label: 'Quit', click: () => a.quit() },
    ]);
  }
}
