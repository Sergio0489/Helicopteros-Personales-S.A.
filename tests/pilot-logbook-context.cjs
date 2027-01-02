'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {catalog}=require('../functions/boxes');
const {boxView}=require('../functions/box-view');
const {nativeView}=require('../functions/native-view');
const {applyChanges}=require('../functions/box-write');
const {applyPilotRates,aircraftContext,flightContext,validateFlightHourLimits}=require('../functions/pilot-flight-access');
const aircraftAccounting=require('../functions/aircraft-accounting');

function policyFor(formOnly=true){
 const policy={};
 for(const [page,boxes]of Object.entries(catalog))policy[page]={actions:{view:false,edit:false},boxes:Object.fromEntries(boxes.map(box=>[box.id,{view:false,edit:false}]))};
 policy.bitacora={actions:{view:true,edit:true},boxes:{form:{view:true,edit:true},history:{view:!formOnly,edit:!formOnly},clients:{view:false,edit:false}}};
 return policy;
}
function managerLogbookPolicy(){
 const policy=policyFor(true);
 policy.aeronaves={actions:{view:true,edit:true},boxes:{flight:{view:true,edit:true},inspection:{view:true,edit:true},venc:{view:true,edit:true},tac:{view:true,edit:true},'hours-history':{view:true,edit:true}}};
 policy.estudiantes={actions:{view:true,edit:true},boxes:{hours:{view:true,edit:true}}};
 return policy;
}
const account={role:'Piloto',recordKind:'pilot',recordId:'pilot-daniel',recordName:'Daniel Prueba',syncStatus:'matched',uid:'uid-daniel'};
const otherAccount={...account,recordId:'pilot-otro',recordName:'Otro Piloto',uid:'uid-otro'};
const managerAccount={role:'Gerente',recordKind:'pilot',recordId:'pilot-daniel',recordName:'Daniel Prueba',uid:'uid-gerente-ficticio'};
const flight=(id,pilotId,pilot,extra={})=>({id,date:'2026-12-18',aircraft:'HP-1579',book:id,bookStatus:'flown',fuelGallons100:0,fuelStatus:'no-refuel',pilotId,pilot,personName:'Estudiante Ficticio',personId:'student-fake',personKind:'student',operationType:'instruction',hours100:100,rateCents:10000,costCents:10000,charge:true,origin:'MPMG',destinations:['MPCL'],...extra});
function data(entries=[]){
 return {fleet:{HP_1579:{serial:'SERIAL-FICTICIO',tac_anterior:'1234.56',tac_actual:'1239.56',horas_diarias:'',fecha_diaria:'',horas_acum_50:'10.00',horas_acum_100:'10.00',horas_totales:'10.00',horas_limite:'10.00',ciclos_totales:'20.00',ciclos_limite:'20.00',motor_modelo_der:'',helice1_ciclos:'',helice2_ciclos:'',helice1_limite:'',helice2_limite:'',limite_motor:'',limite_helice:'',fecha_motor:'',fecha_helices:'',fecha_helice1:'',fecha_helice2:'',ultimo_venc_hv:'',ultimo_venc_fecha:'',ultimo_venc_registry_id:'',status:'operativo',maintenanceNote:'No exponer',bitacora_horas:[],bitacora_tac:[],bitacora_vencimientos:[]}},pilotos:[{id:'pilot-daniel',nombre:'Daniel Prueba',email:'ficticio@example.test'},{id:'pilot-otro',nombre:'Otro Piloto',email:'otro@example.test'}],itinerarios:[],school:{version:1,rates:{'HP1579':{cents:25000},ServicioPrivado:{cents:99999}},students:[{id:'student-fake',name:'Estudiante Ficticio',identity:'DOC-SECRETO',courses:[],registryFlights:[]}],intakes:[],registry:{clients:[],entries}}};
}
function newFlightRequest(root,accountOverride=account,policy=policyFor(true)){
 const before=boxView(root,accountOverride,policy,'bitacora').data,after=structuredClone(before),id='synthetic-flight-001',date='2026-12-18',now='18/12/2026 10:00 a. m.';
 after.school.registry||={};after.school.registry.entries||=[];
 const entry=flight(id,accountOverride.recordId,accountOverride.recordName,{aircraftBefore:{tac_anterior:'1234.56',horas_acum_50:'10.00',horas_acum_100:'10.00',ciclos_totales:'20.00',ciclos_limite:'20.00'},tacPrevious100:123456,tacCurrent100:123556,aircraftHours100:100,hours100:150,rateCents:1,costCents:2,createdAt:'2026-12-18T15:00:00.000Z'});
 after.school.registry.entries.push(entry);
 after.fleet.HP_1579={...after.fleet.HP_1579,tac_anterior:'1235.56',horas_diarias:'',fecha_diaria:now,horas_acum_50:'11.00',horas_acum_100:'11.00',horas_totales:'11.00',horas_limite:'11.00',ciclos_totales:'21.00',ciclos_limite:'21.00',ultimo_venc_hv:'1.00',ultimo_venc_fecha:now,ultimo_venc_registry_id:id,fecha_motor:now,fecha_helices:now,bitacora_horas:[{registryId:id,tac_id:'registro-'+id,fecha:'18/12/2026',hora:'10:00 a. m.',hv:'1.00',acum:'11.00'}],bitacora_tac:[{id:'registro-'+id,registryId:id,hour_index:0,fecha:'18/12/2026',hora:'10:00 a. m.',anterior:'1234.56',actual:'1235.56',hv:'1.00',modificaciones:[]}],bitacora_vencimientos:[{registryId:id,fecha:'18/12/2026',hora:'10:00 a. m.',componentes:[{key:'motor',total:21,ingresadas:1},{key:'helices',total:21,ingresadas:1}]}]};
 const linked={id:'linked-flight-001',registryId:id,observation:'Vuelo ficticio',operationType:'instruction',book:id,pilot:accountOverride.recordName,pilotId:accountOverride.recordId,origin:'MPMG',destinations:['MPCL'],fee:'vuelo',date,aircraft:'HP-1579',equipmentKind:'vuelo',hours100:150,timeOnGround100:0,rateCents:1,costCents:2,instructor:accountOverride.recordName,note:'Bitácora ficticia',createdAt:'2026-12-18T15:00:00.000Z'};
 after.school.students[0].registryFlights=[linked];after.school.registry.destinations=['MPMG','MPCL'];
 return {before,after,id};
}

test('el rechazo de campos identifica rutas sintéticas sin imprimir sus valores',()=>{
 const root=data(),request=newFlightRequest(root),entry=request.after.school.registry.entries.at(-1);
 entry.campoFicticio='NO DEBE MOSTRAR ESTE VALOR';
 assert.throws(()=>flightContext(request.before,request.after,root,account),error=>/entry\.campoFicticio/.test(error.message)&&!error.message.includes('NO DEBE MOSTRAR ESTE VALOR'));
 const nested=newFlightRequest(root);nested.after.school.registry.entries.at(-1).aircraftBefore.campoFicticio='VALOR PRIVADO FICTICIO';
 assert.throws(()=>flightContext(nested.before,nested.after,root,account),error=>/entry\.aircraftBefore\.campoFicticio/.test(error.message)&&!error.message.includes('VALOR PRIVADO FICTICIO'));
});
test('la Bitácora recibe TAC y tarifa mínimos sin abrir Aeronaves ni exponer otros datos',()=>{
 const source=data([flight('own','pilot-daniel','Daniel Prueba')]),policy=policyFor(false),view=boxView(source,account,policy,'bitacora'),projected=nativeView(source,account,require('../functions/boxes').normalize(policy),'bitacora');
 assert.equal(view.data.fleet.HP_1579.tac_anterior,'1234.56');assert.equal(view.data.school.rates['HP-1579'].cents,25000);
 assert.equal(view.data.fleet.HP_1579.serial,undefined);assert.equal(view.data.fleet.HP_1579.status,undefined);assert.equal(view.data.school.rates.ServicioPrivado,undefined);
 assert.equal(view.currentPilotId,'pilot-daniel');assert.deepEqual(projected.data.pilotos,[{id:'pilot-daniel',nombre:'Daniel Prueba'}]);
 assert.equal(policy.aeronaves.actions.view,false);
});

test('el contexto nativo de Bitácora incluye solo el perfil mínimo para calcular combustible',()=>{
 const source=data();source.school.rates={'HP-1579':{serviceRatesCents:{instruction:25000},accounting:{fuelProfile:{fuelTypeId:'jet-fuel',gallonsPerHour100:100,hiddenAccountingField:'NO PROYECTAR'}}}};
 source.school.fuelPrices=[{id:'jet-fuel',name:'Jet Fuel',rateChanges:[{id:'fuel-current-fake',fuelTypeId:'jet-fuel',amountCents:347,effectiveAt:'2026-12-01T00:00:00.000Z',createdAt:'2026-11-30T00:00:00.000Z'}],supersededRateChangeIds:[]}];
 const projected=nativeView(source,account,require('../functions/boxes').normalize(policyFor(true)),'bitacora').data,rate=projected.school.rates['HP-1579'];
 assert.deepEqual(rate.accounting,{fuelProfile:{fuelTypeId:'jet-fuel',gallonsPerHour100:100}});
 assert.equal(aircraftAccounting.fuelHourlyCostCents(projected,'HP-1579','2026-12-20T17:00:00.000Z'),347,'el formulario puede calcular el gasto horario con la tarifa efectiva');
 const after=structuredClone(projected);after.school.registry.entries.push(flight('fuel-flight-fake',account.recordId,account.recordName,{fuelTypeId:'jet-fuel',fuelPriceCents:347,fuelGallonsPerHour100:100,fuelHourlyCostCents:347}));
 assert.doesNotThrow(()=>applyPilotRates(source,after,account),'el servidor acepta el cálculo que la vista autorizada pudo preparar');
 assert.equal(after.school.registry.entries[0].fuelHourlyCostCents,347);
});

test('el servidor limita nuevas horas de vuelo, TAC y Hobbs a 10.0 y permite conservar legados intactos',()=>{
 const legacy=data([flight('legacy-over-limit','pilot-daniel','Daniel Prueba',{hours100:150,aircraftHours100:90140,tacPrevious100:560372,tacCurrent100:650511})]);
 assert.doesNotThrow(()=>validateFlightHourLimits(legacy,structuredClone(legacy)),'un registro histórico sin cambios no bloquea operaciones');
 const added=structuredClone(legacy);added.school.registry.entries.push(flight('new-over-limit','pilot-daniel','Daniel Prueba',{hours100:1001,aircraftHours100:100,tacPrevious100:560372,tacCurrent100:560472}));
 assert.throws(()=>validateFlightHourLimits(legacy,added),/10\.0 horas/i);
 const changed=structuredClone(legacy);Object.assign(changed.school.registry.entries[0],{aircraftHours100:140,tacCurrent100:560511});
 assert.doesNotThrow(()=>validateFlightHourLimits(legacy,changed),'la corrección auditada del TAC histórico queda permitida');
 const dualBefore=data([flight('dual-fake','pilot-daniel','Daniel Prueba',{aircraft:'HP-880BL',hours100:150,aircraftHours100:90140,tacLeftPrevious100:560372,tacLeftCurrent100:650511,tacLeftHours100:90139,tacRightPrevious100:561271,tacRightCurrent100:651411,tacRightHours100:90140,hobbsPrevious100:189601,hobbsCurrent100:279741,hobbsHours100:90140})]);
 dualBefore.fleet.HP_880BL={bitacora_tac:[{id:'registro-dual-fake',registryId:'dual-fake',hv:'901.40',tacLeftPrevious100:560372,tacLeftCurrent100:650511,tacLeftHours100:90139,tacRightPrevious100:561271,tacRightCurrent100:651411,tacRightHours100:90140,hobbsPrevious100:189601,hobbsCurrent100:279741,hobbsHours100:90140}],bitacora_horas:[{registryId:'dual-fake',hv:'901.40'}]};
 const dualAfter=structuredClone(dualBefore),dual=dualAfter.school.registry.entries[0];Object.assign(dual,{aircraftHours100:140,tacLeftCurrent100:560511,tacLeftHours100:139,tacRightCurrent100:561411,tacRightHours100:140,hobbsCurrent100:189741,hobbsHours100:140});
 dualAfter.fleet.HP_880BL.bitacora_tac[0]= {...dualAfter.fleet.HP_880BL.bitacora_tac[0],hv:'1.40',tacLeftCurrent100:560511,tacLeftHours100:139,tacRightCurrent100:561411,tacRightHours100:140,hobbsCurrent100:189741,hobbsHours100:140};dualAfter.fleet.HP_880BL.bitacora_horas[0].hv='1.40';
 assert.doesNotThrow(()=>validateFlightHourLimits(dualBefore,dualAfter));
 const bad=structuredClone(dualAfter);bad.fleet.HP_880BL.bitacora_tac[0].hobbsCurrent100=190742;bad.fleet.HP_880BL.bitacora_tac[0].hobbsHours100=1001;
 assert.throws(()=>validateFlightHourLimits(dualAfter,bad),/10\.0 horas/i);
 const engineLegacyBefore=data([flight('engine-legacy','pilot-daniel','Daniel Prueba',{aircraft:'HP-880BL',hours100:150,aircraftHours100:250,tacLeftPrevious100:50000,tacLeftCurrent100:50125,tacLeftHours100:125,tacRightPrevious100:80000,tacRightCurrent100:80250,tacRightHours100:250,hobbsPrevious100:100000,hobbsCurrent100:100275,hobbsHours100:250})]);
 engineLegacyBefore.fleet.HP_880BL={bitacora_tac:[{id:'registro-engine-legacy',registryId:'engine-legacy',hv:'2.50',tacLeftPrevious100:50000,tacLeftCurrent100:50125,tacLeftHours100:125,tacRightPrevious100:80000,tacRightCurrent100:80250,tacRightHours100:250,hobbsPrevious100:100000,hobbsCurrent100:100275,hobbsHours100:250}],bitacora_horas:[{registryId:'engine-legacy',hv:'2.50',tacLeftPrevious100:50000,tacLeftCurrent100:50125,tacLeftHours100:125,tacRightPrevious100:80000,tacRightCurrent100:80250,tacRightHours100:250,hobbsPrevious100:100000,hobbsCurrent100:100275,hobbsHours100:250}]};
 const engineLegacyAfter=structuredClone(engineLegacyBefore),engineEntry=engineLegacyAfter.school.registry.entries[0],engineTac=engineLegacyAfter.fleet.HP_880BL.bitacora_tac[0],engineHours=engineLegacyAfter.fleet.HP_880BL.bitacora_horas[0];
 for(const row of [engineEntry,engineTac,engineHours]){row.tacLeftCurrent100=50175;row.tacLeftHours100=175;row.hobbsMeasuredHours100=275;row.hobbsAccountingSource='left';}
 assert.doesNotThrow(()=>validateFlightHourLimits(engineLegacyBefore,engineLegacyAfter),'la corrección de motor conserva Hobbs contabilizado histórico y valida la lectura medida');
 const badSource=structuredClone(engineLegacyAfter);badSource.school.registry.entries[0].hobbsAccountingSource='unknown';
 assert.throws(()=>validateFlightHourLimits(engineLegacyAfter,badSource),/Hobbs.*coincide/i,'la diferencia histórica requiere una fuente de contabilización reconocida');
 const badMeasured=structuredClone(engineLegacyAfter);badMeasured.school.registry.entries[0].hobbsCurrent100=101001;badMeasured.school.registry.entries[0].hobbsMeasuredHours100=1001;badMeasured.school.registry.entries[0].hobbsHours100=250;
 assert.throws(()=>validateFlightHourLimits(engineLegacyAfter,badMeasured),/10\.0 horas/i,'el máximo también se aplica a la diferencia medida de Hobbs');
});

test('el contexto de Bitácora proyecta las lecturas TAC duales actuales con la lista mínima',()=>{
 const source=data();source.fleet.HP_880BL={tac_izq_anterior:'500.00',tac_izq_actual:'',tac_der_anterior:'800.00',tac_der_actual:'',hobbs_anterior:'1000.00',hobbs_actual:'',serial:'NO EXPONER',status:'grounded'};
 const aircraft=boxView(source,account,policyFor(true),'bitacora').data.fleet.HP_880BL;
 assert.equal(aircraft.tac_izq_anterior,'500.00');assert.equal(aircraft.tac_izq_actual,'');
 assert.equal(aircraft.tac_der_anterior,'800.00');assert.equal(aircraft.tac_der_actual,'');
 assert.equal(aircraft.hobbs_anterior,'1000.00');assert.equal(aircraft.hobbs_actual,'');
 assert.equal(aircraft.serial,undefined);assert.equal(aircraft.status,undefined);
});

test('la Bitácora del piloto recibe tarifas con vigencia programada sin ampliar permisos',()=>{
 const source=data();source.school.rates['HP1579']={cents:25000,serviceRatesCents:{instruction:25000},rateChanges:[
  {id:'rate-past-fake',serviceType:'instruction',amountCents:26000,effectiveAt:'2026-12-19T17:00:00.000Z',createdAt:'2026-12-19T16:00:00.000Z'},
  {id:'rate-future-fake',serviceType:'instruction',amountCents:27000,effectiveAt:'2026-12-21T17:00:00.000Z',createdAt:'2026-12-20T12:00:00.000Z'}
 ]};
 const context=aircraftContext(source,Date.parse('2026-12-20T17:00:00.000Z'));
 assert.equal(context.rates['HP-1579'].serviceRatesCents.instruction,26000,'el formulario recibe la tarifa vigente ya resuelta');
 assert.equal(Object.hasOwn(context.rates['HP-1579'],'rateChanges'),false,'la vista de piloto no descarga el historial de tarifas');
 assert.equal(aircraftAccounting.configuredRate(source,'HP-1579','instruction','2026-12-21T17:00:00.000Z'),27000,'el servidor conserva las vigencias futuras para calcular al guardar');
 assert.deepEqual(Object.keys(context),['fleet','rates','fuelPrices'],'Bitácora recibe su contexto mínimo para calcular mantenimiento sin requerir permiso de Tarifas');
});

test('los permisos de página conservan solo el contexto proyectado desde otras áreas',()=>{
 const policy=policyFor(true),view=boxView(data(),account,policy,'bitacora');
 assert.equal(view.data.fleet.HP_1579.tac_anterior,'1234.56');assert.equal(view.data.school.rates['HP-1579'].cents,25000);
 assert.equal(view.data.fleet.HP_1579.serial,undefined);assert.equal(view.data.fleet.HP_1579.status,undefined);
 assert.equal(view.data.school.students[0].identity,undefined);assert.equal(view.data.school.registry.entries,undefined);
});

test('un Piloto no puede corregir una bitácora ajena y solo ve acciones para las propias',()=>{
 const root=data([flight('own','pilot-daniel','Daniel Prueba'),flight('other','pilot-otro','Otro Piloto')]),policy=policyFor(false),before=boxView(root,account,policy,'bitacora').data;
 assert.equal(before.school.registry.entries.find(entry=>entry.id==='own').pilotCanEdit,true);assert.equal(before.school.registry.entries.find(entry=>entry.id==='other').pilotCanEdit,false);
 const ownEdit=structuredClone(before);ownEdit.school.registry.entries.find(entry=>entry.id==='own').observation='Corrección ficticia';
 assert.equal(applyChanges(root,before,ownEdit,policy,account).data.school.registry.entries.find(entry=>entry.id==='own').observation,'Corrección ficticia');
 const foreign=structuredClone(before);foreign.school.registry.entries.find(entry=>entry.id==='other').observation='CAMBIO NO AUTORIZADO';
 assert.throws(()=>applyChanges(root,before,foreign,policy,account),/bitácora que te pertenece/i);
});

test('una bitácora nueva se guarda con permiso de Bitácora solamente, conserva historiales y fija la tarifa del servidor',()=>{
 const root=data(),policy=policyFor(true);root.fleet.HP_1579.bitacora_horas.push({registryId:'prior-flight',tac_id:'registro-prior-flight',fecha:'17/12/2026',hora:'09:00 a. m.',hv:'0.50',acum:'10.00'});root.fleet.HP_1579.bitacora_tac.push({id:'registro-prior-flight',registryId:'prior-flight',actual:'1234.56',hv:'0.50'});root.fleet.HP_1579.bitacora_vencimientos.push({registryId:'prior-flight',componentes:[]});root.school.registry.entries.push(flight('prior-flight','pilot-otro','Otro Piloto'));root.school.students[0].registryFlights.push({id:'prior-link',registryId:'prior-flight',aircraft:'HP-1579'});
 const {before,after,id}=newFlightRequest(root,account,policy),saved=applyChanges(root,before,after,policy,account).data;
 const entry=saved.school.registry.entries.find(row=>row.id===id),aircraft=saved.fleet.HP_1579,linked=saved.school.students[0].registryFlights.find(row=>row.registryId===id);
 assert.equal(entry.rateCents,25000);assert.equal(entry.costCents,37500);assert.equal(linked.rateCents,25000);assert.equal(linked.costCents,37500);
 assert.equal(aircraft.tac_anterior,'1235.56');assert.equal(aircraft.horas_acum_50,'11.00');assert.equal(aircraft.ultimo_venc_registry_id,id);
 assert.equal(aircraft.bitacora_horas.length,2);assert.equal(aircraft.bitacora_tac.length,2);assert.equal(aircraft.bitacora_vencimientos.length,2);assert.equal(aircraft.bitacora_horas[0].registryId,'prior-flight');
 assert.equal(saved.school.registry.entries.find(row=>row.id==='prior-flight').pilotId,'pilot-otro');assert.ok(saved.school.students[0].registryFlights.some(row=>row.registryId==='prior-flight'));
 assert.equal(saved.school.students[0].identity,root.school.students[0].identity);assert.equal(saved.fleet.HP_1579.serial,root.fleet.HP_1579.serial);
});

test('la asignación a un curso conserva sus vuelos previos aunque el Piloto no tenga permisos de Estudiantes',()=>{
 const root=data(),policy=policyFor(true),course={id:'course-fake',type:'privado',state:'en curso',licenseDate:'',flights:[{id:'old-course-link',registryId:'old-course-flight',aircraft:'HP-1579'}]};root.school.students[0].courses=[course];root.school.registry.entries.push(flight('old-course-flight','pilot-otro','Otro Piloto'));
 const request=newFlightRequest(root,account,policy),newEntry=request.after.school.registry.entries[0],person=request.after.school.students[0];newEntry.courseId=course.id;delete person.registryFlights;person.courses[0].flights=[{id:'course-link-new',registryId:request.id,aircraft:'HP-1579',pilot:account.recordName,pilotId:account.recordId,date:newEntry.date,book:newEntry.book,hours100:newEntry.hours100,operationType:newEntry.operationType,observation:'Vuelo ficticio',fee:'vuelo',equipmentKind:'vuelo',origin:'MPMG',destinations:['MPCL'],timeOnGround100:0,rateCents:1,costCents:2,instructor:account.recordName,note:'Bitácora ficticia',createdAt:newEntry.createdAt}];
 const saved=applyChanges(root,request.before,request.after,policy,account).data,flights=saved.school.students[0].courses[0].flights;
 assert.equal(flights.length,2);assert.equal(flights[0].registryId,'old-course-flight');assert.equal(flights[1].registryId,request.id);assert.equal(flights[1].rateCents,25000);
});

test('un gerente con permisos de edición conserva las bitácoras anteriores al guardar un nuevo vuelo',()=>{
 const root=data([flight('prior-manager-flight','pilot-otro','Otro Piloto')]),policy=managerLogbookPolicy();
 root.fleet.HP_1579.bitacora_horas=[{registryId:'prior-manager-flight',tac_id:'registro-prior-manager-flight',fecha:'17/12/2026',hora:'09:00 a. m.',hv:'0.50',acum:'10.00'}];
 root.fleet.HP_1579.bitacora_tac=[{id:'registro-prior-manager-flight',registryId:'prior-manager-flight',actual:'1234.56',hv:'0.50'}];
 root.fleet.HP_1579.bitacora_vencimientos=[{registryId:'prior-manager-flight',fecha:'17/12/2026',componentes:[]}];
 root.school.students[0].registryFlights=[{id:'prior-manager-link',registryId:'prior-manager-flight',aircraft:'HP-1579',pilotId:'pilot-otro',pilot:'Otro Piloto',date:'2026-12-17',book:'prior-manager-flight',hours100:50,rateCents:25000,costCents:12500}];
 const request=newFlightRequest(root,managerAccount,policy);
 assert.equal(request.before.fleet.HP_1579.bitacora_horas,undefined,'the Bitácora projection does not load unrelated aircraft histories');
 assert.equal(request.before.school.students[0].registryFlights,undefined,'the Bitácora projection does not load unrelated student histories');
 const saved=applyChanges(root,request.before,request.after,policy,managerAccount).data;
 assert.equal(saved.fleet.HP_1579.bitacora_horas.length,2);assert.equal(saved.fleet.HP_1579.bitacora_horas[0].registryId,'prior-manager-flight');
 assert.equal(saved.fleet.HP_1579.bitacora_tac.length,2);assert.equal(saved.fleet.HP_1579.bitacora_tac[0].registryId,'prior-manager-flight');
 assert.equal(saved.fleet.HP_1579.bitacora_vencimientos.length,2);assert.equal(saved.fleet.HP_1579.bitacora_vencimientos[0].registryId,'prior-manager-flight');
 assert.equal(saved.school.students[0].registryFlights.length,2);assert.equal(saved.school.students[0].registryFlights[0].registryId,'prior-manager-flight');
 assert.equal(saved.school.registry.entries.filter(entry=>entry.id==='prior-manager-flight').length,1);
});

test('la creación de una bitácora de otro piloto y una alteración de estado de aeronave se rechazan',()=>{
 const root=data(),policy=policyFor(true),wrong=newFlightRequest(root,otherAccount,policy);
 assert.throws(()=>applyChanges(root,wrong.before,wrong.after,policy,account),/solo puedes registrar bitácoras a tu nombre/i);
 const valid=newFlightRequest(root,account,policy);valid.after.fleet.HP_1579.status='grounded';
 assert.throws(()=>applyChanges(root,valid.before,valid.after,policy,account),/Sin permiso de edición para aeronaves|bitácora contiene campos/i);
});

test('el contexto de TAC y tarifa no concede permiso para guardar una bitácora',()=>{
 const root=data(),policy=policyFor(true);policy.bitacora.actions.edit=false;
 const request=newFlightRequest(root,account,policy);
 assert.throws(()=>applyChanges(root,request.before,request.after,policy,account),/Sin permiso de edición/i);
 assert.equal(root.school.registry.entries.length,0);
});

test('un no show de piloto no puede derivar gastos u honorarios con permiso de solo lectura',()=>{
 const root=data(),policy=policyFor(true);policy.bitacora.actions.edit=false;policy.bitacora.boxes.form.edit=false;
 const before=boxView(root,account,policy,'bitacora').data,after=structuredClone(before),id='synthetic-no-show-001';after.school.registry.entries=[];
 after.school.registry.entries.push({id,aircraft:'HP-1579',equipmentKind:'vuelo',book:'',bookStatus:'no-show',date:'2026-12-18',pilot:account.recordName,pilotId:account.recordId,personId:'student-fake',personKind:'student',personName:'Estudiante Ficticio',operationType:'instruction',hours100:0,aircraftHours100:0,tacPrevious100:null,tacCurrent100:null,origin:'',destinations:[],createdAt:'2026-12-18T15:00:00.000Z',modifications:[]});
 assert.throws(()=>applyChanges(root,before,after,policy,account),/Sin permiso de edición para bitacora \/ form/i);
 assert.equal(root.school.students[0].expenses,undefined);assert.equal(root.school.honorarios,undefined);
});

test('un TAC que quedó desactualizado bloquea la transacción y no reemplaza el historial real',()=>{
 const root=data(),policy=policyFor(true),request=newFlightRequest(root,account,policy);root.fleet.HP_1579.tac_anterior='1234.99';
 assert.throws(()=>applyChanges(root,request.before,request.after,policy,account),/TAC cambió|TAC|actualiza la página/i);
 assert.equal(root.fleet.HP_1579.bitacora_horas.length,0);
});

test('un piloto no puede cambiar la tarifa histórica ni registrar sin tarifa vigente',()=>{
 const root=data([flight('own','pilot-daniel','Daniel Prueba')]),tampered=structuredClone(root);tampered.school.registry.entries[0].rateCents=20000;
 assert.throws(()=>applyPilotRates(root,tampered,account),/tarifa guardada/i);
 const noRate=data([]);noRate.school.rates={};const request=newFlightRequest(noRate);request.after.school.registry.entries[0].rateCents=1;
 assert.throws(()=>applyChanges(noRate,request.before,request.after,policyFor(true),account),/No hay una tarifa configurada/i);
});

test('un piloto no puede cambiar el costo de combustible guardado al corregir su bitácora',()=>{
 const saved=flight('fuel-history-fake','pilot-daniel','Daniel Prueba',{fuelTypeId:'jet-fuel',fuelPriceCents:347,fuelGallonsPerHour100:100,fuelHourlyCostCents:347}),root=data([saved]),unchanged=structuredClone(root);
 unchanged.school.registry.entries[0].observation='Observación corregida';
 assert.doesNotThrow(()=>applyPilotRates(root,unchanged,account),'una corrección autorizada conserva el snapshot contable');
 for(const field of ['fuelTypeId','fuelPriceCents','fuelGallonsPerHour100','fuelHourlyCostCents']){
  const tampered=structuredClone(root);tampered.school.registry.entries[0][field]=field==='fuelTypeId'?'avgas':0;
  assert.throws(()=>applyPilotRates(root,tampered,account),/combustible.*no se puede modificar/i,field+' queda protegido');
 }
});
