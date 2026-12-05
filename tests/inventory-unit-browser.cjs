'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {protect,empty}=require('../functions/inventory');

const director={uid:'director-browser-fixture',role:'Director',profile:{name:'Directora Ficticia'}};
const fixedNow='2026-12-04T12:00:00.000Z';
const baseInventory=empty();
baseInventory.items=[
 {id:'legacy-item',code:'FIX-AMB',description:'Filtro ficticio con unidad ambigua',unit:'caja',unitLabel:'caja',minimumStock:8,active:true,unitHistory:[{previousUnit:'pieza',newUnit:'caja',changedAt:'2026-12-01T00:00:00.000Z'}]},
 {id:'known-item',code:'FIX-OK',description:'Arandela ficticia',unit:'pieza',unitLabel:'pieza',minimumStock:2,active:true},
 {id:'minimum-only',code:'FIX-MIN',description:'Producto ficticio con mínimo y sin movimientos',unit:'pieza',unitLabel:'pieza',minimumStock:6,active:true}
];
baseInventory.lots=[
 {id:'legacy-lot',itemId:'legacy-item',source:'receipt',quantity:12,unitPriceCents:100,totalCostCents:1200,unitCostCents:100,batchId:'legacy-batch',batchTotalCents:1200,receivedAt:'2026-12-01',supplier:'Proveedor ficticio',lotNumber:'FICT-LEGACY'},
 {id:'known-lot',itemId:'known-item',source:'receipt',quantity:5,unitPriceCents:200,totalCostCents:1000,unitCostCents:200,batchId:'known-batch',batchTotalCents:1000,receivedAt:'2026-12-02',supplier:'Proveedor ficticio',lotNumber:'FICT-KNOWN'}
];
baseInventory.movements=[
 {id:'legacy-issue',type:'issue',itemId:'legacy-item',lotId:'legacy-lot',quantity:4,aircraft:'HP_TEST',issuedAt:'2026-12-02',costCents:400,unitCostCentsSnapshot:100,deliveredBy:'Mecánico ficticio',receivedBy:'Piloto ficticio'},
 {id:'known-issue',type:'issue',itemId:'known-item',lotId:'known-lot',quantity:1,aircraft:'HP_TEST',issuedAt:'2026-12-03',costCents:200,unitCostCentsSnapshot:200,deliveredBy:'Mecánico ficticio',receivedBy:'Piloto ficticio'}
];
baseInventory.reorderRequests=[{id:'legacy-request',itemId:'legacy-item',quantity:20,reason:'Mínimo ficticio',createdAt:'2026-12-01T00:00:00.000Z',createdByName:'Director ficticio'}];
baseInventory.reorderEvents=[{id:'legacy-order',requestId:'legacy-request',type:'ordered',supplier:'Proveedor ficticio',reference:'PO-FICT'}];
let data={inventory:baseInventory,fleet:{HP_TEST:{status:'operativo'}}};

 test('la pantalla no mezcla unidades históricas y mantiene las operaciones legítimas bajo controles', {timeout:30000}, async()=>{
  const browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try{
   const page=await browser.newPage();
   await page.setContent('<!doctype html><html><head></head><body><div id="content-area"></div><div id="sidebar-tabs"></div></body></html>');
   await page.evaluate(()=>{window.__uuidCount=0;Object.defineProperty(window.crypto,'randomUUID',{value:()=>`browser-fixture-${++window.__uuidCount}`});});
   await page.addScriptTag({path:path.resolve(__dirname,'../inventory-ui.js')});
   await page.exposeFunction('saveInventory',next=>{data=protect(data,next,director,fixedNow);return data;});
   await page.evaluate(({json})=>{window.__fixtureJson=json;window.__fixtureData=JSON.parse(json);window.HPInventoryGet=()=>window.__fixtureData;window.HPInventoryCommit=async next=>{window.__fixtureData=await window.saveInventory(next);return {ok:true};};window.InventoryUI.install({role:'Director'});},{json:JSON.stringify(data)});

   const ambiguous=page.locator('[data-catalog-item-id="legacy-item"]');
   assert.match(await ambiguous.innerText(),/Unidad por revisar|Revisión de unidad/);
   assert.match(await ambiguous.innerText(),/Unidad por revisar; cálculos pausados/);
   await page.locator('.inventory-overview summary').click();
   assert.match(await page.locator('[data-inventory-summary]').innerText(),/Revisión pendiente/);
   assert.equal(await page.locator('[data-new-issue] select[name="itemId"] option[value="legacy-item"]').count(),0);
   assert.equal(await page.locator('[data-receipt-product] option[value="legacy-item"]').count(),0);
   assert.equal(await page.locator('[data-reorder-item] option[value="legacy-item"]').count(),0);
   const oldRequest=page.locator('[data-reorder-table] tr').filter({hasText:'FIX-AMB'});
   assert.match(await oldRequest.innerText(),/Revisión de unidad/);
   assert.equal((await oldRequest.locator('td').nth(1).innerText()).trim(),'Revisión de unidad');
   assert.equal((await oldRequest.locator('td').nth(2).innerText()).trim(),'—');
   assert.equal(await page.locator('[data-stock-count] button[type="submit"]').isDisabled(),true);
   assert.equal(await page.locator('[data-count-table] tr').filter({hasText:'FIX-AMB'}).innerText().then(text=>/Unidad por revisar/.test(text)),true);
   assert.match(await page.locator('[data-report-summary]').innerText(),/movimiento\(s\) excluido\(s\) por revisión de unidad/);
   assert.match(await page.locator('[data-report-table]').innerText(),/Unidad por revisar/);

   await ambiguous.locator('[data-edit-item]').click();
   const edit=page.locator('[data-edit-item-form]');
   assert.equal(await edit.locator('[name="unit"]').isDisabled(),true);
   assert.equal(await edit.locator('[name="unitLabel"]').isDisabled(),true);
   assert.equal(await edit.locator('[name="minimumStock"]').isDisabled(),true);
   await page.locator('[data-edit-item-cancel]').click();

   await page.locator('[data-catalog-item-id="known-item"] [data-edit-item]').click();
   assert.equal(await edit.locator('[name="unit"]').isDisabled(),true,'the measurement remains fixed once a lot exists');
   assert.equal(await edit.locator('[name="unitLabel"]').isDisabled(),false,'the Director may still correct only the visible label');
   await edit.locator('[name="unitLabel"]').fill('Pieza visible');
   await edit.locator('button[type="submit"]').click();
   await page.waitForFunction(()=>window.__fixtureData.inventory.items.find(item=>item.id==='known-item')?.unitLabel==='Pieza visible');
   const saved=data.inventory.items.find(item=>item.id==='known-item');
   assert.equal(saved.unit,'pieza');assert.equal(saved.unitLabel,'Pieza visible');
   assert.equal(saved.unitLabelHistory.length,1);assert.equal(data.inventory.lots.find(lot=>lot.id==='known-lot').quantity,5);assert.equal(data.inventory.lots.find(lot=>lot.id==='known-lot').totalCostCents,1000);assert.equal(data.inventory.items.find(item=>item.id==='known-item').minimumStock,2);

   await page.locator('[data-catalog-item-id="minimum-only"] [data-edit-item]').click();
   assert.equal(await edit.locator('[name="code"]').isDisabled(),false,'a minimum alone does not lock code corrections');
   await edit.locator('[name="code"]').fill('FIX-MIN-EDITED');
   await edit.locator('button[type="submit"]').click();
   await page.waitForFunction(()=>window.__fixtureData.inventory.items.find(item=>item.id==='minimum-only')?.code==='FIX-MIN-EDITED');
   assert.equal(data.inventory.items.find(item=>item.id==='minimum-only').minimumStock,6);

   await page.evaluate(()=>{window.ROLE_VIEW={policy:{}};window.HPBoxes={permissions:()=>({view:true,edit:true}),outputAllowed:()=>false};window.InventoryUI.install({role:'Gerente'});});
   await page.locator('[data-catalog-item-id="known-item"] [data-edit-item]').click();
   assert.equal(await page.locator('[data-edit-item-form] [name="unitLabel"]').isDisabled(),true,'non-Director catalog permissions do not grant unit-label changes');
  }finally{await browser.close();}
 });
