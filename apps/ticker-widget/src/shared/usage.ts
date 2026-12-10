/**
 * Data usage counter (brief 02 §3): bytes received per request type for the
 * session. Prefers the compressed size from Content-Length; without it the
 * decoded body size is counted and the total is marked approximate.
 */
import type { UsageTotals } from './types';

export type UsageKind = 'live' | 'range';

/** Bytes to count for one response. */
export function responseBytes(contentLength: string | null, decodedBytes: number): { bytes: number; exact: boolean } {
  if (contentLength !== null && /^\d+$/.test(contentLength.trim())) {
    return { bytes: Number(contentLength.trim()), exact: true };
  }
  return { bytes: Math.max(0, decodedBytes), exact: false };
}

export class DataUsage {
  private t: UsageTotals = { live: 0, range: 0, approximate: false };

  add(kind: UsageKind, bytes: number, exact: boolean): void {
    if (!Number.isFinite(bytes) || bytes < 0) return;
    this.t = {
      ...this.t,
      [kind]: this.t[kind] + bytes,
      approximate: this.t.approximate || !exact,
    };
  }

  totals(): UsageTotals {
    return { ...this.t };
  }
}

const KB = 1024;
const MB = 1024 * 1024;

/** `0.4 KB`, `12.3 KB`, `1.2 MB` (binary units, one decimal; never bytes). */
export function formatBytes(bytes: number): string {
  const b = Math.max(0, bytes);
  if (b >= MB || Math.round((b / KB) * 10) / 10 >= 1024) return `${(b / MB).toFixed(1)} MB`;
  return `${(b / KB).toFixed(1)} KB`;
}

/** `Data this session: 1.2 MB (live 0.9 · ranges 0.3)`; `≈` marks an approximate total. */
export function formatUsage(t: UsageTotals): string {
  const total = t.live + t.range;
  const text = formatBytes(total);
  const unit = text.endsWith('MB') ? MB : KB;
  const part = (n: number) => (n / unit).toFixed(1);
  return `Data this session: ${t.approximate ? '≈' : ''}${text} (live ${part(t.live)} · ranges ${part(t.range)})`;
}
