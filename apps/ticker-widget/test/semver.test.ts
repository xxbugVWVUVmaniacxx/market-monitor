import { describe, expect, it } from 'vitest';
import { compareSemver, isNewerVersion } from '../src/shared/semver';

describe('compareSemver', () => {
  it('compares major, minor and patch numerically', () => {
    expect(compareSemver('0.1.0', '0.1.0')).toBe(0);
    expect(compareSemver('0.1.1', '0.1.0')).toBe(1);
    expect(compareSemver('0.2.0', '0.10.0')).toBe(-1);
    expect(compareSemver('1.0.0', '0.99.99')).toBe(1);
  });
  it('accepts a leading v (GitHub tag names)', () => {
    expect(compareSemver('v0.2.0', '0.1.9')).toBe(1);
    expect(compareSemver('v1.2.3', 'v1.2.3')).toBe(0);
  });
  it('orders prereleases below releases', () => {
    expect(compareSemver('1.0.0-beta.1', '1.0.0')).toBe(-1);
    expect(compareSemver('1.0.0-beta.2', '1.0.0-beta.10')).toBe(-1);
    expect(compareSemver('1.0.0-alpha', '1.0.0-beta')).toBe(-1);
    expect(compareSemver('1.0.0-alpha.1', '1.0.0-alpha')).toBe(1);
  });
  it('ignores build metadata', () => {
    expect(compareSemver('1.0.0+abc', '1.0.0')).toBe(0);
  });
  it('sorts invalid versions below valid ones', () => {
    expect(compareSemver('garbage', '0.0.1')).toBe(-1);
    expect(compareSemver('0.0.1', 'garbage')).toBe(1);
    expect(compareSemver('x', 'y')).toBe(0);
  });
  it('isNewerVersion', () => {
    expect(isNewerVersion('v0.1.1', '0.1.0')).toBe(true);
    expect(isNewerVersion('v0.1.0', '0.1.0')).toBe(false);
    expect(isNewerVersion('v0.0.9', '0.1.0')).toBe(false);
  });
});
