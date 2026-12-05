import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test, type Page } from '@playwright/test';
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

async function clickRow(name: string, clicks: 1 | 2) {
  const { stdout } = await execute('python3', ['tests/linux/native-picker-row.py', name], { timeout: 9000 });
  const position = stdout.trim().split(/\s+/);
  await input('mousemove', ...position, 'click', '--repeat', String(clicks), '--delay', '100', '1');
}

test('@linux-picker imports displayed PDF rows with Enter and double-click and respects Escape', async () => {
  test.skip(process.env.RESEARCHOS_NATIVE_PICKER_TEST !== '1' || process.platform !== 'linux',
    'The Linux picker runner creates a private X display and session bus for native input.');
  const { page, close } = await launch(undefined, { review: true });
  try {
    await page.getByRole('navigation').getByRole('button', { name: 'Library', exact: true }).click();
    const library = page.getByRole('region', { name: 'Paper library' });
    const importButton = library.getByRole('button', { name: 'Import PDF', exact: true });
    await openPicker(page);
    await clickRow('01 Field observations.pdf', 1);
    await input('key', '--clearmodifiers', 'Return');
    await expect(importButton).toBeEnabled();
    await expect(library.getByRole('status')).toHaveText('PDF imported and indexed.');
    await expect(library.getByRole('button', { name: '01 Field observations', exact: true })).toBeVisible();

    await openPicker(page);
    await clickRow('03 Scanned plate.pdf', 2);
    await expect(importButton).toBeEnabled();
    await expect(library.getByRole('button', { name: '03 Scanned plate', exact: true })).toBeVisible();

    await openPicker(page);
    await input('key', '--clearmodifiers', 'Escape');
    await expect(importButton).toBeEnabled();
    await expect(library.getByRole('status')).toHaveText('Import cancelled. To try again, select a PDF and click Open in the file chooser.');
    await expect(library.locator('tbody tr')).toHaveCount(2);
  } finally { await close(); }
});
