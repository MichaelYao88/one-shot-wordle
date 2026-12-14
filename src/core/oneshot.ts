import { scoreClue, type Tile } from './wordle';

export type PuzzleTier = 'hardest' | 'middle' | 'easiest' | 'only';

export interface Puzzle {
  rank: number;
  id: string;
  answer: string;
  clue: string;
  /** Reveal points from the clue's green / yellow / first-green tiles. */
  revealScore: number;
  /** 0-3 easier points because the answer itself is a common word in usage. */
  commonBonus: number;
  /** revealScore + commonBonus, used for ranking and difficulty bands. */
  score: number;
  greens: number;
  yellows: number;
  firstGreen: boolean;
  tiles: Tile[];
  tier: PuzzleTier;
}

export interface PuzzleMeta {
  generatedAt: string;
  answerCount: number;
  validCount: number;
  pseudoAnswerCount: number;
  candidateCount: number;
  uniqueClueCount: number;
  puzzleCount: number;
  commonRankCutoff: number;
  scoreMin: number;
  scoreMax: number;
  scoring: {
    green: number;
    yellow: number;
    firstGreen: number;
    commonMax: number;
  };
  answerCommonTiers: Array<{ maxRank: number; bonus: number }>;
}

export interface PuzzleData {
  meta: PuzzleMeta;
  puzzles: Puzzle[];
}

export interface BuildOptions {
  answers: readonly string[];
  valid: readonly string[];
  pseudoAnswers: readonly string[];
  /** Usage-frequency rank: lower is more common. */
  frequencyRank: ReadonlyMap<string, number>;
  commonRankCutoff: number;
}

interface ClueRecord {
  clue: string;
  score: number;
  greens: number;
  yellows: number;
  firstGreen: boolean;
  tiles: Tile[];
  preference: number;
}

interface AnswerBucket {
  scores: Set<number>;
  byScore: Map<number, ClueRecord>;
}

const SCORING = { green: 4, yellow: 2, firstGreen: 1, commonMax: 3 } as const;
const POWERS = [1, 3, 9, 27, 81] as const;

/**
 * Usage-frequency tiers for the answer. A more common answer is easier to
 * land on once the clue narrows the board, so it gets up to 3 easier points.
 */
export const ANSWER_COMMON_TIERS = [
  { maxRank: 2_000, bonus: 3 },
  { maxRank: 10_000, bonus: 2 },
  { maxRank: 30_000, bonus: 1 },
] as const;

export function answerCommonBonus(
  answer: string,
  frequencyRank: ReadonlyMap<string, number>,
): number {
  const rank = frequencyRank.get(answer) ?? Number.POSITIVE_INFINITY;
  for (const tier of ANSWER_COMMON_TIERS) {
    if (rank <= tier.maxRank) return tier.bonus;
  }
  return 0;
}

/**
 * Common valid-only words that end in s or -ed are treated as pseudo-answers.
 * They are not official answers, but a human could reasonably guess them, so a
 * clue is not truly one-shot unless it rules them out too.
 */
export function buildPseudoAnswers(
  valid: readonly string[],
  answers: readonly string[],
  frequencyRank: ReadonlyMap<string, number>,
  names: ReadonlySet<string>,
  cutoff: number,
): string[] {
  const answerSet = new Set(answers);
  return valid.filter((word) => {
    if (word.length !== 5) return false;
    if (answerSet.has(word)) return false;
    if (!word.endsWith('s') && !word.endsWith('ed')) return false;
    if (names.has(word)) return false;
    return (frequencyRank.get(word) ?? Number.POSITIVE_INFINITY) <= cutoff;
  });
}

function cluePreference(
  clue: string,
  answerSet: ReadonlySet<string>,
  frequencyRank: ReadonlyMap<string, number>,
): number {
  if (answerSet.has(clue)) return 0;
  return frequencyRank.get(clue) ?? 1_000_000;
}

/**
 * Find every one-shot clue, then keep up to three per answer:
 * the lowest-scoring clue, the median-scoring clue, and the highest-scoring
 * clue. Lower score means fewer letters were revealed, so it is harder.
 */
export function buildPuzzleData(options: BuildOptions): PuzzleData {
  const { answers, valid, pseudoAnswers, frequencyRank, commonRankCutoff } = options;
  const answerSet = new Set(answers);
  const candidateCount = answers.length + pseudoAnswers.length;
  const commonBonuses = answers.map((answer) => answerCommonBonus(answer, frequencyRank));

  const buckets: AnswerBucket[] = answers.map(() => ({
    scores: new Set<number>(),
    byScore: new Map<number, ClueRecord>(),
  }));

  const answerCodes = new Uint8Array(answers.length);
  const countsAnswers = new Uint16Array(243);
  const countsUniverse = new Uint16Array(243);
  const remaining = new Uint8Array(26);

  const code = (answer: string, guess: string): number => {
    remaining.fill(0);
    let value = 0;
    for (let index = 0; index < 5; index++) {
      const answerLetter = answer.charCodeAt(index) - 97;
      const guessLetter = guess.charCodeAt(index) - 97;
      if (answerLetter === guessLetter) {
        value += 2 * POWERS[index];
      } else {
        remaining[answerLetter]++;
      }
    }
    for (let index = 0; index < 5; index++) {
      const answerLetter = answer.charCodeAt(index) - 97;
      const guessLetter = guess.charCodeAt(index) - 97;
      if (answerLetter === guessLetter) continue;
      if (remaining[guessLetter] > 0) {
        remaining[guessLetter]--;
        value += POWERS[index];
      }
    }
    return value;
  };

  let uniqueClueCount = 0;

  for (const guess of valid) {
    countsAnswers.fill(0);
    countsUniverse.fill(0);

    for (let answerIndex = 0; answerIndex < answers.length; answerIndex++) {
      const feedback = code(answers[answerIndex], guess);
      answerCodes[answerIndex] = feedback;
      countsAnswers[feedback]++;
    }

    countsUniverse.set(countsAnswers);
    for (const pseudoAnswer of pseudoAnswers) {
      countsUniverse[code(pseudoAnswer, guess)]++;
    }

    for (let answerIndex = 0; answerIndex < answers.length; answerIndex++) {
      const answer = answers[answerIndex];
      if (guess === answer) continue;
      if (countsUniverse[answerCodes[answerIndex]] !== 1) continue;

      uniqueClueCount++;
      const score = scoreClue(answer, guess);
      const bucket = buckets[answerIndex];
      bucket.scores.add(score.score);

      const preference = cluePreference(guess, answerSet, frequencyRank);
      const previous = bucket.byScore.get(score.score);
      if (
        !previous
        || preference < previous.preference
        || (preference === previous.preference && guess < previous.clue)
      ) {
        bucket.byScore.set(score.score, {
          clue: guess,
          score: score.score,
          greens: score.greens,
          yellows: score.yellows,
          firstGreen: score.firstGreen,
          tiles: score.tiles,
          preference,
        });
      }
    }
  }

  const puzzles: Puzzle[] = [];

  for (let answerIndex = 0; answerIndex < answers.length; answerIndex++) {
    const answer = answers[answerIndex];
    const bucket = buckets[answerIndex];
    const scores = [...bucket.scores].sort((left, right) => left - right);
    if (scores.length === 0) continue;

    const hardScore = scores[0];
    const easyScore = scores[scores.length - 1];
    const middleScore = scores[Math.floor(scores.length / 2)];

    const selections: Array<{ score: number; tier: PuzzleTier }> = [];
    if (scores.length === 1) {
      selections.push({ score: hardScore, tier: 'only' });
    } else {
      selections.push({ score: hardScore, tier: 'hardest' });
      if (middleScore !== hardScore && middleScore !== easyScore) {
        selections.push({ score: middleScore, tier: 'middle' });
      }
      if (easyScore !== hardScore) {
        selections.push({ score: easyScore, tier: 'easiest' });
      }
    }

    const commonBonus = commonBonuses[answerIndex];
    for (const selection of selections) {
      const record = bucket.byScore.get(selection.score);
      if (!record) continue;
      puzzles.push({
        rank: 0,
        id: `${answer}-${selection.tier}`,
        answer,
        clue: record.clue,
        revealScore: record.score,
        commonBonus,
        score: record.score + commonBonus,
        greens: record.greens,
        yellows: record.yellows,
        firstGreen: record.firstGreen,
        tiles: record.tiles,
        tier: selection.tier,
      });
    }
  }

  puzzles.sort((left, right) => {
    if (left.score !== right.score) return left.score - right.score;
    if (left.greens !== right.greens) return right.greens - left.greens;
    if (left.firstGreen !== right.firstGreen) {
      return Number(right.firstGreen) - Number(left.firstGreen);
    }
    if (left.answer !== right.answer) return left.answer.localeCompare(right.answer);
    return left.clue.localeCompare(right.clue);
  });
  puzzles.forEach((puzzle, index) => {
    puzzle.rank = index + 1;
  });

  const scoreMin = puzzles[0]?.score ?? 0;
  const scoreMax = puzzles[puzzles.length - 1]?.score ?? 0;

  return {
    meta: {
      generatedAt: new Date().toISOString(),
      answerCount: answers.length,
      validCount: valid.length,
      pseudoAnswerCount: pseudoAnswers.length,
      candidateCount,
      uniqueClueCount,
      puzzleCount: puzzles.length,
      commonRankCutoff,
      scoreMin,
      scoreMax,
      scoring: SCORING,
      answerCommonTiers: ANSWER_COMMON_TIERS.map((tier) => ({ ...tier })),
    },
    puzzles,
  };
}
