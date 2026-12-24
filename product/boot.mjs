// boot.mjs — starts a product's page: the console, the proof panel and the crystal, whose faces are the obligations.
import { mountConsole } from './console.mjs';
import { mountProof } from './proof.mjs';
import { mount } from '../vendor/house/crystal.js';

export function start({ cubes, data, document: d }) {
  // the two readers that answer a question run in a thread of their own, started from the text this page carries
  const readers = () => new Worker(URL.createObjectURL(new Blob([cubes['vendor/store/coordinator/readers.js']], { type: 'text/javascript' })), { type: 'module' });
  const app = mountConsole({ document: d, data, readers });
  mountProof({ document: d, data, cubes });
  const crystal = d.getElementById('crystal') && mount(d.getElementById('crystal'), { energy: 0.7, centre: () => [0, 0, 0] });   // its canvas is sized beside the words (product.css)
  if (crystal) crystal.setFaces(data.spec.obligations.slice(0, 32).map((o) => (data.mint.rows[o.id]?.ok ? 1 : 2)));
  // served over https, the product installs and works offline; opened from disk it needs neither
  if (location.protocol === 'https:') {
    const link = d.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.webmanifest';
    d.head.append(link);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  globalThis.FOUNDRY_PRODUCT = { app, data };
  d.documentElement.dataset.ready = 'yes';
}

export default { start };
