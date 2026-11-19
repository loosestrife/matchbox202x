# cool-bible/bible.js

## Purpose
Bible text database and reference-parsing module for the cool-bible XINTENT service. It loads the large UTF-8 data file `cool-bible/bible` (~4.4 MB, one line per verse in `[Book Chapter:Verse] text` format; lines whose text starts with `¶` mark paragraph starts), builds in-memory lookup tables, and exposes reference-string parsing plus lookup functions. The data file `cool-bible/bible` is the data source for everything in this module.

## Role in the architecture
Data layer of the cool-bible service, which demonstrates bridging the Android (Flammenwerfer) context-menu PROCESS_TEXT flow to XINTENT. `cool-bible/index.js` imports this module and answers `ui.TextProcess` intents with the formatted verse text it returns; the XINTENT router (xbus-daemon / cool-intent-router) delivers intent frames to the service window. It is part of the monorepo package inventory listed in `modules`.

## Key exports / API
`module.exports` (all at module scope):
- `labeledVerses` — array of `[label, verseText]` pairs parsed from the data file (label = `Book Chapter:Verse`).
- `bibleData` — nested `book -> chapter -> verseId -> text` lookup table keyed by short book refs (`Gen`, `Jn`, `1Co`…).
- `randomVerse()` — random raw line from the data file.
- `getBibleVerse(book, chapter, verse)` — single verse text.
- `getBibleSection(book, chapter, startVerse?, endVerse?)` — whole chapter or verse range.
- `lookupReference(refString)` — parses a reference string and returns the verse map.
- `lookupReferenceFormatted(refString)` — parsed reference rendered as display text (paragraph starts get a newline).
- `bookRef2short`, `shortRef2long` — book-name variant maps; `bookRef2shortFn(ref)` resolves any variant (throws on unknown).
- `paraGen(book)`, `paraBooks`, `paraStarts` — paragraph segmentation helpers.

Reference parsing (`parseReferenceString`, internal) handles full book names and abbreviations, `8:1-12`, `8:1a-5b` verse-letter suffixes, and single-chapter books (`Obd`, `Phm`, `2Jn`, `3Jn`, `Jude`) where a bare number is a verse, not a chapter.

## Dependencies
- Imports: Node `fs`; the data file `cool-bible/bible` via `__dirname` (data source — not documented here).
- Used by: `cool-bible/index.js` (`require('./bible.js')`); listed in `modules` (line 64).

## Notes
- Two latent bugs in this file: `parseReferenceString` line 202 contains `console.log["bible.js: looking up ref", refString];` (a property access on the `console.log` function, i.e. a no-op, not a call) and `paraGen` references an undefined variable `labeledVerse` (singular) instead of `labeledVerses`, so `paraGen` throws `ReferenceError` if ever called.
- The `¶` character in verse text is the paragraph marker; `lookupReferenceFormatted` converts it to a line break.
- `bible.js` prints `Object.keys(bibleData)` to stdout on require — any consumer's logs will include the book list.
