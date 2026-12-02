// Farm plans, generated per protocol from its snapshot record.
//
// A plan is concrete because its numbers come from the protocol itself: the
// category picks the action profile, the first listed chain sets the gas
// budget, and the TVL tier sets the suggested capital band. Every plan is an
// inferred plan — the snapshot records no official points programme — and the
// first step says so, rather than dressing a guess up as an announcement.

import { formatUsd } from './stats.ts';
import type { Protocol } from './model.ts';

interface ChainCost {
  /** Typical cost of one transaction, as a readable range. */
  gas: string;
  /** One-way bridge cost to reach the chain, when it is not the reader's home chain. */
  bridge: string;
}

const CHAIN_COSTS: Record<string, ChainCost> = {
  Ethereum: { gas: '$6-20', bridge: '$15-40 by bridge' },
  Solana: { gas: '$0.01-0.05', bridge: '$1-5 by bridge' },
  Base: { gas: '$0.05-0.25', bridge: '$1-4 by bridge' },
  Arbitrum: { gas: '$0.10-0.40', bridge: '$1-4 by bridge' },
  Optimism: { gas: '$0.05-0.30', bridge: '$1-4 by bridge' },
  BSC: { gas: '$0.10-0.35', bridge: '$1-3 by bridge' },
  Polygon: { gas: '$0.01-0.05', bridge: '$1-3 by bridge' },
  Avalanche: { gas: '$0.20-0.80', bridge: '$2-6 by bridge' },
  Linea: { gas: '$0.05-0.20', bridge: '$1-4 by bridge' },
  Scroll: { gas: '$0.05-0.25', bridge: '$1-4 by bridge' },
};

const DEFAULT_CHAIN_COST: ChainCost = { gas: '$0.30-1.50', bridge: '$2-8 by bridge' };

export function chainCost(chain: string): ChainCost {
  return CHAIN_COSTS[chain] ?? DEFAULT_CHAIN_COST;
}

export interface TvlTier {
  label: string;
  capital: string;
  weeks: number;
}

/** Capital band and farming horizon follow the protocol's size, not its hype. */
export function tvlTier(tvlUsd: number): TvlTier {
  if (tvlUsd >= 1_000_000_000) return { label: 'anchor tier (TVL above $1B)', capital: '$5,000-25,000', weeks: 12 };
  if (tvlUsd >= 250_000_000) return { label: 'large tier (TVL $250M-1B)', capital: '$2,500-10,000', weeks: 12 };
  if (tvlUsd >= 50_000_000) return { label: 'watchlist tier (TVL $50M-250M)', capital: '$1,000-5,000', weeks: 10 };
  if (tvlUsd >= 10_000_000) return { label: 'growth tier (TVL $10M-50M)', capital: '$400-1,500', weeks: 8 };
  return { label: 'early tier (TVL $5M-10M)', capital: '$150-600', weeks: 8 };
}

export interface CategoryProfile {
  /** The venue phrase used in the steps, e.g. "its lending markets". */
  venue: string;
  /** The first core position, written as an imperative with a {capital} slot. */
  open: string;
  /** The second, compounding action, with a {capital} slot. */
  deepen: string;
  /** The category's characteristic risk, as one clause. */
  risk: string;
}

const PROFILES: Record<string, CategoryProfile> = {
  Dexs: {
    venue: 'its swap pools',
    open: 'Provide {capital} of liquidity to the highest-volume pool in a tight, actively managed range',
    deepen: 'Route a share of your own swaps through the venue weekly so the wallet shows trader history, not only LP history',
    risk: 'impermanent loss if the pair diverges, plus smart-contract risk on the pool contracts',
  },
  Lending: {
    venue: 'its lending markets',
    open: 'Supply {capital} of a blue-chip collateral asset to the main market and keep the position open',
    deepen: 'Borrow 30-40% against the supply and re-supply it once, so both sides of the market record the wallet',
    risk: 'liquidation if collateral falls and the health factor slips, plus oracle and bad-debt risk',
  },
  'Liquid Staking': {
    venue: 'its staking programme',
    open: 'Stake {capital} of the base asset through the protocol and hold the liquid staking receipt',
    deepen: 'Deploy the receipt token into one integrated money market or pool so the position counts twice',
    risk: 'slashing and depeg risk on the receipt token, plus withdrawal-queue delays on exit',
  },
  Bridge: {
    venue: 'its bridge routes',
    open: 'Bridge {capital} across its busiest corridor in both directions over separate days',
    deepen: 'Leave a working balance on the far chain and bridge back monthly so the wallet reads as a repeat user',
    risk: 'bridge contract and relay risk, the highest-loss category in DeFi history, plus slow finality on some routes',
  },
  'Canonical Bridge': {
    venue: 'its canonical bridge',
    open: 'Bridge {capital} to the chain it serves and keep the funds working there for the season',
    deepen: 'Use the destination chain weekly (swaps, a deposit, a vote) so the bridged balance reads as residence, not transit',
    risk: 'bridge contract risk and the destination chain\u2019s own sequencer and exit-window delays',
  },
  Yield: {
    venue: 'its yield vaults',
    open: 'Deposit {capital} into the flagship vault and hold the share token for the full season',
    deepen: 'Split a second tranche into the next-largest vault so the wallet spans the product line',
    risk: 'strategy and underlying-venue risk inside the vault, plus share-price drawdowns in stressed markets',
  },
  'Yield Aggregator': {
    venue: 'its aggregator vaults',
    open: 'Deposit {capital} into the largest auto-compounding vault and leave compounding untouched',
    deepen: 'Rotate a smaller tranche between two vaults quarterly as rates move, recording active management',
    risk: 'stacked risk: the aggregator, the underlying farm and the reward token can each fail independently',
  },
  Derivatives: {
    venue: 'its derivatives venue',
    open: 'Post {capital} as margin and trade small, hedged positions with strict size limits',
    deepen: 'Keep a weekly trading cadence with both long and short legs so the record shows a real trader',
    risk: 'liquidation on leverage and funding-rate bleed; this profile can lose capital fastest of any here',
  },
  CDP: {
    venue: 'its CDP vaults',
    open: 'Open a vault with {capital} of collateral and mint the stablecoin at a conservative ratio',
    deepen: 'Put the minted stablecoin to work in one partner pool so both the vault and the stablecoin record the wallet',
    risk: 'liquidation at the collateral ratio floor, plus stablecoin depeg and oracle risk',
  },
  RWA: {
    venue: 'its real-world-asset pools',
    open: 'Allocate {capital} to the shortest-duration asset pool that accepts your jurisdiction',
    deepen: 'Roll the position at each maturity instead of exiting, building a full-season holding record',
    risk: 'issuer, custody and legal-enforceability risk off-chain, plus long lock-ups with thin secondary exits',
  },
  'Risk Curators': {
    venue: 'its curated vaults',
    open: 'Deposit {capital} into the largest curator vault whose mandate you can read end to end',
    deepen: 'Add a second curator\u2019s vault in the same interface to diversify the management risk',
    risk: 'curator allocation risk: your deposit inherits every market the curator chose, including the worst one',
  },
  'Onchain Capital Allocator': {
    venue: 'its allocation vaults',
    open: 'Deposit {capital} into the flagship allocation vault and hold through a full rebalancing cycle',
    deepen: 'Track the allocator\u2019s public rebalances and mirror one manually so the wallet shows engaged capital',
    risk: 'allocator strategy risk across every downstream venue it routes to, plus vault share illiquidity',
  },
  Launchpad: {
    venue: 'its launch platform',
    open: 'Commit {capital} across the season\u2019s sales rather than a single launch, keeping each ticket modest',
    deepen: 'Hold and use one launched token instead of flipping every allocation, so the record shows a participant',
    risk: 'launched tokens routinely fall 80% or more; treat every ticket as spent, plus sale-contract risk',
  },
  Chain: {
    venue: 'its chain',
    open: 'Bridge {capital} onto the chain and keep it deployed in the chain\u2019s own first-party apps',
    deepen: 'Transact weekly across at least three native apps (a swap, a deposit, a mint) to build an on-chain footprint',
    risk: 'ecosystem risk: a young chain\u2019s bridge, sequencer and thin liquidity can each strand funds',
  },
  Payments: {
    venue: 'its payment rails',
    open: 'Route {capital} of real payment volume through the protocol across the season, in natural amounts',
    deepen: 'Keep a standing balance in its account product so the wallet reads as a customer, not a passer-by',
    risk: 'custody and off-ramp counterparty risk, plus account freezes under payment compliance checks',
  },
  'Prediction Market': {
    venue: 'its prediction markets',
    open: 'Trade {capital} across at least ten markets with researched positions, sized small per market',
    deepen: 'Provide liquidity on two long-dated markets so the record shows both trader and maker activity',
    risk: 'positions settle to zero on the wrong side; event and resolution-oracle risk on top of contract risk',
  },
  'Basis Trading': {
    venue: 'its basis vaults',
    open: 'Deposit {capital} into the flagship delta-neutral vault and hold through a full funding cycle',
    deepen: 'Add a second tranche only after one full cycle settles, so the record spans two rate regimes',
    risk: 'funding can flip negative for weeks, plus exchange counterparty risk inside the hedge legs',
  },
  Indexes: {
    venue: 'its index products',
    open: 'Buy and hold {capital} of the flagship index token for the full season',
    deepen: 'Mint a second tranche directly from the protocol rather than a secondary market, recording issuer interaction',
    risk: 'tracking and rebalancing drag versus the underlying basket, plus issuer contract risk',
  },
  Privacy: {
    venue: 'its privacy pools',
    open: 'Deposit {capital} into the main shielded pool in ordinary, varied amounts and hold notes across the season',
    deepen: 'Make periodic shielded transfers between your own wallets so the record shows real usage, not a single deposit',
    risk: 'regulatory and compliance exposure is materially higher here; keep records and expect exchange friction on exit',
  },
};

/** Generic profile for categories without a hand-written one, built from the name. */
function genericProfile(category: string | null): CategoryProfile {
  const label = category ?? 'its';
  return {
    venue: `its ${label.toLowerCase()} markets`,
    open: 'Commit {capital} to the protocol\u2019s flagship market and keep the position open for the season',
    deepen: 'Use a second product surface in the same protocol monthly so the wallet spans more than one contract',
    risk: 'smart-contract risk on unaudited or freshly upgraded contracts, plus thin exit liquidity at this size',
  };
}

export function categoryProfile(category: string | null): CategoryProfile {
  return (category !== null && PROFILES[category]) || genericProfile(category);
}

/**
 * The farm plan for one protocol: six steps, each carrying a number a reader
 * can budget against — capital, gas, weeks, minutes — and the last two steps
 * price the plan and name its risk. Deterministic in the protocol's record.
 */
export function farmSteps(p: Protocol): string[] {
  const profile = categoryProfile(p.category);
  const tier = tvlTier(p.tvl_usd);
  const primaryChain = p.chains[0] ?? 'Ethereum';
  const cost = chainCost(primaryChain);
  const chainList = p.chains.slice(0, 3).join(', ');
  const fill = (template: string): string => template.replace('{capital}', tier.capital);
  return [
    `Inferred plan: ${p.name} records no token in this snapshot and publishes no official points programme here, so this is a modelled plan, not an announcement. Prepare a wallet on ${primaryChain} and budget ${cost.gas} per transaction.`,
    `${fill(profile.open)} on ${primaryChain}; ${p.name} sits in the ${tier.label} with ${formatUsd(p.tvl_usd)} of TVL, so this band keeps the position meaningful without dominating the wallet.`,
    `${fill(profile.deepen)}. Activity spans ${chainList}${p.chains.length > 3 ? ` and ${p.chains.length - 3} more chains` : ''}; if you must move funds in, expect ${cost.bridge}.`,
    `Hold the position for about ${tier.weeks} weeks with one maintenance session a week (about 15 minutes: check ranges, health factors and balances). Sporadic weekly use over a season reads as a user; a single burst in one day does not.`,
    `Cost it honestly: gas runs ${cost.gas} a transaction on ${primaryChain}, bridging in costs ${cost.bridge}, and the capital is locked for the ${tier.weeks}-week season, so price the plan at the gas plus the opportunity cost of ${tier.capital} idle elsewhere.`,
    `Risk before size: the standing dangers are ${profile.risk}. Keep any single protocol under a fifth of the farming budget and withdraw to a hardware wallet if TVL falls by half in a week.`,
  ];
}
