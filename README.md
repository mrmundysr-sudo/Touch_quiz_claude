# Touch Quiz

Local-first study projects for Android and iPhone. Turn your own material (photos, screenshots, PDFs, web pages, pasted text) into a study bank, then study it as flashcards or quizzes. Everything stays on the phone: no accounts, no sync, no uploads.

One codebase runs on both platforms: a web app in `www/` (plain ES modules, no bundler) wrapped by [Capacitor](https://capacitorjs.com), plus a small native bridge per platform for on-device text recognition (ML Kit on Android, Apple Vision on iPhone), PDF page drawing and opening shared project files. It follows Touch Recipe's structure (Capacitor shell, `tools/patch_*.py`, themes, the box / swipe / category selection rules).

## What is in it
Projects in a folder tree (unlimited nesting) · new project from any mix of sources, or copies of questions from other projects · import workup with Source and Text views, box tool, swipe select/deselect, four categories, pairing suggestions by number, lock · flashcards (reveal, Got it / Review again, shuffle, timer) · quizzes (length, formats, feedback timing, open-ended modes, timers, results, retry missed; settings remembered) · question selection with LED indicators, success %, right/wrong counts, sorting · global and in-project search · share a whole project or save a backup (one `.touchquiz` file) · six themes, text size, reduced motion.

See [docs/DELIVERY_REPORT.md](docs/DELIVERY_REPORT.md) for status, deviations and what is still needed before store submission.

## Run and test
```bash
npm install
npm test                      # unit tests (engine, storage, import brain, study logic)
npm run serve &               # dev server on http://localhost:5188 (works in any browser; picture reading needs the phone app)
node tools/e2e.cjs            # browser end-to-end checks, phone-size Chromium (needs Playwright)
node tools/e2e-import.cjs && node tools/e2e-study.cjs
```

## Build
**Android** (needs JDK 17+, the Android SDK with platform 35, Node, Python + Pillow):
```bash
ANDROID_HOME=/path/to/sdk python3 tools/build_android.py            # debug APK: android/app/build/outputs/apk/debug/app-debug.apk
python3 tools/build_android.py release                              # release APK + AAB; signed when TQ_KEYSTORE, TQ_KEYSTORE_PASSWORD, TQ_KEY_ALIAS, TQ_KEY_PASSWORD are set
```
**iPhone** (needs a Mac with Xcode 16+, CocoaPods, Node, Python + Pillow):
```bash
npm install && npx cap add ios && npx cap sync ios && python3 tools/patch_ios.py
open ios/App/App.xcworkspace   # set your team, then Product > Archive
```
`.github/workflows/ci.yml` runs the tests and e2e checks, builds the Android debug APK, and builds the app for the iOS Simulator on a macOS runner.

Bundle / application id: `com.mundymorning.touchquiz`.

## Layout
`www/js/engine` pure logic (model, folder tree, project file, search, selection rules, segmentation and pairing, study and quiz logic) · `www/js/data` storage, preferences, sources, native access · `www/js/screens` and `ui` · `native/` Android (Java) and iOS (Swift) bridges · `tools/` build, patch, icon and test tools · `tests/` unit tests and recognition fixtures · `docs/`.
