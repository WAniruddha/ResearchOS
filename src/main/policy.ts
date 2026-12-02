import { infoArgs, type DesktopInfo, type InfoReply } from '../contracts/desktop';

export const entryURL = 'researchos://desktop/';
const assets = new Map([
  [entryURL, { name: 'index.html', type: 'text/html; charset=utf-8' }],
  [entryURL + 'app.js', { name: 'app.js', type: 'text/javascript; charset=utf-8' }],
  [entryURL + 'app.css', { name: 'app.css', type: 'text/css; charset=utf-8' }],
]);

export function bundledAsset(method: string, url: string) {
  return method === 'GET' ? assets.get(url) : undefined;
}

export function desktopInfo(trustedFrame: boolean, url: string | undefined, args: unknown[], info: DesktopInfo): InfoReply {
  if (!trustedFrame || url !== entryURL || !infoArgs.safeParse(args).success) {
    return { ok: false, code: 'DENIED' };
  }
  return { ok: true, data: info };
}
