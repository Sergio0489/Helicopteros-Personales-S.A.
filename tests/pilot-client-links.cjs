'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {normalize}=require('../functions/boxes');
const {applyChanges}=require('../functions/box-write');

const policy=normalize({estudiantes:{actions:{view:true,edit:true},boxes:{clients:{view:true,edit:true}}}});
const director={uid:'director-fixture',role:'Director'};
const manager={uid:'manager-fixture',role:'Gerente'};
function source(){return {fleet:{},pilotos:[{id:'pilot-fixture',nombre:'Piloto Ficticio',email:'pilot@example.test',identity:'TEST-PILOT',celular:'TEST-PHONE'}],school:{students:[],personnel:[],registry:{clients:[],entries:[]},identityLinks:{}}};}
function afterWithClient(before,{link=true,pilotId='pilot-fixture'}={}){
 const after=structuredClone(before),client={id:'client-fixture',name:'Piloto Ficticio',email:'pilot@example.test',identity:'TEST-PILOT',phone:'TEST-PHONE',address:'',notes:'',createdAt:'2026-12-21T12:00:00.000Z',createdDate:'2026-12-21',flights:[],payments:[],pilotId};
 after.school.registry.clients.push(client);
 if(link)after.school.identityLinks['person-client-fixture']={records:[{kind:'pilot',id:pilotId},{kind:'client',id:client.id}],linkedAt:'2026-12-21T12:00:00.000Z'};
 return after;
}

test('Director can create a zero-balance client dossier linked to its pilot and preserve both dossiers',()=>{
 const before=source(),after=afterWithClient(before),saved=applyChanges(before,before,after,policy,director).data;
 assert.equal(saved.pilotos.length,1);assert.equal(saved.pilotos[0].id,'pilot-fixture');
 assert.deepEqual(saved.school.registry.clients[0].payments,[]);assert.deepEqual(saved.school.registry.clients[0].flights,[]);
 assert.equal(saved.school.registry.clients[0].pilotId,'pilot-fixture');
 assert.deepEqual(saved.school.identityLinks['person-client-fixture'].records,[{kind:'pilot',id:'pilot-fixture'},{kind:'client',id:'client-fixture'}]);
});

test('client editors cannot create or alter pilot links, even with client edit access',()=>{
 const before=source(),after=afterWithClient(before);
 assert.throws(()=>applyChanges(before,before,after,policy,manager),/Solo Dirección puede vincular/);
 const existing=source();existing.school.registry.clients.push({id:'old-client',name:'Cliente Ficticio',flights:[],payments:[]});
 const changed=structuredClone(existing);changed.school.registry.clients[0].pilotId='pilot-fixture';
 assert.throws(()=>applyChanges(existing,existing,changed,policy,director),/solo se puede crear/);
});

test('server refuses an unlinked client, a missing pilot and changes to an existing identity group',()=>{
 const before=source();
 assert.throws(()=>applyChanges(before,before,afterWithClient(before,{link:false}),policy,director),/único grupo de identidad/);
 assert.throws(()=>applyChanges(before,before,afterWithClient(before,{pilotId:'missing-pilot'}),policy,director),/piloto existente/);
 const existing=source();existing.school.identityLinks['person-existing']={records:[{kind:'pilot',id:'pilot-fixture'},{kind:'student',id:'student-fixture'}],linkedAt:'2026-12-20T12:00:00.000Z'};
 const after=afterWithClient(existing,{link:false});after.school.identityLinks['person-existing'].records.push({kind:'client',id:'client-fixture'});
 assert.doesNotThrow(()=>applyChanges(existing,existing,after,policy,director));
 const tampered=structuredClone(after);tampered.school.identityLinks['person-existing'].records.pop();
 assert.throws(()=>applyChanges(existing,existing,tampered,policy,director),/único grupo de identidad/);
});
