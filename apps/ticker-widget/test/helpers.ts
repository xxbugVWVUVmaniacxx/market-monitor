import fs from 'node:fs';
import path from 'node:path';

export const fixturesDir = path.join(import.meta.dirname, 'fixtures');

interface RawRange {
  start: number;
  end: number;
}

/** The subset of Yahoo's chart response the tests inspect. */
export interface RawChart {
  chart: {
    error: unknown;
    result: {
      meta: {
        symbol: string;
        shortName: string;
        currency: string;
        regularMarketPrice: number;
        previousClose: number;
        chartPreviousClose: number;
        regularMarketDayHigh: number;
        regularMarketDayLow: number;
        regularMarketVolume: number;
        regularMarketTime: number;
        currentTradingPeriod: { pre: RawRange; regular: RawRange; post: RawRange };
      };
      timestamp: number[];
      indicators: { quote: { close: (number | null)[] }[] };
    }[];
  };
}

export function loadFixture(name: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(fixturesDir, name), 'utf8')) as unknown;
}

/** A fresh, mutable copy of a fixture typed for inspection. */
export function rawFixture(name: string): RawChart {
  return loadFixture(name) as RawChart;
}

/** Delete a property regardless of its declared type (to simulate missing fields). */
export function drop(obj: object, key: string): void {
  Reflect.deleteProperty(obj, key);
}
