/**
 * Non-interactive modes used by `npm run smoke`, `npm run smoke:ui` and
 * `npm run screenshots`. They drive the real app (real network, real
 * renderer) and report on stdout; the normal app never enters this code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { app, ipcMain, nativeImage, screen } from 'electron';
import type { BrowserWindow } from 'electron';
import { COMPACT_WIDTH, IPC } from '../shared/ipc';
import type { RenderReport } from '../shared/types';
import type { Controller } from './controller';
import type { MarketData } from './market-data';
import { trayIconPath } from './tray';

const SMOKE_TIMEOUT_MS = 30_000;
const GATE_QUIET_MS = 20_000;
const SCREENSHOT_TIMEOUT_MS = 45_000;
const UI_TIMEOUT_MS = 150_000;

let exiting = false;

/** Print the single result line and exit. Only the first call wins. */
export function out(line: string, code: number): void {
  if (exiting) {
    console.error(`(ignored after exit was requested) ${line}`);
    return;
  }
  exiting = true;
  process.stdout.write(`${line}\n`, () => app.exit(code));
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Every expanded section shows all its tickers with a numeric price and a
 * range-specific change (`+1.23 %`, tag `· 5D`).
 */
function fullyRendered(ctrl: Controller, r: RenderReport): boolean {
  const sections = ctrl.store.get().sections;
  if (r.sections.length !== sections.length) return false;
  return sections.every((sec, i) => {
    const rs = r.sections[i];
    if (rs.id !== sec.id || rs.range !== sec.range) return false;
    if (sec.collapsed) return rs.symbols.length === 0;
    return (
      rs.symbols.length === sec.symbols.length &&
      sec.symbols.every(
        (s) => Number.isFinite(rs.prices[s]) && /\d/.test(rs.pcts[s] ?? '') && rs.tags[s] === `· ${sec.range}`,
      )
    );
  });
}

/** Resolve with the first render report matching `pred`, or reject after `ms`. */
function waitForReport(ctrl: Controller, pred: (r: RenderReport) => boolean, ms: number): Promise<RenderReport> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error(`timeout after ${ms / 1000}s; last report ${JSON.stringify(ctrl.lastReport)}`));
    }, ms);
    const off = ctrl.onReport((r) => {
      if (pred(r)) {
        clearTimeout(timer);
        off();
        resolve(r);
      }
    });
    if (ctrl.lastReport && pred(ctrl.lastReport)) {
      clearTimeout(timer);
      off();
      resolve(ctrl.lastReport);
    }
  });
}

async function waitUntil(what: string, check: () => boolean | Promise<boolean>, ms: number): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await delay(100);
  }
  throw new Error(`timed out waiting for: ${what}`);
}

function pollErrors(ctrl: Controller): string {
  const errs = ctrl.poller.snapshot().errors;
  return errs.length ? ` errors=${JSON.stringify(errs)}` : '';
}

function summary(ctrl: Controller, data: MarketData): Record<string, unknown> {
  const state = ctrl.state();
  const aapl5d = state.sections.find((s) => s.range === '5D')?.rows.find((r) => r.symbol === 'AAPL');
  const u = data.usage.totals();
  return {
    sections: state.sections.map((s) => ({ name: s.name, range: s.range, rows: s.rows.length })),
    status: state.live.status,
    AAPL_5D_changePct: aapl5d?.changePct === null || aapl5d === undefined ? null : Math.round(aapl5d.changePct * 1000) / 1000,
    bytes: { live: u.live, range: u.range, approximate: u.approximate },
    requests: { ...data.requests },
  };
}

/**
 * `--smoke` (fetch): seeded sections must render with numeric prices and
 * range-specific change; `--smoke=cache` (restart on the same user data):
 * the same, but with no range request at all; `--smoke=gate` (no
 * --assume-focused): zero requests for 20 s while unfocused, then a fetch
 * right after a simulated focus.
 */
export async function runSmoke(ctrl: Controller, data: MarketData, mode: 'fetch' | 'cache' | 'gate'): Promise<void> {
  try {
    if (mode === 'gate') {
      const start = Date.now();
      await waitUntil('renderer ready', () => ctrl.lastReport !== null, 10_000);
      const win = ctrl.win;
      if (!win?.isVisible() || win.isFocused()) throw new Error('gate check needs a visible, unfocused window');
      await delay(Math.max(0, GATE_QUIET_MS - (Date.now() - start)));
      const quiet = { ...data.requests };
      if (quiet.live + quiet.range !== 0) throw new Error(`requests made while unfocused: ${JSON.stringify(quiet)}`);
      const footer = await win.webContents.executeJavaScript(`document.getElementById('gate-state').textContent`) as string;
      if (!footer.includes('paused')) throw new Error(`footer does not say paused: "${footer}"`);
      ctrl.applyGate({ focused: true }); // what the window's 'focus' event does
      await waitUntil('a live fetch after focus', () => data.requests.live > 0, 15_000);
      out(`SMOKE GATE OK ${JSON.stringify({ quietMs: GATE_QUIET_MS, whileUnfocused: quiet, afterFocus: { ...data.requests }, footer: footer.trim() })}`, 0);
      return;
    }
    await waitForReport(ctrl, (r) => fullyRendered(ctrl, r), SMOKE_TIMEOUT_MS);
    if (mode === 'cache') {
      await waitUntil('a live poll', () => data.requests.live > 0 && !ctrl.poller.busy, SMOKE_TIMEOUT_MS);
      await ctrl.ensureRanges();
      if (data.requests.range !== 0) throw new Error(`range cache missed: ${data.requests.range} range request(s)`);
      out(`SMOKE CACHE OK ${JSON.stringify(summary(ctrl, data))}`, 0);
      return;
    }
    const s = summary(ctrl, data);
    if (typeof s.AAPL_5D_changePct !== 'number') throw new Error('no AAPL 5D changePct');
    out(`SMOKE OK ${JSON.stringify(s)}`, 0);
  } catch (e) {
    out(`SMOKE FAIL ${mode}: ${e instanceof Error ? e.message : String(e)}${pollErrors(ctrl)}`, 1);
  }
}

export async function runScreenshot(ctrl: Controller, file: string, addCellIn: string | null): Promise<void> {
  try {
    await waitForReport(ctrl, (r) => fullyRendered(ctrl, r), SCREENSHOT_TIMEOUT_MS);
    const win = ctrl.win;
    if (!win) throw new Error('no window');
    if (addCellIn) {
      const ok = await win.webContents.executeJavaScript(`(() => {
        const sec = [...document.querySelectorAll('#sections > .section')]
          .find((s) => s.querySelector('.sec-name').textContent === ${JSON.stringify(addCellIn)});
        if (!sec) return false;
        sec.querySelector('.sec-add').click();
        return !!sec.querySelector('.add-cell .add-input');
      })()`) as boolean;
      if (!ok) throw new Error(`could not open an add cell in "${addCellIn}"`);
    }
    await delay(800); // let the window settle at its fitted height
    const image = await win.webContents.capturePage();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, image.toPNG());
    const [w, h] = win.getContentSize();
    out(`SCREENSHOT OK ${JSON.stringify({ file, width: w, height: h })}`, 0);
  } catch (e) {
    out(`SCREENSHOT FAIL ${e instanceof Error ? e.message : String(e)}${pollErrors(ctrl)}`, 1);
  }
}

// ---------------------------------------------------------------------------
// UI check (`--smoke-ui=1` then `--smoke-ui=2` with the same user data dir)

/** Page-side helpers, installed once per page load. */
const PAGE_HELPERS = `window.__ui = {
  sec(name) {
    return [...document.querySelectorAll('#sections > .section')]
      .find((s) => s.querySelector('.sec-name').textContent === name) ?? null;
  },
  names() {
    return [...document.querySelectorAll('#sections > .section .sec-name')].map((n) => n.textContent);
  },
  rows(name) {
    const s = this.sec(name);
    return s ? [...s.querySelectorAll('ul.rows > .row')].map((r) => r.dataset.symbol) : null;
  },
  row(name, symbol) {
    return this.sec(name)?.querySelector('ul.rows > .row[data-symbol="' + symbol + '"]') ?? null;
  },
  key(el, key) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  },
  drag(src, dst, yFrac) {
    const dt = new DataTransfer();
    const r = dst.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + r.height * yFrac };
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    dst.dispatchEvent(new DragEvent('dragenter', at));
    dst.dispatchEvent(new DragEvent('dragover', at));
    const shown = !document.getElementById('insert-line').hidden;
    dst.dispatchEvent(new DragEvent('drop', at));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    return shown;
  },
}; true`;

class UiDriver {
  constructor(
    private readonly ctrl: Controller,
    readonly win: BrowserWindow,
  ) {}

  js<T>(code: string): Promise<T> {
    return this.win.webContents.executeJavaScript(code) as Promise<T>;
  }

  waitFor(what: string, check: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> {
    return waitUntil(what, check, ms);
  }

  waitForJs(what: string, code: string, ms?: number): Promise<void> {
    return this.waitFor(what, () => this.js<boolean>(`!!(${code})`), ms);
  }

  get store() {
    return this.ctrl.store;
  }

  section(name: string) {
    return this.store.get().sections.find((s) => s.name === name);
  }

  names(): string[] {
    return this.store.get().sections.map((s) => s.name);
  }

  domRows(name: string): Promise<string[] | null> {
    return this.js<string[] | null>(`__ui.rows(${JSON.stringify(name)})`);
  }

  async rect(code: string): Promise<{ x: number; y: number; w: number; h: number }> {
    return this.js(`(() => {
      const r = (${code}).getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
  }

  /** Real mouse: move over the element, then optionally click it. */
  async mouse(code: string, click: boolean): Promise<void> {
    const r = await this.rect(code);
    const x = Math.round(r.x + r.w / 2);
    const y = Math.round(r.y + r.h / 2);
    this.win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    if (click) {
      this.win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      this.win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    }
  }

  /** Open the `+` cell of a section, type `symbol`, press Enter. */
  async addVia(sectionName: string, symbol: string): Promise<void> {
    const sec = `__ui.sec(${JSON.stringify(sectionName)})`;
    await this.js(`${sec}.querySelector('.sec-add').click()`);
    await this.waitForJs('add cell open', `${sec}.querySelector('.add-slot .add-cell .add-input') === document.activeElement`, 5_000);
    await this.js(`(() => {
      const i = ${sec}.querySelector('.add-cell .add-input');
      i.value = ${JSON.stringify(symbol)};
      __ui.key(i, 'Enter');
    })()`);
  }

  /** Click the folder icon and name the new section (Enter). */
  async createSection(name: string): Promise<void> {
    const before = this.store.get().sections.length;
    await this.js(`document.getElementById('btn-new-section').click()`);
    await this.waitFor('new section saved', () => this.store.get().sections.length === before + 1, 5_000);
    await this.waitForJs(
      'new section name in edit mode, text selected',
      `(() => {
        const i = document.querySelector('#sections > .section:first-child .sec-name-input');
        return i && !i.hidden && document.activeElement === i && i.selectionStart === 0 && i.selectionEnd === i.value.length && i.value === 'Untitled';
      })()`,
      5_000,
    );
    await this.js(`(() => {
      const i = document.querySelector('#sections > .section:first-child .sec-name-input');
      i.value = ${JSON.stringify(name)};
      __ui.key(i, 'Enter');
    })()`);
    await this.waitFor(`section "${name}" named`, () => this.store.get().sections[0]?.name === name, 5_000);
  }
}

function sameList(a: readonly string[] | null | undefined, b: readonly string[]): boolean {
  return !!a && a.length === b.length && a.every((x, i) => x === b[i]);
}

async function uiPhase1(ctrl: Controller, ui: UiDriver, checks: string[]): Promise<void> {
  const win = ui.win;
  const icon = nativeImage.createFromPath(trayIconPath());
  if (!ctrl.tray || icon.isEmpty()) throw new Error(`tray icon missing: ${trayIconPath()}`);
  checks.push(`tray created with icon ${path.basename(trayIconPath())} (${icon.getSize().width}px)`);

  // v1 settings.json (symbols AAPL, SPY) migrated to one Watchlist section.
  const migrated = ui.store.get().sections;
  if (migrated.length !== 1 || migrated[0].name !== 'Watchlist' || migrated[0].range !== '1D' || !sameList(migrated[0].symbols, ['AAPL', 'SPY'])) {
    throw new Error(`v1 settings not migrated: ${JSON.stringify(migrated)}`);
  }
  await waitForReport(ctrl, (r) => fullyRendered(ctrl, r), 30_000);
  checks.push('v1 settings.json migrated: one "Watchlist" section (1D) with AAPL, SPY in order, rendered with live prices');

  // Keep updating in background: checkbox toggles, persists, and drives the unfocused footer.
  await ui.js(`document.getElementById('btn-settings').click()`);
  await ui.waitForJs('settings open', `!document.getElementById('settings').hidden`);
  await ui.waitForJs('data usage line', `/^Data this session: ≈?\\d+\\.\\d (KB|MB) \\(live \\d+\\.\\d · ranges \\d+\\.\\d\\)$/.test(document.getElementById('data-usage').textContent)`);
  ctrl.applyGate({ focused: false }); // what the window's 'blur' event does
  await ui.waitForJs('footer: paused', `document.getElementById('gate-state').textContent === ' · paused'`);
  const box = `document.getElementById('background-updates')`;
  await ui.js(`${box}.click()`);
  await ui.waitFor('backgroundUpdates saved on', () => ui.store.get().backgroundUpdates);
  await ui.waitForJs('footer: every 2m / 15m', `/^ · every (2m|15m)$/.test(document.getElementById('gate-state').textContent)`);
  const every = await ui.js<string>(`document.getElementById('gate-state').textContent`);
  ctrl.applyGate({ occluded: true });
  await ui.waitForJs('fully covered: paused despite the setting', `document.getElementById('gate-state').textContent === ' · paused'`);
  ctrl.applyGate({ occluded: false });
  await ui.js(`${box}.click()`);
  await ui.waitFor('backgroundUpdates saved off', () => !ui.store.get().backgroundUpdates);
  await ui.waitForJs('footer: paused again', `document.getElementById('gate-state').textContent === ' · paused'`);
  await ui.js(`${box}.click()`);
  await ui.waitFor('backgroundUpdates on again', () => ui.store.get().backgroundUpdates);
  ctrl.applyGate({ focused: true });
  await ui.waitForJs('footer: focused', `document.getElementById('gate-state').textContent === ''`);
  await ui.js(`document.getElementById('btn-settings').click()`);
  checks.push(`"Keep updating in background" toggles and saves; unfocused footer "· paused" <->"${every.trim()}"; covered window pauses`);

  // Folder icon: new section at the top, name in edit mode; Enter saves; Esc cancels creation.
  await ui.createSection('Tech');
  if (!sameList(ui.names(), ['Tech', 'Watchlist'])) throw new Error(`sections: ${ui.names().join(',')}`);
  await ui.waitForJs(
    'empty-section hint',
    `(() => { const e = __ui.sec('Tech').querySelector('.section-empty'); return !e.hidden && e.textContent === 'Click + to add a ticker'; })()`,
  );
  await ui.js(`document.getElementById('btn-new-section').click()`);
  await ui.waitFor('second new section', () => ui.store.get().sections.length === 3, 5_000);
  await ui.waitForJs('name input focused', `document.activeElement?.classList.contains('sec-name-input')`, 5_000);
  await ui.js(`__ui.key(document.activeElement, 'Escape')`);
  await ui.waitFor('Esc removed the new section', () => sameList(ui.names(), ['Tech', 'Watchlist']), 5_000);
  checks.push('folder icon creates a section at the top with its name selected for editing; Enter saves "Tech" (shows "Click + to add a ticker"); Esc cancels creation');

  // Rename by double-click.
  await ui.js(`__ui.sec('Watchlist').querySelector('.sec-name').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
  await ui.waitForJs('rename input', `document.activeElement?.classList.contains('sec-name-input')`, 5_000);
  await ui.js(`(() => { const i = document.activeElement; i.value = 'Main'; __ui.key(i, 'Enter'); })()`);
  await ui.waitFor('renamed to Main', () => sameList(ui.names(), ['Tech', 'Main']), 5_000);
  checks.push('double-click renames "Watchlist" to "Main"');

  // `+` add cell inserts at the top of the section.
  await ui.addVia('Tech', 'AAPL');
  await ui.waitFor('AAPL added to Tech', () => sameList(ui.section('Tech')?.symbols, ['AAPL']));
  await ui.waitForJs('add cell closed', `!__ui.sec('Tech').querySelector('.add-cell')`);
  await ui.addVia('Tech', 'msft');
  await ui.waitFor('MSFT added at the top', () => sameList(ui.section('Tech')?.symbols, ['MSFT', 'AAPL']));
  await ui.waitFor('rows rendered MSFT, AAPL', async () => sameList(await ui.domRows('Tech'), ['MSFT', 'AAPL']));
  checks.push('"+" opens an input as the first row; AAPL then MSFT added at the top of Tech (MSFT, AAPL)');

  // Invalid symbol: inline error in the cell; Esc removes it; blur with empty text removes it.
  await ui.addVia('Tech', 'NOTATICKER1');
  await ui.waitForJs(
    'inline "Symbol not found"',
    `(() => { const e = __ui.sec('Tech').querySelector('.add-cell .add-error'); return e && !e.hidden && e.textContent.includes('Symbol not found'); })()`,
  );
  if (ui.section('Tech')?.symbols.includes('NOTATICKER1')) throw new Error('invalid symbol was added');
  await ui.js(`__ui.key(__ui.sec('Tech').querySelector('.add-input'), 'Escape')`);
  await ui.waitForJs('Esc removed the cell', `!document.querySelector('.add-cell')`);
  await ui.js(`__ui.sec('Main').querySelector('.sec-add').click()`);
  await ui.waitForJs('cell open in Main', `!!__ui.sec('Main').querySelector('.add-cell')`);
  // The test window never has OS focus, so Chromium fires no blur event on its own: dispatch it.
  await ui.js(`__ui.sec('Main').querySelector('.add-input').dispatchEvent(new FocusEvent('blur'))`);
  await ui.waitForJs('blur with empty text removed the cell', `!document.querySelector('.add-cell')`);
  checks.push('NOTATICKER1 shows "⚠ Symbol not found" inline and is not added; Esc and empty blur remove the cell');

  // Range switch: tag and data change for that section only.
  await ui.js(`__ui.sec('Tech').querySelector('.range-btn[data-range="5D"]').click()`);
  await ui.waitFor('Tech range 5D saved', () => ui.section('Tech')?.range === '5D');
  await waitForReport(ctrl, (r) => fullyRendered(ctrl, r), 30_000);
  const pressed = await ui.js<boolean>(`__ui.sec('Tech').querySelector('.range-btn[data-range="5D"]').getAttribute('aria-pressed') === 'true'`);
  if (!pressed) throw new Error('selected range button not marked');
  const st = ctrl.state();
  const techAapl = st.sections.find((s) => s.name === 'Tech')?.rows.find((r) => r.symbol === 'AAPL');
  const mainAapl = st.sections.find((s) => s.name === 'Main')?.rows.find((r) => r.symbol === 'AAPL');
  if (!techAapl || !mainAapl || techAapl.baseline === null || techAapl.baseline === mainAapl.baseline) {
    throw new Error(`5D data not applied: ${JSON.stringify({ tech: techAapl?.baseline, main: mainAapl?.baseline })}`);
  }
  if (mainAapl.range !== '1D') throw new Error('other section changed range');
  checks.push(`range 5D on Tech: tags "· 5D", baseline ${techAapl.baseline} vs 1D ${mainAapl.baseline}; Main stays 1D`);

  // Drag a row between sections (SPY: Main -> top of Tech), then a duplicate drop.
  const lineShown = await ui.js<boolean>(`__ui.drag(__ui.row('Main', 'SPY'), __ui.row('Tech', 'MSFT'), 0.2)`);
  if (!lineShown) throw new Error('insertion line not shown during row drag');
  await ui.waitFor('SPY moved to Tech', () => sameList(ui.section('Tech')?.symbols, ['SPY', 'MSFT', 'AAPL']) && sameList(ui.section('Main')?.symbols, ['AAPL']));
  await ui.waitFor('rows rendered', async () => sameList(await ui.domRows('Tech'), ['SPY', 'MSFT', 'AAPL']));
  await ui.js(`__ui.drag(__ui.row('Main', 'AAPL'), __ui.row('Tech', 'SPY'), 0.2)`);
  await ui.waitForJs('duplicate drop flashes the existing row', `__ui.row('Tech', 'AAPL').classList.contains('flash')`, 3_000);
  if (!sameList(ui.section('Main')?.symbols, ['AAPL']) || ui.section('Tech')?.symbols.length !== 3) throw new Error('duplicate drop changed sections');
  checks.push('drag SPY from Main to the top of Tech (insertion line shown); dropping AAPL onto Tech (has it) is cancelled and flashes');

  // Drag-reorder sections by the header.
  const secLine = await ui.js<boolean>(`__ui.drag(__ui.sec('Main').querySelector('.section-header'), __ui.sec('Tech').querySelector('.section-header'), 0.3)`);
  if (!secLine) throw new Error('insertion line not shown during section drag');
  await ui.waitFor('sections reordered', () => sameList(ui.names(), ['Main', 'Tech']));
  checks.push('drag Main header above Tech: section order Main, Tech saved');

  // Collapse / expand.
  await ui.js(`__ui.sec('Main').querySelector('.sec-toggle').click()`);
  await ui.waitFor('Main collapsed saved', () => ui.section('Main')?.collapsed === true);
  await ui.waitForJs('Main rows hidden', `__ui.sec('Main').classList.contains('collapsed') && getComputedStyle(__ui.sec('Main').querySelector('ul.rows')).display === 'none'`);
  await ui.js(`__ui.sec('Main').querySelector('.sec-toggle').click()`);
  await ui.waitFor('Main expanded saved', () => ui.section('Main')?.collapsed === false);
  await ui.waitFor('Main rows back', async () => sameList(await ui.domRows('Main'), ['AAPL']));
  checks.push('collapse and expand Main: saved, rows hidden and shown');

  // Delete a non-empty section via the inline confirm (Cancel first, then Delete).
  await ui.createSection('Temp');
  await ui.addVia('Temp', 'BTC-USD');
  await ui.waitFor('BTC-USD in Temp', () => sameList(ui.section('Temp')?.symbols, ['BTC-USD']));
  await ui.mouse(`__ui.sec('Temp').querySelector('.sec-name')`, false);
  await ui.waitForJs('section × visible on hover', `getComputedStyle(__ui.sec('Temp').querySelector('.sec-remove')).visibility === 'visible'`, 5_000);
  await ui.mouse(`__ui.sec('Temp').querySelector('.sec-remove')`, true);
  await ui.waitForJs(
    'inline confirm',
    `__ui.sec('Temp').classList.contains('confirming') && __ui.sec('Temp').querySelector('.sec-confirm-text').textContent === 'Delete "Temp" and its 1 ticker?'`,
    5_000,
  );
  await ui.js(`__ui.sec('Temp').querySelector('.sec-confirm-cancel').click()`);
  await ui.waitForJs('confirm cancelled', `!__ui.sec('Temp').classList.contains('confirming')`);
  if (!ui.section('Temp')) throw new Error('Cancel deleted the section');
  await ui.js(`__ui.sec('Temp').querySelector('.sec-remove').click()`);
  await ui.js(`__ui.sec('Temp').querySelector('.sec-confirm-delete').click()`);
  await ui.waitFor('Temp deleted', () => sameList(ui.names(), ['Main', 'Tech']));
  checks.push('hover shows the section ×; "Delete "Temp" and its 1 ticker?" Cancel keeps it, Delete removes it');

  // Hover × on a row removes it from that section only.
  await ui.mouse(`__ui.row('Tech', 'AAPL')`, false);
  await ui.waitForJs('row × visible on hover', `getComputedStyle(__ui.row('Tech', 'AAPL').querySelector('.row-remove')).visibility === 'visible'`, 5_000);
  await ui.mouse(`__ui.row('Tech', 'AAPL').querySelector('.row-remove')`, true);
  await ui.waitFor('AAPL removed from Tech only', () => sameList(ui.section('Tech')?.symbols, ['SPY', 'MSFT']) && sameList(ui.section('Main')?.symbols, ['AAPL']));
  checks.push('row × removes AAPL from Tech only (still in Main)');

  // Compact mode: range dropdown in the section header.
  await ui.js(`document.getElementById('btn-compact').click()`);
  await ui.waitFor('compact saved', () => ui.store.get().compact);
  await ui.waitFor('window 220 px wide', () => win.getContentSize()[0] === COMPACT_WIDTH);
  await ui.waitForJs('compact header dropdown', `getComputedStyle(__ui.sec('Tech').querySelector('.sec-range-select')).display !== 'none' && getComputedStyle(__ui.sec('Tech').querySelector('.sec-ranges')).display === 'none'`);
  await ui.js(`(() => { const s = __ui.sec('Tech').querySelector('.sec-range-select'); s.value = '1Y'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await ui.waitFor('Tech range 1Y via dropdown', () => ui.section('Tech')?.range === '1Y');
  checks.push('compact: saved, 220 px, header shows the range dropdown; choosing 1Y saves it');

  // Opacity slider.
  await ui.js(`document.getElementById('btn-settings').click()`);
  await ui.waitForJs('settings open', `!document.getElementById('settings').hidden`);
  await ui.js(`(() => {
    const s = document.getElementById('opacity');
    s.value = '70';
    s.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await ui.waitFor('opacity saved', () => Math.abs(ui.store.get().opacity - 0.7) < 1e-9);
  await ui.waitFor('opacity applied', () => Math.abs(win.getOpacity() - 0.7) < 0.01);
  await ui.js(`document.getElementById('btn-settings').click()`);
  checks.push('opacity slider 70 %: saved and applied');

  // Leave Tech collapsed for the restart check.
  await ui.js(`__ui.sec('Tech').querySelector('.sec-toggle').click()`);
  await ui.waitFor('Tech collapsed', () => ui.section('Tech')?.collapsed === true);

  // Window position.
  const wa = screen.getPrimaryDisplay().workArea;
  const target = { x: wa.x + 150, y: wa.y + 160 };
  win.setPosition(target.x, target.y);
  await ui.waitFor('position saved', () => {
    const b = ui.store.get().bounds;
    return !!b && b.x === target.x && b.y === target.y;
  });
  checks.push(`window position saved (${target.x}, ${target.y})`);

  // Close button hides (does not quit); tray action brings it back.
  await ui.js(`document.getElementById('btn-close').click()`);
  await ui.waitFor('hidden by × button', () => !win.isVisible());
  ctrl.toggleWindow(); // the tray icon's left-click handler
  await ui.waitFor('shown by tray toggle', () => win.isVisible());
  win.close(); // OS close request
  await delay(200);
  if (win.isDestroyed() || win.isVisible()) throw new Error('window close did not hide to tray');
  ctrl.toggleWindow();
  await ui.waitFor('shown again', () => win.isVisible());
  checks.push('× and window close hide (app keeps running); tray toggle shows it again');

  ui.store.flush();
}

async function uiPhase2(ctrl: Controller, ui: UiDriver, checks: string[]): Promise<void> {
  const win = ui.win;
  const s = ui.store.get();
  const want = [
    { name: 'Main', range: '1D', collapsed: false, symbols: ['AAPL'] },
    { name: 'Tech', range: '1Y', collapsed: true, symbols: ['SPY', 'MSFT'] },
  ];
  const got = s.sections.map(({ name, range, collapsed, symbols }) => ({ name, range, collapsed, symbols }));
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`sections not restored: ${JSON.stringify(got)}`);
  const file = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'settings.json'), 'utf8')) as { version?: unknown };
  if (file.version !== 2) throw new Error(`settings.json version ${String(file.version)}`);
  await ui.waitFor('sections rendered in order', async () => sameList(await ui.js<string[]>(`__ui.names()`), ['Main', 'Tech']));
  await ui.waitForJs('Tech rendered collapsed', `__ui.sec('Tech').classList.contains('collapsed')`);
  checks.push('restored: Main (1D: AAPL), Tech (1Y, collapsed: SPY, MSFT); settings.json is version 2');
  if (!s.backgroundUpdates) throw new Error('backgroundUpdates not restored');
  checks.push('"Keep updating in background" restored on');
  if (!s.compact) throw new Error('compact not restored');
  await ui.waitForJs('compact class', `document.body.classList.contains('compact')`);
  await ui.waitFor('compact width', () => win.getContentSize()[0] === COMPACT_WIDTH);
  checks.push('compact mode restored');
  if (Math.abs(win.getOpacity() - 0.7) > 0.01) throw new Error(`opacity not restored: ${win.getOpacity()}`);
  checks.push('opacity 70 % restored');
  const [x, y] = win.getPosition();
  const b = s.bounds;
  if (!b || b.x !== x || b.y !== y) throw new Error(`position not restored: ${x},${y} vs ${JSON.stringify(b)}`);
  checks.push(`window position restored (${x}, ${y})`);

  // Deleting the last sections leaves the empty state.
  for (const sec of ui.store.get().sections) ctrl.deleteSection(sec.id);
  await ui.waitForJs(
    'no-sections hint',
    `(() => { const h = document.getElementById('no-sections'); return !h.hidden && h.textContent.trim() === 'Click  to create a section' && !!h.querySelector('svg.folder-icon'); })()`,
  );
  checks.push('deleting every section shows "Click [folder icon] to create a section"');

  // Regression: renderer IPC that arrives after the window is destroyed (e.g.
  // during shutdown) must be ignored. It used to throw inside the ipcMain
  // listener, which Electron reports with a blocking error dialog.
  const deadSender = win.webContents;
  win.destroy();
  await ui.waitFor('window reference cleared', () => ctrl.win === null, 2_000);
  const late: [string, unknown][] = [
    [IPC.resizeToContent, 300],
    [IPC.reportRendered, { rows: 0, sections: [] }],
    [IPC.reportVisibility, true],
    [IPC.hide, undefined],
    [IPC.openUpdatePage, undefined],
  ];
  for (const [channel, arg] of late) ipcMain.emit(channel, { sender: deadSender }, arg);
  ctrl.broadcast();
  ctrl.resizeToContent(300);
  ctrl.toggleWindow();
  ctrl.hideWindow();
  ctrl.applyGate({ focused: false });
  checks.push('late IPC and window calls after the window is destroyed are ignored (no crash)');
}

export async function runUiCheck(ctrl: Controller, phase: 1 | 2): Promise<void> {
  const checks: string[] = [];
  const timer = setTimeout(() => {
    out(`SMOKE-UI FAIL phase ${phase}: overall timeout; passed so far: ${JSON.stringify(checks)}`, 1);
  }, UI_TIMEOUT_MS);
  try {
    const win = ctrl.win;
    if (!win) throw new Error('no window');
    const ui = new UiDriver(ctrl, win);
    await ui.waitForJs('renderer ready', `document.body.dataset.ready === '1'`);
    await ui.js(PAGE_HELPERS);
    if (phase === 1) await uiPhase1(ctrl, ui, checks);
    else await uiPhase2(ctrl, ui, checks);
    clearTimeout(timer);
    out(`SMOKE-UI PHASE${phase} OK ${JSON.stringify(checks)}`, 0);
  } catch (e) {
    clearTimeout(timer);
    out(`SMOKE-UI FAIL phase ${phase}: ${e instanceof Error ? e.message : String(e)}; passed: ${JSON.stringify(checks)}`, 1);
  }
}
