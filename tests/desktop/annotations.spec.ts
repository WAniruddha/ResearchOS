import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createDesktopProfile } from '../../src/main/profile';
import { seedLibraryReview, syntheticPdf } from '../../src/main/pdf-review';
import { launch } from './launch';
import { captureStable } from './stable-image';

async function selectPassage(page: Page, first: [number, string], last = first, endOffset?: number) {
  const find = (part: [number, string]) => page.getByLabel('Selectable text on page ' + part[0], { exact: true }).getByText(part[1], { exact: true });
  await expect(find(first)).toBeAttached(); await expect(find(last)).toBeAttached();
  await page.evaluate(({ first, last, endOffset }) => {
    const node = ([index, text]: [number, string]) => {
      const layer = document.querySelector('[aria-label="Selectable text on page ' + index + '"]')!;
      return Array.from(layer.querySelectorAll('span')).find(span => span.textContent === text)!.firstChild!;
    };
    const a = node(first), b = node(last), range = document.createRange();
    range.setStart(a, 0); range.setEnd(b, endOffset ?? b.textContent!.length);
    const selection = window.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  }, { first, last, endOffset });
}
const library = (page: Page) => page.getByRole('navigation').getByRole('button', { name: 'Library', exact: true }).click();
const notes = (page: Page) => page.getByRole('region', { name: 'Source annotations' });
test('@e2e @sanity @package-storage saves exact repeated quotes and a cross-page group, reopens and exports the original', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const sample = join(seedLibraryReview(run.samples), '05 Annotation study.pdf');
  const destination = join(run.samples, 'Export'); mkdirSync(destination);
  let session = await launch(run);
  try {
    let page = session.page;
    await library(page);
    await session.app.evaluate(({ dialog }, fixture) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture] }); }, sample);
    await page.getByRole('button', { name: 'Import PDF', exact: true }).click();
    await page.getByRole('button', { name: '05 Annotation study', exact: true }).click();
    await page.getByRole('button', { name: 'Next page', exact: true }).click();
    await selectPassage(page, [2, 'Same tide marker']);
    await page.getByRole('button', { name: 'Save highlight', exact: true }).click();
    await expect(notes(page).getByText('Same tide marker', { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Previous page', exact: true }).click();
    await selectPassage(page, [1, 'Same tide marker']);
    await page.getByRole('button', { name: 'Save highlight', exact: true }).click();
    await page.getByRole('checkbox', { name: 'Show next page' }).check();
    await selectPassage(page, [1, 'First line continues'], [2, 'Same tide marker']);
    await page.getByRole('button', { name: 'Save highlight', exact: true }).click();
    await notes(page).getByLabel('Your note', { exact: true }).fill('My own field interpretation.');
    await notes(page).getByLabel('Label', { exact: true }).fill('Water level');
    await notes(page).getByLabel('Colour', { exact: true }).selectOption('teal');
    await expect(notes(page).getByRole('status')).toHaveText('Unsaved changes');
    await notes(page).getByRole('button', { name: 'Save note', exact: true }).click();
    await expect(notes(page).getByText('Note saved.', { exact: true })).toBeVisible();
    await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
    await library(page);
    await page.getByRole('button', { name: '05 Annotation study', exact: true }).click();
    await expect(notes(page).getByRole('textbox', { name: 'Your note', exact: true })).toHaveValue('My own field interpretation.');
    const selectedRow = notes(page).getByRole('list', { name: 'Saved highlights' }).getByRole('button', { pressed: true });
    await expect(selectedRow).toContainText('Water level');
    await expect(selectedRow).toContainText('My own field interpretation.');
    await page.getByRole('navigation').getByRole('button', { name: 'Home', exact: true }).click();
    await library(page);
    await page.getByLabel('Find in library').fill('station');
    await page.getByRole('button', { name: '05 Annotation study · page 2', exact: true }).click();
    await expect(notes(page).getByLabel('Your note', { exact: true })).toHaveValue('My own field interpretation.');
    await expect(page.getByLabel('PDF page', { exact: true })).toHaveValue('2');
    await notes(page).getByLabel('Order', { exact: true }).selectOption('created');
    const entries = notes(page).getByRole('list', { name: 'Saved highlights' }).getByRole('button');
    await expect(entries).toHaveCount(3); await expect(entries.nth(0)).toHaveText(/^p\. ii · Same tide marker$/);
    await notes(page).getByLabel('Order', { exact: true }).selectOption('reading');
    await expect(entries.nth(0)).toHaveText(/^p\. i · Same tide marker$/);
    await expect(notes(page).getByRole('option', { name: 'Manual order' })).toBeAttached();
    await notes(page).getByLabel('Order', { exact: true }).selectOption({ label: 'Manual order' });
    await notes(page).getByRole('button', { name: 'Move earlier' }).click();
    await expect(entries.nth(1)).toContainText('Water level');
    await session.close(); session = await launch(run); page = session.page; await library(page);
    await page.getByRole('button', { name: '05 Annotation study', exact: true }).click();
    await expect(notes(page).getByLabel('Your note', { exact: true })).toHaveValue('My own field interpretation.');
    await notes(page).getByLabel('Order', { exact: true }).selectOption({ label: 'Manual order' });
    await expect(savedButton(page).nth(1)).toContainText('Water level');
    await notes(page).getByLabel('Order', { exact: true }).selectOption('created');
    await expect(savedButton(page).last()).toContainText('Water level');
    const group = notes(page).getByRole('list', { name: 'Saved highlights' }).getByRole('button').filter({ hasText: 'Water level' });
    await group.click();
    await expect(notes(page).getByLabel('Your note', { exact: true })).toHaveValue('My own field interpretation.');
    await notes(page).getByRole('button', { name: 'Jump to page ii', exact: true }).click();
    await expect(page.getByLabel('PDF page', { exact: true })).toHaveValue('2');
    await page.getByRole('button', { name: 'Rotate clockwise', exact: true }).click();
    await page.getByLabel('PDF zoom', { exact: true }).selectOption('150');
    await expect(page.locator('.annotation-overlay').first()).toBeVisible();
    await session.app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, destination);
    await notes(page).getByRole('button', { name: 'Export evidence', exact: true }).click();
    await expect(notes(page).getByText(/Evidence exported/)).toBeVisible();
    const bundle = join(destination, readdirSync(destination)[0]!);
    const record = JSON.parse(readFileSync(join(bundle, 'evidence.json'), 'utf8'));
    expect(record.annotation.fragments.map((f: { quote: string }) => f.quote)).toEqual(['First line continues\nacross the reed bed.', 'Same tide marker']);
    expect(record.annotation.note).toBe('My own field interpretation.');
    expect(record.source.hash).toBe(createHash('sha256').update(readFileSync(sample)).digest('hex'));
    expect(readFileSync(join(bundle, record.source.file))).toEqual(readFileSync(sample));
  } finally { await session.close(); run.remove(); }
});

async function openStudy(run: ReturnType<typeof createDesktopProfile>, session: Awaited<ReturnType<typeof launch>>) {
  const path = join(seedLibraryReview(run.samples), '05 Annotation study.pdf');
  await session.app.evaluate(({ dialog }, file) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] }); }, path);
  await library(session.page);
  await session.page.getByRole('button', { name: 'Import PDF', exact: true }).click();
  await session.page.getByRole('button', { name: '05 Annotation study', exact: true }).click();
  await expect(session.page.getByLabel('Selectable text on page 1', { exact: true })).toContainText('Wetland survey');
}
const saveButton = (page: Page) => notes(page).getByRole('button', { name: 'Save highlight', exact: true });
const savedButton = (page: Page) => notes(page).getByRole('list', { name: 'Saved highlights' }).getByRole('button');

test('@e2e @visual app zoom keeps the note draft, PDF magnification and selected passage', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const desktop = await launch(run);
  const { page } = desktop;
  try {
    await openStudy(run, desktop);
    await selectPassage(page, [1, 'Same tide marker']);
    await saveButton(page).click();
    const draft = notes(page).getByLabel('Your note', { exact: true });
    await draft.fill('Keep this draft while resizing.');
    for (let i = 0; i < 4; i++) await page.keyboard.press('Control+Equal');
    await expect(page.getByRole('button', { name: 'Reset app zoom' })).toHaveText('200%');
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue('Keep this draft while resizing.');
    await expect(page.getByLabel('PDF zoom', { exact: true })).toHaveValue('100');
    await notes(page).getByRole('button', { name: 'Jump to page i', exact: true }).click();
    const glyph = page.getByLabel('Selectable text on page 1', { exact: true }).getByText('Same tide marker', { exact: true });
    await expect.poll(() => glyph.evaluate(span => {
      const text = span.getBoundingClientRect();
      const mark = span.closest('.pdf-sheet')?.querySelector('.annotation-overlay')?.getBoundingClientRect();
      return !!mark && Math.abs(mark.left - text.left) < 2 && Math.abs(mark.width - text.width) < 2;
    })).toBe(true);
    await expect(draft).toHaveValue('Keep this draft while resizing.');
  } finally { try { await desktop.close(); } finally { run.remove(); } }
});

test('@e2e each passage in a group jumps to its own location on the same page', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const file = join(run.samples, 'Two observations.pdf');
  const lines = ['First observation', ...Array.from({ length: 14 }, (_, i) => 'Reading ' + (i + 1)), 'Last observation'];
  writeFileSync(file, syntheticPdf(['Unnumbered cover', lines.join('\n')], false, { unnumberedCover: true }));
  const session = await launch(run), { page } = session;
  try {
    await page.setViewportSize({ width: 1100, height: 560 });
    await session.app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, file);
    await library(page);
    await page.getByRole('button', { name: 'Import PDF', exact: true }).click();
    await page.getByRole('button', { name: 'Two observations', exact: true }).click();
    await page.getByRole('button', { name: 'Next page', exact: true }).click();
    await page.getByLabel('PDF zoom', { exact: true }).selectOption('200');
    await selectPassage(page, [2, 'First observation']);
    await notes(page).getByRole('button', { name: 'Add selection to group' }).click();
    await selectPassage(page, [2, 'Last observation']);
    await saveButton(page).click();
    const jumps = notes(page).getByRole('button', { name: /Jump to page i/ });
    await expect(jumps).toHaveCount(2);
    const draft = notes(page).getByLabel('Your note', { exact: true });
    await draft.fill('Checking both passages before saving.');
    for (const index of [1, 0]) {
      await jumps.nth(index).click();
      const text = page.getByLabel('Selectable text on page 2', { exact: true }).getByText(index ? lines.at(-1)! : lines[0]!, { exact: true });
      await expect.poll(() => text.evaluate(span => {
        const viewport = span.closest('.pdf-scroll')!.getBoundingClientRect(), glyph = span.getBoundingClientRect();
        return glyph.top >= viewport.top && glyph.bottom <= viewport.bottom;
      })).toBe(true);
      await expect(draft).toHaveValue('Checking both passages before saving.');
    }
  } finally { try { await session.close(); } finally { run.remove(); } }
});

test('@e2e @integration @security pointer and keyboard anchor actual substrings; invalid positions and changed originals fail closed', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]), session = await launch(run);
  const { page, app } = session;
  try {
    await openStudy(run, session);
    const span = page.getByLabel('Selectable text on page 1', { exact: true }).getByText('Wetland survey', { exact: true });
    await span.scrollIntoViewIfNeeded();
    const box = await span.boundingBox();
    if (!box) throw Error('Missing text layer');
    await page.mouse.move(box.x + 1, box.y + box.height / 2);
    await page.mouse.down(); await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 12 }); await page.mouse.up();
    await saveButton(page).click();
    await expect(notes(page).locator('blockquote')).toHaveText('Wetland survey');
    await page.getByText('Keyboard selection', { exact: true }).click();
    const field = page.getByRole('textbox', { name: 'Select text to highlight on page 1', exact: true });
    await field.focus(); await field.press('Control+Home');
    await field.press('Shift+ArrowRight'); await field.press('Shift+ArrowRight'); await field.press('Shift+ArrowRight');
    await field.press('Tab'); await expect(saveButton(page)).toBeFocused(); await page.keyboard.press('Enter');
    await expect(notes(page).locator('blockquote')).toHaveText('Wet');
    const originalText = await field.inputValue();
    await field.focus(); await field.press('End'); await field.press('Backspace');
    await page.keyboard.insertText('X');
    await expect(field).toHaveValue(originalText);
    await notes(page).getByLabel('Your note', { exact: true }).fill('Human reading only');
    await notes(page).getByRole('button', { name: 'Save note', exact: true }).click();
    await notes(page).getByRole('button', { name: 'Delete note', exact: true }).click();
    await expect(notes(page).getByLabel('Your note', { exact: true })).toHaveValue('');
    await expect(savedButton(page).filter({ hasText: 'Human reading only' })).toHaveCount(0);
    await expect(notes(page).locator('blockquote')).toHaveText('Wet');
    const identity = await page.evaluate(async () => {
      const api = window.researchOS!.annotations!, profile = 'primary', list = await window.researchOS!.library!.list({ profile });
      if (!list.ok) throw Error(list.code);
      const { version, hash } = list.data[0]!, rows = await api.list({ profile, version, order: 'created', offset: 0 });
      if (!rows.ok) throw Error(rows.code);
      const id = rows.data.items[0]!.id, opened = await api.resolve({ profile, version, id });
      if (!opened.ok) throw Error(opened.code);
      const f = opened.data.fragments[0]!;
      const input = {
        profile, version, hash, id: crypto.randomUUID(), fragments: [{
          pageIndex: f.pageIndex, pageLabel: f.pageLabel, rotation: f.rotation,
          start: f.start, end: f.end, quote: f.quote, prefix: f.prefix, suffix: f.suffix, rects: [{ x: .78, y: .75, width: .12, height: .05 }]
        }], note: '', label: '', colour: 'amber' as const
      };
      const forged = await api.create(input), denied = await api.updateNote({ profile, version, id, revision: 1, note: 'RO_SYNTH_RESTRICTED_9482', label: '', colour: 'amber' });
      const stale = await api.resolve({ profile: 'other', version, id });
      return { hash, forged, denied, stale };
    });
    expect(identity).toMatchObject({ forged: { code: 'ANCHOR' }, denied: { code: 'DENIED' }, stale: { ok: false } });
    await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); });
    await notes(page).getByRole('button', { name: 'Export evidence', exact: true }).click();
    await expect(notes(page).getByText('Export cancelled.')).toBeVisible();
    await notes(page).getByRole('button', { name: 'Delete highlight', exact: true }).click();
    await notes(page).getByRole('button', { name: 'Confirm deletion', exact: true }).click();
    await expect(savedButton(page)).toHaveCount(1);
    const blob = join(run.directory, 'workspace', 'profiles', 'primary', 'blobs', identity.hash + '.pdf');
    writeFileSync(blob, Buffer.alloc(statSync(blob).size));
    await savedButton(page).click();
    await expect(notes(page).getByRole('alert')).toContainText('hash mismatch');
    await expect(notes(page).getByRole('button', { name: 'Jump to page i', exact: true })).toBeDisabled();
    await expect(notes(page).getByRole('button', { name: 'Export evidence', exact: true })).toBeDisabled();
    await expect(page.locator('.annotation-overlay')).toHaveCount(0);
  } finally { try { await session.close(); } finally { run.remove(); } }
});

for (const [width, height, theme] of [[1280, 800, 'light'], [1920, 1080, 'dark'], [720, 800, 'dark']] as const) {
  test('@visual annotation split, visible selection, labelled colour and keyboard focus ' + width + ' ' + theme, async () => {
    const run = createDesktopProfile(undefined, [process.cwd()]), session = await launch(run);
    const { page } = session;
    try {
      await page.setViewportSize({ width, height });
      if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
      await openStudy(run, session); await selectPassage(page, [1, 'Same tide marker']);
      await saveButton(page).click(); await expect(notes(page).locator('blockquote')).toHaveText('Same tide marker');
      await notes(page).getByLabel('Label', { exact: true }).fill('Observation');
      await notes(page).getByLabel('Colour', { exact: true }).selectOption('teal');
      await notes(page).getByRole('button', { name: 'Save note', exact: true }).click();
      await expect(page.locator('.annotation-overlay.colour-teal')).toBeVisible();
      await page.getByLabel('PDF zoom', { exact: true }).focus();
      await expect(page.getByLabel('PDF zoom', { exact: true })).toBeFocused();
      await page.locator('.reader').evaluate(el => el.scrollIntoView({ block: 'start' }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const split = await page.locator('.reader-split').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(split).toBe(width === 720 ? 1 : 2);
      const resize = page.getByRole('slider', { name: 'Notes pane width' });
      if (width > 720) {
        const panel = notes(page);
        const originalWidth = (await panel.boundingBox())!.width;
        await resize.focus(); await resize.press('ArrowRight');
        await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(originalWidth);
        await resize.press('ArrowLeft');
        await page.getByLabel('PDF zoom', { exact: true }).focus();
      } else await expect(resize).toBeHidden();
      await captureStable(page, 'annotation-' + theme + '-' + width + '.png');
      if (width === 720) {
        await notes(page).getByLabel('Colour', { exact: true }).focus();
        await captureStable(page, 'annotation-narrow-note-focus.png');
      }
    } finally { try { await session.close(); } finally { run.remove(); } }
  });
}

for (const trial of [1, 2, 3]) test('@stress 5000 annotation fragments and 100 measured source jumps at alternating zoom, trial ' + trial, async () => {
  test.setTimeout(360_000);
  const run = createDesktopProfile(undefined, [process.cwd()]), session = await launch(run);
  const { app, page } = session;
  const values: number[] = [], drift: number[] = [], distinctCaptures: number[] = [];
  const usage = (path: string): number => { const s = statSync(path); return s.isDirectory() ? readdirSync(path).reduce((n, name) => n + usage(join(path, name)), 0) : s.size; };
  const workspace = join(run.directory, 'workspace'), before = usage(workspace);
  const started = performance.now(); let peakKiB = 0, peakCpu = 0, samples = 0, sampling = false;
  const sample = async () => {
    if (sampling) return;
    sampling = true;
    try {
      const m = await app.evaluate(({ app }) => app.getAppMetrics().reduce((n, p) => ({ kb: n.kb + p.memory.workingSetSize, cpu: n.cpu + p.cpu.percentCPUUsage }), { kb: 0, cpu: 0 }));
      peakKiB = Math.max(peakKiB, m.kb); peakCpu = Math.max(peakCpu, m.cpu); samples++;
    } finally { sampling = false; }
  };
  await sample(); const baselineKiB = peakKiB, timer = setInterval(() => void sample().catch(() => { }), 200);
  try {
    await openStudy(run, session);
    const passage: [number, string] = [1, 'Wetland survey'];
    for (const end of [1, 2, 3, 4, 5, 6, 7, 9]) {
      const begin = performance.now();
      await selectPassage(page, passage, passage, end);
      await saveButton(page).click();
      await expect(notes(page).locator('blockquote')).toHaveText(passage[1].slice(0, end));
      distinctCaptures.push(performance.now() - begin);
      await notes(page).getByRole('button', { name: 'Delete highlight', exact: true }).click();
      await notes(page).getByRole('button', { name: 'Confirm deletion', exact: true }).click();
      await expect(savedButton(page)).toHaveCount(0);
    }
    await selectPassage(page, [1, 'Same tide marker']);
    await notes(page).getByRole('button', { name: 'Add selection to group' }).click();
    await page.getByRole('button', { name: 'Next page', exact: true }).click(); await selectPassage(page, [2, 'Same tide marker']);
    await saveButton(page).click(); await expect(notes(page).locator('blockquote')).toHaveCount(2);
    const seeded = await page.evaluate(async () => {
      const profile = 'primary', api = window.researchOS!.annotations!, papers = await window.researchOS!.library!.list({ profile });
      if (!papers.ok) throw Error(papers.code);
      const { hash, version } = papers.data[0]!, list = await api.list({ profile, version, order: 'created', offset: 0 });
      if (!list.ok) throw Error(list.code);
      const id = list.data.items[0]!.id, anchor = await api.resolve({ profile, version, id });
      if (!anchor.ok) throw Error(anchor.code);
      const fragments = anchor.data.fragments.map(f => ({ pageIndex: f.pageIndex, pageLabel: f.pageLabel, rotation: f.rotation, start: f.start, end: f.end, quote: f.quote, prefix: f.prefix, suffix: f.suffix, rects: f.rects }));
      const begin = performance.now();
      for (let i = 1; i < 2500; i++) {
        const r = await api.create({ profile, version, id: crypto.randomUUID(), hash, fragments, note: '', label: 'Synthetic ' + i, colour: 'amber' });
        if (!r.ok) throw Error(r.code);
      }
      const end = await api.list({ profile, version, order: 'created', offset: 2490 });
      if (!end.ok) throw Error(end.code);
      return { groups: end.data.total, lastCount: end.data.items.length, fragmentsPerGroup: fragments.length, seedMs: performance.now() - begin };
    });
    expect(seeded).toMatchObject({ groups: 2500, lastCount: 10, fragmentsPerGroup: 2 });
    // Measure through the visible jump and zoom controls, then compare the overlay to a fresh DOM glyph range.
    for (let i = 0; i < 100; i++) {
      const physical = i % 2 + 1, zoom = [75, 125, 150, 200][i % 4]!;
      const tick = performance.now();
      await notes(page).getByRole('button', { name: 'Jump to page ' + (physical === 1 ? 'i' : 'ii'), exact: true }).click();
      await page.getByLabel('PDF zoom', { exact: true }).selectOption(String(zoom));
      const sheet = page.locator('[data-page="' + physical + '"]');
      const width = Math.ceil((physical === 1 ? 392 : 512) * zoom / 100);
      await expect(sheet.locator('canvas')).toHaveAttribute('width', String(width));
      await expect(sheet.locator('.annotation-overlay')).toHaveCount(1);
      const delta = await sheet.evaluate(el => {
        const span = Array.from(el.querySelectorAll('.pdf-text span')).find(s => s.textContent === 'Same tide marker')!;
        const r = document.createRange(); r.selectNodeContents(span);
        const glyph = r.getBoundingClientRect(), mark = el.querySelector('.annotation-overlay')!.getBoundingClientRect();
        return Math.max(...(['left', 'top', 'right', 'bottom'] as const).map(k => Math.abs(glyph[k] - mark[k])));
      });
      drift.push(delta); values.push(performance.now() - tick);
    }
    const quantile = (v: number[], p: number) => [...v].sort((a, b) => a - b)[Math.ceil(v.length * p) - 1]!;
    console.log('R06_STRESS ' + JSON.stringify({
      trial, fragments: 5000, groups: 2500, cycles: values.length, seedMs: seeded.seedMs,
      distinctCaptures: distinctCaptures.length, distinctCaptureP50Ms: quantile(distinctCaptures, .5), distinctCaptureP95Ms: quantile(distinctCaptures, .95),
      jumpZoomP50Ms: quantile(values, .5), jumpZoomP95Ms: quantile(values, .95), jumpZoomMaxMs: Math.max(...values), driftP95CssPx: quantile(drift, .95),
      maxDriftCssPx: Math.max(...drift), elapsedMs: performance.now() - started, baselineKiB, peakKiB, peakCpu, samples, beforeBytes: before, afterBytes: usage(workspace)
    }));
    expect(Math.max(...drift)).toBeLessThanOrEqual(2);
    expect(session.errors).toEqual([]);
  } finally { clearInterval(timer); try { await session.close(); } finally { run.remove(); } }
});
