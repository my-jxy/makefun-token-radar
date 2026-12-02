// Token launch radar (token-radar-01): a two-dimension model over the sealed
// DefiLlama snapshot.
//
// The program reads /input/snapshot.json, scores every protocol that records
// no market cap with the model in lib/model.ts (Value Potential calibrated in
// log space per category, Launch Signal from momentum, maturity and reach),
// writes the ranked board to /output/board.json, writes the dashboard's data
// file beside the dashboard, copies dashboard/ and screenshots/ into the
// output, and finishes with the dossier from vendor/makefun-board.ts.
//
// Local run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
// The program is a pure function of the snapshot and the repository files:
// no clocks, no randomness, so the grader's two runs agree byte for byte.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSnapshot, scoreBoard, type ScoredProtocol } from './lib/model.ts';
import { farmSteps } from './lib/farm.ts';
import { dataScript, type ValidationSummary } from './lib/data.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> or --name=<value> out of the arguments, else the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const scored = scoreBoard(snapshot);
const farm = new Map<string, string[]>();
for (const row of scored) farm.set(row.protocol.slug, farmSteps(row.protocol));

interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
}

const board: BoardRow[] = scored.map((row: ScoredProtocol, index: number) => ({
  slug: row.protocol.slug,
  name: row.protocol.name,
  rank: index + 1,
  implied_value_usd: row.implied_value_usd,
  farm_steps: farm.get(row.protocol.slug)!,
}));

/** Refuse to hand in a board the gate would refuse; returns the reason or null. */
function boardIssue(rows: BoardRow[]): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100..4000`;
  const slugs = new Set(rows.map((r) => r.slug));
  if (slugs.size !== rows.length) return 'board holds a duplicate slug';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of rows) if (!known.has(r.slug)) return `board names ${r.slug}, which the snapshot does not`;
  for (const slug of snapshot.watchlist) if (!slugs.has(slug)) return `board misses watchlist protocol ${slug}`;
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i]!;
    if (r.rank !== i + 1) return `row ${r.slug} carries rank ${r.rank} where ${i + 1} belongs`;
    if (!Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `row ${r.slug} carries an implied value outside the gate's range`;
    }
    if (i > 0 && rows[i - 1]!.implied_value_usd < r.implied_value_usd) return `implied value rises at rank ${r.rank}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `row ${r.slug} holds ${r.farm_steps.length} farm steps`;
    for (const step of r.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) return `row ${r.slug} holds a farm step of ${len} trimmed characters`;
    }
  }
  if (rows.length > 1 && rows.every((r) => r.implied_value_usd === rows[0]!.implied_value_usd)) {
    return 'every implied value is the same: the board ranks nothing';
  }
  return null;
}

const issue = boardIssue(board);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

// The holdout summary, when tools/holdout.mjs has written it into the
// repository, rides into the dashboard's methodology so the page quotes the
// same validation numbers as MODEL.md. Absent, the methodology says so.
function readValidation(): ValidationSummary | null {
  const path = join(here, 'validation.json');
  if (!existsSync(path)) return null;
  const raw = JSON.parse(readFileSync(path, 'utf8')) as {
    split: { calibration_size: number; train_size: number; test_size: number };
    models: ValidationSummary['models'];
  };
  return {
    calibration_size: raw.split.calibration_size,
    train_size: raw.split.train_size,
    test_size: raw.split.test_size,
    models: raw.models,
  };
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(snapshot, scored, farm, readValidation()));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }),
);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (${dashboardFiles.length} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
