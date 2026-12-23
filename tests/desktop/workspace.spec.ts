import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { expectedInfo, launch } from './launch';

test('@smoke cold launch, clean exit, fresh synthetic profile and reopen', async () => {
  const seen = new Set<string>();
  for (let cycle = 0; cycle < 2; cycle++) {
    const { app, page, errors, close } = await launch();
    try {
      seen.add(await app.evaluate(({ app }) => app.getPath('userData')));
      await page.getByRole('navigation').getByRole('button', { name: 'Library' }).click();
      await expect(page.getByRole('heading', { name: 'No papers yet' })).toBeVisible();
      expect(errors).toEqual([]);
    } finally { await close(); }
  }
  expect(seen.size).toBe(2);
});

test('@integration named preload call returns this build from its top-level window', async () => {
  const { app, page, close } = await launch();
  try {
    expect(await page.evaluate(() => window.researchOS?.getInfo())).toEqual({ ok: true, data: expectedInfo });
    const actual = await app.evaluate(({ app }) => ({
      profile: app.getPath('userData'), session: app.getPath('sessionData'),
      version: process.versions.electron, abi: process.versions.modules,
    }));
    expect(actual.session.startsWith(actual.profile)).toBe(true);
    expect(actual.version).toBe('45.6.0');
    expect(Number(actual.abi)).toBeGreaterThan(0);
    console.log('Electron ' + actual.version + ' ABI ' + actual.abi);
  } finally { await close(); }
});

test('@e2e navigate every empty workspace with the keyboard', async () => {
  const { page, errors, close } = await launch();
  try {
    for (const route of ['Pages', 'Library', 'Sensitive', 'Home']) {
      const nav = page.getByRole('navigation').getByRole('button', { name: route, exact: route !== 'Sensitive' });
      await nav.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { level: 1, name: route })).toBeFocused();
      await expect(nav).toHaveAttribute('aria-current', 'page');
    }
    expect(errors).toEqual([]);
  } finally { await close(); }
});

test('@sanity theme and locked workspace survive navigation within a session', async () => {
  const { page, close } = await launch();
  try {
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await page.getByRole('button', { name: 'Sensitive, locked' }).click();
    await expect(page.getByRole('heading', { name: 'Sensitive workspace locked' })).toBeVisible();
    await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('main input, main textarea')).toHaveCount(0);
    await page.getByRole('button', { name: 'Return to Home' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  } finally { await close(); }
});

test('@security isolated renderer exposes only the named desktop and workspace methods', async () => {
  const { app, page, close } = await launch();
  try {
    const boundary = await app.evaluate(({ BrowserWindow, app }) => {
      const pid = BrowserWindow.getAllWindows()[0]!.webContents.getOSProcessId();
      return {
        pid, osSandbox: app.getAppMetrics().find(metric => metric.pid === pid)?.sandboxed,
        sandboxDisabled: app.commandLine.hasSwitch('no-sandbox'),
      };
    });
    expect(boundary.sandboxDisabled).toBe(false);
    if (process.platform === 'linux') {
      const status = readFileSync('/proc/' + boundary.pid + '/status', 'utf8');
      expect(status).toMatch(/^Seccomp:\s+2$/m);
      expect(status).toMatch(/^NoNewPrivs:\s+1$/m);
    } else {
      expect(boundary.osSandbox).toBe(true);
    }
    expect(await page.evaluate(() => ({
      methods: Object.keys(window.researchOS ?? {}), workspace: Object.keys(window.researchOS?.workspace ?? {}).sort(),
      knowledge: Object.keys(window.researchOS?.knowledge ?? {}).sort(), annotations: Object.keys(window.researchOS?.annotations ?? {}).sort(), library: Object.keys(window.researchOS?.library ?? {}).sort(), editor: Object.keys(window.researchOS?.editor ?? {}).sort(), hasNode: 'require' in window || 'process' in window, hasIpc: 'ipcRenderer' in window,
    }))).toEqual({ methods: ['getInfo', 'requestSample', 'inspectSample', 'workspace', 'editor', 'knowledge', 'annotations', 'library', 'onCloseRequest'],
      knowledge:['addEdge','archiveConcept','backlinks','graph','maps','matrix','nodes','reviewEdge','saveConcept','saveMap','saveRow'],
      annotations:['create','exportEvidence','list','move','remove','resolve','updateNote'], library:['archive','cancel','importPdf','list','progress','read','search','update'], editor: ['appZoom','copy','preferences','read','save','search','setTheme'], workspace: ['archivePage','createBackup','createPage','listTree','movePage','renamePage','restoreBackup','selectProfile'], hasNode: false, hasIpc: false });
  } finally { await close(); }
});

test('@security content policy denies a connection and the desktop denies popups', async () => {
  const { app, page, close } = await launch();
  try {
    const blocked = await page.evaluate(() => new Promise<string>(resolve => {
      document.addEventListener('securitypolicyviolation', event => resolve(event.effectiveDirective), { once: true });
      void fetch('https://offline.invalid/fixture').catch(() => {});
    }));
    expect(blocked).toBe('connect-src');
    await page.evaluate(() => { window.open('about:blank'); });
    expect(app.windows()).toHaveLength(1);
    expect(page.url()).toBe('researchos://desktop/');
  } finally { await close(); }
});

test('@e2e @smoke the seeded shortcut starts on Home and opens its checklist from Pages', async () => {
  const { page, close } = await launch(undefined, { review: true });
  try {
    await expect(page).toHaveTitle('Home · ResearchOS');
    await page.getByRole('navigation').getByRole('button', { name: 'Pages', exact: true }).click();
    await page.getByRole('region', { name: 'Page list' }).getByRole('button', { name: 'Field notebook', exact: true }).click();
    const task = page.getByRole('textbox', { name: 'Page body' }).locator('.task-line').filter({ hasText: 'Repeat the reference reading' });
    await expect(task.getByRole('checkbox')).not.toBeChecked();
  } finally { await close(); }
});
