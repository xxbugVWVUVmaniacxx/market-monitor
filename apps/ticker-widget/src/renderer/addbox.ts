import { normalizeSymbol } from '../shared/symbols';
import type { AddSymbolResult } from '../shared/types';

const ERROR_MS = 3000;

export interface AddBoxOptions {
  input: HTMLInputElement;
  spinner: HTMLElement;
  error: HTMLElement;
  has(symbol: string): boolean;
  flash(symbol: string): void;
  add(input: string): Promise<AddSymbolResult>;
}

export function initAddBox(o: AddBoxOptions): void {
  let errorTimer: number | undefined;

  const showError = (text: string) => {
    o.error.textContent = `⚠ ${text}`;
    o.error.hidden = false;
    window.clearTimeout(errorTimer);
    errorTimer = window.setTimeout(() => {
      o.error.hidden = true;
    }, ERROR_MS);
  };

  const submit = async () => {
    const raw = o.input.value.trim().toUpperCase();
    if (!raw) return;
    const symbol = normalizeSymbol(raw);
    if (!symbol) {
      showError('Symbol not found');
      return;
    }
    if (o.has(symbol)) {
      o.input.value = '';
      o.flash(symbol);
      return;
    }
    o.error.hidden = true;
    o.input.disabled = true;
    o.spinner.hidden = false;
    let res: AddSymbolResult;
    try {
      res = await o.add(symbol);
    } catch {
      res = { ok: false, symbol, error: 'network' };
    }
    o.input.disabled = false;
    o.spinner.hidden = true;
    o.input.focus();
    if (res.ok) {
      o.input.value = '';
      return;
    }
    switch (res.error) {
      case 'duplicate':
        o.input.value = '';
        o.flash(symbol);
        break;
      case 'not-found':
      case 'invalid':
        showError('Symbol not found');
        break;
      case 'network':
        showError("Couldn't reach data source");
        break;
    }
  };

  o.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submit();
    }
  });
}
