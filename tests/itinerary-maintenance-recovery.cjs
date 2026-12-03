'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../functions/itinerary-model'),mail=require('../functions/itinerary-email');

const now='2026-11-24T10:00:00-05:00',date='2026-11-25';
const policy={itinerario:{actions:{view:true,edit:true},areas:{Calendario:true,'Programación de vuelos':true,'Solicitudes de vuelos':true},boxes:{planner:{view:true},flights:{view:true,edit:false},create:{view:true,edit:true},requests:{view:true,edit:true}}}};
const director={user:{uid:'director',email:'director@example.test',emailVerified:true},account:{role:'Director',assignedAt:now},director:true};
const pilot={user:{uid:'p1',email:'p1@example.test',emailVerified:true},account:{role:'Piloto',assignedAt:now},director:false};
function fixture(){
 const d={fleet:Object.fromEntries(M.E.fleet.map(([id])=>[id==='HP1186'?id:id.replace(/^HP/,'HP_'),{status:'operativo'}])),pilotos:[{id:'p1',nombre:'Piloto Uno',email:'p1@example.test',medico:'2027-12-31'},{id:'p2',nombre:'Piloto Dos',email:'p2@example.test',medico:'2027-12-31'}],itinerarios:[],school:{students:[{id:'s1',name:'Estudiante Uno'}],registry:{clients:[]},accessConfiguration:{roles:{Piloto:structuredClone(policy),Administrativo:structuredClone(policy),Estudiante:structuredClone(policy)}}},itinerary:{version:1,config:{},days:{},notices:[]}};
 d.school.personnel=[{position:'Mecánico',email:'mechanic-list@example.test'}];return d;
}
let sequence=0;
function request(d){
 M.apply(d,pilot,{date,command:'request',actionId:'maintenance-test-'+(++sequence).toString().padStart(12,'0'),revision:M.day(d,date).revision,flight:{aircraft:'HP1907',pilot:'p1',start:'06:30',end:'09:30',slot:'b1',flightType:'privado',route:'MPMG - MPCE - MPMG',studentId:'student:s1',studentName:'Estudiante Uno',note:''}},now);
 M.publish(d,date,now);
}
test('maintenance immediately alerts the required roles and reassigns only to a free aircraft at the same time',()=>{
 const d=fixture();request(d);assert.equal(d.itinerarios.length,1);d.itinerarios.push({id:'independent-flight',fecha:date,aeronave:'HP-1815',piloto:'Piloto Dos',horaInicio:'06:30',horaFin:'09:30',tipo:'Privado',ruta:'MPMG - MPDA - MPMG',schedule:{id:'independent-flight',aircraft:'HP1815',pilot:'p2',start:'06:30',end:'09:30',slot:'b1',flightType:'privado',studentName:'Cliente Diferente'}});
 const original=structuredClone(d.itinerarios[0]),before=structuredClone(d);d.fleet.HP_1907.status='mantenimiento';const events=[];
 assert.equal(M.reconcile(before,d,now,events),true);assert.equal(events.length,1);
 const alert=events[0];assert.deepEqual(alert.notificationRoles,['Director','Piloto','Mecánico']);assert.deepEqual(alert.pilotRecipients,['p1@example.test','p2@example.test']);assert.deepEqual(alert.mechanicRecipients,['mechanic-list@example.test']);
 assert.equal(alert.aircraftStatus.aircraft,'HP-1907');assert.equal(alert.aircraftStatus.status,'mantenimiento');
 assert.equal(alert.followups.length,1);const updated=alert.followups[0];assert.equal(updated.action,'updated');assert.equal(updated.notificationRoles.join(','),'Director,Piloto,Mecánico');
 const moved=d.itinerarios.find(f=>f.id===original.id);assert.notEqual(moved.aeronave,original.aeronave);assert.equal(moved.horaInicio,original.horaInicio);assert.equal(moved.horaFin,original.horaFin);assert.equal(moved.schedule.relocation.from,'HP1907');
 assert.equal(updated.flights.find(f=>f.pilot==='Piloto Uno').relocationFrom,original.aeronave);
 assert.ok(d.operationalNotices.some(n=>n.kind==='aircraft-status'&&n.aircraft==='HP-1907'));
});
test('restoring operations republishes the original aircraft and preserves pilot and time if the slot is still free',()=>{
 const d=fixture();request(d);const original=structuredClone(d.itinerarios[0]);let before=structuredClone(d);d.fleet.HP_1907.status='grounded';let events=[];M.reconcile(before,d,now,events);
 assert.notEqual(d.itinerarios[0].aeronave,original.aeronave);
 before=structuredClone(d);d.fleet.HP_1907.status='operativo';events=[];assert.equal(M.reconcile(before,d,now,events),true);
 const restored=d.itinerarios.find(f=>f.id===original.id);assert.equal(restored.aeronave,original.aeronave);assert.equal(restored.piloto,original.piloto);assert.equal(restored.horaInicio,original.horaInicio);assert.equal(restored.horaFin,original.horaFin);
 assert.equal(restored.schedule.relocation,undefined);assert.equal(events.length,1);assert.equal(events[0].aircraftStatus.restoring,true);assert.equal(events[0].followups.length,1);assert.equal(events[0].followups[0].flights[0].aircraft,original.aeronave);
});
test('restoration does not reclaim the original slot when another published flight now occupies it',()=>{
 const d=fixture();request(d);const original=structuredClone(d.itinerarios[0]);let before=structuredClone(d);d.fleet.HP_1907.status='mantenimiento';M.reconcile(before,d,now,[]);
 d.itinerarios.push({id:'fictional-overlap',fecha:date,aeronave:'HP-1907',piloto:'Piloto Dos',horaInicio:original.horaInicio,horaFin:original.horaFin,tipo:'Privado',ruta:'MPMG - MPDA - MPMG',schedule:{id:'fictional-overlap',aircraft:'HP1907',pilot:'p2',start:original.horaInicio,end:original.horaFin,slot:'b1',flightType:'privado'}});
 before=structuredClone(d);d.fleet.HP_1907.status='operativo';const events=[];M.reconcile(before,d,now,events);
 const moved=d.itinerarios.find(f=>f.id===original.id),overlap=d.itinerarios.find(f=>f.id==='fictional-overlap');assert.notEqual(moved.aeronave,original.aeronave);assert.equal(overlap.aeronave,original.aeronave);assert.equal(moved.schedule.relocationPending,true);
 assert.ok(d.itinerary.notices.some(n=>n.kind==='review'&&n.after?.id===original.id));
});
test('status mail reaches pilots, mechanics and director, while student accounts are excluded; schedule is marked red',async()=>{
 const publication={id:'aircraft-status-2026-11-24-test-event123456',date:'2026-11-24',notificationType:'aircraft-status',notificationRoles:['Director','Piloto','Mecánico'],pilotRecipients:['pilot-list@example.test'],mechanicRecipients:['mechanic@example.test'],aircraftStatus:{aircraft:'HP-1815',status:'mantenimiento',previous:'operativo'},flights:[]};
 const accounts={director:{role:'Director',assignedAt:now},pilot1:{role:'Piloto',assignedAt:now},mech:{role:'Mecánico',assignedAt:now},student:{role:'Estudiante',assignedAt:now},old:{role:'Mecánico',mergedInto:'mech'}};
 const users={director:{email:'director@example.test',emailVerified:true},pilot1:{email:'pilot@example.test',emailVerified:true},mech:{email:'mechanic@example.test',emailVerified:true},student:{email:'student@example.test',emailVerified:true},old:{email:'old@example.test',emailVerified:true}};
 const targets=await mail.recipients(publication,accounts,{getUser:async uid=>{if(!users[uid])throw Error('missing');return users[uid];}},'director');
 assert.deepEqual(targets,['director@example.test','mechanic@example.test','pilot-list@example.test','pilot@example.test'].sort());
 const statusMessage=mail.message(publication,'sender@example.test','director@example.test');assert.match(statusMessage.subject,/MANTENIMIENTO/);assert.match(statusMessage.html,/ALERTA OPERATIVA/);
 const updated=mail.message({...publication,id:'modified-2026-11-24-123456789012',notificationType:undefined,action:'updated',flights:[{aircraft:'HP-1784',aircraftStatus:'operativo',relocationFrom:'HP-1815',model:'Piper Warrior',pilot:'Piloto Uno',start:'06:30',end:'09:30',type:'Privado'}]},'sender@example.test','pilot@example.test');
 assert.match(updated.html,/REUBICADO POR MANTENIMIENTO/);assert.match(updated.html,/MANTENIMIENTO/);
});
test('status mail accepts Firebase records with an empty flights array omitted',async()=>{
 const publication={id:'aircraft-status-2026-11-24-test-event123456',date:'2026-11-24',notificationType:'aircraft-status',notificationRoles:['Director','Piloto','Mecánico'],aircraftStatus:{aircraft:'HP-1815',status:'mantenimiento',previous:'operativo'}};
 const receipts={},db={ref(path){return {transaction:async update=>{const key=path.slice(path.lastIndexOf('/')+1),old=receipts[key]??null,next=update(structuredClone(old));if(next===undefined)return {committed:false,snapshot:{val:()=>structuredClone(old)}};receipts[key]=next;return {committed:true,snapshot:{val:()=>structuredClone(next)}};}};}};
 await mail.deliver({db,event:{params:{publicationId:publication.id},data:{val:()=>publication}},from:'sender@example.test',recipients:['director@example.test'],send:async message=>({accepted:[message.to]}),now:()=>1000});
 const [receipt]=Object.values(receipts);assert.equal(receipt.status,'sent');assert.equal(receipt.code,'smtp-accepted');
});

// PR #105: fixed expectations describe the approved state-to-color contract.
const statusCases=[
 {status:'operativo',label:'OPERATIVA',background:'#e8f5e9',border:'#2e7d32',color:'#1b5e20'},
 {status:'mantenimiento',label:'MANTENIMIENTO',background:'#fff8e1',border:'#f9a825',color:'#6d4c00'},
 {status:'grounded',label:'GROUNDED',background:'#fff0f0',border:'#b4232d',color:'#8f1820'}
];
function statusPublication(status){
 return {id:'aircraft-status-2026-12-01-pr105-'+status+'-001',date:'2026-12-01',notificationType:'aircraft-status',notificationRoles:['Director','Piloto','Mecánico'],pilotRecipients:['pilot-list@example.test'],mechanicRecipients:['mechanic-list@example.test'],aircraftStatus:{aircraft:'HP-FICTICIO-01',status,previous:status==='operativo'?'grounded':'operativo',restoring:status==='operativo'},flights:[]};
}
function paragraph(html,label){
 const matches=[...html.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/g)].filter(([,attributes,body])=>body.startsWith('<b>'+label));
 assert.equal(matches.length,1,'exactly one '+label+' paragraph');
 const [,attributes,body]=matches[0],style=attributes.match(/\bstyle="([^"]*)"/);
 assert.ok(style,'the banner has inline styles for email clients');
 const styles=Object.fromEntries(style[1].split(';').filter(Boolean).map(declaration=>{
  const colon=declaration.indexOf(':');return [declaration.slice(0,colon).trim(),declaration.slice(colon+1).trim()];
 }));
 return {body,styles};
}
function assertStatusBanner(message,expected){
 const banner=paragraph(message.html,'ALERTA OPERATIVA · ');
 assert.deepEqual({background:banner.styles.background,border:banner.styles.border,color:banner.styles.color},{background:expected.background,border:'1px solid '+expected.border,color:expected.color},expected.status+' uses its own background, border and text color');
 assert.ok(!Object.hasOwn(banner.styles,'background-color')||banner.styles['background-color']===expected.background,'background-color must not override the approved banner background');
 assert.ok(banner.body.startsWith('<b>ALERTA OPERATIVA · HP-FICTICIO-01 · '+expected.label+'</b>'),'the state remains explicit without color');
 return banner;
}
// WCAG relative luminance; compare the unrounded ratio with 4.5:1.
function contrastRatio(foreground,background){
 const luminance=hex=>{
  assert.match(hex,/^#[0-9a-f]{6}$/i);
  const [r,g,b]=hex.slice(1).match(/../g).map(channel=>{
   const value=parseInt(channel,16)/255;return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b;
 };
 const values=[luminance(foreground),luminance(background)].sort((a,b)=>b-a);
 return (values[0]+0.05)/(values[1]+0.05);
}
for(const expected of statusCases){
 for(const omitFlights of [false,true])test('PR #105: '+expected.status+' has the approved banner, readable text and '+(omitFlights?'omitted':'empty')+' flights',()=>{
  const publication=statusPublication(expected.status);if(omitFlights)delete publication.flights;
  const before=structuredClone(publication),message=mail.message(publication,'sender@example.test','director@example.test'),banner=assertStatusBanner(message,expected);
  assert.equal(message.subject,'ALERTA OPERATIVA · HP-FICTICIO-01 · '+expected.label+' · 01/12/2026');
  assert.ok(message.text.startsWith(message.subject+'\n\n'),'plain text carries the same aircraft and state');
  assert.ok(contrastRatio(banner.styles.color,banner.styles['background-color']||banner.styles.background)>=4.5,'banner inline text and background colors meet WCAG AA contrast');
  if(expected.status==='operativo'){
   assert.match(banner.body,/La aeronave restableció sus operaciones\./);
   assert.match(message.text,/La aeronave HP-FICTICIO-01 restableció sus operaciones\./);
  }else{
   assert.match(banner.body,/Se está actualizando el horario publicado\./);
   assert.ok(message.text.includes('cambió a '+expected.label+'.'));
   assert.doesNotMatch(banner.body,/restableció sus operaciones/);
  }
  assert.equal(message.to,'director@example.test');
  assert.equal(message.from.address,'sender@example.test');
  assert.equal(message.disableFileAccess,true);assert.equal(message.disableUrlAccess,true);
  assert.deepEqual(publication,before,'rendering does not alter status or recipient permissions');
 });
}
test('PR #105: operative color is based on status, independently of restoration wording',()=>{
 const publication=statusPublication('operativo');publication.aircraftStatus.restoring=false;
 const message=mail.message(publication,'sender@example.test','director@example.test');
 const banner=assertStatusBanner(message,statusCases[0]);
 assert.doesNotMatch(banner.body,/restableció sus operaciones/);
});
test('PR #105: state labels escape aircraft text in HTML while preserving plain text',()=>{
 const publication=statusPublication('grounded');publication.aircraftStatus.aircraft='HP-<DEMO>&"';
 const message=mail.message(publication,'sender@example.test','director@example.test');
 assert.match(paragraph(message.html,'ALERTA OPERATIVA · ').body,/HP-&lt;DEMO&gt;&amp;&quot; · GROUNDED/);
 assert.ok(message.text.includes('HP-<DEMO>&"'));
 assert.doesNotMatch(message.html,/<DEMO>/);
});
test('PR #105: non-status maintenance, draft and practice banners retain their own colors',()=>{
 const controls=[
  {publication:{maintenanceChange:true},label:'HORARIO ACTUALIZADO POR MANTENIMIENTO',background:'#fff0f0',border:'#b4232d',color:'#8f1820'},
  {publication:{draft:true},label:'BORRADOR PARA DIRECCIÓN',background:'#fff3cd',border:'#edcf6e'},
  {publication:{practice:true},label:'SIMULACIÓN DE REUNIÓN',background:'#fff3cd',border:'#edcf6e'}
 ];
 for(const control of controls){
  const publication={...statusPublication('operativo'),notificationType:undefined,...control.publication};
  const message=mail.message(publication,'sender@example.test','director@example.test'),banner=paragraph(message.html,control.label);
  assert.equal(banner.styles.background,control.background);assert.equal(banner.styles.border,'1px solid '+control.border);assert.equal(banner.styles.color,control.color);
  assert.doesNotMatch(message.html,/ALERTA OPERATIVA/);
 }
 const ordinary=mail.message({...statusPublication('grounded'),notificationType:undefined},'sender@example.test','director@example.test');
 assert.doesNotMatch(ordinary.html,/ALERTA OPERATIVA|HORARIO ACTUALIZADO POR MANTENIMIENTO|BORRADOR PARA DIRECCIÓN|SIMULACIÓN DE REUNIÓN/);
});
function recipientFixture(){
 const assigned=role=>({role,assignedAt:now});
 const accounts={pilot:assigned('Piloto'),mechanic:assigned('  mEcÁnIcO  '),otherDirector:assigned('Director'),student:assigned('Estudiante'),manager:assigned('Gerente'),admin:assigned('Administrativo'),accounting:assigned('Contabilidad'),unassigned:{role:'Piloto'},merged:{...assigned('Piloto'),mergedInto:'pilot'},disabled:assigned('Piloto'),unverified:assigned('Mecánico'),missing:assigned('Piloto'),invalid:assigned('Piloto')};
 const users=Object.fromEntries(['director',...Object.keys(accounts)].map(uid=>[uid,{email:uid+'@example.test',emailVerified:true}]));
 users.pilot.email='PILOT@EXAMPLE.TEST';users.disabled.disabled=true;users.unverified.emailVerified=false;users.invalid.email='not-an-email';delete users.missing;
 const lookedUp=[],auth={getUser:async uid=>{lookedUp.push(uid);if(!users[uid])throw Error('missing fictitious user');return users[uid];},listUsers:async()=>{assert.fail('status alerts and drafts must not enumerate practice recipients');}};
 return {accounts,users,lookedUp,auth};
}
for(const expected of statusCases)test('PR #105: '+expected.status+' preserves recipient roles, explicit lists and account exclusions',async()=>{
 const publication=statusPublication(expected.status),f=recipientFixture();
 publication.pilotRecipients.push('PILOT@EXAMPLE.TEST','pilot-list@example.test','invalid-address');
 publication.mechanicRecipients.push('MECHANIC@EXAMPLE.TEST','PILOT-LIST@EXAMPLE.TEST');
 const before=structuredClone(publication);
 const targets=await mail.recipients(publication,f.accounts,f.auth,'director');
 assert.deepEqual(targets,['director@example.test','mechanic-list@example.test','mechanic@example.test','otherdirector@example.test','pilot-list@example.test','pilot@example.test'].sort());
 // These exclusions exercise account lookup; explicit lists have a separate contract.
 assert.deepEqual(f.lookedUp.sort(),['director','disabled','invalid','mechanic','missing','otherDirector','pilot','unverified'].sort());
 assert.deepEqual(publication,before,'selecting recipients does not change permissions');
});
test('PR #105: explicit directory recipients remain independent of account eligibility',async()=>{
 const publication=statusPublication('mantenimiento'),f=recipientFixture();
 publication.pilotRecipients.push('disabled@example.test','student@example.test');
 const targets=await mail.recipients(publication,f.accounts,f.auth,'director');
 assert.ok(targets.includes('disabled@example.test'));assert.ok(targets.includes('student@example.test'));
 // Existing behavior: explicit pilot/mechanic lists validate addresses, not account roles.
 // Color regression tests must not silently change this delivery policy.
});
test('PR #105: drafts remain Director-only and do not fall back to broader recipients',async()=>{
 const publication={...statusPublication('operativo'),id:'draft-2026-12-01',notificationType:undefined,draft:true};
 for(const condition of ['valid','disabled','unverified','missing','no-director']){
  const f=recipientFixture();
  if(condition==='disabled')f.users.director.disabled=true;
  if(condition==='unverified')f.users.director.emailVerified=false;
  if(condition==='missing')delete f.users.director;
  const targets=await mail.recipients(publication,f.accounts,f.auth,condition==='no-director'?undefined:'director');
  assert.deepEqual(targets,condition==='valid'?['director@example.test']:[],condition);
  assert.deepEqual(f.lookedUp,condition==='no-director'?[]:['director']);
 }
});
function memoryDeliveryDatabase(){
 const receipts=new Map();
 return {receipts,db:{ref(path){return {transaction:async update=>{
  const old=receipts.get(path)??null,next=update(structuredClone(old));
  if(next===undefined)return {committed:false,snapshot:{val:()=>structuredClone(old)}};
  receipts.set(path,structuredClone(next));return {committed:true,snapshot:{val:()=>structuredClone(next)}};
 }};}}};
}
for(const expected of statusCases)test('PR #105: '+expected.status+' delivery uses the correct banner and remains idempotent with in-memory transport',async()=>{
 const publication=statusPublication(expected.status);delete publication.flights;
 const f=recipientFixture(),targets=await mail.recipients(publication,f.accounts,f.auth,'director'),{db,receipts}=memoryDeliveryDatabase(),sent=[];
 const delivery={db,event:{params:{publicationId:publication.id},data:{val:()=>publication}},from:'sender@example.test',recipients:targets,send:async message=>{sent.push(message);return {accepted:[message.to]};},now:()=>1000};
 await mail.deliver(delivery);
 assert.deepEqual(sent.map(message=>message.to),targets);
 for(const message of sent)assertStatusBanner(message,expected);
 assert.equal(receipts.size,targets.length);
 for(const receipt of receipts.values()){assert.equal(receipt.status,'sent');assert.equal(receipt.code,'smtp-accepted');assert.equal(receipt.attempts,1);}
 await mail.deliver(delivery);
 assert.equal(sent.length,targets.length,'reprocessing the same fictitious event does not send again');
 for(const receipt of receipts.values())assert.equal(receipt.attempts,1);
});
