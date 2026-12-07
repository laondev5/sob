import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const exe = path.join(process.env.LOCALAPPDATA, 'ms-playwright', 'chromium-1248', 'chrome-win64', 'chrome.exe');
const screensBase = 'http://127.0.0.1:4173/screens/';
const rootBase = 'http://127.0.0.1:4173/';
const outDir = path.resolve('../../.scratch/shots');
fs.mkdirSync(outDir, { recursive: true });

const args = process.argv.slice(2);
if (!args.length) {
  console.error('Usage: node shot.mjs <screen|m:screen> [...]');
  process.exit(1);
}

const browser = await chromium.launch({ executablePath: exe, headless: true });
for (const raw of args) {
  const mobile = raw.startsWith('m:');
  const isRoot = raw.includes('root:');
  const name = raw.replace(/^m:/, '').replace(/^root:/, '');
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  await page.goto((isRoot ? rootBase : screensBase) + name + '.html', { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(900);
  const suffix = mobile ? '-mobile' : '-full';
  await page.screenshot({ path: path.join(outDir, name + suffix + '.png'), fullPage: true });
  if (!mobile) await page.screenshot({ path: path.join(outDir, name + '.png') });
  await page.close();
  console.log('shot', name, mobile ? '(mobile)' : '');
}
await browser.close();
