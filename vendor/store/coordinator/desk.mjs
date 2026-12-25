// desk.mjs — the page's end of the readers. It starts their worker (readers.js), hands it the open pages and the questions, and brings lines back. The page never waits on it and no word of a page leaves the browser:
// the worker's only requests are for the readers' own files, from an address on this site.
//   desk({ start, base, request }) start(): a Worker running readers.js     base: the address the readers' files are at     request(url): told of each request the worker is about to make
//     .files(pages, onRecord)      → null when there is nothing to read, else { pages, set, kept, list, text(where), look(question, onProgress), read(question, id) }: these pages, and the readers over them.
//                                    onRecord: the record's lines on pages that are not open (ladder.mjs), read with them     pages, kept: how many of each
//                                    set: twelve letters that stand for exactly these pages and these words. A question is always put to the pages it was asked of, whatever is opened meanwhile
//     .open(onProgress)            opens both readers     .isOpen()     .kept(): whether their files are in this browser already
//   setOf(pages, digest)
export const READERS = Object.freeze({ megabytes: 152, cache: 'privilege-models-r4', last: 'reader-2/reader_int8.3.bin', base: '/privilege/models/' });     // held to models.json by desk.test.mjs
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export async function setOf(pages, digest = sha256) {
  const marks = await Promise.all(pages.map(async (p) => `${p.where} ${await digest(p.text)}`));
  return (await digest(marks.sort().join('\n'))).slice(0, 12);
}

export function desk({ start, base = READERS.base, request = () => {} } = {}) {
  let worker = null, open = false, holds = '', queue = Promise.resolve(), n = 0; const wait = new Map();     // holds: the mark of what the worker has
  const at = () => new URL(base, globalThis.location.href).href;
  const stop = (why) => { for (const p of wait.values()) p.no(new Error(why)); wait.clear(); worker = null; open = false; holds = ''; };
  function ask(cmd, args, onProgress = () => {}) {
    if (!worker) {
      worker = start();
      worker.onmessage = ({ data }) => { if (data.request) { request(data.request); return; } const p = wait.get(data.id); if (!p) return; if (data.progress) { p.onProgress(data.progress); return; } wait.delete(data.id); if (data.ok) p.yes(data.result); else p.no(new Error(data.error)); };
      worker.onerror = (e) => { if (e.preventDefault) e.preventDefault(); stop(e.message || 'they could not start here'); };
    }
    return new Promise((yes, no) => { wait.set(++n, { yes, no, onProgress }); worker.postMessage({ id: n, cmd, args }); });
  }
  // one at a time, and each over its own pages: the worker is handed them again when it holds others, or was started again
  const over = (mark, pages, cmd, args, onProgress) => { const r = queue.then(async () => { if (holds !== mark) { await ask('files', { pages }); holds = mark; } return ask(cmd, args, onProgress); }); queue = r.catch(() => {}); return r; };
  return {
    async files(pages, onRecord = []) {
      const list = pages.map((p) => ({ where: p.where, text: p.text })), said = onRecord.map((p) => ({ where: p.where, text: p.kept.map(([, words]) => words).join('\n') })), all = [...list, ...onRecord]; if (!all.length) return null;
      const set = await setOf(list), mark = `${set} ${await setOf(said)}`, text = new Map([...list, ...said].map((p) => [p.where, p.text]));
      return { pages: list.length, set, kept: onRecord.reduce((t, p) => t + p.kept.length, 0), list, text: (where) => text.get(where), look: (question, onProgress) => over(mark, all, 'look', { question }, onProgress), read: (question, id) => over(mark, all, 'read', { question, id }) };
    },
    async open(onProgress) { await ask('open', { base: at() }, onProgress); open = true; },
    isOpen: () => open,
    async kept() { try { return (await globalThis.caches.has(READERS.cache)) && !!(await (await globalThis.caches.open(READERS.cache)).match(at() + READERS.last)); } catch { return false; } },
  };
}
export default desk;
