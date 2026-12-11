import { describe, expect, it } from 'vitest';
import {
  countTiles,
  difficultyLabel,
  feedbackCode,
  scoreClue,
  scoreGuess,
} from '../src/core/wordle';

describe('Wordle feedback', () => {
  it('marks a simple mixed row', () => {
    expect(scoreGuess('abbey', 'babes')).toEqual([
      'present',
      'present',
      'correct',
      'correct',
      'absent',
    ]);
  });

  it('does not reuse duplicate letters', () => {
    expect(scoreGuess('allee', 'eerie')).toEqual([
      'present',
      'absent',
      'absent',
      'absent',
      'correct',
    ]);
  });

  it('matches the base-3 feedback code', () => {
    const cases = [
      ['crane', 'slate'],
      ['abbey', 'babes'],
      ['allee', 'eerie'],
      ['sassy', 'assay'],
      ['civic', 'cacao'],
      ['array', 'rarer'],
    ] as const;
    for (const [answer, guess] of cases) {
      const tiles = scoreGuess(answer, guess);
      const encoded = tiles.reduce(
        (value, tile, index) => value + (tile === 'correct' ? 2 : tile === 'present' ? 1 : 0) * 3 ** index,
        0,
      );
      expect(feedbackCode(answer, guess)).toBe(encoded);
    }
  });
});

describe('clue score', () => {
  it('uses green = 4, yellow = 2, and first green = +1', () => {
    const score = scoreClue('aback', 'abaca');
    expect(score.tiles).toEqual(['correct', 'correct', 'correct', 'correct', 'absent']);
    expect(score.greens).toBe(4);
    expect(score.yellows).toBe(0);
    expect(score.firstGreen).toBe(true);
    expect(score.score).toBe(17);
  });

  it('counts yellows and the first-letter green independently', () => {
    const score = scoreClue('untie', 'unite');
    expect(score.greens).toBe(3);
    expect(score.yellows).toBe(2);
    expect(score.firstGreen).toBe(true);
    expect(score.score).toBe(17);
  });

  it('counts tiles without caring about position', () => {
    expect(countTiles(['present', 'absent', 'correct', 'present', 'absent'])).toEqual({
      greens: 1,
      yellows: 2,
      firstGreen: false,
    });
  });

  it('labels score bands', () => {
    expect(difficultyLabel(2)).toBe('Brutal');
    expect(difficultyLabel(6)).toBe('Hard');
    expect(difficultyLabel(9)).toBe('Medium');
    expect(difficultyLabel(13)).toBe('Easy');
    expect(difficultyLabel(17)).toBe('Trivial');
  });
});
