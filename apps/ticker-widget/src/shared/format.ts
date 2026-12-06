const MINUS = '−';

const price2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const price4 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });

function signed(abs: string, value: number): string {
  if (value > 0) return `+${abs}`;
  if (value < 0) return `${MINUS}${abs}`;
  return abs;
}

/** 2 decimals if |price| >= 1, else 4; en-US thousands separators; real minus sign. */
export function formatPrice(price: number): string {
  const abs = Math.abs(price);
  const s = abs >= 1 ? price2.format(abs) : price4.format(abs);
  return price < 0 ? `${MINUS}${s}` : s;
}

/** Signed change with 2 decimals: `+1.23`, `−0.98`, `0.00`. */
export function formatChange(change: number): string {
  const rounded = Math.round(change * 100) / 100;
  return signed(price2.format(Math.abs(rounded)), rounded);
}

/** Signed percent with 2 decimals and ` %` suffix: `+1.23 %`. */
export function formatPercent(pct: number): string {
  const rounded = Math.round(pct * 100) / 100;
  return `${signed(price2.format(Math.abs(rounded)), rounded)} %`;
}

/** Compact volume: `950`, `12.3K`, `33.5M`, `1.2B`. */
export function formatVolume(volume: number): string {
  const v = Math.max(0, Math.round(volume));
  const units: [number, string][] = [
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (let i = 0; i < units.length; i++) {
    const [size, suffix] = units[i];
    if (v >= size) {
      const scaled = Math.round((v / size) * 10) / 10;
      // Rounding up into the next unit (e.g. 999,950 -> "1000.0K") promotes it.
      if (scaled >= 1000 && i > 0) {
        const [bigger, biggerSuffix] = units[i - 1];
        return `${(Math.round((v / bigger) * 10) / 10).toFixed(1)}${biggerSuffix}`;
      }
      return `${scaled.toFixed(1)}${suffix}`;
    }
  }
  return String(v);
}

/** Local time as `HH:mm:ss` (24 h). */
export function formatTime(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Freshness of data as a short relative age: `just now` (under 1 min),
 * `5m ago`, `2h ago`, `3d ago`. Whole units, rounded down; negative ages
 * (clock skew) count as `just now`.
 */
export function formatAge(epochMs: number, nowMs: number): string {
  const minutes = Math.floor(Math.max(0, nowMs - epochMs) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export type Direction = 'up' | 'down' | 'flat';

export function direction(change: number): Direction {
  if (change > 0) return 'up';
  if (change < 0) return 'down';
  return 'flat';
}

/** `▲` for change > 0, `▼` for change < 0, `•` for exactly 0. */
export function directionGlyph(change: number): string {
  if (change > 0) return '▲';
  if (change < 0) return '▼';
  return '•';
}
