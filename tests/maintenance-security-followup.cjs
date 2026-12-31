'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {boxView}=require('../functions/box-view');
const {policyFor}=require('../functions/access');
const {applyChanges}=require('../functions/box-write');
const maintenanceParts=require('../functions/maintenance-parts');
const inventoryCatalog=require('../functions/inventory-catalog');

const dashboard=fs.readFileSync(path.join(__dirname,'../dashboard.js'),'utf8');
const account={role:'Mecánico',assignedAt:'fictional-assignment'};
function fictionalData(costView=false){
 return {
  fleet:{HP1819:{component_schema_v2:true,mantenimiento:[{id:'fictional-task',nombre:'Inspección ficticia',resuelto:false,piezas:[{id:'fictional-piece',workflowVersion:1,nombre:'Filtro ficticio',tipo:'pedido',unitPriceCents:1234}]}]}},
  school:{accessConfiguration:{roles:{'Mecánico':{
   aeronaves:{actions:{view:true,edit:true},boxes:{pending:{view:true,edit:true},maintenance:{view:true,edit:true}}},
   inventario:{actions:{view:costView,edit:false},boxes:{costs:{view:costView,edit:false}}}
  }}}}
 };
}

function testCostProjectionIsDefaultDeny(){
 const hidden=boxView(fictionalData(false),account,policyFor(fictionalData(false),account),'aeronaves');
 const hiddenPiece=hidden.data.fleet.HP1819.mantenimiento[0].piezas[0];
 assert.equal(Object.hasOwn(hiddenPiece,'unitPriceCents'),false,'maintenance projection must omit costs without explicit cost view');
 const source=fictionalData(true),visible=boxView(source,account,policyFor(source,account),'aeronaves');
 assert.equal(visible.data.fleet.HP1819.mantenimiento[0].piezas[0].unitPriceCents,1234,'explicit cost view must preserve authorized costs');
}

function testSecurityDashboardAssetUsesFreshCacheKey(){
 const cacheKey='20261211-realtime-egress-1',dashboardCacheKey='20261228-logbook-delete-rebase-1',roleDashboardCacheKey='20261223-fuel-statistics-1',cloudCacheKey='20261231-maintenance-logbook-picker-1',registrationCacheKey='20261231-maintenance-logbook-picker-1',roleRegistrationKey='20261231-maintenance-logbook-picker-1',roleLoaderKey='20261231-maintenance-logbook-picker-1';
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const cloud=fs.readFileSync(path.join(__dirname,'../cloud.js'),'utf8');
 const loader=fs.readFileSync(path.join(__dirname,'../role-main-view.js'),'utf8');
 assert.match(html,new RegExp(`cloud\\.js\\?v=${cloudCacheKey}`));
 assert.match(html,new RegExp(`role-main-view\\.js\\?v=${roleLoaderKey}`));
 assert.match(cloud,new RegExp(`dashboard\\.js\\?v=${dashboardCacheKey}`));
 assert.match(cloud,new RegExp(`inventory-ui\\.js\\?v=${cacheKey}`));
 assert.match(loader,new RegExp(`'dashboard\\.js':'${roleDashboardCacheKey}'`));
 assert.match(loader,new RegExp(`'inventory-ui\\.js':'${cacheKey}'`));
 assert.match(loader,new RegExp(`'registro\\.js':'${roleRegistrationKey}'`));
}

function testNoCostPermissionCanCreatePieceButCannotWriteCost(){
 const base=fictionalData(false);base.fleet.HP1819.mantenimiento[0].piezas=[];
 const policy=policyFor(base,account);
 const context={
  state:[structuredClone(base.fleet.HP1819)],aircraftDirty:new Set(),
  window:{ROLE_VIEW:{role:'Mecánico',policy},HPBoxes:{permissions:(p,page,box)=>p?.[page]?.boxes?.[box]||{view:false,edit:false}}},
  crypto:{randomUUID:()=> 'fictional-new-id'},Date,globalThis:null,
  maintenancePermission:(page,box,action='edit')=>require('../functions/boxes').permissions(policy,page,box)[action],
  updateUndoButtons(){},renderMaintList(){},setTimeout(){}
 };
 context.globalThis=context;
 const helperStart=dashboard.indexOf('function normalizeInventorySearch('),helperEnd=dashboard.indexOf('\nfunction changePieceMode(',helperStart);
 const addStart=dashboard.indexOf('function addPieza('),addEnd=dashboard.indexOf('\nfunction removePieza(',addStart);
 vm.runInNewContext(dashboard.slice(helperStart,helperEnd)+'\n'+dashboard.slice(addStart,addEnd),context);
 context.addPieza(0,0);
 const newPiece=context.state[0].mantenimiento[0].piezas[0];
 assert.equal(newPiece.id,'fictional-new-id');
 assert.equal(Object.hasOwn(newPiece,'unitPriceCents'),false,'piece creation must omit a cost field when cost edit is unavailable');
 const before=structuredClone(base),after=structuredClone(base);after.fleet.HP1819.mantenimiento[0].piezas=[structuredClone(newPiece)];
 const saved=applyChanges(base,before,after,policy,account);
 assert.equal(saved.data.fleet.HP1819.mantenimiento[0].piezas[0].nombre,'');
 const attempted=structuredClone(after);attempted.fleet.HP1819.mantenimiento[0].piezas[0].unitPriceCents=456;
 assert.throws(()=>applyChanges(base,before,attempted,policy,account),/Sin permiso de edición para inventario \/ costs/,'server must continue to deny unauthorized cost writes');
}

function testLegacyOrderGetsStableIdAndAccountingLink(){
 const before={fleet:{HP1819:{mantenimiento:[{id:'legacy-task',nombre:'Tarea ficticia',resuelto:false,piezas:[{workflowVersion:1,nombre:'Bujía ficticia',tipo:'pedido',estado:'recibida',fecha_pedido:'2026-12-01',fecha_recibida:'2026-12-02',proveedor:'Proveedor ficticio',quantity:2,unitPriceCents:500}]}]}}};
 const after=structuredClone(before);after.fleet.HP1819.mantenimiento[0].resuelto=true;
 maintenanceParts.prepareClose(before,after,{uid:'fictional-user',name:'Usuario ficticio'},'2026-12-03T15:00:00.000Z');
 const task=after.fleet.HP1819.mantenimiento[0],piece=task.piezas[0],expense=after.inventory.aircraftExpenses[0];
 assert.equal(piece.id,'legacy-piece:legacy-task:0');
 assert.equal(piece.purchaseMovementId,'maintenance-order:legacy-piece:legacy-task:0');
 assert.equal(expense.maintenancePieceId,piece.id);
 assert.equal(expense.costCents,1000);
 assert.equal(after.fleet.HP1819.bitacora_pedidos[0].piezaId,piece.id);
 maintenanceParts.protect(before,after);
 const repeat=structuredClone(before);repeat.fleet.HP1819.mantenimiento[0].resuelto=true;
 maintenanceParts.prepareClose(before,repeat,{uid:'fictional-user',name:'Usuario ficticio'},'2026-12-03T15:00:00.000Z');
 assert.equal(repeat.fleet.HP1819.mantenimiento[0].piezas[0].id,piece.id,'legacy ID must be deterministic on retry');
}

function testLegacyModeChangeAssignsIdentifiers(){
 const context={
  state:[{mantenimiento:[{nombre:'Tarea sin identificador',piezas:[{nombre:'Pieza histórica'}]}]}],
  aircraftDirty:new Set(),crypto:{randomUUID:(()=>{let i=0;return()=>`fictional-id-${++i}`;})()},Date,globalThis:null,
  updateUndoButtons(){},renderMaintList(){},renderSeguimiento(){}
 };
 context.globalThis=context;
 const start=dashboard.indexOf('function ensureMaintenanceIdentifiers('),end=dashboard.indexOf('\nasync function confirmInventoryPiece(',start);
 vm.runInNewContext(dashboard.slice(start,end),context);
 context.changePieceMode(0,0,0,'pedido');
 const task=context.state[0].mantenimiento[0],piece=task.piezas[0];
 assert.equal(task.id,'fictional-id-1');assert.equal(piece.id,'fictional-id-2');
 assert.equal(piece.workflowVersion,1);assert.equal(piece.tipo,'pedido');
}

async function testNoCostEditorCanReceivePiece(){
 const alerts=[],requestId='maintenance-order:fictional-received-piece',catalogItem={id:'fictional-item',code:'FLT-1',description:'Pieza ficticia',unit:'pieza',unitLabel:'pieza',active:true,minimumStock:0,traceabilityMode:'none'},orderPiece={id:'fictional-received-piece',workflowVersion:1,nombre:'Pieza recibida',code:'FLT-1',inventoryItemId:'fictional-item',inventoryRequestId:requestId,tipo:'pedido',estado:'recibida',fecha_pedido:'2026-12-01',fecha_recibida:'2026-12-02',proveedor:'Proveedor ficticio',quantity:1,deliveredBy:'Entrega ficticia',receivedBy:'Recepción ficticia'},task={id:'fictional-task',nombre:'Tarea ficticia',piezas:[orderPiece]},fleet=[{reg:'HP1819'}],inventory={items:[catalogItem],lots:[],movements:[],reorderRequests:[{id:requestId,itemId:catalogItem.id,quantity:1,reason:'Mantenimiento HP1819',source:'maintenance',aircraft:'HP1819',maintenanceTaskId:task.id,maintenancePieceId:orderPiece.id,orderDate:orderPiece.fecha_pedido}],reorderEvents:[{id:'fictional-order-event',requestId,type:'ordered',supplier:orderPiece.proveedor,reference:''}]},context={
  state:[{mantenimiento:[task]}],fleet,
  window:{HPInventoryCatalog:inventoryCatalog},
  previewData:{inventory},
  aircraftDirty:new Set(),crypto:{randomUUID:()=> 'fictional-received-piece'},Date,structuredClone,globalThis:null,
  maintenancePermission:(page,box)=>box==='lots',alert:message=>alerts.push(message),savePanel:async()=>true,updateUndoButtons(){},
  renderMaintList(){},renderSeguimiento(){},renderBitacoraPedidos(){}
 };
 context.globalThis=context;
 const helperStart=dashboard.indexOf('function normalizeInventorySearch('),helperEnd=dashboard.indexOf('\nfunction changePieceMode(',helperStart);
 const receiveStart=dashboard.indexOf('async function recibirPieza('),receiveEnd=dashboard.indexOf('\nfunction setLogbookViewport(',receiveStart);
 vm.runInNewContext(dashboard.slice(helperStart,helperEnd)+'\n'+dashboard.slice(receiveStart,receiveEnd),context);
 await context.recibirPieza(0,0,0);
 const savedPiece=context.state[0].mantenimiento[0].piezas[0];
 assert.equal(savedPiece.estado,'recibida');assert.equal(savedPiece.id,'fictional-received-piece',alerts.join(' | '));
 assert.equal(Object.hasOwn(savedPiece,'unitPriceCents'),false);
 assert.equal(context.previewData.inventory.lots.length,0,'a receiver without cost access cannot create a valued lot');
 const before={fleet:{HP1819:{mantenimiento:[{...task,piezas:[{...savedPiece,estado:'pedida'}]}],bitacora_pedidos:[]}},inventory};
 const after={fleet:{HP1819:{mantenimiento:[{...task,piezas:[savedPiece]}],bitacora_pedidos:[]}},inventory};
 maintenanceParts.protect(before,after);
 assert.equal(alerts.length,0,'a receiver can record the date without being shown or changing cost');
}

function testClosingOrderWithoutRecordedCostIsBlocked(){
 const before={fleet:{HP1819:{mantenimiento:[{id:'task-no-cost',nombre:'Tarea ficticia',resuelto:false,piezas:[{id:'piece-no-cost',workflowVersion:1,nombre:'Pieza sin precio',tipo:'pedido',estado:'recibida',fecha_pedido:'2026-12-01',fecha_recibida:'2026-12-02',proveedor:'Proveedor ficticio',quantity:1}]}]}}};
 const after=structuredClone(before);after.fleet.HP1819.mantenimiento[0].resuelto=true;
 assert.throws(()=>maintenanceParts.prepareClose(before,after,{uid:'fictional-user'},'2026-12-03T15:00:00.000Z'),/permiso de costos debe registrar el precio unitario/);
}

async function closeProjectedMaintenanceOrder(unitPriceCents){
 const current=fictionalData(false);current.inventory={version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[]};
 const piece=current.fleet.HP1819.mantenimiento[0].piezas[0];Object.assign(piece,{estado:'recibida',fecha_pedido:'2026-12-01',fecha_recibida:'2026-12-02',proveedor:'Proveedor ficticio',quantity:2});
 if(unitPriceCents!==undefined)piece.unitPriceCents=unitPriceCents;else delete piece.unitPriceCents;
 const policy=policyFor(fictionalData(false),account),projection=boxView(current,account,policy,'aeronaves');
 assert.equal(Object.hasOwn(projection.data.fleet.HP1819.mantenimiento[0].piezas[0],'unitPriceCents'),false,'cost must remain hidden from the client');
 let saved=null,serverError=null;
 const context={
  state:[structuredClone(projection.data.fleet.HP1819)],fleet:[{reg:'HP1819'}],aircraftDirty:new Set(),
  structuredClone,Date,globalThis:null,maintenancePermission:()=>false,alert:()=>{},requestMaintenanceResolution:async()=> 'Trabajo ficticio completado',
  panamaISO:()=> '2026-12-06',saveData:async(reg,aircraft)=>{const after=structuredClone(projection.data);after.fleet.HP1819=structuredClone(aircraft);try{saved=applyChanges(current,projection.data,after,policy,{...account,uid:'fictional-user',profile:{name:'Usuario ficticio'}});return true;}catch(error){serverError=error;return false;}},
  window:{DraftRecovery:{capture(){},clear(){}}},showCloudError(){},refreshPanel(){},renderMaintList(){},renderBitacora(){},renderBitacoraPedidos(){},updateUndoButtons(){},updateSummary(){},setTimeout(){},document:{getElementById(){return null}}
 };
 context.globalThis=context;
 const start=dashboard.indexOf('async function resolverTarea('),end=dashboard.indexOf('\nfunction renderBitacora(',start);
 vm.runInNewContext(dashboard.slice(start,end),context);
 return {closed:await context.resolverTarea(0,0),saved,serverError};
}

async function testHiddenPriceDoesNotBlockValidCloseButServerRejectsMissingPrice(){
 const priced=await closeProjectedMaintenanceOrder(700);
 assert.equal(priced.closed,true,'a hidden but already recorded price must not block the client close flow');
 assert.equal(priced.saved.data.inventory.aircraftExpenses[0].costCents,1400,'server must use the stored price for accounting');
 const unpriced=await closeProjectedMaintenanceOrder(undefined);
 assert.equal(unpriced.closed,false,'server must refuse an order without a stored price');
 assert.match(unpriced.serverError?.message||'',/permiso de costos debe registrar el precio unitario/);
}

async function testInventoryIssueUsesSameNormalizedNames(){
 const current={
  fleet:{HP1819:{mantenimiento:[{id:'task-inventory',nombre:'Tarea ficticia',resuelto:false,piezas:[{id:'piece-inventory',workflowVersion:1,nombre:'Filtro ficticio',tipo:'inventario',estado:'inventario',inventoryItemId:'item-fictional',quantity:2,fecha_consumo:'2026-12-04',deliveredBy:'  Ana Ficticia  ',receivedBy:'  Beto Ficticio  '}]}]}},
  inventory:{items:[{id:'item-fictional',code:'FLT-1',description:'Filtro ficticio',unit:'pieza',unitLabel:'Pieza',active:true}],lots:[{id:'lot-fictional',itemId:'item-fictional',lotNumber:'Lote ficticio',quantity:5,unitCostCents:100,condition:'serviceable'}],movements:[],aircraftExpenses:[]}
 };
 const piece=current.fleet.HP1819.mantenimiento[0].piezas[0];
 let committed=null;const alerts=[];
 const context={
  state:[structuredClone(current.fleet.HP1819)],fleet:[{reg:'HP1819'}],previewData:structuredClone(current),aircraftDirty:new Set(),
  structuredClone,Date,globalThis:null,crypto:{randomUUID:(()=>{let i=0;return()=>`fictional-movement-${++i}`;})()},
  window:{confirm:()=>true,HPInventoryCommit:async next=>{maintenanceParts.protect(current,next);committed=structuredClone(next);}},
  alert:message=>alerts.push(message),
  maintenancePermission:(page,box)=>page==='inventario'&&box==='issues',
  inventoryBalanceIndex:inventory=>({availableByLot:new Map((inventory.lots||[]).map(lot=>[lot.id,Number(lot.quantity||0)])),availableByItem:new Map()}),
  inventoryUnitNeedsReview:()=>false,
  isoFecha:value=>value,aircraftKey:reg=>reg,decodeAircraft:value=>structuredClone(value),
  renderMaintList(){},renderSeguimiento(){},renderBitacoraPedidos(){},updateUndoButtons(){},
  panamaISO:()=> '2026-12-06'
 };
 context.globalThis=context;
 const start=dashboard.indexOf('function ensureMaintenanceIdentifiers('),end=dashboard.indexOf('\nfunction renderMaintList(',start);
 vm.runInNewContext(dashboard.slice(start,end),context);
 assert.equal(await context.confirmInventoryPiece(0,0,0),true,alerts.join(' | '));
 const savedPiece=committed.fleet.HP1819.mantenimiento[0].piezas[0],movement=committed.inventory.movements[0];
 assert.equal(savedPiece.deliveredBy,'Ana Ficticia');assert.equal(savedPiece.receivedBy,'Beto Ficticio');
 assert.equal(movement.deliveredBy,'Ana Ficticia');assert.equal(movement.receivedBy,'Beto Ficticio');
 assert.equal(alerts.length,0);
}

(async()=>{
 testSecurityDashboardAssetUsesFreshCacheKey();
 testCostProjectionIsDefaultDeny();
 testNoCostPermissionCanCreatePieceButCannotWriteCost();
 testLegacyOrderGetsStableIdAndAccountingLink();
 testLegacyModeChangeAssignsIdentifiers();
 await testNoCostEditorCanReceivePiece();
 testClosingOrderWithoutRecordedCostIsBlocked();
 await testHiddenPriceDoesNotBlockValidCloseButServerRejectsMissingPrice();
 await testInventoryIssueUsesSameNormalizedNames();
 console.log('PASS: cost projection is default-deny and explicit access works');
 console.log('PASS: maintenance security changes use fresh public asset cache keys');
 console.log('PASS: no-cost maintenance users can create pieces but cannot write costs');
 console.log('PASS: legacy pieces receive stable IDs and preserve accounting links');
 console.log('PASS: changing a legacy piece mode assigns stable task and piece IDs');
 console.log('PASS: no-cost users can receive an order; closing without a price stays blocked');
 console.log('PASS: hidden existing price closes through server accounting; missing price is rejected');
 console.log('PASS: inventory issue names match the linked piece after normalization');
})().catch(error=>{console.error(error);process.exitCode=1;});

