// The dashboard's data file: window.RADAR_DATA, written beside the page.
//
// Every protocol row carries its full two-dimension breakdown — the calibrated
// category multiple behind its Value Potential and the three sub-scores
// behind its Launch Signal — so the page can show its working instead of
// asking the reader to trust a single number. The methodology object states
// the model in the data itself, next to the figures it produced.

import { calibrate, isTokenised, type Calibration, type ScoredProtocol, type Snapshot } from './model.ts';
import { SIGNAL_WEIGHTS, SHRINKAGE_K } from './model.ts';

/** Round to 6 decimal places so the data file stays compact and stable. */
function r6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

export interface ValidationSummary {
  calibration_size: number;
  train_size: number;
  test_size: number;
  models: Record<string, { log_mae: number; spearman: number; top20_overlap: number }>;
}

/** One tokenised peer multiple (mcap / TVL) per entry, sorted ascending. */
export interface CategoryPeers {
  category: string;
  multiples: number[];
}

export function methodologyObject(cal: Calibration, validation: ValidationSummary | null, peers: CategoryPeers[] = []) {
  const categories = [...cal.byCategory.entries()].map(([category, entry]) => ({
    category,
    tokenised_members: entry.n,
    calibrated_multiple: r6(Math.exp(entry.shrunk)),
    raw_median_multiple: r6(Math.exp(entry.rawMedian)),
  }));
  return {
    model: 'Two dimensions, kept separate: Value Potential says what a launch could be worth, Launch Signal says why the protocol deserves attention now. Rank follows implied value, which is Value Potential tilted by at most +/-15% from the Launch Signal percentile.',
    value_potential:
      'For each category, take the median of log(market cap / TVL) over the snapshot\u2019s tokenised protocols in it, shrink that median toward the global median with a pseudo-count of ' +
      `${SHRINKAGE_K} (weight n/(n+${SHRINKAGE_K})), then value = TVL * exp(shrunk log ratio). Log space keeps one outsized multiple from dragging a whole category.`,
    launch_signal:
      `Momentum (weight ${SIGNAL_WEIGHTS.momentum}) is the percentile of the 7-day TVL change across the board, neutral 0.5 when unreported. ` +
      `Maturity (weight ${SIGNAL_WEIGHTS.maturity}) bands the years DefiLlama has tracked the protocol: under 0.5y 0.15, 1y 0.35, 2y 0.55, 3y 0.75, 5y 0.90, beyond 1.0. ` +
      `Reach (weight ${SIGNAL_WEIGHTS.reach}) is log(1 + chain count) scaled by the widest footprint on the board. TVL itself is never a signal input, only a size tier.`,
    implied_formula: 'implied_value_usd = round(value_potential * (1 + 0.15 * (2p - 1))), p the Launch Signal percentile across the board',
    calibration: {
      tokenised_protocols: cal.size,
      global_median_multiple: r6(Math.exp(cal.globalLogRatio)),
      categories,
      category_peers: peers,
    },
    validation: validation ?? 'Run tools/holdout.mjs: stratified holdout over the tokenised protocols, three model tiers compared on log-MAE, Spearman and top-20 overlap.',
    data_boundary:
      'One sealed snapshot (DefiLlama, as of the date in this file). A single cross-section cannot backtest future launches, so no accuracy for predicting launches is claimed; the holdout measures how well the value model reproduces the market caps of protocols whose tokens already trade, which is a different and honest question.',
    wording: 'The snapshot is DefiLlama\u2019s record: a protocol here records no token. That is not proof it has none.',
  };
}

/** Render the full RADAR_DATA script for the scored board. */
export function dataScript(snapshot: Snapshot, scored: ScoredProtocol[], farm: Map<string, string[]>, validation: ValidationSummary | null): string {
  const cal = calibrate(snapshot.protocols.filter(isTokenised));
  // The peer distribution behind each category median: every tokenised
  // member's own mcap / TVL, so the dashboard can place a protocol's implied
  // multiple inside the spread it was calibrated from, not just next to a
  // single median figure.
  const peerGroups = new Map<string, number[]>();
  for (const p of snapshot.protocols.filter(isTokenised)) {
    const key = p.category ?? 'Uncategorised';
    const list = peerGroups.get(key) ?? [];
    list.push(r6(p.mcap_usd! / p.tvl_usd));
    peerGroups.set(key, list);
  }
  const peers: CategoryPeers[] = [...peerGroups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([category, multiples]) => ({ category, multiples: multiples.sort((x, y) => x - y) }));
  const data = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    board_size: scored.length,
    watchlist_size: snapshot.watchlist.length,
    methodology: methodologyObject(cal, validation, peers),
    protocols: scored.map((row, index) => {
      const p = row.protocol;
      const cat = cal.byCategory.get(p.category ?? 'Uncategorised');
      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        chains: p.chains,
        tvl_usd: p.tvl_usd,
        change_7d: p.change_7d,
        listed_at: p.listed_at,
        rank: index + 1,
        implied_value_usd: row.implied_value_usd,
        value_potential_usd: Math.round(row.value_usd),
        category_multiple: r6(Math.exp(cat === undefined ? cal.globalLogRatio : cat.shrunk)),
        category_sample: cat === undefined ? 0 : cat.n,
        signal: {
          momentum: r6(row.signal.momentum),
          maturity: r6(row.signal.maturity),
          reach: r6(row.signal.reach),
          composite: r6(row.signal.composite),
          percentile: r6(row.signal_percentile),
        },
        watchlist: row.watchlist,
        farm_steps: farm.get(p.slug) ?? [],
      };
    }),
  };
  return `window.RADAR_DATA = ${JSON.stringify(data)};\n`;
}
