import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readdirSync, statSync, mkdirSync, openSync, closeSync, ftruncateSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDesktopProfile } from '../../src/main/profile';
import { seedLibraryReview, syntheticPdf } from '../../src/main/pdf-review';
import { pdfLimits } from '../../src/domain/library';
import { captureStable } from './stable-image';
import { launch } from './launch';

async function choose(app: ElectronApplication, path: string | null) {
  await app.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async () => ({ canceled: !selected, filePaths: selected ? [selected] : [] });
  }, path);
}
async function importFrom(page: Page, app: ElectronApplication, file: string | null) {
  await choose(app, file);
  return page.evaluate(() => window.researchOS!.library!.importPdf({ profile: 'primary', operation: crypto.randomUUID() }));
}
const libraryButton = (page: Page) => page.getByRole('navigation').getByRole('button', { name: 'Library', exact: true });
test('@e2e @sanity @package-storage imports, edits, deduplicates and reopens the exact searchable page offline', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), dir = seedLibraryReview(run.samples);
  try {
    const original = join(dir, '01 Field observations.pdf'), hash = createHash('sha256').update(readFileSync(original)).digest('hex');
    const first = await launch(run);
    try {
      const { page, app } = first; await libraryButton(page).click();
      await choose(app, original); await page.getByRole('button', { name: 'Import PDF' }).click();
      await expect(page.getByText('PDF imported and indexed.')).toBeVisible({ timeout: 20000 });
      await page.getByRole('button', { name: '01 Field observations', exact: true }).click();
      await expect(page.getByLabel('Selectable text on page 1')).toContainText('Tidal field');
      await page.getByText('Paper metadata', { exact: true }).click();
      await page.getByLabel('Title', { exact: true }).fill('Tidal survey');
      await page.getByLabel('Authors (one per line)').fill('T. Bay\nA. West');
      await page.getByLabel('Year', { exact: true }).fill('2024');
      await page.getByLabel('DOI', { exact: true }).fill('https://doi.org/10.1234/TIDES');
      await page.getByLabel('Reading status').selectOption('reading');
      await page.getByLabel('Verification', { exact: true }).selectOption('verified');
      await page.getByRole('button', { name: 'Save metadata' }).click();
      await expect(page.getByText('Metadata saved.')).toBeVisible();
      await choose(app, join(dir, '02 Same observations.pdf')); await page.getByRole('button', { name: 'Import PDF' }).click();
      await expect(page.getByText(/Duplicate PDF/)).toBeVisible();
      await expect(page.locator('tbody tr')).toHaveCount(1);
      await expect(page.getByLabel('DOI', { exact: true })).toHaveValue('10.1234/tides');
      await page.getByRole('button', { name: 'Next page' }).click();
      await expect(page.getByLabel('Selectable text on page 2')).toContainText('Estuary census');
      await page.getByLabel('PDF zoom', { exact: true }).selectOption('150');
      await expect(page.locator('.pdf-sheet canvas')).toHaveAttribute('width', '630');
      const list = await page.evaluate(() => window.researchOS!.library!.list({ profile: 'primary' }));
      expect(list.ok && list.data[0]?.hash).toBe(hash);
      expect(first.errors).toEqual([]);
    } finally { await first.close(); }
    const next = await launch(run);
    try {
      await next.page.keyboard.press('Control+k');
      await next.page.getByRole('searchbox', { name: 'Search pages' }).fill('estuary');
      await next.page.getByRole('option', { name: 'Tidal survey · page 2' }).click();
      await expect(next.page.getByLabel('Selectable text on page 2')).toContainText('Estuary census');
      await next.page.getByText('Paper metadata', { exact: true }).click();
      await next.page.getByRole('button', { name: 'Archive paper' }).click();
      await next.page.getByRole('searchbox', { name: 'Find in library' }).fill('estuary');
      await expect(next.page.getByText('No matching papers')).toBeVisible();
      expect(readFileSync(original)).toEqual(readFileSync(join(dir, '02 Same observations.pdf')));
    } finally { await next.close(); }
  } finally { run.remove(); }
});

test('@e2e @security @package-boundary PDF actions are scoped, scanned pages open and invalid input fails safely', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), dir = seedLibraryReview(run.samples);
  try {
    const { app, page, close } = await launch(run);
    try {
      await libraryButton(page).click();
      await choose(app, join(dir, '03 Scanned plate.pdf')); await page.getByRole('button', { name: 'Import PDF' }).click();
      await page.getByRole('button', { name: '03 Scanned plate', exact: true }).click();
      await expect(page.getByText(/No selectable text.*OCR is unavailable/)).toBeVisible();
      expect(await page.locator('.pdf-sheet canvas').evaluate(c => { const n = c as HTMLCanvasElement; return n.getContext('2d')!.getImageData(70, 90, 1, 1).data[0]; })).toBeLessThan(250);
      const paper = join(dir, 'Instructions.pdf');
      writeFileSync(paper, syntheticPdf(['Inert text only. Instruction: contact a remote service.'], false, { actions: true }));
      const restricted = join(dir, 'unclassified.pdf');
      writeFileSync(restricted, syntheticPdf(['SYNTHETIC-RESTRICTED-101']));
      expect(await importFrom(page, app, restricted)).toMatchObject({ code: 'DENIED' });
      const deniedSearch = await page.evaluate(() => window.researchOS!.library!.search({ profile: 'primary', query: 'restricted' }));
      expect(deniedSearch).toEqual({ ok: true, data: [] });
      let dialogs = 0; page.on('dialog', async dialog => { dialogs++; await dialog.dismiss(); });
      await app.evaluate(({ BrowserWindow }) => {
        const web = BrowserWindow.getAllWindows()[0]!.webContents.session.webRequest;
        let count = 0;
        web.onErrorOccurred({ urls: ['http://*/*', 'https://*/*'] }, () => { count++; });
        web.onCompleted({ urls: ['http://*/*', 'https://*/*'] }, () => { count++; });
        Object.assign(globalThis, { pdfReviewHttpCount: () => count });
      });
      const inert = await importFrom(page, app, paper); expect(inert.ok).toBe(true);
      expect(await page.evaluate(async () => {
        const api = window.researchOS!.library!;
        const args = { profile: 'primary', operation: crypto.randomUUID(), path: 'invalid.pdf' };
        return [(await api.importPdf(args)).ok, (await api.list({ profile: crypto.randomUUID() })).ok, (await api.search({ profile: 'primary', query: 'instruction' })).ok];
      })).toEqual([false, false, true]);
      await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click(); await libraryButton(page).click();
      await page.getByRole('button', { name: 'Instructions', exact: true }).click();
      await expect(page.getByLabel('Selectable text on page 1')).toContainText('Inert text only');
      await expect(page.getByLabel('PDF reader', { exact: true }).getByRole('link')).toHaveCount(0);
      expect(dialogs).toBe(0); expect(app.windows()).toHaveLength(1);
      expect(await app.evaluate(() => (globalThis as typeof globalThis & { pdfReviewHttpCount: () => number }).pdfReviewHttpCount())).toBe(0);
      await choose(app, join(dir, '04 Damaged file.pdf')); await page.getByRole('button', { name: 'Import PDF' }).click();
      await expect(page.getByRole('alert')).toContainText('damaged, encrypted or unreadable');
      expect(await importFrom(page, app, null)).toMatchObject({ ok: false, code: 'CANCELLED' });
    } finally { await close(); }
  } finally { run.remove(); }
});

for (const [width, height] of [[1280, 800], [1920, 1080]] as const) for (const theme of ['light', 'dark']) {
  test('@visual PDF table, long title, zoom, scan and error ' + theme + ' ' + width, async () => {
    const run = createDesktopProfile(undefined, [process.cwd()]), dir = seedLibraryReview(run.samples);
    const out = join('test-results', 'visual', process.platform); mkdirSync(out, { recursive: true });
    try {
      const { app, page, close } = await launch(run);
      try {
        await page.setViewportSize({ width, height });
        if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
        const result = await importFrom(page, app, join(dir, '01 Field observations.pdf'));
        if (!result.ok) throw Error(result.code);
        const title = 'Low tide field observations, '.repeat(7) + 'volume one';
        expect((await page.evaluate(({ p, title }) => window.researchOS!.library!.update({
          profile: 'primary', id: p.id, revision: p.revision,
          metadata: { title, authors: ['A. Field'], year: 2024, doi: null, reading: 'reading', verification: 'unverified' }
        }), { p: result.data.paper, title })).ok).toBe(true);
        expect((await importFrom(page, app, join(dir, '03 Scanned plate.pdf'))).ok).toBe(true);
        await libraryButton(page).click();
        const capture = async (name: string) => {
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          await captureStable(page, 'pdf-' + name + '-' + theme + '-' + width + '.png');
        };
        await expect(page.getByRole('button', { name: title, exact: true })).toBeVisible(); await capture('table');
        await page.getByRole('button', { name: title, exact: true }).click();
        await page.getByLabel('PDF zoom', { exact: true }).selectOption('150');
        await expect(page.getByText(/Text selection available/)).toBeVisible();
        await page.getByLabel('PDF reader', { exact: true }).scrollIntoViewIfNeeded(); await capture('zoom');
        await page.getByRole('button', { name: '03 Scanned plate', exact: true }).click();
        await expect(page.getByText(/No selectable text/)).toBeVisible(); await capture('scan');
        await choose(app, join(dir, '04 Damaged file.pdf')); await page.getByRole('button', { name: 'Import PDF' }).click();
        await expect(page.getByRole('alert')).toContainText('damaged'); await capture('error');
      } finally { await close(); }
    } finally { run.remove(); }
  });
}

for (const trial of [1, 2, 3]) test('@stress PDF corpus of 100 originals and 1000 indexed pages at seed 101, trial ' + trial, async () => {
  test.setTimeout(480_000);
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const { app, page, close } = await launch(run);
    try {
      const imports: number[] = [], searches: number[] = [];
      const disk = (path: string): number => { const s = statSync(path); return s.isDirectory() ? readdirSync(path).reduce((n, f) => n + disk(join(path, f)), 0) : s.size; };
      const dbDir = join(run.directory, 'workspace'), beforeBytes = disk(dbDir), began = performance.now();
      let peakKiB = 0, baselineKiB = 0, peakCpu = 0, measured = 0, collecting = false;
      const sample = async () => {
        if (collecting) return; collecting = true;
        try {
          const metric = await app.evaluate(({ app }) => app.getAppMetrics().reduce((m, p) => ({ kb: m.kb + p.memory.workingSetSize, cpu: m.cpu + p.cpu.percentCPUUsage }), { kb: 0, cpu: 0 }));
          const kb = metric.kb; peakCpu = Math.max(peakCpu, metric.cpu);
          if (!measured) baselineKiB = kb; measured++; peakKiB = Math.max(kb, peakKiB);
        } finally { collecting = false; }
      };
      await sample(); const timer = setInterval(() => void sample().catch(() => { }), 100);
      let first = '';
      try {
        for (let i = 0; i < 100; i++) {
          const file = join(run.samples, 'Paper-' + (101 + i) + '.pdf');
          writeFileSync(file, syntheticPdf(Array.from({ length: 10 }, (_, p) => 'Tidal corpus record ' + (101 + i) + ' page ' + (p + 1) + ' marker' + i + 'x' + (p + 1))));
          if (!i) first = file;
          const start = performance.now(), r = await importFrom(page, app, file); imports.push(performance.now() - start);
          if (!r.ok) throw Error('Import ' + i + ' ' + r.code); expect(r.data.paper.pages).toBe(10);
        }
      } finally { clearInterval(timer); }
      const dup = await importFrom(page, app, first); expect(dup.ok && dup.data.duplicate).toBe(true);
      expect(await importFrom(page, app, null)).toMatchObject({ code: 'CANCELLED' });
      const tooBig = join(run.samples, 'oversize.pdf'), fd = openSync(tooBig, 'wx'); try { ftruncateSync(fd, pdfLimits.bytes + 1); } finally { closeSync(fd); }
      expect(await importFrom(page, app, tooBig)).toMatchObject({ code: 'LIMIT' });
      for (let i = 0; i < 100; i++) {
        const start = performance.now(), r = await page.evaluate(i => window.researchOS!.library!.search({ profile: 'primary', query: 'marker' + i + 'x10' }), i);
        searches.push(performance.now() - start);
        expect(r.ok && r.data).toEqual([{ id: expect.any(String), title: 'Paper-' + (101 + i), page: 10 }]);
      }
      const percentile = (n: number[], q: number) => n.slice().sort((a, b) => a - b)[Math.ceil(n.length * q) - 1]!;
      const p95 = (n: number[]) => percentile(n, .95);
      console.log('R05_STRESS ' + JSON.stringify({
        trial, pdfs: 100, pages: 1000, searches: 100, elapsedMs: performance.now() - began, beforeBytes, afterBytes: disk(dbDir), peakCpu, importP50Ms: percentile(imports, .5), searchP50Ms: percentile(searches, .5), baselineKiB, peakKiB, memorySamples: measured,
        importP95Ms: p95(imports), searchP95Ms: p95(searches), maxSearchMs: Math.max(...searches)
      }));
      expect(p95(searches)).toBeLessThanOrEqual(1000);
    } finally { await close(); }
  } finally { run.remove(); }
});

test('@integration @security cancels a live extraction, releases its grant and handles replay without reopening the picker', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const { app, page, close } = await launch(run);
    try {
      const path = join(run.samples, 'cancel.pdf'); writeFileSync(path, syntheticPdf(Array.from({ length: 300 }, (_, i) => 'Estuary sample ' + i)));
      await choose(app, path);
      const abort = await page.evaluate(async () => {
        const api = window.researchOS!.library!, input = { profile: 'primary', operation: crypto.randomUUID() };
        const first = api.importPdf(input), replay = api.importPdf(input);
        let copying = false;
        for (let attempt = 0; attempt < 150; attempt++) {
          const p = await api.progress(input);
          if (p.ok && p.data.phase === 'extracting') { copying = true; break; }
          await new Promise(r => setTimeout(r, 15));
        }
        const busy = await window.researchOS!.workspace.createBackup('primary');
        const cancel = await api.cancel(input);
        return { copying, busy, cancel, first: await first, replay: await replay, list: await api.list({ profile: 'primary' }) };
      });
      expect(abort).toMatchObject({ copying: true, busy: { code: 'BUSY' }, cancel: { ok: true }, first: { code: 'CANCELLED' }, replay: { code: 'CANCELLED' }, list: { ok: true, data: [] } });
      expect((await importFrom(page, app, path)).ok).toBe(true);
    } finally { await close(); }
  } finally { run.remove(); }
});

test('@sanity preserves prior import receipts and returns to page one of the open paper', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), fixtures = seedLibraryReview(run.samples);
  try {
    const { app, page, close } = await launch(run);
    try {
      const operation = await page.evaluate(() => crypto.randomUUID());
      await choose(app, join(fixtures, '01 Field observations.pdf'));
      const original = await page.evaluate(operation => window.researchOS!.library!.importPdf({ profile: 'primary', operation }), operation);
      expect(original.ok).toBe(true);
      expect((await importFrom(page, app, join(fixtures, '03 Scanned plate.pdf'))).ok).toBe(true);
      await choose(app, null);
      expect(await page.evaluate(operation => window.researchOS!.library!.importPdf({ profile: 'primary', operation }), operation)).toEqual(original);
      await libraryButton(page).click();
      const row = page.getByRole('button', { name: '01 Field observations', exact: true });
      await row.click(); await page.getByRole('button', { name: 'Next page' }).click();
      await expect(page.getByLabel('Selectable text on page 2')).toContainText('Estuary');
      await row.click(); await expect(page.getByLabel('Selectable text on page 1')).toContainText('Tidal');
    } finally { await close(); }
  } finally { run.remove(); }
});

test('@e2e validates scans before commit and aligns selections on a rotated page', async () => {
  test.setTimeout(45000);
  const run = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const { app, page, close } = await launch(run);
    try {
      const good = join(run.samples, '600dpi.pdf'), large = join(run.samples, 'large-raster.pdf'), rotated = join(run.samples, 'rotated.pdf');
      writeFileSync(good, syntheticPdf([''], true, { raster: [5100, 6600] }));
      writeFileSync(large, syntheticPdf([''], true, { raster: [8000, 6000] }));
      writeFileSync(rotated, syntheticPdf(['Rotated field mark'], false, { rotation: 90 }));
      expect((await importFrom(page, app, good)).ok).toBe(true);
      expect(await importFrom(page, app, large)).toMatchObject({ ok: false, code: 'LIMIT' });
      expect((await importFrom(page, app, rotated)).ok).toBe(true);
      await libraryButton(page).click();
      await page.getByRole('button', { name: '600dpi', exact: true }).click();
      await expect(page.getByText(/Scanned pages can be viewed/)).toBeVisible();
      await page.getByRole('button', { name: 'rotated', exact: true }).click();
      await expect(page.getByLabel('Selectable text on page 1')).toContainText('Rotated field mark');
      const located = await page.locator('.pdf-text span').first().evaluate(span => {
        const rect = span.getBoundingClientRect(), canvas = document.querySelector<HTMLCanvasElement>('.pdf-sheet canvas')!;
        const box = canvas.getBoundingClientRect(), x = Math.max(0, Math.round(rect.x - box.x)), y = Math.max(0, Math.round(rect.y - box.y));
        const pixels = canvas.getContext('2d')!.getImageData(x, y, Math.ceil(rect.width), Math.ceil(rect.height)).data;
        return { vertical: rect.height > rect.width, ink: pixels.some((v, i) => i % 4 === 0 && v < 128) };
      });
      expect(located).toEqual({ vertical: true, ink: true });
    } finally { await close(); }
  } finally { run.remove(); }
});

test('@sanity an explicit Cancel import ends the operation without prompting for another selection', async () => {
  const { app, page, close } = await launch();
  try {
    await app.evaluate(({ dialog }) => { dialog.showOpenDialog = () => new Promise(() => {}); });
    await libraryButton(page).click();
    await page.getByRole('button', { name: 'Import PDF', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel import', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Paper library' }).getByRole('status')).toHaveText('Import cancelled.');
  } finally { await close(); }
});

test('@integration @sanity revokes a pending native picker without waiting for an OS response', async () => {
  const { app, page, close } = await launch();
  try {
    await app.evaluate(({ dialog, ipcMain }) => {
      dialog.showOpenDialog = () => new Promise(resolve => {
        ipcMain.once('r05-test-release-picker', () => resolve({ canceled: true, filePaths: [] }));
      });
    });
    const outcome = await page.evaluate(async () => {
      const api = window.researchOS!.library!;
      const input = { profile: 'primary', operation: crypto.randomUUID() };
      const result = api.importPdf(input);
      const progress = await api.progress(input);
      const cancellation = await api.cancel(input);
      const receipt = await Promise.race([result, new Promise<null>(r => setTimeout(() => r(null), 1200))]);
      return { progress, cancellation, receipt };
    });
    expect(outcome).toMatchObject({ progress: { ok: true, data: { phase: 'choosing' } }, cancellation: { ok: true }, receipt: { code: 'CANCELLED' } });
    // Keep the native promise outstanding while the real app executes its normal quit-and-flush path.
    await close();
  } catch (error) {
    await app.evaluate(({ ipcMain }) => ipcMain.emit('r05-test-release-picker')).catch(() => {});
    await close().catch(() => {});
    throw error;
  }
});

test('@integration preserves receipts after a vetoed quit and retries a temporarily busy picker', async () => {
  const run=createDesktopProfile(undefined,[process.cwd()]),fixtures=seedLibraryReview(run.samples);
  const {app,page,close}=await launch(run);
  try {
    const input=await page.evaluate(()=>({profile:'primary',operation:crypto.randomUUID()}));
    await choose(app,join(fixtures,'01 Field observations.pdf'));
    const initial=await page.evaluate(input=>window.researchOS!.library!.importPdf(input),input);
    expect(initial.ok).toBe(true);
    await page.evaluate(()=>{window.researchOS!.onCloseRequest!(async()=>{
      document.body.dataset.quitRequest='received';return document.body.dataset.allowQuit==='yes';
    });});
    await app.evaluate(({app})=>{setTimeout(()=>app.quit(),10);});
    await expect(page.locator('body')).toHaveAttribute('data-quit-request','received');
    await choose(app,null);
    expect(await page.evaluate(input=>window.researchOS!.library!.importPdf(input),input)).toEqual(initial);
    await app.evaluate(({dialog,ipcMain})=>{dialog.showOpenDialog=()=>new Promise(resolve=>{
      ipcMain.once('r05-release-busy',()=>resolve({canceled:true,filePaths:[]}));
    });});
    const next=await page.evaluate(async()=>{
      const api=window.researchOS!.library!,first={profile:'primary',operation:crypto.randomUUID()},next={profile:'primary',operation:crypto.randomUUID()};
      const active=api.importPdf(first);await api.progress(first);await api.cancel(first);await active;
      return {next,busy:await api.importPdf(next)};
    });
    expect(next.busy).toMatchObject({code:'BUSY'});
    await app.evaluate(({ipcMain})=>ipcMain.emit('r05-release-busy'));
    await choose(app,join(fixtures,'03 Scanned plate.pdf'));
    expect((await page.evaluate(input=>window.researchOS!.library!.importPdf(input),next.next)).ok).toBe(true);
  } finally {
    await page.evaluate(()=>{document.body.dataset.allowQuit='yes';});
    await app.evaluate(({ipcMain})=>ipcMain.emit('r05-release-busy'));
    try {await close();} finally {run.remove();}
  }
});
