'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {empty,protect,unitNeedsReview}=require('../functions/inventory');

const DIRECTOR={uid:'director-fixture',role:'Director',profile:{name:'Directora Ficticia'}};
const MANAGER={uid:'manager-fixture',role:'Gerente',profile:{name:'Gerente Ficticio'}};
const NOW='2026-12-04T12:00:00.000Z';

function fixture({item={},lots=[],movements=[],countSessions=[],reorderRequests=[],reorderEvents=[]}={}){
 const inventory=empty();
 inventory.items=[{id:'item-1',code:'FIX-001',description:'Filtro ficticio',unit:'pieza',unitLabel:'pieza',active:true,...item}];
 inventory.lots=structuredClone(lots);
 inventory.movements=structuredClone(movements);
 inventory.countSessions=structuredClone(countSessions);
 inventory.reorderRequests=structuredClone(reorderRequests);
 inventory.reorderEvents=structuredClone(reorderEvents);
 return {inventory,fleet:{HP_TEST:{status:'operativo'}}};
}
function clone(value){return structuredClone(value);}
function attempt(before,mutate,account=DIRECTOR){const after=clone(before);mutate(after);return ()=>protect(before,after,account,NOW);}
const receivedLot={id:'lot-1',itemId:'item-1',source:'receipt',quantity:12,unitPriceCents:250,totalCostCents:3000,unitCostCents:250,batchId:'batch-1',batchTotalCents:3000,receivedAt:'2026-12-01',supplier:'Proveedor ficticio',lotNumber:'FICT-LOT-1'};
const priorIssue={id:'move-1',type:'issue',itemId:'item-1',lotId:'lot-1',quantity:2,costCents:500,unitCostCentsSnapshot:250,aircraft:'HP_TEST',issuedAt:'2026-12-02',recordedByUid:'fixture'};
const reorder={id:'request-1',itemId:'item-1',quantity:20,reason:'Mínimo ficticio',createdAt:'2026-12-01T00:00:00.000Z',createdByUid:'fixture'};

 test('Director corrige solo la etiqueta y conserva saldo, costos, mínimo, reposiciones e historial',()=>{
 const before=fixture({item:{minimumStock:4},lots:[receivedLot],movements:[priorIssue],reorderRequests:[reorder]});
 const original=clone(before.inventory);
 const after=clone(before);after.inventory.items[0].unitLabel='Pieza visible';
 protect(before,after,DIRECTOR,NOW);
 const item=after.inventory.items[0];
 assert.equal(item.unit,'pieza');assert.equal(item.unitLabel,'Pieza visible');
 assert.deepEqual(item.unitLabelHistory,[{previousLabel:'pieza',newLabel:'Pieza visible',changedAt:NOW,changedByUid:DIRECTOR.uid,changedByName:DIRECTOR.profile.name}]);
 assert.equal(item.minimumStock,4);assert.deepEqual(after.inventory.lots,original.lots);assert.deepEqual(after.inventory.movements,original.movements);assert.deepEqual(after.inventory.reorderRequests,original.reorderRequests);assert.deepEqual(after.inventory.reorderEvents,original.reorderEvents);
});

test('Director no puede cambiar la unidad de medida cuando hay lotes o movimientos',()=>{
 const before=fixture({lots:[receivedLot],movements:[priorIssue]});
 assert.throws(attempt(before,after=>{after.inventory.items[0].unit='caja';}),/unidad de medida no se puede cambiar/);
});

test('Director no puede cambiar la unidad si solo hay mínimo, conteo o reposición histórica',()=>{
 const cases=[
  fixture({item:{minimumStock:0}}),
  fixture({item:{stockCountedAt:'2026-12-01T00:00:00.000Z',stockCountedByUid:'fixture'},countSessions:[{id:'count-1',entries:[{itemId:'item-1',previousQuantity:0,countedQuantity:0,delta:0}]}]}),
  fixture({reorderRequests:[reorder]}),
 ];
 for(const before of cases)assert.throws(attempt(before,after=>{after.inventory.items[0].unit='caja';}),/unidad de medida no se puede cambiar/);
});

test('un producto vacío permite fijar su medida una vez y deja auditoría',()=>{
 const before=fixture();const after=clone(before);after.inventory.items[0].unit='caja';
 protect(before,after,DIRECTOR,NOW);
 assert.equal(after.inventory.items[0].unit,'caja');assert.equal(after.inventory.items[0].unitLabel,'caja');
 assert.deepEqual(after.inventory.items[0].unitHistory,[{kind:'before-stock',previousUnit:'pieza',newUnit:'caja',changedAt:NOW,changedByUid:DIRECTOR.uid,changedByName:DIRECTOR.profile.name}]);
 assert.equal(after.inventory.items[0].unitLabelHistory.length,1);
});

test('se pueden corregir varias veces las medidas antes del primer registro físico',()=>{
 const first=fixture();const afterFirst=clone(first);afterFirst.inventory.items[0].unit='caja';protect(first,afterFirst,DIRECTOR,NOW);
 const second=clone(afterFirst);second.inventory.items[0].unit='paquete';protect(afterFirst,second,DIRECTOR,'2026-12-04T13:00:00.000Z');
 assert.equal(second.inventory.items[0].unit,'paquete');assert.equal(second.inventory.items[0].unitLabel,'paquete');
 assert.deepEqual(second.inventory.items[0].unitHistory.map(change=>change.kind),['before-stock','before-stock']);
 assert.equal(second.inventory.items[0].unitLabelHistory.length,2);
});

test('usuarios sin permiso no pueden cambiar ni unidad ni etiqueta visible',()=>{
 const before=fixture({lots:[receivedLot]});
 assert.throws(attempt(before,after=>{after.inventory.items[0].unit='caja';},MANAGER),/Solo el Director/);
 assert.throws(attempt(before,after=>{after.inventory.items[0].unitLabel='Piezas';},MANAGER),/Solo el Director/);
});

test('el historial unitario antiguo sin tipo queda en revisión y no admite operaciones de stock',()=>{
 const before=fixture({item:{unit:'caja',unitLabel:'caja',minimumStock:4,unitHistory:[{previousUnit:'pieza',newUnit:'caja',changedAt:'2026-12-01T00:00:00.000Z'}]},lots:[receivedLot],movements:[priorIssue],reorderRequests:[reorder]});
 assert.equal(unitNeedsReview(before.inventory.items[0]),true);
 const unchanged=clone(before);unchanged.inventory.items[0].description='Descripción corregida';
 assert.doesNotThrow(()=>protect(before,unchanged,MANAGER,NOW),'an unrelated save must not be rejected by old raw request totals');
 assert.equal(unchanged.inventory.items[0].minimumStock,4);assert.deepEqual(unchanged.inventory.lots,before.inventory.lots);assert.deepEqual(unchanged.inventory.movements,before.inventory.movements);assert.deepEqual(unchanged.inventory.reorderRequests,before.inventory.reorderRequests);
 assert.throws(attempt(before,after=>{after.inventory.items[0].unitLabel='caja (corregida)';}),/Primero debe revisarse/);
 assert.throws(attempt(before,after=>{after.inventory.items[0].minimumStock=5;}),/mínimo hasta revisar/);
 assert.throws(attempt(before,after=>{after.inventory.reorderRequests.push({id:'request-2',itemId:'item-1',quantity:1,reason:'fixture'});}),/No se puede crear una reposición/);
});

test('un mínimo antiguo ausente equivale a null y solo un cambio real queda bloqueado',()=>{
 const before=fixture({item:{unitHistory:[{previousUnit:'pieza',newUnit:'caja',changedAt:'2026-12-01T00:00:00.000Z'}]}});
 const after=clone(before);after.inventory.items[0].description='Descripción corregida';after.inventory.items[0].minimumStock=null;
 assert.doesNotThrow(()=>protect(before,after,MANAGER,NOW),'un mínimo sin valor no debe impedir una edición independiente');
 assert.equal(after.inventory.items[0].description,'Descripción corregida');
 assert.throws(attempt(before,next=>{next.inventory.items[0].minimumStock=3;}),/mínimo hasta revisar/);
});

test('un mínimo configurado no bloquea corregir el código cuando no hay lotes ni movimientos',()=>{
 const before=fixture({item:{minimumStock:4}});
 const after=clone(before);after.inventory.items[0].code='FIX-002';
 assert.doesNotThrow(()=>protect(before,after,DIRECTOR,NOW));
 assert.equal(after.inventory.items[0].code,'FIX-002');
});

test('el historial ambiguo bloquea entregas y recepciones nuevas sin modificar los datos guardados',()=>{
 const before=fixture({item:{unit:'caja',unitHistory:[{previousUnit:'pieza',newUnit:'caja'}]},lots:[receivedLot]});
 assert.throws(attempt(before,after=>{after.inventory.movements.push({id:'move-new',type:'issue',itemId:'item-1',lotId:'lot-1',quantity:1,aircraft:'HP_TEST',deliveredBy:'A',receivedBy:'B'});}),/revisar sus unidades históricas/);
 assert.throws(attempt(before,after=>{after.inventory.lots.push({...receivedLot,id:'lot-new',batchId:'batch-new',batchTotalCents:100,quantity:1,unitPriceCents:100,totalCostCents:100});}),/No se pueden registrar entradas/);
});

test('el historial ambiguo bloquea nuevos conteos y eventos de reposición',()=>{
 const before=fixture({item:{unit:'caja',unitHistory:[{previousUnit:'pieza',newUnit:'caja'}]},reorderRequests:[reorder]});
 assert.throws(attempt(before,after=>{after.inventory.countSessions.push({id:'count-new',entries:[{itemId:'item-1',previousQuantity:0,countedQuantity:2,delta:2}]});}),/No se puede contar/);
 assert.throws(attempt(before,after=>{after.inventory.reorderEvents.push({id:'event-new',requestId:'request-1',type:'ordered',supplier:'Proveedor ficticio',reference:'PO-1'});}),/No se puede modificar una reposición/);
});
