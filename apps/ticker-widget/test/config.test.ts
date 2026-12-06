/**
 * §9 / acceptance item 7: workflow and packaging config parse and contain
 * what the brief requires. (actionlint is not installed locally; CI runs
 * the workflows for real.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const appDir = path.join(import.meta.dirname, '..');
const repoRoot = path.join(appDir, '..', '..');

type Obj = Record<string, unknown>;

function load(file: string): { text: string; doc: Obj } {
  const text = fs.readFileSync(file, 'utf8');
  return { text, doc: parse(text, { strict: true, uniqueKeys: true }) as Obj };
}

/** Walk a parsed YAML/JSON value by keys / indexes. */
function dig(value: unknown, ...keys: (string | number)[]): unknown {
  let v = value;
  for (const k of keys) v = typeof v === 'object' && v !== null ? (v as Record<string | number, unknown>)[k] : undefined;
  return v;
}

function objs(value: unknown): Obj[] {
  return Array.isArray(value) ? (value as Obj[]) : [];
}

const ci = load(path.join(repoRoot, '.github', 'workflows', 'ci.yml'));
const release = load(path.join(repoRoot, '.github', 'workflows', 'release.yml'));
const builder = load(path.join(appDir, 'electron-builder.yml'));

function runs(job: unknown): string[] {
  return objs(dig(job, 'steps'))
    .filter((s) => typeof s.run === 'string')
    .map((s) => String(s.run).trim());
}

describe('ci.yml', () => {
  const job = dig(ci.doc, 'jobs', 'check');
  it('runs on push and pull_request, cancelling superseded runs', () => {
    expect(Object.keys(ci.doc.on as Obj)).toEqual(['push', 'pull_request']);
    expect(dig(ci.doc, 'concurrency', 'cancel-in-progress')).toBe(true);
    expect(ci.doc.permissions).toEqual({ contents: 'read' });
  });
  it('tests on Windows and macOS with Node from .nvmrc and the npm cache', () => {
    expect(dig(job, 'strategy', 'matrix', 'os')).toEqual(['windows-latest', 'macos-latest']);
    const setup = objs(dig(job, 'steps')).find((s) => String(s.uses).startsWith('actions/setup-node'));
    expect(setup?.with).toEqual({ 'node-version-file': '.nvmrc', cache: 'npm' });
  });
  it('runs ci, lint, typecheck, test and build (bundle only)', () => {
    expect(runs(job)).toEqual(['npm ci', 'npm run lint', 'npm run typecheck', 'npm test', 'npm run build']);
  });
});

describe('release.yml', () => {
  const pkg = dig(release.doc, 'jobs', 'package');
  it('runs only on v* tags with contents: write', () => {
    expect(release.doc.on).toEqual({ push: { tags: ['v*'] } });
    expect(release.doc.permissions).toEqual({ contents: 'write' });
  });
  it('packages on Windows and macOS after tests, publishing always', () => {
    expect(objs(dig(pkg, 'strategy', 'matrix', 'include')).map((m) => m.os)).toEqual(['windows-latest', 'macos-latest']);
    const commands = runs(pkg);
    expect(commands.slice(0, 2)).toEqual(['npm ci', 'npm test']);
    expect(commands.at(-1)).toBe('npx electron-builder ${{ matrix.platform }} --publish always');
    expect(objs(dig(pkg, 'steps')).at(-1)?.env).toEqual({ GH_TOKEN: '${{ secrets.GITHUB_TOKEN }}', CSC_IDENTITY_AUTO_DISCOVERY: false });
  });
  it('keeps the future signing secrets as commented-out lines', () => {
    for (const name of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID']) {
      expect(release.text).toMatch(new RegExp(`^\\s*# ${name}: \\$\\{\\{ secrets\\.${name} \\}\\}$`, 'm'));
    }
  });
});

describe('electron-builder.yml', () => {
  const b = builder.doc;
  it('identifies the app and writes to release/', () => {
    expect(b.appId).toBe('com.marketmonitor.tickerwidget');
    expect(b.productName).toBe('Ticker Widget');
    expect(dig(b, 'directories', 'output')).toBe('release');
  });
  it('builds a per-user one-click NSIS installer', () => {
    expect(b.nsis).toMatchObject({ oneClick: true, perMachine: false });
    expect(dig(b, 'win', 'target', 0, 'target')).toBe('nsis');
    expect(dig(b, 'win', 'target', 0, 'arch')).toEqual(['x64']);
  });
  it('builds ad-hoc signed dmg + zip for x64 and arm64 on macOS', () => {
    expect(dig(b, 'mac', 'identity')).toBe('-');
    expect(dig(b, 'mac', 'hardenedRuntime')).toBe(false);
    const targets = objs(dig(b, 'mac', 'target'));
    expect(targets.map((t) => t.target)).toEqual(['dmg', 'zip']);
    for (const t of targets) expect(t.arch).toEqual(['x64', 'arm64']);
  });
  it('publishes to this repo GitHub Releases as a full release', () => {
    expect(b.publish).toEqual({ provider: 'github', owner: 'xxbugVWVUVmaniacxx', repo: 'market-monitor', releaseType: 'release' });
  });
  it('packages the tray icons the app loads at runtime', () => {
    expect(b.files).toContain('build/tray*.png');
  });
  it('matches the repository field in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8')) as Obj;
    expect(dig(pkg, 'repository', 'url')).toBe('git+https://github.com/xxbugVWVUVmaniacxx/market-monitor.git');
  });
});
