import { openPdf } from './pdf-engine';
import { pdfLimits } from '../domain/library';

declare const pdfInput:{read():Promise<Uint8Array>;page(index:number,count:number,text:string):Promise<boolean>;end(outcome:string):Promise<void>};
async function extract() {
  let pdf:ReturnType<typeof openPdf>|undefined;
  let outcome='INVALID';
  try {
    pdf=openPdf(await pdfInput.read());
    const doc=await pdf.task.promise;
    if (doc.numPages>pdfLimits.pages) {outcome='LIMIT';return;}
    let used=0;
    for (let i=0;i<doc.numPages;i++) {
      const page=await doc.getPage(i+1), stream=page.streamTextContent().getReader();
      const items:string[]=[];let length=0;
      for (;;) {
        const {value,done}=await stream.read();if (done) break;
        for (const item of value.items) if ('str' in item && item.str) {
          length+=item.str.length+1;
          if (length>pdfLimits.pageText || used+length>pdfLimits.text) {outcome='LIMIT';return;}
          items.push(item.str);
        }
      }
      used+=length;
      if (!await pdfInput.page(i,doc.numPages,items.join(' ').replace(/\s+/gu,' ').trim())) return;
      page.cleanup();
    }
    outcome='OK';
  } finally {try {await pdf?.close();} finally {await pdfInput.end(outcome);}}
}
void extract().catch(()=>{});
