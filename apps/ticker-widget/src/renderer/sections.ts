import { RANGE_KEYS, isRangeKey } from '../shared/ranges';
import type { RangeKey, RenderedSection, SectionView } from '../shared/types';
import type { AddCell } from './addcell';
import { el, setText } from './dom';
import { RowList } from './rows';

export interface SectionActions {
  rename(id: string, name: string): void;
  /** Esc while naming a just-created section: undo its creation. */
  cancelCreate(id: string): void;
  setRange(id: string, range: RangeKey): void;
  setCollapsed(id: string, collapsed: boolean): void;
  remove(id: string): void;
  removeSymbol(id: string, symbol: string): void;
  /** Layout changed (height must be re-measured). */
  onLayout(): void;
}

interface SectionDom {
  root: HTMLDivElement;
  header: HTMLDivElement;
  toggle: HTMLButtonElement;
  name: HTMLSpanElement;
  nameInput: HTMLInputElement;
  select: HTMLSelectElement;
  rangeButtons: Map<RangeKey, HTMLButtonElement>;
  confirmText: HTMLSpanElement;
  slot: HTMLDivElement;
  rows: RowList;
  empty: HTMLParagraphElement;
  view: SectionView;
  symbolCount: number;
  /** Name editing: 'new' for a section that was just created (Esc deletes it). */
  editing: 'rename' | 'new' | null;
}

/** Keyed section rendering; headers, rows and open editors survive state pushes. */
export class SectionList {
  private readonly doms = new Map<string, SectionDom>();
  private pendingNewName: string | null = null;

  constructor(
    private readonly container: HTMLElement,
    private readonly addCell: AddCell,
    private readonly actions: SectionActions,
  ) {}

  /** `counts`: number of tickers per section id (collapsed sections carry no rows). */
  render(views: readonly SectionView[], counts: ReadonlyMap<string, number>): void {
    const keep = new Set(views.map((v) => v.id));
    for (const [id, d] of this.doms) {
      if (keep.has(id)) continue;
      if (this.addCell.openSection === id) this.addCell.close();
      d.root.remove();
      this.doms.delete(id);
    }
    views.forEach((view, i) => {
      let d = this.doms.get(view.id);
      if (!d) {
        d = this.create(view);
        this.doms.set(view.id, d);
      }
      d.view = view;
      d.symbolCount = counts.get(view.id) ?? view.rows.length;
      this.update(d);
      if (this.container.children[i] !== d.root) this.container.insertBefore(d.root, this.container.children[i] ?? null);
    });
    if (this.pendingNewName && this.doms.has(this.pendingNewName)) {
      const id = this.pendingNewName;
      this.pendingNewName = null;
      this.startEdit(id, 'new');
    }
  }

  ids(): string[] {
    return [...this.container.querySelectorAll<HTMLElement>(':scope > .section')].map((s) => s.dataset.id ?? '');
  }

  hasSymbol(id: string, symbol: string): boolean {
    const d = this.doms.get(id);
    return !!d && (d.view.rows.some((r) => r.symbol === symbol) || d.rows.row(symbol) !== null);
  }

  flash(id: string, symbol: string): void {
    this.doms.get(id)?.rows.flash(symbol);
  }

  slot(id: string): HTMLDivElement | null {
    return this.doms.get(id)?.slot ?? null;
  }

  /** Put a section's name into edit mode with the text selected (now or once it renders). */
  editNewSection(id: string): void {
    if (this.doms.has(id)) this.startEdit(id, 'new');
    else this.pendingNewName = id;
  }

  totalRows(): number {
    let n = 0;
    for (const d of this.doms.values()) n += d.rows.size;
    return n;
  }

  report(): RenderedSection[] {
    return this.ids().map((id) => {
      const d = this.doms.get(id)!;
      const symbols = [...d.rows.list.querySelectorAll<HTMLElement>('.row')].map((r) => r.dataset.symbol ?? '');
      return { id, name: d.view.name, range: d.view.range, collapsed: d.view.collapsed, symbols, ...d.rows.displayed() };
    });
  }

  private create(view: SectionView): SectionDom {
    const root = el('div', 'section');
    root.dataset.id = view.id;

    const header = el('div', 'section-header');
    header.draggable = true;

    const toggle = el('button', 'sec-toggle');
    toggle.type = 'button';
    const name = el('span', 'sec-name');
    name.title = 'Double-click to rename';
    const nameInput = el('input', 'sec-name-input');
    nameInput.type = 'text';
    nameInput.maxLength = 30;
    nameInput.spellcheck = false;
    nameInput.autocomplete = 'off';
    nameInput.setAttribute('aria-label', 'Section name');
    nameInput.hidden = true;

    // Compact mode: "· 1M ▾" native select.
    const compactRange = el('span', 'sec-compact-range');
    const select = el('select', 'sec-range-select');
    select.setAttribute('aria-label', 'Time range');
    for (const r of RANGE_KEYS) {
      const o = el('option', undefined, r);
      o.value = r;
      select.append(o);
    }
    compactRange.append(el('span', 'sec-dot', '·'), select);

    const add = el('button', 'sec-add', '+');
    add.type = 'button';
    add.title = 'Add ticker';
    add.setAttribute('aria-label', 'Add ticker');

    // Full mode: segmented control. Selected = filled background + bold (not color alone).
    const ranges = el('span', 'sec-ranges');
    ranges.setAttribute('role', 'group');
    ranges.setAttribute('aria-label', 'Time range');
    const rangeButtons = new Map<RangeKey, HTMLButtonElement>();
    for (const r of RANGE_KEYS) {
      const b = el('button', 'range-btn', r);
      b.type = 'button';
      b.dataset.range = r;
      b.title = `Show ${r} change`;
      rangeButtons.set(r, b);
      ranges.append(b);
    }

    const remove = el('button', 'sec-remove', '×');
    remove.type = 'button';
    remove.title = 'Delete section';
    remove.setAttribute('aria-label', 'Delete section');

    const confirm = el('span', 'sec-confirm');
    const confirmText = el('span', 'sec-confirm-text');
    const del = el('button', 'text-btn sec-confirm-delete', 'Delete');
    del.type = 'button';
    const cancel = el('button', 'text-btn sec-confirm-cancel', 'Cancel');
    cancel.type = 'button';
    confirm.append(confirmText, del, cancel);

    header.append(toggle, name, nameInput, compactRange, add, ranges, remove, confirm);
    for (const b of header.querySelectorAll('button, select, input')) (b as HTMLElement).draggable = false;

    const slot = el('div', 'add-slot');
    const list = el('ul', 'rows');
    const empty = el('p', 'section-empty muted', 'Click + to add a ticker');
    root.append(header, slot, list, empty);

    const d: SectionDom = {
      root, header, toggle, name, nameInput, select, rangeButtons, confirmText, slot,
      rows: new RowList(list, { onRemove: (s) => this.actions.removeSymbol(d.view.id, s) }),
      empty, view, symbolCount: 0, editing: null,
    };

    toggle.addEventListener('click', () => this.actions.setCollapsed(d.view.id, !d.view.collapsed));
    name.addEventListener('dblclick', () => this.startEdit(d.view.id, 'rename'));
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.finishEdit(d, true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.finishEdit(d, false);
      }
    });
    nameInput.addEventListener('blur', () => this.finishEdit(d, true));
    add.addEventListener('click', () => {
      if (d.view.collapsed) this.actions.setCollapsed(d.view.id, false);
      this.addCell.open(d.view.id, slot);
    });
    for (const [r, b] of rangeButtons) {
      b.addEventListener('click', () => {
        if (r !== d.view.range) this.actions.setRange(d.view.id, r);
      });
    }
    select.addEventListener('change', () => {
      if (isRangeKey(select.value) && select.value !== d.view.range) this.actions.setRange(d.view.id, select.value);
    });
    remove.addEventListener('click', () => {
      if (d.symbolCount === 0) {
        this.actions.remove(d.view.id);
        return;
      }
      const n = d.symbolCount;
      setText(confirmText, `Delete "${d.view.name}" and its ${n} ${n === 1 ? 'ticker' : 'tickers'}?`);
      root.classList.add('confirming');
      header.draggable = false;
      this.actions.onLayout();
    });
    cancel.addEventListener('click', () => this.endConfirm(d));
    del.addEventListener('click', () => {
      this.endConfirm(d);
      this.actions.remove(d.view.id);
    });
    return d;
  }

  private update(d: SectionDom): void {
    const v = d.view;
    d.root.classList.toggle('collapsed', v.collapsed);
    setText(d.toggle, v.collapsed ? '▸' : '▾');
    d.toggle.title = v.collapsed ? 'Expand section' : 'Collapse section';
    d.toggle.setAttribute('aria-expanded', String(!v.collapsed));
    setText(d.name, v.name);
    if (d.select.value !== v.range) d.select.value = v.range;
    for (const [r, b] of d.rangeButtons) b.setAttribute('aria-pressed', String(r === v.range));
    d.rows.render(v.rows);
    d.empty.hidden = v.collapsed || d.symbolCount > 0;
  }

  private startEdit(id: string, mode: 'rename' | 'new'): void {
    const d = this.doms.get(id);
    if (!d || d.editing) return;
    d.editing = mode;
    d.header.draggable = false;
    d.nameInput.value = d.view.name;
    d.name.hidden = true;
    d.nameInput.hidden = false;
    d.nameInput.focus();
    d.nameInput.select();
    d.root.scrollIntoView({ block: 'nearest' });
  }

  /** Enter or blur saves (empty reverts to the previous name); Esc cancels (and undoes a new section). */
  private finishEdit(d: SectionDom, save: boolean): void {
    const mode = d.editing;
    if (!mode) return;
    d.editing = null;
    const value = d.nameInput.value;
    d.nameInput.hidden = true;
    d.name.hidden = false;
    d.header.draggable = !d.root.classList.contains('confirming');
    if (save) {
      if (value.trim() && value.trim() !== d.view.name) {
        setText(d.name, value.trim().slice(0, 30)); // optimistic
        this.actions.rename(d.view.id, value);
      }
    } else if (mode === 'new') {
      this.actions.cancelCreate(d.view.id);
    }
  }

  private endConfirm(d: SectionDom): void {
    d.root.classList.remove('confirming');
    d.header.draggable = d.editing === null;
    this.actions.onLayout();
  }
}
