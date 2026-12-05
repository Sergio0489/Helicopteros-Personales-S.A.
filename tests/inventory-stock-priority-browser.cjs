'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

const items=[
 ['minimum-z','01','Zapato de freno',2,2],
 ['normal-a','09','Ángulo',4,1],
 ['below-z','03','Zapata',1,2],
 ['below-a','08','Árbol',0,2],
 ['normal-z','02','Válvula',5,1],
 ['minimum-a','07','Batería',0,0],
 ['count-pending','06','Cable',null,1],
 ['unit-review','05','Empaque',1,2],
 ['no-minimum','04','Filtro',1,null]
];
const fixture={fleet:{},inventory:{items:items.map(([id,code,description,stock,minimumStock])=>({id,code,description,active:true,unit:'pieza',minimumStock,stockCountedAt:stock===null?null:'2026-12-05',...(id==='unit-review'?{unitHistory:[{previousUnit:'caja',newUnit:'pieza'}]}:{})})),lots:items.filter(x=>x[3]>0).map(([id,code,description,quantity])=>({id:'lot-'+id,itemId:id,quantity,source:'receipt'})),countSessions:[],movements:[]}};
test('Inventory opens with one priority-sorted catalog, color and text states, and keeps count drafts', {timeout:30000}, async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  for(const width of [1280,390]){
   const page=await browser.newPage({viewport:{width,height:780}});
   await page.setContent('<!doctype html><html><head></head><body><div id="content-area"></div><div id="sidebar-tabs"></div></body></html>');
   await page.evaluate(()=>{let id=0;Object.defineProperty(window.crypto,'randomUUID',{value:()=>`catalog-fixture-${++id}`});});
   await page.addScriptTag({path:path.resolve(__dirname,'../inventory-ui.js')});
   await page.evaluate(data=>{window.HPInventoryGet=()=>data;window.HPInventoryCommit=()=>{throw Error('No writes expected');};window.InventoryUI.install({role:'Director'});},fixture);
   const all=page.locator('[data-catalog-item-id]');
   assert.deepEqual(await all.evaluateAll(rows=>rows.map(r=>r.dataset.catalogItemId)),['below-a','below-z','minimum-a','minimum-z','normal-a','count-pending','unit-review','no-minimum','normal-z']);
   assert.equal(await page.locator('.inventory-overview').getAttribute('open'),null);
   assert.match(await page.locator('[data-low-stock]').innerText(),/2 bajo mínimo\s+2 en el mínimo/);
   assert.equal(await page.locator('[data-low-stock] [data-request-reorder]').count(),0);
   assert.equal(await page.locator('[data-catalog-table] [data-request-reorder]').count(),4);
   assert.equal(await page.locator('[data-catalog-table] th').nth(3).textContent(),'Cantidad');
   assert.ok((await page.locator('[data-catalog-table]').boundingBox()).y<500);
   const row=id=>page.locator('[data-catalog-item-id="'+id+'"]');
   const bg=id=>row(id).locator('td').first().evaluate(cell=>getComputedStyle(cell).backgroundColor);
   assert.equal(await bg('below-a'),'rgb(255, 241, 242)');
   assert.equal(await bg('minimum-a'),'rgb(255, 242, 223)');
   assert.notEqual(await bg('normal-a'),await bg('minimum-a'));
   assert.match(await row('count-pending').innerText(),/Conteo pendiente/);
   assert.match(await row('unit-review').innerText(),/Revisión de unidad/);
   await page.locator('[data-view="count"]').click();
   await page.locator('[data-count-item="below-a"]').fill('7');
   await page.locator('[data-view="stock"]').click();
   for(const [query,expected] of [
    ['bajo minimo',['below-a','below-z']],['bajo mínimo',['below-a','below-z']],
    ['en el minimo',['minimum-a','minimum-z']],['en el mínimo',['minimum-a','minimum-z']],
    ['arbol',['below-a']],['árbol',['below-a']],['08',['below-a']]
   ]){
    await page.locator('[data-catalog-search]').fill(query);
    assert.deepEqual(await all.evaluateAll(rows=>rows.map(r=>r.dataset.catalogItemId)),expected,query);
   }
   await page.locator('[data-catalog-show-all]').click();
   assert.equal(await all.count(),9);
   await page.locator('[data-view="count"]').click();
   assert.equal(await page.locator('[data-count-item="below-a"]').inputValue(),'7');
   await page.locator('[data-view="stock"]').click();
   await row('below-a').locator('[data-request-reorder]').click();
   assert.equal(await page.locator('[data-reorder-item]').inputValue(),'below-a');
   assert.equal(await page.locator('[data-reorder-quantity]').inputValue(),'2');
   await page.close();
  }
 } finally {await browser.close();}
});
