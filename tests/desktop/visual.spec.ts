import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch';

for (const [width, height] of [[1280, 800], [1920, 1080]] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test('@visual ' + width + '×' + height + ' ' + theme, async () => {
      const { page, close } = await launch();
      try {
        await page.setViewportSize({ width, height });
        if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
        const nav = page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true });
        await nav.focus();
        await page.keyboard.press('Tab');
        const next = page.getByRole('navigation').getByRole('button', { name: 'Pages', exact: true });
        await expect(next).toBeFocused();
        expect(await next.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('solid');
        expect(await page.evaluate(() => [
          innerWidth, innerHeight, document.documentElement.scrollWidth, document.documentElement.scrollHeight,
        ])).toEqual([width, height, width, height]);
        const first = await page.screenshot({ animations: 'disabled' });
        const second = await page.screenshot({ animations: 'disabled' });
        expect(second.equals(first)).toBe(true);
        const dir = join('test-results', 'visual', process.platform);
        mkdirSync(dir, { recursive: true });
        const filename = theme + '-' + width + 'x' + height + '.png';
        writeFileSync(join(dir, filename), first);
        const approved = join('tests', 'desktop', 'baselines', process.platform, filename);
        const comparison = await page.screenshot({ animations: 'disabled', mask: [page.getByLabel(/^Build /)] });
        writeFileSync(join(dir, 'comparison-' + filename), comparison);
        if (existsSync(approved)) expect(comparison.equals(readFileSync(approved))).toBe(true);
        else console.log('Captured candidate; owner baseline comparison pending: ' + filename);
      } finally { await close(); }
    });
  }
}

test('@visual keyboard-accessible empty, locked, loading and error states', async () => {
  const { app, page, close } = await launch();
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    const dir = join('test-results', 'visual', process.platform);
    mkdirSync(dir, { recursive: true });
    for (const route of ['Pages', 'Library', 'Sensitive']) {
      await page.getByRole('navigation').getByRole('button', { name: route, exact: route !== 'Sensitive' }).click();
      await expect(page.getByRole('heading', { level: 1, name: route })).toBeFocused();
      await page.screenshot({ path: join(dir, route.toLowerCase() + '.png') });
      if (route === 'Library') {
        const sample = page.getByRole('button', { name: 'Check restricted sample' });
        await sample.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByText('Restricted sample blocked. Nothing was imported.')).toBeVisible();
        await page.screenshot({ path: join(dir, 'restricted-sample.png') });
      }
    }
    // Hold the one read-only mock response in the test process to make each state observable.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('researchos:desktop-info');
      ipcMain.handle('researchos:desktop-info', () => new Promise(resolve => {
        ipcMain.once('r01-test-deny', () => resolve({ ok: false, code: 'DENIED', message: 'Operation unavailable.' }));
      }));
    });
    await page.reload();
    await expect(page.getByText('Checking build identity…')).toBeVisible();
    await page.screenshot({ path: join(dir, 'loading.png') });
    await app.evaluate(({ ipcMain }) => { ipcMain.emit('r01-test-deny'); });
    await expect(page.getByRole('alert')).toContainText('Build identity unavailable');
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await page.screenshot({ path: join(dir, 'identity-error.png') });
  } finally { await close(); }
});
