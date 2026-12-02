import { app, BrowserWindow, ipcMain, Menu, protocol, session } from 'electron';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSchema, infoChannel } from '../contracts/desktop';
import { syntheticProfile } from '../domain/workspace';
import { runFtsProbe } from '../infra/sqlite/probe';
import { bundledAsset, desktopInfo, entryURL } from './policy';
import { maintenanceAction, updateShortcut } from './maintenance';
import { createSyntheticProfile } from './profile';

const contentPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
protocol.registerSchemesAsPrivileged([{ scheme: 'researchos', privileges: { standard: true, secure: true } }]);

async function start() {
  const profile = createSyntheticProfile(tmpdir(), [app.getPath('userData'), app.getAppPath()]);
  app.once('quit', () => {
    try { profile.remove(); } catch { console.error('R01_PROFILE_CLEANUP_FAILED'); }
  });
  app.setPath('userData', profile.directory);
  app.setPath('sessionData', profile.session);
  app.setPath('crashDumps', profile.crashes);
  app.setAppLogsPath(profile.logs);

  const build = buildSchema.parse(JSON.parse(readFileSync(join(__dirname, 'build.json'), 'utf8')));
  const info = { ...build, profile: syntheticProfile };
  const native = runFtsProbe(profile.directory);
  console.log('R01_NATIVE ' + JSON.stringify({ ...native, electron: process.versions.electron, node: process.versions.node }));

  await app.whenReady();
  Menu.setApplicationMenu(null);
  const isolated = session.fromPartition('r01-synthetic', { cache: false });
  isolated.setPermissionCheckHandler(() => false);
  isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  isolated.on('will-download', event => event.preventDefault());
  isolated.webRequest.onBeforeRequest((request, respond) => {
    respond({ cancel: !bundledAsset(request.method, request.url) });
  });
  isolated.protocol.handle('researchos', async request => {
    const asset = bundledAsset(request.method, request.url);
    if (!asset) return new Response(null, { status: 403 });
    const body = await readFile(join(__dirname, '../renderer', asset.name));
    return new Response(new Uint8Array(body), { headers: {
      'Content-Type': asset.type,
      'Content-Security-Policy': contentPolicy,
      'X-Content-Type-Options': 'nosniff',
    } });
  });

  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 620, minHeight: 480,
    useContentSize: true, show: false, backgroundColor: '#faf9f5', title: 'ResearchOS',
    webPreferences: {
      session: isolated, preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
      webviewTag: false, spellcheck: false,
    },
  });
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-redirect', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') { console.error('R01_RENDERER_LOST'); app.exit(1); }
  });
  ipcMain.handle(infoChannel, (event, ...args: unknown[]) => desktopInfo(
    event.sender === contents && event.senderFrame === contents.mainFrame,
    event.senderFrame?.url, args, info,
  ));
  await win.loadURL(entryURL);
  win.show();
  console.log('R01_WINDOW_READY ' + JSON.stringify({ ...info, pid: process.pid }));
}

app.on('window-all-closed', () => app.quit());
process.on('SIGTERM', () => app.quit());
process.on('SIGINT', () => app.quit());
const maintenance = maintenanceAction(process.platform, app.isPackaged, process.argv[1]);
if (maintenance === 'exit') app.exit(0);
else if (maintenance) {
  void updateShortcut(maintenance, process.execPath).then(() => app.exit(0), () => app.exit(1));
} else {
  start().catch(() => {
    console.error('R01_START_FAILED');
    app.exit(1);
  });
}
