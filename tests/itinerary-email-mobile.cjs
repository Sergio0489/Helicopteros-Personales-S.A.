'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),mail=require('../functions/itinerary-email');
const colors=[{status:'operativo',label:'OPERATIVA',background:'#e8f5e9',border:'#2e7d32',color:'#1b5e20'},{status:'mantenimiento',label:'MANTENIMIENTO',background:'#fff8e1',border:'#f9a825',color:'#6d4c00'},{status:'grounded',label:'GROUNDED',background:'#fff0f0',border:'#b4232d',color:'#8f1820'}];
function publication(status){return {id:'aircraft-status-2026-12-03-mobile-'+status+'-001',date:'2026-12-03',notificationType:'aircraft-status',notificationRoles:['Director','Piloto','Mecánico'],pilotRecipients:['pilot-list@example.test'],mechanicRecipients:['mechanic-list@example.test'],aircraftStatus:{aircraft:'HP-FICTICIO-01',status,previous:status==='operativo'?'grounded':'operativo',restoring:status==='operativo'},flights:[]};}
for(const expected of colors)test('alerta '+expected.status+': conserva paleta aprobada y legibilidad móvil',()=>{
 const message=mail.message(publication(expected.status),'sender@example.test','director@example.test');
 const match=message.html.match(/<p class="hp-status-banner" style="([^"]*)">([\s\S]*?)<\/p>/);
 assert.ok(match,'banner con clase responsiva');
 const [,style,body]=match;
 assert.ok(style.includes('background:'+expected.background));
 assert.ok(style.includes('border:1px solid '+expected.border));
 assert.ok(style.includes('color:'+expected.color));
 assert.match(style,/overflow-wrap:anywhere/);assert.match(style,/word-wrap:break-word/);assert.match(style,/word-break:break-word/);
 assert.match(message.html,/class="hp-mail-title"/);assert.match(message.html,/@media\(max-width:480px\)/);
 assert.match(message.html,/font-size:20px!important/);assert.match(message.html,/padding:12px!important/);
 assert.ok(body.includes('HP-FICTICIO-01 · '+expected.label));
});
test('alerta mantiene destinatarios aprobados y excluye estudiantes',async()=>{
 const pub=publication('mantenimiento'),now='2026-12-03T09:00:00-05:00';
 const accounts={director:{role:'Director',assignedAt:now},pilot:{role:'Piloto',assignedAt:now},mechanic:{role:'Mecánico',assignedAt:now},student:{role:'Estudiante',assignedAt:now},former:{role:'Mecánico',mergedInto:'mechanic'}};
 const users={director:{email:'director@example.test',emailVerified:true},pilot:{email:'pilot@example.test',emailVerified:true},mechanic:{email:'mechanic@example.test',emailVerified:true},student:{email:'student@example.test',emailVerified:true},former:{email:'former@example.test',emailVerified:true}};
 const targets=await mail.recipients(pub,accounts,{getUser:async id=>{if(!users[id])throw Error('missing');return users[id];}},'director');
 assert.deepEqual(targets,['director@example.test','mechanic-list@example.test','mechanic@example.test','pilot-list@example.test','pilot@example.test'].sort());
});
function groundedPublication(kind,stage='D-2'){
 const reminder=kind==='reminder',date='2026-12-07',aircraft='HP1186';
 return {id:reminder?'grounded-reminder-'+date+'-'+stage.replace('-','')+'-1234567890abcdef':'grounded-cancellation-'+date+'-1234567890abcdef12',date,notificationType:reminder?'grounded-flight-reminder':'grounded-flight-cancellation',notificationRoles:reminder?['Director','Mecánico']:['Director','Piloto','Mecánico'],pilotRecipients:reminder?[]:['pilot@example.test'],mechanicRecipients:['mechanic@example.test'],groundedReminder:reminder?{aircraft,stage,dayOffset:Number(stage.slice(2)),flightDate:date}:undefined,groundedCancellation:reminder?undefined:{aircraft,flightDate:date,reason:'Cancelado automáticamente: HP1186 seguía GROUNDED a las 8:15 p. m.'},flights:[{aircraft,model:'Navajo Panther · PA 31',aircraftStatus:'grounded',start:'08:00',end:'10:00',type:'Socio',pilot:reminder?'':'Piloto Uno'}]};
}
for(const stage of ['D-2','D-1'])test('recordatorio '+stage+' pide confirmar GROUNDED en rojo y se adapta a móvil',()=>{
 const message=mail.message(groundedPublication('reminder',stage),'sender@example.test','director@example.test');
 assert.match(message.subject,new RegExp('ALERTA GROUNDED · '+stage+' · HP1186'));
 assert.match(message.text,/Confirmen si continúa GROUNDED o si ya fue liberada/);
 const banner=message.html.match(/<p class="hp-status-banner" style="([^"]*)">([\s\S]*?)<\/p>/);assert.ok(banner);
 assert.match(banner[1],/background:#fff0f0/);assert.match(banner[1],/border:1px solid #b4232d/);assert.match(banner[1],/color:#8f1820/);
 assert.match(banner[2],new RegExp('ALERTA GROUNDED · '+stage+' · HP1186'));assert.match(message.html,/@media\(max-width:480px\)/);
});
test('cancelación usa alerta roja y el mensaje explica el motivo automático',()=>{
 const publication=groundedPublication('cancellation');publication.groundedCancellation.reason='Cancelado automáticamente: la aeronave HP1186 seguía GROUNDED a las 8:15 p. m.';const message=mail.message(publication,'sender@example.test','pilot@example.test');
 assert.match(message.subject,/ALERTA ROJA · VUELO CANCELADO · HP1186/);assert.match(message.text,/cancelado automáticamente a las 8:15 p\. m\./);assert.match(message.text,/HP1186 seguía GROUNDED/);assert.match(message.text,/no debe realizarse/);
 assert.match(message.html,/ALERTA ROJA · VUELO CANCELADO POR ESTADO DE AERONAVE/);assert.match(message.html,/background:#fff0f0;border:1px solid #b4232d;color:#8f1820/);assert.match(message.html,/@media\(max-width:480px\)/);
});
test('reminder recipients include Directors and mechanics but not pilots or students',async()=>{
 const pub=groundedPublication('reminder'),now='2026-12-05T09:00:00-05:00';
 const accounts={director:{role:'Director',assignedAt:now},pilot:{role:'Piloto',assignedAt:now},mechanic:{role:'Mecánico',assignedAt:now},student:{role:'Estudiante',assignedAt:now}};
 const users={director:{email:'director@example.test',emailVerified:true},pilot:{email:'pilot-account@example.test',emailVerified:true},mechanic:{email:'mechanic-account@example.test',emailVerified:true},student:{email:'student@example.test',emailVerified:true}};
 const targets=await mail.recipients(pub,accounts,{getUser:async id=>{if(!users[id])throw Error('missing');return users[id];}},'director');
 assert.deepEqual(targets,['director@example.test','mechanic-account@example.test','mechanic@example.test'].sort());
});
test('cancellation recipients include Directors, mechanics, and every pilot but not students',async()=>{
 const pub=groundedPublication('cancellation'),now='2026-12-05T09:00:00-05:00';
 const accounts={director:{role:'Director',assignedAt:now},pilot:{role:'Piloto',assignedAt:now},mechanic:{role:'Mecánico',assignedAt:now},student:{role:'Estudiante',assignedAt:now}};
 const users={director:{email:'director@example.test',emailVerified:true},pilot:{email:'pilot-account@example.test',emailVerified:true},mechanic:{email:'mechanic-account@example.test',emailVerified:true},student:{email:'student@example.test',emailVerified:true}};
 const targets=await mail.recipients(pub,accounts,{getUser:async id=>{if(!users[id])throw Error('missing');return users[id];}},'director');
 assert.deepEqual(targets,['director@example.test','mechanic-account@example.test','mechanic@example.test','pilot-account@example.test','pilot@example.test'].sort());
});
test('grounded reminder and cancellation outbox IDs pass the idempotent delivery validator',async()=>{
 const records=new Map(),db={ref(path){return {transaction:async update=>{const old=records.get(path)||null,next=update(structuredClone(old));if(next===undefined)return {committed:false,snapshot:{val:()=>old}};if(next===null)records.delete(path);else records.set(path,next);return {committed:true,snapshot:{val:()=>next}};}};}};
 for(const publication of [groundedPublication('reminder','D-2'),groundedPublication('cancellation')]){
  const event={data:{val:()=>publication},params:{publicationId:publication.id}},sent=[];
  await mail.deliver({db,event,from:'sender@example.test',recipients:['director@example.test'],send:async message=>{sent.push(message);return {accepted:[{address:'director@example.test'}]};}});
  assert.equal(sent.length,1);assert.equal(sent[0].subject.includes('CANCELADO'),publication.notificationType==='grounded-flight-cancellation');
  assert.equal(mail.deliverySummary(publication.id,publication,['director@example.test'],{},'known').kind,publication.notificationType);
 }
});
