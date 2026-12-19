'use strict';
const {randomUUID}=require('node:crypto');
const {getAuth}=require('firebase-admin/auth');
const logger=require('firebase-functions/logger');
const mail=require('./prospect-email');
const itineraryEmail=require('./itinerary-email');
const DIRECTOR_UID=require('./role-ids').DIRECTOR_UID;
const OUTBOX='dashboard/itineraryEmailOutbox';
const RETRY_QUEUE='itineraryEmailRetryQueue';
const RETRY_DELAY_MS=30*60*1000;
const CLAIM_LEASE_MS=10*60*1000;
const MAX_RETRIES=8;
const MAX_ITEMS_PER_RUN=1;

async function saveDeliveryStatus(db,id,publication,recipients){
 const snapshot=await db.ref('itineraryEmailDeliveries/'+id).get(),summary=itineraryEmail.deliverySummary(id,publication,recipients,snapshot.val()||{});
 if(!recipients.length){summary.reviewCount=1;summary.code='recipients-empty';}
 await db.ref('dashboard/itineraryEmailStatus/'+id).set(summary);
 return summary;
}
async function setDeliveryStatus(db,id,publication,fields){
 const ref=db.ref('dashboard/itineraryEmailStatus/'+id),current=(await ref.get()).val()||{};
 await ref.set({...current,id,date:publication?.date||current.date||'',kind:publication?.draft===true?'draft':current.kind||'publication',...fields,updatedAt:new Date().toISOString()});
}
function retryDiagnostics(error){
 const diagnostics={smtpErrorCode:String(error?.code||'').slice(0,40),errno:String(error?.errno||'').slice(0,40),syscall:String(error?.syscall||'').slice(0,40),command:String(error?.command||'').slice(0,32),responseCode:Number(error?.responseCode)||null};
 return Object.fromEntries(Object.entries(diagnostics).filter(([,value])=>value!==''&&value!==null));
}
async function updateRetry(db,id,nextAttemptAt,claimToken){
 const ref=db.ref(RETRY_QUEUE+'/'+id),now=Date.now();
 return ref.transaction(old=>{
  if(claimToken&&old?.claimToken!==claimToken)return;
  if(!claimToken&&old?.status==='processing'&&now-Number(old.claimedAt||now)<CLAIM_LEASE_MS)return;
  return {status:'pending',nextAttemptAt:Number(nextAttemptAt)||now+RETRY_DELAY_MS,attempts:Number(old?.attempts)||0,updatedAt:now};
 },undefined,false);
}
async function clearRetry(db,id,claimToken){
 const ref=db.ref(RETRY_QUEUE+'/'+id),now=Date.now();
 return ref.transaction(old=>{
  if(!old)return;
  if(claimToken&&old.claimToken!==claimToken)return;
  if(!claimToken&&old.status==='processing'&&now-Number(old.claimedAt||now)<CLAIM_LEASE_MS)return;
  return null;
 },undefined,false);
}
async function queueFollowups(db,publication){
 for(const followup of publication.followups||[]){
  if(!followup?.id)continue;
  await db.ref(OUTBOX+'/'+followup.id).transaction(old=>old||followup,undefined,false);
 }
}
async function processPublication(db,publication,rawConfig,claimToken){
 const id=publication?.id;
 if(!id||typeof id!=='string')throw Error('Evento de publicación del horario no válido.');
 let cfg;
 try{cfg=mail.smtpConfiguration(rawConfig);}catch(error){
  const nextAttemptAt=Date.now()+RETRY_DELAY_MS;
  await setDeliveryStatus(db,id,publication,{pendingCount:1,code:'smtp-configuration',nextAttemptAt});
  logger.error('La configuración SMTP requiere revisión antes del próximo intento.',{publicationId:id,code:'smtp-configuration'});
  await updateRetry(db,id,nextAttemptAt,claimToken);
  return {pending:true};
 }
 const accounts=(await db.ref('accountRequests').get()).val()||{},recipients=await itineraryEmail.recipients(publication,accounts,getAuth(),DIRECTOR_UID);
 if(!recipients.length){
  const summary=await saveDeliveryStatus(db,id,publication,recipients);
  logger.error('El aviso de horario no tiene destinatarios con correo válido.',{publicationId:id});
  await updateRetry(db,id,Date.now()+RETRY_DELAY_MS,claimToken);
  return {pending:true,summary};
 }
 const transport=require('nodemailer').createTransport(cfg.transport);let deliveryError=null;
 try{
  const event={data:{val:()=>publication},params:{publicationId:id}};
  try{await itineraryEmail.deliver({db,event,from:cfg.from,recipients,send:message=>transport.sendMail(message),report:(code,deliveryId,diagnostics)=>logger.error('Aviso de horario pendiente de revisión.',{code,deliveryId,...diagnostics})});}catch(error){deliveryError=error;}
  const summary=await saveDeliveryStatus(db,id,publication,recipients);
  if(deliveryError?.deliveryStage==='claim'){
   const nextAttemptAt=Date.now()+RETRY_DELAY_MS;
   summary.pendingCount=Math.max(1,summary.pendingCount||0);summary.code='delivery-claim';summary.nextAttemptAt=nextAttemptAt;
   await db.ref('dashboard/itineraryEmailStatus/'+id).set(summary);
   await updateRetry(db,id,nextAttemptAt,claimToken);
   logger.error('No se pudo reclamar un destinatario antes de SMTP; se reintentará automáticamente.',{publicationId:id,nextAttemptAt});
   return {pending:true,summary};
  }
  if(summary.pendingCount){
   const nextAttemptAt=summary.nextAttemptAt||Date.now()+RETRY_DELAY_MS;
   await updateRetry(db,id,nextAttemptAt,claimToken);
   logger.error('Entrega de horario programada para reintento.',{publicationId:id,nextAttemptAt});
   return {pending:true,summary};
  }
  if(deliveryError){
   logger.error('Entrega de horario requiere revisión manual.',{publicationId:id,...retryDiagnostics(deliveryError)});
   summary.reviewCount=Math.max(1,summary.reviewCount||0);summary.code='delivery-receipt-conflict';
   await db.ref('dashboard/itineraryEmailStatus/'+id).set(summary);
   await clearRetry(db,id,claimToken);
   return {pending:false,review:true,summary};
  }
  await queueFollowups(db,publication);
  await db.ref(OUTBOX+'/'+id).remove();
  await clearRetry(db,id,claimToken);
  return {pending:false,summary};
 }finally{transport.close();}
}
async function retryDue(db,getRawConfig){
 const queueRef=db.ref(RETRY_QUEUE),snapshot=await queueRef.get(),queue=snapshot.val()||{},now=Date.now();
 const due=Object.entries(queue).filter(([,item])=>item?.status==='pending'&&Number(item.nextAttemptAt)<=now||item?.status==='processing'&&now-Number(item.claimedAt||now)>=CLAIM_LEASE_MS).sort((a,b)=>Number(a[1].nextAttemptAt||a[1].claimedAt)-Number(b[1].nextAttemptAt||b[1].claimedAt)).slice(0,MAX_ITEMS_PER_RUN);
 if(!due.length)return 0;
 const rawConfig=typeof getRawConfig==='function'?getRawConfig():getRawConfig;
 let processed=0;
 for(const [id] of due){
  const token=randomUUID(),ref=queueRef.child(id),claimed=await ref.transaction(old=>{
   if(!old||old.status==='processing'&&now-Number(old.claimedAt||now)<CLAIM_LEASE_MS||Number(old.nextAttemptAt)>now)return;
   if(Number(old.attempts)>=MAX_RETRIES)return {...old,status:'review',code:'retry-limit',claimToken:null,updatedAt:now};
   return {...old,status:'processing',claimToken:token,claimedAt:now,attempts:(Number(old.attempts)||0)+1};
  },undefined,false);
  const claim=claimed.snapshot.val();
  if(claimed.committed&&claim?.status==='review'){
   const publication=(await db.ref(OUTBOX+'/'+id).get()).val();
   if(publication)await setDeliveryStatus(db,id,publication,{pendingCount:0,reviewCount:1,code:'retry-limit'});
   logger.error('El correo agotó los reintentos automáticos y requiere revisión.',{publicationId:id,code:'retry-limit'});continue;
  }
  if(!claimed.committed||claim?.claimToken!==token)continue;
  processed++;
  try{
   const stored=(await db.ref(OUTBOX+'/'+id).get()).val();
   if(!stored){await clearRetry(db,id,token);continue;}
   await processPublication(db,stored,rawConfig,token);
  }catch(error){
   logger.error('Falló el reintento del correo del horario.',{publicationId:id,...retryDiagnostics(error)});
   await updateRetry(db,id,Date.now()+RETRY_DELAY_MS,token);
  }
 }
 return processed;
}

module.exports={processPublication,retryDue};
