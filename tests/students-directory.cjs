'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

test('Estudiantes / Clientes shows additional system accounts and pilot or staff dossiers in the alphabetical list',()=>{
 const ui=fs.readFileSync(require.resolve('../students.js'),'utf8');
 assert.match(ui,/schoolRequest\('directory-users'/);
 assert.match(ui,/for\(const pilot of list\(previewData\.pilotos\)\)/);
 assert.match(ui,/for\(const person of list\(school\.personnel\)\)/);
 assert.match(ui,/Usuarios del sistema/);
 assert.match(ui,/systemUsers\(school\)\.filter/);
 assert.match(ui,/const represented=representedDirectoryDossiers\(school\)/);
 assert.match(ui,/return unique\.sort\(comparePersonNames\)/);
});

test('only dossiers actually shown in the selected directory suppress a system user',()=>{
 const ui=fs.readFileSync(require.resolve('../students.js'),'utf8'),helper=ui.match(/function representedDirectoryDossiers\(school\)\{[\s\S]*?\n\}/)?.[0];
 assert.ok(helper,'directory representation helper exists');
 const list=value=>Array.isArray(value)?value:[],select=new Function('list','view','stageFilter','query',helper+';return representedDirectoryDossiers;');
 const school={students:[
  {id:'former-pilot',name:'Piloto Antiguo',directoryKind:'pilot',stage:'Retirado',email:'pilot@example.test'},
  {id:'student-visible',name:'Ana Estudiante',directoryKind:'student',stage:'Matriculado',email:'ana@example.test'},
  {id:'student-filtered',name:'Beatriz Estudiante',directoryKind:'student',stage:'Interesado',email:'beatriz@example.test'}
 ],registry:{clients:[{id:'client-visible',name:'Cliente Activo',email:'client@example.test'}]}};
 let represented=select(list,'students','Matriculado','') (school);
 assert.deepEqual(represented.map(row=>row.record.id),['student-visible'],'hidden former student dossiers do not suppress the corresponding system account');
 represented=select(list,'clients','','') (school);
 assert.deepEqual(represented.map(row=>row.record.id),['client-visible'],'the client directory only suppresses users whose client dossier is displayed');
 represented=select(list,'students','','beatriz') (school);
 assert.deepEqual(represented.map(row=>row.record.id),['student-filtered'],'search-filtered student dossiers remain represented only while visible');
});

test('all-user directory endpoint is Director-only and reads auth pages without synchronizing account data',()=>{
 const api=fs.readFileSync(require.resolve('../functions/index.js'),'utf8');
 const action=api.match(/if\(action==='directory-users'\)\{([\s\S]*?)\n \}/)?.[1]||'';
 assert.match(action,/if\(!isDirector\)/);
 assert.match(action,/db\.ref\('accountRequests'\)\.get\(\)/);
 assert.match(action,/getAuth\(\)\.listUsers/);
 assert.doesNotMatch(action,/syncAccount|transaction\(/,'listing users must remain read-only');
});

test('pilot dossiers appear as client candidates without duplicate client records',()=>{
 const ui=fs.readFileSync(require.resolve('../students.js'),'utf8'),helper=ui.match(/function pilotClientCandidates\(school\)\{[\s\S]*?\n\}/)?.[0];
 assert.ok(helper,'pilot candidate helper exists');
 const list=value=>Array.isArray(value)?value:[],compare=(a,b)=>String(a.name).localeCompare(String(b.name),'es');
 const select=new Function('list','previewData','comparePersonNames',helper+';return pilotClientCandidates;');
 const pilots=[
  {id:'pilot-z',nombre:'Zoe Piloto',email:'zoe@example.test',identity:'DOC-Z'},
  {id:'pilot-email',nombre:'Piloto ya cliente',email:'client@example.test',identity:'DOC-E'},
  {id:'pilot-id',nombre:'Piloto con cédula repetida',email:'other@example.test',identity:'DOC-C'},
  {id:'pilot-linked',nombre:'Piloto vinculado',email:'linked@example.test',identity:'DOC-L'},
  {id:'pilot-a',nombre:'Ana Piloto',email:'ana@example.test',identity:'DOC-A'}
 ];
 const candidates=select(list,{pilotos:pilots},compare)({registry:{clients:[
  {id:'existing-email',email:'CLIENT@example.test'},
  {id:'existing-identity',identity:'DOC-C'},
  {id:'existing-link',pilotId:'pilot-linked'}
 ]}});
 assert.deepEqual(candidates.map(row=>row.id),['pilot-a','pilot-z']);
 assert.match(ui,/Crear expediente de cliente/);
 assert.match(ui,/nuevo estado de cuenta empezará sin cargos ni pagos/);
});

test('pilot dossiers always appear in the student directory and the search filters them by name',()=>{
 const ui=fs.readFileSync(require.resolve('../students.js'),'utf8'),helper=ui.match(/function pilotDossiersHtml\(search='?'?\)\{[\s\S]*?\n\}/)?.[0];
 assert.ok(helper,'student pilot directory renderer exists');
 const list=value=>Array.isArray(value)?value:[],esc=value=>String(value||''),compare=(a,b)=>String(a.name).localeCompare(String(b.name),'es');
 const render=new Function('list','esc','comparePersonNames','previewData','systemUsers','data',helper+';return pilotDossiersHtml;')(
  list,esc,compare,{pilotos:[{id:'pilot-rafael',nombre:'Rafael Bárcenas'},{id:'pilot-ana',nombre:'Ana Piloto'}]},()=>[
   {id:'pilot-rafael',recordId:'pilot-rafael',name:'Rafael Bárcenas',email:'rafael@example.test',role:'Piloto'},
   {id:'pilot-ana',recordId:'pilot-ana',name:'Ana Piloto',email:'ana@example.test',role:'Piloto'}
  ],()=>({})
 );
 const html=render('rafael');
 assert.match(html,/Rafael Bárcenas/);
 assert.doesNotMatch(html,/Ana Piloto/);
 assert.match(render('rafael@example.test'),/Rafael Bárcenas/,'the advertised email search keeps the pilot dossier visible');
 assert.doesNotMatch(render('rafael@example.test'),/Ana Piloto/);
 assert.match(ui,/Buscar estudiante o piloto/);
});

test('client-page role projection exposes only pilot names and preserves an explicit pilot link',()=>{
 const {nativeView}=require('../functions/native-view'),{normalize}=require('../functions/boxes');
 const policy=normalize({estudiantes:{actions:{view:true},boxes:{clients:{view:true}}}}),source={fleet:{},pilotos:[{id:'pilot-fixture',nombre:'Piloto Ficticio',email:'private@example.test',identity:'PRIVATE-DOC'}],school:{students:[],registry:{clients:[{id:'client-fixture',name:'Cliente Ficticio',email:'private@example.test',identity:'PRIVATE-DOC'}]}}};
 const view=nativeView(source,{role:'Gerente'},policy,'estudiantes').data;
 assert.deepEqual(view.pilotos,[{id:'pilot-fixture',nombre:'Piloto Ficticio'}]);
 assert.equal(view.school.registry.clients[0].pilotId,'pilot-fixture');
 assert.equal(view.school.registry.clients[0].identity,'PRIVATE-DOC','users with client dossier permission can see the client record fields');
 assert.equal(view.pilotos[0].email,undefined);
 const student=nativeView(source,{role:'Estudiante'},policy,'estudiantes').data;
 assert.deepEqual(student.pilotos,[],'student accounts must not enumerate pilot dossiers');
});

test('a role with access to Estudiantes sees pilots without needing the Clients sub-permission',()=>{
 const {nativeView}=require('../functions/native-view'),{normalize}=require('../functions/boxes');
 const policy=normalize({estudiantes:{actions:{view:true},boxes:{personal:{view:true}}}}),source={fleet:{},pilotos:[{id:'pilot-rafael',nombre:'Rafael Bárcenas',email:'private@example.test',identity:'PRIVATE-DOC'}],school:{students:[],registry:{clients:[]}}};
 const view=nativeView(source,{role:'Gerente'},policy,'estudiantes').data;
 assert.deepEqual(view.pilotos,[{id:'pilot-rafael',nombre:'Rafael Bárcenas'}]);
 assert.equal(view.pilotos[0].email,undefined);
});
