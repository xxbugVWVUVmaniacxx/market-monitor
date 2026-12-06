import { themeCssVars } from '../shared/theme';
import type { ColorScheme } from '../shared/theme';

/** Apply theme tokens as CSS custom properties and follow OS light/dark live. */
export function initTheme(): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const scheme: ColorScheme = media.matches ? 'dark' : 'light';
    const root = document.documentElement;
    for (const [name, value] of Object.entries(themeCssVars(scheme))) root.style.setProperty(name, value);
    root.style.setProperty('color-scheme', scheme);
    root.dataset.theme = scheme;
  };
  apply();
  media.addEventListener('change', apply);
}
