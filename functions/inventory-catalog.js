'use strict';
(()=>{
const list=value=>Array.isArray(value)?value:[];
const codeKey=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
function nameKey(value){
 return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(Boolean)
  .map(token=>token.length>=5&&token.endsWith('s')?token.slice(0,-1):token).join(' ');
}
function match(items,code,name,{excludeId=null}={}){
 const candidates=list(items).filter(item=>item&&item.id!==excludeId&&item.active!==false&&!item.mergedIntoItemId);
 const normalizedCode=codeKey(code);
 if(normalizedCode){
  const matches=candidates.filter(item=>codeKey(item.code)===normalizedCode);
  if(matches.length>1)return {item:null,matches,matchedBy:'code',ambiguous:true};
  if(matches.length===1)return {item:matches[0],matches,matchedBy:'code',ambiguous:false};
 }
 const normalizedName=nameKey(name);
 if(normalizedName){
  const matches=candidates.filter(item=>[item.description,...list(item.sourceDescriptions)].some(label=>nameKey(label)===normalizedName));
  if(matches.length>1)return {item:null,matches,matchedBy:'name',ambiguous:true};
  if(matches.length===1)return {item:matches[0],matches,matchedBy:'name',ambiguous:false};
 }
 return {item:null,matches:[],matchedBy:null,ambiguous:false};
}
function walk(value,visit){
 if(!value||typeof value!=='object')return;
 if(Array.isArray(value)){for(const row of value)walk(row,visit);return;}
 visit(value);
 for(const child of Object.values(value))walk(child,visit);
}
function countReferences(data,itemId){
 const inventory=data?.inventory||{},counts={lots:0,movements:0,reorderRequests:0,aircraftExpenses:0,countEntries:0,maintenancePieces:0};
 for(const field of ['lots','movements','reorderRequests','aircraftExpenses'])counts[field]=list(inventory[field]).filter(row=>row?.itemId===itemId).length;
 for(const session of list(inventory.countSessions))counts.countEntries+=list(session?.entries).filter(entry=>entry?.itemId===itemId).length;
 for(const root of [data?.fleet,data?.undoFleet])walk(root,value=>{if(value.inventoryItemId===itemId)counts.maintenancePieces++;});
 return counts;
}
function repointReferences(data,sourceItemId,targetItem){
 if(!data||!targetItem?.id||sourceItemId===targetItem.id)throw Error('Selecciona dos artículos distintos para unificar.');
 const inventory=data.inventory||{},counts={lots:0,movements:0,reorderRequests:0,aircraftExpenses:0,countEntries:0,maintenancePieces:0};
 for(const field of ['lots','movements','reorderRequests','aircraftExpenses'])for(const row of list(inventory[field]))if(row?.itemId===sourceItemId){row.itemId=targetItem.id;counts[field]++;}
 for(const session of list(inventory.countSessions))for(const entry of list(session?.entries))if(entry?.itemId===sourceItemId){entry.itemId=targetItem.id;counts.countEntries++;}
 for(const root of [data.fleet,data.undoFleet])walk(root,value=>{if(value.inventoryItemId===sourceItemId){value.inventoryItemId=targetItem.id;if(Object.hasOwn(value,'code'))value.code=targetItem.code;if(Object.hasOwn(value,'inventoryItemLabel'))value.inventoryItemLabel=`${targetItem.code} · ${targetItem.description}`;counts.maintenancePieces++;}});
 return counts;
}

const api={codeKey,nameKey,match,countReferences,repointReferences};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof globalThis!=='undefined')globalThis.HPInventoryCatalog=api;
})();
