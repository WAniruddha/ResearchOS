import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { createDesktopProfile } from '../../src/main/profile';
import { WorkspaceService } from '../../src/main/workspace-service';
import { entryURL } from '../../src/main/policy';
import { privateDirectory } from '../../src/main/storage-paths';
import { PageStore } from '../../src/infra/sqlite/pages';
import type { WorkspaceRequest } from '../../src/contracts/pages';

it('retains 1000 pages, 500 edits and one winning concurrent write through ten verified restores', async () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const root = privateDirectory(join(run.directory, 'workspace'), true);
  let service = await WorkspaceService.open(root);
  const times: number[] = []; const start = performance.now();
  try {
    await service.close();
    const store = new PageStore(join(root, 'profiles', 'primary', 'workspace.sqlite'), true);
    const records = Array.from({ length: 1000 }, (_, i) => ({ id: randomUUID(), title: 'Synthetic ' + i, revision: 1 }));
    try {
      for (const record of records) store.create(record.id, record.title, null);
      for (const record of records.slice(0, 500)) {
        const before = performance.now();
        record.title += ' revised'; store.rename(record.id, record.revision, record.title); record.revision++;
        times.push(performance.now() - before);
      }
    } finally { store.close(); }
    service = await WorkspaceService.open(root);
    const invoke = (req: WorkspaceRequest) => service.handle(true, entryURL, req.method, req.args);
    const accepted = async (req: WorkspaceRequest) => {
      const result = await invoke(req); if (!result.ok) throw new Error(result.code); return result.data;
    };
    const first = records[0]!;
    const writers = await Promise.all(['Synthetic winner A', 'Synthetic winner B'].map(title =>
      invoke({ method: 'renamePage', args: [{ profile: 'primary', id: first.id, title, revision: first.revision }] })));
    const winner = writers.findIndex(reply => reply.ok);
    expect(writers.filter(reply => reply.ok)).toHaveLength(1);
    expect(writers.find(reply => !reply.ok)).toMatchObject({ code: 'STALE' });
    first.title = winner === 0 ? 'Synthetic winner A' : 'Synthetic winner B'; first.revision++;
    let profile = 'primary';
    for (let cycle = 0; cycle < 10; cycle++) {
      const before = await accepted({ method: 'createBackup', args: [profile] });
      const copy = await accepted({ method: 'restoreBackup', args: [profile, before.backups.at(-1)!.id] });
      expect(copy.profile).not.toBe(profile);
      expect(copy.pages.map(({ id, title, revision }) => ({ id, title, revision }))).toEqual(records);
      profile = copy.profile;
    }
    times.sort((a, b) => a - b);
    console.log('R03_STORAGE_STRESS ' + JSON.stringify({
pages: 1000, edits: 500, concurrentWinners: 1, staleWriters: 1,
      restores: 10, lostAcknowledgedWrites: 0, integrityFailures: 0, elapsedMs: Math.round(performance.now() - start),
      editP50Ms: times[249], editP95Ms: times[474], peakRSSKiB: process.resourceUsage().maxRSS
}));
  } finally { await service.close(); run.remove(); }
}, 120000);

