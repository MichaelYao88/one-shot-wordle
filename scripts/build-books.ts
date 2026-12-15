import fs from 'node:fs';
import path from 'node:path';
import type { Puzzle, PuzzleData } from '../src/core/oneshot';
import type { Tile } from '../src/core/wordle';

const root = process.cwd();
const data = JSON.parse(
  fs.readFileSync(path.join(root, 'src/data/puzzles.json'), 'utf8'),
) as PuzzleData;

const VOLUME_COUNT = 3;
const PAGES_PER_LEVEL = 21;
const PUZZLES_PER_PAGE = 4;
const LEVEL_COUNT = 5;
const PUZZLES_PER_LEVEL_PER_VOLUME = PAGES_PER_LEVEL * PUZZLES_PER_PAGE;
const ANSWER_COLUMNS = 4;
const ANSWERS_PER_PAGE = 140;
const EXAMPLE_IDS = new Set(['aback-easiest']);

interface Level {
  level: number;
  name: string;
  minScore: number;
  maxScore: number;
  accent: string;
}

/**
 * Difficulty 1 is easiest and 5 is hardest. The hidden puzzle score runs
 * 2-20; these bands are calibrated from the score / 4.5 + 1 idea so every
 * level has enough puzzles for 21 pages in all three volumes.
 */
const LEVELS: Level[] = [
  { level: 1, name: 'Easy', minScore: 18, maxScore: 20, accent: '#2f8f5b' },
  { level: 2, name: 'Moderate', minScore: 15, maxScore: 17, accent: '#2f8aa3' },
  { level: 3, name: 'Medium', minScore: 12, maxScore: 14, accent: '#a87d20' },
  { level: 4, name: 'Hard', minScore: 8, maxScore: 11, accent: '#b96128' },
  { level: 5, name: 'Brutal', minScore: 2, maxScore: 7, accent: '#b1433d' },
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

function tileRow(clue: string, tiles: readonly Tile[]): string {
  return `<div class="tile-row">${[...clue]
    .map(
      (letter, index) =>
        `<span class="tile ${tiles[index] ?? 'absent'}">${escapeHtml(letter.toUpperCase())}</span>`,
    )
    .join('')}</div>`;
}

function blankGuessRow(): string {
  return `<div class="guess-row">${[1, 2, 3, 4, 5]
    .map(() => '<span class="guess-box"></span>')
    .join('')}</div>`;
}

function selectBooks(rng: () => number): NumberedPuzzle[][][] {
  const volumes: NumberedPuzzle[][][] = Array.from({ length: VOLUME_COUNT }, () =>
    LEVELS.map(() => []),
  );

  for (const level of LEVELS) {
    const pool = shuffled(
      data.puzzles.filter(
        (puzzle) =>
          puzzle.score >= level.minScore
          && puzzle.score <= level.maxScore
          && !EXAMPLE_IDS.has(puzzle.id),
      ),
      rng,
    );
    const needed = VOLUME_COUNT * PUZZLES_PER_LEVEL_PER_VOLUME;
    if (pool.length < needed) {
      throw new Error(
        `Level ${level.level} has ${pool.length} puzzles but needs ${needed}`,
      );
    }

    const selected = pool.slice(0, needed);
    for (let volume = 0; volume < VOLUME_COUNT; volume++) {
      const chunk = selected.slice(
        volume * PUZZLES_PER_LEVEL_PER_VOLUME,
        (volume + 1) * PUZZLES_PER_LEVEL_PER_VOLUME,
      );
      // Easier first within each section. Ties keep the random shuffle order.
      chunk.sort((left, right) => right.score - left.score);
      volumes[volume][level.level - 1] = chunk.map((puzzle) => ({
        number: 0,
        puzzle,
        level,
      }));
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
              return `<span class="cover-tile ${tile}">${letter}</span>`;
            })
            .join('')}
        </div>
        <p class="cover-meta">
          ${totalPuzzles} puzzles · four per page<br />
          Levels 1–5 · easy to hard
        </p>
        <p class="cover-foot">Answers in the back</p>
      </div>
    </section>
  `;
}

function howToPage(volume: number, totalPuzzles: number): string {
  return `
    <section class="page paper how-to">
      <header class="page-head">
        <span>ONE-SHOT WORDLE · VOLUME ${volume}</span>
        <span>HOW TO PLAY</span>
      </header>
      <h2>One clue. One answer.<br /><em>One guess.</em></h2>
      <p class="how-lede">
        Every puzzle gives you a single Wordle clue. Read the colors, work out the
        one remaining answer, and write your guess in the five boxes.
      </p>

      <div class="example-box">
        <div class="example-col">
          <span class="mini-label">THE CLUE</span>
          ${tileRow('abaca', ['correct', 'correct', 'correct', 'correct', 'absent'])}
        </div>
        <div class="example-arrow">→</div>
        <div class="example-col">
          <span class="mini-label">THE ONLY ANSWER LEFT</span>
          <div class="example-answer">ABACK</div>
        </div>
      </div>
      <p class="example-note">
        Four green tiles and one missing letter leave exactly one possible answer.
      </p>

      <ul class="rules">
        <li><b class="swatch correct"></b><b>Green</b> means the letter is in the right spot.</li>
        <li><b class="swatch present"></b><b>Yellow</b> means the letter is in the word, but somewhere else.</li>
        <li><b class="swatch absent"></b><b>Dark</b> means the letter is not in the answer.</li>
        <li><b>One shot.</b> Each puzzle has one clue and takes one guess. Answers are at the back.</li>
      </ul>

      <div class="contents">
        <div class="contents-head">
          <span>CONTENTS</span>
          <span>PUZZLE PAGES</span>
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
      </div>

      <p class="how-foot">
        This volume contains ${totalPuzzles} randomly selected puzzles from a pool of
        ${data.meta.puzzleCount.toLocaleString()} one-shot puzzles. Each level gets easier
        first and harder as you turn the page.
      </p>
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
                  <div class="tile-group">
                    <span class="mini-label">CLUE</span>
                    ${tileRow(item.puzzle.clue, item.puzzle.tiles)}
                  </div>
                  <div class="tile-group">
                    <span class="mini-label">YOUR ONE GUESS</span>
                    ${blankGuessRow()}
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
        <span>VOLUME ${volume}</span>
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
    color: #211d28;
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
  .cover {
    background:
      radial-gradient(3.8in 3in at 25% 5%, rgba(139,107,217,0.28), transparent 70%),
      radial-gradient(3.2in 2.8in at 100% 20%, rgba(231,184,90,0.16), transparent 70%),
      #0b0a0f;
    color: #eee8f7;
  }
  .cover-frame {
    position: absolute;
    inset: 0.32in;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border: 1px solid rgba(231,184,90,0.45);
    border-radius: 0.12in;
    padding: 0.45in 0.3in;
    text-align: center;
  }
  .cover-kicker {
    margin: 0 0 0.26in;
    color: #e7b85a;
    font-size: 8pt;
    font-weight: 800;
    letter-spacing: 0.17em;
  }
  .cover h1 {
    margin: 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 45pt;
    font-weight: 500;
    line-height: 0.96;
    letter-spacing: 0.02em;
  }
  .cover h1 span { color: #e7b85a; }
  .cover-subtitle {
    margin: 0.18in 0 0;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 15pt;
    font-style: italic;
    color: #b3a8c4;
  }
  .cover-volume {
    margin-top: 0.28in;
    padding: 0.08in 0.22in;
    border: 1px solid rgba(231,184,90,0.6);
    border-radius: 999px;
    color: #f2d28d;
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
    display: grid;
    place-items: center;
    width: 0.38in;
    height: 0.38in;
    border: 1px solid rgba(255,255,255,0.2);
    border-radius: 0.05in;
    font-size: 13pt;
    font-weight: 900;
    color: #fff;
  }
  .cover-tile.correct { background: #3f9e6a; border-color: #64c990; }
  .cover-tile.present { background: #c9a53f; border-color: #e4c665; color: #191204; }
  .cover-tile.absent { background: #241e30; color: #d9d0e8; }
  .cover-meta {
    margin: 0.28in 0 0;
    color: #cfc5dc;
    font-size: 10pt;
    line-height: 1.6;
  }
  .cover-foot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    margin: 0;
    color: #8b809c;
    font-size: 8pt;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  /* shared */
  .page-head, .page-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: #8a8170;
    font-size: 6.6pt;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .page-head { height: 0.18in; }
  .page-foot { height: 0.18in; margin-top: 0.06in; }
  .page-number { color: #3a3342; font-size: 8pt; letter-spacing: 0.04em; }
  .mini-label {
    display: block;
    margin-bottom: 0.035in;
    color: #8a8170;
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
  .tile.correct { background: #3f9e6a; border: 1px solid #2f7f54; color: #fff; }
  .tile.present { background: #d4b044; border: 1px solid #b2912e; color: #1d1604; }
  .tile.absent { background: #3a3545; border: 1px solid #302b3b; color: #fff; }
  .guess-box { border: 1px dashed #b8af9d; background: #fbf9f4; }

  /* how to play */
  .how-to h2 {
    margin: 0.18in 0 0.08in;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 25pt;
    font-weight: 500;
    line-height: 1.05;
  }
  .how-to h2 em { color: #a87d20; font-style: italic; }
  .how-lede { margin: 0 0 0.16in; color: #5d5563; font-size: 9.5pt; line-height: 1.5; }
  .example-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.12in;
    padding: 0.14in 0.16in;
    border: 1px solid #ddd5c5;
    border-radius: 0.07in;
    background: #fbf8f1;
  }
  .example-col { display: flex; flex-direction: column; }
  .example-arrow { color: #a87d20; font-size: 18pt; font-weight: 700; }
  .example-answer {
    display: grid;
    place-items: center;
    height: 0.42in;
    padding: 0 0.12in;
    border: 1px solid #d8c48e;
    border-radius: 0.05in;
    background: #fff;
    color: #6d5214;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 15pt;
    font-weight: 700;
    letter-spacing: 0.16em;
  }
  .example-note { margin: 0.06in 0 0.14in; color: #8a8170; font-size: 7.4pt; }
  .rules { display: flex; flex-direction: column; gap: 0.055in; margin: 0 0 0.16in; padding: 0; list-style: none; font-size: 8.4pt; line-height: 1.4; }
  .rules li { display: flex; align-items: baseline; gap: 0.06in; }
  .swatch { display: inline-block; width: 0.1in; height: 0.1in; border-radius: 0.02in; flex: none; }
  .swatch.correct { background: #3f9e6a; }
  .swatch.present { background: #d4b044; }
  .swatch.absent { background: #3a3545; }
  .contents { border-top: 1px solid #ddd5c5; border-bottom: 1px solid #ddd5c5; padding: 0.08in 0; margin-bottom: 0.14in; }
  .contents-head, .contents-row { display: flex; align-items: center; gap: 0.08in; }
  .contents-head { justify-content: space-between; color: #8a8170; font-size: 6.2pt; font-weight: 800; letter-spacing: 0.14em; padding-bottom: 0.04in; }
  .contents-row { padding: 0.055in 0 0.055in 0.08in; border-left: 0.035in solid var(--accent); margin: 0.028in 0; font-size: 8.2pt; }
  .contents-level { width: 0.55in; font-weight: 800; color: #5d5563; font-size: 7pt; letter-spacing: 0.08em; }
  .contents-name { flex: 1; font-weight: 700; }
  .contents-pages { width: 0.72in; text-align: right; color: #5d5563; font-variant-numeric: tabular-nums; }
  .how-foot { margin: 0; color: #7d7463; font-size: 7.2pt; line-height: 1.5; }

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
    background: #f5f0e6;
  }
  .section-title { color: #2b2532; font-size: 8pt; font-weight: 900; letter-spacing: 0.13em; }
  .pips { display: inline-flex; gap: 0.035in; align-items: center; }
  .pips i { display: inline-block; width: 0.075in; height: 0.075in; border-radius: 50%; border: 1px solid #b9af9d; }
  .pips i.on { border-color: var(--accent); background: var(--accent); }
  .puzzle-page { display: flex; flex-direction: column; }
  .puzzle-list { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 0.1in; }
  .puzzle-row {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 0;
    padding: 0.12in 0.15in 0.1in;
    border: 1px solid #ddd5c5;
    border-radius: 0.07in;
    background: #fffdf9;
  }
  .row-head { display: flex; align-items: center; justify-content: space-between; }
  .puzzle-no { color: #3a3342; font-size: 7pt; font-weight: 900; letter-spacing: 0.13em; }
  .row-level { display: inline-flex; align-items: center; gap: 0.06in; color: #8a8170; font-size: 6.2pt; font-weight: 800; letter-spacing: 0.1em; }
  .row-main { display: flex; gap: 0.18in; align-items: flex-start; }
  .tile-group { flex: 1; }
  .notes-line { display: flex; align-items: flex-end; gap: 0.07in; height: 0.16in; }
  .notes-label { color: #a39a88; font-size: 5.6pt; font-weight: 800; letter-spacing: 0.14em; }
  .notes-rule { flex: 1; border-bottom: 1px dotted #cfc6b4; }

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
  .answer-entry { display: flex; align-items: center; gap: 0.06in; border-bottom: 1px solid #f0ebe0; font-size: 7.6pt; }
  .answer-no { color: #9b9280; font-size: 6.6pt; font-variant-numeric: tabular-nums; }
  .answer-word { color: #2b2532; font-weight: 800; letter-spacing: 0.04em; }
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
  const volumes = selectBooks(rng);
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
