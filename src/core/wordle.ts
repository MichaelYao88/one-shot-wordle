export const WORD_LENGTH = 5;

export type Tile = 'correct' | 'present' | 'absent';

export interface TileCounts {
  greens: number;
  yellows: number;
  firstGreen: boolean;
}

export interface ClueScore extends TileCounts {
  tiles: Tile[];
  score: number;
}

const POWERS = [1, 3, 9, 27, 81] as const;

/**
 * Standard Wordle feedback, including duplicate-letter handling.
 *
 * Greens are claimed first. Remaining answer letters are then spent on the
 * earliest yellow matches, so a guess cannot claim more copies of a letter
 * than the answer actually contains.
 */
export function scoreGuess(answer: string, guess: string): Tile[] {
  if (answer.length !== WORD_LENGTH || guess.length !== WORD_LENGTH) {
    throw new Error(`Wordle words must be ${WORD_LENGTH} letters`);
  }

  const tiles: Tile[] = Array.from({ length: WORD_LENGTH }, () => 'absent');
  const remaining = new Uint8Array(26);

  for (let index = 0; index < WORD_LENGTH; index++) {
    const answerLetter = answer.charCodeAt(index) - 97;
    const guessLetter = guess.charCodeAt(index) - 97;
    if (answerLetter === guessLetter) {
      tiles[index] = 'correct';
    } else {
      remaining[answerLetter]++;
    }
  }

  for (let index = 0; index < WORD_LENGTH; index++) {
    if (tiles[index] === 'correct') continue;
    const guessLetter = guess.charCodeAt(index) - 97;
    if (remaining[guessLetter] > 0) {
      remaining[guessLetter]--;
      tiles[index] = 'present';
    }
  }

  return tiles;
}

/** Base-3 feedback code. Useful when scanning many candidates quickly. */
export function feedbackCode(answer: string, guess: string): number {
  const remaining = new Uint8Array(26);
  let code = 0;

  for (let index = 0; index < WORD_LENGTH; index++) {
    const answerLetter = answer.charCodeAt(index) - 97;
    const guessLetter = guess.charCodeAt(index) - 97;
    if (answerLetter === guessLetter) {
      code += 2 * POWERS[index];
    } else {
      remaining[answerLetter]++;
    }
  }

  for (let index = 0; index < WORD_LENGTH; index++) {
    const answerLetter = answer.charCodeAt(index) - 97;
    const guessLetter = guess.charCodeAt(index) - 97;
    if (answerLetter === guessLetter) continue;
    if (remaining[guessLetter] > 0) {
      remaining[guessLetter]--;
      code += POWERS[index];
    }
  }

  return code;
}

export function countTiles(tiles: readonly Tile[]): TileCounts {
  let greens = 0;
  let yellows = 0;
  for (const tile of tiles) {
    if (tile === 'correct') greens++;
    else if (tile === 'present') yellows++;
  }
  return { greens, yellows, firstGreen: tiles[0] === 'correct' };
}

/**
 * Difficulty score used by the project:
 * green = 4, yellow = 2, first-position green = +1.
 *
 * Higher means more letters were given away, which makes the puzzle easier.
 */
export function scoreClue(answer: string, guess: string): ClueScore {
  const tiles = scoreGuess(answer, guess);
  const counts = countTiles(tiles);
  return {
    tiles,
    ...counts,
    score: counts.greens * 4 + counts.yellows * 2 + (counts.firstGreen ? 1 : 0),
  };
}

export function difficultyLabel(score: number): string {
  if (score <= 4) return 'Brutal';
  if (score <= 7) return 'Hard';
  if (score <= 11) return 'Medium';
  if (score <= 14) return 'Easy';
  return 'Trivial';
}
