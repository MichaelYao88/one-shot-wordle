# One-Shot Wordle

**One clue. One answer. No second chances.**

**[Play it on GitHub Pages →](https://michaelyao88.github.io/one-shot-wordle/)**

One-Shot Wordle is a puzzle generator and browser game built around a single idea: every puzzle gives you one Wordle-style clue, and after that clue only one answer remains. You get one guess.

You can browse the ranked puzzle archive, filter by difficulty, reveal answers, or play a random puzzle in one shot.

## How a puzzle is made

1. Start with the official five-letter answer list and the full accepted-guess list.
2. Add **pseudo-answers**: common guess-only words ending in `s` or `ed` that are not official answers but are plausible enough that a person might guess them.
3. For every possible clue, compute standard Wordle feedback against every candidate.
4. Keep the clue only if exactly one candidate produces that feedback.
5. Keep up to three clues per answer: the hardest, a middle clue, and the easiest.
6. Sort every puzzle from hardest to easiest.

A clue row is always a real accepted guess, and it is never the answer itself.

## Scoring

| Component | Points |
| --- | ---: |
| Green tile | 4 |
| Yellow tile | 2 |
| Green in the first position | +1 |
| Common answer in usage | +0 to +3 |

The clue's reveal points are based on the tiles. Then the answer gets a usage-frequency adjustment, so common answers are a little easier to land on once the board is narrowed:

| Answer usage rank | Easier bonus |
| --- | ---: |
| Top 2,000 | +3 |
| Top 10,000 | +2 |
| Top 30,000 | +1 |
| Below that / unranked | +0 |

Higher total scores are easier. Puzzles are ranked in ascending score order, so the list starts with the hardest puzzles.

Current generated set:

- 2,304 official answers
- 12,951 accepted guesses
- 593 common guess-only `s` / `-ed` pseudo-answers
- 2,897-word candidate universe
- 220,561 unique one-shot clues
- 6,898 selected puzzles
- Score range: 2–20

## Development

```bash
npm install
npm run generate   # rebuild src/data/puzzles.json
npm run dev        # local site
npm test           # feedback, dataset, uniqueness tests
npm run build      # production build in dist/
```

`npm run generate` reads the word lists in `src/data`, writes `pseudo-answers.json` and `puzzles.json`, and prints the resulting counts. The generated puzzle score is `revealScore + commonBonus`; both are stored separately so the breakdown stays inspectable.

The generator accepts a different frequency cutoff:

```bash
npm run generate -- --cutoff=10000
```

Higher cutoffs include more guess-only `s` / `-ed` forms as pseudo-answers, which makes uniqueness stricter.

## Project layout

```text
src/core/wordle.ts       Wordle feedback, scoring, difficulty labels
src/core/oneshot.ts      Candidate universe, uniqueness scan, tier selection
src/data/                Word lists, frequency ranking, generated puzzles
scripts/generate-puzzles.ts
src/main.ts              Browser UI
src/style.css
tests/
```

## Playing

- **Browse** the archive sorted Hard → Easy, or reverse the order.
- **Filter** by score band and search by answer or clue.
- **Reveal answer** to inspect a puzzle.
- **One shot** opens a playable puzzle. Type a five-letter guess and submit it once.
- **Play random** starts a random puzzle immediately.
- Puzzle links include `?play=<id>`, so individual puzzles can be shared.

Local play stats (played, solved, streak, best) are stored in `localStorage`.

## Data and attribution

See [DATA.md](DATA.md) for word-list sources, frequency data, and the exact pseudo-answer rule.

## License

The application code is MIT licensed. Word data retains the terms of its upstream sources; see [DATA.md](DATA.md).
