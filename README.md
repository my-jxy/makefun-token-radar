# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/my-jxy/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/my-jxy/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar over a sealed DefiLlama snapshot (2026-11-14): all 614 protocols that record no token, ranked by implied value, with the full 40-protocol watchlist covered.

The ranking comes from a two-dimension model, documented in [MODEL.md](MODEL.md):

- **Value Potential** — what a launch could be worth: per-category calibration of log(mcap/TVL) over the 128 tokenised protocols in the same snapshot, shrunk toward the global median for thin categories.
- **Launch Signal** — why it deserves attention now: Momentum (7d TVL change), Maturity (time running with no token recorded, in bands), Reach (chain count, log-scaled). The signal tilts implied value by at most ±15%, so value stays in charge.

Every rank is explainable in the offline dashboard: score decomposition per protocol, same-category tokenised peers, a value × signal scatter, quadrant filters, and per-protocol farm plans with costs, timing and risks (labelled as inferred where they are inferred). Holdout validation on the tokenised protocols is reported in MODEL.md — including where the model does *not* beat a plain baseline.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

Node 22, standard library only, fully offline and deterministic: two runs produce byte-identical `board.json`, `dashboard/`, `data.js` and `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=104b2ckq&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
