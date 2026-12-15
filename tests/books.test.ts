import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const booksDir = path.join(process.cwd(), 'public/books');

describe('puzzle book PDFs', () => {
  it('ships nine distinct PDF volumes', () => {
    const hashes = new Set<string>();
    for (const volume of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      const file = path.join(booksDir, `one-shot-wordle-vol-${volume}.pdf`);
      expect(fs.existsSync(file), file).toBe(true);
      const buffer = fs.readFileSync(file);
      expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(buffer.length).toBeGreaterThan(5_000_000);
      hashes.add(crypto.createHash('sha256').update(buffer).digest('hex'));
    }
    expect(hashes.size).toBe(9);
  });
});
