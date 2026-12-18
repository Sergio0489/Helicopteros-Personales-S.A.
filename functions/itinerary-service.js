'use strict';
const {randomUUID}=require('node:crypto');
const M=require('./itinerary-model');
const audit=require('./audit');
const {normalize}=require('./boxes');
const identityReview=require('./identity-review');
let dashboardCache={db:null,operation:null,root:null};
function rememberDashboard(db,root){dashboardCache={db,operation:root?.operation||null,root};}
async function readDashboard(db){
 // The payload contains full histories; read it again only after its operation marker changes.
 const marker=(await db.ref('dashboard/operation').get()).val()||null;
 let root;
 if(dashboardCache.db===db&&dashboardCache.root&&dashboardCache.operation===marker)root=dashboardCache.root;
 else{root=(await db.ref('dashboard').get()).val();rememberDashboard(db,root);}
 return root;
}
function enable(data){
 if(data.itinerary?.version)return false;
 M.setup(data);
 // Preserve every existing box permission before granting only own pilot requests.
 const roles=data.school?.accessConfiguration?.roles;
 if(roles?.Piloto?.itinerario?.actions?.view){const policy=normalize(roles.Piloto),p=policy.itinerario;p.actions.edit=true;p.boxes.requests={view:true,edit:true};p.areas['Solicitudes de vuelos']=true;roles.Piloto=policy;}
 return true;
}
async function transaction(db,actor,reason,update,unchangedOutcome){
 let failure='',outcome;const operation=randomUUID(),now=new Date().toISOString();
 const result=await db.ref('dashboard').transaction(root=>{
  failure='';outcome=undefined;if(!root?.payload){failure='El dashboard no contiene datos.';return root===null?null:undefined;}
  try{const data=JSON.parse(root.payload);
   if(unchangedOutcome!==undefined){outcome=update(data,now);if(outcome===unchangedOutcome)return root;}
   else{const before=JSON.stringify(data);outcome=update(data,now);if(before===JSON.stringify(data))return root;}
   const next=audit.attach(root,{...root,payload:JSON.stringify(data),operation,revision:(root.revision||0)+1,updatedAt:now,updatedBy:actor?.uid||'itinerary-system'},actor||{uid:'itinerary-system',name:'Programador de itinerario',role:'Sistema'},'dashboard',reason);
   const publications=[...(outcome?.emailPublication?[outcome.emailPublication]:[]),...(Array.isArray(outcome?.emailPublications)?outcome.emailPublications:[])];
   if(publications.length){next.itineraryEmailOutbox ||= {};for(const publication of publications){const id=publication?.id;if(id&&!next.itineraryEmailOutbox[id])next.itineraryEmailOutbox[id]=publication;}}
   return next;
  }catch(e){failure=e.message;return;}
 },undefined,false);
 if(failure||!result.committed)throw Error(failure||'No se pudo confirmar el guardado. Actualiza para comprobar el resultado.');
 const root=result.snapshot.val();rememberDashboard(db,root);return {root,outcome};
}
async function handle(db,context,body){
 if(identityReview.pending(context.account))throw Error(identityReview.message);
 const actor={uid:context.user.uid,name:context.account?.profile?.name||context.user.displayName||context.user.email,role:context.director?'Director':context.account?.role};
 let root,outcome;
 if(body.action==='itinerary-calendar'){
  root=await readDashboard(db);
  return M.calendar(JSON.parse(root?.payload||'{}'),context,body.year,new Date().toISOString());
 }
 if(body.action==='itinerary-notices'){
  root=await readDashboard(db);const data=JSON.parse(root?.payload||'{}');
  return {version:1,notices:M.visibleNotices(data,context,new Date().toISOString()),alerts:context.director?M.operational(data,new Date().toISOString()):[]};
 }
 if(body.action==='itinerary-read'){
  if(context.director){root=await readDashboard(db);if(!root?.payload||!JSON.parse(root.payload).itinerary?.version)root=(await transaction(db,actor,'Activación del itinerario por bloques',data=>enable(data))).root;if(root)root={...root,itineraryEmailStatus:(await db.ref('dashboard/itineraryEmailStatus').get()).val()||{}};}
  else root=await readDashboard(db);
 }else if(body.action==='itinerary-command'){
  if(JSON.stringify(body).length>75000)throw Error('La solicitud es demasiado grande.');
  const committed=await transaction(db,actor,'Itinerario: '+body.command,data=>{if(!data.itinerary?.version)throw Error('El director debe abrir primero el nuevo itinerario.');return M.apply(data,context,body,new Date().toISOString());});root=committed.root;outcome=committed.outcome;
 }else throw Error('Operación no válida.');
 const now=new Date().toISOString(),data=JSON.parse(root?.payload||'{}');
 const selected=body.date||M.E.panamaClock(now).tomorrow;
 const emailStatus=context.director?Object.values(root?.itineraryEmailStatus||{}).filter(row=>row?.date===selected).sort((a,b)=>String(a.updatedAt||'').localeCompare(String(b.updatedAt||''))).slice(-4):[];
 return {...M.view(data,context,selected,now),...(context.director?{calendar:M.calendar(data,context,selected.slice(0,4),now),emailStatus}:{}),operation:root.operation,...(outcome?.actionWarning?{actionWarning:outcome.actionWarning}:{})};
}
async function scheduled(db,now=new Date().toISOString()){
 const clock=M.E.panamaClock(now);
 return transaction(db,null,'Publicación automática del horario',data=>{
  if(!data.itinerary?.version)return false;
  // The scheduler may retry across midnight: never publish a different date by accident.
  if(!M.publish(data,clock.tomorrow,now))return false;
  const cancellationEmail=M.groundedCancellationEmail(data,clock.tomorrow);
  return {emailPublication:M.publicationEmail(data,clock.tomorrow),...(cancellationEmail?{emailPublications:[cancellationEmail]}:{})};
 });
}
async function scheduledDraft(db,now=new Date().toISOString()){
 const clock=M.E.panamaClock(now),date=clock.tomorrow,id='draft-'+date;
 return transaction(db,null,'Borrador del horario enviado a Dirección',data=>{
  if(!data.itinerary?.version)return false;
  const d=M.day(data,date);if(d.published||d.draftPlan)return false;
  const alreadyNotified=d.draftEmail?.id===id;
  const emailPublication=M.createDraftPlan(data,date,now);if(!emailPublication)return false;
  if(alreadyNotified)return true;
  d.draftEmail={id,createdAt:now};return {emailPublication};
 });
}
async function flushModified(db,now=new Date().toISOString()){
 // No due email means flushModifiedEmail has not mutated data. Skip comparing
 // two serialized copies of the full dashboard on each one-minute no-op run.
 return transaction(db,null,'Envío de horario modificado tras diez minutos',data=>{
  const emailPublication=M.flushModifiedEmail(data,now);
  return emailPublication?{emailPublication}:false;
 },false);
}
async function flushGroundedReminders(db,now=new Date().toISOString()){
 return transaction(db,null,'Avisos D-2 y D-1 para reservas GROUNDED',data=>{
  const emailPublications=M.groundedReminderEvents(data,now);
  return emailPublications.length?{emailPublications}:false;
 });
}
module.exports={handle,transaction,scheduled,scheduledDraft,flushModified,flushGroundedReminders,enable};
