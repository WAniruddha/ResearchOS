import { app, BrowserWindow, ipcMain, Menu, protocol, session, type Session } from 'electron';
import { knowledgeRequests, type KnowledgeMethod } from '../contracts/knowledge';
import { knowledgeCall } from './knowledge-jobs';
import { AnnotationJobs } from './annotation-jobs';
import { annotationRequests, type AnnotationMethod } from '../contracts/annotations';
import { randomUUID } from 'node:crypto';
import { editorRequests, flushedChannel, flushChannel, type EditorMethod } from '../contracts/editor';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildSchema, infoChannel, inspectSampleChannel, requestSampleChannel } from '../contracts/desktop';
import { workspaceMethods } from '../contracts/pages';
import { WorkspaceService } from './workspace-service';
import { workspaceDirectory } from './storage-paths';
import { syntheticProfile } from '../domain/workspace';
import { runFtsProbe } from '../infra/sqlite/probe';
import { bundledAsset, desktopRequest, entryURL, registerPdfAssets } from './policy';
import { maintenanceAction, updateShortcut } from './maintenance';
import { createDesktopProfile, systemTempDirectory } from './profile';
import { PdfJobs } from './pdf-jobs';
import { methods as libraryMethods } from '../contracts/library';
import { seedKnowledgeReview } from './knowledge-review';
import { seedLibraryReview } from './pdf-review';
import { SampleAccess, seedPublicSample } from './samples';

const contentPolicy = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src researchos://desktop/pdf-assets/; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
protocol.registerSchemesAsPrivileged([{ scheme: 'researchos', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

function restrictSession(target: Session) {
  target.setPermissionCheckHandler(() => false);
  target.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  target.setDevicePermissionHandler(() => false);
  target.setDisplayMediaRequestHandler((_request, callback) => callback({}));
  target.on('will-download', event => event.preventDefault());
  target.webRequest.onBeforeRequest((request, respond) => {
    respond({ cancel: !bundledAsset(request.method, request.url) });
  });
}

async function start() {
  const protectedRoots = [join(app.getPath('appData'), app.getName()), app.getAppPath()];
  if (process.platform === 'win32') protectedRoots.push(join(dirname(systemTempDirectory()), 'ResearchOS'));
  const reviewParent = process.env.RESEARCHOS_REVIEW_PARENT;
  const profile = createDesktopProfile(reviewParent, protectedRoots);
  // A supervisor owns the entire temp tree until Chromium has released its files.
  if (reviewParent === undefined) app.once('quit', () => {
    try { profile.remove(); } catch { console.error('R01_PROFILE_CLEANUP_FAILED'); }
  });
  app.setPath('userData', profile.directory);
  app.setPath('temp', profile.directory);
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = profile.directory;
  app.setPath('sessionData', profile.session);
  app.setPath('crashDumps', profile.crashes);
  app.setAppLogsPath(profile.logs);

  seedPublicSample(profile.samples);
  const samples = new SampleAccess(profile.samples);
  const build = buildSchema.parse(JSON.parse(readFileSync(join(__dirname, 'build.json'), 'utf8')));

  registerPdfAssets(JSON.parse(readFileSync(join(__dirname,'pdf-assets.json'),'utf8')));
  const native = runFtsProbe(profile.directory);
  console.log('R01_NATIVE ' + JSON.stringify({ ...native, electron: process.versions.electron, node: process.versions.node }));

  const demo = !!reviewParent && process.env.RESEARCHOS_EDITOR_DEMO === '1';
  const storage = await WorkspaceService.open(workspaceDirectory(reviewParent, process.env.RESEARCHOS_STORAGE_SCOPE,
    (app.isPackaged ? 'installed' : app.getAppPath()) + (demo ? ':r07-demo' : '')), demo);
  const info = { ...build, profile: syntheticProfile, ...(demo ? { reviewPage: storage.reviewPage() } : {}) };
  app.once('will-quit', event => {
    event.preventDefault();
    void storage.close().finally(() => app.quit());
  });
  app.on('session-created', restrictSession);
  await app.whenReady();
  Menu.setApplicationMenu(null);
  const isolated = session.fromPartition('r02-synthetic', { cache: false });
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
  const samplesDirectory = demo ? seedLibraryReview(profile.samples) : profile.samples;
  if (demo && process.env.RESEARCHOS_KNOWLEDGE_DEMO === '1') {
    const review=storage.reviewLibrary();
    if (review) await seedKnowledgeReview(review.db,review.library,samplesDirectory,isolated);
  }
  const jobs=new PdfJobs(win,storage,samplesDirectory);
  const annotations=new AnnotationJobs(win,storage);
  const contents = win.webContents;
  for (const method of Object.keys(knowledgeRequests) as KnowledgeMethod[]) {
    contents.ipc.handle('researchos:knowledge:'+method,(event,...args:unknown[]) =>
      knowledgeCall(storage,event.sender===contents && event.senderFrame===contents.mainFrame,event.senderFrame?.url,method,args));
  }
  for (const method of Object.keys(annotationRequests) as AnnotationMethod[]) {
    contents.ipc.handle('researchos:annotations:'+method,(event,...args:unknown[])=>
      annotations.handle(event.sender===contents && event.senderFrame===contents.mainFrame,event.senderFrame?.url,method,args));
  }
  app.on('before-quit', () => { jobs.cancelActive(); annotations.revoke(); });
  contents.on('did-start-navigation', event => { if (event.isMainFrame) { jobs.revoke(); annotations.revoke(); } });
  contents.once('destroyed',()=>{jobs.revoke(); annotations.revoke();});
  for (const method of libraryMethods) {
    contents.ipc.handle('researchos:library:'+method,(event,...args:unknown[])=>jobs.handle(event.sender===contents && event.senderFrame===contents.mainFrame,event.senderFrame?.url,method,args));
  }
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-frame-navigate', event => event.preventDefault());
  contents.on('will-redirect', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.on('did-start-navigation', () => samples.revoke());
  contents.once('destroyed', () => samples.revoke());
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit') { console.error('R01_RENDERER_LOST'); app.exit(1); }
  });
  for (const channel of [infoChannel, requestSampleChannel, inspectSampleChannel]) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const frame = event.senderFrame;
      return desktopRequest(!contents.isDestroyed() && event.sender === contents && frame === contents.mainFrame,
        frame?.url, channel, args, info, samples);
    });
  }
  for (const method of workspaceMethods) {
    ipcMain.handle('researchos:workspace:' + method, (event, ...args: unknown[]) => {
      const frame = event.senderFrame;
      return storage.handle(!contents.isDestroyed() && event.sender === contents && frame === contents.mainFrame,
        frame?.url, method, args);
    });
  }
  for (const method of Object.keys(editorRequests) as EditorMethod[]) {
    ipcMain.handle('researchos:editor:' + method, (event, ...args: unknown[]) => {
      const frame = event.senderFrame;
      const reply = storage.handleEditor(!contents.isDestroyed() && event.sender === contents && frame === contents.mainFrame,
        frame?.url, method, args);
      if (method === 'appZoom' && 'data' in reply && 'percent' in reply.data) contents.setZoomFactor(reply.data.percent / 100);
      return reply;
    });
  }
  let mayClose = false;
  let pendingClose: string | undefined;
  let timeout: ReturnType<typeof setTimeout>;
  function cancelClose() {
    pendingClose = undefined;
    if (!win.isDestroyed()) win.setEnabled(true);
  }
  win.on('close', event => {
    if (mayClose || contents.isDestroyed() || contents.isCrashed()) return;
    event.preventDefault();
    if (pendingClose) return;
    pendingClose = randomUUID();
    win.setEnabled(false);
    contents.send(flushChannel, pendingClose);
    timeout = setTimeout(cancelClose, 8000);
  });
  ipcMain.on(flushedChannel, (event, token: unknown, saved: unknown) => {
    if (!pendingClose || token !== pendingClose || event.sender !== contents || event.senderFrame !== contents.mainFrame ||
      event.senderFrame?.url !== entryURL || typeof saved !== 'boolean') return;
    clearTimeout(timeout);
    cancelClose();
    if (saved) { mayClose = true; jobs.revoke(); win.close(); }
  });
  await win.loadURL(entryURL);
  contents.setZoomFactor(storage.appZoomPercent() / 100);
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
