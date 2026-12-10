/**
 * Color tokens (single source of truth). Up/down use an Okabe-Ito based
 * blue/orange pair that stays distinguishable with deuteranopia; direction is
 * never carried by color alone (see the ▲/▼ glyphs and signs).
 */
export interface ThemeTokens {
  panel: string;
  text: string;
  textMuted: string;
  up: string;
  down: string;
  neutral: string;
  border: string;
  track: string;
  hover: string;
  inputBg: string;
  accent: string;
  /** Section header band (muted background). */
  sectionBg: string;
  /** Selected range button fill (always paired with bold text). */
  selectedBg: string;
}

export type ColorScheme = 'light' | 'dark';

export const THEME: Record<ColorScheme, ThemeTokens> = {
  light: {
    panel: '#F7F7F8',
    text: '#1C1C1E',
    textMuted: '#5E5E63',
    up: '#006DAA',
    down: '#A65200',
    neutral: '#68686D',
    border: '#DCDCE0',
    track: '#C9C9CF',
    hover: '#ECECEF',
    inputBg: '#FFFFFF',
    accent: '#0072B2',
    sectionBg: '#EDEDF0',
    selectedBg: '#D1D1D6',
  },
  dark: {
    panel: '#1C1C1E',
    text: '#F2F2F7',
    textMuted: '#A1A1A6',
    up: '#56B4E9',
    down: '#E69F00',
    neutral: '#98989D',
    border: '#3A3A3C',
    track: '#55555A',
    hover: '#2C2C2E',
    inputBg: '#2C2C2E',
    accent: '#56B4E9',
    sectionBg: '#2A2A2D',
    selectedBg: '#48484A',
  },
};

/** Tokens used as text colors on the panel; each must reach WCAG AA (4.5:1). */
export const TEXT_TOKENS = ['text', 'textMuted', 'up', 'down', 'neutral'] as const satisfies readonly (keyof ThemeTokens)[];

/**
 * Text drawn on surfaces other than the panel: [text token, background token].
 * Each pair must also reach WCAG AA (section names and unselected range
 * buttons on the section band, the selected range button on its fill).
 */
export const SURFACE_TEXT_PAIRS = [
  ['text', 'sectionBg'],
  ['textMuted', 'sectionBg'],
  ['text', 'selectedBg'],
  // Rows keep their text colors while hovered, so every row text token must
  // also pass on the hover surface (and on the section band for safety).
  ['text', 'hover'],
  ['textMuted', 'hover'],
  ['up', 'hover'],
  ['down', 'hover'],
  ['neutral', 'hover'],
  ['up', 'sectionBg'],
  ['down', 'sectionBg'],
  ['neutral', 'sectionBg'],
] as const satisfies readonly (readonly [keyof ThemeTokens, keyof ThemeTokens])[];

/** `textMuted` -> `--text-muted` */
export function cssVarName(token: keyof ThemeTokens): string {
  return `--${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** CSS custom properties for a scheme, e.g. `{ '--up': '#006DAA', ... }`. */
export function themeCssVars(scheme: ColorScheme): Record<string, string> {
  const tokens = THEME[scheme];
  const out: Record<string, string> = {};
  for (const key of Object.keys(tokens) as (keyof ThemeTokens)[]) {
    out[cssVarName(key)] = tokens[key];
  }
  return out;
}
