// assets.mjs — the style a product carries: the house stylesheet with the three faces inlined as data, so a product is one
// file that needs nothing else, and the product's own console styles. The Foundry page builder and the command line both
// use this, so the bytes are the same wherever a product is built.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function houseCss(base) {
  const css = readFileSync(join(base, 'vendor/house/house.css'), 'utf8');
  return css.replace(/url\('vendor\/fonts\/([^']+\.woff2)'\)/g, (m, path) => `url('data:font/woff2;base64,${readFileSync(join(base, 'vendor/fonts', path)).toString('base64')}')`);
}

export function assets(base) {
  return { house: houseCss(base), product: readFileSync(join(base, 'product/product.css'), 'utf8') };
}
