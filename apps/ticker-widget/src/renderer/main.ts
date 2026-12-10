import { formatAge, formatTime } from '../shared/format';
import type { AppState, MarketStatus } from '../shared/types';
import { AddCell } from './addcell';
import { initDragAndDrop } from './dnd';
import { byId, setText } from './dom';
import { SectionList } from './sections';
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
const sectionsEl = byId('sections');
const footer = byId('footer');
const badge = byId('market-badge');
const badgeGlyph = badge.querySelector('.badge-glyph') as HTMLElement;
const badgeLabel = badge.querySelector('.badge-label') as HTMLElement;
const noSections = byId('no-sections');
const updated = byId('updated');
const gateState = byId('gate-state');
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

function minutes(ms: number): string {
  return ms % 3_600_000 === 0 ? `${ms / 3_600_000}h` : `${Math.round(ms / 60_000)}m`;
}

/**
 * Footer: freshness as a relative age ("Updated 3m ago", exact time on hover),
 * "⚠ retrying" after failures, and while unfocused whether prices are paused
 * or updating slowly in the background, so stale data reads as intentional.
 */
function renderFooter(): void {
  if (!state) return;
  const { live } = state;
  const age = live.updatedAt !== null ? formatAge(live.updatedAt, Date.now()) : '—';
  setText(updated, `Updated ${age}${live.retrying ? ' · ⚠ retrying' : ''}`);
  updated.title = live.updatedAt !== null ? `Last update at ${formatTime(live.updatedAt)}` : '';
  if (live.mode === 'foreground') {
    setText(gateState, '');
    gateState.title = '';
  } else if (live.mode === 'background' && live.backgroundEveryMs !== null) {
    setText(gateState, ` · every ${minutes(live.backgroundEveryMs)}`);
    gateState.title = 'Updating slowly in the background. Click the widget for live updates.';
  } else {
    setText(gateState, ' · paused');
    gateState.title =
      'Prices update while the widget is focused. Click to refresh, or turn on Keep updating in background in settings.';
  }
}

// Polls can be minutes apart (or paused), so tick the age on its own.
setInterval(renderFooter, 15_000);

const addCell = new AddCell({
  has: (id, s) => !!state?.settings.sections.find((x) => x.id === id)?.symbols.includes(s),
  flash: (id, s) => sections.flash(id, s),
  add: (id, s) => api.addSymbol(id, s),
  onChange: queueFit,
});

const sections = new SectionList(sectionsEl, addCell, {
  rename: (id, name) => void api.renameSection(id, name),
  cancelCreate: (id) => void api.deleteSection(id),
  setRange: (id, range) => void api.setSectionRange(id, range),
  setCollapsed: (id, collapsed) => void api.setSectionCollapsed(id, collapsed),
  remove: (id) => void api.deleteSection(id),
  removeSymbol: (id, symbol) => void api.removeSymbol(id, symbol),
  onLayout: queueFit,
});

const settingsPanel = initSettingsPanel(api, queueFit);

function render(next: AppState): void {
  state = next;
  const { settings, live } = next;
  document.body.classList.toggle('compact', settings.compact);
  compactBtn.setAttribute('aria-pressed', String(settings.compact));

  const b = BADGE[live.status];
  badge.dataset.status = live.status;
  setText(badgeGlyph, b.glyph);
  setText(badgeLabel, b.label);
  badge.title = `US market: ${b.label}`;

  const counts = new Map(settings.sections.map((s) => [s.id, s.symbols.length]));
  sections.render(next.sections, counts);
  noSections.hidden = next.sections.length > 0;

  renderFooter();
  settingsPanel.update(next);
  queueFit();
  requestAnimationFrame(() => {
    api.reportRendered({ rows: sections.totalRows(), sections: sections.report() });
  });
}

initTheme();

initDragAndDrop({
  container: sectionsEl,
  wrap: listWrap,
  line: byId('insert-line'),
  symbolsOf: (id) => state?.settings.sections.find((s) => s.id === id)?.symbols ?? [],
  reorderSymbols: (id, next) => void api.reorderSymbols(id, next),
  moveSymbol: (from, to, symbol, index) => void api.moveSymbol(from, to, symbol, index),
  flash: (id, symbol) => sections.flash(id, symbol),
  reorderSections: (ids) => void api.reorderSections(ids),
});

byId('btn-new-section').addEventListener('click', () => {
  void api.createSection().then((id) => {
    if (id) sections.editNewSection(id);
  });
});
compactBtn.addEventListener('click', () => {
  if (state) void api.setCompact(!state.settings.compact);
});
byId('btn-close').addEventListener('click', () => api.hide());

// Fully covered windows fetch nothing (Chromium occlusion tracking; best effort).
const reportVisibility = () => api.reportVisibility(document.visibilityState === 'visible');
document.addEventListener('visibilitychange', reportVisibility);
reportVisibility();

// Footer and section layout changes alter the height too.
new ResizeObserver(queueFit).observe(footer);
new ResizeObserver(queueFit).observe(sectionsEl);

api.onUpdate(render);
void api.getState().then((s) => {
  render(s);
  document.body.dataset.ready = '1';
});
