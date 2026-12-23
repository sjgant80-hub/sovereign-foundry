#!/usr/bin/env node
// gates.mjs — the witness mutation gate on the Foundry's own decision code, and the record of it in data/gates.json.
//   node scripts/gates.mjs --witness <witness.mjs> [--only <file>] [--jobs n] [--check]
//   --list     the gated files as JSON, for the CI matrix
//   --record   check the committed record lists every gated file, each CLEAN
// A planted bug that loops is stopped after five minutes; witness refuses to score if that is close to the tests' own time.
// witness rewrites the file it gates while it runs, so every file is gated in its own throwaway copy of the repository.
// --check (CI) also fails when the counts differ from the committed record. Nothing is exempted.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { root } from './cubes.mjs';

export const GATED = [
  ['src/spec.mjs', ['test/spec.test.mjs']],
  ['src/quotes.mjs', ['test/bytes.test.mjs']],
  ['src/zip.mjs', ['test/bytes.test.mjs']],
  ['src/receipt.mjs', ['test/bytes.test.mjs']],
  ['src/loader.mjs', ['test/loader.test.mjs']],
  ['src/docs.mjs', ['test/docs.test.mjs', 'test/engine.test.mjs']],
  ['src/strict.mjs', ['test/engine.test.mjs']],
  ['src/checks.mjs', ['test/engine.test.mjs']],
  ['src/mutate.mjs', ['test/engine.test.mjs']],
  ['src/assemble.mjs', ['test/assemble.test.mjs']],
  ['product/flow.mjs', ['test/flow.test.mjs']],
  ['product/report.mjs', ['test/product.test.mjs']],
  ['product/rerun.mjs', ['test/rerun.test.mjs']],
  ['product/page.mjs', ['test/product.test.mjs', 'test/assemble.test.mjs']],
  ['foundry/check.mjs', ['test/check.test.mjs']],
  ['foundry/helpers.mjs', ['test/helpers.test.mjs']],
  ['foundry/page.mjs', ['test/page.test.mjs']],
  ['scripts/foundry.mjs', ['test/cli.test.mjs']],
];
export const NOT_GATED = {
  'src/prove.mjs': 'the proof battery is the test each product is gated by; its strength is what the code gate measures, planting every bug it can in the decision code and requiring the battery to notice each one',
  'src/engine.mjs': 'no operator to flip',
  'foundry/boot.mjs, build.mjs, dom.mjs, editor.mjs; product/boot.mjs, console.mjs, proof.mjs': 'screen code, held by the real-browser walk (scripts/walk.mjs); its decisions live in the gated helpers, flow and rerun files',
  'scripts other than foundry.mjs': 'the build and check tools',
  'vendor/**': 'the files of public repositories byte for byte, pinned by SHA-256; each repository gates its own logic',
};

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
const base = root();
const RECORD = join(base, 'data/gates.json');
const committed = () => (existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : { files: {} });

if (args.includes('--list')) { console.log(JSON.stringify(GATED.map(([f]) => f))); process.exit(0); }
if (args.includes('--record')) {
  const g = committed(), rows = Object.values(g.files || {});
  const same = JSON.stringify(Object.keys(g.files || {}).sort()) === JSON.stringify(GATED.map(([f]) => f).sort());
  const ok = same && g.clean === true && rows.every((f) => f.clean === true && f.total > 0) && g.total === rows.reduce((a, f) => a + f.total, 0) && g.killed === rows.reduce((a, f) => a + f.killed, 0);
  console.log(ok ? `the gate record lists all ${rows.length} gated files, each CLEAN: ${g.killed}/${g.total}` : 'the gate record is incomplete, not clean, or its totals are not its files\'');
  process.exit(ok ? 0 : 1);
}

const witness = opt('--witness'), only = opt('--only'), check = args.includes('--check');
if (!witness || !existsSync(witness)) { console.error('usage: node scripts/gates.mjs --witness <witness.mjs> [--only <file>] [--jobs n] [--check]'); process.exit(2); }

const SKIP = new Set(['.git', '.scratch', 'node_modules']);
function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'foundry-gate-'));
  cpSync(base, dir, { recursive: true, filter: (from) => !relative(base, from).split(sep).some((p) => SKIP.has(p)) });
  return dir;
}

function gate(file, tests) {
  const dir = copy();
  return new Promise((done) => {
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const child = spawn(process.execPath, [resolve(witness), 'mutate', file, '--cap', '100000', '--timeout', '300000', '--test', 'node', '--test', ...tests], { cwd: dir, env });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', () => {
      rmSync(dir, { recursive: true, force: true });
      let j = null;
      try { j = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { j = null; }
      done(j ? { total: j.total, killed: j.killed, ignored: (j.ignored || []).length, clean: j.clean === true, survived: j.survived || [], why: j.reason } : { total: 0, killed: 0, ignored: 0, clean: false, survived: [], why: err.slice(-400) });
    });
  });
}

const todo = GATED.filter(([f]) => !only || only.split(',').includes(f));
const was = committed();
// a file no longer gated is dropped from the record, never kept as a pass
const files = Object.fromEntries(Object.entries(was.files).filter(([f]) => GATED.some(([g]) => g === f)));
let bad = 0, next = 0;
const jobs = Math.max(1, Number(opt('--jobs')) || 1);
async function worker() {
  while (next < todo.length) {
    const [file, tests] = todo[next++];
    const t = Date.now();
    const r = await gate(file, tests);
    const got = { total: r.total, killed: r.killed, ignored: r.ignored, clean: r.clean };
    const old = was.files[file];
    const drift = check && (!old || old.total !== got.total || old.killed !== got.killed || (old.ignored || 0) !== got.ignored);
    if (!got.clean || drift) bad++;
    console.log(`${got.clean ? 'CLEAN' : 'NOT CLEAN'} ${got.killed}/${got.total}  ${file}  (${((Date.now() - t) / 1000).toFixed(0)}s)${drift ? '  differs from data/gates.json' : ''}`);
    if (!got.clean) { if (r.why) console.log(`  ${r.why}`); for (const s of r.survived) console.log(`  survivor: line ${s.line} ${s.mutation} :: ${String(s.snippet).trim().slice(0, 150)}`); }
    files[file] = got;
  }
}
await Promise.all(Array.from({ length: jobs }, worker));
if (!check) {
  const rows = Object.values(files), total = rows.reduce((a, f) => a + f.total, 0), killed = rows.reduce((a, f) => a + f.killed, 0);
  const ordered = Object.fromEntries(GATED.filter(([f]) => files[f]).map(([f]) => [f, files[f]]));
  mkdirSync(join(base, 'data'), { recursive: true });
  writeFileSync(RECORD, `${JSON.stringify({ witness: 'sjgant80-hub/witness at 6b874a1', total, killed, clean: rows.length === GATED.length && rows.every((f) => f.clean), files: ordered, notGated: NOT_GATED }, null, 1)}\n`);
  console.log(`${killed}/${total} across ${rows.length} of ${GATED.length} files`);
}
process.exit(bad ? 1 : 0);
