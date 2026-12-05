import { expect, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export async function captureStable(page: Page, name: string) {
  const directory = join('test-results', 'visual', process.platform);
  mkdirSync(directory, { recursive: true });
  const options = { animations: 'disabled' as const, mask: [page.getByLabel(/^Build /)] };
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
  let previous = await page.screenshot(options);
  await expect.poll(async () => {
    const next = await page.screenshot(options);
    const equal = previous.equals(next);
    previous = next;
    return equal;
  }, { timeout: 5000, intervals: [100] }).toBe(true);
  writeFileSync(join(directory, name), previous);
  const approved = join('tests', 'desktop', 'baselines', process.platform, name);
  if (existsSync(approved)) expect(previous.equals(readFileSync(approved))).toBe(true);
}
