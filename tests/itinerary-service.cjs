const test=require('node:test'),assert=require('node:assert/strict'),S=require('../functions/itinerary-service'),M=require('../functions/itinerary-model');
function database(data){
 let root={payload:JSON.stringify(data),operation:'original',revision:1},transactions=0,reads={marker:0,root:0,status:0};
 return {
  get value(){return structuredClone(root);},get transactions(){return transactions;},get reads(){return {...reads};},
  setEmailStatus(value){root.itineraryEmailStatus=structuredClone(value);},
  replacePayload(value,operation){root={...root,payload:JSON.stringify(value),operation,revision:root.revision+1};},
  ref(path){
   if(path==='dashboard/operation')return {get:async()=>{reads.marker++;return {val:()=>root.operation};}};
   if(path==='dashboard/itineraryEmailStatus')return {get:async()=>{reads.status++;return {val:()=>structuredClone(root.itineraryEmailStatus||null)};}};
   assert.equal(path,'dashboard');
   return {
    get:async()=>{reads.root++;return {val:()=>structuredClone(root)};},
    transaction:async cb=>{
     transactions++;assert.equal(cb(null),null,'cold transaction must retry');
     const next=cb(structuredClone(root));
     if(next===undefined)return {committed:false,snapshot:{val:()=>root}};
     root=next;return {committed:true,snapshot:{val:()=>structuredClone(root)}};
    }
   };
  }
 };
}
const actor={user:{uid:'director',email:'director@example.test',emailVerified:true},account:{role:'Director',assignedAt:'yes'},director:true};
test('annual calendar is read-only and returns dates and counts without personal data',async()=>{
 const db=database({fleet:{},itinerarios:[{fecha:'2026-10-30',piloto:'Private name'},{fecha:'2026-12-01'},{fecha:'2027-01-01'}],pilotos:[],school:{}}),before=db.value;
 assert.deepEqual(await S.handle(db,actor,{action:'itinerary-calendar',year:'2026'}),{version:1,year:'2026',days:[{date:'2026-10-30',count:1},{date:'2026-12-01',count:1}]});
 assert.equal(db.transactions,0);assert.deepEqual(db.value,before);
});
test('read-only itinerary refreshes reuse the dashboard payload while delivery status stays fresh',async()=>{
 const date='2030-01-02',data={fleet:{},itinerarios:[],pilotos:[],school:{},itinerary:{version:1,config:{},days:{},notices:[]}},db=database(data);
 await S.handle(db,actor,{action:'itinerary-read',date});const initialReads=db.reads.root,initialTransactions=db.transactions;
 db.setEmailStatus({'email-fixture-1':{id:'email-fixture-1',date,updatedAt:'2030-01-02T12:00:00.000Z',sentCount:1}});
 const refreshed=await S.handle(db,actor,{action:'itinerary-read',date});
 assert.equal(db.reads.root,initialReads,'an unchanged operation marker avoids downloading the full dashboard again');
 assert.equal(db.transactions,initialTransactions,'an initialized read does not transact over the full dashboard');
 assert.deepEqual(refreshed.emailStatus,[{id:'email-fixture-1',date,updatedAt:'2030-01-02T12:00:00.000Z',sentCount:1}]);
 assert.equal(db.reads.marker,2);assert.equal(db.reads.status,2);
});
test('notice reads reuse the cached payload and invalidate it when the operation changes',async()=>{
 const data={fleet:{},itinerarios:[],pilotos:[],school:{},itinerary:{version:1,config:{},days:{},notices:[]}},db=database(data);
 await S.handle(db,actor,{action:'itinerary-notices'});await S.handle(db,actor,{action:'itinerary-notices'});
 assert.equal(db.reads.root,1);
 const updated=structuredClone(data),createdAt=new Date().toISOString();updated.itinerary.notices.push({id:'notice-fixture-1',kind:'publication',action:'published',date:'2030-01-02',createdAt});
 db.replacePayload(updated,'fictional-operation-2');
 const refreshed=await S.handle(db,actor,{action:'itinerary-notices'});
 assert.equal(db.reads.root,2,'a changed marker reloads the authoritative dashboard');
 assert.equal(refreshed.notices[0].id,'notice-fixture-1');
});
test('cached dashboard data still receives a fresh role-specific projection',async()=>{
 const data={fleet:{},itinerarios:[],pilotos:[{id:'pilot-fixture-1',nombre:'Piloto Ficticio',email:'pilot@example.test',authUid:'pilot-uid'}],school:{accessConfiguration:{roles:{Piloto:{itinerario:{actions:{view:true},areas:{'Programación de vuelos':true}}}}}},itinerary:{version:1,config:{},days:{},notices:[]}},db=database(data);
 db.setEmailStatus({'email-fixture-2':{id:'email-fixture-2',date:'2030-01-02',sentCount:1}});
 const director=await S.handle(db,actor,{action:'itinerary-read',date:'2030-01-02'});
 const pilot=await S.handle(db,{user:{uid:'pilot-uid',email:'pilot@example.test',emailVerified:true},account:{role:'Piloto',assignedAt:'yes',syncStatus:'matched',recordKind:'pilot',recordId:'pilot-fixture-1'},director:false},{action:'itinerary-read',date:'2030-01-02'});
 assert.equal(director.emailStatus.length,1);assert.equal(pilot.rights.role,'pilot');assert.equal(pilot.emailStatus,undefined);
 assert.equal(db.reads.root,1);assert.equal(db.reads.status,1,'only the Director reads the small email-status branch');
});
test('activation is idempotent, preserves permission boxes and existing flights',async()=>{const data={fleet:{},itinerarios:[{id:'keep',fecha:'2030-01-02'}],pilotos:[],school:{accessConfiguration:{roles:{Piloto:{itinerario:{actions:{view:true},areas:{Calendario:true},boxes:{flights:{view:true,edit:false}}}}}}}},db=database(data);const a=await S.handle(db,actor,{action:'itinerary-read',date:'2030-01-02'}),b=await S.handle(db,actor,{action:'itinerary-read',date:'2030-01-02'});assert.equal(a.operation,b.operation);const stored=JSON.parse(db.value.payload);assert.deepEqual(stored.itinerarios,data.itinerarios);const p=stored.school.accessConfiguration.roles.Piloto.itinerario;assert.equal(p.boxes.requests.edit,true);assert.equal(p.boxes.flights.edit,false);assert.equal(p.boxes.create.edit,false);});
test('service validates in a transaction, journals save and rejects stale edits atomically',async()=>{const data={fleet:{HP_1784:{status:'operativo'}},pilotos:[{id:'p',nombre:'Piloto Prueba'}],itinerarios:[],school:{students:[{id:'service-student',name:'Estudiante Servicio'}]}},db=database(data),date=M.E.panamaClock(new Date()).tomorrow;await S.handle(db,actor,{action:'itinerary-read',date});const body={action:'itinerary-command',command:'flight',date,revision:0,actionId:'service-save-001',flight:{aircraft:'HP1784',pilot:'p',start:'06:30',end:'09:30',flightType:'privado',route:'MPMG - MPCE - MPMG',note:'Sin observaciones',studentId:'student:service-student',studentName:'Estudiante Servicio'}};await S.handle(db,actor,body);const saved=db.value;assert.equal(JSON.parse(saved.payload).itinerarios.length,1);assert.ok(saved.auditPending);await S.handle(db,actor,body);assert.deepEqual(db.value,saved);await assert.rejects(()=>S.handle(db,actor,{...body,actionId:'service-save-002'}),/cambió/);assert.deepEqual(db.value,saved);});
test('daily task ignores inactive integration and publishes once per scheduled date',async()=>{const data={fleet:{},itinerarios:[],school:{}},db=database(data);await S.scheduled(db,'2026-10-30T20:15:00-05:00');assert.equal(JSON.parse(db.value.payload).itinerary,undefined);await S.handle(db,actor,{action:'itinerary-read',date:'2026-10-31'});await S.scheduled(db,'2026-10-30T20:15:00-05:00');const saved=db.value;await S.scheduled(db,'2026-10-30T20:15:00-05:00');assert.deepEqual(db.value,saved);assert.equal(JSON.parse(saved.payload).itinerary.notices[0].date,'2026-10-31');});
test('modified schedule enters the outbox only after ten quiet minutes and only once',async()=>{
 const date='2026-10-31',dueAt='2026-10-30T18:25:00.000Z';
 const data={fleet:{},pilotos:[{nombre:'Piloto Ficticio',email:'pilot@example.test'}],itinerarios:[{id:'fixture-flight',fecha:date,aeronave:'HP-1784',piloto:'Piloto Ficticio',horaInicio:'06:30',horaFin:'09:30',ruta:'MPMG – Chitré – MPMG'}],school:{},itinerary:{version:1,days:{[date]:{published:true,publishedAt:'2026-10-30T13:00:00-05:00',modifiedEmail:{updatedAt:'2026-10-30T13:15:00-05:00',dueAt}}},notices:[]}};
 const db=database(data);
 await S.flushModified(db,'2026-10-30T18:24:59Z');
 let stored=JSON.parse(db.value.payload);assert.ok(stored.itinerary.days[date].modifiedEmail);assert.equal(db.value.itineraryEmailOutbox,undefined);
 await S.flushModified(db,dueAt);
 stored=JSON.parse(db.value.payload);const ids=Object.keys(db.value.itineraryEmailOutbox||{});
 assert.equal(ids.length,1);assert.equal(db.value.itineraryEmailOutbox[ids[0]].date,date);assert.equal(db.value.itineraryEmailOutbox[ids[0]].flights.length,1);
 assert.equal(stored.itinerary.days[date].modifiedEmail,undefined);
 await S.flushModified(db,dueAt);assert.equal(Object.keys(db.value.itineraryEmailOutbox).length,1);
});
test('modified schedule no-op avoids serializing the full dashboard payload',async()=>{
 const marker='synthetic-dashboard-fixture';
 const data={fleet:{},itinerarios:[],pilotos:[],school:{},fixtureMarker:marker,itinerary:{version:1,days:{},notices:[]}},db=database(data),original=JSON.stringify;
 let payloadSerializations=0;
 JSON.stringify=function(value,...args){if(value?.fixtureMarker===marker)payloadSerializations++;return Reflect.apply(original,this,[value,...args]);};
 try{await S.flushModified(db,'2030-01-02T12:00:00.000Z');}finally{JSON.stringify=original;}
 assert.equal(payloadSerializations,0,'a no-op scheduler run must not serialize the full dashboard twice');
 assert.equal(db.value.operation,'original');
 assert.equal(db.value.itineraryEmailOutbox,undefined);
});
function groundedReservationFixture(target){
 const fleet=Object.fromEntries(M.E.fleet.map(([id])=>[id==='HP1186'?id:id.replace(/^HP/,'HP_'),{status:id==='HP1186'?'grounded':'operativo'}]));
 const data={fleet,pilotos:[{id:'pilot',nombre:'Piloto ficticio',email:'pilot@example.test'}],itinerarios:[],school:{students:[{id:'student',name:'Estudiante ficticio'}],personnel:[{id:'mechanic',role:'Mecánico',email:'mechanic@example.test'}]},itinerary:{version:1,config:{},days:{},notices:[]}};
 const flight={id:'grounded-reservation-1',date:target,aircraft:'HP1186',pilot:'pilot',studentId:'',studentName:'',start:'06:30',end:'09:30',slot:'b1',flightType:'socio',socioName:'Socio ficticio',route:'MPMG - MPCE - MPMG',note:'',fixed:true,created:1,groundedReservation:true,operationalHold:true,publicationStatus:'held',validationHold:'GROUNDED · reserva interna de Dirección. No se publica a pilotos ni autoriza el vuelo.'};
 M.day(data,target).held=[flight];return data;
}
test('daily reminder job atomically queues D-2 and D-1 without duplicate retries',async()=>{
 const target='2026-12-06',db=database(groundedReservationFixture(target)),now='2026-12-04T09:00:00-05:00';
 await S.flushGroundedReminders(db,now);const first=db.value,events=Object.values(first.itineraryEmailOutbox||{});
 assert.equal(events.length,1);assert.equal(events[0].notificationType,'grounded-flight-reminder');assert.equal(events[0].groundedReminder.stage,'D-2');assert.deepEqual(events[0].notificationRoles,['Director','Mecánico']);
 await S.flushGroundedReminders(db,'2026-12-04T10:00:00-05:00');assert.deepEqual(db.value,first);
 await S.flushGroundedReminders(db,'2026-12-05T09:00:00-05:00');const next=Object.values(db.value.itineraryEmailOutbox||{});assert.equal(next.length,2);assert.ok(next.some(event=>event.groundedReminder?.stage==='D-1'));
});
test('saving a D-1 reservation immediately queues a reminder only to Directors and mechanics',async()=>{
 const target=M.E.panamaClock(new Date()).tomorrow,data=groundedReservationFixture(target);M.day(data,target).held=[];
 const db=database(data),command={action:'itinerary-command',command:'flight',date:target,revision:0,configurationRevision:0,actionId:'grounded-reservation-service-001',acknowledge:true,allowGroundedReservation:true,flight:{aircraft:'HP1186',pilot:'pilot',start:'06:30',end:'09:30',slot:'b1',flightType:'socio',socioName:'Socio ficticio',studentId:'student:student',studentName:'Estudiante ficticio',route:'MPMG - MPCE - MPMG',note:''}};
 await S.handle(db,actor,command);const events=Object.values(db.value.itineraryEmailOutbox||{});
 assert.equal(events.length,1);assert.equal(events[0].groundedReminder.stage,'D-1');assert.deepEqual(events[0].notificationRoles,['Director','Mecánico']);
 const saved=JSON.parse(db.value.payload);assert.equal(saved.itinerarios.length,0);assert.equal(M.day(saved,target).held.length,1);
});
test('automatic publication enqueues both the public schedule and red cancellation alert atomically',async()=>{
 const target='2026-12-06',db=database(groundedReservationFixture(target));
 await S.scheduled(db,'2026-12-05T20:15:00-05:00');const saved=db.value,events=Object.values(saved.itineraryEmailOutbox||{}),payload=JSON.parse(saved.payload);
 assert.equal(events.length,2);assert.ok(events.some(event=>event.id==='publication-'+target));
 const cancellation=events.find(event=>event.notificationType==='grounded-flight-cancellation');assert.ok(cancellation);assert.deepEqual(cancellation.notificationRoles,['Director','Piloto','Mecánico']);assert.equal(cancellation.pilotRecipients[0],'pilot@example.test');
 assert.equal(payload.itinerarios.length,0);assert.equal(payload.itinerary.days[target].groundedCancellations.length,1);
 await S.scheduled(db,'2026-12-05T20:15:00-05:00');assert.deepEqual(db.value,saved,'reintentos de publicación no duplican cancelación');
});
