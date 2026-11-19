# cool-ebooks/js/reader.js

## Purpose
The EPUB reader core: loads EPUB data into epub.js, handles page navigation (prev/next, jump-to-page, arrow keys), tracks and persists reading position, extracts the visible page text for TTS, and acquires books either from the local file input or via the XIntent `fs.PickFile` round trip.

## Role in the architecture
Implements the "files on the laptop, card on the phone" pattern from the README: the EPUB bytes can arrive over XIntent (an `fs.PickFile` intent answered by a file picker, possibly on another machine) and are decoded from the multipart response (binary part or JSON blob part), so the card itself stores only the book in `localStorage`. Navigation state (CFI location, page number) is persisted so a card restarted on any device resumes in place. It is the consumer of `getVisiblePageText()` by `js/tts.js` and the owner of the `rendition` object TTS interacts with for auto-advance.

## Key exports / API
Browser globals (no module exports). Key state: `book`, `rendition`, `isFlipping`.
- Loading: `loadBookFromData(data, fileName, initialLocation?)` (epub.js `ePub()` + `renderTo("viewer")`, paginated flow, keyup hook for arrow flips, `book.locations.generate(1024)`), `restoreSavedState()` (reloads from localStorage), `handleLocalFileInputChange(e)`, `handleXIntentPickBook()` (sends `window.xintent.intent('fs.PickFile', { Accept: 'application/epub+zip' })`, parses multipart via `res.parseMultipart()` or `window.xintent.parseMultipartResponse`, extracts binary or JSON-blob attachment, persists to localStorage, loads).
- Navigation: `handlePageFlip(direction, isAutoAdvance?)` (stops TTS, flips, restarts TTS), `handlePageJump()`, `displayTargetPageLocation(pageNum)` (CFI via `book.locations.cfiFromLocation`), `handleRenditionRelocated(location)`, `handleArrowKeyPageFlip(e)`.
- Text extraction for TTS: `getVisiblePageText()` with three fallbacks — `extractTextFromCfiLocation` (IDPF CFI range via `makeCfiRange`), `extractTextFromCaretPoints` (`caretRangeFromPoint` from top-left toward bottom-right), `extractTextFromVisibleElements` (visible `p/h1-6/li/blockquote`).
- Persistence: `persistBookToLocalStorage(base64Str, fileName)`; helpers `decodeStringBodyToBuffer`, `extractBinaryPartAttachment`, `extractJsonBlobPartAttachment`.
- Wiring: `setupReaderEventListeners()` binds `#xintent-pick`, `#file-input`, `#next`, `#prev`, `#page-go`, `#tts-play`, `#tts-stop`, `#page-input` Enter, and document-level arrow keys.

## Dependencies
- Imports: none; uses globals from `index.html` (DOM ids), `epubjs` (`ePub`), `js/debug.js` (`updateTtsStatus`, `logDebug`), `js/tts.js` (`isTtsActive`, `stopTts`, `startDoubleBufferedTts`, `bufferToBase64`).
- Used by: `cool-ebooks/index.html` (script tag, 4th of 5); its functions are called by `js/app.js` (`restoreSavedState`, `setupReaderEventListeners`) and `js/tts.js` (`getVisiblePageText`, `handlePageFlip`).

## Notes
- localStorage keys: `cool_ebooks_book_data` (base64 EPUB), `cool_ebooks_book_name`, `cool_ebooks_location` (start CFI), `cool_ebooks_page`; `persistBookToLocalStorage` clears location/page on a new book. Large EPUBs can hit the localStorage quota — the code catches and warns.
- `handlePageFlip`/`handlePageJump` stop TTS before flipping and restart it after a 200ms settle, keeping the double-buffered pipeline coherent across page changes.
- `DEFAULT` fallback: if no book is loaded, TTS still works via `DEFAULT_FALLBACK_BOOK_TEXT` in tts.js.
