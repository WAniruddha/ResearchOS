import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { launch } from './launch';

test('@security @sanity @e2e @package-boundary checks both sample outcomes without storing the restricted marker', async () => {
  const { app, page, errors, close } = await launch();
  const marker = 'SYNTHETIC-RESTRICTED-101';
  let diagnostics = '';
  const record = (chunk: Buffer) => { diagnostics += chunk.toString(); };
  app.process().stdout?.on('data', record);
  app.process().stderr?.on('data', record);
  try {
    await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
    const publicSample = page.getByRole('button', { name: 'Check public sample' });
    await publicSample.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Public sample verified (25 bytes).')).toBeVisible();
    const restrictedSample = page.getByRole('button', { name: 'Check restricted sample' });
    await restrictedSample.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Restricted sample blocked. Nothing was imported.')).toBeVisible();
    const refusal = await page.evaluate(value => window.researchOS!.inspectSample(value), marker);
    expect(refusal).toEqual({ ok: false, code: 'DENIED' });
    await page.getByRole('button', { name: 'Sensitive, locked' }).click();
    await expect(page.locator('main button')).toHaveText('Return to Home');
    await expect(page.locator('main input, main textarea')).toHaveCount(0);
    await page.getByRole('button', { name: 'Return to Home' }).click();
    await expect(page.getByRole('heading', { name: 'Home' })).toBeFocused();

    const directory = await app.evaluate(({ app }) => app.getPath('userData'));
    const db = new Database(join(directory, 'fixture.sqlite'), { readonly: true, fileMustExist: true });
    try {
      expect(db.prepare('SELECT count(*) FROM passages').pluck().get()).toBe(3);
      expect(db.prepare('SELECT count(*) FROM passages WHERE passages MATCH ?').pluck().get('"' + marker + '"')).toBe(0);
    } finally { db.close(); }
    // Inspect the synthetic SQLite file and any cache/log files produced by this session.
    const files = readdirSync(directory, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
    expect(files.length).toBeGreaterThan(1);
    for (const file of files) {
      const data = readFileSync(join(file.parentPath, file.name));
      expect(data.includes(marker) || data.includes(Buffer.from(marker, 'utf16le')) || file.name.includes(marker)).toBe(false);
    }
    expect(errors).toEqual([]);
  } finally { await close(); }
  expect(diagnostics).not.toContain(marker);
});

test('@security another sandboxed window receives a denial from the same named preload methods', async () => {
  const { app, close } = await launch();
  try {
    const responses = await app.evaluate(async ({ app, BrowserWindow }) => {
      const primary = BrowserWindow.getAllWindows()[0]!;
      const second = new BrowserWindow({ show: false, webPreferences: {
        session: primary.webContents.session, preload: app.getAppPath() + '/dist/preload/index.cjs',
        contextIsolation: true, nodeIntegration: false, sandbox: true,
      } });
      try {
        await second.loadURL('researchos://desktop/');
        return await second.webContents.executeJavaScript(
          "Promise.all([window.researchOS.getInfo(), window.researchOS.requestSample('public')])",
        );
      } finally { second.destroy(); }
    });
    expect(responses).toEqual([{ ok: false, code: 'DENIED' }, { ok: false, code: 'DENIED' }]);
  } finally { await close(); }
});

test('@security a navigation request leaves the installed top frame and its permissions intact', async () => {
  const { app, page, close } = await launch();
  try {
    const prevented = await app.evaluate(({ BrowserWindow }) => new Promise<boolean>((resolve, reject) => {
      const contents = BrowserWindow.getAllWindows()[0]!.webContents;
      const deadline = setTimeout(() => reject(new Error('No navigation decision observed.')), 4_000);
      const observed = (event: { defaultPrevented: boolean }) => setImmediate(() => {
        clearTimeout(deadline);
        resolve(event.defaultPrevented);
      });
      contents.once('will-navigate', observed);
      contents.once('will-frame-navigate', observed);
      void contents.executeJavaScript("location.assign('researchos://desktop/app.css')").catch(reject);
    }));
    expect(prevented).toBe(true);
    expect(page.url()).toBe('researchos://desktop/');
    expect(await page.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state)).toBe('denied');
  } finally { await close(); }
});
