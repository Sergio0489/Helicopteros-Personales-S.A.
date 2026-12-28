'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../registro.js'), 'utf8');
const start = source.indexOf('function deleteEntry(id){'), end = source.indexOf('function nextBook(', start);
assert.ok(start >= 0 && end > start, 'load the production deletion handler');
const deleteHandler = source.slice(start, end);

function harness(firstError, secondError = null) {
  const original = {id:'entry-fictional', aircraft:'HP-880BL', book:'2202', personName:'Persona Ficticia',
    hours100:200, createdAt:new Date().toISOString(), bookStatus:'flown'};
  const initial = {school:{registry:{entries:[structuredClone(original)]}}};
  const fresh = {school:{registry:{entries:[structuredClone(original)]}, concurrentNote:'Cambio ficticio ajeno'}};
  let callback, attempt = 0;
  const calls = {prepared:[], rebased:[], commits:[], refreshed:0, redraws:0};
  let context;
  context = {
    window:{School:{modal(_title,_body,handler){callback=handler;},verifyDeletionKey:async()=>true},
      refreshRegistryDeletionSnapshot:async expected=>{calls.rebased.push(structuredClone(expected));context.previewData=structuredClone(fresh);return structuredClone(fresh);}},
    registry:data=>(data||context.previewData).school.registry, fleet:[{reg:'HP-880BL'}], aircraftDirty:new Set(),
    deletionNeedsKey:()=>false, equipmentName:value=>value, esc:value=>String(value), flightHours:value=>(value/100).toFixed(2),
    field:()=>'', prepareDeletion:(data,id)=>{calls.prepared.push({data:structuredClone(data),id});return {next:{...structuredClone(data),deleted:id},idx:0};},
    commitRegistryPreview:async(next,afterCommit,_alreadyCommitted,options)=>{
      calls.commits.push({next:structuredClone(next),options});attempt++;
      const error=attempt===1?firstError:secondError;
      if(error)throw error;
      afterCommit?.();return true;
    }, refreshAircraft:()=>{calls.refreshed++;}, renderHistory:()=>{calls.redraws++;}, alert:()=>{}, pending:false,
    previewData:structuredClone(initial),
  };
  vm.createContext(context);vm.runInContext(deleteHandler,context,{filename:'registro.js:deleteEntry'});
  return {context,calls,run:async()=>{context.deleteEntry(original.id);assert.equal(typeof callback,'function');return callback({deletionKey:''});}};
}

test('the production delete handler rebases a stale version once and recomputes deletion on the fresh snapshot', async()=>{
  const stale=Error('Los datos cambiaron. Actualiza antes de guardar.');stale.status=409;
  const h=harness(stale);await h.run();
  assert.equal(h.calls.commits.length,2);
  assert.equal(h.calls.prepared.length,2);
  assert.equal(h.calls.prepared[0].data.school.registry.entries[0].id,'entry-fictional');
  assert.equal(h.calls.prepared[1].data.school.concurrentNote,'Cambio ficticio ajeno');
  assert.deepEqual(h.calls.rebased,[h.calls.prepared[0].data.school.registry.entries[0]]);
  assert.equal(h.calls.commits[1].options.throwOnError,true);
  assert.equal(h.calls.refreshed,1);assert.equal(h.calls.redraws,1);
});

test('the production delete handler shows a domain rejection instead of replacing it with a generic error', async()=>{
  const rejection=Error('Las lecturas TAC no coinciden con el historial.');rejection.status=409;
  const h=harness(rejection);
  await assert.rejects(h.run(),/Las lecturas TAC no coinciden con el historial/);
  assert.equal(h.calls.commits.length,1);
  assert.equal(h.calls.rebased.length,0);
  assert.equal(h.calls.refreshed,0);
});
