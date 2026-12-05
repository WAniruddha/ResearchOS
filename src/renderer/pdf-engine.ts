import { getDocument, PDFWorker } from 'pdfjs-dist';

export function openPdf(data:Uint8Array) {
  const base='researchos://desktop/';
  const port=new Worker(base+'pdf.worker.mjs',{type:'module'});
  const worker=PDFWorker.create({port});
  const task=getDocument({data,worker,enableXfa:false,stopAtErrors:true,disableRange:true,disableStream:true,disableAutoFetch:true,
    disableFontFace:true,useSystemFonts:false,useWasm:false,useWorkerFetch:true,verbosity:0,
    cMapUrl:base+'pdf-assets/cmaps/',cMapPacked:true,standardFontDataUrl:base+'pdf-assets/standard_fonts/',wasmUrl:base+'pdf-assets/wasm/',
    maxImageSize:16_777_216,canvasMaxAreaInBytes:32*1024*1024});
  return {task,close:async()=>{try {await task.destroy();} finally {worker.destroy();port.terminate();}}};
}
