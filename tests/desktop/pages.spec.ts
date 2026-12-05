import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDesktopProfile } from '../../src/main/profile';
import { launch } from './launch';

test('@e2e @sanity @package-storage saves a real page across app restart and restores a separate copy', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const first = await launch(run);
    try {
      await first.page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
      await expect(first.page.getByRole('heading', { name: 'No pages yet' })).toBeVisible();
      await first.page.getByLabel('New page title').fill('Synthetic orbit');
      await first.page.getByRole('button', { name: 'Create page' }).click();
      await first.page.getByLabel('Page title', { exact: true }).fill('Synthetic orbit revised');
      await first.page.getByRole('button', { name: 'Save title' }).click();
      await expect(first.page.getByText('Title saved.')).toBeVisible();
    } finally { await first.close(); }
    const { page, close, errors } = await launch(run);
    try {
      await page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
      await page.getByRole('button', { name: 'Synthetic orbit revised' }).click();
      await page.getByText('Backup and recovery', { exact: true }).click();
      await page.getByRole('button', { name: 'Create backup' }).click();
      await expect(page.getByText('Backup created.')).toBeVisible();
      await page.getByLabel('Page title', { exact: true }).fill('Original only');
      await page.getByRole('button', { name: 'Save title' }).click();
      await expect(page.getByText('Title saved.')).toBeVisible();
      await page.getByRole('button', { name: 'Restore to new profile' }).click();
      await expect(page.getByLabel('Active profile').locator('option:checked')).toHaveText('Restored copy 1');
      await expect(page.getByRole('button', { name: 'Synthetic orbit revised' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Original only' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Check damaged sample' }).click();
      await expect(page.getByRole('alert')).toContainText('Backup failed its integrity check');
      await page.getByLabel('Active profile').selectOption('primary');
      await page.getByRole('button', { name: 'Original only' }).click();
      await page.getByLabel('Parent for new page').selectOption({ label: 'Original only' });
      await page.getByRole('button', { name: 'Archive page' }).click();
      await expect(page.getByRole('heading', { name: 'No pages yet' })).toBeVisible();
      await page.getByLabel('New page title').fill('Fresh root');
      await page.getByRole('button', { name: 'Create page' }).click();
      await expect(page.getByRole('heading', { name: 'Fresh root' })).toBeVisible();
      expect(errors).toEqual([]);
    } finally { await close(); }
  } finally { run.remove(); }
});

test('@visual @e2e shows loading, an empty tree, a stale title and an explicit retry', async () => {
  const { app, page, close } = await launch();
  try {
    const dir = join('test-results', 'visual', process.platform);
    mkdirSync(dir, { recursive: true });
    // Hold the list reply at the test boundary so the real loading view can be captured.
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('researchos:workspace:listTree');
      let release: (() => void) | undefined;
      ipcMain.handle('researchos:workspace:listTree', async () => {
        await new Promise<void>(resolve => { release = resolve; });
        return { ok: true, data: { profile: 'primary', needsRecovery: false, profiles: ['primary'], backups: [], pages: [], changed: null } };
      });
      ipcMain.on('r03-release-list', () => release?.());
    });
    await page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
    await expect(page.getByText('Loading pages…')).toBeVisible();
    await page.screenshot({ path: join(dir, 'pages-loading.png') });
    await app.evaluate(({ ipcMain }) => { ipcMain.emit('r03-release-list'); });
    await expect(page.getByRole('heading', { name: 'No pages yet' })).toBeVisible();
    await page.screenshot({ path: join(dir, 'pages-empty.png') });
    await page.getByLabel('New page title').fill('Fixture');
    await page.getByRole('button', { name: 'Create page' }).click();
    await expect(page.getByRole('textbox', { name: 'Page body' })).toBeEditable();
    await page.getByLabel('Page title', { exact: true }).fill('My draft');
    const data = await page.evaluate(async () => {
      const api = window.researchOS!.workspace;
      const button = document.querySelector('.page-list button');
      if (button?.textContent !== 'Fixture') throw new Error('Expected fixture');
      // A second editor obtains a snapshot through a named read via the last create receipt.
      const id = crypto.randomUUID();
      const other = await api.createPage({ profile: 'primary', id, title: 'Another page', parent: null });
      if (!other.ok) throw new Error('Missing workspace');
      const fixture = other.data.pages.find(p => p.title === 'Fixture')!;
      const changed = await api.renamePage({ profile: 'primary', id: fixture.id, revision: fixture.revision, title: 'Newer value' });
      if (!changed.ok) throw new Error('Missing competing save');
      return changed.data;
    });
    await app.evaluate(({ ipcMain }, state) => {
      ipcMain.removeHandler('researchos:workspace:listTree');
      ipcMain.handle('researchos:workspace:listTree', () => ({ ok: true, data: state }));
    }, data);
    await page.getByText('Backup and recovery', { exact: true }).click();
    await page.getByRole('button', { name: 'Create backup' }).click();
    await expect(page.getByText('Backup created.')).toBeVisible();
    await page.getByRole('button', { name: 'Save title' }).click();
    await expect(page.getByRole('alert')).toContainText('Reload before saving again.');
    await page.screenshot({ path: join(dir, 'pages-save-error.png') });
    await page.getByRole('button', { name: 'Reload pages' }).click();
    await expect(page.getByRole('heading', { name: 'Newer value' })).toBeVisible();
    await expect(page.getByLabel('Page title', { exact: true })).toHaveValue('My draft');
    await page.getByRole('button', { name: 'Save title' }).click();
    await expect(page.getByRole('heading', { name: 'My draft' })).toBeVisible();
    await page.screenshot({ path: join(dir, 'pages-retry.png') });
  } finally { await close(); }
});


for (const [width, height] of [[1280, 800], [1920, 1080]] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test('@visual Pages with a long title in ' + theme + ' at ' + width + '×' + height, async () => {
      const { page, close } = await launch();
      try {
        await page.setViewportSize({ width, height });
        if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
        await page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
        const title = 'Synthetic observations · '.repeat(6).trim();
        await page.getByLabel('New page title').fill(title);
        await page.getByRole('button', { name: 'Create page' }).click();
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await expect(page.getByRole('textbox', { name: 'Page body' })).toBeEditable();
        await page.getByLabel('Page title', { exact: true }).blur();
        const viewport = await page.evaluate(() => ({
          visible: document.documentElement.clientWidth, content: document.documentElement.scrollWidth, window: innerWidth,
        }));
        expect(viewport.window).toBe(width);
        expect(viewport.content).toBe(viewport.visible);
        const options = { animations: 'disabled' as const, mask: [page.getByLabel(/^Build /)] };
        const image = await page.screenshot(options);
        expect((await page.screenshot(options)).equals(image)).toBe(true);
        const name = 'pages-' + theme + '-' + width + 'x' + height + '.png';
        const dir = join('test-results', 'visual', process.platform);
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, name), image);
        const approved = join('tests', 'desktop', 'baselines', process.platform, name);
        if (existsSync(approved)) expect(image.equals(readFileSync(approved))).toBe(true);
      } finally { await close(); }
    });
  }
}

test('@e2e opens the recovery controls when the selected synthetic profile cannot open', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const first = await launch(run);
    try {
      await first.page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
      await first.page.getByLabel('New page title').fill('Recoverable page');
      await first.page.getByRole('button', { name: 'Create page' }).click();
      await first.page.getByText('Backup and recovery', { exact: true }).click();
      await first.page.getByRole('button', { name: 'Create backup' }).click();
      await expect(first.page.getByText('Backup created.')).toBeVisible();
    } finally { await first.close(); }
    const file = join(run.directory, 'workspace', 'profiles', 'primary', 'workspace.sqlite');
    writeFileSync(file, 'damaged synthetic profile');
    const reopened = await launch(run);
    try {
      await reopened.page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
      await expect(reopened.page.getByRole('alert')).toContainText('This profile could not be opened');
      await reopened.page.getByRole('button', { name: 'Restore to new profile' }).click();
      await expect(reopened.page.getByRole('button', { name: 'Recoverable page' })).toBeVisible();
      expect(readFileSync(file, 'utf8')).toBe('damaged synthetic profile');
    } finally { await reopened.close(); }
  } finally { run.remove(); }
});
