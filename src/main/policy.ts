import { denied, infoChannel, inspectSampleChannel, parseDesktopRequest, requestSampleChannel, type DesktopInfo } from '../contracts/desktop';
import type { SampleAccess } from './samples';

export const entryURL = 'researchos://desktop/';
const assets = new Map([
  [entryURL, { name: 'index.html', type: 'text/html; charset=utf-8' }],
  [entryURL + 'app.js', { name: 'app.js', type: 'text/javascript; charset=utf-8' }],
  [entryURL + 'DocumentEditor.js', { name: 'DocumentEditor.js', type: 'text/javascript; charset=utf-8' }],
  [entryURL + 'app.css', { name: 'app.css', type: 'text/css; charset=utf-8' }],
]);

for (const name of ['pdf.mjs','pdf.worker.mjs','parser.js','PdfReader.js','KnowledgeDiagram.js']) {
  assets.set(entryURL+name,{name,type:'text/javascript; charset=utf-8'});
}
assets.set(entryURL+'parser.html',{name:'parser.html',type:'text/html; charset=utf-8'});
export function registerPdfAssets(names:string[]) {
  for (const name of names) {
    if (!/^pdf-assets\/(?:cmaps|standard_fonts|wasm)\/[A-Za-z0-9_-]+\.(?:bcmap|pfb|ttf|js)$/.test(name)) throw new Error('Invalid built-in PDF asset.');
    assets.set(entryURL+name,{name,type:name.endsWith('.js')?'text/javascript':'application/octet-stream'});
  }
}
// Only the faces shipped by the pinned KaTeX stylesheet can be loaded through the local protocol.
const mathFaces = [
  'AMS-Regular', 'Caligraphic-Bold', 'Caligraphic-Regular', 'Fraktur-Bold', 'Fraktur-Regular',
  'Main-Bold', 'Main-BoldItalic', 'Main-Italic', 'Main-Regular', 'Math-BoldItalic', 'Math-Italic',
  'SansSerif-Bold', 'SansSerif-Italic', 'SansSerif-Regular', 'Script-Regular',
  'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'Typewriter-Regular',
];
for (const face of mathFaces) {
  for (const extension of ['woff2', 'woff', 'ttf']) {
    const name = 'fonts/KaTeX_' + face + '.' + extension;
    assets.set(entryURL + name, { name, type: 'font/' + extension });
  }
}

export function bundledAsset(method: string, url: string) {
  return method === 'GET' ? assets.get(url) : undefined;
}

export function desktopRequest(trustedFrame: boolean, url: string | undefined, channel: string, args: unknown[],
  info: DesktopInfo, samples: SampleAccess) {
  if (!trustedFrame || url !== entryURL) return denied;
  const request = parseDesktopRequest(channel, args);
  switch (request?.channel) {
    case infoChannel: return { ok: true, data: info } as const;
    case requestSampleChannel: return samples.request(request.name);
    case inspectSampleChannel: return samples.inspect(request.handle);
    default: return denied;
  }
}
