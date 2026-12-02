// The token radar's two-dimension model.
//
// Dimension one, Value Potential: what a launch could be worth, calibrated in
// log space on the protocols in the same snapshot whose token already trades.
// For every category we take the median of log(mcap / TVL) over its tokenised
// members and shrink it toward the global median, so a category with two
// members cannot swing the board on its own. Value = TVL * exp(shrunk ratio).
//
// Dimension two, Launch Signal: why a protocol deserves attention now, built
// from three sub-scores that never use raw TVL as a signal — Momentum (the
// 7-day TVL change, as a percentile), Maturity (how long DefiLlama has tracked
// it, in bands) and Reach (chain count, log-scaled).
//
// The board's implied value joins the two: implied = round(value *
// (1 + 0.15 * (2p - 1))), where p is the Launch Signal percentile across the
// board, so the signal can move a value by at most +/-15% and the ranking
// stays a value ranking first. Rank follows implied value, descending.

import { daysBetween, median, percentileOf } from './stats.ts';

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

/** Parse and lightly validate the sealed snapshot's JSON text. */
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing its protocols or watchlist arrays');
  }
  return raw;
}

/** A protocol is tokenised for calibration when it records a positive market cap. */
export function isTokenised(p: Protocol): boolean {
  return p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0;
}

/** The board's subjects: every protocol that records no market cap at all. */
export function isPreToken(p: Protocol): boolean {
  return p.mcap_usd === null;
}

export interface Calibration {
  /** Median of log(mcap / TVL) across every tokenised protocol. */
  globalLogRatio: number;
  /** Per-category shrunk log ratio; categories absent here fall back to global. */
  byCategory: Map<string, { n: number; rawMedian: number; shrunk: number }>;
  /** How many tokenised protocols the calibration rests on. */
  size: number;
}

/** Pseudo-count pulling a small category's median toward the global median. */
export const SHRINKAGE_K = 6;

/** Calibrate log(mcap / TVL) medians from a set of tokenised protocols. */
export function calibrate(tokenised: Protocol[]): Calibration {
  const ratios = tokenised.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const globalLogRatio = median(ratios);
  const grouped = new Map<string, number[]>();
  for (const p of tokenised) {
    const key = p.category ?? 'Uncategorised';
    const list = grouped.get(key) ?? [];
    list.push(Math.log(p.mcap_usd! / p.tvl_usd));
    grouped.set(key, list);
  }
  const byCategory = new Map<string, { n: number; rawMedian: number; shrunk: number }>();
  for (const key of [...grouped.keys()].sort()) {
    const list = grouped.get(key)!;
    const rawMedian = median(list);
    const shrunk = (list.length * rawMedian + SHRINKAGE_K * globalLogRatio) / (list.length + SHRINKAGE_K);
    byCategory.set(key, { n: list.length, rawMedian, shrunk });
  }
  return { globalLogRatio, byCategory, size: tokenised.length };
}

/** The shrunk log(mcap / TVL) a protocol's category carries. */
export function categoryLogRatio(cal: Calibration, category: string | null): number {
  const entry = cal.byCategory.get(category ?? 'Uncategorised');
  return entry === undefined ? cal.globalLogRatio : entry.shrunk;
}

/** Value Potential in dollars: TVL scaled by the category's calibrated ratio. */
export function valuePotential(cal: Calibration, p: Protocol): number {
  return p.tvl_usd * Math.exp(categoryLogRatio(cal, p.category));
}

export interface SignalParts {
  momentum: number;
  maturity: number;
  reach: number;
  composite: number;
}

/** Maturity bands by years tracked: a launch radar favours seasoned protocols. */
export function maturityScore(listedAt: string | null, asOf: string): number {
  if (listedAt === null) return 0.3;
  const years = daysBetween(listedAt, asOf) / 365.25;
  if (years < 0.5) return 0.15;
  if (years < 1) return 0.35;
  if (years < 2) return 0.55;
  if (years < 3) return 0.75;
  if (years < 5) return 0.9;
  return 1;
}

export const SIGNAL_WEIGHTS = { momentum: 0.4, maturity: 0.35, reach: 0.25 };

/**
 * Launch Signal parts for every subject, scored against the subject set
 * itself: momentum is the percentile of the 7-day TVL change (an unreported
 * change sits at the neutral 0.5), reach is log-scaled against the widest
 * chain footprint on the board.
 */
export function launchSignals(subjects: Protocol[], asOf: string): Map<string, SignalParts> {
  const changes = subjects.map((p) => p.change_7d).filter((v): v is number => v !== null);
  const maxChains = Math.max(...subjects.map((p) => p.chains.length), 1);
  const parts = new Map<string, SignalParts>();
  for (const p of subjects) {
    const momentum = p.change_7d === null ? 0.5 : percentileOf(p.change_7d, changes);
    const maturity = maturityScore(p.listed_at, asOf);
    const reach = Math.log(1 + p.chains.length) / Math.log(1 + maxChains);
    const composite =
      SIGNAL_WEIGHTS.momentum * momentum + SIGNAL_WEIGHTS.maturity * maturity + SIGNAL_WEIGHTS.reach * reach;
    parts.set(p.slug, { momentum, maturity, reach, composite });
  }
  return parts;
}

export interface ScoredProtocol {
  protocol: Protocol;
  value_usd: number;
  signal: SignalParts;
  /** Launch Signal percentile across the board, in [0, 1]. */
  signal_percentile: number;
  implied_value_usd: number;
  watchlist: boolean;
}

/** Score every pre-token protocol and join value and signal into implied value. */
export function scoreBoard(snapshot: Snapshot): ScoredProtocol[] {
  const cal = calibrate(snapshot.protocols.filter(isTokenised));
  const subjects = snapshot.protocols.filter(isPreToken);
  const parts = launchSignals(subjects, snapshot.as_of);
  const composites = subjects.map((p) => parts.get(p.slug)!.composite);
  const watch = new Set(snapshot.watchlist);
  const scored = subjects.map((p) => {
    const signal = parts.get(p.slug)!;
    const percentile = percentileOf(signal.composite, composites);
    const value = valuePotential(cal, p);
    const implied = Math.min(100_000_000_000_000, Math.max(1, Math.round(value * (1 + 0.15 * (2 * percentile - 1)))));
    return {
      protocol: p,
      value_usd: value,
      signal,
      signal_percentile: percentile,
      implied_value_usd: implied,
      watchlist: watch.has(p.slug),
    };
  });
  // Rank order: implied value desc, then raw value desc, then slug — total order, no ties left to chance.
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || b.value_usd - a.value_usd || (a.protocol.slug < b.protocol.slug ? -1 : 1));
  return scored;
}
