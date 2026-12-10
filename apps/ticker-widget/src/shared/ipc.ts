/** IPC channel names shared by main and preload. */
export const IPC = {
  getState: 'state:get',
  stateUpdate: 'state:update',
  createSection: 'sections:create',
  renameSection: 'sections:rename',
  deleteSection: 'sections:delete',
  setSectionRange: 'sections:range',
  setSectionCollapsed: 'sections:collapsed',
  reorderSections: 'sections:reorder',
  addSymbol: 'symbols:add',
  removeSymbol: 'symbols:remove',
  moveSymbol: 'symbols:move',
  reorderSymbols: 'symbols:reorder',
  setCompact: 'settings:compact',
  setOpacity: 'settings:opacity',
  setLaunchAtLogin: 'settings:launch-at-login',
  setBackgroundUpdates: 'settings:background-updates',
  checkForUpdates: 'updates:check',
  openUpdatePage: 'updates:open-page',
  resizeToContent: 'window:resize-to-content',
  reportVisibility: 'window:visibility',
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
