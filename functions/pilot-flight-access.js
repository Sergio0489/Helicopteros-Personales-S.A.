'use strict';

const {legacyId,normalized}=require('./pilot-identities');
const list=value=>Array.isArray(value)?value:[];
const clone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));
const aircraftKey=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T12:00:00Z'))&&new Date(value+'T12:00:00Z').toISOString().slice(0,10)===value;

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
   const projectedRate={};
   if(Object.keys(serviceRatesCents).length){projectedRate.cents=serviceRatesCents.instruction??null;projectedRate.serviceRatesCents=serviceRatesCents;}
   const profile=rate?.accounting?.fuelProfile;
   if(typeof profile?.fuelTypeId==='string'&&profile.fuelTypeId&&Number.isSafeInteger(profile.gallonsPerHour100)&&profile.gallonsPerHour100>0)projectedRate.accounting={fuelProfile:{fuelTypeId:profile.fuelTypeId,gallonsPerHour100:profile.gallonsPerHour100}};
   if(Object.keys(projectedRate).length)rates[registration]=projectedRate;
  }
 }
 const rpaRate=ratesByKey.get('RPA');
 if(rpaRate&&!ambiguous.has('RPA')&&Number.isSafeInteger(Number(rpaRate.cents))&&Number(rpaRate.cents)>0)rates.RPA={cents:Number(rpaRate.cents)};
 const fuelPrices=list(data?.school?.fuelPrices).map(row=>{const amountCents=accounting.configuredFuelPriceCents(data,row.id,at);return {id:String(row.id||''),name:String(row.name||''),rateChanges:amountCents===null?[]:[{id:'current-'+String(row.id||''),amountCents,effectiveAt:'1970-01-01T00:00:00.000Z'}],supersededRateChangeIds:[]};});
 return {fleet,rates,fuelPrices};
}

const flightAircraftFields=new Set('tac_anterior tac_izq_anterior tac_der_anterior hobbs_anterior tac_izq_actual tac_der_actual hobbs_actual horas_diarias fecha_diaria horas_acum_50 horas_acum_100 horas_totales horas_limite ciclos_totales ciclos_limite helice1_ciclos helice2_ciclos fecha_motor fecha_helices fecha_helice1 fecha_helice2 ultimo_venc_hv ultimo_venc_fecha ultimo_venc_registry_id bitacora_horas bitacora_tac bitacora_vencimientos'.split(' '));
const linkedFlightFields=new Set('id registryId observation operationType serviceType book pilot pilotId origin destinations fee date aircraft equipmentKind hours100 timeOnGround100 rateCents costCents instructor note createdAt'.split(' '));
const entryFields=new Set('id observation operationType serviceType aircraftBefore aircraftPreviousTacId aircraft equipmentKind book bookStatus noLogbook timeOnGround100 fuelGallons100 fuelStatus fuelTypeId fuelPriceCents fuelGallonsPerHour100 fuelHourlyCostCents date pilot pilotId copilot copilotId personId personKind personName courseId mechanicId mechanicName maintenanceType maintenanceOther maintenanceFuelDate maintenanceFuelCostCents origin destinations routePassengers cancellationReason createdAt modifications tacPrevious100 tacCurrent100 aircraftHours100 tacLeftPrevious100 tacLeftCurrent100 tacLeftHours100 tacRightPrevious100 tacRightCurrent100 tacRightHours100 hobbsPrevious100 hobbsCurrent100 hobbsHours100 hobbsMeasuredHours100 hobbsAccountingSource hours100 rateCents costCents charge paxOut paxBack'.split(' '));
const aircraftBeforeFields=new Set('tac_anterior tac_izq_anterior tac_der_anterior hobbs_anterior tac_izq_actual tac_der_actual hobbs_actual horas_diarias fecha_diaria horas_acum_50 horas_acum_100 ciclos_totales ciclos_limite helice1_ciclos helice2_ciclos fecha_motor fecha_helices fecha_helice1 fecha_helice2 ultimo_venc_hv ultimo_venc_fecha ultimo_venc_registry_id'.split(' '));
function assertSupportedFlightEntry(entry){
 const paths=[];
 for(const key of Object.keys(entry||{}))if(!entryFields.has(key))paths.push('entry.'+key);
 if(entry?.aircraftBefore&&typeof entry.aircraftBefore==='object')for(const key of Object.keys(entry.aircraftBefore))if(!aircraftBeforeFields.has(key))paths.push('entry.aircraftBefore.'+key);
 if(Array.isArray(entry?.modifications)&&entry.modifications.length)paths.push('entry.modifications');
 if(paths.length)throw Error('La bitácora contiene campos no compatibles con el registro: '+paths.slice(0,8).join(', ')+'.');
}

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
function validateRoutePassengers(entry){
 if(entry?.routePassengers===undefined)return;
 const counts=entry.routePassengers,destinations=list(entry?.destinations);
 if(!Array.isArray(counts)||counts.length!==0&&counts.length!==destinations.length||counts.some(value=>value!==null&&(!Number.isSafeInteger(value)||value<0||value>99999)))throw Error('Las cantidades de pasajeros deben ser enteros entre 0 y 99999, uno por cada tramo de la ruta.');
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
 assertSupportedFlightEntry(entry);
 validateFuelEntry(entry);
 if(entry.bookStatus==='flown')validateRoutePassengers(entry);
 if(entry.bookStatus!=='maintenance-entry'&&!ownsNewEntry(entry,data,account))throw Error('Como piloto, solo puedes registrar bitácoras a tu nombre.');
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
 assertSupportedFlightEntry(entry);
 validateFuelEntry(entry);
 if(entry.bookStatus==='flown')validateRoutePassengers(entry);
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
 if(path[0]==='fleet'&&fleetKey(path[1])===c.aircraftKey&&flightAircraftFields.has(String(path[2]||'')))return ['flown','maintenance-entry'].includes(c.entry.bookStatus);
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
function validateFlightHourLimits(before={},after={},options={}){
 const entryFields=['bookStatus','aircraft','hours100','timeOnGround100','aircraftHours100','tacPrevious100','tacCurrent100','tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100','hobbsMeasuredHours100','hobbsAccountingSource'];
 const oldEntries=new Map(list(before?.school?.registry?.entries).map(row=>[String(row?.id||''),row]));
 const checkedEntryIds=new Set();
 for(const entry of list(after?.school?.registry?.entries)){
  const entryId=String(entry?.id||''),old=oldEntries.get(entryId),isNew=!old,changed=isNew||entryFields.some(field=>JSON.stringify(old?.[field])!==JSON.stringify(entry?.[field]));
  if(!changed)continue;
  oldEntries.delete(entryId);
  if(entry?.bookStatus!=='flown')continue;
  if(entryId)checkedEntryIds.add(entryId);
  if(isNew||JSON.stringify(old?.hours100)!==JSON.stringify(entry.hours100))flightHundredths(entry.hours100,'El tiempo de vuelo');
  if(isNew||JSON.stringify(old?.timeOnGround100)!==JSON.stringify(entry.timeOnGround100))flightHundredths(entry.timeOnGround100??0,'El tiempo en tierra');
  if(isNew||JSON.stringify(old?.aircraftHours100)!==JSON.stringify(entry.aircraftHours100))flightHundredths(entry.aircraftHours100??0,'Las horas para la aeronave');
  validateDualMeterSet(entry);
  if(entry.tacPrevious100!==undefined||entry.tacCurrent100!==undefined){const p=Number(entry.tacPrevious100),c=Number(entry.tacCurrent100);if(!Number.isFinite(p)||!Number.isFinite(c)||c<p||Math.round((c-p))>MAX_RECORDED_HOURS100)throw Error('La diferencia del TAC no puede superar 10.0 horas. Revisa los números ingresados.');}
 }
 const historyHourFields=['hv','anterior','actual','tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100'];
 const historyIdentity=row=>String(row?.registryId||row?.id||row?.tac_id||'').replace(/^registro-/,'');
 const normalizeHistoryValue=value=>{
  if(value===undefined)return ['undefined'];
  if(value===null)return ['null'];
  if(typeof value==='number')return Number.isFinite(value)?['number',value]:['number',String(value)];
  if(typeof value==='string'){
   const trimmed=value.trim();if(trimmed==='')return ['string',''];
   const number=Number(trimmed);return Number.isFinite(number)?['number',number]:['string',trimmed];
  }
  return [typeof value,String(value)];
 };
 const historySignature=row=>JSON.stringify(historyHourFields.map(field=>normalizeHistoryValue(row?.[field])));
 const validateHistoryRow=(field,row)=>{
  if(row?.hv!==undefined)decimalHourHundredths(row.hv,'Las horas registradas');
  if(field==='bitacora_horas')return;
  const dual=[['TAC izquierdo',row.tacLeftPrevious100,row.tacLeftCurrent100,row.tacLeftHours100],['TAC derecho',row.tacRightPrevious100,row.tacRightCurrent100,row.tacRightHours100],['Hobbs',row.hobbsPrevious100,row.hobbsCurrent100,row.hobbsHours100]];
  if(dual.some(([,p,c,h])=>p!==undefined||c!==undefined||h!==undefined))validateDualMeterSet(row,' vinculada');
  else if(row.anterior!==undefined||row.actual!==undefined){const previous=Number(row.anterior),current=Number(row.actual);if(!Number.isFinite(previous)||!Number.isFinite(current)||current<previous||Math.round((current-previous)*100)>MAX_RECORDED_HOURS100)throw Error('La diferencia del TAC no puede superar 10.0 horas. Revisa los números ingresados.');}
 };
 const fleetKeys=new Set([...Object.keys(before?.fleet||{}),...Object.keys(after?.fleet||{})]);
 for(const fleetKeyName of fleetKeys){
  const oldFleet=before?.fleet?.[fleetKeyName]||{},newFleet=after?.fleet?.[fleetKeyName]||{};
  for(const field of ['bitacora_tac','bitacora_horas']){
   const priorByIdentity=new Map(),priorSignatureCounts=new Map();
   for(const prior of list(oldFleet[field])){
    const identity=historyIdentity(prior);
    if(identity){const key=String(identity),rows=priorByIdentity.get(key)||[];rows.push(prior);priorByIdentity.set(key,rows);}
    const signature=historySignature(prior);priorSignatureCounts.set(signature,(priorSignatureCounts.get(signature)||0)+1);
   }
   for(const row of list(newFleet[field])){
    const identity=historyIdentity(row);
    // A pilot save is allowed to append or correct only the flight rows tied
    // to the registry entry being changed. Legacy aircraft history may contain
    // valid >10 h values and can be reordered or normalized while the pilot
    // submits a new flight. The write-path guard already requires each new
    // pilot history row to carry this registryId, so skip unrelated history.
    if(options.pilotSave&&!checkedEntryIds.has(String(identity||'')))continue;
    const identityRows=identity?priorByIdentity.get(String(identity)):null,prior=identityRows?.shift();
    const currentSignature=historySignature(row);
    if(prior){
     const priorSignature=historySignature(prior),count=priorSignatureCounts.get(priorSignature)||0;
     if(count>1)priorSignatureCounts.set(priorSignature,count-1);else priorSignatureCounts.delete(priorSignature);
     if(priorSignature===currentSignature&&!checkedEntryIds.has(String(identity)))continue;
     validateHistoryRow(field,row);continue;
    }
    // Legacy history can be reordered or normalized during a save. Compare its
    // measured values as a multiset rather than assuming that row positions stay
    // fixed. Any genuinely new or edited row still passes through the 10-hour cap.
    const matchingCount=priorSignatureCounts.get(currentSignature)||0;
    if(matchingCount>0){if(matchingCount>1)priorSignatureCounts.set(currentSignature,matchingCount-1);else priorSignatureCounts.delete(currentSignature);if(!checkedEntryIds.has(String(identity||'')))continue;}
    validateHistoryRow(field,row);
   }
  }
 }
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

function validateNewMaintenanceEntries(before,after,account={}){
 const oldIds=new Set(list(before?.school?.registry?.entries).map(row=>String(row?.id||''))),accounting=require('./aircraft-accounting');
 for(const entry of list(after?.school?.registry?.entries)){
  if(entry?.bookStatus!=='maintenance-entry'||oldIds.has(String(entry.id||'')))continue;
  const mechanicId=String(entry.mechanicId||'').trim(),mechanicName=String(entry.mechanicName||'').trim();
  if(!validDate(entry.date)||!String(entry.aircraft||'').trim()||!mechanicName||mechanicName.length>200||mechanicId.length>128)throw Error('Escribe el nombre del mecánico y completa los datos de mantenimiento.');
  if(entry.noLogbook===true?String(entry.book||'').trim()!=='':!String(entry.book||'').trim())throw Error('Indica el número de bitácora o elige Sin bitácora.');
  if(!['inspection','line','other'].includes(entry.maintenanceType)||entry.maintenanceType==='other'&&!String(entry.maintenanceOther||'').trim()||entry.maintenanceOther!==undefined&&String(entry.maintenanceOther).length>300)throw Error('Completa el tipo de mantenimiento.');
  const isMaintenanceDossier=person=>person&&String(person.name||'').normalize('NFKC').trim().toLocaleLowerCase('es')==='mantenimiento de aviones',maintenancePeople=list(after?.school?.students).filter(isMaintenanceDossier),existingMaintenancePeople=list(before?.school?.students).filter(isMaintenanceDossier),maintenancePerson=maintenancePeople[0];
  if(entry.pilot||entry.pilotId||entry.copilot||entry.copilotId||entry.personKind!=='student'||maintenancePeople.length!==1||existingMaintenancePeople.length!==1||String(entry.personId||'')!==String(maintenancePerson?.id||'')||String(existingMaintenancePeople[0]?.id||'')!==String(maintenancePerson?.id||'')||entry.personName!==maintenancePerson?.name||Number(entry.hours100)!==0||entry.charge!==false||Number(entry.rateCents||0)!==0||Number(entry.costCents||0)!==0)throw Error('Un registro de mantenimiento solo puede vincular el expediente Mantenimiento de aviones ya existente y no puede incluir piloto, pasajero, horas de vuelo ni cargo de servicio.');
  const old=aircraftRecord(before,entry.aircraft),updated=aircraftRecord(after,entry.aircraft);if(!old||!updated)throw Error('No se encontró el estado de la aeronave. Actualiza la página.');
  const delta=entryHundred(entry.aircraftHours100);if(delta===null||delta<=0||delta>MAX_RECORDED_HOURS100)throw Error('La diferencia del tacómetro de mantenimiento no puede superar 10.0 horas.');
  const dual=['tacLeftPrevious100','tacLeftCurrent100','tacRightPrevious100','tacRightCurrent100','hobbsPrevious100','hobbsCurrent100'].every(key=>entryHundred(entry[key])!==null);
  if(dual){validateDualMeterSet(entry,' de mantenimiento');if(Number(entry.hobbsHours100)!==delta)throw Error('La diferencia de Hobbs no coincide con las horas registradas para la aeronave.');for(const [field,value]of [['tac_izq_anterior',entry.tacLeftPrevious100],['tac_der_anterior',entry.tacRightPrevious100],['hobbs_anterior',entry.hobbsPrevious100]])if(old[field]!=null&&old[field]!==''&&aircraftAmount100(old[field])!==value)throw Error('El tacómetro cambió desde que abriste el registro. Actualiza la página.');for(const [field,value]of [['tac_izq_anterior',entry.tacLeftCurrent100],['tac_der_anterior',entry.tacRightCurrent100],['hobbs_anterior',entry.hobbsCurrent100]])assertAircraftAmount(updated[field],value,'la lectura de mantenimiento');}
  else{const previous=entryHundred(entry.tacPrevious100),current=entryHundred(entry.tacCurrent100);if(previous===null||current===null||current-previous!==delta||old.tac_anterior!=null&&old.tac_anterior!==''&&aircraftAmount100(old.tac_anterior)!==previous)throw Error('El TAC cambió desde que abriste el registro. Actualiza la página.');assertAircraftAmount(updated.tac_anterior,current,'la lectura TAC de mantenimiento');}
  for(const [field,amount]of [['horas_acum_50',old.horas_acum_50??old.horas_totales],['horas_acum_100',old.horas_acum_100??old.horas_limite]])assertAircraftAmount(updated[field],aircraftAmount100(amount)+delta,'las horas acumuladas de mantenimiento');
  const multimotor=['HP880BL','HP18BLM','HP1805BLM','HP1186'].includes(fleetKey(entry.aircraft)),componentChanges=dual?[['ciclos_totales',entry.tacLeftHours100],['ciclos_limite',entry.tacRightHours100],['helice1_ciclos',entry.tacLeftHours100],['helice2_ciclos',entry.tacRightHours100]]:[['ciclos_totales',delta],['ciclos_limite',delta],...(multimotor?[['helice1_ciclos',delta],['helice2_ciclos',delta]]:[])];
  for(const [field,amount]of componentChanges)assertAircraftAmount(updated[field],aircraftAmount100(old[field]??0)+amount,'el contador '+field+' del mantenimiento');
  if(updated.ultimo_venc_registry_id!==entry.id||aircraftAmount100(updated.ultimo_venc_hv)!==delta)throw Error('La bitácora de mantenimiento no quedó enlazada con las horas de la aeronave.');
  const profile=before?.school?.rates?.[entry.aircraft]?.accounting?.fuelProfile,price=accounting.configuredFuelPriceCents(before,profile?.fuelTypeId,Date.now()),hourly=accounting.fuelHourlyCostCents(before,entry.aircraft,Date.now());if(!profile||price===null||hourly===null||entry.fuelTypeId!==profile.fuelTypeId||entry.fuelPriceCents!==price||entry.fuelGallonsPerHour100!==profile.gallonsPerHour100||entry.fuelHourlyCostCents!==hourly||entry.maintenanceFuelCostCents!==Math.round(delta*hourly/100)||entry.maintenanceFuelDate!==entry.date)throw Error('El gasto de combustible de mantenimiento no coincide con la tarifa vigente de la aeronave. Actualiza la página.');
  const tac=list(updated.bitacora_tac).find(row=>String(row?.registryId||'')===String(entry.id)),hours=list(updated.bitacora_horas).find(row=>String(row?.registryId||'')===String(entry.id));if(!tac||!hours||String(tac.id||'')!=='registro-'+entry.id||String(hours.tac_id||'')!=='registro-'+entry.id||aircraftAmount100(tac.hv)!==delta||aircraftAmount100(hours.hv)!==delta)throw Error('Falta el movimiento de tacómetro vinculado al mantenimiento.');
  if(dual){for(const [field,value]of [['tacLeftPrevious100',entry.tacLeftPrevious100],['tacLeftCurrent100',entry.tacLeftCurrent100],['tacLeftHours100',entry.tacLeftHours100],['tacRightPrevious100',entry.tacRightPrevious100],['tacRightCurrent100',entry.tacRightCurrent100],['tacRightHours100',entry.tacRightHours100],['hobbsPrevious100',entry.hobbsPrevious100],['hobbsCurrent100',entry.hobbsCurrent100],['hobbsHours100',entry.hobbsHours100]])if(tac[field]!==value||hours[field]!==value)throw Error('Las lecturas del historial no coinciden con el mantenimiento.');}
  else if(aircraftAmount100(tac.anterior)!==entryHundred(entry.tacPrevious100)||aircraftAmount100(tac.actual)!==entryHundred(entry.tacCurrent100))throw Error('Las lecturas del historial no coinciden con el mantenimiento.');
 }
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
   for(const field of ['fuelTypeId','fuelPriceCents','fuelGallonsPerHour100','fuelHourlyCostCents'])if(JSON.stringify(old[field])!==JSON.stringify(entry[field]))throw Error('El cálculo de combustible de una bitácora guardada no se puede modificar.');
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
  if(isPilot&&entry.bookStatus!=='maintenance-entry'&&!ownsNewEntry(entry,before,account))throw Error('Como piloto, solo puedes registrar bitácoras a tu nombre.');
  if(entry.bookStatus==='maintenance-entry'||entry.bookStatus!=='flown')continue;
  touched.add(id);
  const accounting=require('./aircraft-accounting'),service=entry.serviceType|| (entry.operationType==='charter'?'charter':'instruction');
  if(!accounting.SERVICE_TYPES.includes(service))throw Error('Selecciona una tarifa de servicio válida.');
  entry.serviceType=service;entry.operationType=service==='charter'?'charter':'instruction';
  const fuelProfile=before?.school?.rates?.[entry.aircraft]?.accounting?.fuelProfile;
  const fuelPrice=fuelProfile?accounting.configuredFuelPriceCents(before,fuelProfile.fuelTypeId,Date.now()):null;
  const fuelHourly=fuelProfile?accounting.fuelHourlyCostCents(before,entry.aircraft,Date.now()):null;
  const hasFuelSnapshot=['fuelTypeId','fuelPriceCents','fuelGallonsPerHour100','fuelHourlyCostCents'].some(key=>entry[key]!==undefined);
  if(fuelProfile&&fuelPrice!==null&&fuelHourly!==null){
   if(entry.fuelTypeId!==fuelProfile.fuelTypeId||entry.fuelPriceCents!==fuelPrice||entry.fuelGallonsPerHour100!==fuelProfile.gallonsPerHour100||entry.fuelHourlyCostCents!==fuelHourly)throw Error('El cálculo de combustible cambió. Actualiza la página antes de guardar.');
  }else if(hasFuelSnapshot)throw Error('El cálculo de combustible no está configurado o vigente. Actualiza la página antes de guardar.');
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

module.exports={matchedPilot,owns,ownsNewEntry,aircraftContext,flightContext,logbookWriteContext,allowsPilotPath,appendedFlightArray,appendedRegistryEntry,assertOwnedMutation,applyPilotRates,validatePilotFlightMutation,validateFuelEntry,validateNewMaintenanceEntries,validateFlightHourLimits};
