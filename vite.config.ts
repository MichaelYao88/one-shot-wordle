import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative assets keep the build working on GitHub Pages project paths.
  base: './',
  build: {
    target: 'es2020',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
