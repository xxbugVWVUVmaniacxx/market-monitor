/**
 * §6.9: the owner is red-green colorblind. Fail if any UI source (TS, CSS,
 * HTML, icon SVG/script) contains a red or green color value, by hex/rgb/hsl
 * value or by CSS color name.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hexToRgb } from '../src/shared/color';

const root = path.join(import.meta.dirname, '..');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const files = [
  ...walk(path.join(root, 'src')).filter((f) => /\.(ts|css|html)$/.test(f)),
  path.join(root, 'build', 'icon.svg'),
  path.join(root, 'scripts', 'build-icons.ts'),
];

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

/** A clearly chromatic color whose hue falls in the red or green family. */
function redOrGreen(h: number, s: number, l: number): 'red' | 'green' | null {
  if (s < 0.25 || l < 0.08 || l > 0.92) return null;
  if (h < 20 || h >= 335) return 'red';
  if (h >= 70 && h < 170) return 'green';
  return null;
}

const NAMED = [
  'red', 'green', 'darkred', 'darkgreen', 'crimson', 'firebrick', 'maroon', 'indianred', 'tomato', 'orangered',
  'lime', 'limegreen', 'lawngreen', 'forestgreen', 'seagreen', 'mediumseagreen', 'springgreen',
  'mediumspringgreen', 'lightgreen', 'palegreen', 'yellowgreen', 'olivedrab', 'chartreuse', 'olive', 'darkolivegreen',
];
const NAMED_RE = new RegExp(`\\b(${NAMED.join('|')})\\b`, 'i');

function findViolations(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    const hex = m[1].length === 8 ? m[1].slice(0, 6) : m[1];
    const [r, g, b] = hexToRgb(hex);
    const { h, s, l } = rgbToHsl(r, g, b);
    const fam = redOrGreen(h, s, l);
    if (fam) found.push(`${m[0]} (${fam})`);
  }
  for (const m of text.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
    const { h, s, l } = rgbToHsl(Number(m[1]), Number(m[2]), Number(m[3]));
    const fam = redOrGreen(h, s, l);
    if (fam) found.push(`${m[0]} (${fam})`);
  }
  for (const m of text.matchAll(/hsla?\(\s*([\d.]+)(?:deg)?\s*[, ]\s*([\d.]+)%\s*[, ]\s*([\d.]+)%/g)) {
    const fam = redOrGreen(Number(m[1]) % 360, Number(m[2]) / 100, Number(m[3]) / 100);
    if (fam) found.push(`${m[0]} (${fam})`);
  }
  const named = NAMED_RE.exec(text);
  if (named) found.push(`color name "${named[1]}"`);
  return found;
}

describe('no red/green colors (deuteranopia, §6.9)', () => {
  it('scans a non-trivial set of files', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('detector catches red and green values', () => {
    for (const bad of ['color: #FF0000', '#d32f2f', 'fill="#00AA00"', '#2e7d32', 'rgb(220, 20, 60)', 'hsl(120, 60%, 40%)', "'green'", 'color: red;', 'lime']) {
      expect(findViolations(bad), bad).not.toEqual([]);
    }
    for (const ok of ['#0072B2', '#A65200', '#E69F00', '#56B4E9', '#6B6B70', '#1C1C1E', '#F7F7F8', 'rendered', 'credit', 'greenfield']) {
      expect(findViolations(ok), ok).toEqual([]);
    }
  });

  for (const file of files) {
    it(path.relative(root, file).replaceAll('\\', '/'), () => {
      expect(findViolations(fs.readFileSync(file, 'utf8'))).toEqual([]);
    });
  }
});
