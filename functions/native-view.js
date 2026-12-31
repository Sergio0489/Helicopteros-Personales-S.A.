'use strict';
const {visiblePages}=require('./access');
const {permissions,aircraftAllowed}=require('./boxes');
const list=v=>Array.isArray(v)?v:[];
const copy=v=>JSON.parse(JSON.stringify(v));
const pick=(v,keys)=>Object.fromEntries(keys.split(' ').filter(k=>v?.[k]!==undefined).map(k=>[k,copy(v[k])]));
// Only domain fields enter the view. Accounts, user profiles, roles and backups never do.
function nativeView(data,account,policy,page){
 if(!visiblePages(policy).some(p=>p.id===page))throw Error('No tienes permiso para consultar esta página.');
 data=require('./company').project(data);
 const areas=policy[page].areas,has=a=>areas[a]===true,s=data.school||{};
 const currentPilotId=page==='bitacora'&&account.role==='Piloto'&&account.syncStatus==='matched'&&account.recordKind==='pilot'?String(account.recordId):'';
 const out={fleet:{},pilotos:[],itinerarios:[],undoFleet:{},school:{version:1,students:[],rates:{},intakes:[],registry:{clients:[],entries:[]}}};
 const students=list(s.students).filter(p=>account.role!=='Estudiante'||(account.syncStatus==='matched'&&account.recordKind==='student'&&p.id===account.recordId));
 const clients=list(s.registry?.clients).filter(p=>account.role!=='Estudiante'||(account.syncStatus==='matched'&&account.recordKind==='client'&&p.id===account.recordId));
 const ids=new Set([...students.map(p=>'student:'+p.id),...clients.map(p=>'client:'+p.id)]);
 const entries=list(s.registry?.entries).filter(e=>account.role!=='Estudiante'||ids.has(e.personKind+':'+e.personId));
 const personKeys='directoryKind peso estatura medicalClass medicalExpiry obtainedCredentials id name identity birthDate nationality address previousSchool phone residentialPhone email fatherName motherName emergencyName emergencyPhone referredBy enrolledDate createdAt stage funding interests notes observation observations withdrawalReason completedDate completedCourses';
 const moneyKeys='expenses extraPayments registryFlights deletedCourses';
 const courseKeys='id type status state startDate endDate licenseDate licenseNumber createdAt';
 const entryKeys='id date aircraft book bookStatus noLogbook pilot pilotId copilot copilotId personName personId personKind mechanicId mechanicName maintenanceType maintenanceOther maintenanceFuelDate maintenanceFuelCostCents fuelTypeId fuelPriceCents fuelGallonsPerHour100 fuelHourlyCostCents routePassengers origin destinations equipmentKind operationType serviceType observation paxOut paxBack hours100 tacPrevious100 tacCurrent100 aircraftHours100 tacLeftPrevious100 tacLeftCurrent100 tacLeftHours100 tacRightPrevious100 tacRightCurrent100 tacRightHours100 hobbsPrevious100 hobbsCurrent100 hobbsHours100 hobbsMeasuredHours100 hobbsAccountingSource voidedAt deletedAt createdAt';
 if(page==='aeronaves'){
  const groups={
   'Información y estatus':'status serial year voltaje estatus_nota horas_desde_revision horas_hasta_revision',
   'Motores y hélices':'motor_fabricante motor_modelo motor_serie motor_fabricante_izq motor_modelo_izq motor_serie_izq motor_fabricante_der motor_modelo_der motor_serie_der helice_fabricante helice_modelo helice_serie helice_fabricante_izq helice_modelo_izq helice_serie_izq helice_fabricante_der helice_modelo_der helice_serie_der component_schema_v2',
   'Horas e inspecciones':'tac_anterior tac_actual tac_izq_anterior tac_izq_actual tac_der_anterior tac_der_actual hobbs_anterior hobbs_actual horas_diarias horas_acum_50 horas_acum_100 horas_totales horas_limite fecha_50 fecha_100 ciclos_totales ciclos_limite limite_motor limite_helice fecha_motor fecha_helices helice1_ciclos helice2_ciclos helice1_limite helice2_limite fecha_helice1 fecha_helice2 bitacora_horas bitacora_vencimientos bitacora_tac bitacora_tacometros bitacora_reinicios_inspeccion proxima_inspeccion bitacora_inspecciones tacometros inspecciones tac_log inspection_log ultimo_venc_hv ultimo_venc_fecha',
   'Mantenimiento y taller':'mantenimiento',
   'Documentos y emergencia':'emerg_salvavidas emerg_extintor emerg_flares emerg_botiquin emerg_salvavidas_fechas emerg_extintor_fechas emerg_flares_fechas emerg_botiquin_fechas documentos salvavidas extintores flares botiquin salvavidas_fechas extintores_fechas flares_fechas botiquin_fechas',
   'Pedidos':'pedidos bitacora_pedidos seguimiento_pedidos'
  };
  for(const [id,ac]of Object.entries(data.fleet||{})){out.fleet[id]={component_schema_v2:true};for(const [area,keys]of Object.entries(groups))if(has(area))Object.assign(out.fleet[id],pick(ac,keys));}
  if(has('Tarifas'))out.school.rates=copy(s.rates||{});
 }
 if(page==='pilotos'&&account.role!=='Estudiante')out.pilotos=list(data.pilotos).filter(p=>account.role!=='Piloto'||account.syncStatus==='matched'&&account.recordKind==='pilot'&&p.id===account.recordId).map(p=>({...pick(p,'id nombre'),...(has('Datos personales')||has('Expedientes')?pick(p,'email telefono celular'):{}),...(has('Expedientes')?pick(p,'identity birthDate nationality address emergencyName emergencyPhone notes peso estatura fechaInicioHP'):{}),...(has('Licencias y habilitaciones')?pick(p,'licencia numeroLicencia tipo habilitaciones licenseTypes instructorRatings instructorExpiry rpaInstructor rpaInstructorExpiry'):{}),...(has('Vencimientos y documentos')?pick(p,'medico medicoClase charter escuela verificaciones'): {})}));
 if(['horario','itinerario'].includes(page)&&account.role!=='Estudiante'){
  const route=page==='itinerario'?(has('Calendario')||has('Programación de vuelos')):has('Vuelos y rutas');
  const crew=page==='itinerario'?route:has('Tripulación y pasajeros');
  out.itinerarios=list(data.itinerarios).map(f=>({...pick(f,'id fecha aeronave'),...(route?pick(f,'destino origen hora horaInicio horaFin tipo observaciones'):{}),...(crew?pick(f,'piloto estudiante cliente pasajeros'): {})}));
 }
 if(page==='estudiantes'||page==='saldos'){
  const personal=page==='estudiantes'&&has('Datos personales'),finance=page==='saldos'||has('Estado de cuenta y abonos'),courses=page==='estudiantes'&&has('Cursos y licencias'),hours=page==='estudiantes'&&has('Horas registradas');
  if(page==='saldos')out.school.balanceAlertDismissals=Object.fromEntries(Object.entries(s.balanceAlertDismissals||{}).filter(([key])=>ids.has(key)));
  const project=p=>{
   const q=pick(p,personal?personKeys:finance?'id name identity directoryKind':'id name stage phone directoryKind');q.courses=[];
   if(p.pilotId!=null)q.pilotId=String(p.pilotId);
   if(finance)Object.assign(q,pick(p,moneyKeys));
   if(hours&&!finance)q.registryFlights=list(p.registryFlights).map(f=>pick(f,'id date aircraft equipment hours100 kind fee note voidedAt'));
   if(finance||courses||hours)q.courses=list(p.courses).map(c=>({...pick(c,courseKeys),payments:finance?copy(list(c.payments)):[],flights:finance?copy(list(c.flights)):hours?list(c.flights).map(f=>pick(f,'id date aircraft equipment hours100 kind fee note voidedAt')):[],...(finance?pick(c,'budgets tutoriaEnabled'): {})}));
   if(has('Documentos'))q.documents=copy(list(p.documents));return q;
  };
  if(page==='estudiantes'||has('Estudiantes'))out.school.students=students.map(project);
  if(page==='estudiantes'||has('Clientes'))out.school.registry.clients=clients.map(project);
  if(page==='estudiantes'&&account.role!=='Estudiante')out.pilotos=list(data.pilotos).map(p=>pick(p,'id nombre'));
  if(page==='estudiantes'&&permissions(policy,'estudiantes','clients').view&&account.role!=='Estudiante'){
   const normalizedEmail=value=>String(value||'').trim().toLowerCase(),normalizedIdentity=value=>String(value||'').normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]/gu,'');
   out.school.registry.clients=clients.map(client=>{
    const row=project(client);if(row.pilotId)return row;
    const matches=list(data.pilotos).filter(pilot=>normalizedEmail(pilot.email)&&normalizedEmail(pilot.email)===normalizedEmail(client.email)||normalizedIdentity(pilot.identity)&&normalizedIdentity(pilot.identity)===normalizedIdentity(client.identity));
    if(matches.length===1)row.pilotId=String(matches[0].id||'');return row;
   });
  }
  if(finance)out.school.registry.entries=entries.map(e=>pick(e,entryKeys+' costCents rateCents charge'));
  if(page==='estudiantes'&&has('Tarifas de aeronaves')){
   out.school.fuelPrices=copy(list(s.fuelPrices));
   out.school.rates=Object.fromEntries(Object.entries(s.rates||{}).map(([registration,record])=>[registration,{
    ...(record?.cents!==undefined?{cents:record.cents}:{}),
    ...(record?.serviceRatesCents?{serviceRatesCents:copy(record.serviceRatesCents)}:{}),
    ...(Array.isArray(record?.rateChanges)?{rateChanges:copy(record.rateChanges)}:{}),
    ...(Array.isArray(record?.supersededRateChangeIds)?{supersededRateChangeIds:copy(record.supersededRateChangeIds)}:{}),
    ...(record?.accounting?{accounting:{
     fixedExpenses:copy(list(record.accounting.fixedExpenses)),monthlyExpenses:copy(list(record.accounting.monthlyExpenses)),
     payments:copy(list(record.accounting.payments)),maintenanceExpenses:copy(list(record.accounting.maintenanceExpenses)),...(record.accounting.fuelProfile?{fuelProfile:copy(record.accounting.fuelProfile)}:{})
    }}:{})
   }]));
   const aircraftKeys=new Set(Object.keys(data.fleet||{}).map(key=>key.replace(/[^a-z0-9]/gi,'').toUpperCase()));
   const movements=list(data.inventory?.movements).filter(row=>row?.type==='issue'&&aircraftKeys.has(String(row.aircraft||'').replace(/[^a-z0-9]/gi,'').toUpperCase()));
   const itemIds=new Set(movements.map(row=>String(row.itemId||'')));
   out.inventory={
    movements:movements.map(row=>pick(row,'id type aircraft issuedAt occurredAt description itemId costCents')),
    items:list(data.inventory?.items).filter(item=>itemIds.has(String(item.id||''))).map(item=>pick(item,'id code description'))
   };
  }
 }
 if(page==='estadisticas'&&has('Estadísticas generales')){for(const [id,ac]of Object.entries(data.fleet||{}))out.fleet[id]=pick(ac,'bitacora_horas');}
 if(page==='horario'){
  const operationalFields='status estatus_label horas_acum_50 horas_acum_100 proxima_inspeccion ciclos_totales limite_motor ciclos_limite limite_helice helice1_ciclos helice1_limite helice2_ciclos helice2_limite emerg_salvavidas emerg_salvavidas_fechas emerg_extintor emerg_extintor_fechas emerg_flares emerg_flares_fechas emerg_botiquin emerg_botiquin_fechas';
  const records=value=>Array.isArray(value)?value:value&&typeof value==='object'?Object.keys(value).sort().map(key=>value[key]):[];
  for(const [id,aircraft]of Object.entries(data.fleet||{}))if(aircraftAllowed(policy,id.replace(/_/g,'-')))out.fleet[id]={...pick(aircraft,operationalFields),documentos:records(aircraft.documentos).map(doc=>pick(doc,'nombre vence'))};
 }
 if(page==='inventario')for(const id of Object.keys(data.fleet||{}))out.fleet[id]={};
 if(page==='honorarios')out.school.honorarios={};
 if(page==='bitacora'||page==='estadisticas'){
  if(page==='bitacora'){
   const formContext=permissions(policy,'bitacora','form').view;
   out.school.students=students.map(p=>({...pick(p,'id name'),...(formContext?{courses:list(p.courses).map(course=>pick(course,'id type status state licenseDate'))}:{})}));
   out.school.registry.clients=clients.map(p=>pick(p,'id name'));
   if(permissions(policy,'bitacora','form').view){
    const pilots=list(data.pilotos).filter(p=>account.role!=='Piloto'||String(p?.id||'')===currentPilotId);
    out.pilotos=pilots.map(p=>pick(p,'id nombre'));
   }
   // TAC and aircraft rates are minimal context required by Bitácora itself.
   // A visible Bitácora page can use them without access to the Aeronaves page.
   const context=require('./pilot-flight-access').aircraftContext(data);
   out.fleet=context.fleet;
   out.school.rates=context.rates;
   out.school.fuelPrices=context.fuelPrices;
  }
  const history=page==='estadisticas'||has('Historial de registros');
  const formContext=page==='bitacora'&&permissions(policy,'bitacora','form').view;
  const contextKeys='id date aircraft book bookStatus noLogbook pilot pilotId mechanicId mechanicName maintenanceType maintenanceOther maintenanceFuelDate maintenanceFuelCostCents fuelGallons100 fuelStatus routePassengers tacCurrent100 tacLeftCurrent100 tacRightCurrent100 hobbsCurrent100';
  const ownsPilotFlight=page==='bitacora'&&account.role==='Piloto'?require('./pilot-flight-access').owns:null;
  out.school.registry.entries=entries.map(e=>({...pick(e,history?entryKeys:formContext?contextKeys:'id date aircraft book voidedAt'),...(page==='bitacora'&&(formContext||has('Historial de registros'))?pick(e,'fuelGallons100 fuelStatus'):{}),...(page==='estadisticas'&&has('Estadísticas generales')?pick(e,'fuelGallons100 fuelStatus'):{}),...(ownsPilotFlight?{pilotCanEdit:ownsPilotFlight(e,data,account)}:{}),...(page==='bitacora'&&has('Tacómetros y horas')?pick(e,'tacPrevious100 tacCurrent100 aircraftHours100 tacLeftPrevious100 tacLeftCurrent100 tacLeftHours100 tacRightPrevious100 tacRightCurrent100 tacRightHours100 hobbsPrevious100 hobbsCurrent100 hobbsHours100 hours100'):{}),...(page==='bitacora'&&has('Cargos por servicios')?pick(e,'personName rateCents costCents charge'): {})}));
 }
 if(page==='pagos'){
  const receipts=list(s.paymentReceipts).filter(r=>account.role!=='Estudiante'||ids.has(r.personKey));
  out.school.paymentReceipts=receipts.map(r=>({...pick(r,'id personKey date number'),...(has('Abonos y recibos')?pick(r,'personName identity totalCents method bank reference receivedBy source voidedAt'):{}),...(has('Movimientos de pago')?pick(r,'lines'):{}),...(has('Comprobantes de transferencia')?pick(r,'attachment'): {})}));
  out.school.students=students.map(p=>({...pick(p,'id name'),courses:has('Movimientos de pago')?list(p.courses).map(c=>({...pick(c,'id type'),payments:copy(list(c.payments)),flights:[]})):[],...(has('Movimientos de pago')?pick(p,'extraPayments'): {})}));out.school.registry.clients=clients.map(p=>pick(p,has('Movimientos de pago')?'id name extraPayments':'id name'));
 }
 if(page==='charter'){out.school.charter={};if(has('Información de la empresa')&&s.charter?.information)out.school.charter.information=copy(s.charter.information);if(has('Documentos y vencimientos')){out.school.charter.certificates=copy(s.charter?.certificates||{});out.school.charter.information ||= {};const info=require('./company').value(s);out.school.charter.information.certificates=info.certificates;out.school.charter.information.certificatesEmpty=info.certificatesEmpty||false;}if(has('Personal de la empresa')){const personnel=list(s.personnel);out.school.personnel=account.role==='Administrativo'?personnel.filter(p=>account.syncStatus==='matched'&&account.recordKind==='personnel'&&p.id===account.recordId&&p.authUid===account.uid):copy(personnel);}}
 if(page==='escuela'){if(has('Información y documentos')&&s.information)out.school.information=copy(s.information);if(has('Información y documentos'))out.school.certificates=copy(s.certificates||{});if(has('Cursos y fechas'))out.school.intakes=copy(list(s.intakes));if(has('Tarifas de servicios'))out.school.courseRates=copy(s.courseRates||{});}

 if(page==='pendientes'){
  if(has('Alertas de HP CHARTER')){const c=s.charter||{},info=require('./company').value(s);out.school.charter={certificates:copy(c.certificates||{}),information:{certificates:info.certificates,certificatesEmpty:info.certificatesEmpty||false}};}
  if(has('Alertas de escuela')){out.school.certificates=copy(s.certificates||{});if(s.information)out.school.information={certificates:copy(s.information.certificates||[]),certificatesEmpty:s.information.certificatesEmpty||false};}
  if(has('Alertas de aeronaves')){
   const records=v=>Array.isArray(v)?v:v&&typeof v==='object'?Object.keys(v).sort().map(k=>v[k]):[];
   const hourFields='ciclos_totales ciclos_limite limite_motor limite_helice helice1_ciclos helice2_ciclos helice1_limite helice2_limite proxima_inspeccion horas_acum_50 horas_acum_100 horas_totales horas_limite';
   for(const [id,ac]of Object.entries(data.fleet||{})){
    const aircraft={component_schema_v2:true,...pick(ac,hourFields)};
    aircraft.documentos=records(ac.documentos).map(doc=>pick(doc,'nombre vence'));
    for(const kind of ['salvavidas','extintor','flares','botiquin'])
     Object.assign(aircraft,pick(ac,'emerg_'+kind+' emerg_'+kind+'_fechas'));
    aircraft.mantenimiento=records(ac.mantenimiento).filter(m=>m.nombre&&!m.resuelto).map(m=>({
     ...pick(m,'nombre createdAt fecha resuelto'),piezas:list(m.piezas).filter(p=>p.estado==='pedida'&&p.nombre).map(p=>pick(p,'nombre estado fecha_pedido proveedor'))
    }));
    out.fleet[id]=aircraft;
   }
  }
  if(has('Alertas de pilotos')&&account.role!=='Estudiante')
   out.pilotos=list(data.pilotos).filter(p=>account.role!=='Piloto'||account.syncStatus==='matched'&&account.recordKind==='pilot'&&p.id===account.recordId).map(p=>({...pick(p,'nombre licencia instructorExpiry rpaInstructorExpiry medico charter escuela'),verificaciones:list(p.verificaciones).map(v=>pick(v,'nombre fecha'))}));
 }

 return {data:out,areas,currentPilotId,schoolCertificates:true,notice:page==='pendientes'&&!has('Alertas de aeronaves')&&(!has('Alertas de pilotos')||account.role==='Estudiante')&&!has('Alertas de escuela')&&!has('Alertas de HP CHARTER')?'No hay una fuente de alertas disponible para las categorías autorizadas en este cargo.':null};
}
module.exports={nativeView};



