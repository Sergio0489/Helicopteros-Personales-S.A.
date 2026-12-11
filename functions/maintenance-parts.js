'use strict';

const list=value=>Array.isArray(value)?value:value&&typeof value==='object'?Object.values(value):[];
const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const aircraftLabel=registration=>String(registration||'').replace(/_/g,'-');

function taskIndex(data){
 const out=new Map();
 for(const [registration,aircraft] of Object.entries(data?.fleet||{}))for(const [index,task] of list(aircraft?.mantenimiento).entries())if(task&&typeof task==='object')out.set(String(task.id||`legacy-task:${registration}:${index}`),{registration,aircraft,task});
 return out;
}
function pieceIndex(data){
 const out=new Map();
 for(const [taskId,row] of taskIndex(data))for(const piece of list(row.task.piezas))if(piece?.id)out.set(String(piece.id),{...row,taskId:String(taskId),piece});
 return out;
}
function issueForPiece(data,piece){
 const ids=new Set(list(piece.inventoryMovementIds).map(String));
 return list(data?.inventory?.movements).filter(move=>ids.has(String(move.id)));
}
function purchaseMovementFor(data,piece){
 return list(data?.inventory?.movements).find(move=>move.id===piece.purchaseMovementId);
}
function inventoryRequest(data,piece){return list(data?.inventory?.reorderRequests).find(row=>row.id===piece.inventoryRequestId);}
function receivedLots(data,requestId){return list(data?.inventory?.lots).filter(lot=>lot.purchaseRequestId===requestId&&lot.source==='receipt');}
function receiptLotIds(piece){return Array.isArray(piece?.inventoryReceiptLotIds)?piece.inventoryReceiptLotIds.map(String):piece?.inventoryReceiptLotId?[String(piece.inventoryReceiptLotId)]:[];}
function sameIds(left,right){const a=[...left].sort(),b=[...right].sort();return a.length===b.length&&a.every((id,index)=>id===b[index]);}
function latestReceiptDate(lots){return list(lots).map(lot=>lot.receivedAt).filter(validDay).sort().at(-1)||'';}
function available(data,lot){return Number(lot.quantity||0)-list(data?.inventory?.movements).filter(move=>move.lotId===lot.id&&(move.type==='issue'||move.type==='count-adjustment'&&move.adjustmentDirection==='decrease')).reduce((sum,move)=>sum+Number(move.quantity||0),0);}
function issueId(pieceId,index){return `mt-issue:${pieceId}:${index}`;}
function expectedPurchase(row,piece,now,actor){
 const quantity=Number(piece.quantity),unitPriceCents=piece.unitPriceCents;
 return {
  id:'maintenance-order:'+piece.id,type:'aircraft-purchase',itemId:null,
  code:String(piece.code||''),description:String(piece.nombre||''),quantity,
  unit:String(piece.unit||'unidad'),aircraft:aircraftLabel(row.registration),
  supplier:String(piece.proveedor||''),occurredAt:piece.fecha_recibida,maintenanceDate:piece.fecha_recibida,
  maintenanceReference:String(row.task.nombre||row.task.id||'').slice(0,180),maintenanceTaskId:String(row.task.id),maintenancePieceId:String(piece.id),
  unitPriceCents,costCents:Math.round(quantity*unitPriceCents),currency:'USD',recordedAt:now,
  recordedByUid:String(actor?.uid||''),recordedByName:String(actor?.profile?.name||actor?.name||'').slice(0,120)
 };
}

function prepareClose(beforeData,afterData,account={},now=new Date().toISOString(),options={}){
 const beforeTasks=taskIndex(beforeData),afterTasks=taskIndex(afterData);
 const expenses=list(afterData?.inventory?.aircraftExpenses);
 const expensesById=new Map(expenses.map(move=>[String(move.id),move]));
 for(const [taskId,row] of afterTasks){
  const prior=beforeTasks.get(taskId)?.task;
  if(!row.task.resuelto||prior?.resuelto)continue;
  row.task.id ||= taskId;
  for(const [pieceIndex,piece] of list(row.task.piezas).entries()){
   if(piece?.workflowVersion!==1)continue;
   piece.id ||= `legacy-piece:${taskId}:${pieceIndex}`;
   if(!piece.id||String(piece.id).length>160||!String(piece.nombre||'').trim()||String(piece.nombre).trim().length>240)throw Error('Completa el nombre de cada pieza antes de cerrar la tarea.');
   if(piece.tipo==='inventario'){
    const linked=issueForPiece(afterData,piece);
    const quantity=Number(piece.quantity);
    if(!linked.length||linked.length!==list(piece.inventoryMovementIds).length||!Number.isFinite(quantity)||quantity<=0)throw Error('Confirma el descuento del inventario antes de cerrar la tarea de mantenimiento.');
    if(linked.some(move=>move.type!=='issue'||String(move.maintenanceTaskId)!==taskId||String(move.maintenancePieceId)!==String(piece.id)||move.aircraft!==aircraftLabel(row.registration)))throw Error('La pieza no tiene una entrega válida vinculada a esta aeronave y tarea.');
    continue;
   }
   if(piece.tipo!=='pedido')throw Error('Selecciona si la pieza va por pedido o se entrega desde inventario.');
   const quantity=Number(piece.quantity),unitPriceCents=piece.unitPriceCents;
   if(!validDay(piece.fecha_pedido)||!textSupplier(piece.proveedor)||!Number.isFinite(quantity)||quantity<=0)throw Error('Cada pieza por pedido necesita fecha, proveedor y cantidad válidos.');
   if(!Number.isSafeInteger(unitPriceCents)||unitPriceCents<0)throw Error('Un usuario con permiso de costos debe registrar el precio unitario antes de cerrar la tarea.');
   if(piece.estado!=='recibida'||!validDay(piece.fecha_recibida))throw Error('Marca como recibidas todas las piezas pedidas e indica la fecha en que llegaron antes de cerrar la tarea.');
   if(piece.inventoryRequestId){
    if(options.inventoryIssueAllowed===false)throw Error('Tu cargo necesita permiso de entregas de inventario para cerrar esta tarea con una pieza recibida.');
    if(!textSupplier(piece.deliveredBy)||!textSupplier(piece.receivedBy))throw Error('Indica quién entregó y quién recibió la pieza antes de cerrar la tarea.');
    const request=inventoryRequest(afterData,piece),item=list(afterData?.inventory?.items).find(row=>row.id===request?.itemId),lots=receivedLots(afterData,piece.inventoryRequestId),quantity=Number(piece.quantity);
    if(!request||request.source!=='maintenance'||request.maintenanceTaskId!==taskId||request.maintenancePieceId!==piece.id||request.itemId!==piece.inventoryItemId||Number(request.quantity)!==quantity||request.orderDate!==piece.fecha_pedido||request.aircraft!==aircraftLabel(row.registration)||!item)throw Error('El pedido no coincide con la pieza de mantenimiento. Actualiza la página antes de cerrar.');
    const receivedQuantity=lots.reduce((sum,lot)=>sum+Number(lot.quantity||0),0),lotIds=lots.map(lot=>String(lot.id)),declaredLotIds=receiptLotIds(piece);
    const lotReferencesValid=Array.isArray(piece.inventoryReceiptLotIds)?sameIds(declaredLotIds,lotIds):declaredLotIds.every(lotId=>lotIds.includes(lotId));
    if(!lots.length||Math.abs(receivedQuantity-quantity)>1e-9||lots.some(lot=>lot.itemId!==item.id||!validDay(lot.receivedAt)||lot.supplier!==piece.proveedor||lot.unitPriceCents!==unitPriceCents||['unserviceable','quarantine'].includes(lot.condition))||!lotReferencesValid||piece.inventoryReceiptLotId&&!lotIds.includes(String(piece.inventoryReceiptLotId))||piece.fecha_recibida!==latestReceiptDate(lots))throw Error('Registra en Inventario la cantidad completa de esta pieza. Cada lote debe tener su fecha, proveedor y precio válidos antes de cerrar la tarea.');
    piece.inventoryReceiptLotIds=lotIds;
    if(lotIds.length===1)piece.inventoryReceiptLotId=lotIds[0];else if(!lotIds.includes(String(piece.inventoryReceiptLotId||'')))delete piece.inventoryReceiptLotId;
    afterData.inventory ||= {version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[]};afterData.inventory.movements ||= [];const movements=afterData.inventory.movements;let remaining=quantity;const movementIds=[];
    const allocations=lots.slice().sort((a,b)=>String(a.receivedAt||'').localeCompare(String(b.receivedAt||''))||String(a.id).localeCompare(String(b.id)));
    for(const lot of allocations){const availableQuantity=Math.max(0,available(afterData,lot));if(availableQuantity<=1e-9)continue;const amount=Math.min(remaining,availableQuantity);if(amount<=1e-9)continue;const movementId=issueId(piece.id,movementIds.length);if(movements.some(move=>move.id===movementId))throw Error('La entrega de esta pieza ya existe. Actualiza la página antes de cerrar.');movementIds.push(movementId);movements.push({id:movementId,type:'issue',itemId:item.id,lotId:lot.id,quantity:amount,aircraft:aircraftLabel(row.registration),deliveredBy:String(piece.deliveredBy).trim(),receivedBy:String(piece.receivedBy).trim(),maintenanceReference:String(row.task.nombre||row.task.id||'').slice(0,180),maintenanceTaskId:taskId,maintenancePieceId:String(piece.id),maintenanceDate:lot.receivedAt});remaining-=amount;if(remaining<=1e-9)break;}
    if(remaining>1e-9)throw Error('El lote recibido ya no tiene existencia suficiente. Revisa Inventario antes de cerrar la tarea.');
    piece.tipo='inventario';piece.estado='inventario';piece.inventoryMovementIds=movementIds;piece.inventoryItemLabel=`${item.code} · ${item.description}`;piece.unit=item.unitLabel||item.unit||'unidad';piece.fecha_consumo=piece.fecha_recibida;
    const orders=Array.isArray(row.aircraft.bitacora_pedidos)?row.aircraft.bitacora_pedidos:row.aircraft.bitacora_pedidos&&typeof row.aircraft.bitacora_pedidos==='object'?Object.values(row.aircraft.bitacora_pedidos):[];row.aircraft.bitacora_pedidos=orders;
    const entry={id:piece.id,piezaId:piece.id,pieza:piece.nombre,tarea:row.task.nombre,proveedor:piece.proveedor,fecha_pedido:piece.fecha_pedido,fecha_recibida:piece.fecha_recibida,dias:null,quantity,currency:'USD',expenseMovementId:movementIds[0],inventoryMovementIds:movementIds};
    const existingOrder=orders.findIndex(item=>item?.piezaId===piece.id);if(existingOrder<0)orders.push(entry);else orders[existingOrder]=entry;
    continue;
   }
   const movementId='maintenance-order:'+piece.id;
   const expected=expectedPurchase(row,piece,now,account),existing=expensesById.get(movementId);
   if(existing&&!same({...existing,recordedAt:now,recordedByUid:account.uid||'',recordedByName:String(account?.profile?.name||account?.name||'').slice(0,120)},expected))throw Error('El gasto de esta pieza ya existe con datos distintos. Actualiza la página antes de cerrar la tarea.');
   if(!existing){
    afterData.inventory ||= {version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[]};
    afterData.inventory.aircraftExpenses ||= [];
    afterData.inventory.aircraftExpenses.push(expected);
    expensesById.set(movementId,expected);
   }
   piece.purchaseMovementId=movementId;
   const orders=Array.isArray(row.aircraft.bitacora_pedidos)?row.aircraft.bitacora_pedidos:row.aircraft.bitacora_pedidos&&typeof row.aircraft.bitacora_pedidos==='object'?Object.values(row.aircraft.bitacora_pedidos):[];
   row.aircraft.bitacora_pedidos=orders;
   if(!orders.some(entry=>entry?.piezaId===piece.id))orders.push({id:piece.id,piezaId:piece.id,pieza:piece.nombre,tarea:row.task.nombre,proveedor:piece.proveedor,fecha_pedido:piece.fecha_pedido,fecha_recibida:piece.fecha_recibida,dias:null,quantity,currency:'USD',expenseMovementId:movementId});
  }
 }
}

function protect(beforeData,afterData){
 const beforePieces=pieceIndex(beforeData),afterPieces=pieceIndex(afterData),expenseMap=new Map(list(afterData?.inventory?.aircraftExpenses).map(move=>[String(move.id),move]));
 for(const [id,old] of beforePieces){
  const next=afterPieces.get(id);
  if(!next){if(list(old.piece.inventoryMovementIds).length||old.piece.purchaseMovementId||old.piece.inventoryRequestId||old.piece.inventoryReceiptLotId)throw Error('No se puede eliminar una pieza vinculada a un pedido, lote o movimiento de inventario/contabilidad.');continue;}
  if(list(old.piece.inventoryMovementIds).length&&!same(old.piece.inventoryMovementIds,next.piece.inventoryMovementIds))throw Error('La entrega de inventario de una pieza es inmutable.');
  if(list(old.piece.inventoryMovementIds).length&&next.piece.tipo!=='inventario')throw Error('Una pieza descontada del inventario debe conservar su origen.');
  if(old.piece.purchaseMovementId&&old.piece.purchaseMovementId!==next.piece.purchaseMovementId)throw Error('El gasto de una pieza recibida es inmutable.');
  if(old.piece.inventoryRequestId&&old.piece.inventoryRequestId!==next.piece.inventoryRequestId)throw Error('El pedido de una pieza no se puede desvincular del inventario.');
  if(old.piece.inventoryReceiptLotId&&old.piece.inventoryReceiptLotId!==next.piece.inventoryReceiptLotId)throw Error('El lote recibido de una pieza es inmutable.');
  const oldReceiptIds=receiptLotIds(old.piece),nextReceiptIds=receiptLotIds(next.piece);
  if(oldReceiptIds.some(lotId=>!nextReceiptIds.includes(lotId)))throw Error('La trazabilidad de los lotes recibidos de una pieza es inmutable.');
 }
 for(const piece of afterPieces.values()){
  if(piece.piece.inventoryRequestId){
   const request=inventoryRequest(afterData,piece.piece),event=list(afterData?.inventory?.reorderEvents).find(row=>row.requestId===request?.id&&row.type==='ordered'),quantity=Number(piece.piece.quantity);
   if(!request||request.source!=='maintenance'||request.maintenanceTaskId!==piece.taskId||request.maintenancePieceId!==String(piece.piece.id)||request.itemId!==piece.piece.inventoryItemId||Number(request.quantity)!==quantity||request.orderDate!==piece.piece.fecha_pedido||aircraftLabel(request.aircraft)!==aircraftLabel(piece.registration)||!event||event.supplier!==String(piece.piece.proveedor||'').trim()||request.unitPriceCents!=null&&request.unitPriceCents!==piece.piece.unitPriceCents)throw Error('El pedido de mantenimiento no coincide con la pieza, la aeronave o el proveedor.');
   const lots=receivedLots(afterData,request.id),received=lots.reduce((sum,lot)=>sum+Number(lot.quantity||0),0);
   const lotIds=lots.map(lot=>String(lot.id)),declaredLotIds=receiptLotIds(piece.piece),hasReceipt=lots.length>0||declaredLotIds.length>0||Boolean(piece.piece.inventoryReceiptLotId),mustBeComplete=piece.task.resuelto||piece.piece.estado==='recibida'&&hasReceipt;
   if(declaredLotIds.some(lotId=>!lotIds.includes(lotId))||piece.piece.inventoryReceiptLotId&&!lotIds.includes(String(piece.piece.inventoryReceiptLotId)))throw Error('El lote recibido no pertenece al pedido de esta pieza.');
   if(received>quantity+1e-9||lots.some(lot=>lot.itemId!==request.itemId||!validDay(lot.receivedAt)||lot.supplier!==piece.piece.proveedor||lot.unitPriceCents!==piece.piece.unitPriceCents||['unserviceable','quarantine'].includes(lot.condition)))throw Error('Los lotes recibidos deben coincidir con el artículo, proveedor y precio de la pieza, y tener fechas válidas.');
   if(mustBeComplete&&((Array.isArray(piece.piece.inventoryReceiptLotIds)&&!sameIds(declaredLotIds,lotIds))||(declaredLotIds.length&&piece.piece.fecha_recibida!==latestReceiptDate(lots))))throw Error('La lista de lotes o la fecha de última recepción no coincide con Inventario.');
   if(mustBeComplete&&(!validDay(piece.piece.fecha_recibida)||Math.abs(received-quantity)>1e-9||piece.piece.fecha_recibida!==latestReceiptDate(lots)))throw Error('La pieza solo puede marcarse recibida cuando llegó toda la cantidad y la fecha coincide con la última recepción.');
    if(piece.task.resuelto){
    const movements=issueForPiece(afterData,piece.piece),order=list(piece.aircraft.bitacora_pedidos).find(entry=>String(entry?.piezaId||'')===String(piece.piece.id));
    if(piece.piece.tipo!=='inventario'||!movements.length||!sameIds(declaredLotIds,lotIds)||movements.some(move=>!lots.some(lot=>lot.id===move.lotId))||!order||order.expenseMovementId!==movements[0].id||!same(list(order.inventoryMovementIds),list(piece.piece.inventoryMovementIds))||order.pieza!==piece.piece.nombre||order.proveedor!==piece.piece.proveedor||order.fecha_pedido!==piece.piece.fecha_pedido||order.fecha_recibida!==piece.piece.fecha_recibida||Number(order.quantity)!==quantity)throw Error('El pedido recibido debe quedar en la bitácora y descontarse del inventario al cerrar la tarea.');
   }
  }
  const id=piece.piece.purchaseMovementId;
  if(id){const move=expenseMap.get(String(id));if(!move||move.type!=='aircraft-purchase'||String(move.maintenanceTaskId)!==piece.taskId||String(move.maintenancePieceId)!==String(piece.piece.id))throw Error('La pieza no está vinculada a su gasto contable.');}
  const linkedIssues=issueForPiece(afterData,piece.piece),allClaimedIssues=list(afterData?.inventory?.movements).filter(move=>String(move.maintenancePieceId||'')===String(piece.piece.id));
  if(linkedIssues.length){
   const expectedQuantity=Number(piece.piece.quantity),issuedQuantity=linkedIssues.reduce((sum,move)=>sum+Number(move.quantity||0),0);
    const lotsById=new Map(list(afterData?.inventory?.lots).map(lot=>[String(lot.id),lot]));
    if(piece.piece.tipo!=='inventario'||new Set(list(piece.piece.inventoryMovementIds).map(String)).size!==list(piece.piece.inventoryMovementIds).length||allClaimedIssues.length!==linkedIssues.length||!Number.isFinite(expectedQuantity)||Math.abs(issuedQuantity-expectedQuantity)>1e-9||linkedIssues.some(move=>{const expectedDate=piece.piece.inventoryRequestId?lotsById.get(String(move?.lotId))?.receivedAt:piece.piece.fecha_consumo;return !move||move.type!=='issue'||String(move.maintenanceTaskId)!==piece.taskId||String(move.maintenancePieceId)!==String(piece.piece.id)||move.aircraft!==aircraftLabel(piece.registration)||move.itemId!==piece.piece.inventoryItemId||move.maintenanceDate!==expectedDate||move.deliveredBy!==piece.piece.deliveredBy||move.receivedBy!==piece.piece.receivedBy;}))throw Error('La entrega de inventario no coincide con la tarea de mantenimiento.');
  }
  else if(allClaimedIssues.length)throw Error('Hay una entrega de inventario asociada que no está vinculada a la pieza.');
 }
 for(const move of list(afterData?.inventory?.movements))if(move?.maintenanceTaskId!=null||move?.maintenancePieceId!=null){
  if(!move.maintenanceTaskId||!move.maintenancePieceId)throw Error('La entrega de mantenimiento debe vincular tarea y pieza.');
  const row=afterPieces.get(String(move.maintenancePieceId));
  if(!row||String(row.taskId)!==String(move.maintenanceTaskId)||!list(row.piece.inventoryMovementIds).map(String).includes(String(move.id)))throw Error('La entrega de inventario no está vinculada a su pieza de mantenimiento.');
 }
 for(const move of list(afterData?.inventory?.aircraftExpenses))if(move?.type==='aircraft-purchase'){
  const piece=afterPieces.get(String(move.maintenancePieceId));
  if(!piece||piece.piece.purchaseMovementId!==move.id||!piece.task.resuelto||move.aircraft!==aircraftLabel(piece.registration)||move.description!==piece.piece.nombre||move.quantity!==Number(piece.piece.quantity)||move.unitPriceCents!==piece.piece.unitPriceCents||move.supplier!==piece.piece.proveedor||move.maintenanceDate!==piece.piece.fecha_recibida||move.costCents!==Math.round(Number(piece.piece.quantity)*Number(piece.piece.unitPriceCents)))throw Error('El gasto de una pieza no coincide con la orden recibida y cerrada.');
  const order=list(piece.aircraft.bitacora_pedidos).find(entry=>String(entry?.piezaId||'')===String(piece.piece.id));
  if(!order||order.expenseMovementId!==move.id||order.pieza!==piece.piece.nombre||order.proveedor!==piece.piece.proveedor||order.fecha_pedido!==piece.piece.fecha_pedido||order.fecha_recibida!==piece.piece.fecha_recibida||Number(order.quantity)!==Number(piece.piece.quantity))throw Error('El pedido recibido debe permanecer en la bitácora de la aeronave.');
 }
}

function textSupplier(value){return typeof value==='string'&&value.trim().length>0&&value.trim().length<=180;}

module.exports={prepareClose,protect,taskIndex,pieceIndex};
