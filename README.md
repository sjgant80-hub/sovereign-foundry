# Sovereign Foundry

**Live: https://sjgant80-hub.github.io/sovereign-foundry/**

**First product it minted, sovereign AI procurement: https://sjgant80-hub.github.io/sovereign-procurement/**

A spec in. A proven product out. Write or load the rules of a field: the sources, the obligations quoted from them, the
words real records use to show them, planted lines, and sample files with the answer each must get. The Foundry assembles
proven cubes around that spec, attacks the result, and writes a one-file product only when every gate passes. When it
cannot, it names the gate, the obligation and the fix, and opens that field.

The product it writes reads a supplier's own files (PDF, Word, email, HTML, CSV, text) in the browser, quotes the line
that shows each obligation or refuses, sends doubtful lines to a person, takes sign-off, and exports an evidence pack that
anyone can verify against the files. Proved lines can be kept in the browser, one record for each company, and looked up
later. Nothing is uploaded.

## Use it

1. Open the live page. Start from the procurement spec or the site-risk spec, load your own, or write one.
2. Press **Build**. Eight gates run in your browser.
3. Download the product (one HTML file), its receipt and a ZIP with the spec, or read what is missing.

**Check a product** rebuilds any Foundry product from the spec inside it and compares it byte for byte.

## From the command line

```
node scripts/foundry.mjs specs/procurement.json --out out
node scripts/foundry.mjs specs/procurement.json --check out/index.html
```

The command line and the page give the same bytes from the same spec.

## The eight gates

| Gate | What it requires |
|---|---|
| The spec is complete | every obligation has a source, a quote, evidence words and planted lines; samples state their answers |
| Quoted word for word | every quote is found in its source, and a changed quote is not |
| The proof battery | planted lines counted, denials refused or sent to a person, samples answered as stated, tampered packs caught, saved lines read back from their pages |
| Every evidence word proven | drop any one and a planted line stops counting |
| Planted bugs in the decision code | every bug planted in the code that decides what counts is noticed |
| Hostile input | broken, huge and poisoned input on every surface the product's console uses |
| Cube bytes equal their pins | every vendored file is the committed file of its public repository |
| The house ship gate | the house standard, both credits, a way in and a way out |

The procurement product passed all eight: 1,865 checks, 215 of 215 planted bugs caught.

One measure is shown red on that product and on the Foundry: of 20 lines that show evidence in other words, none were
counted. Evidence is matched on words, so a record that says it another way shows as refused, never as a pass. Reading
meaning, and sending such a line to a person, is the next cube to add.

## What it is built from

| Part | Cube | From |
|---|---|---|
| Read | the estate's PDF, text, email, HTML and CSV reader | sovereign-law |
| Word | the Word reader, unpacked by the kernel's own inflate | sovereign-workbench |
| Decide | the cite-or-refuse kernel | sovereign-law |
| Arrange | one question per obligation, sign-off, the evidence pack and its check | sovereign-compliance |
| Show | the data-driven matrix | sovereign-law |
| Keep | the record: one book of proved lines for each company, shared by every product from the same address | assertion-store |
| Prove | witness's mutation operators and hostile inputs | witness |
| Look | the house kit and its ship gate | house-standard |

Every one is vendored byte for byte, pinned by commit and SHA-256 in `vendor/VENDOR.json` (`node scripts/vendor.mjs
--check`). The Foundry's own parts are the spec contract, the assembly line, the stricter reading of denials, questions and
headings (`src/strict.mjs`), the proof battery and the two pages.

## Proof

```
node --test test/*.test.mjs                                  # unit tests
node scripts/gates.mjs --witness <witness.mjs> --jobs 4      # mutation gate on the Foundry's own decision code
node scripts/walk.mjs                                        # a builder and a buyer walk both pages in real Chrome
node scripts/make-page.mjs --check                           # the committed page is what the builder writes
```

`data/gates.json` records the mutation gate: 387 of 387 planted bugs caught across the Foundry's 18 decision files,
none excused. CI runs the tests, the pin check, the page check and both builds on every push, and the mutation gate on
request.

## The Unified System

The front door that stood at this address, the seven-stage estate pipeline, is at
[/system/](https://sjgant80-hub.github.io/sovereign-foundry/system/).

## Credits

Powered by the Konomi architecture, created by Thomas Frumkin.

DSI (Distributed Synthetic Intelligence) and GEP by Gary W. Floyd, Lumiea Systems Research Division — ThunderStruck Service LLC.

MIT · AI Native Solutions
