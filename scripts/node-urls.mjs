// node-urls.mjs — module addresses for Node: each module's source is written to a temporary folder under its own hash and
// imported from there. (In a browser the loader uses blob: URLs; Node cannot import those, and data: URLs nest each
// module inside the next, which grows without bound.) The folder is removed when the process ends.
import { writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

let dir = null;
export function makeUrl(code) {
  if (!dir) {
    dir = mkdtempSync(join(tmpdir(), 'foundry-mods-'));
    process.on('exit', () => { try { rmSync(dir, { recursive: true, force: true }); } catch { /* the folder goes with the system's clean-up */ } });
  }
  const file = join(dir, `${createHash('sha256').update(code).digest('hex').slice(0, 24)}.mjs`);
  if (!existsSync(file)) writeFileSync(file, code);
  return pathToFileURL(file).href;
}

export default { makeUrl };
