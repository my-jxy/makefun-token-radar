// Stratified holdout validation of the value model over the snapshot's
// tokenised protocols — the only ground truth a single sealed snapshot
// offers. Within each category the protocols are sorted by slug and every
// third one is held out, deterministically; the three model tiers are fitted
// on the remaining two thirds and compared on the held-out set by log-space
// mean absolute error, Spearman rank correlation and top-20 overlap.
//
// This measures how well the model reproduces the market caps of protocols
// whose tokens already trade. It cannot, and does not, claim accuracy at
// predicting future launches: one cross-section has no future in it.
//
// Run: node tools/holdout.mjs [path-to-snapshot.json]
// Writes validation.json beside main.ts and prints the table it contains.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calibrate, isTokenised, launchSignals, parseSnapshot, valuePotential } from '../lib/model.ts';
import { median, percentileOf, spearman } from '../lib/stats.ts';

const here = dirname(fileURLToPath(import.meta.url));
const snapshotPath = process.argv[2] ?? join(here, '..', '..', '..', 'token-radar-01-kit', 'input', 'snapshot.json');
const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));

const withMcap = snapshot.protocols.filter((p) => p.mcap_usd !== null);
const usable = withMcap.filter(isTokenised);
const excluded = withMcap.filter((p) => !isTokenised(p)).map((p) => p.slug);

/** Stratified split: per category, slug order, every third protocol held out. */
function split(protocols) {
  const groups = new Map();
  for (const p of protocols) {
    const key = p.category ?? 'Uncategorised';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const train = [];
  const test = [];
  for (const key of [...groups.keys()].sort()) {
    const members = groups.get(key).sort((a, b) => (a.slug < b.slug ? -1 : 1));
    members.forEach((p, i) => (i % 3 === 2 ? test : train).push(p));
  }
  return { train, test };
}

const { train, test } = split(usable);
const trainCal = calibrate(train);
const trainGlobal = { globalLogRatio: median(train.map((p) => Math.log(p.mcap_usd / p.tvl_usd))), byCategory: new Map(), size: train.length };
const signals = launchSignals(usable, snapshot.as_of);
const composites = usable.map((p) => signals.get(p.slug).composite);

const MODELS = {
  global_median: (p) => p.tvl_usd * Math.exp(trainGlobal.globalLogRatio),
  category_log: (p) => valuePotential(trainCal, p),
  category_plus_signal: (p) => {
    const pct = percentileOf(signals.get(p.slug).composite, composites);
    return valuePotential(trainCal, p) * (1 + 0.15 * (2 * pct - 1));
  },
};

function evaluate(predict) {
  const preds = test.map(predict);
  const actuals = test.map((p) => p.mcap_usd);
  const logMae = preds.reduce((sum, pred, i) => sum + Math.abs(Math.log(pred) - Math.log(actuals[i])), 0) / test.length;
  const rho = spearman(preds, actuals);
  const k = Math.min(20, test.length);
  const topPred = new Set(test.map((p, i) => [preds[i], p.slug]).sort((a, b) => b[0] - a[0]).slice(0, k).map(([, slug]) => slug));
  const topActual = new Set(test.map((p) => [p.mcap_usd, p.slug]).sort((a, b) => b[0] - a[0]).slice(0, k).map(([, slug]) => slug));
  const overlap = [...topPred].filter((slug) => topActual.has(slug)).length / k;
  return { log_mae: round6(logMae), spearman: round6(rho), top20_overlap: round6(overlap) };
}

function round6(v) {
  return Math.round(v * 1e6) / 1e6;
}

const models = {};
for (const [name, predict] of Object.entries(MODELS)) models[name] = evaluate(predict);

const result = {
  snapshot_as_of: snapshot.as_of,
  split: {
    method: 'stratified by category; slug order within category; every third protocol held out',
    with_market_cap: withMcap.length,
    calibration_size: usable.length,
    excluded_nonpositive: excluded,
    train_size: train.length,
    test_size: test.length,
  },
  metrics: ['log_mae (lower is better)', 'spearman (higher is better)', 'top20_overlap (higher is better)'],
  models,
  boundary:
    'One sealed cross-section: the holdout measures reproduction of already-trading market caps, not launch prediction. Category medians carry survivorship bias — the calibration set holds only protocols that did launch and kept a market cap.',
};

writeFileSync(join(here, '..', 'validation.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
