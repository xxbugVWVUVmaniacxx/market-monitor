import { normalizeSymbol } from '../shared/symbols';
import type { AddSymbolResult } from '../shared/types';
import { el } from './dom';

const ERROR_MS = 3000;

export interface AddCellHost {
  /** Does the section already hold `symbol`? */
  has(sectionId: string, symbol: string): boolean;
  flash(sectionId: string, symbol: string): void;
  add(sectionId: string, symbol: string): Promise<AddSymbolResult>;
  /** The cell opened or closed (layout changed). */
  onChange(): void;
}

/**
 * The single inline "add ticker" cell: an input shown as the first row of a
 * section. Enter validates and adds at the top; Esc, or blur with empty text,
 * removes it. Only one is open across the widget.
 */
export class AddCell {
  private root: HTMLDivElement | null = null;
  private sectionId: string | null = null;
  private busy = false;
  private errorTimer: number | undefined;

  constructor(private readonly host: AddCellHost) {}

  get openSection(): string | null {
    return this.sectionId;
  }

  open(sectionId: string, slot: HTMLElement): void {
    this.close();
    const root = el('div', 'add-cell');
    const input = el('input', 'add-input');
    input.type = 'text';
    input.placeholder = 'Add symbol…';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.maxLength = 24;
    input.setAttribute('aria-label', 'Add ticker');
    const spinner = el('span', 'spinner');
    spinner.hidden = true;
    spinner.setAttribute('aria-label', 'Checking symbol');
    const error = el('p', 'add-error');
    error.setAttribute('role', 'alert');
    error.hidden = true;
    root.append(input, spinner, error);

    const showError = (text: string) => {
      error.textContent = `⚠ ${text}`;
      error.hidden = false;
      this.host.onChange();
      window.clearTimeout(this.errorTimer);
      this.errorTimer = window.setTimeout(() => {
        error.hidden = true;
        this.host.onChange();
      }, ERROR_MS);
    };

    const submit = async () => {
      const raw = input.value.trim().toUpperCase();
      if (!raw || this.busy) return;
      const symbol = normalizeSymbol(raw);
      if (!symbol) {
        showError('Symbol not found');
        return;
      }
      if (this.host.has(sectionId, symbol)) {
        this.close();
        this.host.flash(sectionId, symbol);
        return;
      }
      error.hidden = true;
      this.busy = true;
      input.disabled = true;
      spinner.hidden = false;
      let res: AddSymbolResult;
      try {
        res = await this.host.add(sectionId, symbol);
      } catch {
        res = { ok: false, symbol, error: 'network' };
      }
      this.busy = false;
      if (this.root !== root) return; // closed meanwhile
      input.disabled = false;
      spinner.hidden = true;
      if (res.ok) {
        this.close();
        return;
      }
      input.focus();
      switch (res.error) {
        case 'duplicate':
          this.close();
          this.host.flash(sectionId, symbol);
          break;
        case 'not-found':
        case 'invalid':
          showError('Symbol not found');
          break;
        case 'network':
          showError("Couldn't reach data source");
          break;
        case 'limit':
          showError('Limit reached (50 per section, 100 in total)');
          break;
        case 'no-section':
          this.close();
          break;
      }
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void submit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });
    input.addEventListener('blur', () => {
      if (!this.busy && this.root === root && input.value.trim() === '') this.close();
    });

    this.root = root;
    this.sectionId = sectionId;
    slot.append(root);
    slot.closest('.section')?.classList.add('adding');
    this.host.onChange();
    input.focus();
    root.scrollIntoView({ block: 'nearest' });
  }

  close(): void {
    const root = this.root;
    if (!root) return;
    this.root = null;
    this.sectionId = null;
    this.busy = false;
    window.clearTimeout(this.errorTimer);
    root.closest('.section')?.classList.remove('adding');
    root.remove();
    this.host.onChange();
  }
}
