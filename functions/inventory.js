'use strict';

const list=value=>Array.isArray(value)?value:[];
const copy=value=>JSON.parse(JSON.stringify(value));
const productCatalog=require('./inventory-catalog');
const empty=()=>({version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[],catalogEvents:[],lotDateCorrections:[]});
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const positive=value=>finite(value)&&value>0;
const text=(value,max=240)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
const day=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const latestReceiptDate=lots=>list(lots).map(lot=>lot.receivedAt).filter(day).sort().at(-1)||'';
const receiptLotIds=piece=>Array.isArray(piece?.inventoryReceiptLotIds)?piece.inventoryReceiptLotIds.map(String):piece?.inventoryReceiptLotId?[String(piece.inventoryReceiptLotId)]:[];
const sameIds=(left,right)=>{const a=[...left].sort(),b=[...right].sort();return a.length===b.length&&a.every((id,index)=>id===b[index]);};
const id=value=>typeof value==='string'&&value.length>0&&value.length<=180;
const key=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const recordName=account=>String(account?.profile?.name||account?.name||'').trim().slice(0,120);
const unitNeedsReview=item=>list(item?.unitHistory).some(change=>change?.kind!=='before-stock');
function hasUnitReferences(inventory,item){
 return item.minimumStock!=null||item.stockCountedAt!=null||item.stockCountedByUid!=null||item.legacy===true||list(item.legacySources).length>0||
  list(inventory?.lots).some(row=>row.itemId===item.id)||list(inventory?.movements).some(row=>row.itemId===item.id)||
  list(inventory?.countSessions).some(session=>list(session.entries).some(entry=>entry.itemId===item.id))||
  list(inventory?.reorderRequests).some(request=>request.itemId===item.id);
}
function normalizeInventory(value){
 if(value==null)return empty();
 if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==1||!Array.isArray(value.items)||!Array.isArray(value.lots)||!Array.isArray(value.movements))throw Error('La estructura del inventario no es válida.');
 if(value.countSessions==null)value.countSessions=[];
 if(!Array.isArray(value.countSessions))throw Error('El historial de conteos no es válido.');
 if(value.reorderRequests==null)value.reorderRequests=[];
 if(value.reorderEvents==null)value.reorderEvents=[];
 if(value.aircraftExpenses==null)value.aircraftExpenses=[];
 if(value.catalogEvents==null)value.catalogEvents=[];
 if(value.lotDateCorrections==null)value.lotDateCorrections=[];
 if(!Array.isArray(value.reorderRequests)||!Array.isArray(value.reorderEvents)||!Array.isArray(value.aircraftExpenses)||!Array.isArray(value.catalogEvents)||!Array.isArray(value.lotDateCorrections))throw Error('El historial de reposiciones o gastos de aeronave no es válido.');
 if(value.items.length>3000||value.lots.length>20000||value.movements.length>50000)throw Error('El inventario supera el límite de registros.');
 if(value.countSessions.length>20000||value.reorderRequests.length>20000||value.reorderEvents.length>50000||value.aircraftExpenses.length>50000||value.catalogEvents.length>20000||value.lotDateCorrections.length>20000)throw Error('El historial de inventario supera el límite de registros.');
 return value;
}
function assertUniqueIds(rows,label){const ids=new Set();for(const row of rows){if(!row||typeof row!=='object'||!id(row.id)||ids.has(row.id))throw Error('Hay identificadores repetidos o no válidos en '+label+'.');ids.add(row.id);}return ids;}
function available(lotId,lots,movements){const lot=list(lots).find(row=>row.id===lotId);if(!lot)return 0;return Number(lot.quantity)-list(movements).filter(row=>row.lotId===lotId&&(row.type==='issue'||row.type==='count-adjustment'&&row.adjustmentDirection==='decrease')).reduce((sum,row)=>sum+Number(row.quantity||0),0);}
function itemStock(itemId,inventory){return list(inventory?.lots).filter(lot=>lot.itemId===itemId).reduce((sum,lot)=>sum+available(lot.id,inventory.lots,inventory.movements),0);}
function hasOpenRequest(itemId,inventory){return list(inventory?.reorderRequests).filter(request=>request.itemId===itemId).some(request=>{const received=list(inventory?.lots).filter(lot=>lot.purchaseRequestId===request.id).reduce((sum,lot)=>sum+Number(lot.quantity||0),0),last=list(inventory?.reorderEvents).filter(event=>event.requestId===request.id).at(-1);return last?.type!=='cancelled'&&received<Number(request.quantity||0)-1e-9;});}
function canonicalAircraft(value,data){
 const aircraft=Object.keys(data?.fleet||{}).map(reg=>({key:reg,label:reg.replace(/_/g,'-')}));
 const exact=aircraft.find(row=>key(row.label)===key(value));if(exact)return exact.label;
 const stripped=key(value).replace(/BL$/,'');const alias=aircraft.find(row=>key(row.label)===stripped);return alias?.label||null;
}
function applyLotDateCorrections(beforeData,afterData,account,now=new Date().toISOString()){
 const before=normalizeInventory(beforeData?.inventory),after=normalizeInventory(afterData?.inventory),oldIds=assertUniqueIds(before.lotDateCorrections,'correcciones de fecha de lote');
 assertUniqueIds(after.lotDateCorrections,'correcciones de fecha de lote');
 for(const old of before.lotDateCorrections){const next=after.lotDateCorrections.find(row=>row.id===old.id);if(JSON.stringify(old)!==JSON.stringify(next))throw Error('El historial de correcciones de fecha de lote es inmutable.');}
 const corrections=after.lotDateCorrections.filter(row=>!oldIds.has(row.id));
 if(corrections.length>1)throw Error('Registra una sola corrección de fecha de lote por operación.');
 if(!corrections.length)return afterData;
 if(account?.role!=='Director')throw Error('Solo el Director puede corregir la fecha de un lote de mantenimiento.');
 const correction=corrections[0],fields=['id','lotId','previousDate','newDate'];
 if(Object.keys(correction).some(field=>!fields.includes(field))||Object.keys(correction).length!==fields.length||!id(correction.id)||!id(correction.lotId)||!day(correction.previousDate)||!day(correction.newDate)||correction.previousDate===correction.newDate)throw Error('La corrección de fecha de lote no es válida.');
 const oldLot=before.lots.find(row=>row.id===correction.lotId),lot=after.lots.find(row=>row.id===correction.lotId);
 if(!oldLot||!lot||JSON.stringify(oldLot)!==JSON.stringify(lot)||oldLot.source!=='receipt'||!oldLot.purchaseRequestId||oldLot.receivedAt!==correction.previousDate)throw Error('El lote cambió. Actualiza Inventario antes de corregir su fecha.');
 const request=before.reorderRequests.find(row=>row.id===oldLot.purchaseRequestId),nextRequest=after.reorderRequests.find(row=>row.id===oldLot.purchaseRequestId);
 const requestLots=before.lots.filter(row=>row.purchaseRequestId===request?.id&&row.source==='receipt');
 if(!request||request.source!=='maintenance'||JSON.stringify(request)!==JSON.stringify(nextRequest)||!requestLots.length||before.lots.filter(row=>row.batchId===oldLot.batchId).length!==1)throw Error('La corrección requiere un lote recibido de un pedido de mantenimiento y un lote único en su lote de ingreso.');
 const matches=[];
 for(const [registration,aircraft] of Object.entries(beforeData?.fleet||{}))for(const [taskIndex,task] of list(aircraft?.mantenimiento).entries())for(const [pieceIndex,piece] of list(task?.piezas).entries())if(String(piece?.id||'')===String(request.maintenancePieceId||''))matches.push({registration,aircraft,task,taskIndex,piece,pieceIndex});
 if(matches.length!==1)throw Error('No se encontró una pieza única vinculada a este pedido.');
 const match=matches[0],nextAircraft=afterData?.fleet?.[match.registration],nextTask=list(nextAircraft?.mantenimiento)[match.taskIndex],nextPiece=list(nextTask?.piezas)[match.pieceIndex];
 const requestLotIds=requestLots.map(row=>String(row.id)),pieceLotIds=receiptLotIds(match.piece),explicitPieceLotIds=Array.isArray(match.piece.inventoryReceiptLotIds),legacyReferenceValid=!match.piece.inventoryReceiptLotId||requestLotIds.includes(String(match.piece.inventoryReceiptLotId));
 if(!nextAircraft||!nextTask||!nextPiece||JSON.stringify(match.task)!==JSON.stringify(nextTask)||JSON.stringify(match.piece)!==JSON.stringify(nextPiece)||!nextTask.resuelto||nextPiece.tipo!=='inventario'||nextPiece.estado!=='inventario'||nextPiece.inventoryRequestId!==request.id||explicitPieceLotIds&&!sameIds(pieceLotIds,requestLotIds)||!explicitPieceLotIds&&!legacyReferenceValid||!requestLotIds.includes(String(oldLot.id))||nextPiece.inventoryItemId!==request.itemId||Math.abs(requestLots.reduce((sum,row)=>sum+Number(row.quantity||0),0)-Number(nextPiece.quantity))>1e-9||nextPiece.fecha_recibida!==latestReceiptDate(requestLots)||nextPiece.fecha_consumo!==latestReceiptDate(requestLots)||nextPiece.proveedor!==oldLot.supplier||nextPiece.unitPriceCents!==oldLot.unitPriceCents)throw Error('El lote y la tarea cerrada no coinciden. Actualiza el Apps antes de corregir la fecha.');
 const registrationLabel=registration=>String(registration||'').replace(/_/g,'-');
 if(request.maintenanceTaskId!==String(nextTask.id)||request.maintenancePieceId!==String(nextPiece.id)||key(request.aircraft)!==key(registrationLabel(match.registration)))throw Error('El pedido no corresponde a esta aeronave y tarea.');
 const beforeOrders=Array.isArray(match.aircraft.bitacora_pedidos)?match.aircraft.bitacora_pedidos:match.aircraft.bitacora_pedidos&&typeof match.aircraft.bitacora_pedidos==='object'?Object.values(match.aircraft.bitacora_pedidos):[];
 const afterOrders=Array.isArray(nextAircraft.bitacora_pedidos)?nextAircraft.bitacora_pedidos:nextAircraft.bitacora_pedidos&&typeof nextAircraft.bitacora_pedidos==='object'?Object.values(nextAircraft.bitacora_pedidos):[];
 const beforeOrderMatches=beforeOrders.filter(row=>String(row?.piezaId||'')===String(nextPiece.id)),afterOrderMatches=afterOrders.filter(row=>String(row?.piezaId||'')===String(nextPiece.id));
 if(beforeOrderMatches.length!==1||afterOrderMatches.length!==1||JSON.stringify(beforeOrders)!==JSON.stringify(afterOrders)||beforeOrderMatches[0].fecha_recibida!==latestReceiptDate(requestLots))throw Error('La bitácora del pedido no coincide. Actualiza el Apps antes de corregir la fecha.');
 const movementIds=new Set(list(nextPiece.inventoryMovementIds).map(String)),issueMoves=before.movements.filter(move=>movementIds.has(String(move.id)));
 const requestLotById=new Map(requestLots.map(row=>[String(row.id),row])),targetIssueMoves=issueMoves.filter(move=>String(move.lotId)===String(oldLot.id));
 if(!movementIds.size||issueMoves.length!==movementIds.size||issueMoves.some(move=>move.type!=='issue'||!requestLotById.has(String(move.lotId))||move.maintenancePieceId!==nextPiece.id||move.maintenanceTaskId!==nextTask.id||move.maintenanceDate!==requestLotById.get(String(move.lotId))?.receivedAt)||!targetIssueMoves.length||Math.abs(targetIssueMoves.reduce((sum,move)=>sum+Number(move.quantity||0),0)-Number(oldLot.quantity))>1e-9||Math.abs(issueMoves.reduce((sum,move)=>sum+Number(move.quantity||0),0)-Number(nextPiece.quantity))>1e-9)throw Error('La salida del lote no coincide con la pieza de mantenimiento. No se cambió nada.');
 const nextIssueMoves=after.movements.filter(move=>targetIssueMoves.some(old=>String(old.id)===String(move.id)));
 if(JSON.stringify(targetIssueMoves)!==JSON.stringify(nextIssueMoves))throw Error('No edites movimientos junto con la corrección de fecha. Actualiza Inventario.');
 lot.receivedAt=correction.newDate;
 nextPiece.inventoryReceiptLotIds=requestLotIds;
 if(requestLotIds.length===1)nextPiece.inventoryReceiptLotId=requestLotIds[0];else if(!requestLotIds.includes(String(nextPiece.inventoryReceiptLotId||'')))delete nextPiece.inventoryReceiptLotId;
 const updatedRequestLots=after.lots.filter(row=>row.purchaseRequestId===request.id&&row.source==='receipt'),summaryDate=latestReceiptDate(updatedRequestLots),days=Math.round((Date.parse(summaryDate+'T00:00:00Z')-Date.parse(String(nextPiece.fecha_pedido||'')+'T00:00:00Z'))/86400000);
 nextPiece.fecha_recibida=summaryDate;nextPiece.fecha_consumo=summaryDate;nextPiece.dias_entrega=days;
 const orderIndex=afterOrders.findIndex(row=>String(row?.piezaId||'')===String(nextPiece.id));afterOrders[orderIndex].fecha_recibida=summaryDate;afterOrders[orderIndex].dias=days;
 for(const move of nextIssueMoves)move.maintenanceDate=correction.newDate;
 Object.assign(correction,{requestId:request.id,taskId:String(nextTask.id),pieceId:String(nextPiece.id),aircraft:registrationLabel(match.registration),occurredAt:now,recordedByUid:account?.uid||'',recordedByName:recordName(account)});
 return afterData;
}
function protect(beforeData,afterData,account,now=new Date().toISOString()){
 const before=normalizeInventory(beforeData?.inventory),after=normalizeInventory(afterData?.inventory);
 const oldItems=assertUniqueIds(before.items,'productos'),oldLots=assertUniqueIds(before.lots,'lotes'),oldMovements=assertUniqueIds(before.movements,'movimientos'),oldCountSessions=assertUniqueIds(before.countSessions,'conteos'),oldReorderRequests=assertUniqueIds(before.reorderRequests,'solicitudes de reposición'),oldReorderEvents=assertUniqueIds(before.reorderEvents,'eventos de reposición'),oldAircraftExpenses=assertUniqueIds(before.aircraftExpenses,'gastos de aeronave'),oldCatalogEvents=assertUniqueIds(before.catalogEvents,'eventos del catálogo'),oldLotDateCorrections=assertUniqueIds(before.lotDateCorrections,'correcciones de fecha de lote');
 assertUniqueIds(after.items,'productos');assertUniqueIds(after.lots,'lotes');assertUniqueIds(after.movements,'movimientos');assertUniqueIds(after.countSessions,'conteos');assertUniqueIds(after.reorderRequests,'solicitudes de reposición');assertUniqueIds(after.reorderEvents,'eventos de reposición');assertUniqueIds(after.aircraftExpenses,'gastos de aeronave');assertUniqueIds(after.catalogEvents,'eventos del catálogo');assertUniqueIds(after.lotDateCorrections,'correcciones de fecha de lote');
 const director=account?.role==='Director',name=recordName(account);
 const oldItemIds=new Set(before.items.map(row=>row.id)),oldLotById=new Map(before.lots.map(row=>[row.id,row])),oldMovementById=new Map(before.movements.map(row=>[row.id,row]));
 const newCatalogEvents=after.catalogEvents.filter(row=>!oldCatalogEvents.has(row.id)),catalogMappings=new Map(),catalogEventBySource=new Map();
 for(const source of before.items.filter(row=>row.mergedIntoItemId)){
  const target=before.items.find(row=>row.id===source.mergedIntoItemId);
  if(source.active!==false||!target||target.id===source.id)throw Error('El catálogo contiene una unificación anterior no válida.');
  catalogMappings.set(source.id,target.id);
 }
 if(before.catalogEvents.some(row=>!after.catalogEvents.some(next=>next.id===row.id)))throw Error('El historial de cambios del catálogo es inmutable.');
 for(const old of before.catalogEvents){const next=after.catalogEvents.find(row=>row.id===old.id);if(JSON.stringify(old)!==JSON.stringify(next))throw Error('El historial de cambios del catálogo es inmutable.');}
 if(before.lotDateCorrections.some(row=>!after.lotDateCorrections.some(next=>next.id===row.id)))throw Error('El historial de correcciones de fecha de lote es inmutable.');
 for(const old of before.lotDateCorrections){const next=after.lotDateCorrections.find(row=>row.id===old.id);if(JSON.stringify(old)!==JSON.stringify(next))throw Error('El historial de correcciones de fecha de lote es inmutable.');}
 const newLotDateCorrections=after.lotDateCorrections.filter(row=>!oldLotDateCorrections.has(row.id)),lotDateCorrectionById=new Map(newLotDateCorrections.map(event=>[event.lotId,event]));
 if(newLotDateCorrections.length>1)throw Error('Registra una sola corrección de fecha de lote por operación.');
 for(const event of newLotDateCorrections){const fields=['id','lotId','previousDate','newDate','requestId','taskId','pieceId','aircraft','occurredAt','recordedByUid','recordedByName'],oldLot=before.lots.find(row=>row.id===event.lotId),nextLot=after.lots.find(row=>row.id===event.lotId);if(!director||Object.keys(event).some(field=>!fields.includes(field))||fields.some(field=>!Object.hasOwn(event,field))||!day(event.previousDate)||!day(event.newDate)||event.previousDate===event.newDate||!text(event.requestId,180)||!text(event.taskId,180)||!text(event.pieceId,180)||!text(event.aircraft,40)||typeof event.occurredAt!=='string'||Number.isNaN(Date.parse(event.occurredAt))||event.recordedByUid!==(account?.uid||'')||event.recordedByName!==name||oldLot?.receivedAt!==event.previousDate||nextLot?.receivedAt!==event.newDate||oldLot?.purchaseRequestId!==event.requestId||oldLot?.source!=='receipt')throw Error('La corrección de fecha no está autorizada o no coincide con el lote guardado.');}
 if(newCatalogEvents.length>1)throw Error('Registra una sola baja o unificación de producto por operación.');
 for(const event of newCatalogEvents){
  if(!director)throw Error('Solo el Director puede archivar o unificar productos.');
  if(Object.keys(event).some(field=>!['id','type','sourceItemId','targetItemId'].includes(field)))throw Error('El evento del catálogo contiene campos no permitidos.');
  const source=before.items.find(row=>row.id===event.sourceItemId),target=event.type==='merged'?before.items.find(row=>row.id===event.targetItemId):null;
  if(!source||source.active===false||source.mergedIntoItemId||catalogEventBySource.has(source.id)||!['archived','merged'].includes(event.type))throw Error('La baja o unificación de producto no es válida.');
  if(event.type==='merged'){
   const matched=productCatalog.match(before.items,source.code,source.description,{excludeId:source.id});
   if(!target||target.active===false||target.mergedIntoItemId||matched.ambiguous||matched.item?.id!==target.id)throw Error('El producto relacionado no coincide de forma única por código o nombre. Actualiza el catálogo antes de unificar.');
   if(unitNeedsReview(source)||unitNeedsReview(target)||String(source.unit||'unidad')!==String(target.unit||'unidad')||String(source.traceabilityMode||'none')!==String(target.traceabilityMode||'none'))throw Error('Solo se pueden unificar artículos compatibles con la misma unidad y trazabilidad revisada.');
   catalogMappings.set(source.id,target.id);
  }else{
   if(event.targetItemId!=null)throw Error('Una baja de producto no puede incluir otro artículo de destino.');
   if(itemStock(source.id,before)>1e-9)throw Error('No puedes archivar un producto que mantiene existencia.');
   if(hasOpenRequest(source.id,before))throw Error('No puedes archivar un producto que mantiene un pedido abierto.');
  }
  catalogEventBySource.set(source.id,event);
 }
 for(const sourceId of catalogMappings.keys())productCatalog.repointReferences(afterData,sourceId,after.items.find(row=>row.id===catalogMappings.get(sourceId)));
 if(before.items.some(row=>!after.items.some(next=>next.id===row.id)))throw Error('No se pueden eliminar productos del historial de inventario.');
 if(before.lots.some(row=>!after.lots.some(next=>next.id===row.id)))throw Error('No se pueden eliminar lotes registrados.');
 if(before.movements.some(row=>!after.movements.some(next=>next.id===row.id)))throw Error('No se pueden eliminar movimientos de inventario.');
 if(before.reorderRequests.some(row=>!after.reorderRequests.some(next=>next.id===row.id)))throw Error('No se pueden eliminar solicitudes de reposición.');
 if(before.reorderEvents.some(row=>!after.reorderEvents.some(next=>next.id===row.id)))throw Error('No se pueden eliminar eventos de reposición.');
 if(before.aircraftExpenses.some(row=>!after.aircraftExpenses.some(next=>next.id===row.id)))throw Error('No se pueden eliminar gastos de aeronave registrados.');
 const onlyRelinked=(old,next,field='itemId')=>{if(JSON.stringify(old)===JSON.stringify(next))return true;const sourceId=old?.[field],targetId=catalogMappings.get(sourceId);if(!targetId||next?.[field]!==targetId)return false;const expected=copy(old);expected[field]=targetId;return JSON.stringify(expected)===JSON.stringify(next);};
 for(const old of before.aircraftExpenses){const next=after.aircraftExpenses.find(row=>row.id===old.id);if(!onlyRelinked(old,next))throw Error('Los gastos de aeronave guardados son inmutables.');}
 const existingReferences=new Set([...before.lots.map(row=>row.itemId),...before.movements.map(row=>row.itemId)].filter(Boolean));
 for(const old of before.items){
  const next=after.items.find(row=>row.id===old.id),unitHistory=list(old.unitHistory),submittedHistory=list(next.unitHistory),labelHistory=list(old.unitLabelHistory),submittedLabelHistory=list(next.unitLabelHistory),previousUnit=String(old.unit||'unidad'),nextUnit=String(next.unit||'unidad'),previousLabel=String(old.unitLabel||previousUnit);let nextLabel=String(next.unitLabel??previousLabel).trim();
  const catalogEvent=catalogEventBySource.get(old.id),archiveFields=['archivedAt','archivedByUid','archivedByName','mergedIntoItemId'];
  if(old.active===false&&next.active!==false)throw Error('Un producto archivado no se puede reactivar desde el catálogo.');
  if(catalogEvent){
   if(next.active!==false)throw Error('Confirma la baja del producto en el catálogo.');
   next.active=false;
   if(catalogEvent.type==='merged')next.mergedIntoItemId=catalogEvent.targetItemId;else delete next.mergedIntoItemId;
   next.archivedAt=now;next.archivedByUid=account?.uid||'';next.archivedByName=name;
   after.catalogEvents[after.catalogEvents.findIndex(row=>row.id===catalogEvent.id)]={id:catalogEvent.id,type:catalogEvent.type,sourceItemId:old.id,...(catalogEvent.type==='merged'?{targetItemId:catalogEvent.targetItemId}:{}),occurredAt:now,recordedByUid:account?.uid||'',recordedByName:name};
   const savedEvent=after.catalogEvents.find(row=>row.id===catalogEvent.id);
   savedEvent.sourceCode=old.code;savedEvent.sourceDescription=old.description;
   if(savedEvent.type==='merged'){const target=after.items.find(row=>row.id===savedEvent.targetItemId);savedEvent.targetCode=target.code;savedEvent.targetDescription=target.description;}
  }else if(archiveFields.some(field=>JSON.stringify(old[field])!==JSON.stringify(next[field]))||old.active!==next.active)throw Error('El estado de baja y unificación solo se cambia con un evento auditado del catálogo.');
  if(JSON.stringify(unitHistory)!==JSON.stringify(submittedHistory))throw Error('El historial de cambios de unidad no se puede editar.');
  if(JSON.stringify(labelHistory)!==JSON.stringify(submittedLabelHistory))throw Error('El historial de etiquetas de unidad no se puede editar.');
  if(next.code!==old.code&&existingReferences.has(old.id))throw Error('El código de un producto con movimientos no se puede cambiar.');
  if(nextUnit!==previousUnit){
   if(!director)throw Error('Solo el Director puede cambiar la unidad de un producto.');
   if(unitNeedsReview(old)||hasUnitReferences(before,old))throw Error('La unidad de medida no se puede cambiar cuando hay saldos, mínimos o historial ambiguo. Corrige solo la etiqueta visible o usa una conversión auditada.');
   if(unitHistory.length>=100)throw Error('El producto alcanzó el máximo de cambios de unidad registrados.');
   next.unit=nextUnit;next.unitHistory=[...unitHistory,{kind:'before-stock',previousUnit,newUnit:nextUnit,changedAt:now,changedByUid:account?.uid||'',changedByName:name}];
   if(nextLabel===previousLabel&&previousLabel===previousUnit)nextLabel=nextUnit;
  }else next.unit=previousUnit;
  if(!text(nextLabel,40))throw Error('La etiqueta de unidad debe tener entre 1 y 40 caracteres.');
  if(nextLabel!==previousLabel){
   if(!director)throw Error('Solo el Director puede corregir la etiqueta de unidad.');
   if(unitNeedsReview(old))throw Error('Primero debe revisarse el historial de unidades de este producto.');
   if(labelHistory.length>=100)throw Error('El producto alcanzó el máximo de correcciones de etiqueta registradas.');
   next.unitLabelHistory=[...labelHistory,{previousLabel,newLabel:nextLabel,changedAt:now,changedByUid:account?.uid||'',changedByName:name}];
  }
  next.unitLabel=nextLabel;
  const previousMinimum=old.minimumStock==null?null:old.minimumStock,nextMinimum=next.minimumStock==null?null:next.minimumStock;
  if(unitNeedsReview(old)&&JSON.stringify(previousMinimum)!==JSON.stringify(nextMinimum))throw Error('No se puede cambiar el mínimo hasta revisar la unidad histórica del producto.');
  if(!director&&['legacy','sourceSheet','sourceRow','sourceSheets','sourceRows','sourceDescriptions','legacySources','needsReconciliation','reportedLegacyBalance','stockCountedAt','stockCountedByName','stockCountedByUid'].some(field=>JSON.stringify(old[field])!==JSON.stringify(next[field])))throw Error('Los datos de conciliación del archivo histórico no se pueden modificar.');
 }
 for(const old of before.lots){const next=after.lots.find(row=>row.id===old.id),correction=lotDateCorrectionById.get(old.id);if(!correction&&!onlyRelinked(old,next))throw Error('Los datos de un lote guardado son inmutables. Registra un lote nuevo para corregir la información.');if(correction){const expected=copy(old),targetId=catalogMappings.get(old.itemId);if(targetId)expected.itemId=targetId;expected.receivedAt=correction.newDate;if(JSON.stringify(expected)!==JSON.stringify(next))throw Error('La corrección solo puede cambiar la fecha de recepción del lote.');}}
 for(const old of before.movements){const next=after.movements.find(row=>row.id===old.id),correction=newLotDateCorrections.find(event=>event.pieceId===old.maintenancePieceId&&old.lotId===event.lotId);if(!correction&&!onlyRelinked(old,next))throw Error('Los movimientos guardados son inmutables.');if(correction){const expected=copy(old),targetId=catalogMappings.get(old.itemId);if(targetId)expected.itemId=targetId;expected.maintenanceDate=correction.newDate;if(JSON.stringify(expected)!==JSON.stringify(next))throw Error('La corrección solo puede cambiar la fecha de los movimientos vinculados.');}}
 for(const old of before.countSessions){const next=after.countSessions.find(row=>row.id===old.id);if(JSON.stringify(old)===JSON.stringify(next))continue;const expected=copy(old);for(const entry of expected.entries||[]){const targetId=catalogMappings.get(entry.itemId);if(targetId)entry.itemId=targetId;}if(JSON.stringify(expected)!==JSON.stringify(next))throw Error('Los conteos físicos guardados son inmutables, salvo la referencia auditada de un producto unificado.');}
 for(const old of before.reorderRequests){const next=after.reorderRequests.find(row=>row.id===old.id);if(!onlyRelinked(old,next))throw Error('Las solicitudes de reposición guardadas son inmutables, salvo la referencia auditada de un producto unificado.');}
 for(const old of before.reorderEvents){const next=after.reorderEvents.find(row=>row.id===old.id);if(JSON.stringify(old)!==JSON.stringify(next))throw Error('Los eventos de reposición guardados son inmutables.');}
 const importing=!!after.legacyImport&&!before.legacyImport;
 if(before.legacyImport&&JSON.stringify(before.legacyImport)!==JSON.stringify(after.legacyImport))throw Error('El registro de importación histórica es inmutable.');
 if(importing){
  if(!director)throw Error('Solo el Director puede cargar el inventario histórico.');
  if(before.items.length||before.lots.length||before.movements.length||before.countSessions.length)throw Error('El inventario histórico solo se puede importar una vez y antes de registrar movimientos nuevos.');
  if(!id(after.legacyImport.id)||!text(after.legacyImport.source,180)||after.legacyImport.legacyCostTreatment!=='USD-0.00-by-user-instruction')throw Error('El registro de importación no es válido.');
  const sourceSnapshotDate=day(after.legacyImport.sourceSnapshotDate)?after.legacyImport.sourceSnapshotDate:null;
  after.legacyImport={id:after.legacyImport.id,source:after.legacyImport.source,sourceSnapshotDate,legacyCostTreatment:'USD-0.00-by-user-instruction',importedAt:now,importedByUid:account?.uid||'',importedByName:name};
 }
 const newItems=after.items.filter(row=>!oldItemIds.has(row.id));
 const codes=new Set(before.items.map(row=>key(row.code)));
 for(const item of newItems){
  if(!text(item.code,100)||!text(item.description,240))throw Error('Cada producto necesita código y descripción.');
  if(codes.has(key(item.code))&&!(importing&&item.needsReconciliation===true))throw Error('Ya existe un producto con ese código.');if(!item.needsReconciliation)codes.add(key(item.code));
  if(item.needsReconciliation===true&&!director)throw Error('Solo el Director puede importar productos pendientes de conciliación.');
  if(item.active===false||item.mergedIntoItemId||item.archivedAt||item.archivedByUid||item.archivedByName)throw Error('Un producto nuevo no puede declararse archivado o unificado.');
  item.unitLabel=String(item.unit||'unidad');item.unitLabelHistory=[];
  item.createdAt=now;item.createdByUid=account?.uid||'';item.createdByName=name;
 }
 const itemById=new Map(after.items.map(row=>[row.id,row]));
 const newReorderRequests=after.reorderRequests.filter(row=>!oldReorderRequests.has(row.id));
 const requestById=new Map(after.reorderRequests.map(row=>[row.id,row]));
 const maintenanceRequestPieces=new Set();
 for(const request of newReorderRequests){
  if(!itemById.has(request.itemId)||!positive(request.quantity)||!text(request.reason||'Reposición por mínimo',180))throw Error('La solicitud de reposición necesita producto y cantidad válidos.');
  if(unitNeedsReview(itemById.get(request.itemId)))throw Error('No se puede crear una reposición hasta revisar las unidades históricas del producto.');
  if(request.source!=null&&request.source!=='maintenance')throw Error('El origen de la solicitud no es válido.');
  if(request.source==='maintenance'){
   if(!id(request.maintenanceTaskId)||!id(request.maintenancePieceId)||!day(request.orderDate)||!text(request.aircraft,40)||request.unitPriceCents!=null&&(!Number.isSafeInteger(request.unitPriceCents)||request.unitPriceCents<0)||maintenanceRequestPieces.has(request.maintenancePieceId))throw Error('La solicitud de mantenimiento no contiene datos válidos.');
   const aircraft=canonicalAircraft(request.aircraft,afterData),pieceRow=Object.entries(afterData?.fleet||{}).flatMap(([registration,aircraftData])=>list(aircraftData?.mantenimiento).flatMap(task=>list(task?.piezas).map(piece=>({registration,task,piece})))).find(row=>String(row.piece?.id||'')===request.maintenancePieceId),orderedEvent=after.reorderEvents.find(event=>event.requestId===request.id&&event.type==='ordered');
   if(!aircraft||!pieceRow||pieceRow.piece.inventoryRequestId!==request.id||pieceRow.piece.tipo!=='pedido'||String(pieceRow.task.id||'')!==request.maintenanceTaskId||pieceRow.piece.inventoryItemId!==request.itemId||Number(pieceRow.piece.quantity)!==request.quantity||pieceRow.piece.fecha_pedido!==request.orderDate||key(pieceRow.registration.replace(/_/g,'-'))!==key(aircraft)||request.unitPriceCents!=null&&request.unitPriceCents!==pieceRow.piece.unitPriceCents||!orderedEvent||orderedEvent.supplier!==String(pieceRow.piece.proveedor||'').trim())throw Error('La solicitud de mantenimiento debe coincidir con una pieza y su proveedor en la aeronave.');
   const matchedProduct=productCatalog.match(before.items,pieceRow.piece.code,pieceRow.piece.nombre);
   if(matchedProduct.ambiguous)throw Error('El nombre o código de la pieza coincide con varios artículos del inventario. Revisa el catálogo antes de pedirla.');
   if(matchedProduct.item&&matchedProduct.item.id!==request.itemId)throw Error('La solicitud debe vincularse al artículo existente que coincide por código o nombre.');
   request.aircraft=aircraft;maintenanceRequestPieces.add(request.maintenancePieceId);
  }
  request.reason=String(request.reason||'Reposición por mínimo').trim().slice(0,180);request.createdAt=now;request.createdByUid=account?.uid||'';request.createdByName=name;
 }
 const newReorderEvents=after.reorderEvents.filter(row=>!oldReorderEvents.has(row.id)),eventsByRequest=new Map();
 for(const event of after.reorderEvents){if(!eventsByRequest.has(event.requestId))eventsByRequest.set(event.requestId,[]);eventsByRequest.get(event.requestId).push(event);}
 for(const event of newReorderEvents){
  const request=requestById.get(event.requestId),item=request&&itemById.get(request.itemId),history=eventsByRequest.get(event.requestId)||[],prior=history.slice(0,history.indexOf(event)),previous=prior.at(-1)?.type||'requested',received=after.lots.filter(lot=>lot.purchaseRequestId===event.requestId).reduce((sum,lot)=>sum+Number(lot.quantity||0),0);
  if(!request||!item||!['ordered','cancelled'].includes(event.type)||!text(event.supplier||'Pendiente',180)||event.reference!=null&&event.reference!==''&&!text(event.reference,120))throw Error('El evento de reposición no es válido.');
  if(unitNeedsReview(item))throw Error('No se puede modificar una reposición hasta revisar las unidades históricas del producto.');
  const requestLots=after.lots.filter(lot=>lot.purchaseRequestId===event.requestId),hasOnlyNewReceiptLots=requestLots.length>0&&requestLots.every(lot=>!oldLots.has(lot.id)&&lot.source==='receipt'),
   atomicMaintenanceReceipt=event.type==='ordered'&&previous==='requested'&&request.source==='maintenance'&&newReorderRequests.some(row=>row.id===request.id)&&maintenanceRequestPieces.has(request.maintenancePieceId)&&!before.lots.some(lot=>lot.purchaseRequestId===request.id)&&hasOnlyNewReceiptLots&&Math.abs(received-request.quantity)<=1e-9;
  if(event.type==='ordered'&&(previous!=='requested'||received>1e-9&&!atomicMaintenanceReceipt))throw Error('Solo se puede marcar como pedido una solicitud pendiente.');
  if(event.type==='cancelled'&&(!['requested','ordered'].includes(previous)||received>1e-9))throw Error('No se puede cancelar una solicitud que ya tiene recepción.');
  event.supplier=String(event.supplier||'Pendiente').trim().slice(0,180);event.reference=String(event.reference||'').trim().slice(0,120);event.occurredAt=now;event.recordedByUid=account?.uid||'';event.recordedByName=name;
 }
 const newCountSessions=after.countSessions.filter(row=>!oldCountSessions.has(row.id)),countSessionById=new Map();
 if(newCountSessions.length>1)throw Error('Guarda un solo conteo físico por operación.');
 for(const session of newCountSessions){
  if(!director)throw Error('Solo el Director puede registrar un conteo físico.');
  if(!Array.isArray(session.entries)||!session.entries.length||session.entries.length>after.items.length)throw Error('El conteo físico no contiene una lista válida de productos.');
  const seen=new Set();
  for(const entry of session.entries){
   const item=itemById.get(entry.itemId);
   if(unitNeedsReview(item))throw Error('No se puede contar un producto hasta revisar sus unidades históricas.');
   if(!item||seen.has(entry.itemId)||!finite(entry.previousQuantity)||entry.previousQuantity<0||!finite(entry.countedQuantity)||entry.countedQuantity<0||!finite(entry.delta)||Math.abs(entry.delta-(entry.countedQuantity-entry.previousQuantity))>1e-9||Math.abs(entry.previousQuantity-itemStock(entry.itemId,before))>1e-9)throw Error('Las cantidades del conteo no coinciden con las existencias guardadas. Actualiza la página e inténtalo de nuevo.');
   seen.add(entry.itemId);entry.code=item.code;item.stockCountedAt=now;item.stockCountedByUid=account?.uid||'';item.stockCountedByName=name;if(!/^SIN-CODIGO-/i.test(String(item.code||'')))item.needsReconciliation=false;
  }
  const activeItems=after.items.filter(item=>item.active!==false);
  if(seen.size!==activeItems.length||activeItems.some(item=>!seen.has(item.id)))throw Error('El conteo debe incluir todos los productos activos.');
  session.countedAt=now;session.countedByUid=account?.uid||'';session.countedByName=name;
  countSessionById.set(session.id,session);
 }
 const newLots=after.lots.filter(row=>!oldLots.has(row.id));
 const receiptBatches=new Map();
 for(const lot of newLots){
  const source=lot.source||'receipt',unitItem=itemById.get(lot.itemId);
  if(unitItem&&unitNeedsReview(unitItem))throw Error('No se pueden registrar entradas hasta revisar las unidades históricas del producto.');
  if(source==='physical-count'){
   const session=countSessionById.get(lot.countSessionId),entry=session?.entries.find(row=>row.itemId===lot.itemId);
   if(!director||!entry||entry.delta<=0||!positive(lot.quantity)||Math.abs(lot.quantity-entry.delta)>1e-9||!itemById.has(lot.itemId))throw Error('El saldo del conteo físico no es válido.');
   lot.source=source;lot.lotNumber=String(lot.lotNumber||('CONTEO-'+session.id.slice(0,12))).slice(0,80);lot.receivedAt=now.slice(0,10);lot.supplier=null;lot.totalCostCents=0;lot.unitPriceCents=0;lot.unitCostCents=0;lot.receivedByUid=account?.uid||'';lot.receivedByName=name;lot.createdAt=now;lot.createdByUid=account?.uid||'';lot.createdByName=name;
   continue;
  }
  if(source==='legacy-opening'){
   if(!director||!importing||!positive(lot.quantity)||!itemById.has(lot.itemId))throw Error('El saldo histórico importado no es válido.');
   lot.source=source;lot.lotNumber=String(lot.lotNumber||('SALDO-'+lot.id.slice(-40))).slice(0,80);lot.receivedAt=null;lot.supplier=null;lot.totalCostCents=0;lot.unitPriceCents=0;lot.unitCostCents=0;lot.receivedByUid=account?.uid||'';lot.receivedByName=name;lot.createdAt=now;lot.createdByUid=account?.uid||'';lot.createdByName=name;
   continue;
  }
  const expectedLineTotal=Number.isFinite(lot.quantity)&&Number.isSafeInteger(lot.unitPriceCents)?Math.round(lot.quantity*lot.unitPriceCents):NaN;
  const item=itemById.get(lot.itemId),condition=lot.condition||null;
  if(source!=='receipt'||!item||!day(lot.receivedAt)||!text(lot.supplier,180)||!positive(lot.quantity)||!Number.isSafeInteger(lot.unitPriceCents)||lot.unitPriceCents<0||!Number.isSafeInteger(expectedLineTotal)||!Number.isSafeInteger(lot.totalCostCents)||lot.totalCostCents!==expectedLineTotal||!id(lot.batchId)||!Number.isSafeInteger(lot.batchTotalCents)||lot.batchTotalCents<0||before.lots.some(row=>row.batchId===lot.batchId)||lot.lotNumber!=null&&lot.lotNumber!==''&&!text(lot.lotNumber,80)||lot.manufacturerLot!=null&&lot.manufacturerLot!==''&&!text(lot.manufacturerLot,120)||condition!=null&&!['serviceable','unserviceable','quarantine'].includes(condition)||lot.expiresAt!=null&&lot.expiresAt!==''&&!day(lot.expiresAt)||lot.certificateReference!=null&&lot.certificateReference!==''&&!text(lot.certificateReference,180))throw Error('Cada artículo del lote necesita cantidad, precio unitario y un subtotal válido.');
  if(item.traceabilityMode==='batch'&&(!text(lot.manufacturerLot,120)||!['serviceable','unserviceable','quarantine'].includes(condition)))throw Error('Este producto requiere número de lote del fabricante y condición de recepción.');
  if(lot.purchaseRequestId!=null&&(!id(lot.purchaseRequestId)||!requestById.has(lot.purchaseRequestId)))throw Error('La recepción debe corresponder a una solicitud existente.');
  lot.source='receipt';lot.lotNumber=String(lot.lotNumber||('LOTE-'+lot.batchId.slice(0,8).toUpperCase())).slice(0,80);lot.totalCostCents=expectedLineTotal;lot.unitCostCents=lot.totalCostCents/lot.quantity;lot.receivedByUid=account?.uid||'';lot.receivedByName=name;lot.createdAt=now;lot.createdByUid=account?.uid||'';lot.createdByName=name;
  const batch=receiptBatches.get(lot.batchId)||{batchTotalCents:lot.batchTotalCents,receivedAt:lot.receivedAt,supplier:lot.supplier,lotNumber:lot.lotNumber,lineTotalCents:0};
  if(batch.batchTotalCents!==lot.batchTotalCents||batch.receivedAt!==lot.receivedAt||batch.supplier!==lot.supplier||batch.lotNumber!==lot.lotNumber)throw Error('Los artículos del lote deben compartir fecha, proveedor, referencia y total.');
  batch.lineTotalCents+=lot.totalCostCents;receiptBatches.set(lot.batchId,batch);
 }
 for(const batch of receiptBatches.values())if(!Number.isSafeInteger(batch.lineTotalCents)||batch.lineTotalCents!==batch.batchTotalCents)throw Error('El total del lote no coincide con la suma de sus artículos.');
 for(const request of after.reorderRequests){
  const item=itemById.get(request.itemId);if(unitNeedsReview(item))continue;
  const requestedLots=after.lots.filter(lot=>lot.purchaseRequestId===request.id),received=requestedLots.reduce((sum,lot)=>sum+Number(lot.quantity||0),0),ordered=eventsByRequest.get(request.id)?.some(event=>event.type==='ordered'),cancelled=eventsByRequest.get(request.id)?.at(-1)?.type==='cancelled';
  if(requestedLots.some(lot=>lot.itemId!==request.itemId||lot.source!=='receipt')||received>request.quantity+1e-9)throw Error('Las recepciones superan la cantidad solicitada o no corresponden al producto.');
  if(received>1e-9&&!ordered||received>1e-9&&cancelled)throw Error('Primero registra el pedido antes de recibir la reposición.');
 }
 for(const item of after.items){
  if(unitNeedsReview(item))continue;
  const open=after.reorderRequests.filter(request=>request.itemId===item.id&&!newReorderEvents.some(event=>event.requestId===request.id&&event.type==='cancelled')&&eventsByRequest.get(request.id)?.at(-1)?.type!=='cancelled').filter(request=>after.lots.filter(lot=>lot.purchaseRequestId===request.id).reduce((sum,lot)=>sum+Number(lot.quantity||0),0)<request.quantity-1e-9);
  if(open.length>1&&open.some(request=>newReorderRequests.some(created=>created.id===request.id&&created.source!=='maintenance')))throw Error('Ya existe una solicitud de reposición abierta para este producto.');
 }
 const newAircraftExpenses=after.aircraftExpenses.filter(row=>!oldAircraftExpenses.has(row.id));
 for(const expense of newAircraftExpenses){
  const expectedCost=Number.isFinite(expense.quantity)&&Number.isSafeInteger(expense.unitPriceCents)?Math.round(expense.quantity*expense.unitPriceCents):NaN;
  const aircraft=canonicalAircraft(expense.aircraft,afterData);
  if(expense.type!=='aircraft-purchase'||expense.itemId!==null||!text(expense.description,240)||!positive(expense.quantity)||!text(expense.unit,40)||!day(expense.maintenanceDate)||expense.occurredAt!==expense.maintenanceDate||!text(expense.supplier,180)||!Number.isSafeInteger(expense.unitPriceCents)||expense.unitPriceCents<0||!Number.isSafeInteger(expectedCost)||expense.costCents!==expectedCost||!text(expense.maintenanceTaskId,180)||!text(expense.maintenancePieceId,180)||!text(expense.maintenanceReference,180)||!aircraft)throw Error('El gasto de una pieza recibida no es válido.');
  expense.aircraft=aircraft;expense.currency='USD';expense.recordedAt=now;expense.recordedByUid=account?.uid||'';expense.recordedByName=name;
 }
 const newMovements=after.movements.filter(row=>!oldMovements.has(row.id));
 const processedMovements=new Set(before.movements.map(row=>row.id));
 const validAircraft=new Set(Object.keys(afterData?.fleet||{}).map(reg=>key(reg.replace(/_/g,'-'))));
 for(const movement of newMovements){
  if(movement.type==='count-adjustment'){
   const item=itemById.get(movement.itemId);if(unitNeedsReview(item))throw Error('No se puede ajustar un producto hasta revisar sus unidades históricas.');
   const session=countSessionById.get(movement.countSessionId),entry=session?.entries.find(row=>row.itemId===movement.itemId),lot=after.lots.find(row=>row.id===movement.lotId);
   if(!director||!session||!entry||entry.delta>=0||movement.adjustmentDirection!=='decrease'||!positive(movement.quantity)||!itemById.has(movement.itemId)||!lot||lot.itemId!==movement.itemId||!oldLots.has(lot.id))throw Error('El ajuste del conteo físico no es válido.');
   movement.legacy=false;movement.recordedAt=now;movement.recordedByUid=account?.uid||'';movement.recordedByName=name;movement.unitCostCentsSnapshot=Number.isFinite(lot.unitCostCents)?lot.unitCostCents:null;
   if(Number.isFinite(lot.unitCostCents)){
    const earlier=after.movements.filter(row=>processedMovements.has(row.id)&&(row.type==='issue'||row.type==='count-adjustment'&&row.adjustmentDirection==='decrease')&&row.lotId===lot.id),used=earlier.reduce((sum,row)=>sum+Number(row.quantity||0),0),spent=earlier.reduce((sum,row)=>sum+(Number.isFinite(row.costCents)?row.costCents:0),0),remainingCents=Math.max(0,Number(lot.totalCostCents)-spent),consumed=used+movement.quantity;
    movement.costCents=consumed>=Number(lot.quantity)-1e-9?remainingCents:Math.min(remainingCents,Math.round(movement.quantity*lot.unitCostCents));
   }else movement.costCents=null;
   movement.currency='USD';movement.adjustmentReason='physical-count';processedMovements.add(movement.id);continue;
  }
  if(movement.type==='legacy-issue'||movement.type==='legacy-receipt'||movement.type==='legacy-adjustment'){
   if(!director||!importing||(!itemById.has(movement.itemId)&&movement.itemId!=null)||!positive(movement.quantity)||(movement.occurredAt!=null&&movement.occurredAt!==''&&!day(movement.occurredAt))||typeof movement.aircraft!=='string'&&movement.aircraft!==null||movement.type==='legacy-adjustment'&&movement.aircraft!==null)throw Error('El movimiento histórico importado no es válido.');
   movement.legacy=true;movement.lotId=null;movement.unitCostCents=0;movement.costCents=0;movement.currency='USD';movement.recordedAt=now;movement.recordedByUid=account?.uid||'';movement.recordedByName=name;
   if(movement.aircraft){const normalized=canonicalAircraft(movement.aircraft,afterData);movement.aircraft=normalized;}
   continue;
  }
  if(movement.type!=='issue'||!itemById.has(movement.itemId)||!id(movement.lotId)||!positive(movement.quantity)||!text(movement.deliveredBy,120)||!text(movement.receivedBy,120)||movement.maintenanceReference!=null&&movement.maintenanceReference!==''&&!text(movement.maintenanceReference,180)||movement.maintenanceTaskId!=null&&!id(movement.maintenanceTaskId)||movement.maintenancePieceId!=null&&!id(movement.maintenancePieceId)||movement.maintenanceDate!=null&&!day(movement.maintenanceDate))throw Error('La entrega necesita producto, lote, cantidad, quién entrega y quién recibe.');
  const item=itemById.get(movement.itemId),missingCode=/^SIN-CODIGO-/i.test(String(item.code||''));if(unitNeedsReview(item))throw Error('No se puede entregar este producto hasta revisar sus unidades históricas.');if(item.active===false||item.needsReconciliation===true||missingCode)throw Error('Ese producto está desactivado o pendiente de conciliación y no se puede entregar. Registra su conteo actual primero.');
  const lot=after.lots.find(row=>row.id===movement.lotId);
  if(!lot||lot.itemId!==movement.itemId)throw Error('El lote seleccionado no corresponde al producto.');
  if(['unserviceable','quarantine'].includes(lot.condition))throw Error('El lote está en condición no utilizable y no se puede entregar.');
  const aircraft=canonicalAircraft(movement.aircraft,afterData);if(!aircraft||!validAircraft.has(key(aircraft)))throw Error('Selecciona una aeronave registrada en el Apps HP.');movement.aircraft=aircraft;
  const remaining=available(lot.id,after.lots,after.movements.filter(row=>row.id!==movement.id));
  if(movement.quantity>remaining+1e-9)throw Error('El lote no tiene suficiente existencia. Actualiza el inventario e intenta de nuevo.');
  movement.issuedAt=now;movement.recordedByUid=account?.uid||'';movement.recordedByName=name;movement.unitCostCentsSnapshot=Number.isFinite(lot.unitCostCents)?lot.unitCostCents:null;
  if(Number.isFinite(lot.unitCostCents)){
   const earlier=after.movements.filter(row=>processedMovements.has(row.id)&&(row.type==='issue'||row.type==='count-adjustment'&&row.adjustmentDirection==='decrease')&&row.lotId===lot.id),used=earlier.reduce((sum,row)=>sum+Number(row.quantity||0),0),spent=earlier.reduce((sum,row)=>sum+(Number.isFinite(row.costCents)?row.costCents:0),0),remainingCents=Math.max(0,Number(lot.totalCostCents)-spent),consumed=used+movement.quantity;
   movement.costCents=consumed>=Number(lot.quantity)-1e-9?remainingCents:Math.min(remainingCents,Math.round(movement.quantity*lot.unitCostCents));
  }else movement.costCents=null;
  movement.currency='USD';delete movement.occurredAt;
  processedMovements.add(movement.id);
 }
 for(const session of newCountSessions)for(const entry of session.entries){
  const added=newLots.filter(lot=>lot.source==='physical-count'&&lot.countSessionId===session.id&&lot.itemId===entry.itemId).reduce((sum,lot)=>sum+Number(lot.quantity||0),0),removed=newMovements.filter(move=>move.type==='count-adjustment'&&move.countSessionId===session.id&&move.itemId===entry.itemId).reduce((sum,move)=>sum+Number(move.quantity||0),0);
  if(Math.abs(added-Math.max(0,entry.delta))>1e-9||Math.abs(removed-Math.max(0,-entry.delta))>1e-9)throw Error('Los movimientos de ajuste no coinciden con el conteo guardado.');
 }
 for(const lot of after.lots){
  if(!itemById.has(lot.itemId))throw Error('Hay un lote vinculado a un producto inexistente.');
  if(!positive(lot.quantity))throw Error('La cantidad de un lote debe ser mayor que cero.');
  const remaining=available(lot.id,after.lots,after.movements);if(remaining< -1e-9)throw Error('El inventario no puede quedar en negativo.');
 }
 const catalogCodes=new Set();for(const item of after.items){
  if(!text(item.code,100)||!text(item.description,240)||item.unit!=null&&!text(item.unit,40)||item.unitLabel!=null&&!text(item.unitLabel,40)||item.unitLabelHistory!=null&&!Array.isArray(item.unitLabelHistory))throw Error('El catálogo tiene un producto incompleto.');
  if(item.minimumStock!=null&&(!finite(item.minimumStock)||item.minimumStock<0)||item.traceabilityMode!=null&&!['none','batch'].includes(item.traceabilityMode))throw Error('El mínimo o la trazabilidad del producto no son válidos.');
  const normalizedCode=key(item.code);if(!normalizedCode||catalogCodes.has(normalizedCode))throw Error('El catálogo tiene códigos de producto repetidos o no válidos.');catalogCodes.add(normalizedCode);
  const stock=after.lots.filter(lot=>lot.itemId===item.id).reduce((sum,lot)=>sum+available(lot.id,after.lots,after.movements),0);
  if(item.active===false&&stock>1e-9)throw Error('No puedes desactivar un producto que mantiene existencia.');
 }
 return afterData;
}

module.exports={empty,normalizeInventory,canonicalAircraft,available,unitNeedsReview,applyLotDateCorrections,protect};
