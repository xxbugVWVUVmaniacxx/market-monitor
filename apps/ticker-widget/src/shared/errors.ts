import type { FetchErrorKind } from './types';

export class SymbolNotFoundError extends Error {
  readonly symbol: string;
  constructor(symbol: string, detail?: string) {
    super(`Symbol not found: ${symbol}${detail ? ` (${detail})` : ''}`);
    this.name = 'SymbolNotFoundError';
    this.symbol = symbol;
  }
}

export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataError';
  }
}

export class RateLimitError extends Error {
  constructor(message = 'Rate limited by data source (HTTP 429)') {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

export function classifyError(e: unknown): FetchErrorKind {
  if (e instanceof SymbolNotFoundError) return 'not-found';
  if (e instanceof RateLimitError) return 'rate-limit';
  if (e instanceof DataError) return 'data';
  return 'network';
}
