'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getDatabase}=require('firebase-admin/database');
initializeApp();
const {policyFor,visiblePages,projectPage}=require('./access');
const {nativeView}=require('./native-view');
const {boxView,homeSearchIndex}=require('./box-view');
const {applyChanges}=require('./box-write');
const {randomUUID}=require('node:crypto');
const saveRecovery=require('./director-save-recovery');
const DIRECTOR=require('./role-ids').DIRECTOR_UID;
const fields=['name','identity','birthDate','nationality','address','previousSchool','residentialPhone','phone','fatherName','motherName','emergencyName','emergencyPhone','funding','interests','notes','referredBy'];
const identities=require('./identity-merge');
const roles=identities.ROLES;
function attachItineraryEmails(root,events){
 if(!events?.length)return root;
 const outbox={...(root?.itineraryEmailOutbox||{})};
 for(const event of events)if(event?.id&&!outbox[event.id])outbox[event.id]=event;
 return {...root,itineraryEmailOutbox:outbox};
}
function cleanProfile(input){const profile={};for(const key of fields){if(key==='interests'){profile[key]=(Array.isArray(input[key])?input[key]:[]).filter(v=>['privado','comercial','ifr','multimotor','rpa','instructor'].includes(v));continue;}profile[key]=String(input[key]||'').trim().slice(0,key==='notes'?4000:500);}if(input.photo){if(typeof input.photo!=='string'||input.photo.length>300000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(input.photo))throw Error('Foto no válida.');profile.photo=input.photo;}if(!profile.name)throw Error('Ingresa el nombre completo.');if(profile.birthDate&&!/^\d{4}-\d{2}-\d{2}$/.test(profile.birthDate))throw Error('Revisa la fecha de nacimiento.');return profile;}
function matchStudent(payload,email,uid){const matches=(payload.school?.students||[]).filter(s=>String(s.email||'').trim().toLowerCase()===email.toLowerCase());if(matches.length!==1||matches[0].authUid&&matches[0].authUid!==uid)return null;return matches[0];}
const {matchRecord}=require('./record-link');
const selfProfile=require('./self-profile');
const audit=require('./audit');
const dossiers=require('./account-dossiers');
const identityReview=require('./identity-review');
const distinct=require('./identity-distinct');
const readAccessDashboard=require('./dashboard-snapshot-cache')();
const SYNC_VERSION=5;
async function syncAccount(db,u,account,marker,readRoot){
 if(account?.mergedInto||!u.emailVerified||!u.email)return account||{};
 let root,reviewAccounts;
 if(account?.identityDistinctDecisions){reviewAccounts=(await db.ref('accountRequests').get()).val()||{};root=await readRoot();}
 const reviewInvalidated=reviewAccounts&&distinct.invalidated({dashboard:root,accountRequests:reviewAccounts},u.uid);
 if(!reviewInvalidated&&account?.verified&&account.email===u.email&&marker&&account.syncedOperation===marker&&account.syncVersion===SYNC_VERSION&&account.syncedRole===(u.uid===DIRECTOR?'Director':account.role||'Estudiante'))return account;
 root ||= await readRoot();
 if(account?.verified&&account.email&&account.email.toLowerCase()!==u.email.toLowerCase()&&account.recordId){
  let failure='';const moved=await db.ref('dashboard').transaction(current=>{
   if(!current)return current;try{const next=selfProfile.migrateEmail(JSON.parse(current.payload),u,account);return next?audit.attach(current,{...current,payload:JSON.stringify(next),operation:randomUUID(),revision:(current.revision||0)+1,updatedAt:new Date().toISOString(),updatedBy:u.uid},null,'dashboard','Sincronización de correo verificado'):current;}catch(e){failure=e.message;return;}
  },undefined,false);
  if(failure||!moved.committed)throw Error(failure||'No se pudo sincronizar el nuevo correo. Intenta nuevamente.');
  root=moved.snapshot.val();
 }
 const effective={...account,profile:{...account?.profile,name:account?.profile?.name||(u.uid===DIRECTOR?'Sergio Herrera C.':u.displayName||'')},role:u.uid===DIRECTOR?'Director':account?.role||'Estudiante'};
 let dossierStatus='';
 if(root?.payload){
  const prepared=dossiers.ensure(JSON.parse(root.payload),u,effective);dossierStatus=prepared.status;
  if(prepared.changed){
   let failure='';const result=await db.ref('dashboard').transaction(current=>{
    failure='';if(!current?.payload)return current;
    try{const applied=dossiers.ensure(JSON.parse(current.payload),u,effective);if(!applied.changed)return current;
     return audit.attach(current,{...current,payload:JSON.stringify(applied.data),operation:randomUUID(),revision:(current.revision||0)+1,updatedAt:new Date().toISOString(),updatedBy:u.uid},null,'dashboard','Creación o clasificación automática del expediente');
    }catch(e){failure=e.message;return;}
   },undefined,false);
   if(failure||!result.committed)throw Error(failure||'No se pudo sincronizar el expediente. Actualiza e intenta nuevamente.');
   root=result.snapshot.val();
  }
 }
 const payload=root?.payload?JSON.parse(root.payload):{},match=dossierStatus==='duplicate-identity'?{status:dossierStatus}:matchRecord(payload,u.email,u.uid);
 const profile={...account?.profile};if(match.record)for(const field of fields){const value=match.record[field];if(value!=null&&value!==''&&(!Array.isArray(value)||value.length))profile[field]=value;}
 if(!profile.name)profile.name=u.uid===DIRECTOR?'Sergio Herrera C.':u.displayName||'';
 const patch={auditReason:'Sincronización de expediente y correo verificado',profile,email:u.email,verified:true,verifiedAt:account?.verifiedAt||new Date().toISOString(),syncedOperation:root?.operation||null,syncVersion:SYNC_VERSION,syncedRole:effective.role,syncStatus:match.status,studentId:match.kind==='student'?match.record.id:null,pilotId:match.kind==='pilot'?match.record.id:null,personnelId:match.kind==='personnel'?match.record.id:null,recordId:match.record?.id||null,recordKind:match.kind||null,recordName:match.record?.name||null};
 const ref=db.ref('accountRequests/'+u.uid);
 const synced=await ref.transaction(old=>{
  if(old===null&&account)return old; // Retry an empty cache for an existing account.
  // A concurrent Director merge invalidates this account snapshot.
  if(old?.mergedInto||old?.mergedAt!==account?.mergedAt||old?.identityReviewVersion!==account?.identityReviewVersion)return;
  const identityReviewPending=identityReview.pending(old)||match.status==='duplicate-identity'||!!(reviewAccounts&&distinct.invalidated({dashboard:root,accountRequests:reviewAccounts},u.uid));
  return audit.attach(old,{...old,...patch,identityReviewPending,syncStatus:identityReviewPending?'duplicate-identity':match.status},null,'account','Sincronización de expediente y correo verificado',u.uid);
 });
 if(!synced.committed)throw Error('No se pudo sincronizar la identidad. Actualiza e intenta nuevamente.');
 return synced.snapshot.val();
}
exports.accountRegistration=onRequest({region:'us-central1',memory:'512MiB',cors:['https://sergio0489.github.io'],minInstances:0,maxInstances:2,secrets:['HP_WIX_INTERESTS_CONFIG']},async(req,res)=>{
 res.set('Cache-Control','no-store');if(req.method==='GET'){res.json({ready:true});return;}if(req.method!=='POST'){res.status(405).end();return;}
 try{
 const token=(req.headers.authorization||'').replace(/^Bearer /,'');if(!token){res.status(401).json({error:'Inicia sesión.'});return;}
 const claims=await getAuth().verifyIdToken(token,true),user=await getAuth().getUser(claims.uid),action=req.body?.action,db=getDatabase(),ref=db.ref('accountRequests/'+user.uid);
 if(!user.email){res.status(400).json({error:'La cuenta necesita correo electrónico.'});return;}
 const actorAccount=(await ref.get()).val();
 if(actorAccount?.mergedInto){res.status(403).json({error:'Esta cuenta fue unificada. Inicia sesión con la cuenta principal indicada por el Director.'});return;}
 if(!identityReview.allowsRequest(actorAccount,action)){res.status(403).json({error:identityReview.message});return;}
 const actor={uid:user.uid,name:actorAccount?.profile?.name||user.displayName||user.email,role:actorAccount?.role||'Estudiante'};
 let accessRootPromise=null;const readRequestAccessRoot=()=>accessRootPromise||=(readAccessDashboard(db));
 const isDirector=!user.disabled&&(user.uid===DIRECTOR||(user.emailVerified&&actorAccount?.role==='Director'&&!!actorAccount.assignedAt));
 let prospectPolicy={};
 if(!isDirector&&(action==='access'||String(action||'').startsWith('prospect-')||String(action||'').startsWith('quote-'))){
  const root=action==='access'?await readRequestAccessRoot():null;
  const payload=action==='access'?root?.payload:(await db.ref('dashboard/payload').get()).val();
  const data=typeof payload==='string'?JSON.parse(payload):payload||{};
  prospectPolicy=data.school?.accessConfiguration?.roles?.[actorAccount?.role]||{};
 }
 const prospectScope=require('./prospect-access').scope(user,actorAccount,isDirector,prospectPolicy);
 if(String(action||'').startsWith('quote-')){
  const quotes=require('./quotes');
  if(!quotes.permitted(prospectScope)){res.status(403).json({error:'No tienes acceso a las cotizaciones de Charters.'});return;}
  if(action==='quote-save'&&prospectScope.edit===false){res.status(403).json({error:'Solo tienes permiso de consulta.'});return;}
  const current=quotes.policy(require('./prospects').authorizedConfig(process.env.HP_WIX_INTERESTS_CONFIG));
  if(action==='quote-session'){res.json({access:{view:true,edit:prospectScope.edit!==false},policy:current});return;}
  res.json(await quotes.handle(db,action,req.body,actor,current));return;
 }
 if(action==='prospect-configure'){
  if(!isDirector||!prospectScope){res.status(403).json({error:'Solo el Director con correo verificado puede conceder accesos.'});return;}
  res.json(await require('./prospect-access').configure(getAuth(),db,req.body,{...actor,role:'Director'}));return;
 }
 if(action==='prospect-session'){res.json({access:prospectScope});return;}
 if(action==='prospect-list'||action==='prospect-save'||action==='prospect-detail'||action==='prospect-consent-history'){
  if(!prospectScope){res.status(403).json({error:'No tienes acceso al registro de interesados.'});return;}
  if(action==='prospect-save'&&prospectScope.edit===false){res.status(403).json({error:'Solo tienes permiso de consulta.'});return;}
  if(req.body.export===true&&prospectScope.export===false){res.status(403).json({error:'No tienes permiso para exportar interesados.'});return;}
  res.json(await require('./prospects').handle(db,action,req.body,{...actor,prospectArea:prospectScope.area}));return;
 }
 if(action==='identity-distinct-preview'||action==='identity-distinct-confirm'){
  if(!isDirector||!user.emailVerified){res.status(403).json({error:'Solo el Director con correo verificado puede revisar homónimos.'});return;}
  const body=req.body,targetUid=body.targetUid;
  if(typeof targetUid!=='string'||!targetUid||targetUid.length>128||body.counterpartKey!==undefined&&typeof body.counterpartKey!=='string'){res.status(400).json({error:'Selecciona una cuenta y una contraparte válidas.'});return;}
  if(action==='identity-distinct-confirm'&&(
   typeof body.counterpartKey!=='string'||!body.counterpartKey||body.counterpartKey.length>250||
   typeof body.revision!=='string'||!/^[0-9a-f]{64}$/i.test(body.revision)||
   typeof body.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)||
   body.confirm!==true||body.verifiedIndependently!==true||
   typeof body.reason!=='string'||body.reason.trim().length<10||body.reason.trim().length>1000
  )){res.status(400).json({error:'Confirma la verificación independiente, escribe un motivo y vuelve a consultar la pareja antes de guardar.'});return;}
  let target;
  try{target=await getAuth().getUser(targetUid);}catch{res.status(409).json({error:'La cuenta cambió. Vuelve a consultar la revisión.'});return;}
  if(!target.emailVerified||target.disabled){res.status(409).json({error:'La cuenta debe verificar su correo y estar habilitada antes de revisar la coincidencia.'});return;}
  const canReview=root=>user.uid===DIRECTOR||root.accountRequests?.[user.uid]?.role==='Director'&&!!root.accountRequests[user.uid].assignedAt&&!root.accountRequests[user.uid].mergedInto;
  const targetCurrent=root=>root.accountRequests?.[targetUid]&&!root.accountRequests[targetUid].mergedInto&&identities.email(root.accountRequests[targetUid].email)===identities.email(target.email);
  if(action==='identity-distinct-preview'){
   const [dash,accounts]=await Promise.all([db.ref('dashboard').get(),db.ref('accountRequests').get()]);
   const current={dashboard:dash.val(),accountRequests:accounts.val()||{}};
   if(!canReview(current)){res.status(403).json({error:'El permiso de Director cambió.'});return;}
   if(!targetCurrent(current)){res.status(409).json({error:'Los datos de la cuenta cambiaron. Vuelve a consultar.'});return;}
   res.json({...distinct.preview(current,targetUid,body.counterpartKey||''),requestId:randomUUID()});return;
  }
  let failure='',failureStatus=409,applied;const at=new Date().toISOString();
  const result=await db.ref().transaction(root=>{
   failure='';failureStatus=409;applied=null;if(!root?.dashboard?.payload)return root;
   if(!canReview(root)){failure='El permiso de Director cambió.';failureStatus=403;return;}
   if(!targetCurrent(root)){failure='Los datos de la cuenta cambiaron. Vuelve a consultar.';return;}
   try{applied=distinct.confirm(root,body,{...actor,role:'Director',rootDirector:user.uid===DIRECTOR},at);return applied.root;}
   catch(error){failure=error.message;return;}
  },undefined,false);
  if(!result.committed||failure||!applied){res.status(failureStatus).json({error:failure||'No se confirmó la decisión. Vuelve a consultar.'});return;}
  res.json({ok:true,targetUid:applied.targetUid,decisionId:applied.decisionId,remaining:applied.remaining,resolved:applied.resolved,deduplicated:applied.deduplicated});return;
 }
 if(action==='identity-preview'||action==='identity-merge'){
  if(!isDirector){res.status(403).json({error:'Solo Directores pueden unificar identidades.'});return;}
  const [dash,requests]=await Promise.all([db.ref('dashboard').get(),db.ref('accountRequests').get()]);
  const current={dashboard:dash.val(),accountRequests:requests.val()||{}};
  if(action==='identity-preview'){const mergeGroups=identities.groups(current).map(g=>({...g,revision:identities.revision(current,g),role:g.uids.includes(DIRECTOR)?'Director':g.role,reviewTargets:g.uids.filter(uid=>identityReview.pending(current.accountRequests[uid])),distinctProtected:distinct.preventsMerge(current,g.members.map(m=>m.key))}));res.json({operation:current.dashboard?.operation,groups:[...mergeGroups,...distinct.reviewGroups(current,mergeGroups)],roles:identities.ROLES});return;}
  if(req.body.confirm!==true||!Array.isArray(req.body.members)||!req.body.members.length)throw Error('Confirma la coincidencia antes de unificar.');
  const candidate=identities.groups(current).find(g=>g.members.map(x=>x.key).sort().join('|')===[...req.body.members].sort().join('|'));if(!candidate)throw Error('La coincidencia cambió. Actualiza.');
  for(const uid of candidate.uids){const u=await getAuth().getUser(uid);if(u.disabled||!u.emailVerified||identities.email(u.email)!==identities.email(current.accountRequests[uid]?.email))throw Error('Verifica y actualiza todas las cuentas antes de unificarlas.');}
  let failure='',applied;const operation=randomUUID(),now=new Date().toISOString();
  const result=await db.ref().transaction(root=>{failure='';applied=null;
   // Firebase may first invoke a root transaction with an empty local cache. Return
   // it unchanged so the server can supply the authoritative snapshot and retry.
   if(!root?.dashboard?.payload)return root;
   try{
   const live=identities.groups(root).find(g=>g.members.map(x=>x.key).sort().join('|')===[...req.body.members].sort().join('|'));
   if(!live)throw Error('La coincidencia cambió. Pulsa Volver a consultar y revisa los expedientes.');
   if(req.body.revision){if(typeof req.body.revision!=='string'||identities.revision(root,live)!==req.body.revision)throw Error('Cambió la información de estos expedientes. Pulsa Volver a consultar y confirma los datos actualizados.');}
   else if(root.dashboard.operation!==req.body.operation)throw Error('Los datos cambiaron. Pulsa Volver a consultar y revisa nuevamente la coincidencia.');
   if(user.uid!==DIRECTOR&&!(root.accountRequests?.[user.uid]?.role==='Director'&&root.accountRequests[user.uid].assignedAt&&!root.accountRequests[user.uid].mergedInto))throw Error('El permiso de Director cambió.');
   applied=identities.merge(root,req.body.members,user.uid,DIRECTOR,now,req.body.primaryKey||'');const next=applied.root;
   next.dashboard=audit.attach(root.dashboard,{...next.dashboard,operation,revision:(root.dashboard.revision||0)+1,updatedAt:now,updatedBy:user.uid},actor,'dashboard','Unificación de identidad por correo o cédula');
   for(const uid of [applied.uid,...applied.mergedUids].filter(Boolean))next.accountRequests[uid]=audit.attach(root.accountRequests[uid],next.accountRequests[uid],actor,'account','Unificación de identidad',uid);
   return next;
  }catch(e){failure=e.message;return root;}},undefined,false);
  if(!result.committed||failure||!applied){res.status(409).json({error:failure||'No se pudo unificar. Pulsa Volver a consultar.'});return;}
  // The mergedInto gate and removed grants take effect atomically; disabling Auth is additional protection.
  const warnings=[];for(const uid of applied.mergedUids)try{await getAuth().updateUser(uid,{disabled:true});await getAuth().revokeRefreshTokens(uid);}catch{warnings.push('La cuenta secundaria quedó bloqueada en la app; falta deshabilitar su acceso en Firebase Authentication.');}
  res.json({ok:true,uid:applied.uid,email:applied.email,role:applied.role,operation,warnings});return;
 }
 if(action==='audit-list'||action==='audit-detail'){if(!isDirector){res.status(403).json({error:'Solo Directores pueden consultar el historial.'});return;}res.json(await (action==='audit-list'?audit.list(db,req.body):audit.detail(db,req.body)));return;}
 if(isDirector)actor.role='Director';
 if(['honorarios-read','honorarios-rates-save','no-show-own-read','no-show-accept','no-show-remove'].includes(action)){
  try{res.json(await require('./honorarios-service').handle(db,{user,account:actorAccount,director:isDirector},action,req.body||{}));}
  catch(error){res.status(error.status||400).json({error:error.message||'No se pudo completar la operación.'});}
  return;
 }
 if(action==='operational-notices'){
  if(user.disabled||!user.emailVerified||!isDirector&&!actorAccount?.assignedAt)throw Error('Verifica tu correo y confirma tu cargo para consultar alertas.');
  const root=(await db.ref('dashboard').get()).val(),data=JSON.parse(root?.payload||'{}');
  const group=actorAccount.role==='Mecánico'?'mechanics':actorAccount.role==='Piloto'?'pilots':'';
  const notices=(data.operationalNotices||[]).filter(n=>isDirector||n.recipients?.some(r=>r.kind==='group'&&(r.id==='all'||r.id===group))).slice(-100).reverse();
  res.json({notices});return;
 }
 if(action==='aircraft-report'){
  const report=await require('./aircraft-reports').handle(db,{user,account:actorAccount,actor,body:req.body});
  if(report.status){res.status(report.status).json({error:report.error});return;}
  res.json(report);return;
 }
 if(String(action||'').startsWith('itinerary-practice-')){res.status(410).json({error:'El itinerario de práctica ya no está disponible.'});return;}
 if(String(action||'').startsWith('itinerary-')){res.json(await require('./itinerary-service').handle(db,{user,account:actorAccount,director:isDirector},req.body));return;}
 if(action==='director-save-status'){
  if(!isDirector){res.status(403).json({error:'Solo Directores.'});return;}
  const request=saveRecovery.normalizeStatusRequest(req.body);
  // Resolve only the tiny receipt and revision markers; do not download the dashboard payload.
  const [receiptSnapshot,operationSnapshot,revisionSnapshot]=await Promise.all([
   db.ref('dashboard/directorSaveReceipts/'+user.uid+'/'+request.requestId).get(),
   db.ref('dashboard/operation').get(),db.ref('dashboard/revision').get(),
  ]);
  const root={operation:operationSnapshot.val(),revision:revisionSnapshot.val(),directorSaveReceipts:{[user.uid]:{[request.requestId]:receiptSnapshot.val()}}};
  res.json(saveRecovery.status(root,user.uid,request));return;
 }
 if(action==='director-save'){
  if(!isDirector){res.status(403).json({error:'Solo Directores.'});return;}
  if(typeof req.body.payload!=='string'||Buffer.byteLength(req.body.payload)>10000000)throw Error('Datos no válidos.');
  const saveRequest=saveRecovery.parseRequest(req.body);
  let data=JSON.parse(req.body.payload);if(!data||typeof data!=='object'||!data.fleet)throw Error('Respaldo no válido.');
  let failure='',serverSchoolSync=null,serverPilotSync=null,emailEvents=[],duplicateReceipt=null;
  const operation=randomUUID(),now=new Date().toISOString();
  const saved=await db.ref('dashboard').transaction(root=>{
   failure='';serverSchoolSync=null;serverPilotSync=null;emailEvents=[];duplicateReceipt=null;
   data=JSON.parse(req.body.payload);
   if(saveRequest){
    const existing=saveRecovery.matchingReceipt(root,user.uid,saveRequest);
    if(existing===false){failure='Ese identificador ya corresponde a otro guardado.';return;}
    if(existing){duplicateReceipt=existing;return;}
   }
   if(root===null&&req.body.operation!=null){failure='Los datos cambiaron. Actualiza antes de guardar.';return null;}
   if((root?.operation||null)!==(req.body.operation||null)){failure='Los datos cambiaron. Actualiza antes de guardar.';return;}
   try{
    const before=root?.payload?JSON.parse(root.payload):{},submittedSchool=JSON.stringify(data.school||null),submittedPilots=JSON.stringify(data.pilotos||[]),maintenanceActor={uid:user.uid,role:'Director',profile:{...actorAccount?.profile,name:actorAccount?.profile?.name||user.displayName||''}};
    require('./inspection-records').protectDeletion(before,data,{role:'Director',reason:req.body.reason});
    require('./inspection-resets').protect(before,data,{role:'Director'});
    require('./inventory').applyLotDateCorrections(before,data,maintenanceActor,now);
    require('./maintenance-parts').prepareClose(before,data,maintenanceActor,now,{inventoryIssueAllowed:true});
    require('./maintenance-parts').protect(before,data);
    require('./inventory').protect(before,data,{role:'Director',...maintenanceActor},now);
    require('./honorarios').applyDeletedConsequences(before,data,{...actor,uid:user.uid,role:'Director',reason:req.body.reason},now);
    require('./aircraft-accounting').validateAndProtect(before,data);
    require('./pilot-flight-access').validateFlightHourLimits(before,data);
    require('./honorarios').protect(before,data,{role:'Director'});
    require('./pilot-flight-access').applyPilotRates(before,data,{role:'Director'});
    const pilotMigration=require('./pilot-identities').pilotIdentity(before,data);
    require('./honorarios').applyNewEntries(before,data,actor);
    identities.syncLinked(before,data);identities.assertUnique(before,data);
    require('./itinerary-model').protect(before,data,pilotMigration);
    require('./itinerary-model').reconcile(before,data,now,emailEvents);
    if(JSON.stringify(data.school||null)!==submittedSchool)serverSchoolSync=JSON.parse(JSON.stringify(data.school||{}));
    if(JSON.stringify(data.pilotos||[])!==submittedPilots)serverPilotSync=JSON.parse(JSON.stringify(data.pilotos||[]));
   }catch(e){failure=e.message;return;}
   const revision=(root?.revision||0)+1;
   let next=audit.attach(root,{...root,schemaVersion:1,payload:JSON.stringify(data),operation,revision,updatedAt:now,updatedBy:user.uid},actor,'dashboard',req.body.reason);
   next=attachItineraryEmails(next,emailEvents);
   if(saveRequest)next=saveRecovery.attachReceipt(next,user.uid,saveRequest,{operation,revision},now);
   return next;
  },undefined,false);
  if(duplicateReceipt){res.json({ok:true,deduplicated:true,operation:duplicateReceipt.operation,revision:duplicateReceipt.revision});return;}
  if(!saved.committed||failure){res.status(409).json({error:failure||'No se pudo confirmar el guardado.'});return;}
  const root=saved.snapshot.val(),savedData=JSON.parse(root.payload),maintenanceSync=Object.fromEntries(Object.entries(savedData.fleet||{}).map(([key,aircraft])=>[key,{mantenimiento:aircraft.mantenimiento||[],bitacora_pedidos:aircraft.bitacora_pedidos||[]} ]));
  res.json({ok:true,operation:root.operation,revision:root.revision,...(serverSchoolSync?{schoolSync:{school:serverSchoolSync}}:{}),...(serverPilotSync?{pilotSync:{pilotos:serverPilotSync}}:{}),...(savedData.inventory?{inventorySync:savedData.inventory}:{}),maintenanceSync,...(savedData.itinerary?{itinerarySync:{itinerarios:savedData.itinerarios,itinerary:savedData.itinerary}}:{})});return;
 }
 if(action==='session'){res.json({director:isDirector,name:actorAccount?.profile?.name||user.displayName||''});return;}
 if(action==='permission-capabilities'){if(!isDirector){res.status(403).json({error:'Solo Directores.'});return;}res.json({version:9,saveRecovery:true,itineraryBlocks:true,prospectRolePermissions:true,auditHistory:true,selfProfile:true,outputPermissions:true,schoolCertificates:true,pilotDossiers:true,boxEditing:true,aircraftSchedule:true,ownStatement:true,monthlyWinners:true});return;}
 if(action==='self-profile'||action==='self-profile-save'){
  if(user.disabled){res.status(403).json({error:'La cuenta está deshabilitada.'});return;}
  let root=(await db.ref('dashboard').get()).val();
  let account=await syncAccount(db,user,actorAccount,root?.operation,async()=>root);
  if(account?.syncedOperation&&root?.operation!==account.syncedOperation)root=(await db.ref('dashboard').get()).val();
  if(action==='self-profile-save'){
   const profile=selfProfile.clean(req.body.profile);if(typeof req.body.operation!=='string')throw Error('Cierra el perfil y vuelve a abrirlo antes de guardar.');
   let failure='',applied;const operation=randomUUID();
   const result=await db.ref('dashboard').transaction(current=>{
    failure='';if(!current)return current;if(current.operation!==req.body.operation){failure='Los datos cambiaron. Cierra el perfil, vuelve a abrirlo y revisa los datos antes de guardar.';return;}
    try{applied=selfProfile.apply(JSON.parse(current.payload),user,profile);return audit.attach(current,{...current,payload:JSON.stringify(applied.data),operation,revision:(current.revision||0)+1,updatedAt:new Date().toISOString(),updatedBy:user.uid},actor,'dashboard',req.body.reason);}catch(e){failure=e.message;return;}
   },undefined,false);
   if(!result.committed||failure||!applied){res.status(409).json({error:failure||'No se confirmó el guardado. Vuelve a abrir el perfil.'});return;}
   root=result.snapshot.val();
   await ref.transaction(old=>audit.attach(old,{...old,profile:{...account?.profile,...profile},syncedOperation:null,updatedAt:new Date().toISOString()},actor,'account',req.body.reason,user.uid));
   account=await syncAccount(db,user,{...account,profile:{...account?.profile,...profile},syncedOperation:null},root.operation,async()=>root);
  }
  const data=root?.payload?JSON.parse(root.payload):{},stored=data.school?.userProfiles?.[user.uid]||{},match=user.emailVerified?matchRecord(data,user.email,user.uid):{status:'unverified'};
  res.json({profile:{name:match.record?.name||stored.name||account?.profile?.name||user.displayName||'',phone:match.record?.phone??stored.phone??account?.profile?.phone??'',photo:stored.photo??account?.profile?.photo??''},role:isDirector?'Director':account?.role||'Estudiante',email:user.email,verified:user.emailVerified,linked:match.status==='matched',syncStatus:match.status,operation:root?.operation||null});return;
 }
 if(action==='access'){
  if(!user.emailVerified||user.disabled){res.status(403).json({error:'Verifica tu correo para consultar el acceso.'});return;}
  let account=(await ref.get()).val();
  let root=await readRequestAccessRoot();
  account=await syncAccount(db,user,account,root?.operation,async()=>root);
  if(identityReview.pending(account)){res.status(403).json({error:identityReview.message});return;}
  if(account?.syncedOperation&&root?.operation!==account.syncedOperation){root=(await db.ref('dashboard').get()).val();readAccessDashboard.remember(db,root);}
  const data=root?.payload?JSON.parse(root.payload):{};
  const policy=policyFor(data,account),pages=visiblePages(policy);
  if(req.body.page&&!pages.some(p=>p.id===req.body.page)){res.status(403).json({error:'No tienes permiso para consultar esta página.'});return;}
  if(req.body.purpose==='home-search'){
   res.json({prospectAccess:prospectScope,mode:'box-permissions',role:account?.role||'Estudiante',name:account?.profile?.name||user.displayName||'',pages,searchIndex:homeSearchIndex(data,account,policy)});return;
  }
  res.json({prospectAccess:prospectScope,mode:'box-permissions',role:account?.role||'Estudiante',name:account?.profile?.name||user.displayName||'',pages,native:req.body.page&&req.body.layout==='main'?{...boxView(data,account,policy,req.body.page),operation:root.operation,uid:user.uid}:null,page:req.body.page&&req.body.layout!=='main'?projectPage(boxView(data,account,policy,req.body.page).data,account,policy,req.body.page):null});return;
 }
 if(action==='box-save'){
  if(!user.emailVerified||user.disabled||!actorAccount?.assignedAt){res.status(403).json({error:'Tu cuenta no tiene acceso de edición.'});return;}
  if(typeof req.body.operation!=='string'||JSON.stringify(req.body).length>12000000){res.status(400).json({error:'Solicitud no válida.'});return;}
  const oldEntryIds=new Set((Array.isArray(req.body.before?.school?.registry?.entries)?req.body.before.school.registry.entries:[]).map(row=>String(row?.id||'')));
  const newMaintenanceEntries=(Array.isArray(req.body.after?.school?.registry?.entries)?req.body.after.school.registry.entries:[]).filter(row=>row?.bookStatus==='maintenance-entry'&&!oldEntryIds.has(String(row?.id||'')));
  const maintenanceMechanics=new Map();
  for(const id of [...new Set(newMaintenanceEntries.map(row=>String(row?.mechanicId||'')).filter(Boolean))]){
   if(id.length>128)throw Error('Selecciona un mecánico válido de la lista de usuarios.');
   const [target,requestSnapshot]=await Promise.all([getAuth().getUser(id),db.ref('accountRequests/'+id).get()]);
   const request=requestSnapshot.val()||{};if(target.disabled||request.mergedInto)throw Error('La cuenta del mecánico ya no está disponible. Actualiza la página y vuelve a seleccionarlo.');
   maintenanceMechanics.set(id,{target,request});
  }
  let failure='',writes=0,emailEvents=[];const operation=randomUUID(),now=new Date().toISOString();
  const result=await db.ref('dashboard').transaction(root=>{
   failure='';writes=0;emailEvents=[];if(root===null){failure='No hay datos disponibles para guardar.';return null;}if(root.operation!==req.body.operation){failure='Los datos cambiaron. Actualiza la página antes de guardar.';return;}
   try{const data=JSON.parse(root.payload),policy=policyFor(data,actorAccount);if(!visiblePages(policy).some(p=>p.id===req.body.page))throw Error('Ya no tienes acceso a esta página.');
    const applied=applyChanges(data,req.body.before,req.body.after,policy,{...actorAccount,uid:user.uid,profile:{...actorAccount?.profile,name:actorAccount?.profile?.name||user.displayName||''},reason:req.body.reason});writes=applied.writes;require('./pilot-flight-access').validateFlightHourLimits(data,applied.data);require('./itinerary-model').protect(data,applied.data);require('./itinerary-model').reconcile(data,applied.data,now,emailEvents);
    const next=audit.attach(root,{...root,payload:JSON.stringify(applied.data),revision:(root.revision||0)+1,operation,updatedBy:user.uid,updatedAt:now},actor,'dashboard',req.body.reason);return attachItineraryEmails(next,emailEvents);
   }catch(e){failure=e.message;return;}
  },undefined,false);
  if(!result.committed||failure){res.status(409).json({error:failure||'No se pudo guardar. Actualiza la página.'});return;}
  let visibleInventory,maintenanceSync;
  if(['inventario','aeronaves'].includes(req.body.page)){
   const savedRoot=result.snapshot?.val?.();
   if(savedRoot?.payload){const savedData=JSON.parse(savedRoot.payload),savedPolicy=policyFor(savedData,actorAccount),pageData=boxView(savedData,actorAccount,savedPolicy,req.body.page).data;visibleInventory=pageData.inventory;const beforeCatalogIds=new Set((req.body.before?.inventory?.catalogEvents||[]).map(event=>event?.id)),mergedCatalogEvent=(req.body.after?.inventory?.catalogEvents||[]).some(event=>event?.type==='merged'&&!beforeCatalogIds.has(event?.id)),beforeDateCorrectionIds=new Set((req.body.before?.inventory?.lotDateCorrections||[]).map(event=>event?.id)),lotDateCorrection=(req.body.after?.inventory?.lotDateCorrections||[]).some(event=>!beforeDateCorrectionIds.has(event?.id));if(req.body.page==='aeronaves'||req.body.page==='inventario'&&actorAccount.role==='Director'&&(mergedCatalogEvent||lotDateCorrection))maintenanceSync=Object.fromEntries(Object.entries(pageData.fleet||{}).map(([key,aircraft])=>[key,{mantenimiento:aircraft.mantenimiento||[],bitacora_pedidos:aircraft.bitacora_pedidos||[]}]));}
  }
  res.json({ok:true,operation,writes,...(visibleInventory?{inventory:visibleInventory}:{}),...(maintenanceSync?{maintenanceSync}:{})});return;
 }
 if(action==='directory-users'){
  if(!isDirector){res.status(403).json({error:'Solo el Director puede consultar todos los usuarios.'});return;}
  const [snapshot,userPage]=await Promise.all([db.ref('accountRequests').get(),getAuth().listUsers(100,typeof req.body.pageToken==='string'?req.body.pageToken:undefined)]);
  res.json(require('./directory-users').page(userPage.users,snapshot.val()||{},userPage.pageToken,DIRECTOR));return;
 }
 if(action==='maintenance-users'){
  if(user.disabled||!user.emailVerified||!isDirector&&!actorAccount?.assignedAt){res.status(403).json({error:'Verifica tu cuenta para consultar los mecánicos.'});return;}
  const root=await readRequestAccessRoot(),data=root?.payload?JSON.parse(root.payload):{},policy=policyFor(data,actorAccount);
  if(!visiblePages(policy).some(page=>page.id==='bitacora')||!require('./boxes').permissions(policy,'bitacora','form').view){res.status(403).json({error:'No tienes permiso para consultar el registro de bitácora.'});return;}
  const accounts=(await db.ref('accountRequests').get()).val()||{},userProfiles=data.school?.userProfiles||{},users=[];let pageToken;
  do{const page=await getAuth().listUsers(100,pageToken);for(const authUser of page.users){const account=accounts[authUser.uid]||{};if(authUser.disabled||account.mergedInto)continue;const name=String(account.profile?.name||userProfiles[authUser.uid]?.name||authUser.displayName||'').trim();if(name)users.push({id:authUser.uid,name,role:authUser.uid===DIRECTOR?'Director':String(account.role||'Usuario')});}pageToken=page.pageToken;}while(pageToken);
  users.sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})||a.id.localeCompare(b.id));res.json({users});return;
 }
 if(action==='list'||action==='users'||action==='assign'){
  if(!isDirector){res.status(403).json({error:'Solo el Director puede asignar cargos.'});return;}
  if(action==='users'){
   const page=await getAuth().listUsers(100,typeof req.body.pageToken==='string'?req.body.pageToken:undefined);
   const marker=(await db.ref('dashboard/operation').get()).val();let rootPromise;const readRoot=()=>rootPromise||=(db.ref('dashboard').get().then(s=>s.val()));
   const users=[];for(const u of page.users){const existing=(await db.ref('accountRequests/'+u.uid).get()).val();if(existing?.mergedInto)continue;const a=await syncAccount(db,u,existing,marker,readRoot);users.push({uid:u.uid,name:a.profile?.name||u.displayName||(u.uid===DIRECTOR?'Sergio Herrera C.':''),email:u.email||'',phone:a.profile?.phone||u.phoneNumber||'',role:u.uid===DIRECTOR?'Director':a.role||'Estudiante',verified:!!u.emailVerified,disabled:!!u.disabled,createdAt:u.metadata.creationTime||a.createdAt||'',lastSignIn:u.metadata.lastSignInTime||'',assignedAt:a.assignedAt||'',studentId:u.emailVerified?a.studentId||'':'',recordName:u.emailVerified?a.recordName||'':'',recordKind:u.emailVerified?a.recordKind||'':'',recordId:u.emailVerified?a.recordId||'':'',syncStatus:u.emailVerified?a.syncStatus||'no-match':a.identityReviewPending?'duplicate-identity':'unverified',identityReviewPending:!!a.identityReviewPending,hasProfile:!!a.profile});}
   res.json({users,nextPageToken:page.pageToken||null});return;
  }
  if(action==='list'){const snapshot=await db.ref('accountRequests').get();res.json({requests:Object.entries(snapshot.val()||{}).map(([uid,v])=>({uid,...v}))});return;}
  if(!roles.includes(req.body.role)||!req.body.uid||req.body.uid===DIRECTOR||req.body.uid===user.uid){res.status(400).json({error:'Cargo o usuario no válido.'});return;}
  const target=await getAuth().getUser(req.body.uid);if(!target.emailVerified||target.disabled){res.status(400).json({error:'El usuario debe verificar primero su correo.'});return;}
  const targetRef=db.ref('accountRequests/'+target.uid);if((await targetRef.get()).val()?.mergedInto)throw Error('La cuenta ya fue unificada. Usa la cuenta principal.');
  const assignedAt=new Date().toISOString();await targetRef.transaction(old=>audit.attach(old,{...old,role:req.body.role,assignedBy:user.uid,assignedAt,syncedOperation:null},actor,'account',req.body.reason,target.uid));await db.ref('dashboard').update({operation:randomUUID(),updatedAt:assignedAt,updatedBy:user.uid});
  try{const linked=await syncAccount(db,target,(await targetRef.get()).val(),null,async()=>(await db.ref('dashboard').get()).val());res.json({ok:true,recordKind:linked.recordKind,recordId:linked.recordId,recordName:linked.recordName,syncStatus:linked.syncStatus});}
  catch(error){res.json({ok:true,syncStatus:'sync-error',warning:'Cargo guardado. No se completó la sincronización del expediente: '+error.message});}return;
 }
 if(!['submit','status'].includes(action)){res.status(400).json({error:'Operación no válida.'});return;}
 if(action==='submit'){
  const profile=cleanProfile(req.body.profile||{});
  let failure='';const saved=await db.ref().transaction(root=>{failure='';try{
   root ||= {};root.accountRequests ||= {};const requests=root.accountRequests,old=requests[user.uid];if(old?.mergedInto)throw Error('La cuenta fue unificada. Usa la cuenta principal.');
   const key=identities.identity(profile.identity);
   const data=root.dashboard?.payload?JSON.parse(root.dashboard.payload):{};
   const nameKey=identities.personName(profile.name);
   const accountCollision=Object.entries(requests).some(([uid,a])=>uid!==user.uid&&!a.mergedInto&&((key&&identities.identity(a.profile?.identity)===key)||(nameKey&&identities.personName(a.profile?.name)===nameKey&&!distinct.approved(root,user.uid,'user:'+uid,{profile,email:user.email}))));
   const dossierCollision=dossiers.recordRows(data).some(({record:r,kind})=>{
    if(r.authUid===user.uid)return false;
    const recordName=kind==='pilot'?r.nombre:r.name;
    const sameIdentity=key&&identities.identity(r.identity)===key&&(identities.email(r.email)!==identities.email(user.email)||!!r.authUid);
    const sameName=nameKey&&identities.personName(recordName)===nameKey&&(identities.email(r.email)!==identities.email(user.email)||!!r.authUid)&&!distinct.approved(root,user.uid,kind+':'+r.id,{profile,email:user.email});
    return !!(sameIdentity||sameName);
   });
   const identityReviewPending=identityReview.pending(old)||!!(accountCollision||dossierCollision);
   if(identityReviewPending&&req.body.requestIdentityReview!==true)throw Error('La cédula o el nombre coincide con otro registro. Actualiza la página para solicitar revisión al Director.');
   requests[user.uid]=audit.attach(old,{...old,role:old?.role||'Estudiante',profile,email:user.email,identityReviewPending,syncedOperation:null,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()},actor,'account',req.body.reason,user.uid);return root;
  }catch(e){failure=e.message;return;}},undefined,false);
  if(!saved.committed||failure)throw Error(failure||'No se pudo guardar el registro.');
 }
 let account=(await ref.get()).val();
 if(action==='submit'&&!user.emailVerified){
  await db.ref('dashboard').transaction(current=>{if(!current?.payload)return current;const applied=dossiers.ensure(JSON.parse(current.payload),user,account);if(!applied.changed)return current;return audit.attach(current,{...current,payload:JSON.stringify(applied.data),operation:randomUUID(),revision:(current.revision||0)+1,updatedAt:new Date().toISOString(),updatedBy:user.uid},actor,'dashboard','Registro inicial de estudiante');},undefined,false);
 }
 if(user.emailVerified){const marker=(await db.ref('dashboard/operation').get()).val();account=await syncAccount(db,user,account,marker,async()=>(await db.ref('dashboard').get()).val());}
 if(!account?.profile?.name){res.json({needsProfile:true,email:user.email,verified:user.emailVerified});return;}

 res.json({profile:account.profile,email:user.email,verified:user.emailVerified,role:account.role||'Estudiante',matched:user.emailVerified&&account.syncStatus==='matched',identityReviewPending:!!account.identityReviewPending,syncStatus:account.syncStatus||'',needsProfile:false});
 }catch(error){const authError=String(error.code||'').startsWith('auth/');res.status(authError?401:400).json({error:authError?'No se pudo verificar la sesión. Inicia sesión nuevamente.':error.message||'No se pudo guardar la solicitud.'});}
});
