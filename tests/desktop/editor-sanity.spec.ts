import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { launch, launchNotebook } from './launch';
import { createDesktopProfile } from '../../src/main/profile';

test('@sanity @e2e autosave feedback explains the next edit, holds a failed write open, retries and flushes on close', async () => {
  const fixture = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const first = await launchNotebook(fixture);
    const page = first.page;
    const body = page.getByRole('textbox', { name: 'Page body' });
    await expect(body).toContainText('Quartz observations');
    await expect(page.getByText('Autosave', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save title' })).toHaveCount(0);
    await body.locator('p').first().click();
    await page.keyboard.press('End');
    const before = await body.textContent();
    await page.getByText('Review tools', { exact: true }).click();
    await page.getByRole('button', { name: 'Simulate next write failure' }).click();
    const instruction = page.getByText(/type .*retry proof/i);
    await expect(instruction).toBeVisible();
    expect(await body.textContent()).toBe(before);
    await expect(body).toBeFocused();
    await page.keyboard.type(' Retry quartz.');
    await expect(page.getByRole('alert')).toContainText('Save failed');
    await expect(instruction).toHaveCount(0);
    await first.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close());
    await expect(page.getByRole('button', { name: 'Retry save' })).toBeEnabled();
    await page.getByRole('button', { name: 'Retry save' }).click();
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    await body.locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' Flush on close.');
    const expected = await body.textContent();
    expect(expected).toContain('Retry quartz.'); expect(expected).toContain('Flush on close.');
    await first.close();
    const next = await launchNotebook(fixture);
    try {
      await expect(next.page.getByRole('textbox', { name: 'Page body' })).toHaveText(expected!);
      expect(next.errors).toEqual([]);
    } finally { await next.close(); }
  } finally { fixture.remove(); }
});

test('@e2e @sanity broken links and stale saves preserve the draft until the owner resolves the conflict', async () => {
  const desktop = await launchNotebook();
  const { page } = desktop;
  try {
    const body = page.getByRole('textbox', { name: 'Page body' });
    await body.getByRole('link', { name: 'Calibration notes' }).click();
    await page.getByRole('button', { name: 'Archive page' }).click();
    await expect(page.getByText('Page archived.', { exact: true })).toBeVisible();
    await page.getByRole('region', { name: 'Page list' }).getByRole('button', { name: 'Field notebook', exact: true }).click();
    await body.getByRole('link', { name: 'Broken link' }).click();
    await expect(page.getByText('Broken link. The linked page is archived or unavailable.')).toBeVisible();
    await page.evaluate(async () => {
      const api = window.researchOS!;
      const state = await api.workspace.listTree();
      if (!state.ok) throw new Error('Missing fixture');
      const page = state.data.pages.find(p => p.title === 'Field notebook')!;
      const saved = await api.editor!.save({
id: page.id, profile: state.data.profile, revision: page.revision,
        blocks: [{ id: crypto.randomUUID(), kind: 'paragraph', runs: [{ text: 'Competing version' }] }]
});
      if (!saved.ok) throw new Error('Missing competing revision');
    });
    await body.locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type('My retained draft');
    await expect(page.getByRole('alert')).toContainText('newer revision');
    await page.getByRole('button', { name: 'Compare saved version' }).click();
    await expect(page.getByRole('region', { name: 'Saved version' })).toContainText('Competing version');
    await expect(body).toContainText('My retained draft');
    const dir = join('test-results', 'visual', process.platform);
    mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: join(dir, 'editor-conflict.png') });
    await page.getByRole('button', { name: 'Use saved version' }).click();
    await expect(body).toHaveText('Competing version');
    await page.getByLabel('Page title', { exact: true }).fill('Resolved notebook');
    await page.getByRole('button', { name: 'Save title' }).click();
    await expect(page.getByText('Title saved.', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    expect(desktop.errors).toEqual([]);
  } finally { await desktop.close(); }
});

test('@sanity @e2e an externally archived page can recover its local draft into a new page', async () => {
  const { page, close } = await launchNotebook();
  try {
    const body = page.getByRole('textbox', { name: 'Page body' });
    await body.getByRole('link', { name: 'Calibration notes' }).click();
    await expect(body).toContainText('Fixture series');
    await page.evaluate(async () => {
      const api = window.researchOS!;
      const state = await api.workspace.listTree();
      if (!state.ok) throw new Error('Missing fixture');
      const target = state.data.pages.find(p => p.title === 'Calibration notes')!;
      const result = await api.workspace.archivePage({ id: target.id, profile: state.data.profile, revision: target.revision });
      if (!result.ok) throw new Error(result.code);
    });
    await body.click(); await page.keyboard.type(' salvaged reading ');
    await expect(page.getByRole('alert')).toContainText('newer revision');
    await page.getByRole('button', { name: 'Save as new page' }).click();
    await expect(page.getByRole('heading', { name: 'Calibration notes (recovered)' })).toBeVisible();
    await expect(body).toContainText('salvaged reading');
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
  } finally { await close(); }
});

test('@e2e a pending workspace operation freezes the outgoing editor before accepting more input', async () => {
  const { app, page, close } = await launchNotebook();
  try {
    const body = page.getByRole('textbox', { name: 'Page body' });
    const original = await body.textContent();
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('researchos:workspace:createBackup');
      ipcMain.handle('researchos:workspace:createBackup', () => new Promise(resolve => {
        ipcMain.once('r04-finish-backup', () => resolve({ ok: false, code: 'BUSY', message: 'Recovery is in progress. Try again when it finishes.' }));
      }));
    });
    await page.getByText('Backup and recovery', { exact: true }).click();
    await page.getByRole('button', { name: 'Create backup' }).click();
    await expect.poll(() => body.evaluate(el => Boolean(el.closest('[inert]')))).toBe(true);
    await body.evaluate(el => (el as HTMLElement).focus());
    await page.keyboard.type('late input');
    expect(await body.textContent()).toBe(original);
    await app.evaluate(({ ipcMain }) => { ipcMain.emit('r04-finish-backup'); });
    await expect(page.getByRole('alert')).toContainText('Recovery is in progress');
    await expect.poll(() => body.evaluate(el => Boolean(el.closest('[inert]')))).toBe(false);
  } finally { await close(); }
});

test('@sanity all editor controls stay frozen while recovery copies the retained draft', async () => {
  const {app,page,close}=await launchNotebook();
  try {
    const body=page.getByRole('textbox',{name:'Page body'});
    await page.getByText('Review tools',{exact:true}).click();
    await page.getByRole('button',{name:'Simulate next write failure'}).click();
    await body.locator('p').first().click(); await page.keyboard.type(' retained');
    await expect(page.getByRole('alert')).toContainText('Save failed');
    await app.evaluate(({ipcMain})=>{
      ipcMain.removeHandler('researchos:editor:copy');
      ipcMain.handle('researchos:editor:copy',()=>new Promise(resolve=>{
        ipcMain.once('r04-release-copy',()=>resolve({ok:false,code:'BUSY',message:'Recovery is in progress. Try again when it finishes.'}));
      }));
    });
    await page.getByRole('button',{name:'Save as new page'}).click();
    const panel=page.locator('section.document');
    const task=panel.locator('button[role=checkbox]');
    await expect.poll(()=>task.evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
    await expect.poll(()=>panel.locator('button').filter({hasText:/^Undo$/}).evaluate(el=>Boolean(el.closest('[inert]')))).toBe(true);
    await app.evaluate(({ipcMain})=>{ipcMain.emit('r04-release-copy');});
    await expect(page.getByText('Recovery is in progress. Try again when it finishes.')).toBeVisible();
    await page.getByRole('button',{name:'Retry save'}).click();
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    await expect(body).toContainText('retained');
  } finally {await close();}
});

test('@e2e @sanity autosave feedback and Retry stay in view when editing the end of a long page', async () => {
  const { page, close } = await launch(undefined, { review: true });
  try {
    await page.evaluate(async () => {
      const api = window.researchOS!;
      const id = crypto.randomUUID();
      const created = await api.workspace.createPage({ profile: 'primary', id, parent: null, title: 'Autosave scroll test' });
      if (!created.ok) throw new Error(created.code);
      const saved = await api.editor!.save({ profile: 'primary', id, revision: 1,
        blocks: Array.from({ length: 48 }, (_, i) => ({
          id: crypto.randomUUID(), kind: 'paragraph', runs: [{ text: 'Quartz observation ' + (i + 1) + ' · ' + 'sample '.repeat(16) }]
        })) });
      if (!saved.ok) throw new Error(saved.code);
    });
    await page.getByRole('navigation').getByRole('button', { name: 'Pages', exact: true }).click();
    await page.getByRole('region', { name: 'Page list' }).getByRole('button', { name: 'Autosave scroll test' }).click();
    const body = page.getByRole('textbox', { name: 'Page body' });
    const last = body.locator('p').last();
    await last.click();
    await page.keyboard.press('End');
    await page.getByText('Review tools', { exact: true }).click();
    await page.getByRole('button', { name: 'Simulate next write failure' }).click();
    await expect(page.getByText(/type .*retry proof/i)).toBeInViewport();
    await page.keyboard.type(' retry proof');
    const state = page.getByLabel('Save state');
    await expect(state).toHaveText('Error');
    await expect(state).toBeInViewport();
    const retry = page.getByRole('button', { name: 'Retry save' });
    await expect(retry).toBeInViewport();
    await expect(last).toBeInViewport();
    await retry.click();
    await expect(state).toHaveText('Saved');
    await expect(last).toContainText('retry proof');
  } finally {
    const retry = page.getByRole('button', { name: 'Retry save' });
    if (await retry.count()) await retry.click();
    await close();
  }
});
