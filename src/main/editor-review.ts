import { randomUUID } from 'node:crypto';
import type { PageStore } from '../infra/sqlite/pages';

export function seedEditorReview(store: PageStore) {
  const notebook = '28418642-0031-44f3-9a50-54103a2421b7';
  const calibration = '75beafbe-e63f-453b-a2b5-243f7cd8c461';
  store.db.transaction(() => {
    if (store.db.prepare('SELECT 1 FROM pages LIMIT 1').get()) return;
    store.create(notebook, 'Field notebook', null);
    store.create(calibration, 'Calibration notes', notebook);
    store.saveDocument(notebook, 1, [
      { id: randomUUID(), kind: 'heading', level: 2, runs: [{ text: 'Quartz observations' }] },
      { id: randomUUID(), kind: 'paragraph', runs: [{ text: 'The synthetic sample was measured at three angles. See ' }, { page: calibration }, { text: ' for the reference reading.' }] },
      { id: randomUUID(), kind: 'task', state: 'todo', runs: [{ text: 'Repeat the reference reading' }] },
    ]);
    store.saveDocument(calibration, 1, [
      { id: randomUUID(), kind: 'paragraph', runs: [{ text: 'Reference angle: 30 degrees. Fixture series Q101.' }] },
    ]);
  }).immediate();
  return store.list().find(page => page.id === notebook)?.id ?? store.list()[0]?.id;
}
