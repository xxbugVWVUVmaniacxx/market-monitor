import { compareSemver } from './semver';
import type { UpdateState } from './types';

export const GITHUB_OWNER = 'xxbugVWVUVmaniacxx';
export const GITHUB_REPO = 'market-monitor';
export const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`;

/** First check 10 s after startup, then every 6 h. */
export const UPDATE_FIRST_CHECK_MS = 10_000;
export const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

const RELEASE_URL_PREFIX = `${RELEASES_PAGE_URL}/`;

/** Only ever open this repo's own release pages. */
export function isReleasePageUrl(url: unknown): url is string {
  return typeof url === 'string' && url.startsWith(RELEASE_URL_PREFIX) && !/\s/.test(url);
}

/**
 * Turn GitHub's `releases/latest` JSON into an update state for `currentVersion`
 * (macOS manual check: compare semver, link to the release page).
 */
export function evaluateLatestRelease(json: unknown, currentVersion: string): UpdateState {
  if (typeof json !== 'object' || json === null) {
    return { kind: 'error', message: "Couldn't read release information." };
  }
  const r = json as Record<string, unknown>;
  const tag = typeof r.tag_name === 'string' ? r.tag_name : null;
  if (!tag || compareSemver(tag, '0.0.0') < 0) {
    return { kind: 'error', message: "Couldn't read release information." };
  }
  if (compareSemver(tag, currentVersion) > 0) {
    const version = tag.replace(/^v/, '');
    return {
      kind: 'available',
      message: `Update available: version ${version}`,
      url: isReleasePageUrl(r.html_url) ? r.html_url : RELEASES_PAGE_URL,
    };
  }
  return { kind: 'up-to-date', message: `You're on the latest version (${currentVersion}).` };
}
