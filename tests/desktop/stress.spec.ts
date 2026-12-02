import { expect, test } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { launch } from './launch';

function profileBytes(dir: string): number {
  return readdirSync(dir, { withFileTypes: true }).reduce((total, item) => {
    const path = join(dir, item.name);
    try {
      if (item.isDirectory()) return total + profileBytes(path);
      return item.isFile() ? total + statSync(path).size : total;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return total;
      throw error;
    }
  }, 0);
}

function descendants(pid: number, tracked: Set<number>) {
  if (process.platform !== 'linux') return;
  // Include the Chromium zygotes, which are absent from Electron's metrics.
  try {
    for (const thread of readdirSync('/proc/' + pid + '/task')) {
      const children = readFileSync('/proc/' + pid + '/task/' + thread + '/children', 'utf8').trim();
      for (const token of children.split(/\s+/).filter(Boolean)) {
        const child = Number(token);
        if (!tracked.has(child)) {
          tracked.add(child);
          descendants(child, tracked);
        }
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function alive(pid: number) {
  try { process.kill(pid, 0); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error; }
}

test('@stress 20 fresh launches with route and theme changes', async () => {
  test.setTimeout(300_000);
  const starts: number[] = [];
  const initial = performance.now();
  let peakRSSKiB = 0, peakCPUPercent = 0, peakProfileBytes = 0, trackedPIDs = 0, operations = 0;
  for (let cycle = 0; cycle < 20; cycle++) {
    const begin = performance.now();
    const { app, page, errors, close } = await launch();
    const pids = new Set<number>();
    starts.push(Math.round(performance.now() - begin));
    try {
      const profile = await app.evaluate(({ app }) => app.getPath('userData'));
      await app.evaluate(({ app }) => { app.getAppMetrics(); });
      for (const name of ['Pages', 'Library', 'Sensitive', 'Home']) {
        await page.getByRole('navigation').getByRole('button', { name, exact: name !== 'Sensitive' }).click();
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        const theme = operations % 4 === 0 ? 'dark' : 'light';
        await page.getByRole('button', { name: 'Switch to ' + theme + ' theme' }).click();
        await expect(page.locator('[data-theme]')).toHaveAttribute('data-theme', theme);
        operations += 2;
        const metrics = await app.evaluate(({ app }) => app.getAppMetrics());
        peakCPUPercent = Math.max(peakCPUPercent, metrics.reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0));
        peakRSSKiB = Math.max(peakRSSKiB, metrics.reduce((sum, m) => sum + m.memory.workingSetSize, 0));
        peakProfileBytes = Math.max(peakProfileBytes, profileBytes(profile));
        const family = new Set<number>();
        descendants(app.process().pid!, family);
        for (const pid of [...family, ...metrics.map(m => m.pid)]) pids.add(pid);
      }
      expect(errors).toEqual([]);
    } finally { await close(); }
    await expect.poll(() => [...pids].filter(alive), { timeout: 5_000 }).toEqual([]);
    trackedPIDs += pids.size;
  }
  const sorted = starts.toSorted((a, b) => a - b);
  console.log('R01_STRESS ' + JSON.stringify({
    seed: 101, launches: starts.length, operations, failures: 0, remainingProcesses: 0, trackedPIDs,
    elapsedMs: Math.round(performance.now() - initial), firstLaunchMs: starts[0], startupMs: starts,
    p50Ms: sorted[9], p95Ms: sorted[18], peakRSSKiB, peakCPUPercent, peakProfileBytes,
  }));
});
