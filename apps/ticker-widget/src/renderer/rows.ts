import { direction, directionGlyph, formatChange, formatPercent, formatPrice, formatVolume } from '../shared/format';
import { rangePosition, sparklineGeometry } from '../shared/sparkline';
import type { Quote } from '../shared/types';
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
  const sparkEmpty = el('span', 'spark-empty muted', 'No intraday data');

  const chg = el('span', 'chg flat');
  const glyph = el('span', 'glyph');
  const chgAbs = el('span', 'chg-abs');
  const chgPct = el('span', 'chg-pct');
  chg.append(glyph, ' ', chgAbs, chgPct);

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
  remove.title = `Remove ${symbol}`;
  remove.setAttribute('aria-label', `Remove ${symbol}`);
  remove.draggable = false;
  remove.addEventListener('click', (e) => {
    e.stopPropagation();
    cb.onRemove(symbol);
  });

  root.append(sym, name, price, spark, sparkEmpty, chg, rangeWrap, vol, remove);
  return {
    root, name, priceValue, ccy, spark, sparkLine, sparkBase, sparkEmpty,
    chg, glyph, chgAbs, chgPct, rangeWrap, lo, hi, range, dot, vol,
  };
}

function updateRow(v: RowView, q: Quote | undefined): void {
  if (!q) {
    setText(v.name, '');
    setText(v.priceValue, '—');
    setText(v.ccy, '');
    v.spark.style.display = 'none';
    v.sparkEmpty.hidden = true;
    v.chg.className = 'chg flat';
    setText(v.glyph, '');
    setText(v.chgAbs, '');
    setText(v.chgPct, '');
    v.rangeWrap.hidden = true;
    setText(v.vol, '');
    return;
  }
  const dir = direction(q.change);
  setText(v.name, q.name);
  v.name.title = q.name;
  setText(v.priceValue, formatPrice(q.price));
  setText(v.ccy, q.currency !== 'USD' ? q.currency : '');

  const geo = sparklineGeometry(q.sparkline, q.previousClose, SPARK_W, SPARK_H);
  if (geo.line) {
    v.spark.style.removeProperty('display');
    v.sparkEmpty.hidden = true;
    v.spark.setAttribute('class', `spark ${q.change >= 0 ? 'up' : 'down'}`);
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
    v.sparkEmpty.hidden = false;
  }

  v.chg.className = `chg ${dir}`;
  setText(v.glyph, directionGlyph(q.change));
  setText(v.chgAbs, formatChange(q.change));
  setText(v.chgPct, formatPercent(q.changePct));

  const pos = rangePosition(q.dayLow, q.dayHigh, q.price);
  if (pos === null || q.dayLow === null || q.dayHigh === null) {
    v.rangeWrap.hidden = true;
  } else {
    v.rangeWrap.hidden = false;
    setText(v.lo, `L ${formatPrice(q.dayLow)}`);
    setText(v.hi, `H ${formatPrice(q.dayHigh)}`);
    v.dot.style.left = `${pos}%`;
    v.range.title = `Day range ${formatPrice(q.dayLow)} – ${formatPrice(q.dayHigh)}`;
  }
  setText(v.vol, q.volume !== null && q.volume > 0 ? `Vol ${formatVolume(q.volume)}` : '');
}

/** Keyed list rendering: rows are created once per symbol and updated in place. */
export class RowList {
  private readonly views = new Map<string, RowView>();

  constructor(
    private readonly list: HTMLUListElement,
    private readonly cb: RowCallbacks,
  ) {}

  render(symbols: readonly string[], quotes: Record<string, Quote>): void {
    const keep = new Set(symbols);
    for (const [s, v] of this.views) {
      if (!keep.has(s)) {
        v.root.remove();
        this.views.delete(s);
      }
    }
    symbols.forEach((s, i) => {
      let v = this.views.get(s);
      if (!v) {
        v = createRow(s, this.cb);
        this.views.set(s, v);
      }
      updateRow(v, quotes[s]);
      if (this.list.children[i] !== v.root) this.list.insertBefore(v.root, this.list.children[i] ?? null);
    });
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

  /** Displayed price per symbol parsed back to a number (for smoke checks). */
  displayedPrices(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [s, v] of this.views) out[s] = parseFloat((v.priceValue.textContent ?? '').replace(/,/g, '').replace('−', '-'));
    return out;
  }
}
