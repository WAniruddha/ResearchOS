import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createSyntheticProfile, systemTempDirectory } = require('../dist/main/profile.js');
const run = createSyntheticProfile(systemTempDirectory(), [process.cwd()]);
// Chromium can flush its preferences after Electron's quit event, especially on Windows.
// Keep ownership of the outer temp directory until the OS process has closed.
try {
  const child = spawn(require('electron'), ['.'], {
    stdio: 'inherit', env: { ...process.env, RESEARCHOS_REVIEW_PARENT: run.directory, RESEARCHOS_STORAGE_SCOPE: 'desktop', RESEARCHOS_EDITOR_DEMO: '1', RESEARCHOS_KNOWLEDGE_DEMO: '1', TMP: run.directory, TEMP: run.directory, TMPDIR: run.directory },
  });
  const stop = () => child.kill('SIGTERM');
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.exitCode = await new Promise((done, fail) => {
    child.once('error', fail);
    child.once('close', code => done(code ?? 1));
  });
} finally { run.remove(); }
