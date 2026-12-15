import fs from 'node:fs';
import path from 'node:path';
import type { Puzzle, PuzzleData } from '../src/core/oneshot';
import type { Tile } from '../src/core/wordle';

const root = process.cwd();
const data = JSON.parse(
  fs.readFileSync(path.join(root, 'src/data/puzzles.json'), 'utf8'),
) as PuzzleData;

const EXISTING_VOLUME_COUNT = 3;
const NEW_VOLUME_COUNT = 6;
const VOLUME_COUNT = EXISTING_VOLUME_COUNT + NEW_VOLUME_COUNT;
const PAGES_PER_LEVEL = 20;
const PUZZLES_PER_PAGE = 3;
const LEVEL_COUNT = 5;
const PUZZLES_PER_LEVEL_PER_VOLUME = PAGES_PER_LEVEL * PUZZLES_PER_PAGE;
const PUZZLE_PAGE_COUNT = PAGES_PER_LEVEL * LEVEL_COUNT;
const FRONT_MATTER_PAGES = 2;
const ANSWER_COLUMNS = 3;
const ANSWERS_PER_PAGE = 105;
const CLUE_COMMON_RANK = 5_000;
const EXAMPLE_IDS = new Set(['chief-middle']);
const ANSWER_KEY_PAGE = FRONT_MATTER_PAGES + PUZZLE_PAGE_COUNT + 1;
const ANSWER_KEY_LAST_PAGE = ANSWER_KEY_PAGE + Math.ceil(
  (PUZZLES_PER_LEVEL_PER_VOLUME * LEVEL_COUNT) / ANSWERS_PER_PAGE,
) - 1;

const answers = JSON.parse(
  fs.readFileSync(path.join(root, 'src/data/answers.json'), 'utf8'),
) as string[];
const answerSet = new Set(answers);

const clueRank = new Map<string, number>();
fs.readFileSync(path.join(root, 'src/data/en-50k.txt'), 'utf8')
  .split(/\r?\n/)
  .forEach((line, index) => {
    const word = line.trim().split(/\s+/)[0]?.toLowerCase();
    if (word) clueRank.set(word, index + 1);
  });

function isCommonClue(clue: string): boolean {
  return answerSet.has(clue) || (clueRank.get(clue) ?? Number.POSITIVE_INFINITY) <= CLUE_COMMON_RANK;
}

interface Level {
  level: number;
  name: string;
  minScore: number;
  maxScore: number;
  accent: string;
}

/**
 * Difficulty 1 is easiest and 5 is hardest. The hidden puzzle score runs
 * 2-20; these bands skip the 16-20 scores so even Level 1 requires a little
 * thought, and leave plenty of common-clue puzzles for 20 pages per level
 * across all nine volumes. The books are printed in black and white, so every
 * accent is a neutral ink tone.
 */
const LEVELS: Level[] = [
  { level: 1, name: 'Easy', minScore: 14, maxScore: 15, accent: '#111111' },
  { level: 2, name: 'Moderate', minScore: 12, maxScore: 13, accent: '#111111' },
  { level: 3, name: 'Medium', minScore: 10, maxScore: 11, accent: '#111111' },
  { level: 4, name: 'Hard', minScore: 8, maxScore: 9, accent: '#111111' },
  { level: 5, name: 'Brutal', minScore: 2, maxScore: 7, accent: '#111111' },
];

interface NumberedPuzzle {
  number: number;
  puzzle: Puzzle;
  level: Level;
}

interface BookPage {
  kind: 'puzzle';
  pageNumber: number;
  level: Level;
  items: NumberedPuzzle[];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const list = [...items];
  for (let index = list.length - 1; index > 0; index--) {
    const swap = Math.floor(rng() * (index + 1));
    [list[index], list[swap]] = [list[swap], list[index]];
  }
  return list;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function padNumber(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

function pageRange(levelIndex: number): string {
  const start = levelIndex * PAGES_PER_LEVEL + 1;
  const end = start + PAGES_PER_LEVEL - 1;
  return `${start}–${end}`;
}

function pips(level: number): string {
  return `<span class="pips">${[1, 2, 3, 4, 5]
    .map((pip) => `<i class="${pip <= level ? 'on' : ''}"></i>`)
    .join('')}</span>`;
}

const TILE_MARKS: Record<Tile, string> = {
  correct: '✓',
  present: '◆',
  absent: '×',
};

function tileRow(clue: string, tiles: readonly Tile[]): string {
  return `<div class="tile-row">${[...clue]
    .map((letter, index) => {
      const tile = tiles[index] ?? 'absent';
      return `<span class="tile ${tile}"><span class="tile-letter">${escapeHtml(
        letter.toUpperCase(),
      )}</span><span class="tile-mark">${TILE_MARKS[tile]}</span></span>`;
    })
    .join('')}</div>`;
}

function blankGuessRow(): string {
  return `<div class="guess-row">${[1, 2, 3, 4, 5]
    .map(() => '<span class="guess-box"></span>')
    .join('')}</div>`;
}

type KeyState = Tile | 'unused';

const KEYBOARD_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

function keyboardStates(clue: string, tiles: readonly Tile[]): Map<string, KeyState> {
  const states = new Map<string, KeyState>();
  for (let index = 0; index < clue.length; index++) {
    const letter = clue[index].toUpperCase();
    const tile = tiles[index] ?? 'absent';
    const previous = states.get(letter);
    if (tile === 'correct') {
      states.set(letter, 'correct');
    } else if (tile === 'present') {
      if (previous !== 'correct') states.set(letter, 'present');
    } else if (!previous) {
      states.set(letter, 'absent');
    }
  }
  return states;
}

function keyboardMarkup(clue: string, tiles: readonly Tile[]): string {
  const states = keyboardStates(clue, tiles);
  return `<div class="keyboard">${KEYBOARD_ROWS.map((row) => {
    const keys = [...row]
      .map((letter) => {
        const state = states.get(letter) ?? 'unused';
        const mark = state === 'unused' ? '' : TILE_MARKS[state];
        return `<span class="key ${state}"><span class="key-letter">${letter}</span>${
          mark ? `<span class="key-mark">${mark}</span>` : ''
        }</span>`;
      })
      .join('');
    return `<div class="key-row">${keys}</div>`;
  }).join('')}</div>`;
}

function selectBooks(rng: () => number, newRng: () => number): NumberedPuzzle[][][] {
  const volumes: NumberedPuzzle[][][] = Array.from({ length: VOLUME_COUNT }, () =>
    LEVELS.map(() => []),
  );
  const perVolume = PUZZLES_PER_LEVEL_PER_VOLUME;
  const existingNeeded = EXISTING_VOLUME_COUNT * perVolume;
  const newNeeded = NEW_VOLUME_COUNT * perVolume;

  const assignVolume = (volumeIndex: number, level: Level, chunk: Puzzle[]): void => {
    // Easier first within each section. Ties keep the random shuffle order.
    const sorted = [...chunk].sort((left, right) => right.score - left.score);
    volumes[volumeIndex][level.level - 1] = sorted.map((puzzle) => ({
      number: 0,
      puzzle,
      level,
    }));
  };

  // The only main-RNG use per level is this shuffle, in the same order as the
  // original three-volume build. Volumes 1-3 therefore keep their exact
  // previous selection.
  const remainingByOldLevel: Puzzle[][] = [];
  for (const level of LEVELS) {
    const commonPool = shuffled(
      data.puzzles.filter(
        (puzzle) =>
          puzzle.score >= level.minScore
          && puzzle.score <= level.maxScore
          && isCommonClue(puzzle.clue)
          && !EXAMPLE_IDS.has(puzzle.id),
      ),
      rng,
    );
    if (commonPool.length < existingNeeded) {
      throw new Error(
        `Level ${level.level} has ${commonPool.length} common-clue puzzles but needs ${existingNeeded}`,
      );
    }

    const existingSelection = commonPool.slice(0, existingNeeded);
    for (let volume = 0; volume < EXISTING_VOLUME_COUNT; volume++) {
      assignVolume(
        volume,
        level,
        existingSelection.slice(volume * perVolume, (volume + 1) * perVolume),
      );
    }

    const remaining = commonPool.slice(existingNeeded);
    remainingByOldLevel.push(remaining);
    console.log(
      `Level ${level.level}: common pool ${commonPool.length}, volumes 1-3 use ${existingNeeded}, ${remaining.length} common puzzles left for volumes 4-9`,
    );
  }

  /*
   * Volumes 4-9 need 360 more puzzles per level, all with common clues.
   * After volumes 1-3, the strict common-clue pools for Levels 3 and 4 are
   * short (298 and 337). Borrow a few boundary-score puzzles from the easier
   * neighboring band instead of using obscure clues:
   *   new Level 4 = remaining 8-9 + 23 score-10 puzzles
   *   new Level 3 = remaining 10-11 + 85 score-12 puzzles (minus those 23)
   *   new Level 2 = remaining 12-13 minus the 85 lent to Level 3
   * Every puzzle is still in the common clue pool, and the overall score
   * order stays easy to hard (12 -> 10 in Level 3, 10 -> 8 in Level 4).
   */
  const [remainingEasy, remainingModerate, remainingMedium, remainingHard, remainingBrutal] =
    remainingByOldLevel;
  const newLevelPools: Puzzle[][] = [[], [], [], [], []];

  newLevelPools[0] = remainingEasy.slice(0, newNeeded);
  newLevelPools[4] = remainingBrutal.slice(0, newNeeded);

  const mediumScore10 = remainingMedium.filter((puzzle) => puzzle.score === 10);
  const mediumRest = remainingMedium.filter((puzzle) => puzzle.score !== 10);
  const borrowForLevel4 = Math.max(0, newNeeded - remainingHard.length);
  const lentToLevel4 = mediumScore10.slice(0, borrowForLevel4);
  if (lentToLevel4.length < borrowForLevel4) {
    throw new Error(`Level 4 needs ${borrowForLevel4} score-10 boundary puzzles`);
  }
  newLevelPools[3] = [...remainingHard, ...lentToLevel4];

  const mediumAfterLevel4 = [...mediumRest, ...mediumScore10.slice(borrowForLevel4)];
  const borrowForLevel3 = Math.max(0, newNeeded - mediumAfterLevel4.length);
  const moderateScore12 = remainingModerate.filter((puzzle) => puzzle.score === 12);
  const lentToLevel3 = moderateScore12.slice(0, borrowForLevel3);
  if (lentToLevel3.length < borrowForLevel3) {
    throw new Error(`Level 3 needs ${borrowForLevel3} score-12 boundary puzzles`);
  }
  newLevelPools[2] = [...mediumAfterLevel4, ...lentToLevel3];

  const lentIds = new Set(lentToLevel3.map((puzzle) => puzzle.id));
  newLevelPools[1] = remainingModerate
    .filter((puzzle) => !lentIds.has(puzzle.id))
    .slice(0, newNeeded);

  console.log(
    `Volumes 4-9 boundary borrow: Level 4 gets ${lentToLevel4.length} score-10 puzzles; Level 3 gets ${lentToLevel3.length} score-12 puzzles`,
  );

  for (let levelIndex = 0; levelIndex < LEVEL_COUNT; levelIndex++) {
    const level = LEVELS[levelIndex];
    const pool = newLevelPools[levelIndex];
    if (pool.length < newNeeded) {
      throw new Error(
        `New volumes Level ${level.level} only has ${pool.length} common-clue puzzles; needs ${newNeeded}`,
      );
    }
    const selection = shuffled(pool.slice(0, newNeeded), newRng);
    for (let newIndex = 0; newIndex < NEW_VOLUME_COUNT; newIndex++) {
      assignVolume(
        EXISTING_VOLUME_COUNT + newIndex,
        level,
        selection.slice(newIndex * perVolume, (newIndex + 1) * perVolume),
      );
    }
  }

  for (let volume = 0; volume < VOLUME_COUNT; volume++) {
    let number = 1;
    for (let levelIndex = 0; levelIndex < LEVEL_COUNT; levelIndex++) {
      for (const item of volumes[volume][levelIndex]) {
        item.number = number++;
      }
    }
  }

  // Hard guarantee: no puzzle can appear twice anywhere across all volumes.
  const seen = new Set<string>();
  let total = 0;
  for (const volume of volumes) {
    for (const levelItems of volume) {
      for (const item of levelItems) {
        if (seen.has(item.puzzle.id)) {
          throw new Error(`Overlap detected: ${item.puzzle.id} appears more than once`);
        }
        seen.add(item.puzzle.id);
        total++;
      }
    }
  }
  const expected = VOLUME_COUNT * LEVEL_COUNT * perVolume;
  if (total !== expected || seen.size !== expected) {
    throw new Error(`Expected ${expected} unique puzzles, found ${seen.size} across ${total} slots`);
  }
  console.log(`Selection check: ${seen.size} unique puzzles across ${VOLUME_COUNT} volumes, no overlap.`);

  return volumes;
}

function coverPage(volume: number, totalPuzzles: number): string {
  return `
    <section class="page cover">
      <div class="cover-frame">
        <p class="cover-kicker">ONE CLUE · ONE ANSWER · NO SECOND CHANCES</p>
        <h1>ONE-SHOT<br /><span>WORDLE</span></h1>
        <p class="cover-subtitle">Puzzle Book</p>
        <div class="cover-volume">VOLUME ${volume}</div>
        <div class="cover-tiles">
          ${['O', 'N', 'E', 'S', 'H', 'O', 'T']
            .map((letter, index) => {
              const tile = index === 2 || index === 6 ? 'correct' : index === 4 ? 'present' : 'absent';
              return `<span class="cover-tile ${tile}"><span>${letter}</span><i>${TILE_MARKS[tile]}</i></span>`;
            })
            .join('')}
        </div>
        <p class="cover-meta">
          ${totalPuzzles} puzzles · three per page<br />
          Levels 1–5 · easy to hard
        </p>
        <p class="cover-foot">Answers in the back</p>
      </div>
    </section>
  `;
}

function howToPage(volume: number, totalPuzzles: number): string {
  const exampleClue = 'cider';
  const exampleTiles: Tile[] = ['correct', 'present', 'absent', 'correct', 'absent'];
  return `
    <section class="page paper how-to">
      <header class="page-head">
        <span>ONE-SHOT WORDLE · VOLUME ${volume}</span>
        <span>HOW TO PLAY</span>
      </header>
      <h2>One clue. One answer.<br /><em>One guess.</em></h2>
      <p class="how-lede">
        Every puzzle gives you a single Wordle clue. Read the tiles, work out the
        one remaining answer, and write your guess in the five boxes.
      </p>

      <div class="example-box">
        <div class="example-col">
          <span class="mini-label">THE CLUE</span>
          ${tileRow(exampleClue, exampleTiles)}
        </div>
        <div class="example-arrow">→</div>
        <div class="example-col">
          <span class="mini-label">THE ONLY ANSWER LEFT</span>
          <div class="example-answer">CHIEF</div>
        </div>
      </div>
      <p class="example-note">
        Dark C and E, lighter I, and white D and R leave exactly one possible answer.
      </p>

      <div class="example-keyboard">
        <span class="mini-label">KEYBOARD AFTER THE CLUE</span>
        ${keyboardMarkup(exampleClue, exampleTiles)}
      </div>

      <ul class="rules">
        <li><b class="legend-tile correct">✓</b><span><b>Dark, ✓</b> — right letter, right spot.</span></li>
        <li><b class="legend-tile present">◆</b><span><b>Lighter gray, ◆</b> — in the word, wrong spot.</span></li>
        <li><b class="legend-tile absent">×</b><span><b>White, ×</b> — not in the answer.</span></li>
        <li><b class="legend-key">K</b><span><b>Keyboard.</b> Each puzzle shows the keyboard after the clue. White × keys are out; plain white keys are untried.</span></li>
        <li><b>One shot.</b> Each puzzle has one clue and takes one guess. Answers are at the back.</li>
      </ul>
      <p class="print-note">
        This book is black and white. The ✓, ◆ and × marks carry the tile states without
        relying on color.
      </p>

      <div class="contents">
        <div class="contents-head">
          <span>CONTENTS</span>
          <span>BOOK PAGES</span>
        </div>
        ${LEVELS.map(
          (level, index) => `
            <div class="contents-row" style="--accent:${level.accent}">
              <span class="contents-level">LEVEL ${level.level}</span>
              <span class="contents-name">${level.name}</span>
              ${pips(level.level)}
              <span class="contents-pages">${pageRange(index)}</span>
            </div>
          `,
        ).join('')}
        <div class="contents-row contents-answer" style="--accent:#555555">
          <span class="contents-level">BACK</span>
          <span class="contents-name">Answer Key</span>
          <span class="contents-pages">${ANSWER_KEY_PAGE}–${ANSWER_KEY_LAST_PAGE}</span>
        </div>
      </div>

      <footer class="page-foot">
        <span>${totalPuzzles} PUZZLES · VOLUME ${volume}</span>
        <span class="page-number"></span>
        <span>Answers on page ${ANSWER_KEY_PAGE}</span>
      </footer>
    </section>
  `;
}

function puzzlePage(page: BookPage, volume: number): string {
  return `
    <section class="page paper puzzle-page" style="--accent:${page.level.accent}">
      <header class="page-head">
        <span>ONE-SHOT WORDLE · VOL. ${volume}</span>
        <span>${page.items.length} PUZZLES</span>
      </header>
      <div class="section-bar">
        <span class="section-title">LEVEL ${page.level.level} · ${page.level.name.toUpperCase()}</span>
        <span class="section-pips">${pips(page.level.level)}</span>
      </div>
      <div class="puzzle-list">
        ${page.items
          .map(
            (item) => `
              <article class="puzzle-row">
                <div class="row-head">
                  <span class="puzzle-no">PUZZLE ${padNumber(item.number, 3)}</span>
                  <span class="row-level">LEVEL ${item.level.level} ${pips(item.level.level)}</span>
                </div>
                <div class="row-main">
                  <div class="play-column">
                    <div class="tile-group">
                      <span class="mini-label">CLUE</span>
                      ${tileRow(item.puzzle.clue, item.puzzle.tiles)}
                    </div>
                    <div class="tile-group guess-group">
                      <span class="mini-label">YOUR ONE GUESS</span>
                      ${blankGuessRow()}
                    </div>
                  </div>
                  <div class="keyboard-wrap">
                    <span class="mini-label">KEYBOARD AFTER THE CLUE</span>
                    ${keyboardMarkup(item.puzzle.clue, item.puzzle.tiles)}
                  </div>
                </div>
                <div class="notes-line">
                  <span class="notes-label">NOTES</span>
                  <span class="notes-rule"></span>
                </div>
              </article>
            `,
          )
          .join('')}
      </div>
      <footer class="page-foot">
        <span>LEVEL ${page.level.level} · ${page.level.name.toUpperCase()}</span>
        <span class="page-number">${page.pageNumber}</span>
        <span>Answers on page ${ANSWER_KEY_PAGE}</span>
      </footer>
    </section>
  `;
}

function answerPage(
  volume: number,
  items: NumberedPuzzle[],
  pageIndex: number,
  totalPages: number,
): string {
  return `
    <section class="page paper answer-page">
      <header class="page-head">
        <span>ONE-SHOT WORDLE · VOLUME ${volume}</span>
        <span>ANSWER KEY</span>
      </header>
      <h2 class="answer-title">Answer Key</h2>
      <div class="answer-grid">
        ${items
          .map(
            (item) => `
              <div class="answer-entry">
                <span class="answer-no">${padNumber(item.number, 3)}</span>
                <span class="answer-word">${item.puzzle.answer.toUpperCase()}</span>
              </div>
            `,
          )
          .join('')}
      </div>
      <footer class="page-foot">
        <span>ANSWERS</span>
        <span class="page-number">A${pageIndex + 1} / ${totalPages}</span>
        <span>VOLUME ${volume}</span>
      </footer>
    </section>
  `;
}

const BOOK_CSS = `
  @page { size: 6in 9in; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    color: #111;
    font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    position: relative;
    width: 6in;
    height: 8.98in;
    overflow: hidden;
    break-after: page;
    page-break-after: always;
  }
  .page:last-child { break-after: auto; page-break-after: auto; }
  .paper { padding: 0.36in 0.42in 0.28in; background: #fff; }

  /* cover */
  .cover { background: #fff; color: #111; }
  .cover-frame {
    position: absolute;
    inset: 0.32in;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border: 2px solid #111;
    border-radius: 0.04in;
    padding: 0.45in 0.3in;
    text-align: center;
  }
  .cover-kicker {
    margin: 0 0 0.26in;
    color: #111;
    font-size: 8pt;
    font-weight: 800;
    letter-spacing: 0.17em;
  }
  .cover h1 {
    margin: 0;
    color: #111;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 45pt;
    font-weight: 500;
    line-height: 0.96;
    letter-spacing: 0.02em;
  }
  .cover h1 span { color: #555; }
  .cover-subtitle {
    margin: 0.18in 0 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 15pt;
    font-style: italic;
    color: #444;
  }
  .cover-volume {
    margin-top: 0.28in;
    padding: 0.08in 0.22in;
    border: 1.5px solid #111;
    border-radius: 999px;
    color: #111;
    font-size: 13pt;
    font-weight: 800;
    letter-spacing: 0.18em;
  }
  .cover-tiles {
    display: flex;
    gap: 0.07in;
    margin: 0.3in 0 0;
  }
  .cover-tile {
    position: relative;
    display: grid;
    place-items: center;
    width: 0.38in;
    height: 0.38in;
    border: 1px solid #111;
    border-radius: 0.05in;
    font-size: 13pt;
    font-weight: 900;
  }
  .cover-tile span { line-height: 1; }
  .cover-tile i {
    position: absolute;
    top: 0.015in;
    right: 0.022in;
    font-style: normal;
    font-size: 5.5pt;
    font-weight: 900;
    line-height: 1;
  }
  .cover-tile.correct { background: #151515; border-color: #000; color: #fff; }
  .cover-tile.present { background: #cfcfcf; border-color: #8a8a8a; color: #111; }
  .cover-tile.absent { background: #fff; border-color: #222; color: #111; }
  .cover-meta {
    margin: 0.28in 0 0;
    color: #333;
    font-size: 10pt;
    line-height: 1.6;
  }
  .cover-foot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    margin: 0;
    color: #555;
    font-size: 8pt;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  /* shared */
  .page-head, .page-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: #555;
    font-size: 6.6pt;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .page-head { height: 0.18in; }
  .page-foot { height: 0.18in; margin-top: 0.06in; }
  .page-number { color: #111; font-size: 8pt; letter-spacing: 0.04em; }
  .mini-label {
    display: block;
    margin-bottom: 0.035in;
    color: #666;
    font-size: 6pt;
    font-weight: 800;
    letter-spacing: 0.12em;
  }

  /* tiles */
  .tile-row, .guess-row {
    display: grid;
    grid-template-columns: repeat(5, 0.42in);
    gap: 0.045in;
  }
  .tile, .guess-box {
    display: grid;
    place-items: center;
    width: 0.42in;
    height: 0.42in;
    border-radius: 0.05in;
    font-size: 15pt;
    font-weight: 900;
    line-height: 1;
  }
  .tile { position: relative; }
  .tile-letter { line-height: 1; }
  .tile-mark {
    position: absolute;
    top: 0.018in;
    right: 0.028in;
    font-size: 6.4pt;
    font-weight: 900;
    line-height: 1;
    opacity: 0.95;
  }
  .tile.correct { background: #151515; border: 1px solid #000; color: #fff; }
  .tile.present { background: #cfcfcf; border: 1px solid #8a8a8a; color: #111; }
  .tile.absent { background: #fff; border: 1px solid #222; color: #111; }
  .guess-box { border: 1px dashed #9a9a9a; background: #fff; }

  /* thin keyboard */
  .keyboard { display: flex; flex-direction: column; align-items: center; gap: 0.028in; }
  .key-row { display: flex; justify-content: center; gap: 0.025in; }
  .key {
    position: relative;
    display: grid;
    place-items: center;
    width: 0.21in;
    height: 0.20in;
    border: 1px solid #bdbdbd;
    border-radius: 0.03in;
    background: #fff;
    color: #111;
    font-size: 6.6pt;
    font-weight: 900;
    line-height: 1;
  }
  .key-letter { line-height: 1; }
  .key-mark {
    position: absolute;
    top: 0.005in;
    right: 0.008in;
    font-size: 4.1pt;
    line-height: 1;
    opacity: 0.95;
  }
  .key.correct { background: #151515; border-color: #000; color: #fff; }
  .key.present { background: #cfcfcf; border-color: #8a8a8a; color: #111; }
  .key.absent { background: #fff; border-color: #b5b5b5; color: #777; }
  .key.unused { background: #fff; border-color: #d2d2d2; color: #111; }

  /* how to play */
  .how-to { display: flex; flex-direction: column; }
  .how-to h2 {
    margin: 0.18in 0 0.08in;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 25pt;
    font-weight: 500;
    line-height: 1.05;
  }
  .how-to h2 em { color: #555; font-style: italic; }
  .how-lede { margin: 0 0 0.16in; color: #444; font-size: 9.5pt; line-height: 1.5; }
  .example-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.12in;
    padding: 0.14in 0.16in;
    border: 1px solid #cfcfcf;
    border-radius: 0.07in;
    background: #fafafa;
  }
  .example-col { display: flex; flex-direction: column; }
  .example-arrow { color: #111; font-size: 18pt; font-weight: 700; }
  .example-answer {
    display: grid;
    place-items: center;
    height: 0.42in;
    padding: 0 0.12in;
    border: 1.5px solid #111;
    border-radius: 0.05in;
    background: #fff;
    color: #111;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 15pt;
    font-weight: 700;
    letter-spacing: 0.16em;
  }
  .example-note { margin: 0.06in 0 0.1in; color: #555; font-size: 7.4pt; }
  .example-keyboard {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 0 0 0.12in;
    padding: 0.1in 0 0.09in;
    border: 1px solid #cfcfcf;
    border-radius: 0.07in;
    background: #fafafa;
  }
  .example-keyboard .key { width: 0.27in; height: 0.23in; font-size: 7.6pt; }
  .example-keyboard .key-mark { font-size: 4.8pt; }
  .rules { display: flex; flex-direction: column; gap: 0.05in; margin: 0 0 0.1in; padding: 0; list-style: none; font-size: 8pt; line-height: 1.38; }
  .rules li { display: flex; align-items: center; gap: 0.07in; }
  .legend-tile {
    display: grid;
    place-items: center;
    width: 0.24in;
    height: 0.24in;
    flex: none;
    border-radius: 0.04in;
    font-size: 8pt;
    font-weight: 900;
    line-height: 1;
  }
  .legend-tile.correct { background: #151515; border: 1px solid #000; color: #fff; }
  .legend-tile.present { background: #cfcfcf; border: 1px solid #8a8a8a; color: #111; }
  .legend-tile.absent { background: #fff; border: 1px solid #222; color: #111; }
  .legend-key {
    display: grid;
    place-items: center;
    width: 0.24in;
    height: 0.22in;
    flex: none;
    border: 1px solid #b5b5b5;
    border-radius: 0.035in;
    background: #fff;
    color: #777;
    font-size: 6.2pt;
    font-weight: 900;
  }
  .print-note { margin: 0 0 0.12in; color: #555; font-size: 7.1pt; line-height: 1.45; }
  .contents { border-top: 1px solid #cfcfcf; border-bottom: 1px solid #cfcfcf; padding: 0.08in 0; margin-bottom: 0.14in; }
  .contents-head, .contents-row { display: flex; align-items: center; gap: 0.08in; }
  .contents-head { justify-content: space-between; color: #555; font-size: 6.2pt; font-weight: 800; letter-spacing: 0.14em; padding-bottom: 0.04in; }
  .contents-row { padding: 0.05in 0 0.05in 0.08in; border-left: 0.035in solid var(--accent); margin: 0.026in 0; font-size: 8.2pt; }
  .contents-level { width: 0.55in; font-weight: 800; color: #444; font-size: 7pt; letter-spacing: 0.08em; }
  .contents-name { flex: 1; font-weight: 700; }
  .contents-pages { width: 0.72in; text-align: right; color: #444; font-variant-numeric: tabular-nums; }
  .contents-answer { margin-top: 0.06in; padding-top: 0.065in; border-top: 1px dotted #bdbdbd; }
  .how-to .page-foot { margin-top: auto; }

  /* puzzle pages */
  .section-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 0.26in;
    margin: 0.04in 0 0.08in;
    padding: 0 0.11in;
    border-left: 0.06in solid var(--accent);
    border-radius: 0.04in;
    background: #f2f2f2;
  }
  .section-title { color: #111; font-size: 8pt; font-weight: 900; letter-spacing: 0.13em; }
  .pips { display: inline-flex; gap: 0.035in; align-items: center; }
  .pips i { display: inline-block; width: 0.075in; height: 0.075in; border-radius: 50%; border: 1px solid #999; }
  .pips i.on { border-color: #111; background: #111; }
  .puzzle-page { display: flex; flex-direction: column; }
  .puzzle-list { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 0.12in; }
  .puzzle-row {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 0;
    padding: 0.11in 0.15in 0.09in;
    border: 1px solid #cfcfcf;
    border-radius: 0.07in;
    background: #fff;
  }
  .row-head { display: flex; align-items: center; justify-content: space-between; }
  .puzzle-no { color: #111; font-size: 7pt; font-weight: 900; letter-spacing: 0.13em; }
  .row-level { display: inline-flex; align-items: center; gap: 0.06in; color: #555; font-size: 6.2pt; font-weight: 800; letter-spacing: 0.1em; }
  .row-main { display: flex; gap: 0.2in; align-items: center; }
  .play-column { width: 2.28in; flex: none; }
  .tile-group { flex: none; }
  .guess-group { margin-top: 0.07in; }
  .keyboard-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; }
  .keyboard-wrap .mini-label { margin-bottom: 0.03in; }
  .notes-line { display: flex; align-items: flex-end; gap: 0.07in; height: 0.16in; }
  .notes-label { color: #777; font-size: 5.6pt; font-weight: 800; letter-spacing: 0.14em; }
  .notes-rule { flex: 1; border-bottom: 1px dotted #bdbdbd; }

  /* answer pages */
  .answer-page { display: flex; flex-direction: column; }
  .answer-title { margin: 0.1in 0 0.1in; font-family: Georgia, "Times New Roman", serif; font-size: 20pt; font-weight: 500; }
  .answer-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(${ANSWER_COLUMNS}, 1fr);
    grid-template-rows: repeat(${ANSWERS_PER_PAGE / ANSWER_COLUMNS}, 1fr);
    grid-auto-flow: column;
    gap: 0 0.1in;
  }
  .answer-entry { display: flex; align-items: center; gap: 0.06in; border-bottom: 1px solid #e5e5e5; font-size: 7.6pt; }
  .answer-no { color: #777; font-size: 6.6pt; font-variant-numeric: tabular-nums; }
  .answer-word { color: #111; font-weight: 800; letter-spacing: 0.04em; }
`;

function buildVolumeHtml(
  volume: number,
  numbered: NumberedPuzzle[],
  pages: BookPage[],
): string {
  const answerOrder = numbered;
  const answerPages: string[] = [];
  const answerPageCount = Math.ceil(answerOrder.length / ANSWERS_PER_PAGE);
  for (let index = 0; index < answerPageCount; index++) {
    answerPages.push(
      answerPage(
        volume,
        answerOrder.slice(index * ANSWERS_PER_PAGE, (index + 1) * ANSWERS_PER_PAGE),
        index,
        answerPageCount,
      ),
    );
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>One-Shot Wordle · Volume ${volume}</title>
  <style>${BOOK_CSS}</style>
</head>
<body>
  ${coverPage(volume, numbered.length)}
  ${howToPage(volume, numbered.length)}
  ${pages.map((page) => puzzlePage(page, volume)).join('')}
  ${answerPages.join('')}
</body>
</html>`;
}

function main(): void {
  const rng = mulberry32(hashString('one-shot-wordle-puzzle-books-v1'));
  const newRng = mulberry32(hashString('one-shot-wordle-puzzle-books-volumes-4-9-v1'));
  const volumes = selectBooks(rng, newRng);
  const buildDir = path.join(root, 'books/build');
  fs.mkdirSync(buildDir, { recursive: true });

  for (let volumeIndex = 0; volumeIndex < VOLUME_COUNT; volumeIndex++) {
    const volume = volumeIndex + 1;
    const numbered = volumes[volumeIndex].flat();
    const pages: BookPage[] = [];
    let pageNumber = 1;

    for (let levelIndex = 0; levelIndex < LEVEL_COUNT; levelIndex++) {
      const items = volumes[volumeIndex][levelIndex];
      for (
        let start = 0;
        start < items.length;
        start += PUZZLES_PER_PAGE
      ) {
        pages.push({
          kind: 'puzzle',
          pageNumber: pageNumber++,
          level: LEVELS[levelIndex],
          items: items.slice(start, start + PUZZLES_PER_PAGE),
        });
      }
    }

    const html = buildVolumeHtml(volume, numbered, pages);
    const output = path.join(buildDir, `one-shot-wordle-vol-${volume}.html`);
    fs.writeFileSync(output, html);
    console.log(
      `Volume ${volume}: ${numbered.length} puzzles, ${pages.length} puzzle pages, wrote ${path.relative(root, output)}`,
    );
  }
}

main();
