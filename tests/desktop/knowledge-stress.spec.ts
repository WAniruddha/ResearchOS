import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { createDesktopProfile } from '../../src/main/profile';
import { privateDirectory } from '../../src/main/storage-paths';
import { WorkspaceService } from '../../src/main/workspace-service';
import { LibraryStore } from '../../src/main/library-store';
import { PageStore } from '../../src/infra/sqlite/pages';
import { knowledgeLimits } from '../../src/domain/knowledge';
import { launch } from './launch';

test('@stress bounds a 1000-node, 5000-edge workspace to indexed one-hop pages and measures three rendered layouts',async()=>{
  test.setTimeout(120000);
  const run=createDesktopProfile(undefined,[process.cwd()]);
  try {
    const root=privateDirectory(join(run.directory,'workspace'),true), service=await WorkspaceService.open(root);await service.close();
    const primary=join(root,'profiles','primary'),file=join(primary,'workspace.sqlite');
    const pages=new PageStore(file,true),store=new LibraryStore(pages.db,primary).knowledge;
    const ids=Array.from({length:1000},()=>randomUUID()),before=statSync(file).size,seedStart=performance.now();
    const timing:number[]=[],cpuStart=process.cpuUsage();
    let seeded=0;
    try {
      pages.db.transaction(()=>{
        ids.forEach((id,i)=>store.saveConcept({id,revision:0,title:'Concept '+String(i).padStart(4,'0'),topic:i%2?'Marsh':'Lake',interpretation:'Field observation '+i,evidence:null}));
        const add=(a:number,b:number)=>{
          store.addEdge({id:randomUUID(),from:ids[a]!,to:ids[b]!,relation:'supports',reason:'Seeded comparison',status:'accepted',evidence:null});
          seeded++;
        };
        for(let i=1;i<ids.length;i++) add(0,i);
        for(let distance=1;seeded<5000;distance++) for(let i=1;i<ids.length && seeded<5000;i++) add(i,(i+distance)%ids.length);
      })();
      for(let trial=0;trial<3;trial++) for(let i=0;i<40;i++) {
        const start=performance.now();
        const result=store.graph({id:ids[0]!,kind:'concept',topic:'Marsh',offset:i%4*knowledgeLimits.graphPage,status:'accepted'});
        timing.push(performance.now()-start);
        expect(result.total).toBeGreaterThanOrEqual(500);expect(result.edges).toHaveLength(knowledgeLimits.graphPage);
      }
      expect(pages.db.pragma('integrity_check',{simple:true})).toBe('ok');
    } finally {pages.close();}
    const seedAndQueriesMs=performance.now()-seedStart, disk=statSync(file).size;
    const {page,app,close}=await launch(run);
    const renders:number[]=[];let peakElectronKB=0;
    try {
      await page.getByRole('navigation').getByRole('button',{name:'Knowledge',exact:true}).click();
      await page.getByRole('region',{name:'Node directory'}).getByRole('button',{name:/Concept 0000/}).click();
      const region=page.getByRole('region',{name:'One-hop connections'});
      await expect(region.getByRole('listitem')).toHaveCount(knowledgeLimits.graphPage);
      for(const topic of ['Marsh','Lake','Marsh']) {
        const start=performance.now();
        await page.getByLabel('Filter by topic').fill(topic);
        const canvas=region.getByRole('img').locator('canvas').first();await expect(canvas).toBeVisible();
        await expect(region.getByRole('listitem')).toHaveCount(knowledgeLimits.graphPage);
        await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        renders.push(performance.now()-start);
        peakElectronKB=Math.max(peakElectronKB,await app.evaluate(({app})=>app.getAppMetrics().reduce((n,p)=>n+p.memory.workingSetSize,0)));
      }
      const sorted=timing.sort((a,b)=>a-b),cpu=process.cpuUsage(cpuStart);
      console.log('R07_STRESS '+JSON.stringify({nodes:ids.length,edges:seeded,visibleEdges:knowledgeLimits.graphPage,queries:sorted.length,
        queryP50Ms:sorted[60],queryP95Ms:sorted[114],layoutAndFilterMs:renders,seedAndQueriesMs,peakElectronKB,beforeBytes:before,
        afterBytes:disk,driverCpuMs:(cpu.user+cpu.system)/1000,driverPeakKB:process.resourceUsage().maxRSS}));
    } finally {await close();}
  } finally {run.remove();}
});
