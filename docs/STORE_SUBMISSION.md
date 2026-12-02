# Store submission notes

## Identity
Name **Touch Quiz** · id `com.mundymorning.touchquiz` · version 1.0.0 · category Education · iPhone only on iOS, phones on Android.

## Data safety / App Privacy
* Data collected: **none**. No analytics, ads, accounts, crash reporters or third-party SDKs that transmit data (ML Kit text recognition uses the bundled offline model).
* Data stays on the device. The network is used only to fetch a web page the person types in, and by the system share sheet when they share a project.
* Permissions: Android `INTERNET`, `CAMERA` (optional, "Take a photo"). iOS: camera and photo library usage strings (see `tools/patch_ios.py`). Android system backup is disabled.
* iOS: `ITSAppUsesNonExemptEncryption = false`.

## Privacy policy (draft)
Touch Quiz keeps everything you create (projects, questions, answers, study progress, settings) on your device only. We do not collect, receive or share any personal data and the app has no accounts. Pictures, PDFs and web pages you import are read on your device and deleted from the app when you finish. If you import a web page, the app downloads that page from the address you entered. If you share a project, you choose where it goes through your phone's share menu; the file contains only the project title and its questions, answers, choices and notes.

## Listing text (draft)
*Short:* Make flashcards and quizzes from your own study material. Private, offline, yours.
*Long:* Photograph a textbook page, add a PDF or a web page, or paste your notes. Touch the questions and answers (drag right to select, left to deselect), check the pairings, and add them to a study bank. Study with flashcards or random quizzes, keep track of what you know, organise projects in folders, and share a whole project with a friend. Everything stays on your phone.

## Release steps
Android: `TQ_KEYSTORE=… TQ_KEYSTORE_PASSWORD=… TQ_KEY_ALIAS=… TQ_KEY_PASSWORD=… TQ_VERSION_CODE=N python3 tools/build_android.py release` → upload `android/app/build/outputs/bundle/release/app-release.aab` to Play Console (internal testing first).
iPhone: generate and patch as in the README, open `ios/App/App.xcworkspace`, set the team, Archive, upload to TestFlight.
