import { performance } from 'node:perf_hooks';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { createDesktopProfile } from '../../src/main/profile';
const id = (n: number) => '00000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
const percent = (sample: number[], q: number) => [...sample].sort((a, b) => a - b)[Math.ceil(q * sample.length) - 1]!;
it('searches 1,000 pages and 10,000 blocks through 100 rapid acknowledged edit/search cycles', () => {
  for (let run = 1; run <= 3; run++) {
    const fixture = createDesktopProfile(undefined, [process.cwd()]);
    const dbDir = fixture.directory;
    const file = join(dbDir, 'stress.sqlite');
    const store = new PageStore(file);
    const diskBytes = () => readdirSync(dbDir, { withFileTypes: true }).filter(e => e.isFile()).reduce((sum, e) => sum + statSync(join(dbDir, e.name)).size, 0);
    const before = diskBytes(), start = performance.now(), cpu = process.cpuUsage();
    const timings: number[] = [], edits: number[] = [];
    let rss = process.memoryUsage.rss();
    try {
      store.db.transaction(() => {
        for (let p = 0; p < 1000; p++) {
          const page = id(p + 101);
          store.create(page, 'Notebook ' + p, null);
          store.saveDocument(page, 1, Array.from({ length: 10 }, (_, b) => ({
            id: id(10000 + p * 10 + b), kind: 'paragraph', runs: [{ text: 'Synthetic reading ' + p + ' band ' + b }],
          })));
        }
      }).immediate();
      const page = id(101);
      for (let i = 0; i < 100; i++) {
        const doc = store.readDocument(page);
        const value = 'cycle' + String(i).padStart(3, '0');
        doc.blocks[0] = { id: id(10000), kind: 'paragraph', runs: [{ text: value }] };
        const begin = performance.now();
        expect(store.saveDocument(page, doc.revision, doc.blocks)).toBe(doc.revision + 1);
        edits.push(performance.now() - begin);
        const find = performance.now();
        const hits = store.search(value);
        timings.push(performance.now() - find);
        expect(hits.map(hit => hit.id)).toEqual([page]);
        if (i) expect(store.search('cycle' + String(i - 1).padStart(3, '0'))).toEqual([]);
        rss = Math.max(rss, process.memoryUsage.rss());
      }
      expect(store.db.prepare('SELECT count(*) FROM blocks').pluck().get()).toBe(10000);
      expect(store.db.pragma('integrity_check', { simple: true })).toBe('ok');
      expect(store.db.pragma('foreign_key_check')).toEqual([]);
      expect(percent(timings, .95)).toBeLessThanOrEqual(1000);
      const usage = process.cpuUsage(cpu);
      console.log('R04_EDITOR_STRESS ' + JSON.stringify({
        seed: 101, run, pages: 1000, blocks: 10000, cycles: 100,
        searchP50Ms: percent(timings, .5), searchP95Ms: percent(timings, .95), editP95Ms: percent(edits, .95),
        elapsedMs: performance.now() - start, peakSampledRSS: rss, cpuMs: (usage.user + usage.system) / 1000, beforeBytes: before, afterBytes: diskBytes()
      }));
    } finally { store.close(); fixture.remove(); }
  }
}, 90_000);
