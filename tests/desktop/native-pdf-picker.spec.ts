import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';
import { seedLibraryReview } from '../../src/main/pdf-review';
import { createDesktopProfile } from '../../src/main/profile';
import { launch } from './launch';

const execute = promisify(execFile);
const input = (...args: string[]) => execute('xdotool', args, { timeout: 5000 });

async function openPicker(page: Page) {
  await page.getByRole('button', { name: 'Import PDF', exact: true }).click();
  await expect.poll(async () => {
    try {
      const { stdout } = await input('search', '--onlyvisible', '--name', '^Import PDF$');
      const focus = await input('getwindowfocus');
      return /^\d+$/.test(stdout.trim()) && focus.stdout.trim() === stdout.trim();
    } catch { return false; }
  }).toBe(true);
}

test('@linux-picker confirms a selected PDF with Enter and preserves it after Escape', async () => {
  test.skip(process.env.RESEARCHOS_NATIVE_PICKER_TEST !== '1' || process.platform !== 'linux',
    'The Linux picker runner creates a private X display and session bus for native input.');
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const { page, close } = await launch(run, { review: true });
    try {
      await page.getByRole('navigation').getByRole('button', { name: 'Library', exact: true }).click();
      const file = join(seedLibraryReview(run.samples), '01 Field observations.pdf');

      await openPicker(page);
      await input('key', '--clearmodifiers', 'ctrl+l');
      await input('type', '--clearmodifiers', '--', file);
      await input('key', '--clearmodifiers', 'Return');
      const library = page.getByRole('region', { name: 'Paper library' });
      await expect(library.getByRole('button', { name: 'Import PDF', exact: true })).toBeEnabled();
      await expect(library.getByRole('status')).toHaveText('PDF imported and indexed.');
      await expect(page.getByRole('button', { name: '01 Field observations', exact: true })).toBeVisible();

      await openPicker(page);
      await input('key', '--clearmodifiers', 'Escape');
      await expect(library.getByRole('button', { name: 'Import PDF', exact: true })).toBeEnabled();
      await expect(library.getByRole('status')).toHaveText('Import cancelled. To try again, select a PDF and click Open in the file chooser.');
      await expect(page.locator('tbody tr')).toHaveCount(1);
    } finally { await close(); }
  } finally { run.remove(); }
});
