# Touch Quiz project file (`.touchquiz`)

The one format for **Share project** and **Save backup file**. A UTF-8 JSON document; MIME type `application/x-touchquiz`; file extension `.touchquiz`.

```json
{
 "format": "touchquiz-project",
 "version": 1,
 "title": "Biology 4",
 "questions": [
  { "question": "Which organelle produces ATP?",
    "choices": [ { "text": "Nucleus", "correct": false }, { "text": "Mitochondrion", "correct": true } ],
    "explanation": "Optional Explanation / Notes" },
  { "question": "What is photosynthesis?", "answer": "Plants make food from light", "explanation": "…" }
 ]
}
```
* A question with `choices` is multiple choice; more than one `correct: true` makes it a multiple-correct question (all-or-nothing scoring). Without `choices` it is open-ended and carries `answer`.
* The pairing of a question with its answer is the structure itself (an answer is stored inside its question).
* **Never written:** sender identity, folder location, scores, success rates, right/wrong counts, Review-again flags, which questions are included, settings, history, ids.
* Reading is strict and forgiving: unknown `format` or a newer `version` is refused with a plain message; unusable questions are skipped and counted; text is length-limited and control characters removed; nothing is applied until the person taps **Add** in the review sheet, which also lets them rename the project and choose its folder.
* Files over 25 MB or more than 5000 questions are refused.
