import { expect, it } from 'vitest';
import { maintenanceAction } from '../../src/main/maintenance';

it('recognizes only Squirrel maintenance callbacks from a Windows package', () => {
  expect(maintenanceAction('win32', true, '--squirrel-install')).toBe('--createShortcut');
  expect(maintenanceAction('win32', true, '--squirrel-updated')).toBe('--createShortcut');
  expect(maintenanceAction('win32', true, '--squirrel-uninstall')).toBe('--removeShortcut');
  expect(maintenanceAction('win32', true, '--squirrel-obsolete')).toBe('exit');
  for (const flag of [undefined, '--squirrel-firstrun', '--other']) {
    expect(maintenanceAction('win32', true, flag)).toBeNull();
  }
  expect(maintenanceAction('linux', true, '--squirrel-install')).toBeNull();
  expect(maintenanceAction('win32', false, '--squirrel-install')).toBeNull();
});
