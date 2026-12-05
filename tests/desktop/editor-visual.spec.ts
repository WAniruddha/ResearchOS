import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './launch';

for (const scale of [1, 1.25, 1.5]) {
  test('@visual editor at ' + scale * 100 + '% shows a long page, native table and keyboard search in both themes', async () => {
    const { app, page, close, errors } = await launch(undefined, { scale });
    try {
      const dir = join('test-results', 'visual', process.platform);
      mkdirSync(dir, { recursive: true });
      const dims = await app.evaluate(({ BrowserWindow }, scale) => {
        const window = BrowserWindow.getAllWindows()[0]!;
        window.setContentSize(scale === 1.25 ? 680 : 1150, 720);
        return window.getContentSize();
      }, scale);
      const id = await page.evaluate(async () => {
        const api = window.researchOS!;
        const id = crypto.randomUUID();
        await api.workspace.createPage({ profile: 'primary', id, parent: null, title: 'Long quartz notebook' });
        const result = await api.editor!.save({
profile: 'primary', id, revision: 1, blocks: [
            { id: crypto.randomUUID(), kind: 'table', rows: [['Angle', 'Reading'], ['30°', '0.875']] },
            { id: crypto.randomUUID(), kind: 'equation', runs: [{ text: 'x^2' }] },
            ...Array.from({ length: 48 }, (_, i) => ({
id: crypto.randomUUID(), kind: 'paragraph' as const,
              runs: [{ text: 'Synthetic observation ' + (i + 1) + ' · ' + 'quartz '.repeat(12) }]
})),
          ]
});
        if (!result.ok) throw new Error(result.code);
        return id;
      });
      expect(id).toBeTruthy();
      await page.keyboard.press('Control+k');
      const input = page.getByRole('searchbox', { name: 'Search pages' });
      await expect(input).toBeFocused();
      await input.fill('long quartz');
      await expect(page.getByRole('option', { name: 'Long quartz notebook' })).toBeVisible();
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
      const editor = page.getByRole('textbox', { name: 'Page body' });
      await expect(editor.getByRole('cell', { name: '0.875' })).toBeVisible();
      for (const theme of ['light', 'dark']) {
        if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
        await editor.focus();
        await page.evaluate(() => window.scrollTo(0, 0));
        const metrics = await page.evaluate(() => ({ ratio: devicePixelRatio, width: innerWidth, scroll: document.documentElement.scrollWidth }));
        const navOverflow = await page.getByRole('navigation', { name: 'Workspace' }).evaluate(nav => {
          const edge = nav.closest('aside')!.getBoundingClientRect().right;
          return Array.from(nav.querySelectorAll('button,small')).some(item => item.getBoundingClientRect().right > edge + 1);
        });
        expect(navOverflow).toBe(false);
        expect(metrics.ratio).toBeCloseTo(scale, 2);
        expect(metrics.scroll).toBeLessThanOrEqual(metrics.width + 1);
        const name = 'editor-' + theme + '-' + scale * 100 + '.png';
        await page.screenshot({ path: join(dir, name), animations: 'disabled', caret: 'hide' });
        const equation = editor.locator('.equation');
        await expect(equation.locator('msup')).toHaveText('x2');
        await equation.screenshot({ path: join(dir, 'equation-' + theme + '-' + scale * 100 + '.png'), caret: 'hide' });
        console.log('R04_VISUAL ' + JSON.stringify({ theme, scale, dims, ...metrics }));
      }
      await page.keyboard.press('Control+k'); await page.keyboard.press('Escape');
      await expect(editor).toBeFocused();
      expect(errors).toEqual([]);
    } finally { await close(); }
  });
}
