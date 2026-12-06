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
import { trayIconPath } from './tray';

const SMOKE_TIMEOUT_MS = 30_000;
const SCREENSHOT_TIMEOUT_MS = 45_000;
const UI_TIMEOUT_MS = 60_000;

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

function allPricesNumeric(r: RenderReport, expectedRows: number): boolean {
  const values = Object.values(r.prices);
  return r.rows === expectedRows && values.length === expectedRows && values.every((v) => Number.isFinite(v));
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

function pollErrors(ctrl: Controller): string {
  const errs = ctrl.poller.snapshot().errors;
  return errs.length ? ` errors=${JSON.stringify(errs)}` : '';
}

export async function runSmoke(ctrl: Controller): Promise<void> {
  const expected = ctrl.store.get().symbols.length;
  try {
    const report = await waitForReport(ctrl, (r) => allPricesNumeric(r, expected), SMOKE_TIMEOUT_MS);
    const summary = { rows: report.rows, status: ctrl.poller.snapshot().status, AAPL: report.prices.AAPL };
    out(`SMOKE OK ${JSON.stringify(summary)}`, 0);
  } catch (e) {
    out(`SMOKE FAIL ${e instanceof Error ? e.message : String(e)}${pollErrors(ctrl)}`, 1);
  }
}

export async function runScreenshot(ctrl: Controller, file: string): Promise<void> {
  const expected = ctrl.store.get().symbols.length;
  try {
    await waitForReport(ctrl, (r) => allPricesNumeric(r, expected), SCREENSHOT_TIMEOUT_MS);
    await delay(800); // let the window settle at its fitted height
    const win = ctrl.win;
    if (!win) throw new Error('no window');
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

class UiDriver {
  constructor(
    private readonly ctrl: Controller,
    private readonly win: BrowserWindow,
  ) {}

  js<T>(code: string): Promise<T> {
    return this.win.webContents.executeJavaScript(code) as Promise<T>;
  }

  async waitFor(what: string, check: () => boolean | Promise<boolean>, ms = 20_000): Promise<void> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await check()) return;
      await delay(100);
    }
    throw new Error(`timed out waiting for: ${what}`);
  }

  waitForJs(what: string, code: string, ms?: number): Promise<void> {
    return this.waitFor(what, () => this.js<boolean>(`!!(${code})`), ms);
  }

  order(): Promise<string[]> {
    return this.js<string[]>(`[...document.querySelectorAll('#list .row')].map((r) => r.dataset.symbol)`);
  }

  async add(symbol: string): Promise<void> {
    await this.waitForJs('add input enabled', `!document.getElementById('add-input').disabled`);
    await this.js(`(() => {
      const i = document.getElementById('add-input');
      i.value = ${JSON.stringify(symbol)};
      i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    })()`);
    await delay(50);
  }

  async rect(selector: string): Promise<{ x: number; y: number; w: number; h: number }> {
    return this.js(`(() => {
      const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    })()`);
  }

  get store() {
    return this.ctrl.store;
  }
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

async function uiPhase1(ctrl: Controller, ui: UiDriver, win: BrowserWindow, checks: string[]): Promise<void> {
  await ui.waitForJs('app rendered', `document.body.dataset.ready === '1'`);

  const icon = nativeImage.createFromPath(trayIconPath());
  if (!ctrl.tray || icon.isEmpty()) throw new Error(`tray icon missing: ${trayIconPath()}`);
  checks.push(`tray created with icon ${path.basename(trayIconPath())} (${icon.getSize().width}px)`);

  // Empty state hint.
  await ui.waitForJs(
    'empty-state hint',
    `(() => { const h = document.getElementById('empty-hint');
      return !h.hidden && h.textContent.includes('Add a ticker like AAPL, SPY or BTC-USD'); })()`,
  );
  checks.push('empty-state hint shown');

  // Add AAPL: full row with sparkline and range bar.
  await ui.add('AAPL');
  await ui.waitForJs(
    'AAPL full row with sparkline and range bar',
    `(() => {
      const row = document.querySelector('#list .row[data-symbol="AAPL"]');
      if (!row) return false;
      const d = row.querySelector('.spark path.line')?.getAttribute('d') ?? '';
      const range = row.querySelector('.range');
      const price = row.querySelector('.price-value')?.textContent ?? '';
      return d.split('L').length > 2 && range && !range.hidden && range.getBoundingClientRect().width > 0 &&
        Number.isFinite(parseFloat(price.replace(/,/g, '')));
    })()`,
  );
  checks.push('AAPL row: price, sparkline path, day-range bar');
  if (!ui.store.get().symbols.includes('AAPL')) throw new Error('AAPL not persisted');
  if (ui.store.get().symbols.length !== 1) throw new Error('unexpected symbols');

  // Invalid symbol.
  await ui.add('NOTATICKER1');
  await ui.waitForJs(
    '"Symbol not found" message',
    `(() => { const e = document.getElementById('add-error');
      return !e.hidden && e.textContent.includes('Symbol not found'); })()`,
  );
  if (ui.store.get().symbols.includes('NOTATICKER1')) throw new Error('invalid symbol was added');
  checks.push('NOTATICKER1 shows "Symbol not found" and is not added');

  // Duplicate is rejected and the existing row flashes.
  await ui.add('aapl');
  await ui.waitForJs('duplicate flash', `document.querySelector('#list .row[data-symbol="AAPL"]').classList.contains('flash')`);
  if (ui.store.get().symbols.length !== 1) throw new Error('duplicate was added');
  checks.push('duplicate "aapl" rejected, existing row flashed');

  await ui.add('SPY');
  await ui.waitFor('SPY added', () => ui.store.get().symbols.includes('SPY'));
  await ui.add('BTC-USD');
  await ui.waitFor('BTC-USD added', () => ui.store.get().symbols.includes('BTC-USD'));
  await ui.waitFor('3 rows', async () => sameList(await ui.order(), ['AAPL', 'SPY', 'BTC-USD']));

  // Drag BTC-USD above AAPL using real HTML5 drag events.
  const lineShown = await ui.js<boolean>(`(() => {
    const rows = [...document.querySelectorAll('#list .row')];
    const src = rows.find((r) => r.dataset.symbol === 'BTC-USD');
    const dst = rows.find((r) => r.dataset.symbol === 'AAPL');
    const dt = new DataTransfer();
    const r = dst.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + 3 };
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    dst.dispatchEvent(new DragEvent('dragenter', at));
    dst.dispatchEvent(new DragEvent('dragover', at));
    const line = document.getElementById('insert-line');
    const shown = !line.hidden;
    dst.dispatchEvent(new DragEvent('drop', at));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    return shown;
  })()`);
  if (!lineShown) throw new Error('insertion line not shown during drag');
  await ui.waitFor('reorder persisted', () => sameList(ui.store.get().symbols, ['BTC-USD', 'AAPL', 'SPY']));
  await ui.waitFor('reorder rendered', async () => sameList(await ui.order(), ['BTC-USD', 'AAPL', 'SPY']));
  checks.push('drag BTC-USD above AAPL: insertion line shown, order saved');

  // Hover SPY row with a real mouse move: the × becomes visible; click it.
  const row = await ui.rect('#list .row[data-symbol="SPY"]');
  win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(row.x + 40), y: Math.round(row.y + row.h / 2) });
  await ui.waitForJs(
    'remove × visible on hover',
    `getComputedStyle(document.querySelector('#list .row[data-symbol="SPY"] .row-remove')).visibility === 'visible'`,
    5_000,
  );
  const hiddenElsewhere = await ui.js<boolean>(
    `getComputedStyle(document.querySelector('#list .row[data-symbol="AAPL"] .row-remove')).visibility === 'hidden'`,
  );
  if (!hiddenElsewhere) throw new Error('× visible on a row that is not hovered');
  const btn = await ui.rect('#list .row[data-symbol="SPY"] .row-remove');
  const bx = Math.round(btn.x + btn.w / 2);
  const by = Math.round(btn.y + btn.h / 2);
  win.webContents.sendInputEvent({ type: 'mouseMove', x: bx, y: by });
  win.webContents.sendInputEvent({ type: 'mouseDown', x: bx, y: by, button: 'left', clickCount: 1 });
  win.webContents.sendInputEvent({ type: 'mouseUp', x: bx, y: by, button: 'left', clickCount: 1 });
  await ui.waitFor('SPY removed', () => sameList(ui.store.get().symbols, ['BTC-USD', 'AAPL']));
  await ui.waitFor('SPY row gone', async () => sameList(await ui.order(), ['BTC-USD', 'AAPL']));
  checks.push('hover shows × only on hovered row; clicking it removes SPY');

  // Compact toggle.
  await ui.js(`document.getElementById('btn-compact').click()`);
  await ui.waitFor('compact saved', () => ui.store.get().compact);
  await ui.waitFor('window 220 px wide', () => win.getContentSize()[0] === COMPACT_WIDTH);
  await ui.waitForJs('compact class', `document.body.classList.contains('compact')`);
  checks.push('compact toggle: saved, window 220 px');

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

async function uiPhase2(ctrl: Controller, ui: UiDriver, win: BrowserWindow, checks: string[]): Promise<void> {
  const s = ui.store.get();
  if (!sameList(s.symbols, ['BTC-USD', 'AAPL'])) throw new Error(`symbols not restored: ${s.symbols.join(',')}`);
  await ui.waitFor('rows restored in order', async () => sameList(await ui.order(), ['BTC-USD', 'AAPL']));
  checks.push('order restored after restart: BTC-USD, AAPL');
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

  // Regression: renderer IPC that arrives after the window is destroyed (e.g.
  // during shutdown) must be ignored. It used to throw inside the ipcMain
  // listener, which Electron reports with a blocking error dialog.
  const deadSender = win.webContents;
  win.destroy();
  await ui.waitFor('window reference cleared', () => ctrl.win === null, 2_000);
  const late: [string, unknown][] = [
    [IPC.resizeToContent, 300],
    [IPC.reportRendered, { rows: 0, prices: {} }],
    [IPC.hide, undefined],
    [IPC.openUpdatePage, undefined],
  ];
  for (const [channel, arg] of late) ipcMain.emit(channel, { sender: deadSender }, arg);
  ctrl.broadcast();
  ctrl.resizeToContent(300);
  ctrl.toggleWindow();
  ctrl.hideWindow();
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
    if (phase === 1) await uiPhase1(ctrl, ui, win, checks);
    else await uiPhase2(ctrl, ui, win, checks);
    clearTimeout(timer);
    out(`SMOKE-UI PHASE${phase} OK ${JSON.stringify(checks)}`, 0);
  } catch (e) {
    clearTimeout(timer);
    out(`SMOKE-UI FAIL phase ${phase}: ${e instanceof Error ? e.message : String(e)}; passed: ${JSON.stringify(checks)}`, 1);
  }
}
