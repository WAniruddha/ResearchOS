import { expect, test, type Locator } from '@playwright/test';
import { createDesktopProfile } from '../../src/main/profile';
import { launch, launchNotebook } from './launch';

async function expectPaintedPower(preview: Locator, variable: string) {
  const semantic = preview.locator('msup');
  await expect(semantic.locator('mi')).toHaveText(variable);
  await expect(semantic.locator('mn')).toHaveText('2');
  const visual = preview.locator('.katex-html');
  const base = visual.getByText(variable, { exact: true });
  const exponent = visual.getByText('2', { exact: true });
  await expect(base).toBeVisible();
  await preview.evaluate(async () => { await document.fonts.ready; });
  // Layout bounds alone cannot detect a missing glyph on a minimal system.
  const visible = await preview.screenshot({ caret: 'hide' });
  await base.evaluate(element => { element.style.visibility = 'hidden'; });
  const hidden = await preview.screenshot({ caret: 'hide' });
  await base.evaluate(element => { element.style.removeProperty('visibility'); });
  expect(visible.equals(hidden), 'the base ' + variable + ' must paint pixels').toBe(false);
  const lower = (await base.boundingBox())!;
  const upper = (await exponent.boundingBox())!;
  expect(upper.height).toBeLessThan(lower.height);
  expect(upper.y + upper.height).toBeLessThan(lower.y + lower.height);
  const hasLocalFace = await base.evaluate(element => {
    const family = getComputedStyle(element).fontFamily.split(',')[0]!.trim().replaceAll('"', '');
    return family.startsWith('KaTeX_') && Array.from(document.fonts).some(face =>
      face.family.replaceAll('"', '') === family && face.status === 'loaded');
  });
  expect(hasLocalFace).toBe(true);
}

test('@e2e @sanity @package-storage saves nested blocks and a visible equation preview, resolves links and finds the body after a native restart', async () => {
  const profile = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const first = await launch(profile);
    try {
      const page = first.page;
      // Chromium resource timing omits custom-protocol scripts. V8 reports the scripts it actually loaded.
      const inspector = await page.context().newCDPSession(page);
      const editorScripts: string[] = [];
      inspector.on('Debugger.scriptParsed', script => {
        if (script.url === 'researchos://desktop/DocumentEditor.js') editorScripts.push(script.url);
      });
      await inspector.send('Debugger.enable');
      expect(editorScripts).toHaveLength(0);
      await page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
      await page.getByLabel('New page title').fill('Field atlas');
      await page.getByRole('button', { name: 'Create page' }).click();
      await page.getByLabel('New page title').fill('Angle readings');
      await page.getByLabel('Parent for new page').selectOption({ label: 'Field atlas' });
      await page.getByRole('button', { name: 'Create page' }).click();
      const body = page.getByRole('textbox', { name: 'Page body' });
      await body.click();
      await expect.poll(() => editorScripts.length).toBe(1);
      await inspector.detach();
      await page.keyboard.type('/');
      await page.getByRole('textbox', { name: 'Filter block types' }).fill('Equation');
      await page.keyboard.press('Enter');
      await page.keyboard.type('x^2');
      const preview = body.getByLabel('Equation preview');
      await expectPaintedPower(preview, 'x');
      for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');
      await expect(preview).toHaveText('Type a LaTeX equation');
      for (const [source, variable] of [['\\mathbf{x}^2', 'x'], ['\\mathbb{R}^2', 'R'], ['x^2', 'x']] as const) {
        await page.keyboard.press('Home');
        await page.keyboard.press('Shift+End');
        await page.keyboard.type(source);
        await expect(preview.locator('annotation')).toHaveText(source);
        await expectPaintedPower(preview, variable);
      }
      await page.getByRole('button', { name: 'Insert block' }).click();
      await page.getByRole('option', { name: 'Checklist' }).click();
      await page.keyboard.type('needlequartz');
      await page.getByRole('checkbox', { name: 'Task status' }).click();
      await page.getByLabel('Link to page').selectOption({ label: 'Field atlas' });
      await page.getByRole('button', { name: 'Insert page link' }).click();
      await expect(body.getByRole('link', { name: 'Field atlas' })).toBeVisible();
      await expect(page.getByLabel('Save state')).toHaveText('Saved');
      await body.getByRole('link', { name: 'Field atlas' }).click();
      await expect(page.getByRole('region', { name: 'Backlinks' }).getByRole('button', { name: 'Angle readings' })).toBeVisible();
    } finally { await first.close(); }
    const next = await launch(profile);
    try {
      await next.page.keyboard.press('Control+k');
      await next.page.getByRole('searchbox', { name: 'Search pages' }).fill('needlequartz');
      await expect(next.page.getByRole('option', { name: 'Angle readings' })).toBeVisible();
      await next.page.keyboard.press('Enter');
      await expect(next.page.getByRole('checkbox', { name: 'Task status' })).toBeChecked();
      await expect(next.page.getByRole('textbox', { name: 'Page body' }).getByRole('link')).toHaveText('Field atlas');
      await expect(next.page.getByLabel('Equation preview').locator('annotation')).toHaveText('x^2');
      expect(next.errors).toEqual([]);
    } finally { await next.close(); }
  } finally { profile.remove(); }
});

test('@e2e formats and reorders stable blocks with keyboard undo, redo and editable table cells', async () => {
  const { page, errors, close } = await launchNotebook();
  try {
    const body = page.getByRole('textbox', { name: 'Page body' });
    await body.locator('p').click();
    await page.getByRole('button', { name: 'Insert block' }).click();
    await page.getByRole('option', { name: 'Quote', exact: true }).click();
    await page.keyboard.type('My quotation');
    await expect(body.locator('blockquote')).toHaveText('My quotation');
    const block = await body.locator('blockquote').getAttribute('data-block');
    await page.getByRole('button', { name: 'Move block up' }).click();
    const order = () => body.locator(':scope > [data-block]').evaluateAll(elements => elements.map(e => e.getAttribute('data-block')));
    expect((await order())[1]).toBe(block);
    await page.keyboard.press('Control+z');
    expect((await order())[2]).toBe(block);
    await page.keyboard.press('Control+Shift+z');
    expect((await order())[1]).toBe(block);
    await page.getByRole('button', { name: 'Insert block' }).click();
    await page.getByRole('option', { name: 'Table', exact: true }).click();
    const cells = body.getByRole('cell');
    await cells.first().click(); await page.keyboard.type('Angle');
    await page.getByRole('button', { name: 'Add row', exact: true }).click();
    await cells.first().click(); await page.getByRole('button', { name: 'Add column', exact: true }).click();
    await expect(cells).toHaveCount(9);
    await expect(cells.first()).toHaveText('Angle');
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect.poll(() => page.evaluate(async () => (await window.researchOS!.editor!.preferences({})))).toMatchObject({ data: { theme: 'dark' } });
    expect(errors).toEqual([]);
  } finally { await close(); }
});

test('@e2e continues numbered and task lists, preserves the original ID on a leading split and dismisses slash with Escape', async () => {
  const { page, close } = await launchNotebook();
  try {
    const body = page.getByRole('textbox', { name: 'Page body' });
    const original = body.locator('p').first();
    const id = await original.getAttribute('data-block');
    await original.click();
    await page.keyboard.press('Control+Home');
    await original.evaluate(p => { const sel = getSelection()!; sel.collapse(p.firstChild, 0); });
    await page.keyboard.press('Enter');
    await expect(body.locator('p').filter({ hasText: 'three angles' })).toHaveAttribute('data-block', id!);
    await page.getByRole('button', { name: 'Insert block' }).click();
    await page.getByRole('option', { name: 'Numbered list' }).click();
    await page.keyboard.type('First'); await page.keyboard.press('Enter'); await page.keyboard.type('Second');
    await expect(body.locator('ol li')).toHaveText(['First', 'Second']);
    await expect(body.locator('ol').last()).toHaveAttribute('start', '2');
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.type('/');
    await expect(page.getByRole('dialog', { name: 'Insert block' })).toBeVisible();
    await page.keyboard.press('Escape'); await expect(body).toBeFocused();
    await page.keyboard.type('/');
    await page.getByRole('option', { name: 'Checklist' }).click();
    await page.keyboard.type('Task one'); await page.keyboard.press('Enter'); await page.keyboard.type('Task two');
    await expect(body.locator('.task-line').filter({hasText:'Task one'}).getByRole('checkbox')).not.toBeChecked();
    await expect(body.locator('.task-line').filter({hasText:'Task two'}).getByRole('checkbox')).not.toBeChecked();
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
  } finally { await close(); }
});

test('@e2e moving a linked sentence through the editor clipboard keeps its page UUID and fresh block identity', async () => {
  const { page, close } = await launchNotebook();
  try {
    const body = page.getByRole('textbox', { name: 'Page body' });
    const p = body.locator('p').first();
    const original = await p.getAttribute('data-block');
    await p.evaluate(el => {
      (el.closest('[contenteditable]') as HTMLElement).focus();
      const range = document.createRange(); range.selectNodeContents(el);
      const s = getSelection()!; s.removeAllRanges(); s.addRange(range);
    });
    await page.keyboard.press('Control+c');
    await page.getByRole('button', { name: 'Insert block' }).click();
    await page.getByRole('option', { name: 'Paragraph', exact: true }).click();
    await page.keyboard.press('Control+v');
    await expect(body.getByRole('link', { name: 'Calibration notes' })).toHaveCount(2);
    const next = body.locator('p').last();
    expect(await next.getAttribute('data-block')).not.toBe(original);
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    await next.getByRole('link').click();
    await expect(page.getByRole('region', { name: 'Backlinks' }).getByRole('button', { name: 'Field notebook' })).toBeVisible();
  } finally { await close(); }
});

test('@e2e keyboard-selected slash choices and pasted missing page links remain editable', async () => {
  const { page, close } = await launchNotebook();
  try {
    const trigger = page.getByRole('button', { name: 'Insert block' });
    await trigger.click(); await page.keyboard.press('Escape'); await expect(trigger).toBeFocused();
    await trigger.click(); await page.keyboard.press('Tab'); await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'Heading', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    const body = page.getByRole('textbox', { name: 'Page body' });
    await page.keyboard.type('New heading');
    await expect(body.getByRole('heading', { name: 'New heading' })).toBeVisible();
    const unknown = '20000000-0000-4000-8000-000000000009';
    await body.evaluate((el, target) => {
      const data = new DataTransfer();
      data.setData('text/html', '<p>Across profiles <span data-workspace-link="'+target+'">Foreign title</span></p>');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData:data, bubbles:true, cancelable:true }));
    }, unknown);
    await expect(body).toContainText('Across profiles Broken link');
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    const saved = await page.evaluate(async () => {
      const api=window.researchOS!;
      const tree=await api.workspace.listTree();
      if (!tree.ok) throw new Error('Missing fixture');
      return api.editor!.read({profile:tree.data.profile,id:tree.data.pages.find(p=>p.title==='Field notebook')!.id});
    });
    expect(saved.ok).toBe(true);
    expect(JSON.stringify(saved)).not.toContain(unknown);
    expect(JSON.stringify(saved)).not.toContain('Foreign title');
  } finally { await close(); }
});
