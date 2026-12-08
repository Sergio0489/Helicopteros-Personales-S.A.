'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const test=require('node:test');

const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const dashboard=fs.readFileSync(path.join(root,'dashboard.js'),'utf8');
const styles=[...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match=>match[1]).join('\n');
const start=dashboard.indexOf('function arrangeAircraftCards(panel) {');
const end=dashboard.indexOf('\n\nfunction adjustedInspectionHours',start);
assert(start>=0&&end>start,'Aircraft card arrangement must be available');
const arrange=dashboard.slice(start,end);
const sections=[
 ['inspection','Inspección de 50 / 100 horas'],
 ['flight','Bitácora de Horas de Vuelo'],
 ['venc','Vencimientos en Horas'],
 ['status','Estatus'],
 ['tac','Bitácora de Tacómetros'],
 ['inspections','Bitácora de Inspecciones'],
 ['pending','Pendientes de Taller'],
 ['maintenance','Bitácora de Mantenimientos'],
 ['tracking','Seguimiento de Pedidos'],
 ['orders','Bitácora de Pedidos Recibidos'],
 ['hours-history','Bitácora de Vencimientos en Horas'],
 ['documents','Documentos y certificaciones']
];
function fixture(){
 const cards=sections.map(([,title])=>'<div class="card"><div class="card-title">'+title+'</div><div style="height:8px"></div></div>').join('');
 return '<main class="aircraft-panel active"><div class="aircraft-header"></div><div class="divider-label"></div><div class="section-grid">'+cards+'</div><div class="section-grid-2"></div></main>';
}

test('mobile aircraft view shows status and workshop tasks before other sections',async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.setContent(fixture());
  await page.addStyleTag({content:styles});
  await page.addScriptTag({content:arrange});
  await page.evaluate(()=>arrangeAircraftCards(document.querySelector('.aircraft-panel')));
  const mobile=await page.evaluate(()=>{
   const grid=document.querySelector('.aircraft-layout');
   const keys=['status','pending','inspection','flight','venc','tac','inspections','maintenance','tracking','orders','hours-history','documents'];
   const positions=keys.map(key=>({key,top:grid.querySelector('[data-section="'+key+'"]').getBoundingClientRect().top}));
   return {display:getComputedStyle(grid).display,workshop:getComputedStyle(grid.querySelector('.workshop-row')).display,positions:positions.sort((a,b)=>a.top-b.top).map(item=>item.key)};
  });
  assert.equal(mobile.display,'flex');
  assert.equal(mobile.workshop,'contents');
  assert.deepEqual(mobile.positions,['status','pending','inspection','flight','venc','tac','inspections','maintenance','tracking','orders','hours-history','documents']);
  await page.setViewportSize({width:1200,height:900});
  const desktop=await page.evaluate(()=>{
   const grid=document.querySelector('.aircraft-layout');
   return {display:getComputedStyle(grid).display,workshop:getComputedStyle(grid.querySelector('.workshop-row')).display};
  });
  assert.equal(desktop.display,'grid','Desktop keeps its existing aircraft grid');
  assert.equal(desktop.workshop,'grid','Desktop keeps the two-column workshop row');
 }finally{await browser.close();}
});
