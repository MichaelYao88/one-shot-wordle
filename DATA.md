# Data notes

## Answer and guess lists

`src/data/answers.json` and `src/data/valid.json` are the five-letter answer and accepted-guess lists. They retain the terms of their upstream sources:

- <https://gist.github.com/cfreshman/a03ef2cba789d8cf00c08f767e0fad7b>
- <https://gist.github.com/cfreshman/cdcdf777450c5b5301e439061d29694c>

These lists are also used by the BLACKLIST word roguelike. The new project adds its own generation and ranking logic.

## Frequency ranking

`src/data/en-50k.txt` is the English 2018 FrequencyWords list by Hermit Dave, derived from OpenSubtitles:

- <https://github.com/hermitdave/FrequencyWords>
- Data license: CC BY-SA 4.0

Line order is used as the frequency rank. The same rank adjusts puzzle scores: answers in the top 2,000 get +3 easier points, top 10,000 get +2, top 30,000 get +1, and the rest get +0.

The derived `pseudo-answers.json` list carries the FrequencyWords / OpenSubtitles CC BY-SA 4.0 attribution.

## Name filtering

`src/data/names.txt` comes from the MIT-licensed random-name list:

- <https://github.com/dominictarr/random-name>

It is used to keep common given names and surnames out of the pseudo-answer pool.

## Pseudo-answer rule

A word becomes a pseudo-answer when all of the following are true:

- It is exactly five letters.
- It is in the accepted-guess list.
- It is not an official answer.
- It ends in `s` or `ed`.
- Its frequency rank is at or above the cutoff (default: top 20,000).
- It is not in the name list.

At the default cutoff this produces **593** pseudo-answers. Together with the 2,304 official answers, the candidate universe is **2,897** words.

## Tradeoff

The goal is to catch the plausible guess-only words a human might try, not every obscure entry in the 12,951-word guess list. Words outside the pseudo-answer rule are still accepted as guesses and can be used as clues, but they are not treated as possible answers when uniqueness is checked.

## Puzzle book selection

`scripts/build-books.ts` selects 2,700 unique puzzles from the generated set for nine volumes (300 per volume, 60 per level per volume), with a build-time check that no puzzle ID appears twice. Volumes 1–3 keep the exact selection from the previous three-volume release; volumes 4–9 are new. Only common clues are eligible: the clue must be an official answer-list word or a top-5,000 usage-frequency guess. Volumes 4–9 borrow 85 boundary-score puzzles into new Level 3 (score 12) and 23 into new Level 4 (score 10) from the remaining common-clue pool, so every book clue stays common while the overall score order remains easy to hard. Selection is deterministic (seeded shuffle) so the books are reproducible, and each volume's answer key is sorted by puzzle number. Each puzzle page shows the clue and guess stacked on the left, a thin post-clue keyboard on the right, black-and-white tile states (dark ✓, lighter gray ◆, white ×), and an “Answers on page 103” footer pointing to the answer key at the back.

## Generated output

`src/data/puzzles.json` contains the selected puzzles plus metadata:

- generation timestamp
- list sizes and candidate count
- number of unique one-shot clues found
- score range, scoring values, and answer-usage bonus tiers
- each puzzle's answer, clue, colored tiles, reveal score, answer bonus, total score, and tier

The generated file is committed so the static site can load without running the generator in the browser.
