import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { createDesktopProfile } from '../../src/main/profile';
import { seedLibraryReview } from '../../src/main/pdf-review';
import { captureStable } from './stable-image';
import { launch } from './launch';

const nav = (page:Page, name:string) => page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
const field = (page:Page, name:string) => page.getByLabel(name,{exact:true});
const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true});
async function highlight(page:Page, number:number, phrase:string) {
  const span=field(page,'Selectable text on page '+number).getByText(phrase,{exact:true});
  await span.evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el);
    const selection=window.getSelection()!;selection.removeAllRanges();selection.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await button(page,'Save highlight').click();
  await expect(page.getByLabel('Your note',{exact:true})).toBeVisible();
}
test('@e2e @sanity @package-storage links a highlight to a concept, directed evidence, a map and a literature comparison across restart',async()=>{
  test.setTimeout(120000);
  const run=createDesktopProfile(undefined,[process.cwd()]);
  const sample=join(seedLibraryReview(run.samples),'05 Annotation study.pdf');
  let desktop=await launch(run);
  try {
    let page=desktop.page;
    await desktop.app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},sample);
    await nav(page,'Library');await button(page,'Import PDF').click();await button(page,'05 Annotation study').click();
    await button(page,'Next page').click();await highlight(page,2,'Same tide marker');
    await field(page,'Your note').fill('A stable datum across stations.');await field(page,'Label').fill('Station datum');
    await button(page,'Save note').click();await button(page,'Create concept from highlight').click();
    await expect(field(page,'Your interpretation')).toHaveValue('A stable datum across stations.');
    await field(page,'Topic').fill('Wetlands');await button(page,'Save concept').click();
    await expect(page.getByRole('heading',{name:'Station datum',exact:true})).toBeVisible();
    await button(page,'New concept').click();await field(page,'Concept title').fill('Field comparison');await field(page,'Topic').fill('Wetlands');
    await button(page,'Save concept').click();await expect(page.getByRole('heading',{name:'Field comparison',exact:true})).toBeVisible();
    const directory=page.getByRole('region',{name:'Node directory'});await directory.getByRole('button',{name:/Station datum/}).click();
    for (const [relation,status] of [['supports','accepted'],['contradicts','proposed']] as const) {
      await button(page,'Add relationship').click();await field(page,'Relationship type').selectOption(relation);
      await field(page,'Target node').selectOption({label:'Field comparison'});await field(page,'Reason').fill('Two field observations use the same datum.');
      await field(page,'Relationship status').selectOption(status);await button(page,'Save relationship').click();
      await expect(page.getByRole('list',{name:'Connection list'})).toContainText(relation);
    }
    await button(page,'Maps of content').click();await button(page,'New map').click();await field(page,'Map title').fill('Tidal fieldwork');
    await field(page,'Map topic').fill('Wetlands');
    for (const title of ['Station datum','05 Annotation study']) {
      await field(page,'Map member').selectOption({label:title});await button(page,'Add member').click();
      await expect(page.locator('form ol')).toContainText(title);
    }
    await button(page,'Save map').click();await expect(page.getByRole('heading',{name:'Tidal fieldwork'})).toBeVisible();
    await button(page,'Synthesis matrix').click();await button(page,'New matrix entry').click();
    await field(page,'Source paper').selectOption({label:'05 Annotation study'});await field(page,'Evidence highlight').selectOption({label:'p. ii · Station datum'});
    await field(page,'Theme').fill('Wetlands');await field(page,'Method').fill('Compare staff readings');
    await field(page,'Findings').fill('Both stations record the reference');await field(page,'Limitations').fill('Two stations');
    await button(page,'Save matrix entry').click();await expect(page.getByRole('table',{name:'Literature comparison'})).toContainText('Compare staff readings');
    await nav(page,'Library');await button(page,'05 Annotation study').click();await highlight(page,1,'Same tide marker');
    await field(page,'Your note').fill('A newer note on a different occurrence.');await button(page,'Save note').click();
    await expect(page.getByText('Note saved.',{exact:true})).toBeVisible();
    await desktop.close();desktop=await launch(run);page=desktop.page;
    await nav(page,'Knowledge');await page.getByRole('region',{name:'Node directory'}).getByRole('button',{name:/Field comparison/}).click();
    const edges=page.getByRole('list',{name:'Connection list'});await expect(edges).toContainText('Station datum → supports → Field comparison');
    await expect(edges).not.toContainText('contradicts');
    await button(page,'List only').click();await button(page,'Open Station datum').click();
    await button(page,'Open source highlight').first().click();
    await expect(field(page,'PDF page')).toHaveValue('2');await expect(field(page,'Your note')).toHaveValue('A stable datum across stations.');
    await expect(page.locator('.annotation-overlay').first()).toBeVisible();
    await page.getByRole('region',{name:'Linked concepts'}).getByRole('button',{name:'Station datum',exact:true}).click();
    await nav(page,'Home');await nav(page,'Knowledge');
    await expect(page.getByRole('region',{name:'Selected node'}).getByRole('heading',{name:'Station datum',exact:true})).toBeVisible();
    await button(page,'Synthesis matrix').click();await button(page,'Edit entry').click();await field(page,'Relevance').fill('Calibrates the comparison.');
    await button(page,'Save matrix entry').click();await expect(page.getByRole('table')).toContainText('Calibrates the comparison.');
    await field(page,'Filter by topic').fill('Forest');await expect(page.getByText(/No entries match/)).toBeVisible();
    await field(page,'Filter by topic').fill('Wetland');await expect(page.getByRole('table')).toContainText('Two stations');
    expect(desktop.errors).toEqual([]);
  } finally {await desktop.close();run.remove();}
});

test('@security @integration rejects unsupported knowledge calls and stale profiles without writing nodes',async()=>{
  const desktop=await launch();
  try {
    const result=await desktop.page.evaluate(async()=>{
      const api=window.researchOS!.knowledge!,id=crypto.randomUUID();
      const node={id,revision:0,title:'Field record',topic:'Tides',interpretation:'',evidence:null};
      const stale=await api.saveConcept({profile:crypto.randomUUID(),concept:node});
      const marker=await api.saveConcept({profile:'primary',concept:{...node,interpretation:'SYNTHETIC-RESTRICTED-101'}});
      const origin=await api.addEdge({profile:'primary',edge:{id,from:id,to:crypto.randomUUID(),relation:'supports',reason:'Observation',status:'accepted',evidence:null,origin:'AI'} as never});
      const nodes=await api.nodes({profile:'primary',kind:'all',search:'',topic:'',offset:0});
      return {stale:!stale.ok&&stale.code,marker:!marker.ok&&marker.code,origin:!origin.ok&&origin.code,total:nodes.ok&&nodes.data.total};
    });
    expect(result).toEqual({stale:'STALE',marker:'DENIED',origin:'DENIED',total:0});
  } finally {await desktop.close();}
});

test('@visual @e2e knowledge supports keyboard navigation, both themes, a narrow graph and visible recovery',async()=>{
  test.setTimeout(60000);
  const {app,page,close}=await launch();
  try {
    await page.setViewportSize({width:1280,height:800});
    const entry=page.getByRole('navigation').getByRole('button',{name:'Knowledge',exact:true});await entry.focus();await page.keyboard.press('Enter');
    await expect(page.getByRole('heading',{name:'Knowledge',exact:true})).toBeFocused();await expect(page.getByText(/No matching nodes/)).toBeVisible();
    await captureStable(page,'knowledge-empty-1280.png');
    await button(page,'New concept').click();await field(page,'Concept title').fill('Disconnected observation');await button(page,'Save concept').click();
    await expect(page.getByText('No accepted connections match these filters.')).toBeVisible();
    await page.setViewportSize({width:1920,height:1080});await captureStable(page,'knowledge-light-1920.png');
    await button(page,'Switch to dark theme').click();await page.setViewportSize({width:720,height:800});
    const list=button(page,'List only');await list.focus();await expect(list).toBeFocused();await page.keyboard.press('Enter');
    await expect(button(page,'Show graph')).toBeVisible();await captureStable(page,'knowledge-dark-narrow-list.png');
    await button(page,'Show graph').click();await button(page,'Zoom graph in').click();await button(page,'Zoom graph out').click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await app.evaluate(({BrowserWindow})=>{
      const ipc=BrowserWindow.getAllWindows()[0]!.webContents.ipc;ipc.removeHandler('researchos:knowledge:graph');
      ipc.handle('researchos:knowledge:graph',()=>({ok:false,code:'UNAVAILABLE',message:'Could not load or save the knowledge workspace.'}));
    });
    await field(page,'Show relationships').selectOption('proposed');await expect(page.getByRole('alert')).toHaveText('Could not load or save the knowledge workspace.');
    await expect(button(page,'Reload connections')).toBeVisible();await captureStable(page,'knowledge-retry-dark.png');
  } finally {await close();}
});

test('@sanity @visual opens the curated review graph and verifies its fixed highlight on the original PDF',async()=>{
  const {page,close}=await launch(undefined,{knowledgeReview:true});
  try {
    await nav(page,'Knowledge');await page.getByRole('region',{name:'Node directory'}).getByRole('button',{name:/Shared tide marker/}).click();
    const list=page.getByRole('list',{name:'Connection list'});
    await expect(list).toContainText('supports');await expect(list).toContainText('contradicts');
    await page.setViewportSize({width:1280,height:800});await captureStable(page,'knowledge-connected-light.png');
    await button(page,'Switch to dark theme').click();await captureStable(page,'knowledge-connected-dark.png');
    await button(page,'Open source highlight').first().click();
    await expect(field(page,'PDF page')).toHaveValue('1');await expect(page.locator('.annotation-overlay')).toHaveCount(1);
    await expect(page.getByRole('region',{name:'Source annotations'}).getByRole('blockquote')).toHaveText('Same tide marker');
  } finally {await close();}
});
