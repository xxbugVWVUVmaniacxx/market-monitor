import { direction, directionGlyph, formatChange, formatPercent, formatPrice, formatVolume } from '../shared/format';
import { rangePosition, sparklineGeometry } from '../shared/sparkline';
import type { RowData } from '../shared/types';
import { el, setText, svg } from './dom';

const SPARK_W = 120;
const SPARK_H = 28;

interface RowView {
  root: HTMLLIElement;
  name: HTMLSpanElement;
  priceValue: HTMLSpanElement;
  ccy: HTMLSpanElement;
  spark: SVGSVGElement;
  sparkLine: SVGPathElement;
  sparkBase: SVGLineElement;
  sparkEmpty: HTMLSpanElement;
  chg: HTMLSpanElement;
  glyph: HTMLSpanElement;
  chgAbs: HTMLSpanElement;
  chgPct: HTMLSpanElement;
  tag: HTMLSpanElement;
  rangeWrap: HTMLSpanElement;
  lo: HTMLSpanElement;
  hi: HTMLSpanElement;
  range: HTMLSpanElement;
  dot: HTMLSpanElement;
  vol: HTMLSpanElement;
}

export interface RowCallbacks {
  onRemove(symbol: string): void;
}

function createRow(symbol: string, cb: RowCallbacks): RowView {
  const root = el('li', 'row');
  root.dataset.symbol = symbol;
  root.draggable = true;

  const sym = el('span', 'sym', symbol);
  const name = el('span', 'name');
  const price = el('span', 'price');
  const priceValue = el('span', 'price-value', '—');
  const ccy = el('span', 'ccy');
  price.append(priceValue, ccy);

  const spark = svg('svg', { class: 'spark', viewBox: `0 0 ${SPARK_W} ${SPARK_H}`, 'aria-hidden': 'true' });
  const sparkBase = svg('line', { class: 'base', x1: '0', x2: String(SPARK_W) });
  const sparkLine = svg('path', { class: 'line' });
  spark.append(sparkBase, sparkLine);
  const sparkEmpty = el('span', 'spark-empty muted');

  const chg = el('span', 'chg flat');
  const glyph = el('span', 'glyph');
  const chgAbs = el('span', 'chg-abs');
  const chgPct = el('span', 'chg-pct');
  const tag = el('span', 'range-tag muted');
  chg.append(glyph, ' ', chgAbs, chgPct, tag);

  const rangeWrap = el('span', 'range-wrap');
  const lo = el('span', 'lo');
  const range = el('span', 'range');
  const track = el('span', 'track');
  const dot = el('span', 'dot');
  range.append(track, dot);
  const hi = el('span', 'hi');
  rangeWrap.append(lo, range, hi);

  const vol = el('span', 'vol');

  const remove = el('button', 'row-remove', '×');
  remove.type = 'button';
  remove.title = `Remove ${symbol} from this section`;
  remove.setAttribute('aria-label', `Remove ${symbol} from this section`);
  remove.draggable = false;
  remove.addEventListener('click', (e) => {
    e.stopPropagation();
    cb.onRemove(symbol);
  });

  root.append(sym, name, price, spark, sparkEmpty, chg, rangeWrap, vol, remove);
  return {
    root, name, priceValue, ccy, spark, sparkLine, sparkBase, sparkEmpty,
    chg, glyph, chgAbs, chgPct, tag, rangeWrap, lo, hi, range, dot, vol,
  };
}

function updateRow(v: RowView, r: RowData): void {
  setText(v.name, r.price === null ? '' : r.name);
  v.name.title = r.name;
  setText(v.priceValue, r.price === null ? '—' : formatPrice(r.price));
  setText(v.ccy, r.price !== null && r.currency !== 'USD' ? r.currency : '');
  setText(v.tag, `· ${r.range}`);
  v.tag.title = r.range === '1D' ? 'Change since the previous close' : `Change over the ${r.range} range`;

  const geo = sparklineGeometry(r.series, r.baseline, SPARK_W, SPARK_H);
  if (geo.line) {
    v.spark.style.removeProperty('display');
    v.sparkEmpty.hidden = true;
    v.spark.setAttribute('class', `spark ${(r.change ?? 0) >= 0 ? 'up' : 'down'}`);
    v.sparkLine.setAttribute('d', geo.line);
    if (geo.baselineY !== null) {
      v.sparkBase.setAttribute('y1', String(geo.baselineY));
      v.sparkBase.setAttribute('y2', String(geo.baselineY));
      v.sparkBase.style.removeProperty('display');
    } else {
      v.sparkBase.style.display = 'none';
    }
  } else {
    v.spark.style.display = 'none';
    v.sparkEmpty.hidden = r.price === null;
    const loading = r.range !== '1D' && r.baseline === null;
    setText(v.sparkEmpty, loading ? 'Loading…' : r.range === '1D' ? 'No intraday data' : 'No data');
  }

  if (r.change === null || r.changePct === null) {
    v.chg.className = 'chg flat';
    setText(v.glyph, '');
    setText(v.chgAbs, '');
    setText(v.chgPct, '—');
  } else {
    v.chg.className = `chg ${direction(r.change)}`;
    setText(v.glyph, directionGlyph(r.change));
    setText(v.chgAbs, formatChange(r.change));
    setText(v.chgPct, formatPercent(r.changePct));
  }

  const pos = r.price === null ? null : rangePosition(r.low, r.high, r.price);
  if (pos === null || r.low === null || r.high === null) {
    v.rangeWrap.hidden = true;
  } else {
    v.rangeWrap.hidden = false;
    setText(v.lo, `L ${formatPrice(r.low)}`);
    setText(v.hi, `H ${formatPrice(r.high)}`);
    v.dot.style.left = `${pos}%`;
    const label = r.range === '1D' ? 'Day range' : `${r.range} range`;
    v.range.title = `${label} ${formatPrice(r.low)} – ${formatPrice(r.high)}`;
  }

  setText(v.vol, r.volume !== null && r.volume > 0 ? `Vol ${formatVolume(r.volume)}` : '');
  // Values not computed for the section's range are de-emphasized (muted) and explained.
  v.vol.classList.toggle('not-pertaining', !r.volumePertains);
  v.vol.title = r.volumePertains ? "Today's volume" : `Today's volume — not affected by the ${r.range} range`;
}

/** Keyed rows of one section: created once per symbol and updated in place. */
export class RowList {
  private readonly views = new Map<string, RowView>();

  constructor(
    readonly list: HTMLUListElement,
    private readonly cb: RowCallbacks,
  ) {}

  render(rows: readonly RowData[]): void {
    const keep = new Set(rows.map((r) => r.symbol));
    for (const [s, v] of this.views) {
      if (!keep.has(s)) {
        v.root.remove();
        this.views.delete(s);
      }
    }
    rows.forEach((r, i) => {
      let v = this.views.get(r.symbol);
      if (!v) {
        v = createRow(r.symbol, this.cb);
        this.views.set(r.symbol, v);
      }
      updateRow(v, r);
      if (this.list.children[i] !== v.root) this.list.insertBefore(v.root, this.list.children[i] ?? null);
    });
  }

  get size(): number {
    return this.views.size;
  }

  row(symbol: string): HTMLLIElement | null {
    return this.views.get(symbol)?.root ?? null;
  }

  flash(symbol: string): void {
    const row = this.row(symbol);
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    row.classList.remove('flash');
    void row.offsetWidth; // restart the animation
    row.classList.add('flash');
    setTimeout(() => row.classList.remove('flash'), 1000);
  }

  /** Displayed price, percent and range tag per symbol (for smoke checks). */
  displayed(): { prices: Record<string, number>; pcts: Record<string, string>; tags: Record<string, string> } {
    const prices: Record<string, number> = {};
    const pcts: Record<string, string> = {};
    const tags: Record<string, string> = {};
    for (const [s, v] of this.views) {
      prices[s] = parseFloat((v.priceValue.textContent ?? '').replace(/,/g, '').replace('−', '-'));
      pcts[s] = v.chgPct.textContent ?? '';
      tags[s] = v.tag.textContent ?? '';
    }
    return { prices, pcts, tags };
  }
}
