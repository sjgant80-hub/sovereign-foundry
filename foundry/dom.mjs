// dom.mjs — the few helpers the Foundry's page builds its interface with. Text goes in as text nodes, never as markup.
//   maker(document)                     → el(tag, attrs, ...children)
//   download(document, name, data, type)  hands a person a file made in this tab
//   paint()                             → lets the browser draw before the next piece of work
export const maker = (d) => function el(tag, attrs = {}, ...kids) {
  const n = d.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : d.createTextNode(String(c)));
  return n;
};

export function download(d, name, data, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = d.createElement('a');
  a.href = url;
  a.download = name;
  d.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const paint = () => new Promise((r) => setTimeout(r, 0));

export default { maker, download, paint };
