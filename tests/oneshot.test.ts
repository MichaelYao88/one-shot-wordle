import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildPseudoAnswers } from '../src/core/oneshot';
import type { PuzzleData } from '../src/core/oneshot';
import { feedbackCode, scoreClue } from '../src/core/wordle';

const root = process.cwd();
const readJson = <T>(relative: string): T =>
  JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8')) as T;

const answers = readJson<string[]>('src/data/answers.json');
const valid = readJson<string[]>('src/data/valid.json');
const pseudoAnswers = readJson<string[]>('src/data/pseudo-answers.json');
const data = readJson<PuzzleData>('src/data/puzzles.json');

describe('pseudo-answer selection', () => {
  it('selects common guess-only words ending in s or ed', () => {
    const rank = new Map([
      ['cares', 10],
      ['cared', 20],
      ['crane', 1],
      ['slate', 2],
      ['plumb', 30_000],
    ]);
    const names = new Set<string>();
    const picked = buildPseudoAnswers(
      ['crane', 'cares', 'cared', 'slate', 'plumb'],
      ['crane'],
      rank,
      names,
      20_000,
    );
    expect(picked).toEqual(['cares', 'cared']);
  });

  it('ignores names, official answers, rare words, and non-s/ed words', () => {
    const rank = new Map([
      ['cares', 10],
      ['cared', 20],
      ['crane', 1],
      ['slate', 2],
    ]);
    const names = new Set(['cared']);
    const picked = buildPseudoAnswers(
      ['crane', 'cares', 'cared', 'slate'],
      ['crane'],
      rank,
      names,
      20_000,
    );
    expect(picked).toEqual(['cares']);
  });
});

describe('generated puzzle dataset', () => {
  const answerSet = new Set(answers);
  const validSet = new Set(valid);
  const universe = [...answers, ...pseudoAnswers];

  it('has the expected metadata', () => {
    expect(data.meta.answerCount).toBe(answers.length);
    expect(data.meta.validCount).toBe(valid.length);
    expect(data.meta.pseudoAnswerCount).toBe(pseudoAnswers.length);
    expect(data.meta.candidateCount).toBe(answers.length + pseudoAnswers.length);
    expect(data.meta.puzzleCount).toBe(data.puzzles.length);
    expect(data.meta.scoring).toEqual({ green: 4, yellow: 2, firstGreen: 1 });
    expect(data.puzzles.length).toBeGreaterThan(6000);
  });

  it('has unique ids and valid words', () => {
    const ids = new Set<string>();
    for (const puzzle of data.puzzles) {
      expect(ids.has(puzzle.id)).toBe(false);
      ids.add(puzzle.id);
      expect(answerSet.has(puzzle.answer)).toBe(true);
      expect(validSet.has(puzzle.clue)).toBe(true);
      expect(puzzle.clue).not.toBe(puzzle.answer);
      expect(puzzle.tiles).toHaveLength(5);
      expect(puzzle.rank).toBeGreaterThan(0);
    }
  });

  it('computes the stored score and tile colors correctly', () => {
    for (const puzzle of data.puzzles) {
      const score = scoreClue(puzzle.answer, puzzle.clue);
      expect(puzzle.tiles).toEqual(score.tiles);
      expect(puzzle.score).toBe(score.score);
      expect(puzzle.greens).toBe(score.greens);
      expect(puzzle.yellows).toBe(score.yellows);
      expect(puzzle.firstGreen).toBe(score.firstGreen);
    }
  });

  it('sorts hard to easy, then deterministically', () => {
    for (let index = 1; index < data.puzzles.length; index++) {
      const previous = data.puzzles[index - 1];
      const current = data.puzzles[index];
      expect(
        previous.score < current.score
          || (
            previous.score === current.score
            && (
              previous.greens > current.greens
              || (
                previous.greens === current.greens
                && (
                  Number(previous.firstGreen) > Number(current.firstGreen)
                  || (
                    previous.firstGreen === current.firstGreen
                    && (
                      previous.answer < current.answer
                      || (previous.answer === current.answer && previous.clue <= current.clue)
                    )
                  )
                )
              )
            )
          ),
      ).toBe(true);
      expect(current.rank).toBe(index + 1);
    }
  });

  it('keeps exactly one candidate for every clue', () => {
    const candidateCodes = new Uint16Array(universe.length);
    for (const puzzle of data.puzzles) {
      let matches = 0;
      const targetCode = feedbackCode(puzzle.answer, puzzle.clue);
      for (let index = 0; index < universe.length; index++) {
        candidateCodes[index] = feedbackCode(universe[index], puzzle.clue);
        if (candidateCodes[index] === targetCode) matches++;
      }
      expect(matches, `${puzzle.answer} / ${puzzle.clue}`).toBe(1);
    }
  });

  it('stores one to three puzzles per answer', () => {
    const byAnswer = new Map<string, number>();
    for (const puzzle of data.puzzles) {
      byAnswer.set(puzzle.answer, (byAnswer.get(puzzle.answer) ?? 0) + 1);
    }
    expect(byAnswer.size).toBe(answers.length);
    for (const count of byAnswer.values()) {
      expect(count).toBeGreaterThanOrEqual(1);
      expect(count).toBeLessThanOrEqual(3);
    }
  });
});
