import { describe, expect, it } from 'vitest';
import { contrastRatio, hexToRgb } from '../src/shared/color';
import { SURFACE_TEXT_PAIRS, THEME, TEXT_TOKENS, cssVarName, themeCssVars } from '../src/shared/theme';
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
    expect(THEME.light).toMatchObject({ panel: '#F7F7F8', up: '#006DAA', down: '#A65200', neutral: '#68686D' });
    expect(THEME.dark).toMatchObject({ panel: '#1C1C1E', up: '#56B4E9', down: '#E69F00', neutral: '#98989D' });
  });

  for (const scheme of schemes) {
    for (const token of TEXT_TOKENS) {
      it(`${scheme} ${token} reaches WCAG AA (>= 4.5:1) against the panel`, () => {
        const ratio = contrastRatio(THEME[scheme][token], THEME[scheme].panel);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  for (const scheme of schemes) {
    for (const [fg, bg] of SURFACE_TEXT_PAIRS) {
      it(`${scheme} ${fg} on ${bg} reaches WCAG AA (>= 4.5:1)`, () => {
        expect(contrastRatio(THEME[scheme][fg], THEME[scheme][bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('section band and selected range fill are neutral grays (no hue)', () => {
    for (const scheme of schemes) {
      for (const token of ['sectionBg', 'selectedBg'] as const) {
        const [r, g, b] = hexToRgb(THEME[scheme][token]);
        expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(8);
      }
    }
  });

  it('emits CSS custom properties', () => {
    expect(cssVarName('textMuted')).toBe('--text-muted');
    expect(themeCssVars('light')['--up']).toBe('#006DAA');
    expect(themeCssVars('dark')['--down']).toBe('#E69F00');
    expect(Object.keys(themeCssVars('dark'))).toHaveLength(Object.keys(THEME.dark).length);
    expect(themeCssVars('light')['--section-bg']).toBe('#EDEDF0');
    expect(themeCssVars('dark')['--selected-bg']).toBe('#48484A');
  });
});
