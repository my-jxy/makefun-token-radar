# Token Launch Radar — the model

Snapshot: DefiLlama protocols as of 2026-11-14 (758 protocols at or above $5M TVL). Board: the 614 protocols that record no market cap, ranked by implied value, watchlist coverage 40/40. Everything below is computed from that one sealed file; the program (`main.ts`, `lib/`) is a pure function of it — no clocks, no randomness — and two runs were verified byte-identical (board.json sha256 `a511fe39…`, dossier.json sha256 `0c659edb…` at stage one).

## Two dimensions, kept separate

The design splits one muddled question into two:

- **Value Potential** — what a launch could be worth if the protocol's record stayed as it is.
- **Launch Signal** — why the protocol deserves attention now.

### Value Potential: log-space category calibration with shrinkage

Calibration set: the snapshot's protocols whose token already trades with a positive recorded market cap — 128 of the 144 records that carry a market-cap field (16 carry a zero cap and cannot enter a log ratio; they are listed in `validation.json`).

For each tokenised protocol, take `log(mcap_usd / tvl_usd)`. Per category, take the **median** of that log ratio, then shrink it toward the global median with a pseudo-count K = 6:

```
shrunk(category) = (n * median_category + K * median_global) / (n + K)
value_potential  = tvl_usd * exp(shrunk(category))
```

Log space is the point: raw mcap/TVL multiples have a long right tail, and a raw median lets one outsized listing drag a category. The global median multiple across the calibration set is **0.214×** TVL. A category with two members keeps only 2/(2+6) = 25% of its own deviation from that global centre; a category with 15 members (Lending) keeps 71%. Categories with no tokenised member fall back to the global median.

### Launch Signal: momentum, maturity, reach

Three sub-scores in [0, 1], none of which uses raw TVL as an input (TVL only sets the size tier quoted in farm plans):

- **Momentum** (weight 0.40): the percentile of `change_7d` across the board; an unreported change scores the neutral 0.5.
- **Maturity** (weight 0.35): years DefiLlama has tracked the protocol (`listed_at` to the snapshot's `as_of`), banded: <0.5y → 0.15, <1y → 0.35, <2y → 0.55, <3y → 0.75, <5y → 0.90, ≥5y → 1.00; unreported → 0.30.
- **Reach** (weight 0.25): `log(1 + chain count)` divided by the same quantity for the widest footprint on the board.

The composite's percentile across the board is `p`.

### Implied value and rank

```
implied_value_usd = round(value_potential * (1 + 0.15 * (2p - 1)))
```

The signal can tilt a value by at most ±15%, so the ranking stays a value ranking first and a timing ranking second. Rows sort by implied value descending (ties: raw value descending, then slug), and ranks are exactly 1..N in that order, which makes implied value non-increasing in rank by construction.

## Holdout validation (tools/holdout.mjs, results in validation.json)

Method: the 128 usable tokenised protocols, stratified by category — within each category, slug order, every third protocol held out. Train 97, test 31. Three tiers fitted on train only:

| Model | log-MAE ↓ | Spearman ↑ | Top-20 overlap ↑ |
| --- | --- | --- | --- |
| Global median baseline | 1.471980 | 0.583468 | 0.75 |
| Category log calibration (shrunk) | 1.460550 | 0.573790 | 0.75 |
| Category calibration + signal tilt | 1.449551 | 0.573387 | 0.75 |

Read honestly: on a 31-protocol test set the three tiers are within noise of each other. Category calibration and the signal tilt each shave a little off log-MAE (a log-MAE of 1.45 means a typical prediction lands within a factor of about e^1.45 ≈ 4.3 of the recorded cap — this is a coarse instrument, and the dashboard says so). Spearman moves the other way by a hundredth. The tiers are kept because their structure is the claim — per-category economics, bounded signal — not because this holdout proves them superior. Top-20 overlap of 0.75 across all tiers says the model's head of the ranking agrees with the market's head far better than its tail does, which is where a radar earns its keep.

## Farm plans

Plans are generated per protocol (`lib/farm.ts`): the category picks an action profile (LP ranges for Dexs, supply-and-borrow for Lending, stake-and-deploy for Liquid Staking, and so on, with a generic profile for the rest), the first listed chain sets the gas and bridge budget from a fixed cost table, and the TVL tier sets the suggested capital band ($150-600 early tier up to $5,000-25,000 anchor tier) and season length (8-12 weeks). Every plan carries six steps: an opener that labels it an inferred plan (the snapshot records no official points programme), two position steps, a cadence step, a cost step and a risk step naming the category's characteristic failure mode. All 614 plans pass the gate's shape: 3-12 steps, each 20-600 characters once trimmed.

## Data boundaries — what this model cannot say

- **One cross-section cannot backtest a launch.** The snapshot has no future in it, so nothing here is, or claims to be, a measured probability that any protocol issues a token, or when. The holdout measures reproduction of already-trading market caps — a different question, answered honestly.
- **Survivorship bias is built into the calibration set.** It holds only protocols that did launch and kept a market cap. Protocols that launched and died, or never launched, are invisible to it, so category multiples are, if anything, optimistic.
- **The record is DefiLlama's, not proof.** A protocol on this board *records no token* (and no market cap) in the snapshot; some rows are versioned deployments or chain-specific instances of protocols whose token trades under another record. The board ranks the record it was given, under that wording.
- **TVL is a stock, not a flow.** A single TVL figure cannot distinguish sticky deposits from mercenary capital passing through; the 7-day change is the only motion the snapshot offers, and it is one week wide.
