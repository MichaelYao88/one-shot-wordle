/**
 * Print the generated book HTML files to PDFs with a local Chromium browser.
 *
 * Run `npm run books` to rebuild both the HTML and the PDFs.
 * Set BROWSER_PATH to override browser detection.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const buildDir = path.join(root, 'books/build');
const outputDir = path.join(root, 'public/books');
const volumes = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const candidates = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean);

const browser = candidates.find((candidate) => fs.existsSync(candidate));
if (!browser) {
  console.error('No Chromium browser found. Set BROWSER_PATH and try again.');
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForFile(file, timeoutMs = 45_000) {
  const startedAt = Date.now();
  let stableSize = -1;
  let stableCount = 0;
  while (Date.now() - startedAt < timeoutMs) {
    if (fs.existsSync(file)) {
      const size = fs.statSync(file).size;
      if (size > 0 && size === stableSize) stableCount++;
      else stableCount = 0;
      stableSize = size;
      if (stableCount >= 2) return;
    }
    await sleep(350);
  }
  throw new Error(`Timed out waiting for ${file}`);
}

for (const volume of volumes) {
  const htmlPath = path.join(buildDir, `one-shot-wordle-vol-${volume}.html`);
  const pdfPath = path.join(outputDir, `one-shot-wordle-vol-${volume}.pdf`);
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`Missing ${htmlPath}. Run scripts/build-books.ts first.`);
  }
  fs.rmSync(pdfPath, { force: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `one-shot-wordle-pdf-${volume}-`));
  const result = spawnSync(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      `--user-data-dir=${profile}`,
      pathToFileURL(htmlPath).href,
    ],
    { stdio: 'ignore' },
  );
  if (result.error) throw result.error;
  await waitForFile(pdfPath);
  console.log(
    `Volume ${volume}: ${path.relative(root, pdfPath)} (${(fs.statSync(pdfPath).size / 1024 / 1024).toFixed(2)} MB)`,
  );
  fs.rmSync(profile, { recursive: true, force: true });
}
