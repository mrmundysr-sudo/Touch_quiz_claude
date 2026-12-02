# To do (next update)

## Bugs and polish
- [ ] **Timer preset chips are cut off** (flashcard and quiz setup): the "30 min" chip is clipped at the right edge, and "1 hr" is out of sight. The preset row scrolls sideways instead of wrapping. Make it wrap like the quiz length chips (`.chipbar.wrap`) in `timerControl` (`www/js/screens/studyparts.js`). _Reported from a phone screenshot of the Flashcards setup._

## Known gaps from the delivery report
- [ ] Compile and run the iPhone build (CI macOS job) and test on a real iPhone.
- [ ] TalkBack and VoiceOver pass.
- [ ] Test text recognition on more real material (two-column pages, screenshots, other PDFs).
- [ ] Store listing: device screenshots, signing keys, privacy policy URL.
