import { app } from 'electron';
import type { UpdateState } from '../shared/types';

/**
 * Update checks. Skipped entirely when running unpackaged (dev, smoke).
 * The per-OS implementation (electron-updater on Windows, GitHub API check
 * on macOS) is added with the release pipeline.
 */
export function checkForUpdates(): Promise<UpdateState> {
  if (!app.isPackaged) {
    return Promise.resolve({ kind: 'unsupported', message: 'Update checks run in installed builds only.' });
  }
  return Promise.resolve({ kind: 'up-to-date', message: `You're on the latest version (${app.getVersion()}).` });
}
