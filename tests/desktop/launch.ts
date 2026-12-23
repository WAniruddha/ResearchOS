import { _electron, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { createSyntheticProfile, systemTempDirectory } from '../../src/main/profile';
import { join } from 'node:path';
import type { DesktopInfo } from '../../src/contracts/desktop';
import { syntheticProfile } from '../../src/domain/workspace';

export const expectedInfo: DesktopInfo = {
  ...JSON.parse(readFileSync('dist/main/build.json', 'utf8')),
  profile: syntheticProfile,
};

export async function launch(shared?: ReturnType<typeof createSyntheticProfile>, options: {review?: boolean; knowledgeReview?: boolean; scale?: number} = {}) {
  const packaged = process.env.R01_PACKAGED === '1';
  const executable = process.platform === 'win32' ? 'ResearchOS.exe' : 'ResearchOS';
  let packagePath = join(process.cwd(), 'out', 'ResearchOS-' + process.platform + '-' + process.arch, executable);
  if (process.env.R01_INSTALLED_SMOKE === '1') {
    if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true' || !process.env.LOCALAPPDATA) {
      throw new Error('Installed smoke requires a disposable Windows runner.');
    }
    packagePath = join(process.env.LOCALAPPDATA, 'ResearchOS', 'app-' + expectedInfo.version, executable);
  }
  const run = shared ?? createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
  const dispose = () => { if (!shared) run.remove(); };
  const app = await _electron.launch({
    env: { ...process.env, RESEARCHOS_REVIEW_PARENT: run.directory, RESEARCHOS_STORAGE_SCOPE: 'isolated', RESEARCHOS_EDITOR_DEMO: options.review || options.knowledgeReview ? '1' : '0', RESEARCHOS_KNOWLEDGE_DEMO: options.knowledgeReview ? '1' : '0', TMP: run.directory, TEMP: run.directory, TMPDIR: run.directory },
    chromiumSandbox: true, timeout: 15_000,
    ...(packaged ? { executablePath: packagePath } : {}),
    args: [...(options.scale ? ['--force-device-scale-factor=' + options.scale] : []), ...(packaged ? [] : ['.'])],
  }).catch(error => { dispose(); throw error; });
  const stopped = new Promise<{ code: number | null; signal: string | null }>(done => {
    app.process().once('close', (code, signal) => done({ code, signal }));
  });
  async function close(inspectAfterExit?: (directory: string) => void) {
    try {
      await app.evaluate(({ BrowserWindow }) => {
        setTimeout(() => BrowserWindow.getAllWindows()[0]?.close(), 40);
      });
      await expect(stopped).resolves.toEqual({ code: 0, signal: null });
      inspectAfterExit?.(run.directory);
    } finally {
      try { await app.close(); } finally { dispose(); }
    }
    expect(existsSync(run.directory)).toBe(!!shared);
  }
  try {
    // The curated review validates a fixture PDF in a short-lived parser window during startup.
    if (options.knowledgeReview) {
      await expect.poll(() => app.windows().some(page => page.url() === 'researchos://desktop/'), {timeout: 15000}).toBe(true);
    }
    const page = options.knowledgeReview ? app.windows().find(page => page.url() === 'researchos://desktop/')! : await app.firstWindow();
    const errors: string[] = [];
    page.on('pageerror', () => errors.push('uncaught renderer error'));
    page.on('crash', () => errors.push('renderer crash'));
    await expect(page.getByText(syntheticProfile, { exact: true })).toBeVisible();
    await expect(page.getByLabel('Build ' + expectedInfo.revision, { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Home', exact: true, level: 1 })).toBeVisible();
    return { app, page, errors, close };
  } catch (error) {
    try { await app.close(); } finally { dispose(); }
    throw error;
  }
}

export async function launchNotebook(shared?: ReturnType<typeof createSyntheticProfile>) {
  const desktop = await launch(shared, { review: true });
  try {
    await desktop.page.getByRole('navigation').getByRole('button', { name: 'Pages', exact: true }).click();
    await desktop.page.getByRole('region', { name: 'Page list' }).getByRole('button', { name: 'Field notebook', exact: true }).click();
    return desktop;
  } catch (error) {
    await desktop.close();
    throw error;
  }
}
