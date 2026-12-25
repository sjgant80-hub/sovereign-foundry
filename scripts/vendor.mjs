// vendor.mjs — the estate cubes, carried into vendor/ byte for byte from the committed blobs of their public repos at
// pinned commits, and recorded with their SHA-256 in vendor/VENDOR.json. The Foundry assembles products from exactly
// these bytes and refuses to assemble if one of them differs from its pin.
//   node scripts/vendor.mjs            copy the pinned blobs from the sibling clones beside this repository, write VENDOR.json
//   node scripts/vendor.mjs --check    every file on disk matches VENDOR.json (and the pinned blob, where the clone is there)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const beside = join(root, '..');
export const SOURCES = [
  { repo: 'sovereign-law', commit: '3c1f14ad', what: 'the cite-or-refuse kernel (Defensible, 25 files) with the docdec PDF reader inside it', tree: { 'kernels/defensible/': 'kernels/defensible/' }, skip: /VERIFY-VENDOR/ },
  { repo: 'sovereign-law', commit: '3c1f14ad', what: 'the data-driven compliance matrix engine', files: { 'src/matrix.mjs': 'kernels/matrix/matrix.mjs' } },
  { repo: 'sovereign-compliance', commit: 'c09be5f', what: 'the adapter that asks the kernel one question per obligation, and the evidence pack', files: { 'src/evidence.mjs': 'src/evidence.mjs' } },
  { repo: 'house-standard', commit: '3f17eeb', what: 'the house kit (tokens, crystal hero, motion) and its ship gate', files: { 'kit/house.css': 'house/house.css', 'kit/house.js': 'house/house.js', 'kit/crystal.js': 'house/crystal.js', 'src/standard.mjs': 'house/standard.mjs' } },
  { repo: 'house-standard', commit: '3f17eeb', what: 'the three house faces', tree: { 'vendor/fonts/': 'fonts/' } },
  { repo: 'sovereign-workbench', commit: '6dc7c1a', what: 'the estate\'s Word reader, with the hashing it stands on', files: { 'src/ingest.mjs': 'workbench/src/ingest.mjs', 'src/canon.mjs': 'workbench/src/canon.mjs', 'vendor/light/sha256.mjs': 'workbench/vendor/light/sha256.mjs' } },
  { repo: 'assertion-store', commit: '890dd17', what: 'the record: one book of proved lines for each company, with the seam that checks each quote; and the coordinator that puts a question to the record, two readers and a person, in that order', files: { 'record/record.mjs': 'store/record/record.mjs', 'record/shelf.mjs': 'store/record/shelf.mjs', 'record/panel.mjs': 'store/record/panel.mjs', 'vendor/seam/assertion.mjs': 'store/vendor/seam/assertion.mjs', 'vendor/seam/crossing.mjs': 'store/vendor/seam/crossing.mjs', 'page/nodecrypto.mjs': 'store/page/nodecrypto.mjs', 'page/lock.mjs': 'store/page/lock.mjs', 'kernel/sha256.mjs': 'store/kernel/sha256.mjs', 'coordinator/box.mjs': 'store/coordinator/box.mjs', 'coordinator/cards.mjs': 'store/coordinator/cards.mjs', 'coordinator/desk.mjs': 'store/coordinator/desk.mjs', 'coordinator/kind.mjs': 'store/coordinator/kind.mjs', 'coordinator/ladder.mjs': 'store/coordinator/ladder.mjs', 'coordinator/measured.mjs': 'store/coordinator/measured.mjs', 'coordinator/readers.js': 'store/coordinator/readers.js', 'coordinator/vendor/femto-cube/law.mjs': 'store/coordinator/vendor/femto-cube/law.mjs' } },
  { repo: 'witness', commit: '6b874a1', what: 'the mutation-gate operators and the hostile-input battery', files: { 'witness.mjs': 'witness/witness.mjs' } },
];

const sha = (b) => createHash('sha256').update(b).digest('hex');
const git = (repo, args) => execFileSync('git', ['-C', join(beside, repo), ...args], { maxBuffer: 64 << 20 });
const blob = (repo, commit, path) => git(repo, ['show', `${commit}:${path}`]);
const listTree = (repo, commit, dir) => git(repo, ['ls-tree', '-r', '--name-only', commit, '--', dir]).toString().split('\n').filter(Boolean);

export function plan() {
  const out = [];
  for (const s of SOURCES) {
    for (const [from, to] of Object.entries(s.files || {})) out.push({ repo: s.repo, commit: s.commit, what: s.what, from, to });
    for (const [dir, to] of Object.entries(s.tree || {})) {
      for (const f of listTree(s.repo, s.commit, dir)) if (!(s.skip && s.skip.test(f))) out.push({ repo: s.repo, commit: s.commit, what: s.what, from: f, to: to + f.slice(dir.length) });
    }
  }
  return out;
}

function vendor() {
  const files = {};
  for (const p of plan()) {
    const bytes = blob(p.repo, p.commit, p.from);
    const dest = join(root, 'vendor', p.to);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
    files[p.to] = { repo: `sjgant80-hub/${p.repo}`, commit: git(p.repo, ['rev-parse', p.commit]).toString().trim(), from: p.from, bytes: bytes.length, sha256: sha(bytes) };
  }
  const note = 'Every file under vendor/ is the committed blob of a public estate repository at the commit named, byte for byte. scripts/vendor.mjs --check verifies it; the Foundry refuses to assemble from a file whose SHA-256 differs.';
  writeFileSync(join(root, 'vendor/VENDOR.json'), JSON.stringify({ format: 'foundry-vendor/1', note, cubes: SOURCES.map(({ repo, commit, what }) => ({ repo: `sjgant80-hub/${repo}`, commit, what })), files }, null, 1) + '\n');
  console.log(`vendored ${Object.keys(files).length} files from ${new Set(SOURCES.map((s) => s.repo)).size} repositories`);
}

const walk = (d, out = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p, out); else out.push(p); } return out; };

function check() {
  const rec = JSON.parse(readFileSync(join(root, 'vendor/VENDOR.json'), 'utf8'));
  const onDisk = walk(join(root, 'vendor')).map((p) => relative(join(root, 'vendor'), p).split('\\').join('/')).filter((p) => p !== 'VENDOR.json');
  const bad = [];
  for (const [to, v] of Object.entries(rec.files)) {
    const dest = join(root, 'vendor', to);
    if (!existsSync(dest)) { bad.push(`${to}: missing`); continue; }
    if (sha(readFileSync(dest)) !== v.sha256) bad.push(`${to}: differs from its pin`);
    const repo = v.repo.split('/')[1];
    if (existsSync(join(beside, repo, '.git'))) { try { if (sha(blob(repo, v.commit, v.from)) !== v.sha256) bad.push(`${to}: the pin differs from ${repo}@${v.commit.slice(0, 7)}`); } catch { bad.push(`${to}: ${repo}@${v.commit.slice(0, 7)} does not hold ${v.from}`); } }
  }
  for (const p of onDisk) if (!rec.files[p]) bad.push(`${p}: in vendor/ but not recorded`);
  console.log(bad.length ? `vendor check FAILED\n  ${bad.join('\n  ')}` : `vendor check: ${Object.keys(rec.files).length} files match their pins`);
  return bad.length === 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) process.exit(check() ? 0 : 1);
  vendor();
}
