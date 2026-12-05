import { expect, test } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { launch, launchNotebook } from './launch';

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
    let fileChooserOpened = false;
    page.on('filechooser', () => { fileChooserOpened = true; });
    await page.keyboard.press('Enter');
    await expect(page.getByText('Restricted sample blocked. Nothing was imported.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No papers yet' })).toBeVisible();
    await page.getByRole('button', { name: 'Sensitive, locked' }).click();
    await expect(page.getByRole('heading', { name: 'Sensitive workspace locked' })).toBeVisible();
    await expect(page.locator('main button')).toHaveText('Return to Home');
    await expect(page.locator('main input, main textarea')).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Return to Home' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Home' })).toBeFocused();
    expect(fileChooserOpened).toBe(false);

    const directory = await app.evaluate(({ app }) => app.getPath('userData'));
    const db = new Database(join(directory, 'fixture.sqlite'), { readonly: true, fileMustExist: true });
    try {
      expect(db.prepare('SELECT count(*) FROM passages').pluck().get()).toBe(3);
      expect(db.prepare('SELECT count(*) FROM passages WHERE passages MATCH ?').pluck().get('"' + marker + '"')).toBe(0);
    } finally { db.close(); }
    expect(errors).toEqual([]);
  } finally { await close(directory => {
    // Chromium has flushed and released the files. The supervisor still owns the tree.
    const files = readdirSync(directory, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
    expect(files.map(file => file.name)).toEqual(expect.arrayContaining(['fixture.sqlite', 'public.txt']));
    for (const file of files) {
      const path = join(file.parentPath, file.name);
      const data = readFileSync(path);
      expect(data.includes(marker) || data.includes(Buffer.from(marker, 'utf16le')) || path.includes(marker)).toBe(false);
    }
  }); }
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
          "Promise.all([window.researchOS.getInfo(), window.researchOS.requestSample('public'),window.researchOS.workspace.listTree()])",
        );
      } finally { second.destroy(); }
    });
    const refusal = { ok: false, code: 'DENIED', message: 'Operation unavailable.' };
    expect(responses).toEqual([refusal, refusal, refusal]);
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

test('@security editor IPC accepts normal text through its bounded contracts and stores no bodies in web storage', async () => {
  const {page,close} = await launch();
  try {
    const results = await page.evaluate(async () => {
      const api = window.researchOS!, editor = api.editor!, profile = 'primary', id = crypto.randomUUID();
      await api.workspace.createPage({profile,id,title:'Normal fixture',parent:null});
      const marker = 'SYNTHETIC-RESTRICTED-101';
      const record = {id:crypto.randomUUID(),kind:'paragraph' as const,runs:[{text:'ordinary quartz'}]};
      const body = {profile,id,revision:1,blocks:[record]};
      const unclassified = {...body, blocks:[{...record, classification:marker}]};
      const blocked = await editor.save(unclassified);
      const denied = await editor.save({...body,simulateFailure:true});
      const saved = await editor.save(body);
      const search = await editor.search({profile,query:marker});
      const stale = await editor.read({profile:crypto.randomUUID(),id});
      const wrongPartition = {profile,query:'quartz',partition:'restricted'};
      const foreign = await editor.search(wrongPartition);
      return {blocked,denied,saved,search,stale,foreign,web:[localStorage.length,sessionStorage.length]};
    });
    expect(results).toMatchObject({blocked:{code:'DENIED'},denied:{code:'DENIED'},saved:{ok:true},search:{data:{hits:[]}},
      stale:{code:'STALE'},foreign:{code:'DENIED'},web:[0,0]});
    await page.getByRole('button',{name:'Sensitive, locked'}).click();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally { await close(); }
});

test('@security a search queued beside a delayed save cannot open on the locked route',async()=>{
  const {app,page,close}=await launchNotebook();
  try {
    await app.evaluate(({ipcMain})=>{
      ipcMain.removeHandler('researchos:editor:save');
      ipcMain.handle('researchos:editor:save',()=>new Promise(resolve=>{
        ipcMain.once('r04-release-save',()=>resolve({ok:true,data:{revision:3}}));
      }));
    });
    const body=page.getByRole('textbox',{name:'Page body'});
    await body.locator('p').click(); await page.keyboard.type('modified');
    await expect(page.getByLabel('Save state')).toHaveText('Saving');
    await page.getByRole('button',{name:'Sensitive, locked'}).click();
    await page.keyboard.press('Control+k');
    await app.evaluate(({ipcMain})=>{ipcMain.emit('r04-release-save');});
    await expect(page.getByRole('heading',{name:'Sensitive workspace locked'})).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button',{name:'Return to Home'}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } finally {await close();}
});
