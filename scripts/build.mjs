import { currentBuild } from './build-identity.mjs';
import { writeFileSync } from 'node:fs';
import { build } from 'vite';

writeFileSync('dist/main/build.json', JSON.stringify(currentBuild()) + '\n');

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
    outDir: '../../dist/renderer', emptyOutDir: true, modulePreload: false,
    rolldownOptions: { output: { entryFileNames: 'app.js', assetFileNames: 'app[extname]' } },
  },
});
