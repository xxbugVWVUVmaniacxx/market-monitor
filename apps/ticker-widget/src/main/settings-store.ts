import fs from 'node:fs';
import path from 'node:path';
import { validateSettings } from '../shared/settings';
import type { Settings } from '../shared/types';

/** Read settings; a corrupt file is renamed `settings.corrupt-<timestamp>.json` and defaults are used. */
export function loadSettings(file: string): Settings {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return validateSettings(undefined);
  }
  try {
    return validateSettings(JSON.parse(text));
  } catch {
    const corrupt = path.join(path.dirname(file), `settings.corrupt-${Date.now()}.json`);
    try {
      fs.renameSync(file, corrupt);
    } catch {
      // Best effort; defaults are still returned.
    }
    return validateSettings(undefined);
  }
}

/** Atomic write: temp file in the same directory, then rename over the target. */
export function saveSettings(file: string, settings: Settings): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

const SAVE_DEBOUNCE_MS = 250;

/** In-memory settings with debounced atomic persistence (`file === null` = never persisted). */
export class SettingsStore {
  private current: Settings;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly file: string | null,
    initial?: Settings,
  ) {
    this.current = initial ?? (file ? loadSettings(file) : validateSettings(undefined));
  }

  get(): Settings {
    return this.current;
  }

  update(patch: Partial<Omit<Settings, 'version'>>): Settings {
    this.current = validateSettings({ ...this.current, ...patch });
    this.scheduleSave();
    return this.current;
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.file) saveSettings(this.file, this.current);
  }

  private scheduleSave(): void {
    if (!this.file) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.flush();
      } catch (e) {
        console.error('Failed to save settings:', e);
      }
    }, SAVE_DEBOUNCE_MS);
  }
}
