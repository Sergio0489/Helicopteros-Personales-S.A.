'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {catalog}=require('../functions/boxes');

const policy={aeronaves:{actions:{view:true},areas:{'Información y estatus':true},boxes:{status:{view:true}}}};
const data={fleet:{HP_1784:{status:'operativo'}},school:{accessConfiguration:{roles:{Gerente:policy}}}};
let root={operation:'op-1',revision:1,payload:JSON.stringify(data)};
const account={email:'manager@example.test',role:'Gerente',assignedAt:'assigned',verified:true,syncedOperation:'op-1',syncVersion:5,syncedRole:'Gerente',profile:{name:'Usuario ficticio'}};
const reads={dashboard:0,payload:0,operation:0};
const user={uid:'fictional-manager',email:account.email,emailVerified:true,disabled:false,displayName:'Usuario ficticio'};
const db={ref(path){return {get:async()=>{
 if(path==='accountRequests/'+user.uid)return {val:()=>account};
 if(path==='dashboard/operation'){reads.operation++;return {val:()=>root.operation};}
 if(path==='dashboard'){reads.dashboard++;return {val:()=>structuredClone(root)};}
 if(path==='dashboard/payload'){reads.payload++;return {val:()=>root.payload};}
 throw Error('Unexpected database path: '+path);
}};}};
const endpointExports={};
vm.runInNewContext(fs.readFileSync(__dirname+'/../functions/index.js','utf8'),{
 exports:endpointExports,
 require:id=>({'firebase-functions/v2/https':{onRequest:(options,handler)=>handler},'firebase-admin/app':{initializeApp(){}},'firebase-admin/auth':{getAuth:()=>({verifyIdToken:async()=>({uid:user.uid}),getUser:async()=>user})},'firebase-admin/database':{getDatabase:()=>db}}[id]||require(id.startsWith('./')?'../functions/'+id.slice(2):id)),
 console,
});
async function call(){
 let status=200,reply;
 await endpointExports.accountRegistration({method:'POST',headers:{authorization:'Bearer fixture-token'},body:{action:'access',page:'aeronaves',layout:'main'}},{set(){},status(code){status=code;return this;},json(value){reply=value;},end(){}});
 return {status,reply};
}

(async()=>{
 assert(catalog.aeronaves.some(box=>box.id==='status'));
 const first=await call();
 assert.equal(first.status,200,JSON.stringify(first.reply));
 assert.equal(first.reply.native.data.fleet.HP_1784.status,'operativo');
 assert.deepEqual(reads,{dashboard:1,payload:0,operation:1});
 const second=await call();
 assert.equal(second.status,200);
 assert.equal(second.reply.native.data.fleet.HP_1784.status,'operativo');
 assert.deepEqual(reads,{dashboard:1,payload:0,operation:2});
 root={...root,operation:'op-2',payload:JSON.stringify({...data,fleet:{HP_1784:{status:'mantenimiento'}}})};
 account.syncedOperation='op-2';
 const updated=await call();
 assert.equal(updated.status,200);
 assert.equal(updated.reply.native.data.fleet.HP_1784.status,'mantenimiento');
 assert.deepEqual(reads,{dashboard:2,payload:0,operation:3});
 console.log('PASS access uses one full read per operation and refreshes after permission/data revisions');
})().catch(error=>{console.error(error);process.exitCode=1;});
