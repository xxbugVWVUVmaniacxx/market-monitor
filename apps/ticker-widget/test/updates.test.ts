import { describe, expect, it } from 'vitest';
import {
  LATEST_RELEASE_API_URL,
  RELEASES_PAGE_URL,
  UPDATE_FIRST_CHECK_MS,
  UPDATE_INTERVAL_MS,
  evaluateLatestRelease,
  isReleasePageUrl,
} from '../src/shared/updates';

const page = `${RELEASES_PAGE_URL}/tag/v0.2.0`;

describe('macOS update check (GitHub releases/latest)', () => {
  it('targets this repo', () => {
    expect(LATEST_RELEASE_API_URL).toBe('https://api.github.com/repos/xxbugVWVUVmaniacxx/market-monitor/releases/latest');
    expect(UPDATE_FIRST_CHECK_MS).toBe(10_000);
    expect(UPDATE_INTERVAL_MS).toBe(6 * 3600 * 1000);
  });

  it('reports a newer tag as available with the release page', () => {
    expect(evaluateLatestRelease({ tag_name: 'v0.2.0', html_url: page }, '0.1.0')).toEqual({
      kind: 'available',
      message: 'Update available: version 0.2.0',
      url: page,
    });
  });

  it('reports the same or an older tag as up to date', () => {
    expect(evaluateLatestRelease({ tag_name: 'v0.1.0', html_url: page }, '0.1.0').kind).toBe('up-to-date');
    expect(evaluateLatestRelease({ tag_name: 'v0.0.9', html_url: page }, '0.1.0').kind).toBe('up-to-date');
  });

  it('never links outside this repo releases', () => {
    const r = evaluateLatestRelease({ tag_name: 'v9.0.0', html_url: 'https://evil.example/x' }, '0.1.0');
    expect(r).toMatchObject({ kind: 'available', url: RELEASES_PAGE_URL });
    expect(isReleasePageUrl(page)).toBe(true);
    expect(isReleasePageUrl('https://github.com/someone/else/releases/tag/v1.0.0')).toBe(false);
    expect(isReleasePageUrl(`${RELEASES_PAGE_URL}/tag/v1 x`)).toBe(false);
    expect(isReleasePageUrl(42)).toBe(false);
  });

  it('reports malformed responses as errors', () => {
    expect(evaluateLatestRelease(null, '0.1.0').kind).toBe('error');
    expect(evaluateLatestRelease({ message: 'Not Found' }, '0.1.0').kind).toBe('error');
    expect(evaluateLatestRelease({ tag_name: 'nightly' }, '0.1.0').kind).toBe('error');
  });
});
