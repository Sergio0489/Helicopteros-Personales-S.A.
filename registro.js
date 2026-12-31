/* Registro: one cloud commit for aircraft, person and flight record. */
(function(){'use strict';
const flightHours=n=>(Number(n||0)/100).toFixed(1);const aircraftHours=n=>(Number(n||0)/100).toFixed(2);
const esc=escapeRecord,arr=x=>Array.isArray(x)?x:[],uid=()=>crypto.randomUUID(),fmt=n=>(Number(n||0)/100).toFixed(2);
const airports=`Achutupo|MPAC
Ailigandí|MPAI
Aguadulce (histórico)|
Aguadulce · Ofelina|MPIO
Marcos Gelabert|MPMG
Arenas|MPAR
Barú|MPBR
Bocas del Toro|MPBO
Caledonia|MPCA
Calzada Larga|MPCL
Cartí (histórico)|
Casaya|MPCS
Chame|MPCM
Chame Mayor|MPMC
Changuinola|MPCH
Changuinola · Finca 67|MPSS
Chitré|MPCE
Coiba|MPCO
Colón|MPEJ
Contadora|MPRA
Corazón de Jesús|MPCJ
David|MPDA
El Porvenir|MPVR
El Real|MPRE
El Roble · Santa Rosa|MPSR
Finca 45|MPFC
Finca Fátima|
Garachiné|MPGA
Guararé|MPGU
Guayabito (histórico)|MPGS
Islas Secas|MPSE
Jaqué|MPJE
La Cabezona (histórico)|MPCB
La Especial|MPES
La Palma (histórico)|MPLP
La Palma · Miraflores|MPMF
Lagartero · Lago Bay|MPLY
Las Lajas|MPLA
Las Lajas · Missions Beyond|MPMB
Las Moras (histórico)|MPMO
Mamitupo|MPMA
Mansucum|MPMN
Mulatupo|MPMU
Ogobsucum|MPOG
Panamá Pacífico|MPPA
Pedasí|MPPD
Pedro González|MPFE
Penonomé|MPPN
Pixvae|MPPX
Playón Chico|MPPH
Puerto Obaldía|MPOA
Puerto Piña|MPPI
Punta Barco|
Punta Cocos|MPPU
Punta Patiño|MPRP
Río Azúcar|MPRZ
Río Hato|MPSM
Río Sidra|MPRS
Sambú|MPSB
San José|MPSJ
San Miguel|MPMI
Santa Fe|MPRG
Santiago|MPSA
Sherman (histórico)|MPFS
Ticantikí|MPTI
Tocumen|MPTO
Tonosí (histórico)|
Tubualá|MPTU
Ustupo|MPUP
Viveros (histórico)|MPVI
Volcán|MPVC
Wannukandí|MPWN
Yaviza (histórico)|`.split('\n').map(line=>{const [name,code]=line.split('|');return {name,code};});
// Initial name catalogue: AAC AIP AD 1.3 index and List of airports in Panama, consulted 12 Oct 2026.
const sourceURL='https://www.aeronautica.gob.pa/ais-aip/';
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const pickerKey=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
const MAX_FLIGHT_HOURS100=1000;
function number100(s,max=99999.99){s=String(s??'').trim();if(!/^\d+(?:\.\d{1,2})?$/.test(s)||Number(s)>max)return null;const [a,b='']=s.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));}
const flightDuration100=value=>{const n=number100(value,10);return n!==null&&n%10===0?n:null;};
function registry(data=previewData){return {entries:[],clients:[],destinations:[],...data.school?.registry};}
function people(data=previewData){return [...arr(data.school?.students).map(s=>({...s,kind:'student',label:s.name+' · Estudiante · '+(s.identity||s.id.slice(0,8))})),...arr(registry(data).clients).map(s=>({...s,kind:'client',label:s.name+' · Cliente · '+s.id.slice(0,8)}))];}
function resolvePerson(value,data=previewData){const all=people(data),exact=all.find(s=>s.label===value);if(exact)return exact;const matches=all.filter(s=>norm(s.name)===norm(value));if(matches.length>1)throw Error('Hay varias personas con ese nombre. Selecciona el expediente de la lista.');return matches[0]||null;}
function resolvePilot(value,data=previewData,id=''){
 const name=String(value||'').trim(),pilots=arr(data.pilotos),matches=id?pilots.filter(p=>String(p?.id||'')===String(id)):pilots.filter(p=>pickerKey(p?.nombre||p?.name)===pickerKey(name));
 if(matches.length!==1)throw Error('Selecciona un piloto registrado en la lista.');
 const pilot=matches[0],pilotName=String(pilot.nombre||pilot.name||'').trim();
 if(!pilotName||pickerKey(pilotName)!==pickerKey(name))throw Error('El piloto seleccionado cambió. Vuelve a elegirlo de la lista.');
 return pilot;
}
function destinations(data=previewData){return [...new Set([...airports.map(a=>a.name+(a.code?(['MPCL','MPMG'].includes(a.code)?' - ':' · ')+a.code:'')),...arr(registry(data).destinations)])].sort((a,b)=>a.localeCompare(b,'es'));}
const isRPA=reg=>reg==='RPA';
const isSim=reg=>reg==='Simulador';
const isVirtual=reg=>isRPA(reg)||isSim(reg);
function configuredRateCents(data,registration,serviceType='instruction',at=new Date()){
 if(isSim(registration))return serviceType==='instruction'?9000:null;
 const key=String(registration||'').replace(/[^a-z0-9]/gi,'').toUpperCase(),matches=Object.entries(data?.school?.rates||{}).filter(([name])=>String(name||'').replace(/[^a-z0-9]/gi,'').toUpperCase()===key);
 if(matches.length!==1)return null;return window.HPAircraftAccounting?.configuredRate(data,registration,serviceType,at)??null;
}
const equipmentName=reg=>isRPA(reg)?'RPA (Drone)':reg;
const isMono=reg=>fleet.some(a=>a.reg===reg&&a.type==='fixed')&&!isMultimotor(reg);
const isDualTAC=reg=>['HP880BL'].includes(String(reg||'').replace(/-/g,'').toUpperCase());
const dualMeters=[
 {key:'left',label:'TAC motor izquierdo',previous:'tacLeftPrevious',current:'tacLeftCurrent',stored:'tac_izq_anterior',previous100:'tacLeftPrevious100',current100:'tacLeftCurrent100',hours100:'tacLeftHours100'},
 {key:'right',label:'TAC motor derecho',previous:'tacRightPrevious',current:'tacRightCurrent',stored:'tac_der_anterior',previous100:'tacRightPrevious100',current100:'tacRightCurrent100',hours100:'tacRightHours100'},
 {key:'hobbs',label:'Hobbs',previous:'hobbsPrevious',current:'hobbsCurrent',stored:'hobbs_anterior',previous100:'hobbsPrevious100',current100:'hobbsCurrent100',hours100:'hobbsHours100'}
];
const hasDualMeters=entry=>!!entry&&dualMeters.every(m=>[m.previous100,m.current100,m.hours100].every(k=>entry[k]!==undefined&&entry[k]!==null&&entry[k]!==''&&Number.isFinite(Number(entry[k]))));
const suggestedHours=(reg,delta)=>isMono(reg)&&delta!==null?Math.round(delta*1275/10000)*10:null;
function assignedCourse(person,reg){if(person?.kind!=='student')return null;const courses=arr(person.courses).filter(c=>!c.licenseDate&&!/^(Licencia|Habilitación)/i.test(c.status||'')).filter(c=>isSim(reg)?c.type==='ifr':isRPA(reg)?c.type==='rpa':c.type!=='rpa');return courses.length===1?courses[0]:null;}
function findPerson(data,entry){return entry.personKind==='student'?arr(data.school?.students).find(s=>s.id===entry.personId):arr(registry(data).clients).find(s=>s.id===entry.personId);}
function personFlight(data,entry){const person=findPerson(data,entry);if(!person)throw Error('El expediente vinculado ya no existe.');const flights=entry.courseId?arr(person.courses).find(c=>c.id===entry.courseId)?.flights:entry.personKind==='student'?person.registryFlights:person.flights;const flight=arr(flights).find(f=>f.registryId===entry.id);if(!flight)throw Error('No se encontró la sesión vinculada.');return flight;}
function prepareStatusRegistration(base,f,id,status){
 if(status==='maintenance-entry')return prepareMaintenanceRegistration(base,f,id);
 const next=structuredClone(base);next.school ||= {version:1,students:[],rates:{},intakes:[]};next.school.students ||= [];next.school.registry=structuredClone(registry(next));const r=next.school.registry;
 if(r.entries.some(e=>e.id===id))return {next:base,duplicate:true};
 if(!['weather','maintenance','maintenance-entry','cancelled','no-show'].includes(status))throw Error('Selecciona un estado de vuelo válido.');
 const aircraft=fleet.find(a=>a.reg===f.aircraft);if(!aircraft)throw Error('Selecciona la aeronave del vuelo.');
 if(!Number.isFinite(dayNumber(f.date)))throw Error('Revisa la fecha DD/MM/AAAA.');if(!String(f.pilot||'').trim())throw Error('Ingresa o selecciona el piloto / instructor.');if(!String(f.person||'').trim())throw Error('Selecciona el expediente del estudiante / cliente.');
 const pilot=resolvePilot(f.pilot,next,window.ROLE_VIEW?.role==='Piloto'?window.ROLE_VIEW.currentPilotId:f.pilotId);
 const date=isoFecha(f.date),personName=status==='maintenance-entry'?'Mantenimiento de aviones':f.person,person=resolvePerson(personName,next);if(!person)throw Error(status==='maintenance-entry'?'No se encontró el expediente “Mantenimiento de aviones”. Contacta a Dirección.':'Para registrar una cancelación o no show, selecciona un expediente existente.');if(status==='no-show'&&person.kind!=='student')throw Error('El no show solo se registra contra el expediente de un estudiante.');if(status==='maintenance-entry'&&person.kind!=='student')throw Error('El expediente “Mantenimiento de aviones” debe ser de estudiante.');
 const reason=status==='weather'?'Cancelado por weather':status==='maintenance'?'Cancelado por mantenimiento':String(f.cancellationReason||'').trim();if(status==='cancelled'&&(!reason||reason.length>500))throw Error('Escribe la razón de la cancelación (máximo 500 caracteres).');
 const serviceType=f.serviceType|| (f.operationType==='charter'?'charter':'instruction'),entry={id,aircraft:aircraft.reg,equipmentKind:'vuelo',book:'',bookStatus:status,date,pilot:pilot.nombre||pilot.name,copilot:String(f.copilot||'').trim(),pilotId:String(pilot.id),personId:person.id,personKind:person.kind,personName:person.name,operationType:serviceType==='charter'?'charter':'instruction',serviceType,hours100:0,aircraftHours100:0,tacPrevious100:null,tacCurrent100:null,origin:'',destinations:[],cancellationReason:reason,createdAt:new Date().toISOString(),modifications:[]};r.entries.push(entry);return {next,entry,idx:fleet.findIndex(a=>a.reg===aircraft.reg)};
}
function prepareMaintenanceRegistration(base,f,id){
 const next=structuredClone(base);next.school ||= {version:1,students:[],rates:{},intakes:[]};next.school.registry=structuredClone(registry(next));const r=next.school.registry;
 if(r.entries.some(entry=>entry.id===id))return {next:base,duplicate:true};
 const aircraft=fleet.find(item=>item.reg===f.aircraft);if(!aircraft)throw Error('Selecciona la aeronave donde se hizo el mantenimiento.');if(!Number.isFinite(dayNumber(f.date)))throw Error('Revisa la fecha DD/MM/AAAA.');
 const maintenancePerson=resolvePerson('Mantenimiento de aviones',next);if(!maintenancePerson||maintenancePerson.kind!=='student')throw Error('No se encontró el expediente de estudiante “Mantenimiento de aviones”. Contacta a Dirección.');
 const mechanicName=String(f.mechanicName||'').trim(),mechanicMatches=arr(f.maintenanceUsers).filter(user=>String(user.id||'')===String(f.mechanicId||'')&&pickerKey(user.name)===pickerKey(mechanicName));if(!mechanicName||mechanicMatches.length!==1)throw Error('Selecciona un mecánico de la lista de usuarios del sistema.');
 const maintenanceType=String(f.maintenanceType||'');if(!['inspection','line','other'].includes(maintenanceType))throw Error('Selecciona el tipo de mantenimiento.');const maintenanceOther=String(f.maintenanceOther||'').trim();if(maintenanceType==='other'&&!maintenanceOther)throw Error('Especifica el tipo de mantenimiento.');if(maintenanceOther.length>300)throw Error('La especificación debe tener hasta 300 caracteres.');
 const date=isoFecha(f.date),bookMode=f.maintenanceBookMode==='none'?'none':'number',book=String(f.book||'').trim();if(bookMode==='number'&&!book)throw Error('Escribe el número de bitácora o selecciona “Sin bitácora”.');if(bookMode==='none'&&book)throw Error('Quita el número de bitácora o selecciona anotarlo.');
 const key=aircraftKey(aircraft.reg),before=decodeAircraft(next.fleet[key]||{}),d=structuredClone(before),dual=isDualTAC(aircraft.reg),readings=dual?readDualMeters(f,before):null,prior=dual?null:number100(f.previous),current=dual?null:number100(f.current),stored=number100(before.tac_anterior);
 if(!dual&&(prior===null||current===null||current<=prior))throw Error('Ingresa lecturas TAC válidas; el tacómetro actual debe ser mayor al anterior.');if(!dual&&before.tac_anterior!==''&&before.tac_anterior!=null&&stored!==prior)throw Error('El TAC cambió desde que abriste el registro. Vuelve a seleccionar la aeronave.');
 const delta=dual?readings.hobbs.hours:current-prior;if(!Number.isSafeInteger(delta)||delta<=0||delta>MAX_FLIGHT_HOURS100)throw Error('La diferencia del tacómetro no puede superar 10.0 horas. Revisa los números ingresados.');
 const profile=next.school.rates?.[aircraft.reg]?.accounting?.fuelProfile,price=window.HPAircraftAccounting.configuredFuelPriceCents(next,profile?.fuelTypeId,new Date()),hourly=window.HPAircraftAccounting.fuelHourlyCostCents(next,aircraft.reg,new Date());if(!profile||price===null||hourly===null)throw Error('Configura en Tarifas el tipo, el precio por galón y el consumo por hora de esta aeronave antes de guardar el gasto de mantenimiento.');
 const leftDelta=dual?readings.left.hours:delta,rightDelta=dual?readings.right.hours:delta,fecha=fechaVista(date),hora=getHoraPanama(),createdAt=new Date().toISOString(),meterRecord=dual?{...Object.fromEntries(dualMeters.flatMap(m=>[[m.previous100,readings[m.key].previous],[m.current100,readings[m.key].current],[m.hours100,readings[m.key].hours]])),hobbsMeasuredHours100:readings.hobbs.hours,hobbsAccountingSource:readings.left.hours>=readings.right.hours?'left':'right'}:{};
 const add=field=>{const raw=d[field];if(raw!==''&&raw!=null&&!Number.isFinite(Number(raw)))throw Error('Revisa las horas actuales de la aeronave.');d[field]=fmt(Math.round(Number(raw||0)*100)+delta);};for(const field of ['horas_acum_50','horas_acum_100'])add(field);if(dual)applyDualComponentChange(d,leftDelta,rightDelta);else for(const field of ['ciclos_totales','ciclos_limite',...(isMultimotor(aircraft.reg)?['helice1_ciclos','helice2_ciclos']:[])])add(field);
 d.horas_totales=d.horas_acum_50;d.horas_limite=d.horas_acum_100;if(!dual)d.tac_anterior=fmt(current);else for(const meter of dualMeters){d[meter.stored]=fmt(readings[meter.key].current);d[meter.stored.replace('_anterior','_actual')]='';}d.horas_diarias='';d.fecha_diaria=fecha+' '+hora;d.ultimo_venc_hv=fmt(delta);d.ultimo_venc_fecha=fecha+' '+hora;d.ultimo_venc_registry_id=id;d.bitacora_horas ||= [];d.bitacora_tac ||= [];const tacId='registro-'+id;d.bitacora_tac.push({id:tacId,registryId:id,hour_index:d.bitacora_horas.length,fecha,hora,anterior:dual?'':fmt(prior),actual:dual?'':fmt(current),hv:fmt(delta),...meterRecord,modificaciones:[]});d.bitacora_horas.push({registryId:id,tac_id:tacId,fecha,hora,hv:fmt(delta),acum:d.horas_acum_100,...meterRecord});
 for(const [kind]of vencimientoComponents(aircraft.reg))d[kind==='motor'?'fecha_motor':kind==='helices'?'fecha_helices':'fecha_'+kind]=fecha+' '+hora;appendVencimientoRecord(aircraft.reg,before,d);const venc=d.bitacora_vencimientos?.at(-1);if(venc&&d.bitacora_vencimientos.length>arr(before.bitacora_vencimientos).length)Object.assign(venc,{registryId:id,fecha,hora});if(window.ROLE_VIEW?.role!=='Piloto'){next.undoFleet ||= {};const undo=next.undoFleet[key] ||= [];undo.push(before);if(undo.length>20)undo.shift();}next.fleet[key]=d;
 const maintenanceFuelCostCents=Math.round(delta*hourly/100),entry={id,aircraft:aircraft.reg,equipmentKind:'vuelo',operationType:'maintenance',serviceType:'maintenance',book:bookMode==='none'?'':book,bookStatus:'maintenance-entry',noLogbook:bookMode==='none',date,pilot:'',pilotId:'',copilot:'',personId:String(maintenancePerson.id),personKind:'student',personName:String(maintenancePerson.name),mechanicId:String(mechanicMatches[0].id),mechanicName:String(mechanicMatches[0].name),maintenanceType,maintenanceOther:maintenanceType==='other'?maintenanceOther:'',origin:'',destinations:[],routePassengers:[],hours100:0,aircraftHours100:delta,tacPrevious100:dual?null:prior,tacCurrent100:dual?null:current,...meterRecord,fuelTypeId:profile.fuelTypeId,fuelPriceCents:price,fuelGallonsPerHour100:profile.gallonsPerHour100,fuelHourlyCostCents:hourly,maintenanceFuelDate:date,maintenanceFuelCostCents,rateCents:0,costCents:0,charge:false,observation:String(f.observation||'').trim(),createdAt,modifications:[]};
 const aircraftBeforeFields=['tac_anterior','tac_izq_anterior','tac_der_anterior','hobbs_anterior','tac_izq_actual','tac_der_actual','hobbs_actual','horas_acum_50','horas_acum_100','ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos','fecha_diaria','fecha_motor','fecha_helices','fecha_helice1','fecha_helice2','ultimo_venc_hv','ultimo_venc_fecha',...dualMeters.flatMap(m=>[m.stored,m.stored.replace('_anterior','_actual')])];entry.aircraftBefore=Object.fromEntries(aircraftBeforeFields.filter(field=>before[field]!==undefined).map(field=>[field,before[field]]));entry.aircraftPreviousTacId=arr(before.bitacora_tac).at(-1)?.id||null;r.entries.push(entry);r.destinations ||= [];return {next,entry,idx:fleet.findIndex(item=>item.reg===aircraft.reg)};
}
function readDualMeters(f,before){
 const result={};for(const meter of dualMeters){const previous=number100(f[meter.previous]),current=number100(f[meter.current]);if(previous===null||current===null||current<=previous)throw Error('Ingresa lecturas válidas para '+meter.label+'; el actual debe ser mayor al anterior.');const stored=number100(before[meter.stored]);if(stored!==null&&stored!==previous)throw Error(meter.label+' cambió desde que abriste el registro. Vuelve a seleccionar la aeronave.');const hours=current-previous;if(hours>MAX_FLIGHT_HOURS100)throw Error('La diferencia de '+meter.label+' supera 10.0 horas. Revisa los números ingresados.');result[meter.key]={previous,current,hours};}return result;
}
function addDualComponentHours(d,key,cents){if(!cents)return;const raw=d[key];if(raw!==''&&raw!=null&&!Number.isFinite(Number(raw)))throw Error('Revisa las horas actuales de los componentes.');const next=Math.round(Number(raw||0)*100)+cents;if(next<0)throw Error('La corrección produciría horas negativas. Revisa las lecturas.');d[key]=fmt(next);}
function applyDualComponentChange(d,leftCents,rightCents){addDualComponentHours(d,'ciclos_totales',leftCents);addDualComponentHours(d,'helice1_ciclos',leftCents);addDualComponentHours(d,'ciclos_limite',rightCents);addDualComponentHours(d,'helice2_ciclos',rightCents);}
const noRefuelLabel='No se gaseó';
function fuelAmount100(value){
 const raw=String(value??'').trim();
 if(!raw||raw===noRefuelLabel)return 0;
 return number100(raw.replace(',','.').replace(/^\./,'0.'));
}
function fuelIsRequired(now=Date.now()){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Panama'}).format(new Date(now))>='2027-01-01';}
function prepareRegistration(base,f,id){
 const status=f.bookStatus||'flown';if(status==='maintenance-entry')return prepareMaintenanceRegistration(base,f,id);if(status!=='flown')return prepareStatusRegistration(base,f,id,status);
 const next=structuredClone(base);next.school ||= {version:1,students:[],rates:{},intakes:[]};next.school.students ||= [];next.school.registry=structuredClone(registry(next));const r=next.school.registry;
 if(r.entries.some(e=>e.id===id))return {next:base,duplicate:true};
 const serviceType=f.serviceType|| (f.operationType==='charter'?'charter':'instruction');if(!['instruction','charter','partner','demo','exam'].includes(serviceType))throw Error('Selecciona un tipo de servicio válido.');const operationType=serviceType==='charter'?'charter':'instruction';
 const rpa=isVirtual(f.aircraft),aircraft=rpa?{reg:f.aircraft}:fleet.find(a=>a.reg===f.aircraft);if(!aircraft)throw Error('Selecciona una aeronave.');
 if(!String(f.book||'').trim())throw Error('Ingresa el número de bitácora.');if(!Number.isFinite(dayNumber(f.date)))throw Error('Revisa la fecha DD/MM/AAAA.');
 if(!String(f.pilot||'').trim())throw Error('Ingresa o selecciona el piloto / instructor.');if(!String(f.person||'').trim())throw Error('Ingresa o selecciona el estudiante / cliente.');
 const pilot=resolvePilot(f.pilot,next,window.ROLE_VIEW?.role==='Piloto'?window.ROLE_VIEW.currentPilotId:f.pilotId),pilotName=String(pilot.nombre||pilot.name).trim();
 const origin=String(f.origin||'').trim();if(!origin)throw Error('Ingresa el aeropuerto de origen.');
 const route=arr(f.destinations).map(s=>String(s).trim()).filter(Boolean);if(!route.length)throw Error('Ingresa al menos un destino.');
 const key=aircraftKey(aircraft.reg),before=decodeAircraft(next.fleet[key]||{}),d=structuredClone(before),dual=!rpa&&isDualTAC(aircraft.reg),readings=dual?readDualMeters(f,before):null,prior=rpa?null:number100(f.previous),current=rpa?null:number100(f.current),hours=flightDuration100(f.hours),stored=number100(before.tac_anterior);
 if(!rpa&&!dual&&(prior===null||current===null||current<prior))throw Error('Ingresa TAC válidos; el actual no puede ser menor al anterior.');
 if(!rpa&&!dual&&before.tac_anterior!==''&&before.tac_anterior!=null&&stored!==prior)throw Error('El TAC de la aeronave cambió. Vuelve a seleccionarla antes de guardar.');
 if(hours===null||hours<=0)throw Error('El tiempo de vuelo debe ser mayor que cero y estar en incrementos de 0.1 horas.');
 const pax=key=>{const raw=String(f[key]??'').trim();if(!raw)return 0;if(!/^\d{1,5}$/.test(raw))throw Error('Ingresa una cantidad de pasajeros entera entre 0 y 99999.');return Number(raw);};
 const rawRoutePassengers=Array.isArray(f.routePassengers)?f.routePassengers:[];
 const routePassengers=rawRoutePassengers.length?rawRoutePassengers.map(raw=>{const value=String(raw??'').trim();if(!value)return null;if(!/^\d{1,5}$/.test(value))throw Error('Cada cantidad de pasajeros debe ser un entero entre 0 y 99999.');return Number(value);}):[];
 if(routePassengers.length&&routePassengers.length!==route.length)throw Error('La cantidad de pasajeros debe corresponder a cada tramo de la ruta.');
 const paxOut=routePassengers.length?(routePassengers[0]??0):pax('out'),paxBack=routePassengers.length>1?(routePassengers[1]??0):pax('back'),date=isoFecha(f.date),book=f.book.trim();
 const fuelGallons100=fuelAmount100(f.fuelGallons);
 const noRefuel=f.fuelStatus==='no-refuel'||String(f.fuelGallons??'').trim()===noRefuelLabel;
 if(fuelGallons100===null)throw Error('Ingresa los galones de combustible con hasta dos decimales.');
 if(noRefuel&&fuelGallons100>0)throw Error('La cantidad no puede ser mayor que cero si seleccionaste “No se gaseó”.');
 const fuelStatus=rpa||noRefuel?'no-refuel':fuelGallons100>0?'refueled':'unreported';
 if(fuelIsRequired()&&fuelStatus==='unreported')throw Error('Registra los galones de combustible o selecciona “No se gaseó”. Este dato es obligatorio desde el 1 de enero de 2027.');
 if(r.entries.some(e=>e.aircraft===aircraft.reg&&e.date===date&&norm(e.book)===norm(book)&&(dual?dualMeters.every(m=>e[m.current100]===readings[m.key].current):e.tacCurrent100===current)))throw Error('Ya existe ese registro de bitácora y tacómetro. Revisa el historial para evitar duplicarlo.');
 let person=resolvePerson(f.person,next),newPerson=false;
 if(!person){const kind=operationType==='charter'?'client':'student',record={id:uid(),name:f.person.trim(),createdDate:date,...(kind==='student'?{stage:'Interesado',funding:'Propio',interests:[],courses:[],registryFlights:[]}:{flights:[]})};if(kind==='student')next.school.students.push(record);else r.clients.push(record);person={...record,kind};newPerson=true;}
 const target=person.kind==='student'?next.school.students.find(s=>s.id===person.id):r.clients.find(s=>s.id===person.id);
 const course=operationType==='charter'?null:assignedCourse({...target,kind:person.kind},aircraft.reg);
 const charge=!!f.charge,rate=charge?configuredRateCents(next,aircraft.reg,serviceType):0;if(charge&&rate===null)throw Error('No hay una tarifa configurada para '+serviceType+'. Contacta a Dirección.');
 const cost=Math.round(hours*rate/100);if(!Number.isSafeInteger(cost))throw Error('El cargo excede el rango permitido.');
 const fuelProfile=next.school.rates?.[aircraft.reg]?.accounting?.fuelProfile,fuelPrice=fuelProfile?window.HPAircraftAccounting.configuredFuelPriceCents(next,fuelProfile.fuelTypeId,new Date()):null,fuelHourly=fuelProfile?window.HPAircraftAccounting.fuelHourlyCostCents(next,aircraft.reg,new Date()):null,fuelSnapshot=fuelProfile&&fuelPrice!==null&&fuelHourly!==null?{fuelTypeId:fuelProfile.fuelTypeId,fuelPriceCents:fuelPrice,fuelGallonsPerHour100:fuelProfile.gallonsPerHour100,fuelHourlyCostCents:fuelHourly}:{};
 const leftDelta=dual?readings.left.hours:0,rightDelta=dual?readings.right.hours:0,hobbsDelta=dual?readings.hobbs.hours:0,delta=rpa?0:dual?hobbsDelta:current-prior,fecha=fechaVista(date),hora=getHoraPanama(),createdAt=new Date().toISOString();if(!rpa&&!dual&&delta>MAX_FLIGHT_HOURS100)throw Error('La diferencia del TAC supera 10.0 horas. Revisa los números ingresados.');
 const meterRecord=dual?{...Object.fromEntries(dualMeters.flatMap(m=>[[m.previous100,readings[m.key].previous],[m.current100,readings[m.key].current],[m.hours100,readings[m.key].hours]])),hobbsMeasuredHours100:hobbsDelta,hobbsAccountingSource:leftDelta>=rightDelta?'left':'right'}:{};
 if(!rpa){
 const add=k=>{const raw=d[k];if(raw!==''&&raw!=null&&!Number.isFinite(Number(raw)))throw Error('Revisa las horas actuales de la aeronave.');const val=Math.round(Number(raw||0)*100)+delta;d[k]=fmt(val);};
 for(const field of ['horas_acum_50','horas_acum_100'])add(field);
 if(dual)applyDualComponentChange(d,leftDelta,rightDelta);else for(const field of ['ciclos_totales','ciclos_limite',...(isMultimotor(aircraft.reg)?['helice1_ciclos','helice2_ciclos']:[])])add(field);
 d.horas_totales=d.horas_acum_50;d.horas_limite=d.horas_acum_100;if(!dual)d.tac_anterior=fmt(current);else for(const meter of dualMeters){d[meter.stored]=fmt(readings[meter.key].current);d[meter.stored.replace('_anterior','_actual')]='';}d.horas_diarias='';d.fecha_diaria=fecha+' '+hora;d.ultimo_venc_hv=fmt(delta);d.ultimo_venc_fecha=fecha+' '+hora;d.ultimo_venc_registry_id=id;
 d.bitacora_horas ||= [];d.bitacora_tac ||= [];const tacId='registro-'+id;
 d.bitacora_tac.push({id:tacId,registryId:id,hour_index:d.bitacora_horas.length,fecha,hora,anterior:dual?'':fmt(prior),actual:dual?'':fmt(current),hv:fmt(delta),...meterRecord,modificaciones:[]});
 d.bitacora_horas.push({registryId:id,tac_id:tacId,fecha,hora,hv:fmt(delta),acum:d.horas_acum_100,...meterRecord});
 for(const [kind]of vencimientoComponents(aircraft.reg))d[kind==='motor'?'fecha_motor':kind==='helices'?'fecha_helices':'fecha_'+kind]=fecha+' '+hora;
 appendVencimientoRecord(aircraft.reg,before,d);const venc=d.bitacora_vencimientos?.at(-1);if(venc&&d.bitacora_vencimientos.length>arr(before.bitacora_vencimientos).length)Object.assign(venc,{registryId:id,fecha,hora});
 if(window.ROLE_VIEW?.role!=='Piloto'){next.undoFleet ||= {};const undo=next.undoFleet[key] ||= [];undo.push(before);if(undo.length>20)undo.shift();}next.fleet[key]=d;
 }
 const observation=String(f.observation||'').trim();
 const ground=operationType==='charter'?number100(f.timeOnGround||0,10):0;if(ground===null)throw Error('El tiempo en tierra del chárter no puede superar 10.0 horas.');
 const flight={id:uid(),registryId:id,observation,operationType,serviceType,book,pilot:pilotName,pilotId:String(pilot.id),origin,destinations:route,fee:isSim(aircraft.reg)?'simulador':'vuelo',date,aircraft:aircraft.reg,equipmentKind:isSim(aircraft.reg)?'simulador':isRPA(aircraft.reg)?'rpa':'vuelo',hours100:hours,timeOnGround100:ground,rateCents:rate,costCents:cost,instructor:pilotName,note:'Bitácora '+book+' · '+[origin,...route].join(' → ')+(charge?'':' · Registro de horas sin cargo')+(observation?' · Observación: '+observation:''),createdAt};
 if(course){course.flights ||= [];course.flights.push(flight);}else if(person.kind==='student'){target.registryFlights ||= [];target.registryFlights.push(flight);}else{target.flights ||= [];target.flights.push(flight);}
 const aircraftBeforeFields=['tac_anterior','horas_acum_50','horas_acum_100','ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos','fecha_diaria','fecha_motor','fecha_helices','fecha_helice1','fecha_helice2','ultimo_venc_hv','ultimo_venc_fecha',...dualMeters.flatMap(m=>[m.stored,m.stored.replace('_anterior','_actual')])];
 const entry={id,observation,operationType,serviceType,aircraftBefore:rpa?null:Object.fromEntries(aircraftBeforeFields.filter(k=>before[k]!==undefined).map(k=>[k,before[k]])),...(dual?{aircraftPreviousTacId:arr(before.bitacora_tac).at(-1)?.id||null}:{}),aircraft:aircraft.reg,equipmentKind:isSim(aircraft.reg)?'simulador':isRPA(aircraft.reg)?'rpa':'vuelo',book,bookStatus:'flown',timeOnGround100:ground,fuelGallons100,fuelStatus,...fuelSnapshot,date,pilot:pilotName,pilotId:String(pilot.id),copilot:String(f.copilot||'').trim(),personId:person.id,personKind:person.kind,personName:person.name,courseId:course?.id||'',origin,destinations:route,routePassengers,tacPrevious100:dual?null:prior,tacCurrent100:dual?null:current,aircraftHours100:delta,...meterRecord,hours100:hours,rateCents:rate,costCents:cost,charge,paxOut,paxBack,createdAt,modifications:[]};r.entries.push(entry);
 r.destinations=[...new Set([...arr(r.destinations),origin,...route])];return {next,entry,newPerson,idx:rpa?-1:fleet.indexOf(aircraft)};
}
function adjustDualCorrection(d,tac,oldReadings,newReadings,reg){
 const hi=arr(d.bitacora_horas).findIndex(h=>h.tac_id===tac.id||h.registryId&&h.registryId===tac.registryId),hour=arr(d.bitacora_horas)[hi],oldHours=number100(tac.hv);
 if(!hour)throw Error('No se encontró el registro de horas vinculado. No se aplicó la modificación.');
 if(oldHours===null||number100(hour.hv)!==oldHours)throw Error('El registro no tiene horas contabilizadas válidas y consistentes.');
 const hobbsChanged=newReadings.hobbs.previous!==oldReadings.hobbs.previous||newReadings.hobbs.current!==oldReadings.hobbs.current;
 // Match the dashboard: engine-only edits preserve historical accounted Hobbs.
 newReadings.hobbs.measured=newReadings.hobbs.hours;
 if(!hobbsChanged)newReadings.hobbs.hours=oldHours;
 const newHours=newReadings.hobbs.hours,maintenanceChange=newHours-oldHours;tac.hour_index=hi;
 if(maintenanceChange){d.audit_aircraft_reg=reg;adjustRecordedHours(d,tac,maintenanceChange/100,{components:false});delete d.audit_aircraft_reg;}
 applyDualComponentChange(d,newReadings.left.hours-oldReadings.left.hours,newReadings.right.hours-oldReadings.right.hours);
 for(const target of [tac,hour]){
  for(const m of dualMeters){const value=newReadings[m.key];target[m.previous100]=value.previous;target[m.current100]=value.current;target[m.hours100]=value.hours;}
  target.hv=fmt(newHours);target.hobbsMeasuredHours100=newReadings.hobbs.measured;target.hobbsAccountingSource=newReadings.left.hours>=newReadings.right.hours?'left':'right';
 }
 return {maintenanceChange,oldHours,newHours};
}
function rebaseDualSuffix(data,d,tac,oldReadings,newReadings,reason,meterSnapshot,skipVencimientoIndex=-1){
 const entries=registry(data).entries,tacs=arr(d.bitacora_tac),index=tacs.findIndex(row=>row.id===tac.id),target=entries.find(row=>String(row.id)===String(tac.registryId));if(index<0||!target)throw Error('No se encontró la lectura que se debe corregir.');
 if(index>0){const prior=tacs[index-1];if(!hasDualMeters(prior)||dualMeters.some(m=>Number(prior[m.current100])!==oldReadings[m.key].previous))throw Error('La lectura anterior no coincide con la secuencia. No se aplicó la corrección.');}
 const offsets=Object.fromEntries(dualMeters.map(m=>[m.key,newReadings[m.key].current-oldReadings[m.key].current]));if(!dualMeters.some(m=>offsets[m.key]))return;
 let expected=Object.fromEntries(dualMeters.map(m=>[m.key,newReadings[m.key].current]));
 for(const laterTac of tacs.slice(index+1)){
  const laterEntry=entries.find(row=>String(row.id)===String(laterTac.registryId));if(!laterEntry||laterEntry.aircraft!==target.aircraft||!hasDualMeters(laterTac)||!hasDualMeters(laterEntry))throw Error('Hay una lectura posterior sin bitácora vinculada. No se aplicó la corrección.');
  const laterHour=arr(d.bitacora_horas).find(row=>row.registryId===laterTac.registryId||row.tac_id===laterTac.id);if(!laterHour)throw Error('Falta la bitácora de horas posterior. No se aplicó la corrección.');
  for(const m of dualMeters){const offset=offsets[m.key],previous=Number(laterTac[m.previous100]),current=Number(laterTac[m.current100]),duration=Number(laterTac[m.hours100]);if(previous+offset!==expected[m.key]||current+offset<=previous+offset||current-previous!==duration||duration>MAX_FLIGHT_HOURS100)throw Error('La secuencia de lecturas posteriores no es continua. No se aplicó la corrección.');if(Number(laterEntry[m.previous100])!==previous||Number(laterEntry[m.current100])!==current||Number(laterEntry[m.hours100])!==duration)throw Error('La bitácora y el TAC posterior no coinciden. No se aplicó la corrección.');if(Number(laterHour[m.previous100])!==previous||Number(laterHour[m.current100])!==current||Number(laterHour[m.hours100])!==duration)throw Error('La bitácora de horas y el TAC posterior no coinciden. No se aplicó la corrección.');}
  const before={aircraftHours100:laterEntry.aircraftHours100,...meterSnapshot(laterEntry)},after={aircraftHours100:laterEntry.aircraftHours100};
  for(const m of dualMeters){const offset=offsets[m.key];laterTac[m.previous100]=Number(laterTac[m.previous100])+offset;laterTac[m.current100]=Number(laterTac[m.current100])+offset;laterEntry[m.previous100]=Number(laterEntry[m.previous100])+offset;laterEntry[m.current100]=Number(laterEntry[m.current100])+offset;laterHour[m.previous100]=Number(laterHour[m.previous100])+offset;laterHour[m.current100]=Number(laterHour[m.current100])+offset;expected[m.key]=Number(laterTac[m.current100]);}
  if(laterEntry.aircraftBefore){for(const m of dualMeters){const offset=offsets[m.key];for(const field of [m.stored,m.stored.replace('_anterior','_actual')]){const value=laterEntry.aircraftBefore[field];if(value==null||value==='')continue;const amount=number100(value);if(amount===null||amount+offset<0)throw Error('La instantánea de aeronave posterior no es válida. No se aplicó la corrección.');laterEntry.aircraftBefore[field]=fmt(amount+offset);}}}
  laterTac.modificaciones ||= [];laterTac.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:'Lecturas posteriores rebasadas · '+reason,antes:{hv:laterTac.hv,...meterSnapshot(before)},despues:{hv:laterTac.hv,...meterSnapshot(laterTac)}});
  laterEntry.modifications ||= [];laterEntry.modifications.push({at:new Date().toISOString(),reason:'Lecturas posteriores rebasadas · '+reason,before,after:{...after,...meterSnapshot(laterEntry)}});
 }
 const affectedIds=new Set([target.id,...tacs.slice(index+1).map(row=>row.registryId).filter(Boolean).map(String)]),logs=arr(d.bitacora_vencimientos);
 for(let logIndex=0;logIndex<logs.length;logIndex++){
  if(logIndex===skipVencimientoIndex)continue;const log=logs[logIndex];if(!affectedIds.has(String(log.registryId||'')))continue;
  const before=structuredClone(log.componentes||[]);for(const component of arr(log.componentes)){
   const key=String(component.key||''),offset=key==='motor'||key==='helice1'?offsets.left:key==='helices'||key==='helice2'?offsets.right:null;
   if(offset===null||component.total===null||component.total===undefined)continue;component.total=+(Number(component.total)+offset/100).toFixed(2);if(component.total<0)throw Error('La corrección produciría una acumulación negativa en la bitácora de mantenimiento.');if(component.limite!==null&&component.limite!==undefined)component.remanentes=+(Number(component.limite)-component.total).toFixed(2);
  }
  log.modificaciones ||= [];log.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:'Rebase de TAC · '+reason,antes:before,despues:structuredClone(log.componentes||[])});
 }
 const latest=tacs.at(-1);for(const m of dualMeters){d[m.stored]=fmt(Number(latest[m.current100]));d[m.stored.replace('_anterior','_actual')]='';}if(latest)d.ultimo_venc_hv=String(latest.hv||d.ultimo_venc_hv||'');
}
function prepareCorrection(base,id,f){
 const next=structuredClone(base),entry=registry(next).entries.find(e=>e.id===id);if(!entry)throw Error('No se encontró el registro.');if(!String(f.reason||'').trim())throw Error('Indica el motivo de la corrección.');
 const rpa=isVirtual(entry.aircraft),dual=!rpa&&isDualTAC(entry.aircraft)&&hasDualMeters(entry),rawHours=number100(f.hours),legacyUnchanged=Number(f.originalHours100)===Number(entry.hours100)&&rawHours===number100(flightHours(entry.hours100)),hours=legacyUnchanged?Number(entry.hours100):flightDuration100(f.hours),current=rpa||dual?null:number100(f.current);if(hours===null||hours<=0||(!rpa&&!dual&&(current===null||current<entry.tacPrevious100)))throw Error('El tiempo de vuelo debe ser mayor que cero y estar en incrementos de 0.1 horas. Revisa el tacómetro.');
 const idx=fleet.findIndex(a=>a.reg===entry.aircraft),key=aircraftKey(entry.aircraft),before=decodeAircraft(next.fleet[key]||{}),d=structuredClone(before),tac=arr(d.bitacora_tac).find(t=>t.registryId===id);if(!rpa&&!tac)throw Error('No se encontró el tacómetro vinculado.');
 const flight=personFlight(next,entry);if(flight.voidedAt)throw Error('La sesión vinculada fue anulada.');
 const meterSnapshot=record=>({...Object.fromEntries(dualMeters.flatMap(m=>[[m.previous100,record[m.previous100]],[m.current100,record[m.current100]],[m.hours100,record[m.hours100]]])),hobbsMeasuredHours100:record.hobbsMeasuredHours100,hobbsAccountingSource:record.hobbsAccountingSource});
 const prior={hours100:entry.hours100,tacCurrent100:entry.tacCurrent100,aircraftHours100:entry.aircraftHours100,costCents:entry.costCents,...(dual?meterSnapshot(entry):{})};let delta=rpa?0:dual?0:current-entry.tacCurrent100;
 if(dual){
  const oldReadings={},newReadings={};let changed=false;
  for(const m of dualMeters){const previous=Number(entry[m.previous100]),oldCurrent=Number(entry[m.current100]),nextCurrent=number100(f[m.current]);if(!Number.isFinite(previous)||!Number.isFinite(oldCurrent)||nextCurrent===null||nextCurrent<previous)throw Error('Revisa las lecturas anterior y actual de '+m.label+'.');oldReadings[m.key]={previous,current:oldCurrent,hours:Number(tac[m.hours100])};newReadings[m.key]={previous,current:nextCurrent,hours:nextCurrent-previous};if(nextCurrent!==oldCurrent)changed=true;}
  if(!changed&&hours===entry.hours100)return {next:base,entry:registry(base).entries.find(e=>e.id===id),idx};
  if(changed){
   if(dualMeters.some(m=>newReadings[m.key].hours<=0||newReadings[m.key].hours>MAX_FLIGHT_HOURS100))throw Error('Cada diferencia de TAC y Hobbs debe ser mayor que cero y no superar 10.0 horas. Revisa los números ingresados.');
   if(!hasDualMeters(tac)||dualMeters.some(m=>Number(tac[m.previous100])!==oldReadings[m.key].previous||Number(tac[m.current100])!==oldReadings[m.key].current||oldReadings[m.key].hours<0))throw Error('Las lecturas vinculadas no coinciden. Revisa el registro antes de corregirlo.');
   const beforeTac={hv:tac.hv,...meterSnapshot(tac)},applied=adjustDualCorrection(d,tac,oldReadings,newReadings,entry.aircraft);
   for(const m of dualMeters){d[m.stored]=fmt(newReadings[m.key].current);d[m.stored.replace('_anterior','_actual')]='';entry[m.current100]=newReadings[m.key].current;entry[m.hours100]=newReadings[m.key].hours;}
   entry.aircraftHours100=applied.newHours;entry.hobbsMeasuredHours100=tac.hobbsMeasuredHours100;entry.hobbsAccountingSource=tac.hobbsAccountingSource;
   tac.modificaciones ||= [];tac.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:f.reason.trim(),antes:beforeTac,despues:{hv:tac.hv,...meterSnapshot(tac)}});
   const vencCount=arr(d.bitacora_vencimientos).length;appendVencimientoRecord(entry.aircraft,before,d);const correctionVencIndex=d.bitacora_vencimientos.length>vencCount?d.bitacora_vencimientos.length-1:-1;if(correctionVencIndex>=0)Object.assign(d.bitacora_vencimientos[correctionVencIndex],{registryId:id});rebaseDualSuffix(next,d,tac,oldReadings,newReadings,f.reason.trim(),meterSnapshot,correctionVencIndex);if(d.ultimo_venc_registry_id===id)d.ultimo_venc_hv=tac.hv;
   next.undoFleet ||= {};const undo=next.undoFleet[key] ||= [];undo.push(before);if(undo.length>20)undo.shift();next.fleet[key]=d;
  }
 }else if(delta){if(d.bitacora_tac.at(-1)!==tac||number100(d.tac_anterior)!==entry.tacCurrent100)throw Error('Hay lecturas posteriores. Solo se puede corregir el TAC del último registro; el tiempo de vuelo sí se puede modificar.');d.audit_aircraft_reg=entry.aircraft;adjustRecordedHours(d,tac,delta/100);delete d.audit_aircraft_reg;tac.actual=fmt(current);tac.hv=fmt(current-entry.tacPrevious100);d.tac_anterior=fmt(current);tac.modificaciones ||= [];tac.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:f.reason.trim(),antes:{actual:fmt(entry.tacCurrent100)},despues:{actual:fmt(current)}});appendVencimientoRecord(entry.aircraft,before,d);const last=d.bitacora_vencimientos.at(-1);Object.assign(last,{registryId:id});if(d.ultimo_venc_registry_id===id)d.ultimo_venc_hv=tac.hv;next.undoFleet ||= {};const undo=next.undoFleet[key] ||= [];undo.push(before);if(undo.length>20)undo.shift();next.fleet[key]=d;
 }else if(hours===entry.hours100)return {next:base,entry:registry(base).entries.find(e=>e.id===id),idx};
 if(!dual){entry.tacCurrent100=current;entry.aircraftHours100=rpa?0:current-entry.tacPrevious100;}
 entry.hours100=hours;entry.costCents=Math.round(hours*entry.rateCents/100);if(!Number.isSafeInteger(entry.costCents))throw Error('El cargo excede el rango permitido.');flight.hours100=hours;flight.costCents=entry.costCents;
 entry.modifications ||= [];entry.modifications.push({at:new Date().toISOString(),reason:f.reason.trim(),before:prior,after:{hours100:hours,tacCurrent100:entry.tacCurrent100,aircraftHours100:entry.aircraftHours100,...(dual?meterSnapshot(entry):{}),costCents:entry.costCents}});return {next,entry,idx};
}
const deletionNeedsKey=(entry,now=Date.now())=>{const created=Date.parse(entry.createdAt);return !Number.isFinite(created)||created>now||now-created>=86400000;};
function reverseAircraftRecord(reg,source,entry,baseline){
 const d=decodeAircraft(source),tac=arr(d.bitacora_tac).find(t=>t.registryId===entry.id);if(!tac)return d;
 if(isDualTAC(reg)&&hasDualMeters(entry)&&!hasDualMeters(tac))throw Error('Faltan lecturas TAC o Hobbs vinculadas. No se eliminó el registro.');
 const hi=arr(d.bitacora_horas).findIndex(h=>h.registryId===entry.id||h.tac_id===tac.id);if(hi<0)throw Error('Falta la bitácora de horas vinculada. No se eliminó el registro.');
 const amount=Number(tac.hv);if(!Number.isFinite(amount)||amount<0)throw Error('Revisa las horas del registro antes de eliminarlo.');tac.hour_index=hi;
 const dual=isDualTAC(reg)&&hasDualMeters(tac);d.audit_aircraft_reg=reg;adjustRecordedHours(d,tac,-amount,{components:!dual});delete d.audit_aircraft_reg;
 if(dual){const left=Number(tac.tacLeftHours100),right=Number(tac.tacRightHours100);if(left<0||right<0)throw Error('Revisa las horas de los motores antes de eliminar el registro.');applyDualComponentChange(d,-left,-right);}
 for(const inspection of arr(d.bitacora_inspecciones))if(inspection.hour_offset>hi)inspection.hour_offset--;
 for(const reset of arr(d.bitacora_reinicios_inspeccion)){const offset=window.HPInspectionHistory.effectiveOffset(reset);if(offset!==null&&offset>hi)reset.effective_hour_offset=offset-1;}
 const wasLast=d.bitacora_tac.at(-1)===tac;
 d.bitacora_horas.splice(hi,1);d.bitacora_tac=d.bitacora_tac.filter(t=>t!==tac);
 for(const t of d.bitacora_tac){const index=d.bitacora_horas.findIndex(h=>h.tac_id===t.id||h.registryId&&h.registryId===t.registryId);if(index>=0)t.hour_index=index;else if(Number.isInteger(t.hour_index)&&t.hour_index>hi)t.hour_index--;}
 if(wasLast){if(isDualTAC(reg)&&hasDualMeters(tac)){const last=d.bitacora_tac.at(-1);for(const m of dualMeters){if(last&&Number.isFinite(Number(last[m.current100])))d[m.stored]=fmt(last[m.current100]);else if(baseline&&baseline[m.stored]!==undefined)d[m.stored]=baseline[m.stored];else if(Number.isFinite(Number(entry[m.previous100])))d[m.stored]=fmt(entry[m.previous100]);d[m.stored.replace('_anterior','_actual')]='';}}else d.tac_anterior=d.bitacora_tac.at(-1)?.actual??baseline?.tac_anterior??fmt(entry.tacPrevious100);}
 const vencRecords=arr(d.bitacora_vencimientos),firstRemovedVenc=vencRecords.findIndex(record=>record.registryId===entry.id),shifts={};
 for(const record of vencRecords)if(record.registryId===entry.id)for(const c of arr(record.componentes))shifts[c.key]=(shifts[c.key]||0)+Number(c.ingresadas||0);
 const venc=[];for(let i=0;i<vencRecords.length;i++){
  const record=vencRecords[i];if(record.registryId===entry.id)continue;
  // Corrections append an audited snapshot at the end. Apply the net change
  // from all snapshots of the deleted flight to every later snapshot after its
  // original position, even when a correction snapshot was appended later.
  if(i>firstRemovedVenc)for(const c of arr(record.componentes))if(c.total!==null&&c.total!==undefined&&shifts[c.key]){c.total=+(Number(c.total)-shifts[c.key]).toFixed(2);c.remanentes=c.limite!=null?+(c.limite-c.total).toFixed(2):null;}
  venc.push(record);
 }
 d.bitacora_vencimientos=venc;
 if(d.ultimo_venc_registry_id===entry.id){const latest=venc.at(-1),latestTAC=d.bitacora_tac.at(-1),values=arr(latest?.componentes).map(c=>Number(c.ingresadas));const same=values.length&&values.every(n=>Number.isFinite(n)&&n===values[0]&&n>=0);d.ultimo_venc_hv=dual&&latestTAC&&number100(latestTAC.hv)!==null&&latest?.registryId===latestTAC.registryId?latestTAC.hv:same?values[0].toFixed(2):'';d.ultimo_venc_fecha=latest?[latest.fecha,latest.hora].filter(Boolean).join(' '):baseline?.ultimo_venc_fecha||'';if(latest?.registryId)d.ultimo_venc_registry_id=latest.registryId;else delete d.ultimo_venc_registry_id;
  if(!latest)d.ultimo_venc_hv=baseline?.ultimo_venc_hv||'';
 }
 if(wasLast){const last=d.bitacora_horas.at(-1);d.fecha_diaria=last?[last.fecha,last.hora].filter(Boolean).join(' '):baseline?.fecha_diaria||'';}
 const lastVenc=venc.at(-1);for(const [kind]of vencimientoComponents(reg)){const field=kind==='motor'?'fecha_motor':kind==='helices'?'fecha_helices':'fecha_'+kind;if(!arr(source.bitacora_vencimientos).length||arr(source.bitacora_vencimientos).at(-1)?.registryId===entry.id)d[field]=lastVenc?[lastVenc.fecha,lastVenc.hora].filter(Boolean).join(' '):baseline?.[field]||'';}
 for(const field of ['ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos'])if(baseline&&Object.hasOwn(baseline,field)&&Number(d[field]||0)===Number(baseline[field]||0))d[field]=baseline[field];
 window.HPInspectionHistory.rebuild(d);d.horas_totales=d.horas_acum_50;d.horas_limite=d.horas_acum_100;
 return d;
}
function dualDeletionBaseline(entry,deletedEntries,baseline){
 const deleted=arr(deletedEntries).filter(e=>e.aircraft===entry.aircraft&&hasDualMeters(e)),visited=new Set();let cursor=entry;
 while(true){
  if(visited.has(cursor.id))throw Error('El historial de bases TAC tiene un ciclo. No se eliminó el registro.');visited.add(cursor.id);
  let matches;
  if(Object.hasOwn(cursor,'aircraftPreviousTacId')){
   if(!cursor.aircraftPreviousTacId)break;
   matches=deleted.filter(e=>'registro-'+e.id===cursor.aircraftPreviousTacId);
  }else{
   // Legacy records have no explicit predecessor. Only an unambiguous chain
   // of all three meters can restore the base; dates alone do not establish it.
   const created=Date.parse(cursor.createdAt);
   matches=deleted.filter(e=>e.id!==cursor.id&&dualMeters.every(m=>Number(e[m.current100])===Number(cursor[m.previous100]))).filter(e=>{
    const parentCreated=Date.parse(e.createdAt),removed=Date.parse(e.deletedAt);
    return !Number.isFinite(created)||((!Number.isFinite(parentCreated)||parentCreated<=created)&&(!Number.isFinite(removed)||removed>=created));
   });
  }
  if(!matches.length)break;
  if(matches.length!==1)throw Error('Hay varias bases TAC posibles. Revisa el historial antes de eliminar el registro.');
  cursor=matches[0];
 }
 if(cursor===entry)return baseline;
 if(!cursor.aircraftBefore)throw Error('Falta la base original de los tres medidores. No se eliminó el registro.');
 return {...cursor.aircraftBefore};
}
function prepareDeletion(base,id,now=Date.now()){
 const next=structuredClone(base),r=registry(next),entry=r.entries.find(e=>e.id===id);if(!entry)throw Error('El registro ya no existe.');const idx=fleet.findIndex(a=>a.reg===entry.aircraft),key=aircraftKey(entry.aircraft);
 if(!isVirtual(entry.aircraft)){
  const current=decodeAircraft(next.fleet[key]),history=arr(next.undoFleet?.[key]),hasTAC=arr(current.bitacora_tac).some(t=>t.registryId===id);
  if(!hasTAC&&(!entry.bookStatus||entry.bookStatus==='flown'))throw Error('No se encontró el TAC vinculado. No se eliminó el registro.');
  if(hasTAC){
   const firstContaining=history.findIndex(h=>arr(h.bitacora_tac).some(t=>t.registryId===id));let baseline=entry.aircraftBefore||(firstContaining>0?history[firstContaining-1]:firstContaining===-1?history.at(-1):null);
   const noOtherTAC=!arr(current.bitacora_tac).some(t=>t.registryId!==id);
   if(noOtherTAC&&isDualTAC(entry.aircraft)&&hasDualMeters(entry))baseline=dualDeletionBaseline(entry,r.deletedEntries,baseline);
   else{const earlierDeleted=arr(r.deletedEntries).filter(e=>e.aircraft===entry.aircraft&&Number.isFinite(e.tacPrevious100));if(noOtherTAC&&earlierDeleted.length){const earliest=[entry,...earlierDeleted].sort((a,b)=>a.tacPrevious100-b.tacPrevious100)[0];baseline={...(earliest.aircraftBefore||{}),tac_anterior:fmt(earliest.tacPrevious100)};}}
   next.fleet[key]=reverseAircraftRecord(entry.aircraft,current,entry,baseline);
   next.undoFleet ||= {};next.undoFleet[key]=history.flatMap(h=>{try{return [reverseAircraftRecord(entry.aircraft,h,entry,baseline)];}catch{return [];}});
  }
 }
 const person=findPerson(next,entry);if(person){if(entry.courseId){const course=[...arr(person.courses),...arr(person.deletedCourses)].find(c=>c.id===entry.courseId);if(course)course.flights=arr(course.flights).filter(f=>f.registryId!==id);}else {const field=entry.personKind==='student'?'registryFlights':'flights';person[field]=arr(person[field]).filter(f=>f.registryId!==id);}}
 r.entries=r.entries.filter(e=>e.id!==id);r.deletedEntries ||= [];r.deletedEntries.push({...entry,deletedAt:new Date(now).toISOString()});next.school.registry=r;return {next,entry,idx};
}
async function commitRegistryPreview(next,afterCommit,alreadyCommitted=false,options={}){
 let committed=alreadyCommitted;
 try{
  if(!committed){const ok=await commitPreview(next,()=>{committed=true;},options);if(!ok&&!committed)return false;committed=true;}
  await afterCommit?.();return true;
 }catch(error){
  if(!committed)throw error;
  const message='Los cambios se guardaron, pero no se pudo actualizar la pantalla. Recarga la página. '+(error?.message||'');
  try{const status=panel.querySelector('[data-registry-success]');if(status)status.textContent=message;window.showCloudError?.(Error(message));}catch{}
  return true;
 }
}
function deleteEntry(id){
 const entry=registry().entries.find(e=>e.id===id);if(!entry)return;const idx=fleet.findIndex(a=>a.reg===entry.aircraft);if(aircraftDirty.has(idx)){alert('Guarda los cambios pendientes de la aeronave antes de eliminar el registro.');return;}
 const needsKey=deletionNeedsKey(entry),effects=entry.bookStatus==='no-show'?'Se retirarán el cargo del estudiante y los honorarios del instructor.':'Se revertirán las horas, el cargo de la persona, los honorarios y los resultados derivados de estadísticas y contabilidad.';const body='<p class="school-full">¿Eliminar el registro de '+esc(equipmentName(entry.aircraft))+' · Bitácora '+esc(entry.book||'sin número')+' · '+esc(entry.personName)+' · '+flightHours(entry.hours100)+' h? '+effects+' La auditoría conservará una constancia del borrado y sus valores originales.</p>'+(needsKey?field('deletionKey','Clave de eliminación','','type="password" required autocomplete="off"'):'<p class="school-full school-muted">Guardado hace menos de 24 horas. No requiere clave.</p>');
 window.School.modal('Eliminar registro',body,async f=>{if(pending)throw Error('Hay otro guardado en proceso.');pending=true;try{
  const current=registry().entries.find(e=>e.id===id);if(!current||JSON.stringify(current)!==JSON.stringify(entry))throw Error('El registro cambió. Cierra y vuelve a abrir la eliminación.');
  if(deletionNeedsKey(current)&&!await window.School.verifyDeletionKey(f.deletionKey||''))throw Error(needsKey?'Clave incorrecta. No se eliminó el registro.':'Ya se cumplieron 24 horas. Cierra y vuelve a abrir para ingresar la clave.');
  if(aircraftDirty.has(idx))throw Error('Guarda primero los cambios pendientes de la aeronave.');
  const commitDeletion=async data=>{const result=prepareDeletion(data,id);if(!await commitRegistryPreview(result.next,()=>{refreshAircraft(result.idx);renderHistory();},false,{throwOnError:true}))throw Error('No se pudo eliminar. El registro anterior se conserva.');};
  try{await commitDeletion(previewData);}catch(error){
   if(error?.status!==409||!/datos cambiaron/i.test(String(error.message||''))||typeof window.refreshRegistryDeletionSnapshot!=='function')throw error;
   const fresh=await window.refreshRegistryDeletionSnapshot(entry);
   await commitDeletion(fresh);
  }
 }finally{pending=false;}},dialog=>{const button=dialog.querySelector('[type="submit"]');button.textContent='Eliminar registro';button.classList.add('school-danger');});
}

function nextBook(reg,data=previewData){const previous=arr(registry(data).entries).filter(e=>e.aircraft===reg&&String(e.book||'').trim()&&(!e.bookStatus||e.bookStatus==='flown'||e.bookStatus==='maintenance-entry')).at(-1);if(!previous)return '1';const book=String(previous.book).trim(),match=book.match(/^(.*?)(\d+)$/);return match?match[1]+String(BigInt(match[2])+1n).padStart(match[2].length,'0'):'';}
let pending=false,dirty=false,draftId=uid(),lastAircraft='',typedHours=false,maintenanceUsers=[],maintenanceUsersLoaded=false,maintenanceUsersLoading=false,maintenanceUsersAttempted=false,maintenanceUsersError='',mechanicMenuOpen=false;
const panel=document.createElement('div');panel.className='aircraft-panel';panel.id='panel-registro';contentEl.appendChild(panel);
const tab=document.createElement('div');tab.className='aircraft-tab';tab.id='tab-registro-bitacora';tab.innerHTML='<div class="tab-reg" style="font-size:10px">📖 REGISTRO DE BITÁCORA</div>';(document.getElementById('tab-registro-pago')||itinerariosTab).insertAdjacentElement('beforebegin',tab);
tab.addEventListener('click',()=>{document.querySelectorAll('.aircraft-tab,.aircraft-panel').forEach(e=>e.classList.remove('active'));tab.classList.add('active');panel.classList.add('active');if(!dirty)render();else refreshLists();});
const field=(name,label,value='',attrs='')=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>';
const input=name=>panel.querySelector('[name="'+name+'"]');
function refreshLists(){const pilots=arr(previewData.pilotos).map(p=>p.nombre).filter(Boolean);panel.querySelector('#registro-pilots').innerHTML=pilots.map(p=>'<option value="'+esc(p)+'"></option>').join('');panel.querySelector('#registro-people').innerHTML=people().map(p=>'<option value="'+esc(p.label)+'"></option>').join('');panel.querySelector('#registro-destinations').innerHTML=destinations().map(p=>'<option value="'+esc(p)+'"></option>').join('');const own=window.ROLE_VIEW?.role==='Piloto',pilot=input('pilot');if(pilot&&own){const match=arr(previewData.pilotos).find(p=>String(p.id)===String(window.ROLE_VIEW.currentPilotId));pilot.value=match?.nombre||window.ROLE_VIEW.name||'';pilot.readOnly=true;}else if(pilot){const name=pickerKey(window.ROLE_VIEW?.name||''),matches=arr(previewData.pilotos).filter(p=>pickerKey(p.nombre)===name);pilot.value=matches.length===1?matches[0].nombre:'';pilot.readOnly=false;}}
function fuelDescription(entry){if(entry?.fuelStatus==='no-refuel')return noRefuelLabel;if(entry?.fuelStatus==='refueled'&&Number.isSafeInteger(Number(entry.fuelGallons100)))return (Number(entry.fuelGallons100)/100).toFixed(2)+' galones';return 'Sin registrar';}
function routeStops(e){return [e.origin,...arr(e.destinations)].filter(Boolean);}
function renumberRoutes(){panel.querySelectorAll('[data-route-label]').forEach((label,i)=>{label.textContent='Destino'+(i?' '+(i+1):'');});}
function routeField(value='Marcos Gelabert - MPMG',number=1,passengers=''){return '<div class="registro-route">'+field('destination','<span data-route-label>Destino'+(number>1?' '+number:'')+'</span>',value,'list="registro-destinations" maxlength="160" required')+'<label class="registro-passenger-field">Cantidad de pasajeros<input name="routePassenger" value="'+esc(passengers)+'" type="number" min="0" max="99999" step="1" inputmode="numeric" size="5" aria-label="Cantidad de pasajeros"></label><button type="button" class="record-btn" data-remove-route aria-label="Quitar destino">×</button></div>';}
function filterMechanics(show=mechanicMenuOpen){const mechanicInput=input('mechanicName'),listbox=panel.querySelector('[data-mechanic-options]'),fieldValue=mechanicInput?.value||'',needle=pickerKey(fieldValue);if(!listbox)return;let content='';if(maintenanceUsersLoading&&!maintenanceUsers.length)content='<div role="option" aria-disabled="true" style="padding:10px 12px">Cargando usuarios del sistema…</div>';else if(maintenanceUsersError)content='<div role="option" aria-disabled="true" style="padding:10px 12px">'+esc(maintenanceUsersError)+'</div><button type="button" data-mechanic-retry style="display:block;width:100%;text-align:left;border:0;background:#fff;padding:10px 12px;color:#075bb5;font-weight:700">Reintentar carga</button>';else{const matches=maintenanceUsers.filter(user=>!needle||pickerKey(user.name).includes(needle));content=matches.length?matches.map(user=>'<button type="button" role="option" data-mechanic-choice="'+esc(user.id)+'" style="display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #c2d1df;background:#fff;padding:10px 12px">'+esc(user.name)+' · '+esc(user.role)+'</button>').join(''):'<div role="option" aria-disabled="true" style="padding:10px 12px">'+(maintenanceUsers.length?'No hay usuarios que coincidan.':'No hay usuarios disponibles para seleccionar.')+'</div>';}listbox.innerHTML=content;listbox.hidden=!show;mechanicInput?.setAttribute('aria-expanded',String(show));}
async function loadMaintenanceUsers({force=false,show=true}={}){if(maintenanceUsersLoading){mechanicMenuOpen=show;filterMechanics(show);return;}if(maintenanceUsersLoaded&&!force){mechanicMenuOpen=show;filterMechanics(show);return;}maintenanceUsersLoading=true;maintenanceUsersAttempted=true;maintenanceUsersError='';mechanicMenuOpen=show;const hint=panel.querySelector('[data-maintenance-users-error]');if(hint)hint.textContent='Cargando usuarios del sistema…';filterMechanics(show);try{const result=window.ROLE_VIEW?await window.schoolRequest('maintenance-users',{}):await window.AccountRegistration.api('maintenance-users',{});if(!Array.isArray(result?.users))throw Error('El servidor no devolvió el directorio de usuarios.');maintenanceUsers=result.users.filter(user=>user?.id&&user?.name).map(user=>({id:String(user.id),name:String(user.name),role:String(user.role||'Usuario')}));maintenanceUsersLoaded=true;maintenanceUsersError='';filterMechanics(mechanicMenuOpen);if(hint)hint.textContent=maintenanceUsers.length?'Selecciona un usuario del sistema como mecánico.':'No se encontraron cuentas de usuario activas.';}catch(error){maintenanceUsersError=error?.message||'No se pudo cargar la lista de usuarios.';maintenanceUsersLoaded=false;filterMechanics(mechanicMenuOpen);if(hint)hint.textContent='No se pudo cargar el directorio: '+maintenanceUsersError;}finally{maintenanceUsersLoading=false;filterMechanics(mechanicMenuOpen);}}
function fuelDescription(entry){if(entry?.fuelStatus==='no-refuel')return 'No se gaseó';if(entry?.fuelStatus==='refueled'&&Number.isSafeInteger(Number(entry.fuelGallons100)))return (Number(entry.fuelGallons100)/100).toFixed(2)+' galones';return 'Sin registrar';}
function personFields(){let person;try{person=resolvePerson(input('person').value);}catch(e){panel.querySelector('[data-person-hint]').textContent=e.message;return;}
 const charter=input('serviceType').value==='charter',course=charter?null:assignedCourse(person,input('aircraft').value);
 panel.querySelector('[data-person-hint]').textContent=person?'Horas vinculadas al expediente de '+person.name+'.'+(person.kind==='student'?(course?' Cargo asociado a '+window.School.courseName(course.type)+'.':' El cargo se registrará en su estado de cuenta general.'):''):input('person').value.trim()?'Se creará automáticamente un expediente de '+(charter?'cliente':'estudiante')+' con este nombre al guardar.':'Selecciona un expediente existente o escribe un nombre nuevo.';
}
function dualAircraftHours(recalculate){
 const current=input('hobbsCurrent'),base=number100(input('hobbsPrevious').value);
 const hint=panel.querySelector('[data-hobbs-hint]');
 const deltas={};
 let error='';
 for(const meter of dualMeters){
  if(meter.key==='hobbs')continue;
  const control=input(meter.current),previous=number100(input(meter.previous).value),actual=number100(control.value);
  const valid=previous!==null&&actual!==null&&actual>previous;
  const message=control.value&&previous!==null&&!valid?meter.label+' debe ser mayor que el anterior y tener hasta dos decimales.':'';
  control.setCustomValidity(message);
  error ||= message;
  if(valid)deltas[meter.key]=actual-previous;
 }
 const {left,right}=deltas;
 const larger=left!==undefined&&right!==undefined?Math.max(left,right):null;
 const expected=larger!==null&&base!==null?base+larger:null;
 const overflow=expected>9999999;
 if(recalculate)current.value=expected===null||overflow?'':fmt(expected);
 const actual=number100(current.value);
 if(overflow&&!current.value)error='El Hobbs calculado supera el máximo de 99999.99.';
 const validHobbs=actual!==null&&base!==null&&actual>base;
 const hobbsError=current.value&&base!==null&&!validHobbs?'El Hobbs actual debe ser mayor que el anterior y tener hasta dos decimales.':'';
 current.setCustomValidity(hobbsError);
 error ||= hobbsError;
 const differences=larger!==null?'Izquierdo +'+fmt(left)+' h · Derecho +'+fmt(right)+' h\n':'';
 const complete=expected!==null&&validHobbs;
 hint.textContent=error||differences+(!complete?'Hobbs actual = Hobbs anterior + la mayor diferencia de los dos TAC.':
  actual===expected?'Hobbs '+fmt(base)+' + '+fmt(larger)+' = '+fmt(actual):'Hobbs ajustado manualmente a '+fmt(actual)+'.');
 hint.style.color=error?'var(--danger)':'';
 return complete?actual-base:null;
}
function formDualDeltas(){
 const readings={};let complete=true;
 for(const meter of dualMeters){
  const previous=number100(input(meter.previous).value),current=number100(input(meter.current).value);
  if(previous===null||current===null||current<=previous){complete=false;continue;}
  readings[meter.key]={previous,current,hours:current-previous};
 }
 return {complete,readings};
}
function updateEstimate(recalculateHobbs=false){
 const reg=input('aircraft').value,rpa=isVirtual(reg),dual=!rpa&&isDualTAC(reg),pilot=window.ROLE_VIEW?.role==='Piloto',service=input('serviceType')?.value||'instruction',a=number100(input('previous').value),b=number100(input('current').value);
 const delta=dual?dualAircraftHours(recalculateHobbs):!rpa&&a!==null&&b!==null&&b>=a?b-a:null,meterDeltas=dual?formDualDeltas():null;
 panel.querySelector('[data-aircraft-hours]').textContent=delta===null?'—':aircraftHours(delta)+' h';const calculated=suggestedHours(reg,delta);if(!typedHours)input('hours').value=calculated===null?'':flightHours(calculated);const h=flightDuration100(input('hours').value),rate=configuredRateCents(registrationData(),reg,service),overLimit=dual?dualMeters.some(m=>Number(meterDeltas?.readings?.[m.key]?.hours)>MAX_FLIGHT_HOURS100):!rpa&&delta!==null&&delta>MAX_FLIGHT_HOURS100;input('rate').value=rate===null?'':fmt(rate);input('rate').readOnly=true;input('rate').required=false;input('rate').disabled=false;input('rate').closest('label').hidden=pilot;panel.querySelector('[data-charge]').textContent=overLimit?'Error: las horas registradas no pueden superar 10.0. Revisa las lecturas.':input('charge').checked&&rate===null?'No hay una tarifa de '+service+' configurada para esta aeronave. Contacta a Dirección.':input('charge').checked&&h!==null&&rate!==null?'Cargo: '+window.School.money(Math.round(h*rate/100))+' · '+window.School.money(rate)+'/h':input('charge').checked?'Completa el tiempo de vuelo (máximo 10.0 h).':'Sin cargo económico';
 panel.querySelector('[data-time-hint]').textContent=isMono(reg)?'Tiempo sugerido = horas para la aeronave × 1.275, redondeado a un decimal. Puedes modificarlo. 1.5 h = 1 hora 30 minutos.':isSim(reg)?'Simulador: ingresa manualmente las horas de SIM en incrementos de 0.1. Tarifa inicial US$90 por hora; aplicada automáticamente.':rpa?'RPA: ingresa manualmente las horas en incrementos de 0.1. Tarifa por hora vinculada al curso RPA (Drone).':'Ingresa el tiempo de vuelo en incrementos de 0.1 horas. Ejemplo: 1.5 h = 1 hora 30 minutos.';
 if(isDualTAC(reg))panel.querySelector('[data-time-hint]').textContent='Las inspecciones usan la diferencia de Hobbs. Cada motor y su hélice usan su propio TAC. Ingresa aparte el tiempo de vuelo para calcular el cargo.';
}
function registrationData(){return previewData;}
function selectAircraft(){lastAircraft=input('aircraft').value;input('book').value=lastAircraft?nextBook(lastAircraft):'';const rpa=isVirtual(lastAircraft),dual=!rpa&&isDualTAC(lastAircraft),d=decodeAircraft(previewData.fleet[aircraftKey(lastAircraft)]||{}),has=d.tac_anterior!==''&&d.tac_anterior!=null;input('previous').value=has?d.tac_anterior:'';input('previous').readOnly=has;input('current').value='';input('fuelGallons').value='';for(const name of ['previous','current']){input(name).required=!rpa&&!dual;input(name).disabled=rpa||dual;input(name).closest('label').hidden=rpa||dual;}for(const m of dualMeters){const previous=input(m.previous),current=input(m.current),stored=d[m.stored];previous.value=stored??'';previous.readOnly=stored!==''&&stored!=null;current.value='';previous.required=dual;current.required=dual;previous.disabled=!dual;current.disabled=!dual;previous.closest('label').hidden=!dual;current.closest('label').hidden=!dual;}panel.querySelector('[data-aircraft-hours]').closest('.registro-hours').hidden=rpa;const rate=configuredRateCents(previewData,lastAircraft,input('serviceType')?.value||'instruction');input('rate').value=rate!==null?fmt(rate):'';input('rate').readOnly=true;typedHours=false;input('hours').value='';personFields();updateEstimate();updateBookStatus();}
function fuelField(){
 return `<div data-fuel-field class="registro-picker-field" hidden>
  <div class="registro-picker-wrap">
   <label>Combustible agregado · galones<input name="fuelGallons" type="text" inputmode="decimal" autocomplete="off" placeholder="Galones o «${noRefuelLabel}»" style="padding-right:46px;min-height:44px"></label>
   <button type="button" data-fuel-toggle aria-label="Opciones de combustible" aria-expanded="false" aria-controls="registro-fuel-options" style="position:absolute;right:0;bottom:0;height:44px;width:44px;border:0;background:transparent;color:#173556;cursor:pointer">
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
   </button>
   <div id="registro-fuel-options" class="registro-picker-options" hidden>
    <button type="button" data-fuel-choice style="width:100%;min-height:46px;text-align:left;padding:10px 12px;font:inherit;font-size:16px;cursor:pointer;background:#eef5fc;color:#123d68;border:0"></button>
   </div>
  </div>
 </div>`;
}
function installFuelField(){
 const field=panel.querySelector('[data-fuel-field]'),gallons=input('fuelGallons');
 const toggle=field.querySelector('[data-fuel-toggle]'),options=field.querySelector('#registro-fuel-options'),choice=field.querySelector('[data-fuel-choice]');
 function expand(open){
  options.hidden=!open;
  toggle.setAttribute('aria-expanded',String(open));
  if(open){
   choice.textContent=gallons.value===noRefuelLabel?'Ingresar galones':noRefuelLabel;
   choice.focus({preventScroll:true});
  }
 }
 // En pantallas táctiles, conserva el foco hasta que se aplique la opción.
 toggle.onmousedown=choice.onmousedown=event=>event.preventDefault();
 toggle.onclick=()=>expand(options.hidden);
 choice.onclick=()=>{
  gallons.value=gallons.value===noRefuelLabel?'':noRefuelLabel;
  expand(false);
  gallons.dispatchEvent(new Event('input',{bubbles:true}));
  if(!gallons.value)gallons.focus();
  else toggle.focus({preventScroll:true});
 };
 gallons.addEventListener('input',updateFuelControls);
 gallons.addEventListener('focus',()=>expand(false));
 gallons.addEventListener('click',()=>{if(gallons.value===noRefuelLabel)gallons.select();});
 field.addEventListener('keydown',event=>{
  if(event.key==='ArrowDown'){event.preventDefault();expand(true);}
  if(event.key==='Escape'&&!options.hidden){event.preventDefault();expand(false);toggle.focus();}
 });
 field.addEventListener('focusout',event=>{if(!field.contains(event.relatedTarget))expand(false);});
}
function updateFuelControls(){
 const gallons=input('fuelGallons'),warning=panel.querySelector('[data-fuel-warning]');
 const visible=input('bookStatus').value==='flown'&&!!input('aircraft').value&&!isVirtual(input('aircraft').value);
 const amount=fuelAmount100(gallons.value),recorded=gallons.value.trim()===noRefuelLabel||amount>0;
 panel.querySelector('[data-fuel-field]').hidden=!visible;
 gallons.disabled=!visible;
 gallons.setCustomValidity(amount===null?'Ingresa hasta 99999.99 galones con un máximo de dos decimales o selecciona “No se gaseó”.':'');
 warning.hidden=!visible||recorded||window.ROLE_VIEW?.role!=='Piloto';
 warning.textContent=fuelIsRequired()?'Registra los galones o selecciona “No se gaseó”. Este dato es obligatorio desde el 1 de enero de 2027.':'Registra los galones o selecciona “No se gaseó”. Esta casilla será obligatoria a partir del 1 de enero de 2027.';
}
function updateBookStatus(){
 const status=input('bookStatus')?.value||'flown',flown=status==='flown',maintenance=status==='maintenance-entry',meterEntry=flown||maintenance,operation=input('serviceType')?.value||'instruction',virtual=isVirtual(input('aircraft').value),dual=isDualTAC(input('aircraft').value),bookMode=input('maintenanceBookMode')?.value||'number';
 const pilotInput=input('pilot'),copilotInput=input('copilot'),personInput=input('person');if(maintenance&&personInput.dataset.maintenanceDefault!=='true'){personInput.dataset.beforeMaintenance=personInput.value==='Mantenimiento de aviones'?'':personInput.value;personInput.dataset.maintenanceDefault='true';personInput.value='Mantenimiento de aviones';}else if(!maintenance&&personInput.dataset.maintenanceDefault==='true'){personInput.value=personInput.dataset.beforeMaintenance||'';delete personInput.dataset.beforeMaintenance;delete personInput.dataset.maintenanceDefault;}pilotInput.required=!maintenance;pilotInput.disabled=maintenance;pilotInput.closest('label').hidden=maintenance;copilotInput.required=false;copilotInput.disabled=maintenance;copilotInput.closest('label').hidden=maintenance;personInput.readOnly=maintenance;personInput.required=!maintenance&&(flown||['no-show','cancelled'].includes(status));personInput.disabled=maintenance||!personInput.required;personInput.closest('label').hidden=maintenance||!personInput.required;
 input('serviceType').required=flown;input('serviceType').disabled=!flown;input('serviceType').closest('label').hidden=!flown;
 const bookControl=panel.querySelector('[data-book-control]'),bookInput=input('book'),bookToggle=panel.querySelector('[data-book-menu-toggle]'),bookMenu=panel.querySelector('[data-book-menu]');bookControl.querySelector('[data-book-label]').textContent=maintenance?'Bitácora':'Número de bitácora';bookToggle.hidden=!maintenance;bookToggle.setAttribute('aria-expanded',String(!bookMenu.hidden));input('maintenanceBookMode').disabled=!maintenance;bookInput.required=flown||maintenance&&bookMode==='number';bookInput.disabled=!flown&&!maintenance||maintenance&&bookMode==='none';bookInput.closest('label').hidden=!(flown||maintenance);bookInput.placeholder=maintenance&&bookMode==='none'?'Sin bitácora':'';if(maintenance&&bookMode==='none')bookInput.value='';else if(maintenance&&bookMode==='number'&&!bookInput.value.trim()&&input('aircraft').value)bookInput.value=nextBook(input('aircraft').value);if(!maintenance||bookMode==='none'){bookMenu.hidden=true;bookToggle.setAttribute('aria-expanded','false');}
 for(const name of ['previous','current','origin']){const control=input(name);if(!control)continue;const show=name==='origin'?flown:meterEntry&&!virtual&&!dual;control.required=show;control.disabled=!show;if(control.closest('label'))control.closest('label').hidden=!show;}
 input('hours').required=flown;input('hours').disabled=!flown;input('hours').closest('label').hidden=!flown;
 for(const m of dualMeters){const previous=input(m.previous),current=input(m.current),show=meterEntry&&dual;previous.required=show;current.required=show;previous.disabled=!show;current.disabled=!show;previous.closest('label').hidden=!show;current.closest('label').hidden=!show;}
 panel.querySelector('[data-single-tac]').hidden=!meterEntry||virtual||dual;panel.querySelector('[data-dual-tac]').hidden=!meterEntry||!dual;
 panel.querySelector('[data-aircraft-hours]').closest('.registro-hours').hidden=!meterEntry||virtual;
 panel.querySelector('.registro-route-passengers').hidden=!flown;
 for(const el of panel.querySelectorAll('[name="destination"],[name="routePassenger"]')){el.required=el.name==='destination'&&flown;el.disabled=!flown;el.closest('.registro-route').hidden=!flown;}
 panel.querySelector('[data-add-route]').hidden=!flown;
 for(const el of panel.querySelectorAll('[name="routePassenger"]'))el.closest('label').hidden=!flown;
 input('mechanicName').required=maintenance;input('mechanicName').disabled=!maintenance;input('mechanicName').closest('label').hidden=!maintenance;
 input('maintenanceType').required=maintenance;input('maintenanceType').disabled=!maintenance;input('maintenanceType').closest('label').hidden=!maintenance;
 input('maintenanceOther').required=maintenance&&input('maintenanceType').value==='other';input('maintenanceOther').disabled=!maintenance||input('maintenanceType').value!=='other';input('maintenanceOther').closest('label').hidden=!maintenance||input('maintenanceType').value!=='other';
 const mechanicError=panel.querySelector('[data-maintenance-users-error]');mechanicError.hidden=!maintenance;if(maintenance&&!maintenanceUsersLoaded&&!maintenanceUsersLoading&&!maintenanceUsersAttempted)loadMaintenanceUsers({show:false});
 input('timeOnGround').closest('label').hidden=!flown||operation!=='charter';input('timeOnGround').disabled=!flown||operation!=='charter';
 input('charge').disabled=!flown;input('charge').closest('label').hidden=!flown;input('rate').disabled=!flown||!input('charge').checked;input('rate').required=flown&&input('charge').checked&&window.ROLE_VIEW?.role!=='Piloto';input('rate').closest('label').hidden=!flown||window.ROLE_VIEW?.role==='Piloto';
 input('cancellationReason').closest('label').hidden=status!=='cancelled';input('cancellationReason').required=status==='cancelled';
 panel.querySelector('[data-time-hint]').hidden=!flown;panel.querySelector('[data-charge]').hidden=!flown;
 updateFuelControls();
}
function refreshAircraft(idx){if(idx<0){window.School.refresh();return;}state[idx]={...defaultAc(fleet[idx]),...decodeAircraft(previewData.fleet[aircraftKey(fleet[idx].reg)])};const old=document.getElementById('panel-'+idx),replacement=buildPanel(fleet[idx],state[idx],idx);replacement.className=old.className;old.replaceWith(replacement);refreshPanel(idx);setupDates();updateSummary();buildResumen();updateUndoButtons();window.School.refresh();}
function dualReadingsSummary(e){return dualMeters.map(m=>m.label+': '+fmt(e[m.previous100])+' → '+fmt(e[m.current100])+' ('+aircraftHours(e[m.hours100])+' h)').join(' · ');}
function renderHistory(){if(!panel.querySelector('[data-registry-history]'))return;const r=registry(),entries=[...r.entries].reverse();panel.querySelector('[data-registry-history]').innerHTML=entries.length?entries.map(e=>'<div class="registro-entry" data-registry-entry-id="'+esc(e.id)+'"><div class="school-row"><strong>'+esc(fechaVista(e.date))+' · '+esc(equipmentName(e.aircraft))+' · '+(e.serviceType==='charter'?'Chárter':e.serviceType==='partner'?'Socio':e.serviceType==='demo'?'Demo':e.serviceType==='exam'?'Examen':'Instrucción')+' · Bitácora '+esc(e.book)+'</strong><button type="button" class="record-btn" data-edit-registry="'+esc(e.id)+'">Corregir horas / TAC</button><button type="button" class="record-btn school-danger" data-delete-registry="'+esc(e.id)+'">Eliminar</button></div><p>'+esc(e.personName)+' · '+esc(e.pilot)+(e.copilot?' / '+esc(e.copilot):'')+'</p><p>'+routeStops(e).map(esc).join(' → ')+'</p><p>'+(isVirtual(e.aircraft)?equipmentName(e.aircraft)+' · ':isDualTAC(e.aircraft)&&hasDualMeters(e)?dualReadingsSummary(e)+' · Aeronave: '+aircraftHours(e.aircraftHours100)+' h · ':'TAC: '+fmt(e.tacPrevious100)+' → '+fmt(e.tacCurrent100)+' · Aeronave: '+aircraftHours(e.aircraftHours100)+' h · ')+'Persona: '+flightHours(e.hours100)+' h · Pasajeros: '+e.paxOut+' ida / '+e.paxBack+' vuelta</p><p>Combustible agregado: '+esc(fuelDescription(e))+'</p><p>'+ (e.charge?'Cargo: '+window.School.money(e.costCents):'Sin cargo económico')+'</p>'+(e.observation?'<p><b>Observación:</b> '+esc(e.observation)+'</p>':'')+arr(e.modifications).map(m=>'<p class="school-muted">Corrección: '+esc(m.reason)+' · Tiempo: '+flightHours(m.before.hours100)+' → '+flightHours(m.after.hours100)+' h</p>').join('')+'</div>').join(''):'<p class="school-muted">Todavía no hay registros.</p>';panel.querySelector('[data-clients]').innerHTML=arr(r.clients).map(c=>'<div class="school-rate"><b>'+esc(c.name)+'</b><span>Horas de vuelo: '+flightHours(arr(c.flights).filter(f=>!f.voidedAt&&!isVirtual(f.aircraft)).reduce((n,f)=>n+f.hours100,0))+' h</span><span>Horas de RPA: '+flightHours(arr(c.flights).filter(f=>!f.voidedAt&&isRPA(f.aircraft)).reduce((n,f)=>n+f.hours100,0))+' h</span><span>Horas de simulador: '+flightHours(arr(c.flights).filter(f=>!f.voidedAt&&isSim(f.aircraft)).reduce((n,f)=>n+f.hours100,0))+' h</span><span>Cargos registrados: '+window.School.money(arr(c.flights).filter(f=>!f.voidedAt).reduce((n,f)=>n+f.costCents,0))+'</span></div>').join('')||'<p class="school-muted">Los clientes nuevos aparecerán aquí después de guardar.</p>';}
const renderHistoryOriginal=renderHistory;
function registryHistoryDate(entry){
 const raw=String(entry?.date||'').trim(),iso=/^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:'',panama=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),date=iso||(panama?panama[3]+'-'+panama[2].padStart(2,'0')+'-'+panama[1].padStart(2,'0'):String(entry?.createdAt||'').slice(0,10));
 return /^\d{4}-\d{2}-\d{2}$/.test(date)?date:'';
}
function registryHistoryBookNumber(entry){const value=String(entry?.book??'').trim(),number=/^\d+$/.test(value)?Number(value):NaN;return Number.isSafeInteger(number)?number:null;}
function registryHistoryGroups(entries){
 const groups=new Map();
 for(const entry of entries){const aircraft=String(entry?.aircraft||'').trim()||'Sin aeronave',key=aircraftKey(aircraft)||aircraft.toUpperCase();if(!groups.has(key))groups.set(key,{aircraft,entries:[]});groups.get(key).entries.push(entry);}
 const fleetOrder=new Map(fleet.map((aircraft,index)=>[aircraftKey(aircraft.reg),index]));
 for(const group of groups.values())group.entries.sort((a,b)=>{
  const dateOrder=registryHistoryDate(b).localeCompare(registryHistoryDate(a));if(dateOrder)return dateOrder;
  const bookA=registryHistoryBookNumber(a),bookB=registryHistoryBookNumber(b);if(bookA!==null&&bookB!==null&&bookA!==bookB)return bookB-bookA;
  return String(b?.createdAt||'').localeCompare(String(a?.createdAt||''))||String(a?.id||'').localeCompare(String(b?.id||''));
 });
 return [...groups.entries()].sort(([keyA,a],[keyB,b])=>{
  const indexA=fleetOrder.get(keyA),indexB=fleetOrder.get(keyB);if(indexA!==undefined||indexB!==undefined)return (indexA??Number.MAX_SAFE_INTEGER)-(indexB??Number.MAX_SAFE_INTEGER);
  return a.aircraft.localeCompare(b.aircraft,undefined,{numeric:true,sensitivity:'base'});
 }).map(([,group])=>group);
}
renderHistory=function(){
 renderHistoryOriginal();
 const entries=registry().entries,rows=[...panel.querySelectorAll('[data-registry-history] .registro-entry')],byId=new Map(entries.map(entry=>[String(entry.id),entry])),pilot=window.ROLE_VIEW?.role==='Piloto';
 rows.forEach(row=>{
  const entry=byId.get(String(row.dataset.registryEntryId));if(!entry)return;
  const nonFlight=entry.bookStatus&&entry.bookStatus!=='flown',director=window.ROLE_VIEW?.role==='Director';
  if((pilot&&entry.pilotCanEdit!==true)||(nonFlight&&!director))row.querySelectorAll('[data-edit-registry],[data-delete-registry]').forEach(button=>button.remove());
  else if(nonFlight)row.querySelector('[data-edit-registry]')?.remove();
  if(entry.bookStatus==='maintenance-entry'){
   const heading=row.querySelector('.school-row strong');if(heading)heading.textContent=fechaVista(entry.date)+' · '+equipmentName(entry.aircraft)+' · Mantenimiento · '+(entry.noLogbook||!String(entry.book||'').trim()?'Sin bitácora':'Bitácora '+entry.book);
   const paragraphs=row.querySelectorAll(':scope > p');if(paragraphs[0])paragraphs[0].textContent='Mecánico: '+(entry.mechanicName||'Sin identificar')+' · '+({inspection:'Inspección',line:'Mantenimiento en línea',other:'Otro'+(entry.maintenanceOther?' · '+entry.maintenanceOther:'')}[entry.maintenanceType]||'Mantenimiento');
   if(paragraphs[1])paragraphs[1].textContent=isDualTAC(entry.aircraft)&&hasDualMeters(entry)?dualReadingsSummary(entry):'TAC: '+fmt(entry.tacPrevious100)+' → '+fmt(entry.tacCurrent100);
   if(paragraphs[2])paragraphs[2].textContent='Horas de vuelo: 0.0 h · Diferencia de aeronave: '+aircraftHours(entry.aircraftHours100)+' h · Combustible de mantenimiento: '+window.School.money(entry.maintenanceFuelCostCents||0);
   if(paragraphs[3])paragraphs[3].remove();if(paragraphs[4])paragraphs[4].remove();return;
  }
  if(entry.bookStatus==='flown'&&arr(entry.routePassengers).length){const paragraphs=row.querySelectorAll(':scope > p'),stops=routeStops(entry),segments=arr(entry.routePassengers).map((count,index)=>stops[index]+' → '+stops[index+1]+(count===null||count===undefined||count===''?'':' · '+count+' pasajero(s)'));if(paragraphs[1])paragraphs[1].textContent=segments.join(' | ');}
  if(!entry.bookStatus||entry.bookStatus==='flown'){
   if(!String(entry.book||'').trim()){const heading=row.querySelector('.school-row strong');if(heading)heading.textContent=fechaVista(entry.date)+' · '+equipmentName(entry.aircraft)+' · '+(entry.serviceType==='charter'?'Chárter':entry.serviceType==='partner'?'Socio':entry.serviceType==='demo'?'Demo':entry.serviceType==='exam'?'Examen':'Instrucción')+' · Sin número de bitácora';}
   return;
  }
  const label={weather:'Cancelado por weather',maintenance:'Cancelado por mantenimiento','maintenance-entry':'Mantenimiento',cancelled:'Cancelado','no-show':'No show'}[entry.bookStatus]||entry.bookStatus;
  row.querySelector('.school-row')?.insertAdjacentHTML('afterend','<p><b>Estado:</b> '+esc(label)+(entry.cancellationReason?' · '+esc(entry.cancellationReason):'')+(entry.bookStatus==='no-show'?' · Cargo de US$100 al estado de cuenta; honorario de instructor: US$30':'')+'</p>');
 });
 const history=panel.querySelector('[data-registry-history]');
 if(history&&entries.length){const rowById=new Map([...history.querySelectorAll('.registro-entry[data-registry-entry-id]')].map(row=>[String(row.dataset.registryEntryId),row])),fragment=document.createDocumentFragment();for(const group of registryHistoryGroups(entries)){const section=document.createElement('section'),heading=document.createElement('h4');section.className='registro-aircraft-history-group';heading.textContent=equipmentName(group.aircraft);section.appendChild(heading);for(const entry of group.entries){const row=rowById.get(String(entry.id));if(row)section.appendChild(row);}fragment.appendChild(section);}history.replaceChildren(fragment);}
};
function installRegistroDraft(){
 const form=panel.querySelector('#registro-form');if(!form)return;
 window.DraftRecovery?.bind('registro',form,()=>({fields:DraftRecovery.fields(form),draftId,typedHours,routes:[...form.querySelectorAll('[name=destination]')].map(e=>e.value)}),saved=>{
  const aircraft=saved.fields.find(f=>f.name==='@aircraft');if(aircraft){input('aircraft').value=aircraft.value;selectAircraft();}
  form.querySelector('[data-route]').innerHTML=saved.routes.map((v,i)=>routeField(v,i+1)).join('');
  DraftRecovery.applyFields(form,saved.fields,false);
  // Los borradores antiguos guardaban la selección de combustible por separado.
  if(saved.fields.some(f=>f.name==='@fuelStatus'&&f.value==='no-refuel'))input('fuelGallons').value=noRefuelLabel;
  draftId=saved.draftId;typedHours=saved.typedHours;lastAircraft=input('aircraft').value;dirty=true;
  personFields();updateEstimate(!input('hobbsCurrent').value);updateBookStatus();
 },'Registro de bitácora');
}
function render(){
 panel.innerHTML='<div class="school-header"><div><div class="aircraft-reg">REGISTRO DE BITÁCORA</div><p class="school-muted">Aeronave, bitácora y horas del estudiante o cliente</p></div></div><section class="card"><form id="registro-form"><div class="school-form registro-form"><label>Aeronave<select name="aircraft" required><option value="">Seleccionar…</option>'+fleet.map(a=>'<option value="'+esc(a.reg)+'">'+esc(a.reg)+' · '+esc(a.model)+'</option>').join('')+'<option value="RPA">RPA (Drone)</option><option value="Simulador">Simulador</option></select></label><label>Estado de vuelo<select name="bookStatus" required><option value="flown">Vuelo realizado · escribir número de bitácora</option><option value="maintenance-entry">Mantenimiento</option><option value="weather">Cancelado por weather</option><option value="maintenance">Cancelado por mantenimiento</option><option value="cancelled">Cancelado · escribir razón</option><option value="no-show">No show</option></select></label>'+'<label data-book-control><span data-book-label>Número de bitácora</span><span class="registro-book-control"><input name="book" value="" maxlength="80" autocomplete="off"><button type="button" class="record-btn" data-book-menu-toggle aria-label="Opciones de bitácora" aria-expanded="false" hidden>▾</button></span><span class="registro-book-menu" data-book-menu role="listbox" hidden><button type="button" role="option" data-book-mode="number">Usar el próximo número</button><button type="button" role="option" data-book-mode="none">Sin bitácora</button></span></label><input type="hidden" name="maintenanceBookMode" value="number">'+field('date','Fecha',fechaVista(panamaISO()),'placeholder="DD/MM/AAAA" required')+field('pilot','Piloto / Instructor','','list="registro-pilots" required maxlength="160"')+field('copilot','Copiloto <span style="color:#808080;font-weight:400">(opcional)</span>','','placeholder="(opcional)" list="registro-pilots" maxlength="160"')+field('person','Estudiante / Cliente','','list="registro-people" required maxlength="240"')+'<label>Tipo de servicio<select name="serviceType" required><option value="instruction" selected>Instrucción</option><option value="charter">Chárter</option><option value="partner">Socio</option><option value="demo">Demo</option><option value="exam">Examen</option></select></label><label class="school-full" data-maintenance-mechanic style="position:relative">Mecánico<input name="mechanicName" autocomplete="off" maxlength="200" aria-controls="registro-mechanics-options" aria-expanded="false"><div id="registro-mechanics-options" data-mechanic-options role="listbox" hidden style="position:absolute;z-index:40;top:100%;left:0;right:0;max-height:240px;overflow:auto;border:1px solid #a9c6e2;border-radius:8px;background:#fff;box-shadow:0 8px 20px #17395b33"></div></label><label>Tipo de mantenimiento<select name="maintenanceType"><option value="">Selecciona…</option><option value="inspection">Inspección</option><option value="line">Mantenimiento en línea</option><option value="other">Otro</option></select></label>'+field('maintenanceOther','Especifique','','maxlength="300"')+'<p class="school-full school-muted" data-maintenance-users-error hidden></p>'+field('cancellationReason','Razón de cancelación','','maxlength="500"')+'<p class="school-full school-muted" data-person-hint></p><div class="school-full registro-route-passengers"><fieldset><legend>Ruta de vuelo</legend>'+field('origin','Aeropuerto de origen','Marcos Gelabert - MPMG','list="registro-destinations" maxlength="160" required')+'<div data-route>'+routeField('Calzada Larga - MPCL',1)+routeField('Marcos Gelabert - MPMG',2)+'</div><button type="button" class="record-btn" data-add-route>+ Agregar destino</button><p class="school-muted">Escribe un destino nuevo para agregarlo a la lista al guardar. Catálogo de nombres; no indica disponibilidad operativa. <a href="'+sourceURL+'" target="_blank" rel="noopener">Consultar AIP</a></p></fieldset></div>'+'<div data-single-tac>'+field('previous','TAC anterior','','type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" required')+field('current','Tacómetro actual','','type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" required')+'</div><div class="school-full" data-dual-tac hidden>'+dualMeters.map(m=>field(m.previous,m.label+' · TAC anterior','','type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" required')+field(m.current,m.label+' · TAC actual','','type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" required')).join('')+'<p class="school-muted" data-hobbs-hint aria-live="polite" style="white-space:pre-line;margin:6px 0 0"></p></div><p class="school-full school-muted" data-maintenance-fuel-cost hidden></p>'+fuelField()+'<p class="school-full" data-fuel-warning role="alert" style="color:#b42318;font-weight:700;background:#fff0f0;border:1px solid #d64545;border-radius:8px;padding:10px" hidden></p>'+'<div class="registro-hours"><small>Horas para la aeronave</small><strong data-aircraft-hours>—</strong></div>'+field('hours','Tiempo de vuelo · horas decimales','','type="number" min="0.1" max="10.0" step="0.1" inputmode="decimal" required')+field('timeOnGround','Tiempo en tierra · horas decimales','0','type="number" min="0" max="10.0" step="0.01" inputmode="decimal"')+'<p class="school-full school-muted" data-time-hint></p><label class="school-check"><input type="checkbox" name="charge" checked>Registrar cargo por horas</label>'+field('rate','Tarifa aplicada por hora (USD)','','type="number" min="0" max="999999999.99" step="0.01" readonly')+'<label class="school-full">Observación<textarea name="observation" maxlength="2000" rows="3"></textarea></label><p data-charge class="school-muted">Sin cargo económico</p></div><p class="record-error" role="alert" data-registry-error></p><p class="registro-success" role="status" data-registry-success></p><div class="school-actions registro-save-actions"><button type="button" class="record-btn" data-reset-registry>Limpiar</button><button class="save-btn" type="submit">Guardar registro</button></div></form><datalist id="registro-pilots"></datalist><datalist id="registro-people"></datalist><datalist id="registro-destinations"></datalist></section><section class="card"><h3>Registros guardados</h3><div data-registry-history></div></section><section class="card"><h3>Clientes · horas registradas</h3><div class="school-rate-grid" data-clients></div></section>';
 refreshLists();renderHistory();setupDates();personFields();updateEstimate();updateBookStatus();const form=panel.querySelector('form');form.addEventListener('input',()=>{dirty=true;});form.addEventListener('change',()=>{dirty=true;});input('aircraft').onchange=selectAircraft;input('person').oninput=personFields;input('person').onchange=personFields;input('serviceType').onchange=()=>{personFields();updateEstimate();updateBookStatus();};input('bookStatus').onchange=updateBookStatus;input('maintenanceType').onchange=updateBookStatus;input('mechanicName').oninput=()=>{input('mechanicName').dataset.userId='';mechanicMenuOpen=true;filterMechanics(true);};input('mechanicName').onfocus=()=>{mechanicMenuOpen=true;if(!maintenanceUsersLoaded)loadMaintenanceUsers({show:true});else filterMechanics(true);};input('mechanicName').onblur=()=>setTimeout(()=>{if(panel.querySelector('[data-mechanic-options]')?.matches(':hover'))return;mechanicMenuOpen=false;const box=panel.querySelector('[data-mechanic-options]');if(box)box.hidden=true;input('mechanicName').setAttribute('aria-expanded','false');},250);
 installFuelField();
 for(const name of ['previous','current',...dualMeters.flatMap(m=>[m.previous,m.current])])input(name).addEventListener('input',()=>{if(isMono(input('aircraft').value))typedHours=false;const recalculate=dualMeters.some(m=>m.key!=='hobbs'&&m.current===name);updateEstimate(recalculate);});input('hobbsPrevious').addEventListener('input',()=>updateEstimate(true));for(const name of ['rate','charge'])input(name).addEventListener('input',updateEstimate);input('hours').addEventListener('input',()=>{typedHours=true;updateEstimate();});input('hours').addEventListener('blur',()=>{const value=flightDuration100(input('hours').value);if(value!==null)input('hours').value=flightHours(value);updateEstimate();});
 form.onsubmit=async e=>{e.preventDefault();if(pending)return;pending=true;const button=form.querySelector('[type="submit"]');button.disabled=true;form.inert=true;form.setAttribute('aria-busy','true');const error=panel.querySelector('[data-registry-error]');error.textContent='';try{
  const fields=Object.fromEntries(new FormData(form));fields.destinations=[...form.querySelectorAll('[name="destination"]')].map(x=>x.value);fields.routePassengers=[...form.querySelectorAll('[name="routePassenger"]')].map(x=>x.value);fields.mechanicId=input('mechanicName').dataset.userId||'';fields.charge=input('charge').checked;fields.maintenanceUsers=maintenanceUsers;
  if(fields.bookStatus!=='maintenance-entry'){if(window.ROLE_VIEW?.role==='Piloto'){fields.pilotId=String(window.ROLE_VIEW.currentPilotId||'');const own=arr(previewData.pilotos).find(p=>String(p.id)===fields.pilotId);if(own)fields.pilot=own.nombre;}else fields.pilotId=resolvePilot(fields.pilot,previewData).id;}
  const idx=fleet.findIndex(a=>a.reg===fields.aircraft);if(aircraftDirty.has(idx))throw Error('Hay cambios pendientes en la aeronave. Guárdalos primero y vuelve a seleccionarla.');
  const baseline=JSON.stringify(previewData),result=prepareRegistration(previewData,fields,draftId);if(!result.duplicate){if(!await confirmRegistration(result.entry))return;if(JSON.stringify(previewData)!==baseline||aircraftDirty.has(idx))throw Error('Los datos cambiaron mientras confirmabas. Revisa el registro y vuelve a guardarlo.');}if(!await commitRegistryPreview(result.next,async()=>{
   await window.DraftRecovery?.clear('registro');dirty=false;typedHours=false;if(!result.duplicate)refreshAircraft(result.idx);render();draftId=uid();panel.querySelector('[data-registry-success]').textContent='Registro guardado correctamente.'+(result.entry?.fuelStatus==='unreported'&&window.ROLE_VIEW?.role==='Piloto'?' Aviso: el registro de combustible será obligatorio a partir del 1 de enero de 2027.':'');
  },!!result.duplicate))throw Error('No se pudo guardar. Los datos anteriores se conservan; revisa la conexión.');
 }catch(e){error.textContent=e.message||'No se pudo guardar.';}finally{pending=false;form.inert=false;form.removeAttribute('aria-busy');if(button.isConnected)button.disabled=false;}};
 installRegistroDraft();
}
function confirmRegistration(e){return new Promise(resolve=>{
 const dialog=document.createElement('dialog');dialog.className='record-dialog registro-confirm';
 const row=(label,value,red=false)=>'<div><dt>'+label+'</dt><dd'+(red?' class="registro-confirm-red"':'')+'>'+esc(value)+'</dd></div>';
 if(e.bookStatus==='maintenance-entry'){
  const type={inspection:'Inspección',line:'Mantenimiento en línea',other:'Otro · '+e.maintenanceOther}[e.maintenanceType]||'Mantenimiento';dialog.innerHTML='<h3>¿Quieres guardar este mantenimiento?</h3><p>Se registrarán los tacómetros y el gasto de combustible de la aeronave. No se anotarán horas de vuelo ni honorarios.</p><dl>'+row('Aeronave',equipmentName(e.aircraft),true)+row('Bitácora',e.noLogbook?'Sin bitácora':e.book||'—')+row('Fecha',fechaVista(e.date))+row('Mecánico',e.mechanicName,true)+row('Tipo de mantenimiento',type)+row('Lecturas',isDualTAC(e.aircraft)?dualReadingsSummary(e):fmt(e.tacPrevious100)+' → '+fmt(e.tacCurrent100))+row('Diferencia del tacómetro',aircraftHours(e.aircraftHours100)+' h')+row('Gasto de combustible',window.School.money(e.maintenanceFuelCostCents||0),true)+row('Observación',e.observation||'—')+'</dl><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="button" class="save-btn" data-confirm>Sí, guardar mantenimiento</button></div>';
  document.body.appendChild(dialog);let accepted=false;dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.querySelector('[data-confirm]').onclick=()=>{accepted=true;dialog.close();};dialog.addEventListener('close',()=>{dialog.remove();resolve(accepted);},{once:true});dialog.showModal();return;
 }
 if(e.bookStatus&&e.bookStatus!=='flown'){
  const labels={weather:'Cancelado por weather',maintenance:'Cancelado por mantenimiento','maintenance-entry':'Mantenimiento',cancelled:'Cancelado', 'no-show':'No show'};
  dialog.innerHTML='<h3>¿Quieres guardar este resultado?</h3><p>Revisa la bitácora antes de confirmar.</p><dl>'+row('Resultado',labels[e.bookStatus]||e.bookStatus,true)+row('Aeronave',equipmentName(e.aircraft),true)+row('Estudiante / Cliente',e.personName,true)+row('Piloto / Instructor',e.pilot,true)+row('Fecha',fechaVista(e.date))+row('Razón',e.cancellationReason||'—')+(e.bookStatus==='no-show'?row('Cargo al estado de cuenta','US$100.00 · requiere aceptación digital del estudiante'): '')+'</dl><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="button" class="save-btn" data-confirm>Sí, guardar</button></div>';
  document.body.appendChild(dialog);let accepted=false;dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.querySelector('[data-confirm]').onclick=()=>{accepted=true;dialog.close();};dialog.addEventListener('close',()=>{dialog.remove();resolve(accepted);},{once:true});dialog.showModal();return;
 }
 dialog.innerHTML='<h3>¿Quieres guardar este registro?</h3><p>Revisa los datos antes de confirmar.</p><dl>'+row('Servicio',e.serviceType==='charter'?'Chárter':e.serviceType==='partner'?'Socio':e.serviceType==='demo'?'Demo':e.serviceType==='exam'?'Examen':'Instrucción')+row('Aeronave',equipmentName(e.aircraft),true)+row('Tiempo de vuelo',flightHours(e.hours100)+' h',true)+row('Estudiante / Cliente',e.personName,true)+row('Piloto / Instructor',e.pilot,true)+row('Copiloto',e.copilot||'—')+row('Observación',e.observation||'')+row('Fecha',fechaVista(e.date))+row('Número de bitácora',e.book)+row('Aeropuerto de origen',e.origin)+row('Destinos',e.destinations.join(' → '))+(isDualTAC(e.aircraft)?row('Lecturas TAC y Hobbs',dualReadingsSummary(e))+row('Horas para la aeronave',aircraftHours(e.aircraftHours100)+' h'):!isVirtual(e.aircraft)?row('Tacómetro',fmt(e.tacPrevious100)+' → '+fmt(e.tacCurrent100))+row('Horas para la aeronave',aircraftHours(e.aircraftHours100)+' h'):'')+row('Pasajeros por tramo',arr(e.routePassengers).length?arr(e.routePassengers).map((count,index)=>routeStops(e)[index]+' → '+routeStops(e)[index+1]+': '+(count===null||count===undefined?'sin dato':count)).join(' · '):'Ida: '+e.paxOut+' · Vuelta: '+e.paxBack)+row('Combustible agregado',fuelDescription(e),e.fuelStatus==='unreported')+row('Cargo',e.charge?window.School.money(e.costCents)+' · '+window.School.money(e.rateCents)+'/h':'Sin cargo económico')+row('Asignación',e.courseId?'Curso: '+window.School.courseName(findPerson(previewData,e)?.courses?.find(c=>c.id===e.courseId)?.type||''):'Estado de cuenta general')+'</dl><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="button" class="save-btn" data-confirm>Sí, guardar registro</button></div>';
 document.body.appendChild(dialog);let accepted=false;dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.querySelector('[data-confirm]').onclick=()=>{accepted=true;dialog.close();};dialog.addEventListener('close',()=>{dialog.remove();resolve(accepted);},{once:true});dialog.showModal();dialog.querySelector('[data-cancel]').focus();
 });}
panel.addEventListener('pointerdown',e=>{if(e.target.closest('[data-mechanic-choice],[data-mechanic-retry],[data-book-mode]'))e.preventDefault();});panel.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-book-menu-toggle')){const menu=panel.querySelector('[data-book-menu]'),open=menu.hidden;menu.hidden=!open;b.setAttribute('aria-expanded',String(open));return;}if(b.dataset.bookMode){input('maintenanceBookMode').value=b.dataset.bookMode;const menu=panel.querySelector('[data-book-menu]');menu.hidden=true;panel.querySelector('[data-book-menu-toggle]').setAttribute('aria-expanded','false');if(b.dataset.bookMode==='number')input('book').value=nextBook(input('aircraft').value);else input('book').value='';updateBookStatus();dirty=true;return;}if(b.hasAttribute('data-mechanic-retry')){loadMaintenanceUsers({force:true,show:true});return;}if(b.dataset.mechanicChoice){const user=maintenanceUsers.find(item=>item.id===b.dataset.mechanicChoice);if(user){input('mechanicName').value=user.name;input('mechanicName').dataset.userId=user.id;panel.querySelector('[data-mechanic-options]').hidden=true;input('mechanicName').setAttribute('aria-expanded','false');dirty=true;}return;}if(b.hasAttribute('data-add-route')){panel.querySelector('[data-route]').insertAdjacentHTML('beforeend',routeField());renumberRoutes();dirty=true;}if(b.hasAttribute('data-remove-route')){if(window.confirm('¿Quitar este destino del formulario?')){b.closest('.registro-route').remove();renumberRoutes();dirty=true;}}if(b.hasAttribute('data-reset-registry')&&(!dirty||window.confirm('¿Descartar los datos sin guardar del formulario?'))){window.DraftRecovery?.clear('registro');dirty=false;typedHours=false;draftId=uid();render();}if(b.dataset.editRegistry)edit(b.dataset.editRegistry);if(b.dataset.deleteRegistry)deleteEntry(b.dataset.deleteRegistry);});
function edit(id){const entry=registry().entries.find(e=>e.id===id);if(!entry)return;const idx=fleet.findIndex(a=>a.reg===entry.aircraft);if(aircraftDirty.has(idx)){alert('Guarda los cambios pendientes de la aeronave antes de corregir este registro.');return;}
 const dual=isDualTAC(entry.aircraft)&&hasDualMeters(entry),meterFields=dual?dualMeters.map(m=>field(m.current,m.label+' · TAC actual',fmt(entry[m.current100]),'type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" required')).join(''):'';
 window.School.modal('Corregir registro · '+equipmentName(entry.aircraft),(isVirtual(entry.aircraft)?'':dual?meterFields:field('current','Tacómetro actual',fmt(entry.tacCurrent100),'type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" required'))+'<input type="hidden" name="originalHours100" value="'+entry.hours100+'">'+field('hours','Tiempo de vuelo · horas decimales',flightHours(entry.hours100),'type="number" min="0.1" max="10.0" step="0.1" inputmode="decimal" required')+'<p class="school-full school-muted">Las lecturas anteriores y posteriores vinculadas se ajustan con auditoría. Cada diferencia de TAC, Hobbs y horas de vuelo debe ser de 10.0 h o menos.</p><label class="school-full">Motivo de la corrección<textarea name="reason" required maxlength="2000"></textarea></label>',async f=>{if(pending)throw Error('Hay otro guardado en proceso.');pending=true;try{const current=registry().entries.find(e=>e.id===id);if(JSON.stringify(current)!==JSON.stringify(entry))throw Error('El registro cambió. Cierra y vuelve a abrir la corrección.');const result=prepareCorrection(previewData,id,f);if(!await commitRegistryPreview(result.next,()=>{refreshAircraft(result.idx);renderHistory();},result.next===previewData))throw Error('No se pudo guardar la corrección.');}finally{pending=false;}});
}

function airportCode(value){
 const text=String(value||'').trim(),code=text.toUpperCase().match(/(?:^|[\s·-])([A-Z]{4})$/);
 if(code)return code[1];
 const name=norm(text).replace(/^aeropuerto\s+(?:de\s+)?/,'');
 const airport=airports.find(a=>norm(a.name)===name);
 if(airport?.code)return airport.code;
 if(['albrook','marcos a. gelabert','marcos gelabert'].includes(name))return 'MPMG';
 return text?'Sin código: '+text:'Origen sin registrar';
}
function transportReport(data=previewData){
 const groups=new Map();
 for(const e of arr(registry(data).entries)){
  if(e.voidedAt||e.deletedAt||isSim(e.aircraft))continue;
  const service=e.operationType==='charter'?'Chárter':'Adiestramiento',key=e.date+'|'+service;
  if(!groups.has(key))groups.set(key,{date:e.date,service,hours100:0,flights:[]});
  const group=groups.get(key);group.hours100+=Number(e.hours100||0);
  group.flights.push({id:e.id,aircraft:e.aircraft,book:e.book,route:[airportCode(e.origin),...arr(e.destinations).map(airportCode)].join(' → ')});
 }
 return [...groups.values()].sort((a,b)=>String(b.date).localeCompare(String(a.date))||a.service.localeCompare(b.service));
}
let aacFrom='',aacTo='',aacService='all';
function aacReport(data=previewData,from=aacFrom,to=aacTo,service=aacService){
 const copy={school:{registry:{entries:arr(registry(data).entries).filter(e=>(!from||e.date>=from)&&(!to||e.date<=to)&&(service==='all'||(e.operationType==='charter'?'charter':'instruction')===service))}}};
 return transportReport(copy).sort((a,b)=>a.date.localeCompare(b.date)||a.service.localeCompare(b.service)).map(g=>({...g,service:g.service.toUpperCase(),flights:g.flights.map(f=>({...f,route:f.route.replaceAll(' → ','-')}))}));
}
function renderReport(){
 renderPersonalReport();
 const target=document.getElementById('registro-transport-report');if(!target)return;
 if(!aacFrom)aacFrom=panamaISO().slice(0,7)+'-01';if(!aacTo)aacTo=panamaISO();
 const groups=aacReport(),count=Math.max(1,...groups.map(g=>g.flights.length)),flights=groups.reduce((n,g)=>n+g.flights.length,0),hours=groups.reduce((n,g)=>n+g.hours100,0);
 target.innerHTML='<div class="school-row"><h3>Estadísticas para AAC</h3><button type="button" class="save-btn" data-aac-download'+(!groups.length?' disabled':'')+'>Descargar Excel</button></div><form data-aac-filters class="school-row"><label>Desde<input name="from" value="'+esc(fechaVista(aacFrom))+'" placeholder="DD/MM/AAAA" required></label><label>Hasta<input name="to" value="'+esc(fechaVista(aacTo))+'" placeholder="DD/MM/AAAA" required></label><label>Tipo de servicio<select name="service"><option value="all"'+(aacService==='all'?' selected':'')+'>Todos</option><option value="instruction"'+(aacService==='instruction'?' selected':'')+'>Adiestramiento</option><option value="charter"'+(aacService==='charter'?' selected':'')+'>Chárter</option></select></label><button type="submit" class="record-btn">Aplicar filtros</button><p data-aac-error class="record-error" role="alert"></p></form><p class="school-muted">Todas las aeronaves. Un registro de bitácora = un vuelo. Horas según tiempo de vuelo registrado. No incluye simulador ni registros eliminados.</p><div style="overflow-x:auto"><table class="aac-table"><thead><tr><th>FECHA</th><th>CANTIDAD<br>DE VUELOS</th><th>HORAS<br>VOLADAS</th><th>TIPO DE SERVICIO DE TRANSPORTE<br>AÉREO EFECTUADO</th>'+Array.from({length:count},(_,i)=>'<th>VUELO '+(i+1)+'</th>').join('')+'</tr></thead><tbody>'+groups.map(g=>'<tr><td>'+esc(fechaVista(g.date))+'</td><td>'+g.flights.length+'</td><td>'+flightHours(g.hours100)+'</td><td><em>'+g.service+'</em></td>'+Array.from({length:count},(_,i)=>'<td class="aac-route">'+(g.flights[i]?esc(g.flights[i].route):'')+'</td>').join('')+'</tr>').join('')+'</tbody><tfoot><tr><th>TOTALES</th><td>'+flights+'</td><td>'+flightHours(hours)+'</td><td colspan="'+(count+1)+'"></td></tr></tfoot></table></div>'+(!groups.length?'<p class="school-muted">Sin vuelos registrados con los filtros seleccionados.</p>':'')+(groups.some(g=>g.flights.some(f=>/Sin código|sin registrar/.test(f.route)))?'<p class="school-muted">Revisa las rutas señaladas sin código OACI o sin origen antes de presentar el reporte.</p>':'');
 target.querySelector('[data-aac-filters]').onsubmit=e=>{
  e.preventDefault();const form=e.currentTarget,from=isoFecha(form.elements.from.value),to=isoFecha(form.elements.to.value);
  if(!Number.isFinite(dayNumber(from))||!Number.isFinite(dayNumber(to))||from>to){target.querySelector('[data-aac-error]').textContent='Revisa las fechas: Desde debe ser anterior o igual a Hasta.';return;}
  aacFrom=from;aacTo=to;aacService=form.elements.service.value;renderReport();
 };
 target.querySelector('[data-aac-download]').onclick=()=>{
  const blob=new Blob([aacWorkbook(aacReport(),aacFrom,aacTo,aacService)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='Estadisticas_AAC_'+aacService+'_'+aacFrom+'_a_'+aacTo+'.xlsx';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
 };
}
// Small, dependency-free OOXML export. Text is always stored as text, never as a formula.
function aacWorkbook(groups,from,to,service,detail=null){
 const xml=s=>String(s??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const col=n=>{let r='';for(n++;n;n=Math.floor((n-1)/26))r=String.fromCharCode(65+(n-1)%26)+r;return r;};
 const count=detail?3:Math.max(1,...groups.map(g=>g.flights.length)),last=col(3+count),rows=[];
 const text=(r,c,v,style=0)=>'<c r="'+col(c)+r+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
 const num=(r,c,v,style=2,formula='')=>'<c r="'+col(c)+r+'" s="'+style+'">'+(formula?'<f>'+formula+'</f>':'')+'<v>'+v+'</v></c>';
 rows.push('<row r="1" ht="25" customHeight="1">'+text(1,0,detail?'Estadísticas Helicópteros Personales':'Estadísticas para AAC',4)+'</row>');
 rows.push('<row r="2" ht="22" customHeight="1">'+text(2,0,(detail&&detail.aircraft!=='all'?equipmentName(detail.aircraft):'Todas las aeronaves')+' · '+fechaVista(from)+' a '+fechaVista(to)+' · '+(service==='instruction'?'Adiestramiento':service==='charter'?'Chárter':'Todos los servicios'),4)+'</row>');
 rows.push('<row r="3" ht="40" customHeight="1">'+(detail?['FECHA','NÚMERO DE BITÁCORA','AERONAVE','INSTRUCTOR','ESTUDIANTE / CLIENTE','TIEMPO DE VUELO','OBSERVACIONES']:['FECHA','CANTIDAD DE VUELOS','HORAS VOLADAS','TIPO DE SERVICIO DE TRANSPORTE AÉREO EFECTUADO',...Array.from({length:count},(_,i)=>'VUELO '+(i+1))]).map((v,c)=>text(3,c,v,1)).join('')+'</row>');
 if(detail){
 detail.entries.forEach((e,i)=>{const r=i+4,date=(Date.parse(e.date+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000,lines=String(e.observation||'').split('\n').reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/44)),0);
 rows.push('<row r="'+r+'" ht="'+Math.min(409,Math.max(30,lines*15))+'" customHeight="1">'+num(r,0,date,3)+text(r,1,e.book)+text(r,2,equipmentName(e.aircraft))+text(r,3,e.pilot||'')+text(r,4,e.personName||'')+num(r,5,Number(e.hours100||0)/100,5)+text(r,6,e.observation||'')+'</row>');});
 const r=detail.entries.length+4,total=detail.entries.reduce((n,e)=>n+Number(e.hours100||0),0)/100;
 rows.push('<row r="'+r+'" ht="24" customHeight="1">'+text(r,0,'TOTAL',1)+num(r,5,total,8,detail.entries.length?'SUM(F4:F'+(r-1)+')':'')+'</row>');
 }else{
 groups.forEach((g,i)=>{const r=i+4,date=(Date.parse(g.date+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000;rows.push('<row r="'+r+'" ht="24" customHeight="1">'+num(r,0,date,3)+num(r,1,g.flights.length)+num(r,2,g.hours100/100,5)+text(r,3,g.service,6)+Array.from({length:count},(_,c)=>text(r,c+4,g.flights[c]?.route||'')).join('')+'</row>');});
 const r=groups.length+4,totalFlights=groups.reduce((n,g)=>n+g.flights.length,0),totalHours=groups.reduce((n,g)=>n+g.hours100,0)/100;
 rows.push('<row r="'+r+'" ht="24" customHeight="1">'+text(r,0,'TOTALES',1)+num(r,1,totalFlights,7,groups.length?'SUM(B4:B'+(r-1)+')':'')+num(r,2,totalHours,8,groups.length?'SUM(C4:C'+(r-1)+')':'')+'</row>');
 }
 const prefix='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const files={
 '[Content_Types].xml':prefix+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':prefix+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':prefix+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+(detail?'Helicópteros Personales':'Estadísticas para AAC')+'" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>',
 'xl/_rels/workbook.xml.rels':prefix+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':prefix+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="0.0"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><i/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2875A5"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9">'+[[0,0,0,1],[0,1,2,1],[0,0,0,1],[164,0,0,1],[0,2,0,0],[165,0,0,1],[0,3,0,1],[0,2,0,1],[165,2,0,1]].map(([n,f,fill,b])=>'<xf numFmtId="'+n+'" fontId="'+f+'" fillId="'+fill+'" borderId="'+b+'" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
 'xl/worksheets/sheet1.xml':prefix+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+(detail?[15,20,20,30,32,20,48].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join(''):'<col min="1" max="1" width="15" customWidth="1"/><col min="2" max="3" width="16" customWidth="1"/><col min="4" max="4" width="43" customWidth="1"/>'+Array.from({length:count},(_,i)=>'<col min="'+(i+5)+'" max="'+(i+5)+'" width="'+Math.max(28,...groups.map(g=>Math.min(80,(g.flights[i]?.route.length||0)+3)))+'" customWidth="1"/>').join(''))+'</cols><sheetData>'+rows.join('')+'</sheetData><mergeCells count="2"><mergeCell ref="A1:'+last+'1"/><mergeCell ref="A2:'+last+'2"/></mergeCells><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0" footer="0"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>'
 };
 return aacZip(files);
}
function aacZip(files){
 const encoder=new TextEncoder(),parts=[],central=[];let offset=0;
 const crc=data=>{let n=0xffffffff;for(const b of data){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (n^0xffffffff)>>>0;};
 const header=(size)=>{const bytes=new Uint8Array(size);return {bytes,view:new DataView(bytes.buffer)};};
 for(const [name,value] of Object.entries(files)){
  const filename=encoder.encode(name),data=encoder.encode(value),sum=crc(data),h=header(30),v=h.view;
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);v.setUint32(14,sum,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,filename.length,true);
  parts.push(h.bytes,filename,data);
  const c=header(46),w=c.view;w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(14,33,true);w.setUint32(16,sum,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,filename.length,true);w.setUint32(42,offset,true);central.push(c.bytes,filename);offset+=30+filename.length+data.length;
 }
 const size=central.reduce((n,b)=>n+b.length,0),end=header(22),v=end.view,n=Object.keys(files).length;v.setUint32(0,0x06054b50,true);v.setUint16(8,n,true);v.setUint16(10,n,true);v.setUint32(12,size,true);v.setUint32(16,offset,true);
 const result=new Uint8Array(offset+size+22);let pos=0;for(const bytes of [...parts,...central,end.bytes]){result.set(bytes,pos);pos+=bytes.length;}return result;
}

let hpFrom='',hpTo='',hpAircraft='all',hpService='all',hpPerson='all',hpPilot='all';
function reportPersonKey(e){return e.personId?'id:'+String(e.personKind||'')+':'+e.personId:'name:'+norm(e.personName);}
function reportPeopleOptions(entries){
 const people=new Map(),pilots=new Map();
 entries.filter(e=>!e.voidedAt&&!e.deletedAt).forEach(e=>{if(e.personName)people.set(reportPersonKey(e),e.personName);if(e.pilot)pilots.set(norm(e.pilot),e.pilot);});
 const names=[...people.values()].map(norm);
 return {people:[...people].map(([key,label])=>({key,label:names.filter(n=>n===norm(label)).length>1?label+' · '+key.slice(-8):label})).sort((a,b)=>a.label.localeCompare(b.label,'es')),pilots:[...pilots].map(([key,label])=>({key,label})).sort((a,b)=>a.label.localeCompare(b.label,'es'))};
}
function personalReport(data=previewData,from=hpFrom,to=hpTo,aircraft=hpAircraft,service=hpService,person=hpPerson,pilot=hpPilot){
 return arr(registry(data).entries).filter(e=>!e.voidedAt&&!e.deletedAt&&(!from||e.date>=from)&&(!to||e.date<=to)&&(aircraft==='all'||e.aircraft===aircraft)&&(service==='all'||(e.operationType==='charter'?'charter':'instruction')===service)&&(person==='all'||reportPersonKey(e)===person)&&(pilot==='all'||norm(e.pilot)===pilot)).sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.createdAt||'').localeCompare(String(b.createdAt||''))||String(a.book).localeCompare(String(b.book),'es',{numeric:true}));
}
function renderPersonalReport(){
 const anchor=document.getElementById('registro-transport-report');if(!anchor)return;
 let target=document.getElementById('registro-personal-report');
 if(!target){target=document.createElement('section');target.id='registro-personal-report';target.className='card';target.style.cssText='margin-top:18px;padding:18px';anchor.insertAdjacentElement('afterend',target);}
 if(!hpFrom)hpFrom=panamaISO().slice(0,7)+'-01';if(!hpTo)hpTo=panamaISO();
 const aircrafts=[...new Set([...fleet.map(a=>a.reg),'RPA','Simulador',...arr(registry().entries).map(e=>e.aircraft).filter(Boolean)])];
 const choices=reportPeopleOptions(arr(registry().entries));
 const entries=personalReport(),hours=entries.reduce((n,e)=>n+Number(e.hours100||0),0);
 target.innerHTML='<div class="school-row"><h3>Estadísticas Helicópteros Personales</h3><button type="button" class="save-btn" data-hp-download'+(!entries.length?' disabled':'')+'>Descargar Excel</button></div><form data-hp-filters class="school-row"><label>Desde<input name="from" value="'+esc(fechaVista(hpFrom))+'" placeholder="DD/MM/AAAA" required></label><label>Hasta<input name="to" value="'+esc(fechaVista(hpTo))+'" placeholder="DD/MM/AAAA" required></label><label>Tipo de servicio<select name="service"><option value="all"'+(hpService==='all'?' selected':'')+'>Todos</option><option value="instruction"'+(hpService==='instruction'?' selected':'')+'>Adiestramiento</option><option value="charter"'+(hpService==='charter'?' selected':'')+'>Chárter</option></select></label><label>Aeronave<select name="aircraft"><option value="all">Todas</option>'+aircrafts.map(a=>'<option value="'+esc(a)+'"'+(hpAircraft===a?' selected':'')+'>'+esc(equipmentName(a))+'</option>').join('')+'</select></label><label>Estudiante / Cliente<select name="person"><option value="all">Todos</option>'+choices.people.map(p=>'<option value="'+esc(p.key)+'"'+(hpPerson===p.key?' selected':'')+'>'+esc(p.label)+'</option>').join('')+'</select></label><label>Piloto<select name="pilot"><option value="all">Todos</option>'+choices.pilots.map(p=>'<option value="'+esc(p.key)+'"'+(hpPilot===p.key?' selected':'')+'>'+esc(p.label)+'</option>').join('')+'</select></label><button type="submit" class="record-btn">Aplicar filtros</button><p data-hp-error class="record-error" role="alert"></p></form><p class="school-muted">Una fila por bitácora guardada. '+entries.length+' registros · Tiempo total: '+flightHours(hours)+' h.</p><div style="overflow-x:auto"><table class="aac-table"><thead><tr>'+['Fecha','Número de bitácora','Aeronave','Instructor','Estudiante / Cliente','Tiempo de vuelo','Observaciones'].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+entries.map(e=>'<tr><td>'+esc(fechaVista(e.date))+'</td><td>'+esc(e.book)+'</td><td>'+esc(equipmentName(e.aircraft))+'</td><td>'+esc(e.pilot||'')+'</td><td>'+esc(e.personName||'')+'</td><td>'+flightHours(e.hours100)+'</td><td style="min-width:220px;white-space:pre-wrap;overflow-wrap:anywhere">'+esc(e.observation||'')+'</td></tr>').join('')+'</tbody><tfoot><tr><th colspan="5">TOTAL</th><td>'+flightHours(hours)+'</td><td></td></tr></tfoot></table></div>'+(!entries.length?'<p class="school-muted">Sin registros con los filtros seleccionados.</p>':'');
 target.querySelector('[data-hp-filters]').onsubmit=e=>{
  e.preventDefault();const form=e.currentTarget,from=isoFecha(form.elements.from.value),to=isoFecha(form.elements.to.value);
  if(!Number.isFinite(dayNumber(from))||!Number.isFinite(dayNumber(to))||from>to){target.querySelector('[data-hp-error]').textContent='Revisa las fechas: Desde debe ser anterior o igual a Hasta.';return;}
  hpFrom=from;hpTo=to;hpAircraft=form.elements.aircraft.value;hpService=form.elements.service.value;hpPerson=form.elements.person.value;hpPilot=form.elements.pilot.value;renderPersonalReport();
 };
 target.querySelector('[data-hp-download]').onclick=()=>{
  const blob=new Blob([personalWorkbook(personalReport(),hpFrom,hpTo,hpAircraft,hpService)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='Estadisticas_Helicopteros_Personales_'+hpFrom+'_a_'+hpTo+'.xlsx';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
 };
}
function personalWorkbook(entries,from,to,aircraft,service){return aacWorkbook([],from,to,service,{entries,aircraft});}

window.Registro={installDraft:installRegistroDraft,renderReport,edit,deleteEntry,hasDraft:()=>dirty||pending,refresh:()=>{if(!dirty)render();else refreshLists();},math:{reportPersonKey,reportPeopleOptions,personalReport,personalWorkbook,aacReport,aacWorkbook,airportCode,transportReport,prepareRegistration,prepareCorrection,number100,resolvePerson,suggestedHours,assignedCourse,nextBook,prepareDeletion,reverseAircraftRecord,deletionNeedsKey}};
const previousDraft=window.hasDraftChanges;window.hasDraftChanges=()=>!!previousDraft?.()||dirty||pending;
render();renderReport();window.REGISTRO_READY=true;
})();













