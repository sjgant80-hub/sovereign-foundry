// shelf.mjs — where the books are kept: one database in this browser, on this computer, shared by every product served
// from this address. Nothing here sends anything anywhere. The rules are in record.mjs; this file only puts and gets.
//   shelf.list()          → [{ key, owner, lines }]
//   shelf.get(key)        → the book, or null
//   shelf.change(key, f)  → f(book or null) saved in one step, so two tabs cannot lose each other's lines; f must not wait
//   shelf.drop(key)       → the book is gone
const NAME = 'proved-record', STORE = 'books';

const done = (req) => new Promise((ok, bad) => { req.onsuccess = () => ok(req.result); req.onerror = () => bad(req.error); });
const open = () => {
  const req = indexedDB.open(NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  return done(req);
};
async function within(mode, work) {
  const db = await open();
  try {
    const tx = db.transaction(STORE, mode), store = tx.objectStore(STORE);
    const ended = new Promise((ok, bad) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => bad(tx.error); });
    const out = await work(store);
    await ended;
    return out;
  } finally { db.close(); }
}

export const shelf = {
  list: () => within('readonly', async (s) => {
    const [keys, books] = await Promise.all([done(s.getAllKeys()), done(s.getAll())]);
    return keys.map((key, i) => ({ key, owner: books[i].owner, lines: books[i].entries.length }));
  }),
  get: (key) => within('readonly', async (s) => (await done(s.get(key))) ?? null),
  change: (key, f) => within('readwrite', (s) => new Promise((ok, bad) => {
    const got = s.get(key);
    got.onerror = () => bad(got.error);
    got.onsuccess = () => { try { const book = f(got.result ?? null); s.put(book, key); ok(book); } catch (e) { bad(e); } };
  })),
  drop: (key) => within('readwrite', (s) => done(s.delete(key))),
};
export default shelf;
