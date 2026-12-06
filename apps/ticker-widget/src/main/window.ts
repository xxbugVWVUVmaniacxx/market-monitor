import path from 'node:path';
import { BrowserWindow, screen, shell } from 'electron';
import { MIN_WINDOW_HEIGHT, clampWindowHeight, windowWidth } from '../shared/ipc';
import { resolveWindowPosition } from '../shared/position';
import type { Settings, WindowPosition } from '../shared/types';

export interface WidgetWindowOptions {
  settings: Settings;
  /** Hide instead of closing (the tray brings it back). */
  shouldHideOnClose: () => boolean;
  onMoved: (pos: WindowPosition) => void;
}

export function initialPosition(saved: WindowPosition | null, width: number): WindowPosition {
  const workAreas = screen.getAllDisplays().map((d) => d.workArea);
  return resolveWindowPosition(saved, width, workAreas, screen.getPrimaryDisplay().workArea);
}

export function createWidgetWindow(opts: WidgetWindowOptions): BrowserWindow {
  const width = windowWidth(opts.settings.compact);
  const pos = initialPosition(opts.settings.bounds, width);
  const win = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width,
    height: MIN_WINDOW_HEIGHT,
    useContentSize: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: false,
    skipTaskbar: process.platform === 'win32',
    hasShadow: false,
    show: false,
    title: 'Ticker Widget',
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  win.setOpacity(opts.settings.opacity);

  win.on('close', (e) => {
    if (opts.shouldHideOnClose()) {
      e.preventDefault();
      win.hide();
    }
  });

  let moveTimer: NodeJS.Timeout | null = null;
  win.on('move', () => {
    if (moveTimer) clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      moveTimer = null;
      if (win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      opts.onMoved({ x, y });
    }, 300);
  });

  // No navigation or popups: the renderer only ever shows the bundled page.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault();
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(import.meta.dirname, '../renderer/index.html'));
  }
  return win;
}

/** Resize to the renderer's measured content height (clamped 120–800 px). */
export function fitToContent(win: BrowserWindow, compact: boolean, contentHeight: number): void {
  if (win.isDestroyed()) return;
  const width = windowWidth(compact);
  const height = clampWindowHeight(contentHeight);
  const [cw, ch] = win.getContentSize();
  if (cw !== width || ch !== height) win.setContentSize(width, height);
}

export function openExternal(url: string): void {
  if (/^https:\/\//.test(url)) void shell.openExternal(url);
}
