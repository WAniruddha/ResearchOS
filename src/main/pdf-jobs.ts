import type { BrowserWindow } from 'electron';
import { dialog } from 'electron';
import type { ImportProgress, LibraryMethod } from '../contracts/library';
import { libraryRequest, pdfFailure } from '../contracts/library';
import { PdfFault } from '../domain/library';
import { entryURL } from './policy';
import { aborted } from './pdf-files';
import { extractPdf } from './pdf-parser';
import type { WorkspaceService } from './workspace-service';

export class PdfJobs {
  private current?: {id:string;profile:string;abort:AbortController;progress:ImportProgress;result:Promise<unknown>};
  constructor(private readonly win:BrowserWindow,private readonly storage:WorkspaceService,private readonly samples:string) {}
  revoke() {this.current?.abort.abort();delete this.current;}
  async handle(trusted:boolean,url:string|undefined,method:LibraryMethod,args:unknown[]) {
    if (!trusted || url!==entryURL || args.length!==1) return pdfFailure('DENIED');
    const input=libraryRequest.safeParse({method,data:args[0]});
    if (!input.success) return pdfFailure('DENIED');
    try {
      const request=input.data,store=this.storage.libraryStore(request.data.profile);
      if (request.method==='importPdf' || request.method==='cancel' || request.method==='progress') {
        const data=request.data;
        const same=this.current?.id===data.operation && this.current?.profile===data.profile;
        if (method==='progress' && same) return {ok:true,data:this.current!.progress};
        if (method==='cancel' && same) {this.current!.abort.abort();return {ok:true,data:true};}
        if (method!=='importPdf') return pdfFailure('STALE');
        if (same) return await this.current!.result;
        if (this.current && this.current.progress.phase!=='complete') return pdfFailure('BUSY');
        const abort=new AbortController();
        const job={id:data.operation,profile:data.profile,abort,progress:{phase:'choosing',done:0,total:0} as ImportProgress,result:Promise.resolve(undefined) as Promise<unknown>};
        this.current=job;
        job.result=this.storage.importPdf(async ()=>{
          const choice=await dialog.showOpenDialog(this.win,{title:'Import PDF',defaultPath:this.samples,
            filters:[{name:'PDF documents',extensions:['pdf']}],properties:['openFile','dontAddToRecent']});
          aborted(abort.signal);
          if (choice.canceled || choice.filePaths.length!==1) throw new PdfFault('CANCELLED');
          const result=await store.import(choice.filePaths[0]!,abort.signal,
            (file,signal,tick)=>extractPdf(this.win.webContents.session,file,signal,tick),p=>{job.progress=p;});
          return {ok:true,data:result};
        }).finally(()=>{job.progress={phase:'complete',done:1,total:1};});
        return await job.result;
      }
      if (request.method==='update') return {ok:true,data:store.update(request.data.id,request.data.revision,request.data.metadata)};
      if (request.method==='archive') return {ok:true,data:store.archive(request.data.id,request.data.revision)};
      if (request.method==='search') return {ok:true,data:store.search(request.data.query)};
      if (request.method==='read') return {ok:true,data:store.read(request.data.version,request.data.offset)};
      return {ok:true,data:store.list()};
    } catch(e) {return pdfFailure(e instanceof PdfFault ? e.code : 'UNAVAILABLE');}
  }
}
