/** IPC channel names shared by main and preload. */
export const IPC = {
  getState: 'state:get',
  stateUpdate: 'state:update',
  addSymbol: 'symbols:add',
  removeSymbol: 'symbols:remove',
  reorder: 'symbols:reorder',
  setCompact: 'settings:compact',
  setOpacity: 'settings:opacity',
  setLaunchAtLogin: 'settings:launch-at-login',
  checkForUpdates: 'updates:check',
  openUpdatePage: 'updates:open-page',
  resizeToContent: 'window:resize-to-content',
  hide: 'window:hide',
  quit: 'app:quit',
  reportRendered: 'render:report',
} as const;

export const MIN_WINDOW_HEIGHT = 120;
export const MAX_WINDOW_HEIGHT = 800;
export const FULL_WIDTH = 340;
export const COMPACT_WIDTH = 220;

export function clampWindowHeight(h: number): number {
  if (!Number.isFinite(h)) return MIN_WINDOW_HEIGHT;
  return Math.min(MAX_WINDOW_HEIGHT, Math.max(MIN_WINDOW_HEIGHT, Math.ceil(h)));
}

export function windowWidth(compact: boolean): number {
  return compact ? COMPACT_WIDTH : FULL_WIDTH;
}
