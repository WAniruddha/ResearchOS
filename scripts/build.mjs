import { currentBuild } from './build-identity.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { build } from 'vite';

const stamp = 'dist/main/build.json';
rmSync(stamp, { force: true });
const identity = currentBuild();
const require = createRequire(import.meta.url);
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.desktop.json'], { stdio: 'inherit' });

// A sandboxed preload may require Electron but cannot load neighbouring JS files.
await build({
  configFile: false,
  build: {
    ssr: 'src/preload/index.ts', outDir: 'dist/preload', emptyOutDir: true,
    rolldownOptions: { external: ['electron'], output: { format: 'cjs', entryFileNames: 'index.cjs' } },
  },
  ssr: { noExternal: ['zod'] },
});
await build({
  configFile: false, root: 'src/renderer', base: './',
  build: {
    outDir: '../../dist/renderer', emptyOutDir: true, modulePreload: false, cssCodeSplit: false, assetsInlineLimit: 0,
    rolldownOptions: { output: { entryFileNames: 'app.js', chunkFileNames: '[name].js',
      assetFileNames: asset => asset.names.some(name => name.startsWith('KaTeX_')) ? 'fonts/[name][extname]' : 'app[extname]' } },
  },
});

if (identity.revision !== currentBuild().revision) throw new Error('Candidate changed during the build.');
writeFileSync(stamp, JSON.stringify(identity) + '\n');
