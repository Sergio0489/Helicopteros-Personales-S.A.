(function(root){
'use strict';

const SERVICE_TYPES=['instruction','charter','partner','demo','exam'];
const SERVICE_LABELS={instruction:'Instrucción',charter:'Chárter',partner:'Socio',demo:'Demo',exam:'Examen'};
const DEFAULT_FUEL_TYPES=[{id:'jet-fuel',name:'Jet Fuel'},{id:'avgas',name:'AVGAS'}];
const list=value=>Array.isArray(value)?value:[];
const aircraftKey=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const validCents=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000000;
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
const validInstant=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const validPeriod=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function rateRecord(data,registration){
 const key=aircraftKey(registration),matches=Object.entries(data?.school?.rates||{}).filter(([name])=>aircraftKey(name)===key);
 return matches.length===1?matches[0][1]:null;
}
function snapshotRate(record,service){
 const raw=record?.serviceRatesCents?.[service]??(service==='instruction'?record?.cents:undefined);
 if(raw===undefined||raw===null)return null;
 const value=Number(raw);return validCents(value)&&value<=100000000?value:null;
}
function legacyRateAt(record,service,at){
 const snapshots=[...list(record?.history),record].map((row,index)=>({row,index,instant:Date.parse(row?.updatedAt||row?.createdAt||'')})).filter(item=>Number.isFinite(item.instant)).sort((a,b)=>a.instant-b.instant||a.index-b.index);
 if(!snapshots.length)return snapshotRate(record,service);
 const selected=snapshots.filter(item=>item.instant<=at).at(-1);
 return selected?snapshotRate(selected.row,service):null;
}
function configuredRate(data,registration,serviceType='instruction',at=Date.now()){
 const record=rateRecord(data,registration),service=SERVICE_TYPES.includes(serviceType)?serviceType:'instruction',instant=at instanceof Date?at.getTime():typeof at==='number'?at:Date.parse(at);
 if(!record||!Number.isFinite(instant))return null;
 const superseded=new Set(list(record.supersededRateChangeIds).map(String));
 const change=list(record.rateChanges).map((row,index)=>({...row,index,instant:Date.parse(row?.effectiveAt||'')})).filter(row=>row.serviceType===service&&row.id&&!superseded.has(String(row.id))&&Number.isFinite(row.instant)&&row.instant<=instant).sort((a,b)=>a.instant-b.instant||Date.parse(a.createdAt||'')-Date.parse(b.createdAt||'')||a.index-b.index).at(-1);
 if(change)return change.amountCents===null?null:validCents(change.amountCents)&&change.amountCents<=100000000?change.amountCents:null;
 return legacyRateAt(record,service,instant);
}
function rateEverConfigured(record,serviceType){
 const service=SERVICE_TYPES.includes(serviceType)?serviceType:'instruction';
 if(snapshotRate(record,service)!==null)return true;
 if(list(record?.history).some(row=>snapshotRate(row,service)!==null))return true;
 return list(record?.rateChanges).some(row=>row?.serviceType===service&&row?.amountCents!==null&&validCents(row?.amountCents)&&row.amountCents<=100000000);
}
function fuelPriceRecord(data,fuelTypeId){return list(data?.school?.fuelPrices).find(row=>String(row?.id||'')===String(fuelTypeId||''))||null;}
function configuredFuelPriceCents(data,fuelTypeId,at=Date.now()){
 const record=fuelPriceRecord(data,fuelTypeId),instant=at instanceof Date?at.getTime():typeof at==='number'?at:Date.parse(at);if(!record||!Number.isFinite(instant))return null;
 const superseded=new Set(list(record.supersededRateChangeIds).map(String)),change=list(record.rateChanges).map((row,index)=>({...row,index,instant:Date.parse(row?.effectiveAt||'')})).filter(row=>row.id&&!superseded.has(String(row.id))&&Number.isFinite(row.instant)&&row.instant<=instant).sort((a,b)=>a.instant-b.instant||Date.parse(a.createdAt||'')-Date.parse(b.createdAt||'')||a.index-b.index).at(-1);
 return change?(change.amountCents===null?null:validCents(change.amountCents)&&change.amountCents<=10000000?change.amountCents:null):null;
}
function fuelPriceEverConfigured(record){return list(record?.rateChanges).some(row=>row?.amountCents!==null&&validCents(row?.amountCents));}
function applyFuelPriceChanges(records,changes,{createdAt=new Date().toISOString(),createdBy=''}={}){
 if(!validInstant(createdAt)||!Array.isArray(records)||!Array.isArray(changes))throw Error('Los precios de combustible no son válidos.');
 const next=structuredClone(records),ids=new Set(next.map(row=>String(row?.id||'')));
 for(const change of changes){
  if(!change||typeof change.id!=='string'||!change.id||!/^[-a-z0-9]{1,80}$/i.test(change.fuelTypeId||'')||!validInstant(change.effectiveAt)||!(change.amountCents===null||validCents(change.amountCents)&&change.amountCents<=10000000))throw Error('El cambio de precio de combustible no es válido.');
  let row=next.find(item=>String(item?.id||'')===change.fuelTypeId);if(!row){if(ids.has(change.fuelTypeId))throw Error('El tipo de combustible está duplicado.');row={id:change.fuelTypeId,name:String(change.name||'').trim().slice(0,100),rateChanges:[],supersededRateChangeIds:[]};if(!row.name)throw Error('Escribe el nombre del nuevo tipo de combustible.');next.push(row);ids.add(row.id);}
  if(change.name!==undefined&&String(change.name).trim()!==String(row.name||'').trim())throw Error('El nombre de un tipo de combustible ya usado no se puede cambiar.');
  const rateChanges=list(row.rateChanges),superseded=new Set(list(row.supersededRateChangeIds).map(String));if(rateChanges.some(item=>String(item?.id||'')===change.id))throw Error('El identificador del precio ya existe.');
  const effective=Date.parse(change.effectiveAt);for(const old of rateChanges)if(!superseded.has(String(old?.id||''))&&Date.parse(old?.effectiveAt)>=effective&&Date.parse(old?.effectiveAt)<=Date.parse(createdAt))superseded.add(String(old.id));
  row.rateChanges=[...rateChanges,{id:change.id,fuelTypeId:row.id,amountCents:change.amountCents,effectiveAt:change.effectiveAt,createdAt,...(createdBy?{createdBy:String(createdBy).slice(0,160)}:{})}];row.supersededRateChangeIds=[...superseded];
 }
 return next;
}
function fuelHourlyCostCents(data,registration,at=Date.now()){
 const record=rateRecord(data,registration),profile=record?.accounting?.fuelProfile;if(!profile||!Number.isSafeInteger(profile.gallonsPerHour100)||profile.gallonsPerHour100<=0)return null;
 const price=configuredFuelPriceCents(data,profile.fuelTypeId,at);return price===null?null:Math.round(profile.gallonsPerHour100*price/100);
}
function applyRateChanges(record,changes,{createdAt=new Date().toISOString(),createdBy=''}={}){
 if(!validInstant(createdAt)||!Array.isArray(changes))throw Error('El historial de tarifas no es válido.');
 const rateChanges=[...list(record?.rateChanges)],superseded=new Set(list(record?.supersededRateChangeIds).map(String)),ids=new Set(rateChanges.map(row=>String(row?.id||''))),createdAtMs=Date.parse(createdAt);
 for(const change of changes){
  if(!change||typeof change.id!=='string'||!change.id||ids.has(change.id)||!SERVICE_TYPES.includes(change.serviceType)||!validInstant(change.effectiveAt)||!(change.amountCents===null||validCents(change.amountCents)&&change.amountCents<=100000000))throw Error('La modificación de tarifa no es válida.');
  const effectiveAtMs=Date.parse(change.effectiveAt);
  for(const old of rateChanges)if(old.serviceType===change.serviceType&&!superseded.has(String(old.id))&&Date.parse(old.effectiveAt)>=effectiveAtMs&&Date.parse(old.effectiveAt)<=createdAtMs)superseded.add(String(old.id));
  rateChanges.push({...change,createdAt,...(createdBy?{createdBy:String(createdBy).slice(0,160)}:{})});ids.add(change.id);
 }
 return {rateChanges,supersededRateChangeIds:[...superseded]};
}
function serviceTypeOf(row){return SERVICE_TYPES.includes(row?.serviceType)?row.serviceType:row?.operationType==='charter'?'charter':'instruction';}
function obligationRows(data,registration,period){
 if(!validPeriod(period))throw Error('El mes contable no es válido.');
 const start=period+'-01',end=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),0)).toISOString().slice(0,10),record=rateRecord(data,registration)||{},accounting=record.accounting||{};
 const fixed=list(accounting.fixedExpenses).filter(row=>String(row?.name||'').trim()&&validCents(row.amountCents));
 const monthly=list(accounting.monthlyExpenses).filter(row=>String(row?.name||'').trim()&&validCents(row.amountCents));
 const entries=list(data?.school?.registry?.entries).filter(row=>aircraftKey(row?.aircraft)===aircraftKey(registration)&&row.bookStatus==='flown'&&!row.voidedAt&&!row.deletedAt&&typeof row.date==='string'&&row.date>=start&&row.date<=end);
 const serviceSummaries=SERVICE_TYPES.map(serviceType=>{
  const serviceEntries=entries.filter(row=>serviceTypeOf(row)===serviceType);
  const flightHours100=serviceEntries.reduce((sum,row)=>sum+(Number.isSafeInteger(Number(row.hours100))&&Number(row.hours100)>0?Number(row.hours100):0),0);
  const revenueCents=serviceEntries.reduce((sum,row)=>sum+(row.charge===true&&validCents(row.costCents)?row.costCents:0),0);
  const applicableFixed=fixed.filter(row=>!SERVICE_TYPES.includes(row.serviceType)||row.serviceType===serviceType),fuelRows=applicableFixed.filter(row=>String(row.name||'').trim().toLowerCase()==='fuel'),nonFuelRows=applicableFixed.filter(row=>String(row.name||'').trim().toLowerCase()!=='fuel'),legacyFuelRateCents=fuelRows.reduce((sum,row)=>sum+row.amountCents,0),nonFuelRateCents=nonFuelRows.reduce((sum,row)=>sum+row.amountCents,0);
  const fixedCostCents=Math.round(flightHours100*nonFuelRateCents/100)+serviceEntries.reduce((sum,row)=>{const hours=Number.isSafeInteger(Number(row.hours100))&&Number(row.hours100)>0?Number(row.hours100):0;const rate=validCents(row.fuelHourlyCostCents)?row.fuelHourlyCostCents:legacyFuelRateCents;return sum+Math.round(hours*rate/100);},0);
  const fuelHourlyNow=fuelHourlyCostCents(data,registration,Date.now()),fixedPerHourCents=nonFuelRateCents+(fuelHourlyNow??legacyFuelRateCents);
  const monthlyExpenseCents=monthly.filter(row=>row.serviceType===serviceType).reduce((sum,row)=>sum+row.amountCents,0);
  return {serviceType,label:SERVICE_LABELS[serviceType],flightHours100,revenueCents,fixedPerHourCents,fixedCostCents,monthlyExpenseCents,resultCents:revenueCents-fixedCostCents-monthlyExpenseCents};
 });
 const flightHours100=serviceSummaries.reduce((sum,row)=>sum+row.flightHours100,0),revenueCents=serviceSummaries.reduce((sum,row)=>sum+row.revenueCents,0),fixedPerHourCents=fixed.reduce((sum,row)=>sum+row.amountCents,0),fixedCostCents=serviceSummaries.reduce((sum,row)=>sum+row.fixedCostCents,0);
 const rows=monthly.map((row,index)=>({id:'monthly:'+period+':'+row.id,label:row.name,kind:'monthly',serviceType:SERVICE_TYPES.includes(row.serviceType)?row.serviceType:null,amountCents:row.amountCents,sort:'0:'+String(index).padStart(6,'0')}));
 const maintenance=list(data?.inventory?.movements).filter(row=>{const date=String(row?.issuedAt||row?.occurredAt||'').slice(0,10);return row?.type==='issue'&&aircraftKey(row.aircraft)===aircraftKey(registration)&&validDate(date)&&date>=start&&date<=end;});
 let unknownMaintenanceCosts=0;
 for(const row of maintenance){if(!validCents(row.costCents)){unknownMaintenanceCosts++;continue;}const date=String(row.issuedAt||row.occurredAt||'').slice(0,10);rows.push({id:'inventory:'+row.id,label:String(row.description||row.code||'Pieza de Inventario'),kind:'maintenance',amountCents:row.costCents,sort:'1:'+date+':'+row.id});}
 for(const row of list(accounting.maintenanceExpenses).filter(row=>!row.voidedAt&&validDate(row.date)&&row.date>=start&&row.date<=end&&String(row.name||'').trim()&&validCents(row.amountCents)))rows.push({id:'extra:'+row.id,label:row.name,kind:'maintenance',amountCents:row.amountCents,sort:'1:'+row.date+':'+row.id});
 for(const row of list(data?.school?.registry?.entries).filter(row=>aircraftKey(row?.aircraft)===aircraftKey(registration)&&row.bookStatus==='maintenance-entry'&&!row.voidedAt&&!row.deletedAt&&validDate(String(row.date||'').slice(0,10))&&row.date>=start&&row.date<=end&&validCents(row.maintenanceFuelCostCents)&&row.maintenanceFuelCostCents>0))rows.push({id:'maintenance-log:'+row.id,label:'Combustible por mantenimiento · '+String(row.maintenanceType||'Mantenimiento'),kind:'maintenance',amountCents:row.maintenanceFuelCostCents,sort:'1:'+row.date+':'+row.id});
 rows.sort((a,b)=>a.sort.localeCompare(b.sort,'en',{numeric:true}));
 return {period,flightHours100,revenueCents,fixedPerHourCents,fixedCostCents,unknownMaintenanceCosts,serviceSummaries,obligations:rows};
}
function paymentAllocations(data,registration,period,amountCents,existingPayments=[]){
 if(!validCents(amountCents)||amountCents<=0)throw Error('El monto del pago debe ser mayor que cero.');
 const summary=obligationRows(data,registration,period),paid=new Map();
 for(const payment of existingPayments)if(payment?.period===period)for(const allocation of list(payment.allocations))paid.set(allocation.obligationId,(paid.get(allocation.obligationId)||0)+Number(allocation.amountCents||0));
 let left=amountCents;const allocations=[];
 for(const row of summary.obligations){const due=Math.max(0,row.amountCents-(paid.get(row.id)||0));if(!due||!left)continue;const take=Math.min(due,left);allocations.push({obligationId:row.id,amountCents:take});left-=take;}
 if(left)throw Error('El pago supera los gastos pendientes del mes.');
 return allocations;
}
function validateAndProtect(before,after){
 const oldFuelPrices=list(before?.school?.fuelPrices),nextFuelPrices=list(after?.school?.fuelPrices),nextFuelById=new Map(nextFuelPrices.map(row=>[String(row?.id||''),row]));
 if(new Set(nextFuelPrices.map(row=>String(row?.id||''))).size!==nextFuelPrices.length)throw Error('Hay tipos de combustible duplicados.');
 for(const row of nextFuelPrices){if(!row||typeof row.id!=='string'||!/^[-a-z0-9]{1,80}$/i.test(row.id)||!String(row.name||'').trim()||String(row.name).length>100||!Array.isArray(row.rateChanges)||!Array.isArray(row.supersededRateChangeIds))throw Error('Revisa los tipos y precios de combustible.');const ids=new Set();for(const change of row.rateChanges){if(!change||typeof change.id!=='string'||!change.id||ids.has(change.id)||change.fuelTypeId!==row.id||!validInstant(change.effectiveAt)||!validInstant(change.createdAt)||!(change.amountCents===null||validCents(change.amountCents)&&change.amountCents<=10000000)||change.createdBy!==undefined&&(typeof change.createdBy!=='string'||change.createdBy.length>160))throw Error('El historial de precios de combustible no es válido.');ids.add(change.id);}const superseded=list(row.supersededRateChangeIds);if(new Set(superseded.map(String)).size!==superseded.length||superseded.some(id=>!ids.has(String(id))))throw Error('El historial de precios reemplazados no es válido.');}
 if(nextFuelPrices.length<oldFuelPrices.length||oldFuelPrices.some(old=>{const row=nextFuelById.get(String(old.id));if(!row||row.name!==old.name)return true;const beforeChanges=list(old.rateChanges),afterChanges=list(row.rateChanges),beforeSuperseded=list(old.supersededRateChangeIds),afterSuperseded=list(row.supersededRateChangeIds);return afterChanges.length<beforeChanges.length||beforeChanges.some((item,index)=>!same(item,afterChanges[index]))||afterSuperseded.length<beforeSuperseded.length||beforeSuperseded.some((id,index)=>String(id)!==String(afterSuperseded[index]))||afterSuperseded.slice(beforeSuperseded.length).some(id=>!beforeChanges.some(item=>String(item.id)===String(id)));}))throw Error('El historial de precios de combustible se conserva como auditoría.');
 const beforeRates=before?.school?.rates||{},afterRates=after?.school?.rates||{};
 for(const [reg,record]of Object.entries(afterRates)){
  const services=record?.serviceRatesCents;
  if(services!==undefined&&(!services||typeof services!=='object'||Array.isArray(services)||Object.keys(services).some(type=>!SERVICE_TYPES.includes(type)||!validCents(services[type])||services[type]>100000000)))throw Error('La tarifa por tipo de servicio de '+reg+' no es válida.');
  const accounting=record?.accounting||{};
  const rateChanges=list(record?.rateChanges),rateIds=new Set();
  for(const row of rateChanges){if(!row||typeof row.id!=='string'||!row.id||rateIds.has(row.id)||!SERVICE_TYPES.includes(row.serviceType)||!validInstant(row.effectiveAt)||!validInstant(row.createdAt)||!(row.amountCents===null||validCents(row.amountCents)&&row.amountCents<=100000000)||row.createdBy!==undefined&&(typeof row.createdBy!=='string'||row.createdBy.length>160))throw Error('La vigencia de tarifas de '+reg+' no es válida.');rateIds.add(row.id);}
  const supersededIds=list(record?.supersededRateChangeIds);if(new Set(supersededIds.map(String)).size!==supersededIds.length||supersededIds.some(id=>!rateIds.has(String(id))))throw Error('El historial de tarifas reemplazadas de '+reg+' no es válido.');
  for(const kind of ['fixedExpenses','monthlyExpenses'])if(accounting[kind]!==undefined){const rows=list(accounting[kind]),ids=new Set();for(const row of rows){if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||!String(row.name||'').trim()||!validCents(row.amountCents)||row.serviceType!=null&&row.serviceType!==''&&!SERVICE_TYPES.includes(row.serviceType))throw Error('Revisa los gastos configurados para '+reg+'.');ids.add(row.id);}}
 }
 for(const reg of new Set([...Object.keys(beforeRates),...Object.keys(afterRates)])){
  const oldRecord=beforeRates[reg]||{};
  const next=afterRates[reg]||{},oldAccounting=oldRecord?.accounting||{},nextAccounting=next.accounting||{};
  const oldRateChanges=list(oldRecord.rateChanges),nextRateChanges=list(next.rateChanges),oldSuperseded=list(oldRecord.supersededRateChangeIds),nextSuperseded=list(next.supersededRateChangeIds);
  if(nextRateChanges.length<oldRateChanges.length||oldRateChanges.some((row,index)=>!same(row,nextRateChanges[index]))||nextSuperseded.length<oldSuperseded.length||oldSuperseded.some((id,index)=>String(id)!==String(nextSuperseded[index])))throw Error('El historial de tarifas por vigencia se conserva como auditoría.');
  for(const id of nextSuperseded.slice(oldSuperseded.length))if(!nextRateChanges.slice(0,oldRateChanges.length).some(row=>String(row.id)===String(id)))throw Error('Solo se pueden reemplazar vigencias de tarifas existentes.');
  const oldPayments=list(oldAccounting.payments),nextPayments=list(nextAccounting.payments);
  if(nextPayments.length<oldPayments.length||oldPayments.some((row,index)=>!same(row,nextPayments[index])))throw Error('El historial de pagos de aeronaves es inalterable.');
  const oldMaintenance=list(oldAccounting.maintenanceExpenses),nextMaintenance=list(nextAccounting.maintenanceExpenses);
  if(nextMaintenance.length<oldMaintenance.length||oldMaintenance.some((row,index)=>!same(row,nextMaintenance[index])))throw Error('Los gastos adicionales de mantenimiento se conservan como auditoría.');
  const ids=new Set(oldPayments.map(row=>String(row?.id||'')));
  for(const payment of nextPayments.slice(oldPayments.length)){
   if(!payment||typeof payment.id!=='string'||!payment.id||ids.has(payment.id)||!validPeriod(payment.period)||!validDate(payment.date)||payment.date.slice(0,7)!==payment.period||!validCents(payment.amountCents)||payment.amountCents<=0||!Array.isArray(payment.allocations))throw Error('El registro de pago de la aeronave no es válido.');
   const expected=paymentAllocations(after,reg,payment.period,payment.amountCents,nextPayments.slice(0,nextPayments.indexOf(payment)));
   if(!same(payment.allocations,expected))throw Error('El pago no respeta la prioridad de gastos mensuales antes de mantenimiento.');
   ids.add(payment.id);
  }
  const seen=new Set(oldMaintenance.map(row=>String(row?.id||'')));
  for(const row of nextMaintenance.slice(oldMaintenance.length)){
   if(!row||typeof row.id!=='string'||!row.id||seen.has(row.id)||!validDate(row.date)||!String(row.name||'').trim()||!validCents(row.amountCents))throw Error('El gasto adicional de mantenimiento no es válido.');
   seen.add(row.id);
  }
 }
}

const api={SERVICE_TYPES,SERVICE_LABELS,DEFAULT_FUEL_TYPES,aircraftKey,configuredRate,rateEverConfigured,fuelPriceRecord,configuredFuelPriceCents,fuelPriceEverConfigured,applyFuelPriceChanges,fuelHourlyCostCents,applyRateChanges,obligationRows,paymentAllocations,validateAndProtect,validCents,validDate,validInstant,validPeriod};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root)root.HPAircraftAccounting=api;
})(typeof window!=='undefined'?window:null);
