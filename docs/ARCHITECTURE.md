# Architecture

**Shell.** Capacitor 7 (`capacitor.config.json`). `www/` is the whole UI. `npx cap add android|ios` generates the platform projects (not committed); `tools/patch_android.py` / `tools/patch_ios.py` then install the native bridge, icons, file type, permission texts and signing hooks, exactly as Touch Recipe does for iOS.

**Storage.** IndexedDB (`data/store.js`): one document for the folder tree, one per project (`p:<id>`); saves are batched (350 ms) and flushed when the app is hidden. Preferences in `localStorage` (`data/prefs.js`). No network code touches either. Android system backup is switched off and cloud/device-transfer extraction excluded so study material never leaves the phone by that route either.

**Engine (pure, unit-tested):** `model` (questions, formats, copies), `tree` (folders), `projectfile`, `search`, `livesel` (box / swipe rules adapted from Touch Recipe), `segments` (suggest, segment, build items, pairing, keys), `textlayout` / `webtext` (text and web pages as pages of words), `study` (flashcard session, quiz run, scoring, weighted order).

**Import pipeline.** Source → pages of lines and words with normalised boxes (`data/sources.js`; pictures and PDF pages are read by the native bridge, text and web pages are laid out in JS) → the workup screen (`screens/workup.js`) keeps a list of selection actions (box, category change, swipe mark, clear) that `livesel.resolve` replays (undo/redo = shorter/longer list) → `segments.workup` turns the categorised words into items and pairings → **Accept** writes questions to the project. Pictures live only as object URLs in memory; on Accept, Cancel or discard they are revoked and `purgeTemp` asks the native side to delete temporary copies.

**Native bridge (`TouchQuizNative`).** `recognize({image})`, `renderPdfPage({pdf,page,maxEdge})`, `readUri({uri})`, `purgeTemp()`. Same contract on both platforms. Handwriting is deliberately not read.

**Pairing rules.** See the header of `www/js/engine/segments.js`.
