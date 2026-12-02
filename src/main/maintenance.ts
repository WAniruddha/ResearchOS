import { spawn } from 'node:child_process';
import { basename, dirname, resolve } from 'node:path';

export function maintenanceAction(platform: string, packaged: boolean, flag: string | undefined) {
  if (platform !== 'win32' || !packaged) return null;
  switch (flag) {
    case '--squirrel-install':
    case '--squirrel-updated': return '--createShortcut';
    case '--squirrel-uninstall': return '--removeShortcut';
    case '--squirrel-obsolete': return 'exit';
    default: return null;
  }
}

export async function updateShortcut(action: '--createShortcut' | '--removeShortcut', executable: string) {
  const updater = resolve(dirname(executable), '..', 'Update.exe');
  await new Promise<void>((done, fail) => {
    const child = spawn(updater, [action, basename(executable)], {
      stdio: 'ignore', windowsHide: true, timeout: 10_000,
    });
    child.once('error', fail);
    child.once('exit', code => code === 0 ? done() : fail(new Error('Shortcut maintenance failed.')));
  });
}
