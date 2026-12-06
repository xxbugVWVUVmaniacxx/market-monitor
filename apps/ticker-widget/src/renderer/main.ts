import { formatTime } from '../shared/format';
import type { AppState, MarketStatus } from '../shared/types';
import { initAddBox } from './addbox';
import { initDragReorder } from './dnd';
import { byId, setText } from './dom';
import { RowList } from './rows';
import { initSettingsPanel } from './settings-panel';
import { initTheme } from './theme';

const api = window.ticker;

const BADGE: Record<MarketStatus, { glyph: string; label: string }> = {
  open: { glyph: '●', label: 'Open' }, // ● filled
  pre: { glyph: '◐', label: 'Pre' }, // ◐ half-filled
  after: { glyph: '◐', label: 'After' },
  closed: { glyph: '○', label: 'Closed' }, // ○ hollow
};

const header = byId('header');
const settingsEl = byId('settings');
const listWrap = byId('list-wrap');
const list = byId<HTMLUListElement>('list');
const footer = byId('footer');
const badge = byId('market-badge');
const badgeGlyph = badge.querySelector('.badge-glyph') as HTMLElement;
const badgeLabel = badge.querySelector('.badge-label') as HTMLElement;
const emptyHint = byId('empty-hint');
const updated = byId('updated');
const compactBtn = byId<HTMLButtonElement>('btn-compact');

let state: AppState | null = null;
let fitQueued = false;
let lastSentHeight = -1;

/** Measure the natural content height and ask main to fit the window to it. */
function queueFit(): void {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    const border = 2; // panel top + bottom border
    const height =
      border +
      header.offsetHeight +
      (settingsEl.hidden ? 0 : settingsEl.offsetHeight) +
      listWrap.scrollHeight +
      footer.offsetHeight;
    if (height !== lastSentHeight) {
      lastSentHeight = height;
      api.resizeToContent(height);
    }
  });
}

const rows = new RowList(list, { onRemove: (s) => void api.removeSymbol(s) });
const settingsPanel = initSettingsPanel(api, queueFit);

function render(next: AppState): void {
  state = next;
  const { settings, poll } = next;
  document.body.classList.toggle('compact', settings.compact);
  compactBtn.setAttribute('aria-pressed', String(settings.compact));

  const b = BADGE[poll.status];
  badge.dataset.status = poll.status;
  setText(badgeGlyph, b.glyph);
  setText(badgeLabel, b.label);
  badge.title = `US market: ${b.label}`;

  rows.render(settings.symbols, poll.quotes);
  emptyHint.hidden = settings.symbols.length > 0;

  const retrying = poll.errors.some((e) => e.kind === 'network' || e.kind === 'rate-limit');
  const time = poll.updatedAt !== null ? formatTime(poll.updatedAt) : '—';
  setText(updated, `Updated ${time}${retrying ? ' · ⚠ retrying' : ''}`);

  settingsPanel.update(next);
  queueFit();
  requestAnimationFrame(() => {
    api.reportRendered({ rows: list.children.length, prices: rows.displayedPrices() });
  });
}

initTheme();

initAddBox({
  input: byId<HTMLInputElement>('add-input'),
  spinner: byId('add-spinner'),
  error: byId('add-error'),
  has: (s) => !!state?.settings.symbols.includes(s),
  flash: (s) => rows.flash(s),
  add: (s) => api.addSymbol(s),
});

initDragReorder({
  list,
  wrap: listWrap,
  line: byId('insert-line'),
  getOrder: () => state?.settings.symbols ?? [],
  onReorder: (next) => {
    if (state) render({ ...state, settings: { ...state.settings, symbols: next } }); // optimistic
    void api.reorder(next);
  },
});

compactBtn.addEventListener('click', () => {
  if (state) void api.setCompact(!state.settings.compact);
});
byId('btn-close').addEventListener('click', () => api.hide());

// Error text and other footer changes alter the height too.
new ResizeObserver(queueFit).observe(footer);

api.onUpdate(render);
void api.getState().then((s) => {
  render(s);
  document.body.dataset.ready = '1';
});
