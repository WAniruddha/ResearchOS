import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { launch } from './launch';
import { createDesktopProfile } from '../../src/main/profile';

test('@sanity @e2e a failed write holds the native window open, retries the draft and flushes the next edit on close', async () => {
  const fixture = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const first = await launch(fixture, { review: true });
    const page = first.page;
    const body = page.getByRole('textbox', { name:'Page body' });
    await expect(body).toContainText('Quartz observations');
    await page.getByText('Review tools',{ exact:true }).click();
    await page.getByRole('button',{ name:'Simulate next write failure' }).click();
    await body.locator('p').first().click();
    await page.keyboard.press('End'); await page.keyboard.type(' Retry quartz.');
    await expect(page.getByRole('alert')).toContainText('Save failed');
    await first.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.close());
    await expect(page.getByRole('button',{name:'Retry save'})).toBeEnabled();
    await page.getByRole('button',{name:'Retry save'}).click();
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    await body.locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type(' Flush on close.');
    const expected = await body.textContent();
    expect(expected).toContain('Retry quartz.'); expect(expected).toContain('Flush on close.');
    await first.close();
    const next = await launch(fixture, { review:true });
    try {
      await expect(next.page.getByRole('textbox',{name:'Page body'})).toHaveText(expected!);
      expect(next.errors).toEqual([]);
    } finally { await next.close(); }
  } finally { fixture.remove(); }
});

test('@e2e @sanity broken links and stale saves preserve the draft until the owner resolves the conflict', async () => {
  const desktop = await launch(undefined, {review:true});
  const { page } = desktop;
  try {
    const body = page.getByRole('textbox', {name:'Page body'});
    await body.getByRole('link',{name:'Calibration notes'}).click();
    await page.getByRole('button',{name:'Archive page'}).click();
    await expect(page.getByText('Page archived.',{exact:true})).toBeVisible();
    await page.getByRole('region',{name:'Page list'}).getByRole('button',{name:'Field notebook',exact:true}).click();
    await body.getByRole('link',{name:'Broken link'}).click();
    await expect(page.getByText('Broken link. The linked page is archived or unavailable.')).toBeVisible();
    await page.evaluate(async () => {
      const api = window.researchOS!;
      const state = await api.workspace.listTree();
      if (!state.ok) throw new Error('Missing fixture');
      const page = state.data.pages.find(p => p.title === 'Field notebook')!;
      const saved = await api.editor!.save({id:page.id,profile:state.data.profile,revision:page.revision,
        blocks:[{id:crypto.randomUUID(),kind:'paragraph',runs:[{text:'Competing version'}]}]});
      if (!saved.ok) throw new Error('Missing competing revision');
    });
    await body.locator('p').first().click(); await page.keyboard.press('End'); await page.keyboard.type('My retained draft');
    await expect(page.getByRole('alert')).toContainText('newer revision');
    await page.getByRole('button',{name:'Compare saved version'}).click();
    await expect(page.getByRole('region',{name:'Saved version'})).toContainText('Competing version');
    await expect(body).toContainText('My retained draft');
    const dir = join('test-results','visual',process.platform);
    mkdirSync(dir,{recursive:true});
    await page.screenshot({path:join(dir,'editor-conflict.png')});
    await page.getByRole('button',{name:'Use saved version'}).click();
    await expect(body).toHaveText('Competing version');
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    expect(desktop.errors).toEqual([]);
  } finally { await desktop.close(); }
});
