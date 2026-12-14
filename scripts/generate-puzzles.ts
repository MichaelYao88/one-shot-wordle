import fs from 'node:fs';
import path from 'node:path';
import { buildPseudoAnswers, buildPuzzleData } from '../src/core/oneshot';

const root = process.cwd();

function readJson<T>(relativePath: string): T {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8')) as T;
}

function argument(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found?.slice(prefix.length);
}

const answers = readJson<string[]>('src/data/answers.json');
const valid = readJson<string[]>('src/data/valid.json');
const cutoff = Number(argument('cutoff') ?? 20_000);

if (!Number.isFinite(cutoff) || cutoff <= 0) {
  throw new Error('--cutoff must be a positive number');
}

const rank = new Map<string, number>();
const frequencyLines = fs
  .readFileSync(path.join(root, 'src/data/en-50k.txt'), 'utf8')
  .split(/\r?\n/);
frequencyLines.forEach((line, index) => {
  const word = line.trim().split(/\s+/)[0]?.toLowerCase();
  if (word) rank.set(word, index + 1);
});

const names = new Set(
  fs
    .readFileSync(path.join(root, 'src/data/names.txt'), 'utf8')
    .toLowerCase()
    .split(/\r?\n/)
    .map((name) => name.trim())
    .filter(Boolean),
);

const startedAt = Date.now();
const pseudoAnswers = buildPseudoAnswers(valid, answers, rank, names, cutoff);
const data = buildPuzzleData({
  answers,
  valid,
  pseudoAnswers,
  frequencyRank: rank,
  commonRankCutoff: cutoff,
});

fs.writeFileSync(
  path.join(root, 'src/data/pseudo-answers.json'),
  `${JSON.stringify(pseudoAnswers, null, 0)}\n`,
);
fs.writeFileSync(
  path.join(root, 'src/data/puzzles.json'),
  `${JSON.stringify(data, null, 0)}\n`,
);

console.log(
  [
    `answers: ${data.meta.answerCount}`,
    `valid guesses: ${data.meta.validCount}`,
    `pseudo-answers: ${data.meta.pseudoAnswerCount} (rank <= ${cutoff})`,
    `candidates: ${data.meta.candidateCount}`,
    `unique clues: ${data.meta.uniqueClueCount}`,
    `puzzles: ${data.meta.puzzleCount}`,
    `score range: ${data.meta.scoreMin}-${data.meta.scoreMax} (reveal + answer usage bonus)`,
    `elapsed: ${((Date.now() - startedAt) / 1000).toFixed(1)}s`,
  ].join('\n'),
);
