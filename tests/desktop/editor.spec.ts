import { expect, test } from '@playwright/test';
import { createDesktopProfile } from '../../src/main/profile';
import { launch } from './launch';

test('@e2e @sanity @package-storage saves nested blocks, resolves links and finds the body after a native restart', async () => {
  const profile = createDesktopProfile(undefined, [process.cwd()]);
  try {
    const first = await launch(profile);
    try {
      const page = first.page;
      await page.getByRole('navigation').getByRole('button', { name: 'Pages' }).click();
      await page.getByLabel('New page title').fill('Field atlas');
      await page.getByRole('button', { name: 'Create page' }).click();
      await page.getByLabel('New page title').fill('Angle readings');
      await page.getByLabel('Parent for new page').selectOption({ label: 'Field atlas' });
      await page.getByRole('button', { name: 'Create page' }).click();
      const body = page.getByRole('textbox', { name: 'Page body' });
      await body.click();
      await page.keyboard.type('/');
      await page.getByRole('textbox', { name: 'Filter block types' }).fill('Equation');
      await page.keyboard.press('Enter');
      await page.keyboard.type('x^2');
      await expect(body.locator('math')).toBeVisible();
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
      expect(next.errors).toEqual([]);
    } finally { await next.close(); }
  } finally { profile.remove(); }
});

test('@e2e formats and reorders stable blocks with keyboard undo, redo and editable table cells', async () => {
  const {page,errors,close} = await launch(undefined,{review:true});
  try {
    const body = page.getByRole('textbox',{name:'Page body'});
    await body.locator('p').click();
    await page.getByRole('button',{name:'Insert block'}).click();
    await page.getByRole('option',{name:'Quote',exact:true}).click();
    await page.keyboard.type('My quotation');
    await expect(body.locator('blockquote')).toHaveText('My quotation');
    const block = await body.locator('blockquote').getAttribute('data-block');
    await page.getByRole('button',{name:'Move block up'}).click();
    const order = () => body.locator(':scope > [data-block]').evaluateAll(elements=>elements.map(e=>e.getAttribute('data-block')));
    expect((await order())[1]).toBe(block);
    await page.keyboard.press('Control+z');
    expect((await order())[2]).toBe(block);
    await page.keyboard.press('Control+Shift+z');
    expect((await order())[1]).toBe(block);
    await page.getByRole('button',{name:'Insert block'}).click();
    await page.getByRole('option',{name:'Table',exact:true}).click();
    const cells = body.getByRole('cell');
    await cells.first().click(); await page.keyboard.type('Angle');
    await page.getByRole('button',{name:'Add row',exact:true}).click();
    await cells.first().click(); await page.getByRole('button',{name:'Add column',exact:true}).click();
    await expect(cells).toHaveCount(9);
    await expect(cells.first()).toHaveText('Angle');
    await expect(page.getByLabel('Save state')).toHaveText('Saved');
    await page.getByRole('button',{name:'Switch to dark theme'}).click();
    await expect.poll(()=>page.evaluate(async()=> (await window.researchOS!.editor!.preferences({})))).toMatchObject({data:{theme:'dark'}});
    expect(errors).toEqual([]);
  } finally { await close(); }
});
