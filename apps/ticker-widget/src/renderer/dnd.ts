import { moveBefore } from '../shared/list';

export interface DndOptions {
  list: HTMLUListElement;
  wrap: HTMLElement;
  line: HTMLElement;
  getOrder(): readonly string[];
  onReorder(next: string[]): void;
}

/** Native HTML5 drag-and-drop reordering with an insertion line. */
export function initDragReorder(o: DndOptions): void {
  let dragged: string | null = null;
  let insertBefore = -1;

  const rows = () => [...o.list.querySelectorAll<HTMLLIElement>('.row')];

  const clear = () => {
    o.line.hidden = true;
    insertBefore = -1;
    for (const r of rows()) r.classList.remove('dragging');
  };

  /** Index of the row the pointer is above (by row midpoints), 0..n. */
  const indexAt = (clientY: number): number => {
    const rs = rows();
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return i;
    }
    return rs.length;
  };

  const showLine = (index: number) => {
    const rs = rows();
    const wrapRect = o.wrap.getBoundingClientRect();
    let y: number;
    if (rs.length === 0) y = 0;
    else if (index < rs.length) y = rs[index].getBoundingClientRect().top;
    else y = rs[rs.length - 1].getBoundingClientRect().bottom;
    o.line.style.top = `${y - wrapRect.top + o.wrap.scrollTop}px`;
    o.line.hidden = false;
  };

  o.list.addEventListener('dragstart', (e) => {
    const row = (e.target as Element | null)?.closest<HTMLLIElement>('.row');
    if (!row?.dataset.symbol) return;
    dragged = row.dataset.symbol;
    row.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', dragged);
    }
  });

  o.list.addEventListener('dragover', (e) => {
    if (!dragged) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    insertBefore = indexAt(e.clientY);
    showLine(insertBefore);
  });

  o.list.addEventListener('dragleave', (e) => {
    if (!o.list.contains(e.relatedTarget as Node | null)) o.line.hidden = true;
  });

  o.list.addEventListener('drop', (e) => {
    if (!dragged) return;
    e.preventDefault();
    const index = insertBefore >= 0 ? insertBefore : indexAt(e.clientY);
    const current = o.getOrder();
    const next = moveBefore(current, dragged, index);
    clear();
    if (next.some((s, i) => s !== current[i])) o.onReorder(next);
  });

  o.list.addEventListener('dragend', () => {
    dragged = null;
    clear();
  });
}
