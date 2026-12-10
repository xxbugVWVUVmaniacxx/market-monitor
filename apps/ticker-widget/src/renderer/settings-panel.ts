import type { TickerApi } from '../preload/api';
import type { AppState } from '../shared/types';
import { formatUsage } from '../shared/usage';
import { byId, setText } from './dom';

export interface SettingsPanel {
  update(state: AppState): void;
  toggle(): void;
}

export function initSettingsPanel(api: TickerApi, onLayoutChange: () => void): SettingsPanel {
  const panel = byId('settings');
  const button = byId<HTMLButtonElement>('btn-settings');
  const opacity = byId<HTMLInputElement>('opacity');
  const opacityValue = byId('opacity-value');
  const login = byId<HTMLInputElement>('launch-at-login');
  const background = byId<HTMLInputElement>('background-updates');
  const usage = byId('data-usage');
  const checkBtn = byId<HTMLButtonElement>('btn-check-updates');
  const updateText = byId('update-text');
  const openUpdate = byId<HTMLButtonElement>('btn-open-update');
  const version = byId('app-version');
  let dragging = false;

  opacity.addEventListener('input', () => {
    dragging = true;
    const pct = Number(opacity.value);
    setText(opacityValue, `${pct} %`);
    void api.setOpacity(pct / 100);
  });
  opacity.addEventListener('change', () => {
    dragging = false;
  });
  login.addEventListener('change', () => void api.setLaunchAtLogin(login.checked));
  background.addEventListener('change', () => void api.setBackgroundUpdates(background.checked));
  checkBtn.addEventListener('click', () => void api.checkForUpdates());
  openUpdate.addEventListener('click', () => api.openUpdatePage());
  byId('btn-quit').addEventListener('click', () => api.quit());

  const toggle = () => {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    onLayoutChange();
  };
  button.addEventListener('click', toggle);

  return {
    toggle,
    update(state) {
      setText(version, state.version);
      const pct = Math.round(state.settings.opacity * 100);
      if (!dragging) opacity.value = String(pct);
      setText(opacityValue, `${dragging ? opacity.value : pct} %`);
      login.checked = state.settings.launchAtLogin;
      background.checked = state.settings.backgroundUpdates;
      setText(usage, formatUsage(state.usage));
      usage.title = state.usage.approximate
        ? 'Bytes received from the data source since the app started. ≈: some responses had no size header, so their unpacked size was counted.'
        : 'Bytes received from the data source since the app started.';
      const u = state.update;
      checkBtn.disabled = u.kind === 'checking';
      setText(updateText, u.kind === 'idle' ? '' : u.kind === 'checking' ? 'Checking…' : u.message);
      openUpdate.hidden = !(u.kind === 'available' && u.url);
      onLayoutChange();
    },
  };
}
