'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const Module=require('node:module');
const DIRECTOR_UID=require('../functions/role-ids').DIRECTOR_UID;
const errorLogs=[];let sendMail=async()=>({accepted:['pilot@example.test']});
const originalLoad=Module._load;
Module._load=function(request,parent,isMain){
 if(request==='firebase-admin/auth')return {getAuth:()=>({getUser:async uid=>{if(uid===DIRECTOR_UID)throw Error('fictional missing user');throw Error('unknown user');}})};
 if(request==='firebase-functions/logger')return {error:(message,fields)=>errorLogs.push({message,fields})};
 if(request==='nodemailer')return {createTransport:()=>({sendMail:message=>sendMail(message),close:()=>{}})};
 return originalLoad.call(this,request,parent,isMain);
};
const delivery=require('../functions/itinerary-email-delivery');
const config=JSON.stringify({from:'sender@example.test',host:'smtp.example.test',port:587,user:'sender',password:'fictional'});
function database(seed={}){
 let root=structuredClone(seed);
 const parts=path=>String(path||'').split('/').filter(Boolean);
 const read=path=>{let value=root;for(const part of parts(path)){if(value==null)return undefined;value=value[part];}return value===undefined?undefined:structuredClone(value);};
 const write=(path,value)=>{const keys=parts(path);if(!keys.length){root=value===null?{}:structuredClone(value);return;}let target=root;for(const key of keys.slice(0,-1)){if(!target[key]||typeof target[key]!=='object')target[key]={};target=target[key];}if(value===null)delete target[keys.at(-1)];else target[keys.at(-1)]=structuredClone(value);};
 const ref=path=>({
  child:key=>ref([path,key].filter(Boolean).join('/')),
  get:async()=>({val:()=>read(path)}),
  set:async value=>write(path,value),
  remove:async()=>write(path,null),
  transaction:async updater=>{const old=read(path),next=updater(structuredClone(old));if(next===undefined)return {committed:false,snapshot:{val:()=>read(path)}};write(path,next);return {committed:true,snapshot:{val:()=>read(path)}};}
 });
 return {ref,value:read};
}
function publication(){return {id:'publication-2026-12-19',date:'2026-12-19',flights:[],pilotRecipients:['pilot@example.test']};}
function seed(pub,queue){return {accountRequests:{},dashboard:{itineraryEmailOutbox:{[pub.id]:pub}},...(queue?{itineraryEmailRetryQueue:{[pub.id]:queue}}:{})};}
const recipientKey=createHash('sha256').update('pilot@example.test').digest('hex');

test('transient SMTP connection failure is queued for at least 30 minutes with sanitized diagnostics',async()=>{
 errorLogs.length=0;sendMail=async()=>{const error=Error('fictional connection timeout');error.code='ETIMEDOUT';error.command='CONN';error.syscall='connect';throw error;};
 const pub=publication(),db=database(seed(pub)),startedAt=Date.now();
 const result=await delivery.processPublication(db,pub,config);
 assert.equal(result.pending,true);
 const retry=db.value('itineraryEmailRetryQueue/'+pub.id),receipt=db.value('itineraryEmailDeliveries/'+pub.id+'/'+recipientKey);
 assert.equal(retry.status,'pending');assert.ok(retry.nextAttemptAt>=startedAt+30*60*1000);assert.ok(retry.nextAttemptAt<startedAt+30*60*1000+5000);
 assert.equal(receipt.status,'retry');assert.equal(receipt.code,'smtp-connection');assert.ok(receipt.nextAttemptAt>=startedAt+30*60*1000);
 assert.ok(db.value('dashboard/itineraryEmailOutbox/'+pub.id));
 assert.ok(errorLogs.some(row=>row.fields?.smtpErrorCode==='ETIMEDOUT'&&row.fields?.syscall==='connect'));
});

test('due retry sends once, clears its queue and retains the accepted receipt',async()=>{
 errorLogs.length=0;let sends=0;sendMail=async()=>{sends++;return {accepted:['pilot@example.test']};};
 const pub=publication(),db=database(seed(pub,{status:'pending',nextAttemptAt:Date.now()-1,attempts:1}));
 const processed=await delivery.retryDue(db,()=>config);
 assert.equal(processed,1);assert.equal(sends,1);
 assert.equal(db.value('itineraryEmailDeliveries/'+pub.id+'/'+recipientKey).status,'sent');
 assert.equal(db.value('itineraryEmailRetryQueue/'+pub.id),undefined);
 assert.equal(db.value('dashboard/itineraryEmailOutbox/'+pub.id),undefined);
 assert.equal(await delivery.retryDue(db,()=>config),0);assert.equal(sends,1);
});

test('expired worker claim is recovered without resending an ambiguous SMTP operation',async()=>{
 errorLogs.length=0;let sends=0;sendMail=async()=>{sends++;return {accepted:['pilot@example.test']};};
 const pub=publication(),now=Date.now(),root=seed(pub,{status:'processing',nextAttemptAt:now-12*60*1000,claimedAt:now-12*60*1000,claimToken:'stale-token',attempts:1});
 root.itineraryEmailDeliveries={[pub.id]:{[recipientKey]:{status:'sending',attempts:1,token:'smtp-token',startedAt:now-5*60*1000}}};
 const db=database(root),processed=await delivery.retryDue(db,()=>config);
 assert.equal(processed,1);assert.equal(sends,0);
 assert.equal(db.value('itineraryEmailDeliveries/'+pub.id+'/'+recipientKey).status,'review');
 assert.equal(db.value('itineraryEmailRetryQueue/'+pub.id),undefined);
 assert.equal(db.value('dashboard/itineraryEmailOutbox/'+pub.id),undefined);
});
