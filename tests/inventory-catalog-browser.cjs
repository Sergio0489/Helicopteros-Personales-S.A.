'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');

const fixture={fleet:{HP_880BL:{mantenimiento:[{id:'task-ficticio',nombre:'Revisar llanta',piezas:[{id:'piece-ficticia',inventoryItemId:'duplicate',code:'MNT-LLANTA-6-600'}]}]}},undoFleet:{},inventory:{version:1,items:[
 {id:'canonical',code:'6-600',description:'LLANTAS 6-600',unit:'pieza',unitLabel:'pieza',minimumStock:3,active:true,traceabilityMode:'none'},
 {id:'duplicate',code:'MNT-LLANTA-6-600',description:'Llanta 6-600',unit:'pieza',unitLabel:'pieza',minimumStock:0,active:true,traceabilityMode:'none'}
],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[],catalogEvents:[]}};

test('Inventory Director sees the red X, confirms a duplicate merge and keeps the full catalog visible', {timeout:30000}, async t=>{
 let browser;try{browser=await chromium.launch({...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});}catch(error){if(/MachPortRendezvous|SIGTRAP|browser has been closed/i.test(error.message))return t.skip('Chromium is blocked by this macOS sandbox; run this visual check in CI.');throw error;}
 try{
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  await page.setContent('<!doctype html><html><head></head><body><div id="content-area"></div><div id="sidebar-tabs"></div></body></html>');
  await page.addScriptTag({path:path.resolve(__dirname,'../functions/inventory-catalog.js')});
  await page.addScriptTag({path:path.resolve(__dirname,'../inventory-ui.js')});
  await page.evaluate(source=>{Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:()=> 'fictional-catalog-event'});window.HPBoxes={permissions:()=>({view:true,edit:true}),outputAllowed:()=>true};let current=structuredClone(source);window.HPInventoryGet=()=>current;window.HPInventoryCommit=async next=>{current=structuredClone(next);};window.InventoryUI.install({role:'Director'});},fixture);
  const duplicate=page.locator('[data-catalog-item-id="duplicate"]'),remove=duplicate.locator('[data-archive-item]');
  assert.equal(await remove.count(),1,'the Director can see the remove action');
  assert.equal(await remove.innerText(),'×');
  assert.match(await remove.evaluate(button=>getComputedStyle(button).color),/rgb\(180, 35, 50\)/,'the X uses red styling');
  let prompt='';page.on('dialog',async dialog=>{prompt=dialog.message();await dialog.accept();});
  await remove.click();
  assert.match(prompt,/6-600 · LLANTAS 6-600/);
  assert.match(prompt,/lote\(s\).*pedido\(s\).*proveedor, fecha, precios/i);
  assert.match(await duplicate.innerText(),/Unificado con 6-600/);
  assert.equal(await page.locator('[data-catalog-item-id]').count(),2,'archived and canonical products remain in the full catalog');
  await page.close();

  const restricted=await browser.newPage();
  await restricted.setContent('<!doctype html><html><head></head><body><div id="content-area"></div><div id="sidebar-tabs"></div></body></html>');
  await restricted.addScriptTag({path:path.resolve(__dirname,'../functions/inventory-catalog.js')});
  await restricted.addScriptTag({path:path.resolve(__dirname,'../inventory-ui.js')});
  await restricted.evaluate(source=>{Object.defineProperty(window.crypto,'randomUUID',{configurable:true,value:()=> 'fictional-catalog-event'});window.ROLE_VIEW={policy:{}};window.HPBoxes={permissions:()=>({view:true,edit:true}),outputAllowed:()=>false};window.HPInventoryGet=()=>structuredClone(source);window.HPInventoryCommit=async()=>{};window.InventoryUI.install({role:'Mecánico'});},fixture);
  assert.equal(await restricted.locator('[data-archive-item]').count(),0,'other roles never receive the catalog archive/merge button');
  await restricted.close();
 }finally{await browser.close();}
});
