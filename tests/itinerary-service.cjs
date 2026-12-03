const test=require('node:test'),assert=require('node:assert/strict'),S=require('../functions/itinerary-service'),M=require('../functions/itinerary-model');
function database(data){
 let root={payload:JSON.stringify(data),operation:'original',revision:1},transactions=0;
 return {
  get value(){return structuredClone(root);},get transactions(){return transactions;},
  ref(path){
   assert.equal(path,'dashboard');
   return {
    get:async()=>({val:()=>structuredClone(root)}),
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
