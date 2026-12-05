import { currentBuild } from './build-identity.mjs';
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
  configFile:false,build:{ssr:'src/preload/parser.ts',outDir:'dist/preload',emptyOutDir:false,
    rolldownOptions:{external:['electron'],output:{format:'cjs',entryFileNames:'parser.cjs'}}}
});
const pdfExternal={external:['pdfjs-dist'],output:{paths:{'pdfjs-dist':'./pdf.mjs'}}};
await build({
  configFile: false, root: 'src/renderer', base: './',
  build: {
    outDir: '../../dist/renderer', emptyOutDir: true, modulePreload: false, cssCodeSplit: false, assetsInlineLimit: 0,
    rolldownOptions: { ...pdfExternal, output: { ...pdfExternal.output, entryFileNames: 'app.js', chunkFileNames: '[name].js',
      assetFileNames: asset => asset.names.some(name => name.startsWith('KaTeX_')) ? 'fonts/[name][extname]' : 'app[extname]' } },
  },
});

await build({configFile:false,build:{lib:{entry:'src/renderer/parser.ts',formats:['es'],fileName:()=> 'parser.js'},
  outDir:'dist/renderer',emptyOutDir:false,rolldownOptions:pdfExternal}});
const pdfPackage='node_modules/pdfjs-dist/',renderer='dist/renderer/';
copyFileSync('src/renderer/parser.html',renderer+'parser.html');
for (const name of ['pdf','pdf.worker']) copyFileSync(pdfPackage+'build/'+name+'.min.mjs',renderer+name+'.mjs');
mkdirSync(renderer+'pdf-assets',{recursive:true});
copyFileSync(pdfPackage+'LICENSE',renderer+'pdf-assets/LICENSE');
const resources=[];
for (const sub of ['cmaps','standard_fonts','wasm']) {
  mkdirSync(renderer+'pdf-assets/'+sub,{recursive:true});
  for (const file of readdirSync(pdfPackage+sub)) {
    const licensed=file.startsWith('LICENSE');
    if (!(licensed || /\.(bcmap|pfb|ttf)$/.test(file) || ['openjpeg_nowasm_fallback.js','jbig2_nowasm_fallback.js'].includes(file))) continue;
    const name='pdf-assets/'+sub+'/'+file;
    copyFileSync(pdfPackage+sub+'/'+file,renderer+name);
    if (!licensed) resources.push(name);
  }
}
writeFileSync('dist/main/pdf-assets.json',JSON.stringify(resources));
if (identity.revision !== currentBuild().revision) throw new Error('Candidate changed during the build.');
writeFileSync(stamp, JSON.stringify(identity) + '\n');
