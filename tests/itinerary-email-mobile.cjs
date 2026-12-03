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
