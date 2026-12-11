'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../cloud.js'),'utf8');
const start=source.indexOf('async function dashboardOperationChanged()');
const end=source.indexOf('function confirmLeaving()',start);
assert(start>=0&&end>start,'load the real dashboard refresh guards');
const refreshSource=source.slice(start,end);
const clone=value=>structuredClone(value);

function harness({nextOperation='fictional-operation-1',after={}}={}){
 const before={fleet:{Fictional_001:{status:'operativo'}},pilotos:[],itinerarios:[],undoFleet:{},school:{accessConfiguration:{roles:{Piloto:{itinerario:{actions:{view:true}}}}},students:[]}};
 const next={...clone(before),...clone(after)};
 const envelope={schemaVersion:1,revision:2,operation:nextOperation,payload:JSON.stringify(next)};
 const calls=[];
 const context={
  window:{hasDraftChanges:()=>false,PilotDossiers:{refresh(){}},School:{refresh(){}},SchoolInformation:{refresh(){}},CharterInformation:{refresh(){}}},
  appLoaded:true,cloudBusy:false,cloudBlocked:false,profileDirty:false,cloudOperation:'fictional-operation-0',
  cloudVersion:1,cloudETag:'fictional-etag-1',lastCloudPayload:JSON.stringify(before),previewData:clone(before),
  pilotosData:[],flightsData:[],isDirectorUser:()=>true,validateBackup:value=>value,structuredClone,
  renderPilotos(){},updatePilotDropdown(){},buildResumen(){},renderDailySchedule(){},
  cloudRequest:async(method,body,etag,options={})=>{
   calls.push(options.path||'dashboard');
   return options.path==='/operation'?{value:nextOperation}:{value:clone(envelope),etag:'fictional-etag-2'};
  }
 };
 vm.createContext(context);
 vm.runInContext(refreshSource,context,{filename:'cloud.js:egress-guards'});
 return {context,calls,before,next};
}

test('unchanged dashboard marker avoids downloading the full payload for both refresh paths',async()=>{
 for(const action of ['refreshAccountDossiers','syncItineraryCloud']){
  const {context,calls}=harness({nextOperation:'fictional-operation-0'});
  assert.equal(await context.window[action](),true);
  assert.deepEqual(calls,['/operation'],action+' should read only the small operation marker');
 }
});

test('changed marker fetches and merges only the data each refresh path already accepts',async()=>{
 const pilot={id:'fictional-pilot-1',nombre:'Piloto ficticio'};
 const dossier=harness({after:{pilotos:[pilot]}});
 assert.equal(await dossier.context.window.refreshAccountDossiers(),true);
 assert.deepEqual(dossier.calls,['/operation','dashboard']);
 assert.equal(dossier.context.cloudOperation,'fictional-operation-1');
 assert.equal(dossier.context.pilotosData[0].id,pilot.id);

 const flight={id:'fictional-flight-1',fecha:'2026-12-12',piloto:'Piloto ficticio'};
 const itinerary=harness({after:{itinerarios:[flight]}});
 assert.equal(await itinerary.context.window.syncItineraryCloud(),true);
 assert.deepEqual(itinerary.calls,['/operation','dashboard']);
 assert.equal(itinerary.context.cloudOperation,'fictional-operation-1');
 assert.equal(itinerary.context.flightsData[0].id,flight.id);
});

test('marker changes that include unrelated aircraft changes still stop for manual refresh',async()=>{
 const changedAircraft={Fictional_001:{status:'grounded'}};
 const {context,calls}=harness({after:{fleet:changedAircraft}});
 assert.equal(await context.window.syncItineraryCloud(),false);
 assert.deepEqual(calls,['/operation','dashboard']);
 assert.equal(context.cloudOperation,'fictional-operation-0');
 assert.equal(context.previewData.fleet.Fictional_001.status,'operativo');
});
