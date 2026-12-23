// fixture.mjs — a small whole spec (three obligations, one sample) and the loaded engine, shared by the tests
import { closure, root } from '../scripts/cubes.mjs';
import { makeUrl } from '../scripts/node-urls.mjs';
import { loadEngine, ENGINE } from '../src/engine.mjs';
import { PRODUCT_ENTRY, PRODUCT_TEXT } from '../src/assemble.mjs';

export const QUOTES = ['must keep a cleaning record for each day', 'must hold a food hygiene certificate', 'must record fridge temperatures'];
const SOURCE = `The operator ${QUOTES[0]}. The operator ${QUOTES[1]}. The operator ${QUOTES[2]} twice a day.`;

const obligation = (id, ref, title, quote, anchors, proves) => ({
  id, group: 'main', ref, title, obligation: `${title} is shown.`, ask: `Please send the ${title.toLowerCase()}.`, scope: '',
  cite: { source: 'code', label: `Code, ${ref}`, url: 'https://example.org/code', quote }, anchors, support: [], proves,
});

export function small() {
  return {
    format: 'foundry-spec/1', slug: 'kitchen-check', name: 'Kitchen Check', headline: 'Is the kitchen shown to be clean?',
    line: 'Load the records. Each rule comes back with a quoted line, a refusal or a person.', user: 'a kitchen manager',
    subject: { one: 'site', many: 'sites', who: 'kitchen', names: 'The kitchen names' }, checked: '2026-12-23', url: 'https://example.org/kitchen/',
    groups: [{ id: 'main', name: 'Main rules', line: '' }],
    sources: [{ id: 'code', title: 'The kitchen code', url: 'https://example.org/code', licence: 'example', text: SOURCE }],
    obligations: [
      obligation('cleaning', 'C1', 'Cleaning record', QUOTES[0], ['cleaning record', 'cleaning log'], ['A cleaning record is signed off daily.', 'The cleaning log is kept by the door.']),
      obligation('hygiene', 'C2', 'Hygiene certificate', QUOTES[1], ['hygiene certificate'], ['Every cook holds a hygiene certificate.']),
      obligation('fridge', 'C3', 'Fridge temperatures', QUOTES[2], ['fridge temperature'], ['Each fridge temperature is taken twice a day.']),
    ],
    proof: {
      bids: [{ id: 'cafe', supplier: ['Bramble Cafe'], records: [{ name: 'cafe.txt', text: 'Bramble Cafe records\nA cleaning record is signed off daily.\nWe do not have a hygiene certificate.\n' }], expect: { cleaning: 'evidenced', hygiene: 'to-a-person', fridge: 'refused' } }],
      paraphrases: [{ obligation: 'fridge', line: 'We check how cold the chiller is.' }],
    },
    roles: [{ role: 'The manager', gets: 'a quoted line or a gap for each rule' }],
    limits: ['It matches evidence words.', 'A person signs each answer.', 'Scanned pages are flagged, not read.'],
    start: ['Load your files.', 'Read each answer.'],
  };
}

export function files() {
  return closure(root(), [PRODUCT_ENTRY, ...Object.values(ENGINE), ...PRODUCT_TEXT]);
}

export async function engineOf(f = files()) {
  return loadEngine(f, { makeUrl });
}

export const te = new TextEncoder();
