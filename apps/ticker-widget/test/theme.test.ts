import { describe, expect, it } from 'vitest';
import { contrastRatio, hexToRgb } from '../src/shared/color';
import { THEME, TEXT_TOKENS, cssVarName, themeCssVars } from '../src/shared/theme';
import type { ColorScheme } from '../src/shared/theme';

const schemes: ColorScheme[] = ['light', 'dark'];

describe('contrastRatio', () => {
  it('matches known WCAG values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
  it('parses short and long hex', () => {
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
    expect(hexToRgb('#0072B2')).toEqual([0, 114, 178]);
    expect(() => hexToRgb('blue')).toThrow();
  });
});

describe('theme tokens (§6.9)', () => {
  it('uses the approved deuteranopia-safe palette', () => {
    expect(THEME.light).toMatchObject({ panel: '#F7F7F8', up: '#0072B2', down: '#A65200', neutral: '#6B6B70' });
    expect(THEME.dark).toMatchObject({ panel: '#1C1C1E', up: '#56B4E9', down: '#E69F00', neutral: '#8E8E93' });
  });

  for (const scheme of schemes) {
    for (const token of TEXT_TOKENS) {
      it(`${scheme} ${token} reaches WCAG AA (>= 4.5:1) against the panel`, () => {
        const ratio = contrastRatio(THEME[scheme][token], THEME[scheme].panel);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      });
    }
  }


  it('emits CSS custom properties', () => {
    expect(cssVarName('textMuted')).toBe('--text-muted');
    expect(themeCssVars('light')['--up']).toBe('#0072B2');
    expect(themeCssVars('dark')['--down']).toBe('#E69F00');
    expect(Object.keys(themeCssVars('dark'))).toHaveLength(Object.keys(THEME.dark).length);
  });
});
