import { expect, test } from '@playwright/test';
import { createDesktopProfile } from '../../src/main/profile';
import { launch } from './launch';

test('@e2e @sanity @package-storage app zoom scales the whole window and remembers the setting', async () => {
  const profile = createDesktopProfile(undefined, [process.cwd()]);
  let desktop = await launch(profile);
  try {
    const page = desktop.page;
    const controls = page.getByRole('group', { name: 'App zoom' });
    const percent = controls.getByRole('button', { name: 'Reset app zoom' });
    const initialWidth = await page.evaluate(() => innerWidth);
    await expect(percent).toHaveText('100%');
    await controls.getByRole('button', { name: 'Zoom in' }).click();
    await expect(percent).toHaveText('125%');
    await expect.poll(() => page.evaluate(() => innerWidth)).toBeCloseTo(initialWidth / 1.25, -1);

    await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
    const field = page.getByLabel('Find in library');
    await field.fill('wetland');
    await field.press('Control+Equal');
    await expect(percent).toHaveText('150%');
    await field.press('Control+Shift+Equal');
    await expect(percent).toHaveText('175%');
    await field.press('Control+Minus');
    await expect(percent).toHaveText('150%');
    await expect(field).toHaveValue('wetland');
    await controls.getByRole('button', { name: 'Zoom out' }).click();
    await expect(percent).toHaveText('125%');

    await desktop.close();
    desktop = await launch(profile);
    const reopened = desktop.page.getByRole('button', { name: 'Reset app zoom' });
    await expect(reopened).toHaveText('125%');
    await expect.poll(() => desktop.page.evaluate(() => innerWidth)).toBeCloseTo(initialWidth / 1.25, -1);
    await desktop.page.keyboard.press('Control+0');
    await expect(reopened).toHaveText('100%');
    await expect.poll(() => desktop.page.evaluate(() => innerWidth)).toEqual(initialWidth);
    await desktop.page.keyboard.press('Control+NumpadAdd');
    await expect(reopened).toHaveText('125%');
    await desktop.page.keyboard.press('Control+NumpadSubtract');
    await expect(reopened).toHaveText('100%');

    await desktop.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(620, 600));
    for (let i = 0; i < 9; i++) await desktop.page.keyboard.press('Control+Equal');
    await expect(reopened).toHaveText('300%');
    await expect(desktop.page.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
    const group = desktop.page.getByRole('group', { name: 'App zoom' });
    expect(await group.evaluate(el => el.getBoundingClientRect().right <= innerWidth)).toBe(true);
    await reopened.click();
    await expect(reopened).toHaveText('100%');
  } finally {
    try { await desktop.close(); } finally { profile.remove(); }
  }
});
