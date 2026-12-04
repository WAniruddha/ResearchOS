import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PageStore } from '../../src/infra/sqlite/pages';
import { createDesktopProfile } from '../../src/main/profile';

it('preserves a committed rename and its identity across actual database connections', () => {
  const run = createDesktopProfile(undefined, [process.cwd()]);
  const file = join(run.directory, 'workspace.sqlite');
  const id = randomUUID();
  try {
    const first = new PageStore(file);
    try {
      first.create(id, 'Synthetic orbit', null);
      first.rename(id, 1, 'Synthetic orbit revised');
    } finally { first.close(); }
    const second = new PageStore(file, true);
    try { expect(second.list()).toEqual([{ id, title: 'Synthetic orbit revised', parent: null, revision: 2, sortKey: 0 }]); }
    finally { second.close(); }
  } finally { run.remove(); }
});

