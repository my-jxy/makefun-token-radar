// Small deterministic statistics helpers for the token radar model.
// Everything here is a pure function of its inputs: no clocks, no randomness,
// and every sort carries an explicit tiebreak so two runs agree byte for byte.

/** Median of a non-empty list of finite numbers (sorted copy, input untouched). */
export function median(values: number[]): number {
  if (values.length === 0) throw new Error('median of an empty list');
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Arithmetic mean of a non-empty list. */
export function mean(values: number[]): number {
  if (values.length === 0) throw new Error('mean of an empty list');
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/**
 * Empirical percentile of `value` inside `population`, in [0, 1]:
 * (count strictly below + half the count equal) / population size.
 * Ties share the same percentile, which keeps the result order-independent.
 */
export function percentileOf(value: number, population: number[]): number {
  if (population.length === 0) throw new Error('percentile of an empty population');
  let below = 0;
  let equal = 0;
  for (const v of population) {
    if (v < value) below += 1;
    else if (v === value) equal += 1;
  }
  return (below + equal / 2) / population.length;
}

/** Rank of each element (1 = smallest), averaging ranks across ties. */
export function averageRanks(values: number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i);
  const ranks = new Array<number>(values.length);
  let at = 0;
  while (at < order.length) {
    let end = at;
    while (end + 1 < order.length && order[end + 1]!.v === order[at]!.v) end += 1;
    const shared = (at + end) / 2 + 1;
    for (let k = at; k <= end; k += 1) ranks[order[k]!.i] = shared;
    at = end + 1;
  }
  return ranks;
}

/** Spearman rank correlation between two equal-length series, in [-1, 1]. */
export function spearman(xs: number[], ys: number[]): number {
  if (xs.length !== ys.length || xs.length < 2) throw new Error('spearman needs two series of length >= 2');
  const rx = averageRanks(xs);
  const ry = averageRanks(ys);
  const mx = mean(rx);
  const my = mean(ry);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < xs.length; i += 1) {
    cov += (rx[i]! - mx) * (ry[i]! - my);
    vx += (rx[i]! - mx) ** 2;
    vy += (ry[i]! - my) ** 2;
  }
  if (vx === 0 || vy === 0) return 0;
  return cov / Math.sqrt(vx * vy);
}

/** Whole days between two YYYY-MM-DD dates, read as UTC calendar days. */
export function daysBetween(fromYmd: string, toYmd: string): number {
  const parse = (s: string): number => {
    const [y, m, d] = s.split('-').map((part) => Number(part));
    return Date.UTC(y!, m! - 1, d!) / 86_400_000;
  };
  return Math.round(parse(toYmd) - parse(fromYmd));
}

/** Format a whole-dollar amount compactly, e.g. 1234567 -> "$1.23M". */
export function formatUsd(amount: number): string {
  if (amount >= 1e9) return `$${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `$${(amount / 1e6).toFixed(2)}M`;
  if (amount >= 1e3) return `$${(amount / 1e3).toFixed(1)}K`;
  return `$${Math.round(amount)}`;
}
