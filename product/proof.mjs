// proof.mjs — the panel where a reader runs the product's gate again, in their own tab, and takes the mint record away.
// What is run and what counts as a match is rerun.mjs; this file only shows it.
import { rerun, recorded, agrees, allAgree } from './rerun.mjs';

const tick = () => new Promise((r) => setTimeout(r, 0));

export function mountProof({ document: d, data, cubes }) {
  const $ = (id) => d.getElementById(id);
  const built = recorded(data.mint);
  const line = (g) => {
    const was = built[g.id], same = agrees(built, g);
    const li = d.createElement('li');
    li.className = same ? 'ok' : 'no';
    li.textContent = `${g.name}: ${g.passed} of ${g.total}${same ? ', as recorded' : `, recorded ${was ? `${was.passed} of ${was.total}` : 'nothing'}`}`;
    return li;
  };
  let busy = false;
  $('rerun').addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    $('rerun').disabled = true;
    const host = $('rerun-out');
    host.textContent = 'Running the gate…';
    try {
      const t = Date.now();
      const results = await rerun(cubes, data.spec, async (list, note) => { host.replaceChildren(ul(list, note)); await tick(); });
      const all = allAgree(built, results);
      const head = d.createElement('p');
      head.textContent = all ? `All ${results.length} match the record, in ${((Date.now() - t) / 1000).toFixed(1)} seconds on this machine.` : 'Something does not match the record.';
      host.replaceChildren(head, ul(results));
      host.dataset.match = all ? 'yes' : 'no';
    } catch (e) { host.textContent = `The gate could not run: ${e.message}`; }
    busy = false;
    $('rerun').disabled = false;
  });
  function ul(list, note) {
    const u = d.createElement('ul');
    u.className = 'checks';
    u.append(...list.map(line));
    if (note) { const li = d.createElement('li'); li.textContent = note; u.append(li); }
    return u;
  }
  $('download-mint').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(data.mint, null, 2)}\n`], { type: 'application/json' }));
    const a = d.createElement('a');
    a.href = url;
    a.download = `${data.spec.slug}-mint.json`;
    d.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
}

export default { mountProof };
