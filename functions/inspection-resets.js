'use strict';
const {isDeepStrictEqual}=require('node:util');
const history=require('./inspection-history');
function list(value){if(value==null)return [];if(!Array.isArray(value))throw Error('El historial de reinicios de inspección no es válido.');return value;}
function rows(value){if(value==null)return [];if(Array.isArray(value))return value;if(typeof value==='object')return Object.keys(value).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(key=>value[key]);throw Error('La bitácora de horas no es válida.');}
function cents(value){return history.asCents(value);}
function sameCents(left,right){if((left==null||left==='')&&(right==null||right===''))return true;const a=left==null||left===''?0:Number(left),b=right==null||right===''?0:Number(right);return Number.isFinite(a)&&a>=0&&Number.isFinite(b)&&b>=0?Math.round(a*100)===Math.round(b*100):isDeepStrictEqual(left,right);}
function withoutAccum(row){const {acum,...rest}=row||{};return rest;}
function withoutHourAndAccum(row){const {hv,acum,...rest}=row||{};return rest;}
const dualStems=['tacLeft','tacRight','hobbs'];
const dualFields=[...dualStems.flatMap(stem=>[stem+'Previous100',stem+'Current100',stem+'Hours100']),'hobbsMeasuredHours100','hobbsAccountingSource'];
function withoutFields(row,fields){const copy={...row};for(const field of fields)delete copy[field];return copy;}
function meterCents(value){if(value===null||value===undefined||value===''||typeof value==='boolean')return null;const n=Number(value);return Number.isSafeInteger(n)&&n>=0&&n<=9999999?n:null;}
function flightCents(value){return /^\d+(?:\.\d{1,2})?$/.test(String(value??''))?meterCents(Math.round(Number(value)*100)):null;}
function validDualHourCorrection(key,oldAircraft,aircraft,index,oldLogs,newLogs){
 if(String(key).replace(/[^a-z0-9]/gi,'').toUpperCase()!=='HP880BL')return false;
 const before=oldLogs[index],after=newLogs[index],allowed=['hv','acum','fecha',...dualFields];
 if(!isDeepStrictEqual(withoutFields(before,allowed),withoutFields(after,allowed)))return false;
 if(!before.tac_id&&!before.registryId)return false;
 const oldTAC=rows(oldAircraft.bitacora_tac),newTAC=rows(aircraft.bitacora_tac);
 if(oldTAC.length!==newTAC.length)return false;
 const linked=tac=>(before.tac_id?tac.id===before.tac_id:true)&&(before.registryId?tac.registryId===before.registryId:true);
 const matches=oldTAC.map((row,i)=>({row,i})).filter(({row})=>linked(row));
 if(matches.length!==1)return false;
 const ti=matches[0].i,previous=oldTAC[ti],current=newTAC[ti];
 if(!current||!linked(current)||!isDeepStrictEqual(previous.id,current.id)||!isDeepStrictEqual(previous.registryId,current.registryId))return false;
 if(oldTAC.some((row,i)=>i!==ti&&!isDeepStrictEqual(row,newTAC[i])))return false;
 if(!isDeepStrictEqual(withoutFields(previous,['hv','fecha','hour_index','modificaciones',...dualFields]),withoutFields(current,['hv','fecha','hour_index','modificaciones',...dualFields])))return false;
 if(previous.hour_index!==undefined&&previous.hour_index!==index||current.hour_index!==index)return false;
 for(const [log,tac]of [[before,previous],[after,current]]){
  if(log.fecha!==tac.fecha||log.hora!==tac.hora||flightCents(log.hv)===null||flightCents(log.hv)!==flightCents(tac.hv))return false;
  if(dualFields.some(field=>!isDeepStrictEqual(log[field],tac[field])))return false;
  for(const stem of dualStems){
   const prior=meterCents(log[stem+'Previous100']),next=meterCents(log[stem+'Current100']),hours=meterCents(log[stem+'Hours100']);
   if(prior===null||next===null||hours===null||next<prior||stem!=='hobbs'&&next-prior!==hours)return false;
  }
 }
 const measured=after.hobbsCurrent100-after.hobbsPrevious100,accounted=flightCents(after.hv);
 if(dualStems.some(stem=>Number(after[stem+'Current100'])<=Number(after[stem+'Previous100'])))return false;
 if(Number(after.hobbsPrevious100)===Number(before.hobbsPrevious100)&&Number(after.hobbsCurrent100)===Number(before.hobbsCurrent100))return false;
 if(accounted!==measured||meterCents(after.hobbsHours100)!==accounted||meterCents(after.hobbsMeasuredHours100)!==measured)return false;
 if(after.hobbsAccountingSource!==(Number(after.tacLeftHours100)>=Number(after.tacRightHours100)?'left':'right'))return false;
 for(const [stem,fields]of [['tacLeft',['ciclos_totales','helice1_ciclos']],['tacRight',['ciclos_limite','helice2_ciclos']]]){
  const delta=Number(after[stem+'Hours100'])-Number(before[stem+'Hours100']);
  for(const field of fields)if(cents(aircraft[field]??0)-cents(oldAircraft[field]??0)!==delta)return false;
 }
 return true;
}
function hasAnchor(aircraft,limit){
 const field='before'+limit;
 return list(aircraft.bitacora_inspecciones).some(record=>Number.isInteger(record.hour_offset)&&record[ field ]!==undefined&&record[field]!==null&&record[field]!=='')||list(aircraft.bitacora_reinicios_inspeccion).some(record=>Number(record.limitHours)===limit&&history.effectiveOffset(record)!==null&&record.before!==undefined&&record.before!==null&&record.before!=='');
}
function shiftCounterAliases(aircraft,delta){
 const change=Math.round(Number(delta)*100);
 for(const [limit,alias]of [[50,'horas_totales'],[100,'horas_limite']]){
  if(hasAnchor(aircraft,limit))continue;
  const field='horas_acum_'+limit,raw=aircraft[field]??aircraft[alias]??0,next=cents(raw)+change;
  if(next<0)throw Error('La corrección dejaría un acumulado de inspección negativo. Revisa la bitácora.');
  aircraft[field]=(next/100).toFixed(2);aircraft[alias]=aircraft[field];
 }
}
function assertRebuiltHistory(expected,actual){
 const expectedLogs=rows(expected.bitacora_horas),actualLogs=rows(actual.bitacora_horas);
 if(!isDeepStrictEqual(expected.bitacora_inspecciones,list(actual.bitacora_inspecciones))||!isDeepStrictEqual(expected.bitacora_reinicios_inspeccion,list(actual.bitacora_reinicios_inspeccion)))throw Error('El historial de inspecciones debe actualizarse junto con la corrección de la bitácora.');
 if(expectedLogs.length!==actualLogs.length||expectedLogs.some((row,i)=>!isDeepStrictEqual(withoutAccum(row),withoutAccum(actualLogs[i]))||!sameCents(row?.acum,actualLogs[i]?.acum)))throw Error('Los acumulados de la bitácora deben coincidir con las horas recalculadas.');
 for(const [field,alias]of [['horas_acum_50','horas_totales'],['horas_acum_100','horas_limite']])if(!sameCents(expected[field],actual[field])||!sameCents(expected[alias],actual[alias]))throw Error('Los acumulados de inspección deben coincidir con el historial recalculado.');
 if(String(expected.proxima_inspeccion??'')!==String(actual.proxima_inspeccion??''))throw Error('La próxima inspección debe conservarse al corregir las horas.');
}
function protectHistoricalHourChanges(oldAircraft,aircraft,key,role){
 const oldLogs=rows(oldAircraft.bitacora_horas),newLogs=rows(aircraft.bitacora_horas);let index=null,delta=0,deleteRow=false;
 if(oldLogs.length!==newLogs.length){
  if(newLogs.length>oldLogs.length){if(oldLogs.some((row,i)=>!isDeepStrictEqual(row,newLogs[i])))throw Error('Agregar horas no puede modificar filas históricas en el mismo guardado.');return;}
  if(newLogs.length!==oldLogs.length-1)throw Error('Corrige una sola fila de la bitácora por guardado.');
  index=history.findDeletedLogIndex(oldLogs,newLogs);if(index===null)throw Error('No se pudo identificar con seguridad la fila eliminada de la bitácora.');
  deleteRow=true;delta=-Number(oldLogs[index]?.hv??0);
  if(!Number.isFinite(delta))throw Error('La fila eliminada contiene horas no válidas.');
 }else{
  const changed=[];
  for(let i=0;i<oldLogs.length;i++)if(!sameCents(oldLogs[i]?.hv,newLogs[i]?.hv))changed.push(i);
  if(!changed.length)return;
  if(changed.length!==1)throw Error('Corrige una sola fila de horas por guardado.');
  index=changed[0];delta=Number(newLogs[index]?.hv??0)-Number(oldLogs[index]?.hv??0);
  if(!Number.isFinite(delta)||delta===0||delta+Number(oldLogs[index]?.hv??0)<0)throw Error('La corrección de horas no es válida.');
  const dual=String(key).replace(/[^a-z0-9]/gi,'').toUpperCase()==='HP880BL'&&dualFields.some(field=>oldLogs[index]?.[field]!==undefined||newLogs[index]?.[field]!==undefined);
  if(dual&&role!=='Director')throw Error('Solo el Director puede corregir las horas históricas de TAC dual.');
  const verifiedDual=dual&&validDualHourCorrection(key,oldAircraft,aircraft,index,oldLogs,newLogs);
  if(dual&&!verifiedDual)throw Error('La corrección de horas debe coincidir con las lecturas TAC duales vinculadas y verificadas.');
  for(let i=0;i<oldLogs.length;i++)if(!isDeepStrictEqual(withoutHourAndAccum(oldLogs[i]),withoutHourAndAccum(newLogs[i]))&&(i!==index||!verifiedDual))throw Error('Una corrección de horas solo puede cambiar el valor de vuelo de la fila seleccionada o sus lecturas TAC duales vinculadas y verificadas.');
 }
 const expected=structuredClone(oldAircraft);expected.bitacora_horas=oldLogs.map(row=>({...row}));expected.bitacora_inspecciones=list(expected.bitacora_inspecciones).map(row=>({...row}));expected.bitacora_reinicios_inspeccion=list(expected.bitacora_reinicios_inspeccion).map(row=>({...row}));
 history.shiftInspectionSnapshots(expected,index,delta);shiftCounterAliases(expected,delta);
 // Replay starts at the first inspection/reset anchor. Earlier cumulative rows
 // must receive the same delta as the dashboard before that replay begins.
 const nextReset=history.resetEvents(expected,100).map(event=>event.offset).filter(offset=>offset>index).reduce((at,offset)=>Math.min(at,offset),Infinity);
 for(let i=index;i<expected.bitacora_horas.length&&i<nextReset;i++)expected.bitacora_horas[i].acum=(Number(expected.bitacora_horas[i].acum||0)+delta).toFixed(2);
 if(deleteRow){
  for(const inspection of expected.bitacora_inspecciones)if(inspection.hour_offset>index)inspection.hour_offset--;
  for(const reset of expected.bitacora_reinicios_inspeccion){const offset=history.effectiveOffset(reset);if(offset!==null&&offset>index)reset.effective_hour_offset=offset-1;}
  expected.bitacora_horas.splice(index,1);
 }else expected.bitacora_horas[index]={...newLogs[index],acum:expected.bitacora_horas[index].acum};
 history.rebuild(expected);assertRebuiltHistory(expected,aircraft);
}
function protect(before={},after={},account={}){
 const oldFleet=before.fleet||{},newFleet=after.fleet||{};
 for(const [key,oldAircraft]of Object.entries(oldFleet)){
  const oldEvents=list(oldAircraft?.bitacora_reinicios_inspeccion);
  if(oldEvents.length&&!Object.hasOwn(newFleet,key))throw Error('No se puede eliminar un avión con historial de reinicios de inspección.');
 }
 for(const [key,aircraft]of Object.entries(newFleet)){
  const oldAircraft=oldFleet[key]||{},oldEvents=list(oldAircraft.bitacora_reinicios_inspeccion),events=list(aircraft?.bitacora_reinicios_inspeccion);
  protectHistoricalHourChanges(oldAircraft,aircraft,key,account.role);
  if(events.length>oldEvents.length&&account.role!=='Director')throw Error('Solo el Director puede registrar reinicios de inspección.');
  if(events.length<oldEvents.length)throw Error('El historial de reinicios de inspección es permanente y no se puede modificar ni eliminar.');
  const deletedIndex=history.findDeletedLogIndex(rows(oldAircraft.bitacora_horas),rows(aircraft.bitacora_horas));
  for(let i=0;i<oldEvents.length;i++){
   const previous=oldEvents[i],current=events[i];
   if(!current||!isDeepStrictEqual(history.stripEffectiveOffset(previous),history.stripEffectiveOffset(current)))throw Error('El historial de reinicios de inspección es permanente y no se puede modificar ni eliminar.');
   const previousOffset=history.effectiveOffset(previous),currentOffset=history.effectiveOffset(current),oldEffective=previous?.effective_hour_offset,newEffective=current?.effective_hour_offset;
   if(previousOffset!==currentOffset){
    const expected=deletedIndex!==null&&deletedIndex<previousOffset?previousOffset-1:previousOffset;
    if(deletedIndex===null||currentOffset!==expected||newEffective!==expected)throw Error('La posición del reinicio solo puede ajustarse al eliminar una fila anterior de la bitácora.');
   }else if(!isDeepStrictEqual(oldEffective,newEffective))throw Error('El historial de reinicios de inspección es permanente y no se puede modificar ni eliminar.');
  }
  const knownIds=new Set(oldEvents.map(event=>String(event.id)));
  for(const event of events.slice(oldEvents.length)){
   const limit=Number(event?.limitHours),field=limit===50?'horas_acum_50':limit===100?'horas_acum_100':'',previous=Number(oldAircraft[field]??0),afterValue=Number(event?.after),beforeValue=Number(event?.before),offset=Array.isArray(oldAircraft.bitacora_horas)?oldAircraft.bitacora_horas.length:0;
   if(!field||typeof event.id!=='string'||!event.id.trim()||knownIds.has(event.id)||!Number.isFinite(beforeValue)||beforeValue<0||afterValue!==0||Number(aircraft[field]??0)!==0||beforeValue!==previous||!Number.isInteger(event.hour_offset)||event.hour_offset!==offset||event.effective_hour_offset!==event.hour_offset||typeof event.reason!=='string'||!event.reason.trim()||event.reason.trim().length>500||!Number.isFinite(Date.parse(event.createdAt))||!/^[0-9]{2}\/[0-9]{2}\/[0-9]{4}$/.test(String(event.fecha||''))||typeof event.hora!=='string'||!event.hora.trim())throw Error('El reinicio de inspección debe tener un motivo válido y reiniciar únicamente la barra correspondiente.');
   if(limit===50&&Number(aircraft.horas_totales??0)!==0||limit===100&&Number(aircraft.horas_limite??0)!==0)throw Error('El reinicio no coincide con el acumulado de inspección.');
   const otherField=limit===50?'horas_acum_100':'horas_acum_50',otherAlias=limit===50?'horas_limite':'horas_totales';
   if(Number(aircraft[otherField]??0)!==Number(oldAircraft[otherField]??0)||Number(aircraft[otherAlias]??0)!==Number(oldAircraft[otherAlias]??0))throw Error('Cada reinicio solo puede cambiar su barra de inspección correspondiente.');
   knownIds.add(event.id);
  }
 }
 if(account.role!=='Director')protectFlightHourChanges(oldFleet,newFleet);
}
function protectFlightHourChanges(oldFleet,newFleet){
 for(const [key,aircraft]of Object.entries(newFleet)){
  const old=oldFleet[key]||{},fields=['horas_acum_50','horas_acum_100','horas_totales','horas_limite'];
  if(!fields.some(field=>!sameCents(old[field],aircraft?.[field])))continue;
  const previous=rows(old.bitacora_horas),current=rows(aircraft?.bitacora_horas);
  if(current.length<=previous.length||!isDeepStrictEqual(previous,current.slice(0,previous.length)))throw Error('Solo el Director puede reiniciar o corregir acumulados sin agregar vuelos a la bitácora.');
  const added=current.slice(previous.length).reduce((sum,row)=>sum+cents(row?.hv),0),base50=old.horas_acum_50==null||old.horas_acum_50===''?old.horas_totales:old.horas_acum_50,base100=old.horas_acum_100==null||old.horas_acum_100===''?old.horas_limite:old.horas_acum_100,expected50=history.asCents(base50??0)+added,expected100=history.asCents(base100??0)+added;
  if(cents(aircraft?.horas_acum_50)!==expected50||cents(aircraft?.horas_totales)!==expected50||cents(aircraft?.horas_acum_100)!==expected100||cents(aircraft?.horas_limite)!==expected100)throw Error('Los acumulados deben coincidir con las horas nuevas registradas en la bitácora.');
 }
}
module.exports={protect};
