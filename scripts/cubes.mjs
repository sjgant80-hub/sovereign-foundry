// cubes.mjs — reads the module files from disk for the command line and the page builder. The closure of each entry is
// walked from its imports, so nothing is listed twice and nothing is missed.
//   closure(root, entries) → { path: source }   every file the entries reach
//   root()                 → the folder of this repository
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { depsOf } from '../src/loader.mjs';

export const root = () => resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function closure(base, entries) {
  const out = {};
  const add = (p) => {
    if (out[p] !== undefined) return;
    out[p] = readFileSync(join(base, p), 'utf8');
    for (const d of depsOf(p, out[p])) add(d);
  };
  for (const e of entries) add(e);
  return out;
}
