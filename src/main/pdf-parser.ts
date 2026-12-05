import { BrowserWindow, type IpcMainInvokeEvent, type Session } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PdfFault, pdfLimits } from '../domain/library';
import { aborted } from './pdf-files';
import { entryURL } from './policy';
import { regularFile } from './storage-paths';

export async function extractPdf(session:Session,path:string,signal:AbortSignal,progress:(page:number,total:number)=>void):Promise<string[]> {
  aborted(signal);
  const parser=new BrowserWindow({show:false,webPreferences:{session,sandbox:true,contextIsolation:true,nodeIntegration:false,
    webSecurity:true,webviewTag:false,spellcheck:false,backgroundThrottling:false,preload:join(__dirname,'../preload/parser.cjs')}});
  const contents=parser.webContents, url=entryURL+'parser.html';
  contents.setWindowOpenHandler(()=>({action:'deny'}));
  contents.on('will-navigate',event=>event.preventDefault());
  contents.on('will-frame-navigate',event=>event.preventDefault());
  contents.on('will-redirect',event=>event.preventDefault());
  contents.on('will-attach-webview',event=>event.preventDefault());
  const trusted=(e:IpcMainInvokeEvent)=>e.sender===contents && e.senderFrame===contents.mainFrame && e.senderFrame?.url===url;
  let cancel:()=>void=()=>{};
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    return await new Promise<string[]>((resolve,reject)=>{
      const fail=(code:'LIMIT'|'INVALID'|'CANCELLED')=>reject(new PdfFault(code));
      cancel=()=>fail('CANCELLED');
      signal.addEventListener('abort',cancel,{once:true});
      timer=setTimeout(()=>fail('LIMIT'),90_000);
      contents.once('render-process-gone',()=>fail('INVALID'));
      contents.once('destroyed',()=>fail('INVALID'));
      let read=false,total=0,chars=0;
      const pages:string[]=[];
      contents.ipc.handle('pdf:input',async(event,...args)=>{
        if (!trusted(event) || args.length || read || regularFile(path,true)!.size>pdfLimits.bytes) {fail('INVALID');return;}
        read=true;return new Uint8Array(await readFile(path));
      });
      contents.ipc.handle('pdf:page',(event,index,count,body)=>{
        if (!trusted(event) || !read || !Number.isInteger(count) || count<1 || count>pdfLimits.pages ||
          index!==pages.length || index>=count || (total && total!==count) || typeof body!=='string' ||
          body.length>pdfLimits.pageText || chars+body.length>pdfLimits.text) {fail('LIMIT');return false;}
        total=count;chars+=body.length;pages.push(body);progress(pages.length,total);return true;
      });
      contents.ipc.handle('pdf:end',(event,outcome)=>{
        if (!trusted(event) || outcome!=='OK' || !total || pages.length!==total) fail(outcome==='LIMIT'?'LIMIT':'INVALID');
        else resolve(pages);
      });
      void parser.loadURL(url).catch(()=>fail('INVALID'));
    });
  } finally {clearTimeout(timer);signal.removeEventListener('abort',cancel);if (!parser.isDestroyed()) parser.destroy();}
}
