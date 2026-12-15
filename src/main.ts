import './style.css';
import puzzleJson from './data/puzzles.json';
import validJson from './data/valid.json';
import { difficultyLabel, scoreGuess, type Tile } from './core/wordle';
import type { Puzzle, PuzzleData, PuzzleTier } from './core/oneshot';

const data = puzzleJson as unknown as PuzzleData;
const puzzles = data.puzzles;
const validWords = new Set((validJson as string[]).map((word) => word.toLowerCase()));

type SortMode = 'hard' | 'easy';
type DifficultyFilter = 'all' | 'brutal' | 'hard' | 'medium' | 'easy' | 'trivial';

interface Stats {
  played: number;
  wins: number;
  streak: number;
  best: number;
}

interface PlayState {
  puzzle: Puzzle;
  guess: string;
  tiles: Tile[] | null;
  result: 'win' | 'lose' | null;
  error: string;
}

const PAGE_SIZE = 36;
const STATS_KEY = 'one-shot-wordle-stats-v1';

const state: {
  search: string;
  difficulty: DifficultyFilter;
  sort: SortMode;
  page: number;
  revealed: Set<string>;
  play: PlayState | null;
} = {
  search: '',
  difficulty: 'all',
  sort: 'hard',
  page: 1,
  revealed: new Set<string>(),
  play: null,
};

function loadStats(): Stats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { played: 0, wins: 0, streak: 0, best: 0 };
    const parsed = JSON.parse(raw) as Partial<Stats>;
    return {
      played: Number(parsed.played) || 0,
      wins: Number(parsed.wins) || 0,
      streak: Number(parsed.streak) || 0,
      best: Number(parsed.best) || 0,
    };
  } catch {
    return { played: 0, wins: 0, streak: 0, best: 0 };
  }
}

let stats = loadStats();

function saveStats(): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Local storage is optional; the game still works without it.
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function tierLabel(tier: PuzzleTier): string {
  if (tier === 'hardest') return 'Hardest';
  if (tier === 'middle') return 'Middle';
  if (tier === 'easiest') return 'Easiest';
  return 'Only';
}

function breakdown(puzzle: Puzzle): string {
  const parts: string[] = [];
  if (puzzle.greens > 0) parts.push(`${puzzle.greens} green × 4`);
  if (puzzle.yellows > 0) parts.push(`${puzzle.yellows} yellow × 2`);
  if (puzzle.firstGreen) parts.push('first green +1');
  if (puzzle.commonBonus > 0) parts.push(`common answer +${puzzle.commonBonus}`);
  if (parts.length === 0) return '0 points';
  return `${parts.join(' + ')} = ${puzzle.score}`;
}

function tileRow(word: string, tiles?: readonly Tile[], className = ''): string {
  return `<div class="tile-row ${className}">${[...word]
    .map((letter, index) => {
      const tile = tiles?.[index] ?? 'absent';
      return `<div class="tile ${tiles ? tile : 'unknown'}"><span>${escapeHtml(
        letter.toUpperCase(),
      )}</span></div>`;
    })
    .join('')}</div>`;
}

function scoreMatchesFilter(score: number, filter: DifficultyFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'brutal') return score <= 4;
  if (filter === 'hard') return score >= 5 && score <= 7;
  if (filter === 'medium') return score >= 8 && score <= 11;
  if (filter === 'easy') return score >= 12 && score <= 14;
  return score >= 15;
}

function filteredPuzzles(): Puzzle[] {
  const search = state.search.trim().toLowerCase();
  const list = puzzles.filter((puzzle) => {
    if (!scoreMatchesFilter(puzzle.score, state.difficulty)) return false;
    if (!search) return true;
    return puzzle.answer.includes(search) || puzzle.clue.includes(search);
  });
  return state.sort === 'hard' ? list : [...list].reverse();
}

function statsMarkup(): string {
  return `<span><b>${stats.played}</b> played</span><span><b>${stats.wins}</b> solved</span><span><b>${stats.streak}</b> streak</span><span><b>${stats.best}</b> best</span>`;
}

function appShell(): string {
  const meta = data.meta;
  return `
    <header class="site-header">
      <div class="eyebrow">ONE CLUE · ONE ANSWER · NO SECOND CHANCES</div>
      <h1>ONE-SHOT <span>WORDLE</span></h1>
      <p class="lede">
        Every puzzle gives you a single Wordle clue. Exactly one answer still fits.
        Read the colors, make one guess, and live with it.
      </p>
      <div class="stat-strip">
        <span><b>${meta.puzzleCount.toLocaleString()}</b> puzzles</span>
        <span><b>${meta.answerCount.toLocaleString()}</b> answers</span>
        <span><b>${meta.candidateCount.toLocaleString()}</b> possible answers</span>
      </div>
    </header>

    <main>
      <section class="how-it-works" aria-label="How One-Shot Wordle works">
        <article class="how-card">
          <p class="kicker">1 · Read the clue</p>
          ${tileRow(
            'abaca',
            ['correct', 'correct', 'correct', 'correct', 'absent'],
            'demo-tiles',
          )}
          <p>Green means the letter is in the right spot. Yellow means it is in the word, somewhere else.</p>
        </article>
        <article class="how-card">
          <p class="kicker">2 · One answer remains</p>
          <div class="single-answer">ABACK</div>
          <p>
            The clue is checked against all official answers plus common guess-only
            words ending in <code>s</code> or <code>-ed</code>. Only this answer survives.
          </p>
        </article>
        <article class="how-card">
          <p class="kicker">3 · Score the puzzle</p>
          <div class="score-legend">
            <span><i class="swatch correct"></i> green = 4</span>
            <span><i class="swatch present"></i> yellow = 2</span>
            <span><i class="swatch first"></i> first green = +1</span>
            <span><i class="swatch common"></i> common answer = +0–3</span>
          </div>
          <p>
            Common answers get up to 3 easier points from their usage frequency.
            Lower total score means a harder puzzle.
          </p>
        </article>
      </section>

      <section class="book-shelf" aria-label="Printable puzzle books">
        <div class="book-shelf-copy">
          <p class="kicker">PRINTABLE PUZZLE BOOKS</p>
          <h2>Take it with you.</h2>
          <p>
            Nine 6 × 9 inch PDF volumes with 2,700 unique puzzles and no repeats.
            Each volume has 300 puzzles, three per page, with clue keyboards,
            black-and-white tiles, and answers in the back.
          </p>
        </div>
        <div class="book-links">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
            .map(
              (volume) => `
                <a class="book-link" href="./books/one-shot-wordle-vol-${volume}.pdf" download>
                  <span class="book-vol">VOLUME ${volume}</span>
                  <b>300 puzzles</b>
                  <small>Levels 1–5 · 100 puzzle pages</small>
                </a>
              `,
            )
            .join('')}
        </div>
      </section>

      <section class="controls" aria-label="Puzzle filters">
        <label class="search-field">
          <span>Search</span>
          <input id="search" type="search" placeholder="answer or clue" autocomplete="off" />
        </label>
        <label>
          <span>Difficulty</span>
          <select id="difficulty">
            <option value="all">All scores</option>
            <option value="brutal">Brutal · 2–4</option>
            <option value="hard">Hard · 5–7</option>
            <option value="medium">Medium · 8–11</option>
            <option value="easy">Easy · 12–14</option>
            <option value="trivial">Trivial · 15–20</option>
          </select>
        </label>
        <label>
          <span>Order</span>
          <select id="sort">
            <option value="hard">Hard → Easy</option>
            <option value="easy">Easy → Hard</option>
          </select>
        </label>
        <div class="control-actions">
          <button class="btn ghost" data-action="play-random">Play random</button>
          <button class="btn" data-action="random">Jump to random</button>
        </div>
      </section>

      <section class="list-head">
        <p id="list-summary" aria-live="polite"></p>
        <p id="stats-line" class="stats-line">${statsMarkup()}</p>
      </section>

      <section id="puzzle-list" class="puzzle-grid" aria-label="One-shot puzzles"></section>
      <nav id="pagination" class="pagination" aria-label="Puzzle pages"></nav>
    </main>

    <footer class="site-footer">
      <p>
        Generated from ${meta.uniqueClueCount.toLocaleString()} unique one-shot clues.
        Scores use green = 4, yellow = 2, first-letter green = +1, and up to +3
        easier points when the answer is common in usage.
      </p>
      <p>
        ${meta.pseudoAnswerCount} common guess-only words ending in <code>s</code>/<code>-ed</code>
        are treated as possible answers. Data source notes are in the repository README.
      </p>
    </footer>

    <div id="modal-root"></div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
  `;
}

function puzzleCard(puzzle: Puzzle): string {
  const revealed = state.revealed.has(puzzle.id);
  const scoreBand = difficultyLabel(puzzle.score).toLowerCase();
  return `
    <article class="puzzle-card tier-${puzzle.tier} band-${scoreBand}" data-id="${escapeHtml(
      puzzle.id,
    )}">
      <div class="card-top">
        <span class="rank">#${puzzle.rank.toLocaleString()}</span>
        <span class="tier-tag">${tierLabel(puzzle.tier)}</span>
        <span class="difficulty-tag">${difficultyLabel(puzzle.score)}</span>
        <span class="score-tag">${puzzle.score} pts</span>
      </div>
      ${tileRow(puzzle.clue, puzzle.tiles, 'clue-tiles')}
      <p class="card-breakdown">${breakdown(puzzle)}</p>
      <div class="answer-zone">
        ${
          revealed
            ? `<div class="answer-word"><span>${puzzle.answer
                .toUpperCase()
                .split('')
                .join('</span><span>')}</span></div>`
            : `<button class="btn tiny ghost reveal" data-action="reveal" data-id="${escapeHtml(
                puzzle.id,
              )}">Reveal answer</button>`
        }
      </div>
      <div class="card-actions">
        <button class="btn tiny play" data-action="play" data-id="${escapeHtml(
          puzzle.id,
        )}">One shot</button>
      </div>
    </article>
  `;
}

function renderList(): void {
  const list = filteredPuzzles();
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  state.page = Math.min(Math.max(1, state.page), totalPages);
  const start = (state.page - 1) * PAGE_SIZE;
  const pageItems = list.slice(start, start + PAGE_SIZE);

  const summary = document.querySelector<HTMLElement>('#list-summary');
  if (summary) {
    if (list.length === 0) {
      summary.textContent = 'No puzzles match that search.';
    } else {
      summary.textContent = `Showing ${start + 1}–${Math.min(
        start + PAGE_SIZE,
        list.length,
      )} of ${list.length.toLocaleString()} puzzles · ranked ${state.sort === 'hard' ? 'hard to easy' : 'easy to hard'}`;
    }
  }

  const listElement = document.querySelector<HTMLElement>('#puzzle-list');
  if (listElement) {
    listElement.innerHTML =
      pageItems.length > 0
        ? pageItems.map(puzzleCard).join('')
        : `<div class="empty-state"><p>Nothing here.</p><button class="btn ghost" data-action="clear-filters">Clear filters</button></div>`;
  }

  const pagination = document.querySelector<HTMLElement>('#pagination');
  if (pagination) {
    pagination.innerHTML =
      list.length === 0
        ? ''
        : `
          <button class="btn tiny ghost" data-action="prev-page" ${
            state.page <= 1 ? 'disabled' : ''
          }>← Previous</button>
          <span>Page <b>${state.page}</b> / ${totalPages}</span>
          <button class="btn tiny ghost" data-action="next-page" ${
            state.page >= totalPages ? 'disabled' : ''
          }>Next →</button>
        `;
  }

  const statsLine = document.querySelector<HTMLElement>('#stats-line');
  if (statsLine) statsLine.innerHTML = statsMarkup();
}

function modalMarkup(play: PlayState): string {
  const puzzle = play.puzzle;
  const submitted = play.tiles !== null;
  const resultText =
    play.result === 'win'
      ? `Solved. ${puzzle.answer.toUpperCase()} was the only answer left.`
      : play.result === 'lose'
        ? `Out of shots. The answer was ${puzzle.answer.toUpperCase()}.`
        : '';

  return `
    <div class="modal-backdrop" data-action="modal-backdrop">
      <div class="play-modal" role="dialog" aria-modal="true" aria-labelledby="play-title">
        <div class="play-head">
          <div>
            <p class="kicker">PUZZLE #${puzzle.rank.toLocaleString()} · ${tierLabel(
              puzzle.tier,
            )}</p>
            <h2 id="play-title">${difficultyLabel(puzzle.score)} · ${puzzle.score} pts</h2>
          </div>
          <button class="icon-btn" data-action="close-modal" aria-label="Close">×</button>
        </div>

        <p class="play-label">Your one clue</p>
        ${tileRow(puzzle.clue, puzzle.tiles, 'clue-tiles modal-clue')}
        <p class="card-breakdown">${breakdown(puzzle)}</p>

        <div class="play-answer-zone">
          ${
            submitted
              ? `<p class="play-label">Your guess</p>${tileRow(play.guess, play.tiles ?? [])}`
              : `
                <p class="play-label">Your one guess</p>
                <div class="play-input-row" id="play-input-row">
                  ${[0, 1, 2, 3, 4]
                    .map(
                      (index) =>
                        `<input class="play-letter" data-index="${index}" maxlength="1" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Guess letter ${index + 1}" />`,
                    )
                    .join('')}
                </div>
                <p class="play-error" id="play-error">${escapeHtml(play.error)}</p>
              `
          }
        </div>

        ${
          submitted
            ? `
              <p class="play-result ${play.result}" aria-live="polite">${resultText}</p>
              <div class="play-actions">
                <button class="btn ghost" data-action="next-random">Next random</button>
                <button class="btn" data-action="close-modal">Close</button>
              </div>
            `
            : `
              <div class="play-actions">
                <button class="btn" data-action="submit-guess">Take the shot</button>
                <button class="btn ghost" data-action="close-modal">Cancel</button>
              </div>
            `
        }
      </div>
    </div>
  `;
}

function renderModal(focus = false): void {
  const root = document.querySelector<HTMLElement>('#modal-root');
  if (!root) return;
  if (!state.play) {
    root.innerHTML = '';
    document.body.classList.remove('modal-open');
    return;
  }
  root.innerHTML = modalMarkup(state.play);
  document.body.classList.add('modal-open');
  if (focus) {
    requestAnimationFrame(() => {
      root.querySelectorAll<HTMLInputElement>('.play-letter').forEach((input) => {
        input.value = '';
      });
      const first = root.querySelector<HTMLInputElement>('.play-letter');
      first?.focus();
    });
  }
}

function setPlayQuery(id: string | null): void {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('play', id);
  else url.searchParams.delete('play');
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function openPlay(puzzle: Puzzle): void {
  state.play = { puzzle, guess: '', tiles: null, result: null, error: '' };
  setPlayQuery(puzzle.id);
  renderModal(true);
}

function closeModal(): void {
  state.play = null;
  setPlayQuery(null);
  renderModal();
}

function toast(message: string): void {
  const element = document.querySelector<HTMLElement>('#toast');
  if (!element) return;
  element.textContent = message;
  element.classList.add('visible');
  window.setTimeout(() => element.classList.remove('visible'), 1800);
}

function randomPuzzle(): Puzzle {
  const list = filteredPuzzles();
  const pool = list.length > 0 ? list : puzzles;
  return pool[Math.floor(Math.random() * pool.length)];
}

function jumpToRandom(): void {
  const puzzle = randomPuzzle();
  state.search = '';
  state.difficulty = 'all';
  state.sort = 'hard';
  const searchInput = document.querySelector<HTMLInputElement>('#search');
  if (searchInput) searchInput.value = '';
  const difficultySelect = document.querySelector<HTMLSelectElement>('#difficulty');
  if (difficultySelect) difficultySelect.value = 'all';
  const sortSelect = document.querySelector<HTMLSelectElement>('#sort');
  if (sortSelect) sortSelect.value = 'hard';

  const index = puzzles.findIndex((entry) => entry.id === puzzle.id);
  state.page = Math.floor(Math.max(0, index) / PAGE_SIZE) + 1;
  renderList();
  const card = document.querySelector<HTMLElement>(`[data-id="${CSS.escape(puzzle.id)}"]`);
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('flash');
    window.setTimeout(() => card.classList.remove('flash'), 1200);
  }
}

function playRandom(): void {
  openPlay(randomPuzzle());
}

function showPlayError(message: string): void {
  if (state.play) state.play.error = message;
  const errorElement = document.querySelector<HTMLElement>('#play-error');
  if (errorElement) errorElement.textContent = message;
}

function submitGuess(): void {
  const play = state.play;
  if (!play || play.tiles !== null) return;
  const inputs = [...document.querySelectorAll<HTMLInputElement>('.play-letter')];
  const guess = inputs.map((input) => input.value.toLowerCase()).join('');
  if (guess.length !== 5 || !/^[a-z]{5}$/.test(guess)) {
    showPlayError('Enter five letters.');
    return;
  }
  if (!validWords.has(guess)) {
    showPlayError('That word is not in the accepted guess list.');
    return;
  }

  play.guess = guess;
  play.tiles = scoreGuess(play.puzzle.answer, guess);
  play.result = guess === play.puzzle.answer ? 'win' : 'lose';
  play.error = '';

  stats.played++;
  if (play.result === 'win') {
    stats.wins++;
    stats.streak++;
    stats.best = Math.max(stats.best, stats.streak);
  } else {
    stats.streak = 0;
  }
  saveStats();
  renderModal();
  renderList();
}

function handlePlayInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!input.classList.contains('play-letter')) return;
  const value = input.value.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 1);
  input.value = value;
  if (state.play?.error) {
    state.play.error = '';
    const errorElement = document.querySelector<HTMLElement>('#play-error');
    if (errorElement) errorElement.textContent = '';
  }
  if (value) {
    const index = Number(input.dataset.index);
    const next = document.querySelector<HTMLInputElement>(
      `.play-letter[data-index="${index + 1}"]`,
    );
    next?.focus();
  }
}

function handlePlayKeydown(event: KeyboardEvent): void {
  const input = event.target as HTMLInputElement;
  if (!input.classList.contains('play-letter')) return;
  const index = Number(input.dataset.index);
  if (event.key === 'Backspace' && !input.value && index > 0) {
    const previous = document.querySelector<HTMLInputElement>(
      `.play-letter[data-index="${index - 1}"]`,
    );
    previous?.focus();
    if (previous) previous.value = '';
    event.preventDefault();
  }
  if (event.key === 'ArrowLeft' && index > 0) {
    document
      .querySelector<HTMLInputElement>(`.play-letter[data-index="${index - 1}"]`)
      ?.focus();
  }
  if (event.key === 'ArrowRight' && index < 4) {
    document
      .querySelector<HTMLInputElement>(`.play-letter[data-index="${index + 1}"]`)
      ?.focus();
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    submitGuess();
  }
}

function handlePlayPaste(event: ClipboardEvent): void {
  const input = event.target as HTMLInputElement;
  if (!input.classList.contains('play-letter')) return;
  const text = event.clipboardData?.getData('text') ?? '';
  const letters = text.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 5);
  if (!letters) return;
  event.preventDefault();
  const inputs = [...document.querySelectorAll<HTMLInputElement>('.play-letter')];
  letters.split('').forEach((letter, index) => {
    if (inputs[index]) inputs[index].value = letter;
  });
  inputs[Math.min(letters.length, 4)]?.focus();
}

function bindEvents(): void {
  const searchInput = document.querySelector<HTMLInputElement>('#search');
  searchInput?.addEventListener('input', () => {
    state.search = searchInput.value;
    state.page = 1;
    renderList();
  });

  const difficultySelect = document.querySelector<HTMLSelectElement>('#difficulty');
  difficultySelect?.addEventListener('change', () => {
    state.difficulty = difficultySelect.value as DifficultyFilter;
    state.page = 1;
    renderList();
  });

  const sortSelect = document.querySelector<HTMLSelectElement>('#sort');
  sortSelect?.addEventListener('change', () => {
    state.sort = sortSelect.value as SortMode;
    state.page = 1;
    renderList();
  });

  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const actionElement = target.closest<HTMLElement>('[data-action]');
    if (!actionElement) return;
    const action = actionElement.dataset.action;

    if (action === 'reveal') {
      const id = actionElement.dataset.id;
      if (id) {
        if (state.revealed.has(id)) state.revealed.delete(id);
        else state.revealed.add(id);
        renderList();
      }
    } else if (action === 'play') {
      const id = actionElement.dataset.id;
      const puzzle = puzzles.find((entry) => entry.id === id);
      if (puzzle) openPlay(puzzle);
    } else if (action === 'play-random') {
      playRandom();
    } else if (action === 'random') {
      jumpToRandom();
    } else if (action === 'next-random') {
      playRandom();
    } else if (action === 'close-modal') {
      closeModal();
    } else if (action === 'modal-backdrop') {
      if (target.classList.contains('modal-backdrop')) closeModal();
    } else if (action === 'submit-guess') {
      submitGuess();
    } else if (action === 'prev-page') {
      state.page = Math.max(1, state.page - 1);
      renderList();
      document.querySelector('.list-head')?.scrollIntoView({ behavior: 'smooth' });
    } else if (action === 'next-page') {
      state.page++;
      renderList();
      document.querySelector('.list-head')?.scrollIntoView({ behavior: 'smooth' });
    } else if (action === 'clear-filters') {
      state.search = '';
      state.difficulty = 'all';
      state.page = 1;
      if (searchInput) searchInput.value = '';
      if (difficultySelect) difficultySelect.value = 'all';
      renderList();
    }
  });

  document.addEventListener('input', handlePlayInput);
  document.addEventListener('keydown', handlePlayKeydown);
  document.addEventListener('paste', handlePlayPaste);
}

function start(): void {
  const root = document.querySelector<HTMLElement>('#app');
  if (!root) return;
  root.innerHTML = appShell();
  bindEvents();
  renderList();

  const playId = new URLSearchParams(window.location.search).get('play');
  if (playId) {
    const puzzle = puzzles.find((entry) => entry.id === playId);
    if (puzzle) openPlay(puzzle);
  }
}

start();
