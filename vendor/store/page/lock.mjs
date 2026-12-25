// lock.mjs — the rule a page gives its own browser before anything on it runs: ask nothing of any address but this site's, and run no script but the ones the page was published with. The browser keeps the rule,
// so it holds whatever a file, a reader or a mistake of ours does. It covers requests, pictures, frames, forms, scripts and the workers a page starts. A link a person clicks still opens.
//   locked(html, { reach, frames, also }) → the page with the rule at the top of its head, naming every script written into it. Put on last: a script changed afterwards will not run
//       reach   addresses it may also ask, for a page whose visitor types one (none)          frames   what it may show inside itself (nothing)
//       also    the scripts of a page it makes and shows inside itself: that page is held to this rule as well as its own
//   ruleOf({ scripts, reach, frames }) → the rule itself          scriptsOf(html) → the scripts written into a page          seal(text) → what a browser calls a script: 'sha256-…'
//   bound(address) → a worker the rule reaches too. A worker started straight from an address has no rule of its own, and could ask anything
// What it cannot read it leaves out, so a slip makes the rule tighter, never looser.
import { sha256 } from '../kernel/sha256.mjs';

const PLACE = /^(https:|blob:|https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*(:\d+)?|http:\/\/(localhost|127\.0\.0\.1)(:(\d+|\*))?)$/;     // a whole address or a kind of address, never a word that loosens the rule
const RUNS = /^(|module|importmap|text\/javascript|application\/javascript)$/;      // a script of any other kind is a store of text: the browser runs nothing in it
const arr = (x) => (Array.isArray(x) ? x : []);
const isObj = (x) => x !== null && typeof x === 'object';
const text = (x) => (typeof x === 'string' ? x : '');

export const seal = (script) => `'sha256-${btoa(sha256(text(script).replace(/\r\n?/g, '\n')).match(/../g).map((h) => String.fromCharCode(parseInt(h, 16))).join(''))}'`;

export function scriptsOf(html) {
  return [...text(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(([, a]) => !/\ssrc\s*=/i.test(a) && RUNS.test((a.match(/\stype\s*=\s*"([^"]*)"/i) || [, ''])[1].toLowerCase())).map((m) => m[2]);
}

export function ruleOf(x) {
  const o = isObj(x) ? x : {}, may = (list) => [...new Set(arr(list).filter((p) => PLACE.test(text(p))))], frames = may(o.frames);
  return [
    ['default-src', "'self'"], ['script-src', "'self'", 'blob:', "'wasm-unsafe-eval'", ...new Set(arr(o.scripts).filter((s) => typeof s === 'string').map(seal))], ['worker-src', "'self'", 'blob:'],
    ['connect-src', "'self'", 'blob:', ...may(o.reach)], ['img-src', "'self'", 'data:', 'blob:'], ['style-src', "'self'", "'unsafe-inline'"], ['font-src', "'self'", 'data:'],
    ['frame-src', ...(frames.length ? frames : ["'none'"])], ['object-src', "'none'"], ['base-uri', "'none'"], ['form-action', "'none'"],
  ].map((r) => r.join(' ')).join('; ');
}

const OLD = /[ \t]*<meta http-equiv="Content-Security-Policy"[^>]*>\n?/gi;
export function locked(html, x) {
  const page = text(html).replace(OLD, ''), line = `<meta http-equiv="Content-Security-Policy" content="${ruleOf({ ...(isObj(x) ? x : {}), scripts: [...scriptsOf(page), ...arr(isObj(x) ? x.also : null)] })}">`;
  const top = page.match(/<meta charset="[^"]*">/i) || page.match(/<head[^>]*>/i);
  return top ? `${page.slice(0, top.index + top[0].length)}\n${line}${page.slice(top.index + top[0].length)}` : `${line}\n${page}`;
}

export function bound(address) {
  const at = new URL(address, globalThis.location.href).href;
  return new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(at)};`], { type: 'text/javascript' })), { type: 'module' });     // the address is kept: a worker that calls in help starts it from the same place
}

export default { locked, ruleOf, scriptsOf, seal, bound };
