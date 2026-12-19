(function(root){
'use strict';

const SERVICE_TYPES=['instruction','charter','partner','demo','exam'];
const SERVICE_LABELS={instruction:'Instrucción',charter:'Chárter',partner:'Socio',demo:'Demo',exam:'Examen'};
const MONOMOTOR_REGISTRATIONS=['HP-1784','HP-1819','HP-1930','HP-1815','HP-1579','HP-1907'];
const INSTRUCTION_EXPENSE_DEFAULTS=[
 {key:'fuel',name:'Fuel',kind:'fixedExpenses',amountCents:7910},
 {key:'pilot',name:'Piloto',kind:'fixedExpenses',amountCents:3000},
 {key:'bl',name:'BL',kind:'fixedExpenses',amountCents:1000},
 {key:'hangar',name:'Hangar',kind:'monthlyExpenses',amountCents:58300},
 {key:'maintenance',name:'Mantenimiento',kind:'monthlyExpenses',amountCents:142500},
];
const list=value=>Array.isArray(value)?value:[];
const aircraftKey=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const expenseNameKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('es');
const validCents=value=>Number.isSafeInteger(value)&&value>=0&&value<=1000000000;
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;
const validPeriod=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function rateRecord(data,registration){
 const key=aircraftKey(registration),matches=Object.entries(data?.school?.rates||{}).filter(([name])=>aircraftKey(name)===key);
 return matches.length===1?matches[0][1]:null;
}
function configuredRate(data,registration,serviceType='instruction'){
 const record=rateRecord(data,registration),service=SERVICE_TYPES.includes(serviceType)?serviceType:'instruction';
 const raw=record?.serviceRatesCents?.[service]??(service==='instruction'?record?.cents:undefined);if(raw===undefined||raw===null)return null;
 const value=Number(raw);return Number.isSafeInteger(value)&&value>=0&&value<=100000000?value:null;
}
function applyInstructionExpenseDefaults(school){
 if(!school||typeof school!=='object'||Array.isArray(school)||school.rates!=null&&(typeof school.rates!=='object'||Array.isArray(school.rates)))throw Error('No se pudo preparar la contabilidad de aeronaves.');
 const rates=school.rates||{},plans=[];let changedRows=0,changedAircraft=0;
 for(const registration of MONOMOTOR_REGISTRATIONS){
  const matches=Object.entries(rates).filter(([name])=>aircraftKey(name)===aircraftKey(registration));
  if(matches.length>1)throw Error('Hay más de una tarifa para '+registration+'. Revisa los registros antes de aplicar los gastos.');
  const rateKey=matches[0]?.[0]||registration,record=matches[0]?.[1]||{},accounting=record.accounting||{};
  if(accounting.fixedExpenses!=null&&!Array.isArray(accounting.fixedExpenses)||accounting.monthlyExpenses!=null&&!Array.isArray(accounting.monthlyExpenses))throw Error('La lista de gastos de '+registration+' no es válida.');
  let fixedExpenses=list(accounting.fixedExpenses).slice(),monthlyExpenses=list(accounting.monthlyExpenses).slice(),aircraftChanges=0;
  for(const expense of INSTRUCTION_EXPENSE_DEFAULTS){
   const all=[...fixedExpenses.map((row,index)=>({row,index,kind:'fixedExpenses'})),...monthlyExpenses.map((row,index)=>({row,index,kind:'monthlyExpenses'}))];
   const named=all.filter(item=>expenseNameKey(item.row?.name)===expenseNameKey(expense.name));
   if(named.length>1)throw Error('Hay gastos duplicados llamados “'+expense.name+'” en '+registration+'. Corrige esos duplicados antes de aplicar los valores.');
   let updated,current=null;
   if(named.length){
    const existing=named[0];updated={...existing.row,name:expense.name,amountCents:expense.amountCents,serviceType:'instruction'};
    if(existing.kind===expense.kind){const target=expense.kind==='fixedExpenses'?fixedExpenses:monthlyExpenses;target[existing.index]=updated;current=existing.row;}
    else if(existing.kind==='fixedExpenses'){fixedExpenses=fixedExpenses.filter((_,index)=>index!==existing.index);monthlyExpenses.push(updated);}
    else{monthlyExpenses=monthlyExpenses.filter((_,index)=>index!==existing.index);fixedExpenses.push(updated);}
   }else{
    const id='instruction-default-'+aircraftKey(registration).toLowerCase()+'-'+expense.key;
    if(all.some(item=>item.row?.id===id))throw Error('El identificador del gasto '+expense.name+' ya está usado en '+registration+'.');
    updated={id,name:expense.name,amountCents:expense.amountCents,serviceType:'instruction'};
    const target=expense.kind==='fixedExpenses'?fixedExpenses:monthlyExpenses;target.push(updated);
   }
   if(!current||!same(current,updated))aircraftChanges++;
  }
  if(aircraftChanges){changedRows+=aircraftChanges;changedAircraft++;plans.push({rateKey,record,accounting,fixedExpenses,monthlyExpenses});}
 }
 if(changedAircraft){school.rates=rates;for(const plan of plans)rates[plan.rateKey]={...plan.record,accounting:{...plan.accounting,fixedExpenses:plan.fixedExpenses,monthlyExpenses:plan.monthlyExpenses}};}
 return {aircraftCount:MONOMOTOR_REGISTRATIONS.length,changedAircraft,changedRows};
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
  const fixedPerHourCents=fixed.filter(row=>!SERVICE_TYPES.includes(row.serviceType)||row.serviceType===serviceType).reduce((sum,row)=>sum+row.amountCents,0);
  const fixedCostCents=Math.round(flightHours100*fixedPerHourCents/100);
  const monthlyExpenseCents=monthly.filter(row=>row.serviceType===serviceType).reduce((sum,row)=>sum+row.amountCents,0);
  return {serviceType,label:SERVICE_LABELS[serviceType],flightHours100,revenueCents,fixedPerHourCents,fixedCostCents,monthlyExpenseCents,resultCents:revenueCents-fixedCostCents-monthlyExpenseCents};
 });
 const flightHours100=serviceSummaries.reduce((sum,row)=>sum+row.flightHours100,0),revenueCents=serviceSummaries.reduce((sum,row)=>sum+row.revenueCents,0),fixedPerHourCents=fixed.reduce((sum,row)=>sum+row.amountCents,0),fixedCostCents=serviceSummaries.reduce((sum,row)=>sum+row.fixedCostCents,0);
 const rows=monthly.map((row,index)=>({id:'monthly:'+period+':'+row.id,label:row.name,kind:'monthly',serviceType:SERVICE_TYPES.includes(row.serviceType)?row.serviceType:null,amountCents:row.amountCents,sort:'0:'+String(index).padStart(6,'0')}));
 const maintenance=list(data?.inventory?.movements).filter(row=>{const date=String(row?.issuedAt||row?.occurredAt||'').slice(0,10);return row?.type==='issue'&&aircraftKey(row.aircraft)===aircraftKey(registration)&&validDate(date)&&date>=start&&date<=end;});
 let unknownMaintenanceCosts=0;
 for(const row of maintenance){if(!validCents(row.costCents)){unknownMaintenanceCosts++;continue;}const date=String(row.issuedAt||row.occurredAt||'').slice(0,10);rows.push({id:'inventory:'+row.id,label:String(row.description||row.code||'Pieza de Inventario'),kind:'maintenance',amountCents:row.costCents,sort:'1:'+date+':'+row.id});}
 for(const row of list(accounting.maintenanceExpenses).filter(row=>!row.voidedAt&&validDate(row.date)&&row.date>=start&&row.date<=end&&String(row.name||'').trim()&&validCents(row.amountCents)))rows.push({id:'extra:'+row.id,label:row.name,kind:'maintenance',amountCents:row.amountCents,sort:'1:'+row.date+':'+row.id});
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
 const beforeRates=before?.school?.rates||{},afterRates=after?.school?.rates||{};
 for(const [reg,record]of Object.entries(afterRates)){
  const services=record?.serviceRatesCents;
  if(services!==undefined&&(!services||typeof services!=='object'||Array.isArray(services)||Object.keys(services).some(type=>!SERVICE_TYPES.includes(type)||!validCents(services[type])||services[type]>100000000)))throw Error('La tarifa por tipo de servicio de '+reg+' no es válida.');
  const accounting=record?.accounting||{};
  for(const kind of ['fixedExpenses','monthlyExpenses'])if(accounting[kind]!==undefined){const rows=list(accounting[kind]),ids=new Set();for(const row of rows){if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||!String(row.name||'').trim()||!validCents(row.amountCents)||row.serviceType!=null&&row.serviceType!==''&&!SERVICE_TYPES.includes(row.serviceType))throw Error('Revisa los gastos configurados para '+reg+'.');ids.add(row.id);}}
 }
 for(const reg of new Set([...Object.keys(beforeRates),...Object.keys(afterRates)])){
  const oldRecord=beforeRates[reg]||{};
  const next=afterRates[reg]||{},oldAccounting=oldRecord?.accounting||{},nextAccounting=next.accounting||{};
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

const api={SERVICE_TYPES,SERVICE_LABELS,MONOMOTOR_REGISTRATIONS,INSTRUCTION_EXPENSE_DEFAULTS,aircraftKey,configuredRate,applyInstructionExpenseDefaults,obligationRows,paymentAllocations,validateAndProtect,validCents,validDate,validPeriod};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(root)root.HPAircraftAccounting=api;
})(typeof window!=='undefined'?window:null);
