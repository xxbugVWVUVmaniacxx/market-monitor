import { moveBefore } from '../shared/list';

type Drag = { kind: 'row'; symbol: string; from: string } | { kind: 'section'; id: string };

export interface DndOptions {
  /** `#sections`: holds `.section` elements, each with `.section-header` and `ul.rows`. */
  container: HTMLElement;
  /** Scrolling wrapper the insertion line is positioned in. */
  wrap: HTMLElement;
  line: HTMLElement;
  /** Current symbol order of a section (from state). */
  symbolsOf(sectionId: string): readonly string[];
  reorderSymbols(sectionId: string, next: string[]): void;
  moveSymbol(from: string, to: string, symbol: string, toIndex: number): void;
  /** Dropping onto a section that already holds the symbol: cancel and flash its row. */
  flash(sectionId: string, symbol: string): void;
  reorderSections(next: string[]): void;
}

interface Target {
  section: string;
  index: number;
  /** Viewport y of the insertion line. */
  y: number;
}

/**
 * Native HTML5 drag and drop with an insertion line: rows within and between
 * sections, and whole sections by their header.
 */
export function initDragAndDrop(o: DndOptions): void {
  let drag: Drag | null = null;
  let target: Target | null = null;

  const sections = () => [...o.container.querySelectorAll<HTMLElement>(':scope > .section')];
  const rowsOf = (sec: HTMLElement) => [...sec.querySelectorAll<HTMLElement>('ul.rows > .row')];

  const clear = () => {
    o.line.hidden = true;
    target = null;
    for (const r of o.container.querySelectorAll('.dragging')) r.classList.remove('dragging');
  };

  const showLine = (y: number) => {
    const wrapRect = o.wrap.getBoundingClientRect();
    o.line.style.top = `${y - wrapRect.top + o.wrap.scrollTop}px`;
    o.line.hidden = false;
  };

  /** The section under the pointer (nearest one above/below if between sections). */
  const sectionAt = (clientY: number): HTMLElement | null => {
    const all = sections();
    for (const s of all) {
      const r = s.getBoundingClientRect();
      if (clientY < r.bottom) return s;
    }
    return all.at(-1) ?? null;
  };

  const rowTarget = (clientY: number): Target | null => {
    const sec = sectionAt(clientY);
    const id = sec?.dataset.id;
    if (!sec || !id) return null;
    const header = sec.querySelector<HTMLElement>('.section-header');
    const rows = sec.classList.contains('collapsed') ? [] : rowsOf(sec);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return { section: id, index: i, y: r.top };
    }
    const y = rows.length ? rows[rows.length - 1].getBoundingClientRect().bottom : (header?.getBoundingClientRect().bottom ?? 0);
    return { section: id, index: rows.length, y };
  };

  const sectionTarget = (clientY: number): Target | null => {
    const all = sections();
    for (let i = 0; i < all.length; i++) {
      const r = all[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return { section: all[i].dataset.id ?? '', index: i, y: r.top };
    }
    const last = all.at(-1);
    return last ? { section: last.dataset.id ?? '', index: all.length, y: last.getBoundingClientRect().bottom } : null;
  };

  o.container.addEventListener('dragstart', (e) => {
    const el = e.target as Element | null;
    const row = el?.closest<HTMLElement>('.row');
    const header = el?.closest<HTMLElement>('.section-header');
    const sec = el?.closest<HTMLElement>('.section');
    if (row?.dataset.symbol && sec?.dataset.id) {
      drag = { kind: 'row', symbol: row.dataset.symbol, from: sec.dataset.id };
      row.classList.add('dragging');
    } else if (header && sec?.dataset.id) {
      drag = { kind: 'section', id: sec.dataset.id };
      sec.classList.add('dragging');
    } else {
      return;
    }
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', drag.kind === 'row' ? drag.symbol : drag.id);
    }
  });

  o.container.addEventListener('dragover', (e) => {
    if (!drag) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    target = drag.kind === 'row' ? rowTarget(e.clientY) : sectionTarget(e.clientY);
    if (target) showLine(target.y);
  });

  o.container.addEventListener('dragleave', (e) => {
    if (!o.container.contains(e.relatedTarget as Node | null)) o.line.hidden = true;
  });

  o.container.addEventListener('drop', (e) => {
    if (!drag) return;
    e.preventDefault();
    const t = target ?? (drag.kind === 'row' ? rowTarget(e.clientY) : sectionTarget(e.clientY));
    const d = drag;
    clear();
    if (!t) return;
    if (d.kind === 'section') {
      const ids = sections().map((s) => s.dataset.id ?? '');
      const next = moveBefore(ids, d.id, t.index);
      if (next.some((x, i) => x !== ids[i])) o.reorderSections(next);
      return;
    }
    if (t.section === d.from) {
      const current = o.symbolsOf(d.from);
      const next = moveBefore(current, d.symbol, t.index);
      if (next.some((s, i) => s !== current[i])) o.reorderSymbols(d.from, next);
    } else if (o.symbolsOf(t.section).includes(d.symbol)) {
      o.flash(t.section, d.symbol);
    } else {
      o.moveSymbol(d.from, t.section, d.symbol, t.index);
    }
  });

  o.container.addEventListener('dragend', () => {
    drag = null;
    clear();
  });
}
