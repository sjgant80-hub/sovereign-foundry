// kind.mjs — what kind of answer a question asks for, and whether a line could be that answer at all. "How long is the notice?" is not answered by a line with no length of time in it, however like the question it
// reads; the top of an email says who wrote and when, and nothing else; a form with its blanks still to fill in ("[Retention percentage]") says nothing of the deal that was made; and a line that only asks ("Q4 How soon can
// you start?") answers nothing. Such a line is never read for an answer and never stated.
//   asksFor(question)      → { want: [kinds], says: 'a length of time' }, or null: a question that may be answered in any words (who, where, why, yes or no, or one this cannot tell) asks for no kind
//   holds(asks, text)      → whether the text holds one of the kinds asked for; true when none is
//   could(question)        → that test for the lines of a page: (text) → true when it could answer the question
//   agree(asks, a, b)      → whether two texts give the same value of a kind asked for, so that one backs the other up: the same sum in a letter and in an invoice
// It rules a line out only when the question names its kind plainly; what it cannot tell it lets through. Pure and total: input it cannot read asks for nothing.
const tidy = (x) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '');
const COUNT = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million';
const EACH = `(?:${COUNT})(?:[ -](?:${COUNT}))?`, DIGITS = '\\d[\\d,]*(?:\\.\\d+)?', NUM = `(?:${DIGITS}|${EACH}|half|an?)`;
const UNIT = '(?:seconds?|minutes?|hours?|days?|nights?|weeks?|fortnights?|months?|quarters?|years?|terms?)';
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)days?', DATED = `\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`;
const any = (...forms) => new RegExp(forms.join('|'), 'i');

export const VALUE = Object.freeze({
  money: any('[£$€]\\s?\\d', '\\b\\d[\\d,]*\\.\\d\\d\\b', `\\b${NUM}\\s+(?:pounds|pence|euros|dollars)\\b`, '\\bfree\\b', '\\bno (?:extra |further |additional )?(?:charge|cost|fee)\\b', '\\bat cost\\b', '\\bnil\\b'),
  share: any('\\d\\s?%', '\\bper ?cent\\b', '\\bhal(?:f|ves)\\b', '\\bthirds?\\b', '\\bquarters? of\\b', '\\bequal(?:ly)?\\b', '\\bfair proportion\\b', '\\bin full\\b', '\\ball of\\b'),
  span: any(`\\b${NUM}[\\s-]+(?:\\w+[\\s-]+)?${UNIT}\\b`, '\\b(?:hourly|daily|nightly|weekly|fortnightly|monthly|quarterly|annual(?:ly)?|yearly)\\b', `\\b(?:every|each|per)\\s+(?:\\w+\\s+){0,2}(?:${UNIT}|${DAY}|spring|summer|autumn|winter)\\b`, '\\b(?:once|twice)\\b', '\\bimmediately\\b', '\\b(?:at once|straight ?away|right away|forthwith|promptly|without delay|as soon as|overnight|indefinitely|permanently|until|for life)\\b', `\\b(?:same|next|following)\\s+(?:\\w+\\s+)?day\\b`, '\\bby (?:the end|close) of\\b'),
  date: any('\\b\\d{4}-\\d\\d-\\d\\d\\b', '\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b', DATED, `\\b${MONTH}\\s+\\d{1,4}\\b`, `\\b${DAY}\\b`, '\\b(?:19|20)\\d\\d\\b', '\\b(?:spring|summer|autumn|winter|christmas|easter)\\b', '\\banniversary\\b', `\\b(?:in|by|from|until|since|to|of|each|every|and|between|late|early|mid|next|last)[\\s-]${MONTH}\\b`, '\\bthe (?:first|second|third|last|\\w+th) (?:of|day|working|week)\\b', '\\b(?:today|tomorrow|yesterday)\\b'),
  clock: any('\\b\\d{1,2}[.:]\\d\\d\\b', '\\b\\d{1,2}\\s?(?:am|pm)\\b', '\\b(?:noon|midday|midnight)\\b', "\\bo['’]clock\\b"),
  when: any('\\b(?:when|once|after|before|upon|on|if|until|during|within|while|as|by|at|not)\\b'),
  number: any(`\\b${NUM}\\b`, '\\b(?:none|no|nobody|both|pair|dozen|single|each|zero|nil)\\b'),
  figure: any('\\d', `\\b(?:${COUNT}|half|third|quarter|zero|nil|none|no|unlimited|double|twice)\\b`),
  code: /\d/,
});
// the same kinds, where the value is exact enough for two lines to be held against each other: "£250,000" is, "at cost" is not
const EXACT = { money: `[£$€]\\s?${DIGITS}`, share: `${DIGITS}\\s?(?:%|per ?cent)`, span: `\\b(?:${DIGITS}|${EACH})[\\s-]+(?:\\w+[\\s-]+)?${UNIT}\\b`, date: `${DATED}(?:\\s+\\d{4})?|\\b\\d{4}-\\d\\d-\\d\\d\\b`, clock: '\\b\\d{1,2}[.:]\\d\\d\\b', number: `\\b(?:${DIGITS}|${EACH})\\b`, figure: DIGITS, code: '\\b[A-Z\\d][A-Z\\d/-]*\\d\\b' };

// how a question says what it wants. The first that fits is taken; a kind is any one of those listed with it
const HOW = [
  [/^how much (?:notice|time|warning|longer)\b|^how (?:long|soon|quick(?:ly)?|fast|often|frequent(?:ly)?|regular(?:ly)?|promptly|late|early)\b/i, ['span', 'date', 'clock'], 'a length of time'],
  [/^how many\b/i, ['number'], 'a number'],
  [/^how much\b/i, ['money', 'share', 'figure'], 'an amount'],
  [/^how (?:large|big|small|high|low|tall|wide|deep|heavy|far|close|near|old|hot|cold|powerful|thick|strong)\b/i, ['figure'], 'a figure'],
];
const LENGTH = [['span', 'date', 'clock'], 'a length of time'], AMOUNT = [['money', 'share', 'figure'], 'an amount'], FIGURE = [['figure', 'share', 'money'], 'a figure'], DATE = [['date', 'span'], 'a date'], CLOCK = [['clock', 'span', 'date'], 'a time of day'];
const NOUNS = new Map([
  [LENGTH, 'period interval frequency duration timescale timeframe turnaround'], [DATE, 'date deadline'],
  [AMOUNT, 'amount sum price cost fee charge rent deposit budget premium salary wage penalty fine arrears balance value discount refund estimate turnover excess surcharge'],
  [[['share', 'figure'], 'a share'], 'percentage percent proportion'],
  [FIGURE, 'length width height depth size weight distance temperature speed score rate cap ceiling maximum minimum threshold quantity total headcount'],
  [[['code'], 'a reference'], 'ref number postcode'],
].flatMap(([asks, words]) => words.split(' ').map((w) => [w, asks])));
// where the noun a question is about ends: "the notice period | for", "the fee | if", "which date | was"
const ENDS = /\b(?:of|for|under|in|on|at|per|by|to|from|with|without|after|before|between|when|if|is|are|was|were|does|do|did|has|have|had|must|may|can|could|should|will|would|shall|that|who)\b/i;
const ASKED = /\b(?:what|which|when|who|whom|whose|where|why|how)\b/i, YES_NO = /^(?:is|are|was|were|does|do|did|has|have|had|can|could|must|may|should|will|would|shall|isn|aren|wasn|weren|doesn|don|didn|hasn|haven|hadn|couldn|mustn|shouldn|won|wouldn)\b/i;

export function asksFor(question) {
  const all = tidy(question).replace(/^\W+/, ''), first = ASKED.exec(all), as = ([want, says]) => ({ want, says });
  if (YES_NO.test(all)) return null;
  const q = first ? all.slice(first.index) : all, word = first ? first[0].toLowerCase() : '';     // "If it is late, how much is charged?" asks how much
  if (word === 'how') { const m = HOW.find(([form]) => form.test(q)); return m ? as(m.slice(1)) : null; }
  if (word === 'when') return as([['date', 'span', 'clock', 'when'], 'a time']);
  if (!['', 'what', 'which'].includes(word) || /\b(?:for|about|with|like|called|named)\W*$/i.test(q)) return null;     // "What is the deposit for?" asks for a reason, not for a sum
  const about = q.replace(/^(?:what|which)\s+/i, '').replace(/^(?:is|are|was|were|will be)\s+/i, '').replace(/^(?:the|an?|our|their|its|his|her|my|your)\s+/i, ''), noun = tidy(about.split(ENDS)[0]).toLowerCase().replace(/[^a-z' -]/g, ' ').trim();
  const asks = /\btime limit$/.test(noun) ? LENGTH : NOUNS.get(noun.split(/[\s-]+/).pop()) || (word === '' ? null : /^\w+ time\b/i.test(q) ? CLOCK : /^\w+ (?:day|month|year|week)\b(?! rate)/i.test(q) ? DATE : null);
  return asks && (word !== 'which' || asks === DATE || asks === CLOCK) ? as(asks) : null;        // "Which fee was waived?" asks for its name
}

export const holds = (asks, text) => !asks || asks.want.some((k) => VALUE[k].test(tidy(text)));

const HEAD = /^From: .*\b(?:To|Date|Sent|Subject): /, ASKS_HEAD = /\b(?:who|whom|whose|when|date|day|sent|send|subject|copied|emailed|wrote|written)\b/i;     // an email's top, and what may be asked of one
const BLANK = /\[[A-Z][a-z]+(?: [a-z]+)*\]|_{4}/;
const ONLY_ASKS = /^(?:[^.!?]*\?+\s*)+$/, ASKS_ASKED = /\b(?:ask|query|question|enquir|inquir|request|want(?:s|ed)? to know)/i;     // a line of questions and nothing else, and what may be answered by one: "What did the council ask?"
export function could(question) {
  const asks = asksFor(question), head = ASKS_HEAD.test(tidy(question)), asked = ASKS_ASKED.test(tidy(question));
  return (text) => holds(asks, text) && !BLANK.test(text) && (head || !HEAD.test(tidy(text))) && (asked || !ONLY_ASKS.test(tidy(text)));
}

const values = (asks, text) => (asks ? asks.want : []).flatMap((k) => (EXACT[k] ? tidy(text).match(new RegExp(EXACT[k], 'gi')) || [] : [])).map((v) => v.toLowerCase().replace(/[\s,]/g, ''));
export const agree = (asks, a, b) => { const mine = new Set(values(asks, a)); return values(asks, b).some((v) => mine.has(v)); };

export default { VALUE, asksFor, holds, could, agree };
