# Touch Quiz: delivery report (first pass)

## How it was built
Touch Recipe was inspected first. Its iPhone app is a Capacitor web app (`www/`, plain ES modules, `tools/patch_ios.py`) and its Android app is native Kotlin. Touch Quiz reuses the Capacitor approach for **both** platforms, which gives exact feature parity from one codebase and lets the whole app be tested end to end in a browser here.

Reused or adapted from Touch Recipe: the box / swipe selection rules and undo model (`livesel.js`: swipe left-to-right selects, right-to-left deselects, a box assigns a category, newest box wins), the floating category picker behaviour (swipe the label to change, tap to accept), the six-theme system and its variable names, the patch-script and CI structure, the app-to-app file approach, IndexedDB-style local storage. Rewritten for study material: the importer (segmentation of selected words into questions, choices, answers and notes; numbered pairing; answer keys; multiple correct answers), data model, project file, all study modes, folders, search.

## Verified here
| Check | Result |
|---|---|
| `npm test`: 39 unit tests (model, folder tree rules incl. cycles and repair, project file round trip and rejection, search, selection rules, segmentation/pairing scenarios, flashcard and quiz logic, storage restart) | all pass |
| Browser end-to-end, phone-size Chromium (`tools/e2e*.cjs`, 97 checks: paste/photo/web import, pairing correction, lock, manual question, box and swipe, flashcards, quizzes incl. timers and feedback modes, retry missed, remembered settings, selection screen incl. box and swipe, share-file round trip, receive flow, folders, copy independence, themes, 40 px touch targets, named buttons) | all pass, 0 console errors |
| Android debug APK built (`app-debug.apk`, signed with the debug key, installable by sideloading), release APK (unsigned) and AAB built; manifest checked (minSdk 23, targetSdk 35, backup off, `.touchquiz` file filters, plugin class present) | built |

## Not verified (be aware)
* **Neither app was run on a phone or emulator.** This build machine has no KVM and no Mac. The web layer is exercised in a real browser; the native bridges are not.
* **Text recognition quality is untested.** In the browser checks the on-device reader is replaced by recorded results (`tests/fixtures`). ML Kit (Android) and Vision (iPhone) were not run on real photos. Expect to tune the first guess (`segments.js: classifyLine / suggestCats`) after trying real textbooks. Two-column pages are read in the reader's order.
* **The iPhone build was not compiled.** `tools/patch_ios.py` was run against a freshly generated project (Info.plist, icon, storyboard class, Swift appended to `AppDelegate.swift` all confirmed by inspection) but Swift cannot be compiled on Linux. `.github/workflows/ci.yml` has a macOS job that builds for the simulator; run it before trusting the Swift.
* Opening a `.touchquiz` file from Mail/Messages/Files goes through `appUrlOpen` + `readUri` and is untested on a device. The in-app "Open a project file" path is tested.
* Share sheet and "Save to Files" use `@capacitor/share` + `@capacitor/filesystem` (not exercised outside a browser download).

## Core decisions kept
Local-only data; no cloud, accounts or sync; internet only for a web page import or the share sheet; no handwriting recognition (type it in; "Add a question by hand"); four categories (Question, Answer, Choice, Explanation/Notes sharing one colour); lock control; numbered suggestions reviewed before locking; nothing enters a bank until accepted; imported pictures and files deleted on accept or cancel; one project file for sharing and backup; no QR codes; share whole projects only and never progress, folders, identity or settings.

## Deviations and decisions to review
1. **One shared web UI for both platforms** rather than two native UIs. Platform touches: iOS centred titles and a + in the bar; Android floating + button, back-button handling, edge-to-edge margins. Confirm this is acceptable for store review ("polished platform-appropriate").
2. **Category bar with "Auto"** (Auto, Question, Answer, Choice, Notes) sits under the source view. Auto sorts a box line by line (one box around a question and its choices does the work of several; the picker flattens it). Choosing a category paints with it. Added because mixed boxes are the fast path for printed quizzes.
3. **Selected vs whole bank.** Every question starts included (the LED). Flashcard and quiz setup offer "Selected" (default) or "Whole bank".
4. **Quiz feedback "after the quiz" and open-ended questions.** Open-ended answers are always graded by the student ("I got it / I missed it"); with feedback at the end the grading happens on one screen before the results. A typed answer that closely matches shows a hint only.
5. **"Review again" cards** return within the same session (4 cards later, at most 3 times) and carry a flag that raises their weight in later shuffled sessions and in Quiz Me selection (so Quiz Me is a weighted random draw, not strictly uniform).
6. **Duplicate project** resets progress (independent fresh copy), same as copying questions.
7. **Flashcard timer** offers per card or whole session (the brief said "optional timer").
8. **Backup** is per project (the same file as sharing). There is no "back up everything" bundle; that would be a different format.
9. **No zoom** in the source view; text is checked and corrected in the Text view, and "Show in the source" jumps to the place.
10. Android **CAMERA** permission is declared (optional feature, "Take a photo"), explained in-app first; iPhone camera and photo texts are in `patch_ios.py`. "Photos or screenshots" uses the system picker and needs no permission on Android.
11. Android release build is not minified (R8 off) to avoid shrinking surprises with ML Kit; turn on after a device test.

## Still required before store submission
* Run on real devices (Android phone + iPhone), fix whatever that shows; test recognition with real textbook photos, screenshots, PDFs.
* Compile and run the iPhone build (CI macOS job or Xcode); set the Apple team, create the App Store Connect record for `com.mundymorning.touchquiz`.
* Create release signing keys (Android upload key; Apple distribution). Nothing is signed or published by this repo.
* Store listing: screenshots (taken on device), description, privacy policy URL (draft text in `docs/STORE_SUBMISSION.md`), Play Data safety form and App Privacy answers (no data collected), content rating.
* Accessibility pass with TalkBack and VoiceOver (labels and 44 px targets are in place; screen-reader flow of the source view is unverified).
* Decide on app name availability and the `com.mundymorning.touchquiz` id.
* Optional polish: tablet layouts, landscape, localisation (English only), a first-run sample project.
