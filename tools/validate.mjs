// Gate self-check for a built output directory, item by item against
// RULES.txt. Prints one PASS/FAIL line per check and exits 1 on any FAIL.
//
// Run: node tools/validate.mjs [output-dir] [path-to-snapshot.json]
// Defaults: out/ beside the repository root, and the kit's snapshot.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const outDir = process.argv[2] ?? join(root, 'out');
const snapshotPath = process.argv[3] ?? join(root, '..', '..', 'token-radar-01-kit', 'input', 'snapshot.json');

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures += 1;
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}\n`);
}

const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const knownSlugs = new Set(snapshot.protocols.map((p) => p.slug));

// ---- board.json -------------------------------------------------------------
const boardPath = join(outDir, 'board.json');
const boardBytes = statSync(boardPath).size;
check('board.json size <= 8 MiB', boardBytes <= 8 * 1024 * 1024, `${boardBytes} bytes`);
const board = JSON.parse(readFileSync(boardPath, 'utf8'));
const rows = Array.isArray(board) ? board : board.rows;
check('board rows within 100..4000', Array.isArray(rows) && rows.length >= 100 && rows.length <= 4000, `${rows?.length} rows`);

const slugs = rows.map((r) => r.slug);
check('slugs unique', new Set(slugs).size === slugs.length);
check('slugs all in snapshot', slugs.every((s) => knownSlugs.has(s)));
const covered = snapshot.watchlist.filter((s) => new Set(slugs).has(s));
check('watchlist coverage 40/40', covered.length === snapshot.watchlist.length, `${covered.length}/${snapshot.watchlist.length}`);

const byRank = [...rows].sort((a, b) => a.rank - b.rank);
check('ranks exactly 1..N', byRank.every((r, i) => r.rank === i + 1));
check(
  'implied values positive integers <= 1e14',
  rows.every((r) => Number.isInteger(r.implied_value_usd) && r.implied_value_usd > 0 && r.implied_value_usd <= 1e14),
);
check('implied non-increasing as rank ascends', byRank.every((r, i) => i === 0 || byRank[i - 1].implied_value_usd >= r.implied_value_usd));
check('implied not all equal', rows.length < 2 || rows.some((r) => r.implied_value_usd !== rows[0].implied_value_usd));
check('names non-empty', rows.every((r) => typeof r.name === 'string' && r.name.length > 0));

let stepIssue = '';
for (const r of rows) {
  if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) {
    stepIssue = `${r.slug}: ${r.farm_steps?.length} steps`;
    break;
  }
  const bad = r.farm_steps.find((s) => typeof s !== 'string' || s.trim().length < 20 || s.trim().length > 600);
  if (bad !== undefined) {
    stepIssue = `${r.slug}: a step trims to ${bad.trim().length} chars`;
    break;
  }
}
check('farm_steps 3..12 steps, each 20..600 trimmed chars', stepIssue === '', stepIssue);

// ---- dashboard/ ---------------------------------------------------------------
function walk(dir, prefix = '') {
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files.push(...walk(path, `${prefix}${name}/`));
    else files.push({ rel: `${prefix}${name}`, path, size: statSync(path).size });
  }
  return files;
}

const dashDir = join(outDir, 'dashboard');
const dashFiles = existsSync(dashDir) ? walk(dashDir) : [];
const dashBytes = dashFiles.reduce((sum, f) => sum + f.size, 0);
check('dashboard holds index.html', dashFiles.some((f) => f.rel === 'index.html'));
check('dashboard holds >= 1 css and >= 1 js', dashFiles.some((f) => f.rel.endsWith('.css')) && dashFiles.some((f) => f.rel.endsWith('.js')));
check('dashboard within 400 files and 4 MiB', dashFiles.length <= 400 && dashBytes <= 4 * 1024 * 1024, `${dashFiles.length} files, ${dashBytes} bytes`);
process.stdout.write(`INFO  dashboard source total ${dashBytes} bytes (dossier shows it whole under 65536)\n`);

let urlIssue = '';
for (const f of dashFiles) {
  const text = readFileSync(f.path, 'utf8');
  if (f.rel.endsWith('.html')) {
    const attr = text.match(/(?:href|src|action)\s*=\s*["']https?:\/\//i);
    const style = text.match(/<style[^>]*>[^<]*https?:\/\//i);
    if (attr || style) urlIssue = `${f.rel}: network address in an attribute or style body`;
  } else if (f.rel.endsWith('.css')) {
    if (/https?:\/\//i.test(text)) urlIssue = `${f.rel}: network address in CSS`;
  } else if (f.rel.endsWith('.js') || f.rel.endsWith('.mjs')) {
    if (/(?:import|export|require)[^;\n]*["']https?:\/\//i.test(text) || /import\s*\(\s*["']https?:\/\//i.test(text)) {
      urlIssue = `${f.rel}: network address in an import`;
    }
  }
  if (urlIssue) break;
}
check('dashboard names no http(s) address where the gate looks', urlIssue === '', urlIssue);

// ---- screenshots/ -------------------------------------------------------------
function imageSize(path) {
  const buf = readFileSync(path);
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return { kind: 'png', width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let at = 2;
    while (at + 9 < buf.length) {
      if (buf[at] !== 0xff) break;
      const marker = buf[at + 1];
      const len = buf.readUInt16BE(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { kind: 'jpeg', width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5), bytes: buf.length };
      }
      at += 2 + len;
    }
  }
  return null;
}

const shotsDir = join(outDir, 'screenshots');
const shotNames = existsSync(shotsDir) ? readdirSync(shotsDir).filter((n) => !n.startsWith('.')) : [];
check('screenshots count 3..4', shotNames.length >= 3 && shotNames.length <= 4, `${shotNames.length} images`);
for (const name of shotNames) {
  const info = imageSize(join(shotsDir, name));
  if (info === null) {
    check(`screenshot ${name} is a whole PNG or JPEG`, false);
    continue;
  }
  const long = Math.max(info.width, info.height);
  const short = Math.min(info.width, info.height);
  check(
    `screenshot ${name} within caps`,
    info.bytes <= 512 * 1024 && long <= 1440 && short >= 800,
    `${info.kind} ${info.width}x${info.height}, ${info.bytes} bytes`,
  );
}

// ---- dossier.json ---------------------------------------------------------------
const { buildDossier } = await import('../vendor/makefun-board.ts');
const dossierPath = join(outDir, 'dossier.json');
const dossierBytes = statSync(dossierPath).size;
check('dossier size <= 1.5 MiB', dossierBytes <= 1.5 * 1024 * 1024, `${dossierBytes} bytes`);
const rebuilt = Buffer.from(buildDossier(outDir, { text_max_bytes: 65536, screenshots: { max: 4, max_bytes: 524288 }, dashboard: { max_files: 400, max_bytes: 4194304 } }));
check('dossier matches buildDossier output byte for byte', rebuilt.equals(readFileSync(dossierPath)));

process.stdout.write(failures === 0 ? 'ALL CHECKS PASSED\n' : `${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
