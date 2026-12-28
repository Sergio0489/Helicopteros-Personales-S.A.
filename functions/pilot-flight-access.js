'use strict';

const {legacyId,normalized}=require('./pilot-identities');
const list=value=>Array.isArray(value)?value:[];
const clone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const aircraftKey=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();

function matchedPilot(data,account){
 if(account?.role!=='Piloto'||account.syncStatus!=='matched'||account.recordKind!=='pilot'||!account.recordId)return null;
 const matches=list(data?.pilotos).filter(p=>String(p?.id||'')===String(account.recordId));
 return matches.length===1?matches[0]:null;
}

function owns(entry,data,account){
 const pilot=matchedPilot(data,account);if(!pilot||entry?.pilotIdentityUnresolved===true)return false;
 const pilotId=String(pilot.id),savedId=String(entry?.pilotId||'');
 if(savedId&&!legacyId(savedId))return savedId===pilotId;
 const name=normalized(entry?.pilot,'name'),pilotName=normalized(pilot.nombre||pilot.name,'name');
 if(!name||name!==pilotName)return false;
 const matches=list(data?.pilotos).filter(p=>normalized(p?.nombre||p?.name,'name')===name);
 return matches.length===1&&String(matches[0]?.id||'')===pilotId;
}

function ownsNewEntry(entry,data,account){
 const pilot=matchedPilot(data,account);
 return !!pilot&&String(entry?.pilotId||'')===String(pilot.id)&&normalized(entry?.pilot,'name')===normalized(pilot.nombre||pilot.name,'name');
}

function aircraftContext(data,at=Date.now()){
 // Read-only values used by the flight form to calculate a new flight. Keep
 // this projection small; aircraft identity, status and maintenance remain
 // behind their own page permissions.
 const fields=['tac_anterior','tac_izq_anterior','tac_izq_actual','tac_der_anterior','tac_der_actual','hobbs_anterior','hobbs_actual','horas_diarias','fecha_diaria','horas_acum_50','horas_acum_100','horas_totales','horas_limite','ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos','helice1_limite','helice2_limite','limite_motor','limite_helice','fecha_motor','fecha_helices','fecha_helice1','fecha_helice2','ultimo_venc_hv','ultimo_venc_fecha','ultimo_venc_registry_id'];
 const fleet={},ratesByKey=new Map(),ambiguous=new Set(),rates={};
 for(const [key,value] of Object.entries(data?.school?.rates||{})){
  const normalizedKey=aircraftKey(key);if(!normalizedKey)continue;
  if(ratesByKey.has(normalizedKey))ambiguous.add(normalizedKey);else ratesByKey.set(normalizedKey,value);
 }
 const accounting=require('./aircraft-accounting');
 for(const [key,aircraft] of Object.entries(data?.fleet||{})){
  fleet[key]=Object.fromEntries(fields.filter(field=>aircraft?.[field]!==undefined).map(field=>[field,aircraft[field]]));
  const normalizedKey=aircraftKey(key),rate=ratesByKey.get(normalizedKey),registration=String(key).replace(/_/g,'-');
  if(rate&&!ambiguous.has(normalizedKey)){
   const serviceRatesCents={};
   for(const service of accounting.SERVICE_TYPES){const value=accounting.configuredRate(data,registration,service,at);if(value!==null)serviceRatesCents[service]=value;}
   if(Object.keys(serviceRatesCents).length)rates[registration]={cents:serviceRatesCents.instruction??null,serviceRatesCents};
  }
 }
 const rpaRate=ratesByKey.get('RPA');
 if(rpaRate&&!ambiguous.has('RPA')&&Number.isSafeInteger(Number(rpaRate.cents))&&Number(rpaRate.cents)>0)rates.RPA={cents:Number(rpaRate.cents)};
 return {fleet,rates};
}

const flightAircraftFields=new Set('tac_anterior tac_izq_anterior tac_der_anterior hobbs_anterior tac_izq_actual tac_der_actual hobbs_actual horas_diarias fecha_diaria horas_acum_50 horas_acum_100 horas_totales horas_limite ciclos_totales ciclos_limite helice1_ciclos helice2_ciclos fecha_motor fecha_helices fecha_helice1 fecha_helice2 ultimo_venc_hv ultimo_venc_fecha ultimo_venc_registry_id bitacora_horas bitacora_tac bitacora_vencimientos'.split(' '));
const linkedFlightFields=new Set('id registryId observation operationType serviceType book pilot pilotId origin destinations fee date aircraft equipmentKind hours100 timeOnGround100 rateCents costCents instructor note createdAt'.split(' '));
const entryFields=new Set('id observation operationType serviceType aircraftBefore aircraftPreviousTacId aircraft equipmentKind book bookStatus timeOnGround100 fuelGallons100 fuelStatus date pilot pilotId copilot copilotId personId personKind personName courseId origin destinations cancellationReason createdAt modifications tacPrevious100 tacCurrent100 aircraftHours100 tacLeftPrevious100 tacLeftCurrent100 tacLeftHours100 tacRightPrevious100 tacRightCurrent100 tacRightHours100 hobbsPrevious100 hobbsCurrent100 hobbsHours100 hobbsMeasuredHours100 hobbsAccountingSource hours100 rateCents costCents charge paxOut paxBack'.split(' '));
const aircraftBeforeFields=new Set('tac_anterior tac_izq_anterior tac_der_anterior hobbs_anterior tac_izq_actual tac_der_actual hobbs_actual horas_diarias fecha_diaria horas_acum_50 horas_acum_100 ciclos_totales ciclos_limite helice1_ciclos helice2_ciclos fecha_motor fecha_helices fecha_helice1 fecha_helice2 ultimo_venc_hv ultimo_venc_fecha ultimo_venc_registry_id'.split(' '));
const fleetKey=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const FUEL_REQUIRED_FROM='2027-01-01';
function panamaToday(now=Date.now()){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Panama'}).format(new Date(now));}
function validateFuelEntry(entry,now=Date.now()){
 if(entry?.bookStatus!=='flown')return;
 const status=entry.fuelStatus,raw=entry.fuelGallons100,amount=raw===undefined?0:Number(raw);
 if(!Number.isSafeInteger(amount)||amount<0||amount>9999999)throw Error('La cantidad de combustible debe estar registrada en centésimas de galón.');
 if(status==='refueled'){if(amount<=0)throw Error('Indica los galones agregados; para registrar cero, selecciona “No se gaseó”.');return;}
 if(status==='no-refuel'){if(amount!==0)throw Error('El registro “No se gaseó” debe tener 0.00 galones.');return;}
 if(status!==undefined&&status!=='unreported')throw Error('Selecciona una opción válida para el registro de combustible.');
 if(amount!==0)throw Error('El estado del combustible no coincide con la cantidad de galones.');
 if(panamaToday(now)>=FUEL_REQUIRED_FROM)throw Error('Registra los galones o selecciona “No se gaseó”. Este dato es obligatorio desde el 1 de enero de 2027.');
}
function flightContext(before,after,data,account){
 if(account?.role!=='Piloto')return null;
 const oldRows=list(before?.school?.registry?.entries),nextRows=list(after?.school?.registry?.entries),oldById=new Map(oldRows.map(entry=>[String(entry?.id||''),entry]));
 const added=nextRows.filter(entry=>entry?.id&&!oldById.has(String(entry.id)));
 // Existing corrections keep using the established box permissions and owner
 // checks below. This context is only the narrow cross-page bridge for creation.
 if(!added.length)return null;
 for(const old of oldRows){const now=nextRows.find(entry=>String(entry?.id||'')===String(old?.id||''));if(!now||JSON.stringify(old)!==JSON.stringify(now))throw Error('Guarda la bitácora nueva por separado de otras correcciones.');}
 if(added.length!==1)throw Error('Guarda una sola bitácora por operación.');
 const entry=added[0];if(list(data?.school?.registry?.entries).some(old=>String(old?.id||'')===String(entry.id)))throw Error('La bitácora ya existe. Actualiza la página antes de volver a guardar.');
 if(Object.keys(entry).some(key=>!entryFields.has(key))||entry.aircraftBefore&&Object.keys(entry.aircraftBefore).some(key=>!aircraftBeforeFields.has(key))||Array.isArray(entry.modifications)&&entry.modifications.length)throw Error('La bitácora contiene campos que no forman parte del registro de vuelo.');
 validateFuelEntry(entry);
 if(!ownsNewEntry(entry,data,account))throw Error('Como piloto, solo puedes registrar bitácoras a tu nombre.');
 if(entry.bookStatus==='flown'){
  const people=entry.personKind==='student'?list(data?.school?.students):list(data?.school?.registry?.clients),person=people.find(row=>String(row?.id||'')===String(entry.personId||''));
  if(!person)throw Error('El expediente del estudiante o cliente no está disponible para esta bitácora. Contacta a Dirección.');
  if(entry.courseId&&!list(person.courses).some(course=>String(course?.id||'')===String(entry.courseId)))throw Error('El curso vinculado cambió. Actualiza la página e inténtalo de nuevo.');
  if(!['RPA','SIMULADOR'].includes(fleetKey(entry.aircraft))&&!Object.keys(data?.fleet||{}).some(key=>fleetKey(key)===fleetKey(entry.aircraft)))throw Error('La aeronave no está disponible para esta bitácora.');
 }
 return {entry,entryId:String(entry.id),entryIndex:nextRows.indexOf(entry),aircraftKey:fleetKey(entry.aircraft),pilotId:String(entry.pilotId),personKind:String(entry.personKind||''),personId:String(entry.personId||''),courseId:String(entry.courseId||''),account};
}
function logbookWriteContext(before,after,data,account){
 const pilotContext=flightContext(before,after,data,account);if(pilotContext||account?.role==='Piloto')return pilotContext;
 const oldRows=list(before?.school?.registry?.entries),nextRows=list(after?.school?.registry?.entries),oldById=new Map(oldRows.map(entry=>[String(entry?.id||''),entry]));
 const added=nextRows.filter(entry=>entry?.id&&!oldById.has(String(entry.id)));if(!added.length)return null;
 for(const old of oldRows){const now=nextRows.find(entry=>String(entry?.id||'')===String(old?.id||''));if(!now||JSON.stringify(old)!==JSON.stringify(now))throw Error('Guarda la bitácora nueva por separado de otras correcciones.');}
 if(added.length!==1)throw Error('Guarda una sola bitácora por operación.');
 const entry=added[0];if(list(data?.school?.registry?.entries).some(old=>String(old?.id||'')===String(entry.id)))throw Error('La bitácora ya existe. Actualiza la página antes de volver a guardar.');
 if(Object.keys(entry).some(key=>!entryFields.has(key))||entry.aircraftBefore&&Object.keys(entry.aircraftBefore).some(key=>!aircraftBeforeFields.has(key))||Array.isArray(entry.modifications)&&entry.modifications.length)throw Error('La bitácora contiene campos que no forman parte del registro de vuelo.');
 validateFuelEntry(entry);
 if(entry.bookStatus==='flown'){
  const people=entry.personKind==='student'?list(data?.school?.students):list(data?.school?.registry?.clients),person=people.find(row=>String(row?.id||'')===String(entry.personId||''));
  if(!person)throw Error('El expediente del estudiante o cliente no está disponible para esta bitácora.');
  if(entry.courseId&&!list(person.courses).some(course=>String(course?.id||'')===String(entry.courseId)))throw Error('El curso vinculado cambió. Actualiza la página e inténtalo de nuevo.');
  if(!['RPA','SIMULADOR'].includes(fleetKey(entry.aircraft))&&!Object.keys(data?.fleet||{}).some(key=>fleetKey(key)===fleetKey(entry.aircraft)))throw Error('La aeronave no está disponible para esta bitácora.');
 }
 return {entry,entryId:String(entry.id),entryIndex:nextRows.indexOf(entry),aircraftKey:fleetKey(entry.aircraft),pilotId:String(entry.pilotId||''),personKind:String(entry.personKind||''),personId:String(entry.personId||''),courseId:String(entry.courseId||''),account};
}
function linkedArrayPath(path,data,context){
 const c=context;if(!c||!c.entry||!['student','client'].includes(c.personKind))return false;
 if(path[0]==='school'&&path[1]==='students'&&c.personKind==='student'&&String(data?.school?.students?.[Number(path[2])]?.id||'')===c.personId){
  if(path[3]==='registryFlights'&&!c.courseId)return path.length===4;
  if(path[3]==='courses'&&String(data?.school?.students?.[Number(path[2])]?.courses?.[Number(path[4])]?.id||'')===c.courseId&&path[5]==='flights')return path.length===6;
 }
 if(path[0]==='school'&&path[1]==='registry'&&path[2]==='clients'&&c.personKind==='client'&&String(data?.school?.registry?.clients?.[Number(path[3])]?.id||'')===c.personId&&path[4]==='flights')return path.length===5;
 return false;
}
function allowsPilotPath(policy,data,path,context,account){
 const c=context;if(account?.role!=='Piloto'||!c?.entry||!require('./boxes').permissions(policy,'bitacora','form').edit)return false;
 if(path[0]==='school'&&path[1]==='registry'&&path[2]==='entries')return path.length===3||String(path[3])===String(c.entryIndex)&&(path.length===4||entryFields.has(String(path[4]||'')));
 if(path[0]==='fleet'&&fleetKey(path[1])===c.aircraftKey&&flightAircraftFields.has(String(path[2]||'')))return c.entry.bookStatus==='flown';
 if(linkedArrayPath(path,data,c))return true;
 const rowPath=linkedArrayPath(path.slice(0,-2),data,c),field=String(path.at(-1)||'');
 return rowPath&&linkedFlightFields.has(field);
}
function appendedFlightArray(actual,old,next,path,data,context){
 const c=context;if(!c||!c.entry)return {handled:false};
 const aircraftArray=path[0]==='fleet'&&fleetKey(path[1])===c.aircraftKey&&['bitacora_horas','bitacora_tac','bitacora_vencimientos'].includes(String(path[2]||''));
 if(!aircraftArray&&!linkedArrayPath(path,data,c))return {handled:false};
 if(!Array.isArray(next))throw Error('La bitácora no puede reemplazar el historial vinculado.');
 const prior=Array.isArray(old)?old:[];
 if(next.length===0&&prior.length===0)return {handled:true,value:actual};
 if(next.length!==prior.length+1||prior.some((row,index)=>JSON.stringify(row)!==JSON.stringify(next[index])))throw Error('La bitácora solo puede agregar su propio registro al historial.');
 const added=next.at(-1);if(String(added?.registryId||'')!==c.entryId)throw Error('El historial no corresponde a la nueva bitácora.');
 if(aircraftArray){const field=String(path[2]),allowed=field==='bitacora_horas'?new Set('registryId tac_id fecha hora hv acum tacLeftPrevious100 tacLeftCurrent100 tacLeftHours100 tacRightPrevious100 tacRightCurrent100 tacRightHours100 hobbsPrevious100 hobbsCurrent100 hobbsHours100 hobbsMeasuredHours100 hobbsAccountingSource'.split(' ')):field==='bitacora_tac'?new Set('id registryId hour_index fecha hora anterior actual hv modificaciones tacLeftPrevious100 tacLeftCurrent100 tacLeftHours100 tacRightPrevious100 tacRightCurrent100 tacRightHours100 hobbsPrevious100 hobbsCurrent100 hobbsHours100 hobbsMeasuredHours100 hobbsAccountingSource'.split(' ')):new Set('registryId fecha hora componentes'.split(' '));if(Object.keys(added).some(key=>!allowed.has(key)))throw Error('La bitácora no puede alterar otros campos del historial de aeronave.');if(field==='bitacora_tac'&&String(added.id||'')!=='registro-'+c.entryId)throw Error('El TAC vinculado no corresponde a la nueva bitácora.');}
 else if(Object.keys(added).some(key=>!linkedFlightFields.has(key))||String(added.aircraft||'')!==String(c.entry.aircraft)||String(added.pilotId||'')!==c.pilotId||String(added.date||'')!==String(c.entry.date)||String(added.book||'')!==String(c.entry.book)||entryHundred(added.hours100)!==entryHundred(c.entry.hours100))throw Error('El vuelo no coincide con el expediente de la bitácora.');
 const rows=Array.isArray(actual)?clone(actual):actual&&typeof actual==='object'?Object.keys(actual).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(key=>clone(actual[key])):[];
 if(rows.some(row=>String(row?.registryId||'')===c.entryId))throw Error('El vuelo ya está vinculado. Actualiza la página.');
 return {handled:true,value:[...rows,clone(added)]};
}
function appendedRegistryEntry(actual,old,next,path,context){
 const c=context;if(!c?.entry||path[0]!=='school'||path[1]!=='registry'||path[2]!=='entries')return {handled:false};
 if(!Array.isArray(next))throw Error('Una bitácora nueva no puede reemplazar el historial.');
 const prior=Array.isArray(old)?old:[];
 if(next.length!==prior.length+1||prior.some((entry,index)=>JSON.stringify(entry)!==JSON.stringify(next[index])))throw Error('La operación solo puede agregar una bitácora nueva.');
 const added=next.find(entry=>String(entry?.id||'')===c.entryId);if(!added||String(added.pilotId||'')!==c.pilotId)throw Error('La nueva bitácora no coincide con la identidad del piloto.');
 const rows=Array.isArray(actual)?clone(actual):actual&&typeof actual==='object'?Object.keys(actual).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(key=>clone(actual[key])):[];
 if(rows.some(entry=>String(entry?.id||'')===c.entryId))throw Error('La bitácora ya existe. Actualiza la página.');
 if(prior.some(oldEntry=>!rows.some(current=>String(current?.id||'')===String(oldEntry?.id||''))))throw Error('El historial cambió. Actualiza la página antes de guardar.');
 return {handled:true,value:[...rows,clone(added)]};
}

function entryAtPath(data,path){
 if(path[0]==='school'&&path[1]==='registry'&&path[2]==='entries'&&/^\d+$/.test(String(path[3]??'')))return list(data?.school?.registry?.entries)[Number(path[3])];
 let flight=null;
 if(path[0]==='school'&&path[1]==='students'){
  const student=list(data?.school?.students)[Number(path[2])];
  if(path[3]==='registryFlights')flight=list(student?.registryFlights)[Number(path[4])];
  if(path[3]==='courses'&&path[5]==='flights')flight=list(list(student?.courses)[Number(path[4])]?.flights)[Number(path[6])];
 }
 if(path[0]==='school'&&path[1]==='registry'&&path[2]==='clients'&&path[4]==='flights')flight=list(list(data?.school?.registry?.clients)[Number(path[3])]?.flights)[Number(path[5])];
 if(!flight?.registryId)return null;
 return list(data?.school?.registry?.entries).find(entry=>String(entry?.id||'')===String(flight.registryId))||null;
}

function assertOwnedMutation(data,path,account){
 if(account?.role!=='Piloto')return;
 const entry=entryAtPath(data,path);
 if(entry&&!owns(entry,data,account))throw Error('Solo puedes corregir o eliminar una bitácora que te pertenece.');
}

function configuredRate(data,registration,serviceType='instruction'){
 const key=aircraftKey(registration),matches=Object.entries(data?.school?.rates||{}).filter(([name])=>aircraftKey(name)===key);
 const service=require('./aircraft-accounting').SERVICE_TYPES.includes(serviceType)?serviceType:'instruction';
 if(key==='SIMULADOR')return service==='instruction'?9000:null;
 if(matches.length!==1)return null;
 return require('./aircraft-accounting').configuredRate(data,registration,service);
}

const MAX_RECORDED_HOURS100=1000;
function flightHundredths(value,label){
 const amount=Number(value);if(!Number.isSafeInteger(amount)||amount<0||amount>MAX_RECORDED_HOURS100)throw Error(label+' no puede superar 10.0 horas. Revisa los números ingresados.');return amount;
}
function decimalHourHundredths(value,label){
 const amount=Number(value);if(!Number.isFinite(amount)||amount<0||Math.abs(amount*100-Math.round(amount*100))>1e-7||Math.round(amount*100)>MAX_RECORDED_HOURS100)throw Error(label+' no puede superar 10.0 horas. Revisa los números ingresados.');return Math.round(amount*100);
}
function validateDualMeterSet(row,label=''){
 const meters=[['TAC izquierdo',row.tacLeftPrevious100,row.tacLeftCurrent100,row.tacLeftHours100],['TAC derecho',row.tacRightPrevious100,row.tacRightCurrent100,row.tacRightHours100]];
 for(const [name,previous,current,duration] of meters){if(previous===undefined&&current===undefined&&duration===undefined)continue;const p=Number(previous),c=Number(current),h=Number(duration);if(!Number.isSafeInteger(p)||!Number.isSafeInteger(c)||!Number.isSafeInteger(h)||c<=p||c-p!==h||h>MAX_RECORDED_HOURS100)throw Error('La diferencia de '+name+label+' no puede superar 10.0 horas y debe coincidir con la lectura. Revisa los números ingresados.');}
 const previous=row.hobbsPrevious100,current=row.hobbsCurrent100,duration=row.hobbsHours100,measured=row.hobbsMeasuredHours100;
 if(previous===undefined&&current===undefined&&duration===undefined&&measured===undefined)return;
 const p=Number(previous),c=Number(current),h=Number(duration),measuredDelta=measured===undefined?c-p:Number(measured);
 if(!Number.isSafeInteger(p)||!Number.isSafeInteger(c)||!Number.isSafeInteger(h)||!Number.isSafeInteger(measuredDelta)||c<=p||measuredDelta!==c-p||measuredDelta>MAX_RECORDED_HOURS100||h<0||h>MAX_RECORDED_HOURS100)throw Error('La diferencia de Hobbs'+label+' no puede superar 10.0 horas y debe coincidir con la lectura. Revisa los números ingresados.');
 // Legacy engine-only corrections can preserve the historically accounted Hobbs
 // duration while storing the actual meter delta separately.
 if(h!==measuredDelta){
  if(!['left','right'].includes(row.hobbsAccountingSource))throw Error('La diferencia de Hobbs'+label+' no coincide con la lectura. Revisa los números ingresados.');
  if(row.aircraftHours100!==undefined&&Number(row.aircraftHours100)!==h)throw Error('Las horas de Hobbs contabilizadas'+label+' no coinciden con las horas de aeronave.');
  if(row.hv!==undefined&&Math.round(Number(row.hv)*100)!==h)throw Error('Las horas de Hobbs contabilizadas'+label+' no coinciden con el registro de aeronave.');
 }
}
function validateFlightHourLimits(before={},after={}){
 const entryFields=['bookStatus','aircraft','hours100','timeOnGround100','aircraftHours100','tacPrevious100','tacCurrent100','tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100','hobbsMeasuredHours100','hobbsAccountingSource'];
 const oldEntries=new Map(list(before?.school?.registry?.entries).map(row=>[String(row?.id||''),row]));
 for(const entry of list(after?.school?.registry?.entries)){
  const old=oldEntries.get(String(entry?.id||'')),isNew=!old,changed=isNew||entryFields.some(field=>JSON.stringify(old?.[field])!==JSON.stringify(entry?.[field]));if(!changed)continue;oldEntries.delete(String(entry?.id||''));if(entry?.bookStatus!=='flown')continue;
  if(isNew||JSON.stringify(old?.hours100)!==JSON.stringify(entry.hours100))flightHundredths(entry.hours100,'El tiempo de vuelo');
  if(isNew||JSON.stringify(old?.timeOnGround100)!==JSON.stringify(entry.timeOnGround100))flightHundredths(entry.timeOnGround100??0,'El tiempo en tierra');
  if(isNew||JSON.stringify(old?.aircraftHours100)!==JSON.stringify(entry.aircraftHours100))flightHundredths(entry.aircraftHours100??0,'Las horas para la aeronave');
  validateDualMeterSet(entry);
  if(entry.tacPrevious100!==undefined||entry.tacCurrent100!==undefined){const p=Number(entry.tacPrevious100),c=Number(entry.tacCurrent100);if(!Number.isFinite(p)||!Number.isFinite(c)||c<p||Math.round((c-p))>MAX_RECORDED_HOURS100)throw Error('La diferencia del TAC no puede superar 10.0 horas. Revisa los números ingresados.');}
 }
 const fleetKeys=new Set([...Object.keys(before?.fleet||{}),...Object.keys(after?.fleet||{})]);
 for(const fleetKeyName of fleetKeys){const oldFleet=before?.fleet?.[fleetKeyName]||{},newFleet=after?.fleet?.[fleetKeyName]||{};for(const field of ['bitacora_tac','bitacora_horas']){
  const oldRows=list(oldFleet[field]),oldById=new Map(oldRows.filter(row=>row?.id||row?.registryId||row?.tac_id).map(row=>[String(row.id||row.registryId||row.tac_id),row]));
  for(const row of list(newFleet[field])){const id=String(row?.id||row?.registryId||row?.tac_id||''),old=oldById.get(id),isNew=!old;oldById.delete(id);if(!isNew&&JSON.stringify(old)===JSON.stringify(row))continue;
   if(row?.hv!==undefined)decimalHourHundredths(row.hv,'Las horas registradas');
   if(field==='bitacora_horas')continue;
   const dual=[['TAC izquierdo',row.tacLeftPrevious100,row.tacLeftCurrent100,row.tacLeftHours100],['TAC derecho',row.tacRightPrevious100,row.tacRightCurrent100,row.tacRightHours100],['Hobbs',row.hobbsPrevious100,row.hobbsCurrent100,row.hobbsHours100]];
   if(dual.some(([,p,c,h])=>p!==undefined||c!==undefined||h!==undefined))validateDualMeterSet(row,' vinculada');
   else if(row.anterior!==undefined||row.actual!==undefined){const previous=Number(row.anterior),current=Number(row.actual);if(!Number.isFinite(previous)||!Number.isFinite(current)||current<previous||Math.round((current-previous)*100)>MAX_RECORDED_HOURS100)throw Error('La diferencia del TAC no puede superar 10.0 horas. Revisa los números ingresados.');}
  }
 }}
}

function linkedFlights(data,registryId){
 const result=[],add=rows=>{for(const row of list(rows))if(String(row?.registryId||'')===String(registryId))result.push(row);};
 for(const person of list(data?.school?.students)){
  add(person.registryFlights);for(const course of list(person.courses))add(course.flights);
 }
 for(const client of list(data?.school?.registry?.clients))add(client.flights);
 return result;
}

function aircraftRecord(data,registration){return Object.entries(data?.fleet||{}).find(([key])=>fleetKey(key)===fleetKey(registration))?.[1]||null;}
function aircraftAmount100(value){const number=Number(value??0);return Number.isFinite(number)?Math.round(number*100):null;}
function entryHundred(value){const number=Number(value);return Number.isSafeInteger(number)?number:null;}
function assertAircraftAmount(actual,expected,label){if(aircraftAmount100(actual)!==expected)throw Error('No se pudo validar '+label+' contra el estado actual de la aeronave. Actualiza la página antes de guardar.');}
function validatePilotFlightMutation(before,after,context){
 if(!context?.entry||context.entry.bookStatus!=='flown')return;
 const entry=list(after?.school?.registry?.entries).find(row=>String(row?.id||'')===context.entryId);if(!entry||!ownsNewEntry(entry,before,context.account))throw Error('La nueva bitácora no pertenece al piloto autenticado.');
 const linked=linkedFlights(after,entry.id);if(linked.length!==1)throw Error('La bitácora debe vincularse exactamente a un vuelo del expediente seleccionado.');
 const flight=linked[0];for(const [key,value]of [['pilotId',entry.pilotId],['aircraft',entry.aircraft],['date',entry.date],['book',entry.book],['hours100',entry.hours100],['rateCents',entry.rateCents],['costCents',entry.costCents]])if(JSON.stringify(flight[key])!==JSON.stringify(value))throw Error('El vuelo vinculado no coincide con la bitácora.');
 if(['RPA','SIMULADOR'].includes(fleetKey(entry.aircraft)))return;
 const old=aircraftRecord(before,entry.aircraft),updated=aircraftRecord(after,entry.aircraft);if(!old||!updated)throw Error('No se encontró el estado de la aeronave. Actualiza la página.');
 const delta=entryHundred(entry.aircraftHours100);if(delta===null||delta<=0)throw Error('Las horas de la aeronave no son válidas.');
 const dual=['tacLeftPrevious100','tacLeftCurrent100','tacRightPrevious100','tacRightCurrent100','hobbsPrevious100','hobbsCurrent100'].every(key=>entryHundred(entry[key])!==null);
 const leftDelta=dual?entry.tacLeftCurrent100-entry.tacLeftPrevious100:delta,rightDelta=dual?entry.tacRightCurrent100-entry.tacRightPrevious100:delta,hobbsDelta=dual?entry.hobbsCurrent100-entry.hobbsPrevious100:delta;
 if(dual){for(const [previousField,currentField,previous,current]of [['tac_izq_anterior','tac_izq_actual',entry.tacLeftPrevious100,entry.tacLeftCurrent100],['tac_der_anterior','tac_der_actual',entry.tacRightPrevious100,entry.tacRightCurrent100],['hobbs_anterior','hobbs_actual',entry.hobbsPrevious100,entry.hobbsCurrent100]]){const stored=aircraftAmount100(old[previousField]);if(old[previousField]!=null&&old[previousField]!==''&&stored!==previous)throw Error('El TAC cambió desde que abriste la bitácora. Actualiza la página.');assertAircraftAmount(updated[previousField],current,'la lectura TAC');if(updated[currentField]!=='')throw Error('Los campos temporales de lectura deben quedar vacíos después de registrar el vuelo.');}}
 else{
  const previous=entryHundred(entry.tacPrevious100),current=entryHundred(entry.tacCurrent100),stored=aircraftAmount100(old.tac_anterior);
  if(previous===null||current===null||current-previous!==delta||old.tac_anterior!=null&&old.tac_anterior!==''&&stored!==previous)throw Error('El TAC cambió desde que abriste la bitácora. Actualiza la página.');
  assertAircraftAmount(updated.tac_anterior,current,'la lectura TAC');
 }
 for(const [field,expected]of [['horas_acum_50',aircraftAmount100(old.horas_acum_50??old.horas_totales)+delta],['horas_acum_100',aircraftAmount100(old.horas_acum_100??old.horas_limite)+delta]])assertAircraftAmount(updated[field],expected,'el acumulado de horas');
 assertAircraftAmount(updated.horas_totales,aircraftAmount100(updated.horas_acum_50),'las horas totales');assertAircraftAmount(updated.horas_limite,aircraftAmount100(updated.horas_acum_100),'las horas límite');
 for(const [field,change]of [['ciclos_totales',dual?leftDelta:delta],['ciclos_limite',dual?rightDelta:delta]])if(old[field]!==undefined)assertAircraftAmount(updated[field],aircraftAmount100(old[field])+change,'el contador de componentes');
 const multimotor=['HP880BL','HP18BLM','HP1805BLM','HP1186'].includes(fleetKey(entry.aircraft));for(const [field,change]of [['helice1_ciclos',dual?leftDelta:delta],['helice2_ciclos',dual?rightDelta:delta]])if(old[field]!==undefined&&(dual||multimotor))assertAircraftAmount(updated[field],aircraftAmount100(old[field])+change,'el contador de hélice');
 if(updated.ultimo_venc_registry_id!==entry.id||aircraftAmount100(updated.ultimo_venc_hv)!==delta)throw Error('La bitácora no quedó enlazada con el último registro de horas.');
 const hasRow=(rows,predicate)=>list(rows).some(predicate);
 if(!hasRow(updated.bitacora_horas,row=>String(row?.registryId||'')===entry.id&&aircraftAmount100(row.hv)===delta))throw Error('Falta la fila de horas de aeronave vinculada.');
 if(!hasRow(updated.bitacora_tac,row=>String(row?.registryId||'')===entry.id&&String(row?.id||'')==='registro-'+entry.id))throw Error('Falta la lectura TAC vinculada.');
}

function applyPilotRates(before,after,account){
 const isPilot=account?.role==='Piloto';
 const previous=new Map(list(before?.school?.registry?.entries).map(entry=>[String(entry?.id||''),entry]));
 const touched=new Set();
 for(const entry of list(after?.school?.registry?.entries)){
  const id=String(entry?.id||''),old=previous.get(id);
  if(old){
   if(!isPilot)continue;
   if(JSON.stringify(old)===JSON.stringify(entry))continue;
   if(!owns(old,before,account))throw Error('Solo puedes corregir o eliminar una bitácora que te pertenece.');
   if(String(old.aircraft||'')!==String(entry.aircraft||'')){
    const key=fleetKey(entry.aircraft),canonical=Object.entries(before?.fleet||{}).find(([name])=>fleetKey(name)===key)?.[0];
    if(key==='RPA'||key==='SIMULADOR'){
     if(String(entry.aircraft)!==(key==='RPA'?'RPA':'Simulador'))throw Error('La aeronave corregida debe usar su identificador oficial.');
    }else if(!canonical||String(entry.aircraft)!==String(canonical).replace(/_/g,'-'))throw Error('La aeronave corregida debe coincidir con una matrícula registrada.');
   }
   touched.add(id);
   if(JSON.stringify(old.charge)!==JSON.stringify(entry.charge))throw Error('Un piloto no puede cambiar el tipo de cargo de una bitácora guardada.');
   if(JSON.stringify(old.rateCents)!==JSON.stringify(entry.rateCents)||JSON.stringify(old.serviceType)!==JSON.stringify(entry.serviceType))throw Error('La tarifa guardada y el tipo de servicio de una bitácora no se pueden cambiar.');
   const rate=Number(old.rateCents);
   if(old.charge===true&&Number.isSafeInteger(rate)&&rate>=0){
    const hours=Number(entry.hours100),cost=Math.round(hours*rate/100);
    if(!Number.isSafeInteger(hours)||hours<0||!Number.isSafeInteger(cost))throw Error('Revisa las horas del registro antes de recalcular su cargo.');
    entry.rateCents=old.rateCents;entry.costCents=cost;
   }else if(old.charge===true&&(JSON.stringify(old.hours100)!==JSON.stringify(entry.hours100)||JSON.stringify(old.costCents)!==JSON.stringify(entry.costCents))){
    throw Error('Esta bitácora no tiene una tarifa histórica válida; no se puede recalcular el cargo.');
   }else if(old.charge!==true&&(JSON.stringify(old.costCents)!==JSON.stringify(entry.costCents))){
    throw Error('El cargo de una bitácora guardada no se puede cambiar desde el perfil de piloto.');
   }
   previous.delete(id);
   continue;
  }
  if(isPilot&&!ownsNewEntry(entry,before,account))throw Error('Como piloto, solo puedes registrar bitácoras a tu nombre.');
  if(entry.bookStatus!=='flown')continue;
  touched.add(id);
  const accounting=require('./aircraft-accounting'),service=entry.serviceType|| (entry.operationType==='charter'?'charter':'instruction');
  if(!accounting.SERVICE_TYPES.includes(service))throw Error('Selecciona una tarifa de servicio válida.');
  entry.serviceType=service;entry.operationType=service==='charter'?'charter':'instruction';
  if(entry.charge!==true){entry.rateCents=0;entry.costCents=0;}
  else{
  const key=aircraftKey(entry.aircraft),knownAircraft=Object.keys(before?.fleet||{}).some(name=>aircraftKey(name)===key);
  if(!knownAircraft&&key!=='RPA'&&key!=='SIMULADOR')throw Error('La aeronave de la bitácora no está registrada. Actualiza la página e inténtalo de nuevo.');
  const rate=configuredRate(before,entry.aircraft,service);
  const serviceLabel={instruction:'instrucción',charter:'chárter',partner:'socio',demo:'demo',exam:'examen'}[service];
  if(rate===null)throw Error('No hay una tarifa configurada para '+serviceLabel+' en '+String(entry.aircraft||'esta aeronave')+'. Contacta a Dirección antes de registrar el cargo.');
  const hours=Number(entry.hours100),cost=Math.round(hours*rate/100);
  if(!Number.isSafeInteger(hours)||hours<=0||!Number.isSafeInteger(cost))throw Error('Revisa las horas del registro antes de calcular el cargo.');
  entry.rateCents=rate;entry.costCents=cost;
  }
 }
 for(const entry of list(after?.school?.registry?.entries))if(touched.has(String(entry?.id||'')))for(const flight of linkedFlights(after,entry.id)){
  if(entry.serviceType!==undefined)flight.serviceType=entry.serviceType;
  if(entry.operationType!==undefined)flight.operationType=entry.operationType;
  if(entry.rateCents!==undefined)flight.rateCents=entry.rateCents;
  if(entry.costCents!==undefined)flight.costCents=entry.costCents;
 }
}

module.exports={matchedPilot,owns,ownsNewEntry,aircraftContext,flightContext,logbookWriteContext,allowsPilotPath,appendedFlightArray,appendedRegistryEntry,assertOwnedMutation,applyPilotRates,validatePilotFlightMutation,validateFuelEntry,validateFlightHourLimits};
