'use strict';
const {createHash,randomUUID}=require('node:crypto');
const {failure}=require('./prospect-email');
const APP_URL='https://sergio0489.github.io/Helicopteros-Personales-S.A./';
const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const address=value=>typeof value==='string'&&value.length<=254&&/^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value)?value.trim().toLowerCase():'';
const clean=(value,max=500)=>typeof value==='string'?value.replace(/\u0000/g,'').trim().slice(0,max):'';
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function recipients(publication,accounts,auth,directorUid){
 const found=new Set(),add=value=>{const valid=address(value);if(valid)found.add(valid);};
 if(publication.draft===true){
  if(!directorUid)return [];
  try{const user=await auth.getUser(directorUid);if(user&&!user.disabled&&user.emailVerified)add(user.email);}catch{}
  return [...found];
 }
 if(publication.practice===true){
  let next=null;do{const page=await auth.listUsers(1000,next);next=page.pageToken||null;for(const user of page.users)if(!user.disabled&&user.emailVerified)add(user.email);}while(next);
  return [...found].sort();
 }
 for(const value of publication.pilotRecipients||[])add(value);
 for(const value of publication.mechanicRecipients||[])add(value);
 const roleKey=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es').trim();
 const defaultRoles=new Set(['director','gerente','administrativo','piloto','contabilidad','mecanico','mecanica','mechanic','mechanics']);
 const allowedRoles=Array.isArray(publication.notificationRoles)?new Set(publication.notificationRoles.map(roleKey)):defaultRoles;
 const eligible=Object.entries(accounts||{}).filter(([uid,account])=>!account?.mergedInto&&(uid===directorUid||!!account?.assignedAt&&allowedRoles.has(roleKey(account.role))));
 const userIds=new Set(eligible.map(([uid])=>uid));if(directorUid)userIds.add(directorUid);
 const users=await Promise.all([...userIds].map(async uid=>{try{return await auth.getUser(uid);}catch{return null;}}));
 for(const user of users)if(user&&!user.disabled&&user.emailVerified)add(user.email);
 return [...found].sort();
}
function message(publication,from,to){
 const date=String(publication.date||''),match=date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(!match)throw Error('Fecha de publicación no válida.');
 const dateLabel=match[3]+'/'+match[2]+'/'+match[1],draft=publication.draft===true,statusNotice=publication.notificationType==='aircraft-status',groundedReminder=publication.notificationType==='grounded-flight-reminder',groundedCancellation=publication.notificationType==='grounded-flight-cancellation',statusInfo=publication.aircraftStatus||{},groundedInfo=publication.groundedReminder||publication.groundedCancellation||{},statusLabel=statusInfo.status==='operativo'?'OPERATIVA':statusInfo.status==='grounded'?'GROUNDED':statusInfo.status==='mantenimiento'?'MANTENIMIENTO':String(statusInfo.status||'').toUpperCase(),stage=clean(groundedInfo.stage,4),title=groundedReminder?'ALERTA GROUNDED · '+stage+' · '+clean(groundedInfo.aircraft,40)+' · '+dateLabel:groundedCancellation?'ALERTA ROJA · VUELO CANCELADO · '+clean(groundedInfo.aircraft,80)+' · '+dateLabel:statusNotice?'ALERTA OPERATIVA · '+clean(statusInfo.aircraft,40)+' · '+statusLabel+' · '+dateLabel:(draft?'BORRADOR · Horario del día · ':publication.practice?'SIMULACIÓN · Horario de práctica publicado · ':publication.action==='updated'?'Horario de vuelo actualizado · ':'Horario de vuelo publicado · ')+dateLabel;
 const flights=(publication.flights||[]).map(f=>({start:clean(f.start,5),end:clean(f.end,5),aircraft:clean(f.aircraft,40),aircraftStatus:clean(f.aircraftStatus,30),relocationFrom:clean(f.relocationFrom,40),model:clean(f.model,120),pilot:clean(f.pilot,160),student:clean(f.student,160),type:clean(f.type,80),route:clean(f.route,200),notes:clean(f.notes,500)}));
 const grouped=new Map();for(const f of flights){const key=f.aircraft||'Sin aeronave asignada';if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(f);}
 const displayTime=value=>{const m=String(value||'').match(/^(\d{2}):(\d{2})$/);if(!m)return 'Hora por definir';const hour=Number(m[1]),suffix=hour<12?'AM':'PM';return (hour%12||12)+':'+m[2]+' '+suffix;};
 const rows=[...grouped].map(([aircraft,items])=>aircraft+(items[0].aircraftStatus==='mantenimiento'?' · MANTENIMIENTO':items[0].aircraftStatus==='grounded'?' · GROUNDED':'')+' · '+items.length+' vuelo'+(items.length===1?'':'s')+'\n'+items.map(f=>displayTime(f.start)+(f.end?' → '+displayTime(f.end):'')+' · '+(f.type||'Vuelo')+' · Piloto: '+(f.pilot||'Sin asignar')+(f.student?' · Estudiante/Cliente: '+f.student:'')+(f.route?' · Ruta: '+f.route:'')+(f.relocationFrom?' · REUBICADO POR MANTENIMIENTO DESDE '+f.relocationFrom:'')).join('\n')).join('\n\n');
 const warnings=(publication.draftWarnings||[]).map(value=>clean(value,300)).filter(Boolean),intro=title+'\n\n'+(groundedReminder?'La aeronave '+clean(groundedInfo.aircraft,80)+' está GROUNDED y tiene una reserva interna de Dirección para el '+dateLabel+'. Confirmen si continúa GROUNDED o si ya fue liberada y actualicen su estado en Apps HP. Esta reserva no es un vuelo confirmado.\n\n':groundedCancellation?'ALERTA ROJA: el vuelo del '+dateLabel+' fue cancelado automáticamente a las 8:15 p. m. (hora de Panamá). '+clean(groundedInfo.reason,300)+' No se publicó como vuelo confirmado y no debe realizarse.\n\n':statusNotice?'La aeronave '+clean(statusInfo.aircraft,40)+' '+(statusInfo.restoring?'restableció sus operaciones.':'cambió a '+statusLabel+'.')+'\n\n':publication.maintenanceChange?'Este horario se actualizó por el cambio operativo de una aeronave. Revisa las asignaciones resaltadas en rojo.\n\n':draft?'Este borrador se envía únicamente a Dirección para revisión. Publicación automática prevista a las 8:15 p. m., hora de Panamá.\n\n':publication.practice?'Ejercicio temporal de reunión. No es un horario oficial y no reserva vuelos.\n\n':'')+(warnings.length?'Advertencias del borrador:\n- '+warnings.join('\n- ')+'\n\n':'')+(rows||(statusNotice?'Consulta el horario actualizado en Apps HP.':'No hay vuelos programados para este día.'))+'\n\nConsulta el horario en la app: '+APP_URL;
 const aircraftCards=[...grouped].map(([aircraft,items])=>{const condition=items[0].aircraftStatus,highlight=['mantenimiento','grounded'].includes(condition)||items.some(f=>f.relocationFrom),label=condition==='grounded'?'GROUNDED':'MANTENIMIENTO',color=highlight?'#b4232d':'#153b67';return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;border:1px solid #dce5ef;border-radius:10px;background:#e7edf5;overflow:hidden"><tr><td colspan="2" style="padding:12px 14px;background:'+color+';color:#fff"><strong style="font-size:16px">'+escape(aircraft)+'</strong>'+(items[0].model?'<br><small>'+escape(items[0].model)+'</small>':'')+(highlight?'<br><strong>'+(condition==='mantenimiento'||condition==='grounded'?label:'REUBICACIÓN POR MANTENIMIENTO')+'</strong>':'')+'<span style="float:right">'+items.length+' vuelo'+(items.length===1?'':'s')+'</span></td></tr>'+items.map(f=>'<tr><td colspan="2" style="padding:10px 14px;border-top:1px solid #d5dfea"><strong style="color:'+color+'">'+escape(displayTime(f.start)+(f.end?' → '+displayTime(f.end):''))+'</strong><br><span style="font-size:12px;color:#52657a">'+escape(f.type||'Vuelo')+'</span><br><strong>Piloto:</strong> '+escape(f.pilot||'Sin asignar')+(f.student?'<br><strong>Estudiante / Cliente:</strong> '+escape(f.student):'')+(f.route?'<br><strong>Ruta:</strong> '+escape(f.route):'')+(f.relocationFrom?'<br><strong style="color:#b4232d">REUBICADO POR MANTENIMIENTO · DESDE '+escape(f.relocationFrom)+'</strong>':'')+'</td></tr>').join('')+'</table>';});
 const columns=[];for(let i=0;i<aircraftCards.length;i+=3){const cells=aircraftCards.slice(i,i+3).map(card=>'<td class="hp-aircraft-cell" width="33.33%" valign="top" style="width:33.33%;padding:0 6px">'+card+'</td>');while(cells.length<3)cells.push('<td class="hp-aircraft-cell" width="33.33%" style="width:33.33%;padding:0 6px"></td>');columns.push('<tr class="hp-aircraft-row">'+cells.join('')+'</tr>');}
 const cards=aircraftCards.length?'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%">'+columns.join('')+'</table>':statusNotice?'<p>El horario refleja este cambio operativo. Consulta la programación actual en Apps HP.</p>':'<p>No hay vuelos programados para este día.</p>';
 const domain=String(from).split('@')[1]||'localhost',deliveryKey=hash(publication.id+'|'+address(to)).slice(0,24);
 const statusTone=statusInfo.status==='operativo'?{background:'#e8f5e9',border:'#2e7d32',color:'#1b5e20'}:statusInfo.status==='grounded'||groundedReminder||groundedCancellation?{background:'#fff0f0',border:'#b4232d',color:'#8f1820'}:{background:'#fff8e1',border:'#f9a825',color:'#6d4c00'};
 const banner=groundedCancellation?'<p class="hp-status-banner" style="box-sizing:border-box;max-width:100%;padding:12px;line-height:1.45;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word;background:#fff0f0;border:1px solid #b4232d;color:#8f1820"><b>ALERTA ROJA · VUELO CANCELADO POR ESTADO DE AERONAVE</b> · '+escape(clean(groundedInfo.reason,300))+'</p>':groundedReminder?'<p class="hp-status-banner" style="box-sizing:border-box;max-width:100%;padding:12px;line-height:1.45;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word;background:#fff0f0;border:1px solid #b4232d;color:#8f1820"><b>ALERTA GROUNDED · '+escape(stage)+' · '+escape(clean(groundedInfo.aircraft,80))+'</b> · Confirmen si sigue GROUNDED.</p>':statusNotice?'<p class="hp-status-banner" style="box-sizing:border-box;max-width:100%;padding:12px;line-height:1.45;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word;background:'+statusTone.background+';border:1px solid '+statusTone.border+';color:'+statusTone.color+'"><b>ALERTA OPERATIVA · '+escape(clean(statusInfo.aircraft,40))+' · '+escape(statusLabel)+'</b>'+(statusInfo.restoring?' · La aeronave restableció sus operaciones.':' · Se está actualizando el horario publicado.')+'</p>':publication.maintenanceChange?'<p style="padding:12px;background:#fff0f0;border:1px solid #b4232d;color:#8f1820"><b>HORARIO ACTUALIZADO POR MANTENIMIENTO</b> · Las asignaciones afectadas aparecen resaltadas en rojo.</p>':draft?'<p style="padding:12px;background:#fff3cd;border:1px solid #edcf6e"><b>BORRADOR PARA DIRECCIÓN</b> · No es el horario oficial. La publicación automática está prevista para las 8:15 p. m., hora de Panamá.</p>':publication.practice?'<p style="padding:12px;background:#fff3cd;border:1px solid #edcf6e"><b>SIMULACIÓN DE REUNIÓN</b> · Temporal; no es oficial y no reserva vuelos.</p>':'';
 const warningHtml=warnings.length?'<section style="padding:12px;margin:0 0 16px;background:#fff3cd;border:1px solid #edcf6e"><strong>Revisar antes de publicar:</strong><ul>'+warnings.map(value=>'<li>'+escape(value)+'</li>').join('')+'</ul></section>':'';
 const canShare=!draft&&publication.practice!==true&&!statusNotice,whatsappShare=canShare?'<p style="margin:18px 0"><a href="'+escape('https://wa.me/?text='+encodeURIComponent(intro))+'" style="display:inline-block;padding:12px 18px;background:#128c7e;color:#fff;text-decoration:none;border-radius:7px;font-weight:bold">Compartir horario por WhatsApp</a></p>':'';
 const html='<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media(max-width:700px){.hp-aircraft-row{display:block!important}.hp-aircraft-cell{display:block!important;width:100%!important;max-width:100%!important;padding:0!important}}.hp-mail-title{overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word}.hp-status-banner{box-sizing:border-box;max-width:100%;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word;line-height:1.45}@media(max-width:480px){.hp-mail-body{padding:12px!important}.hp-mail-main{width:100%!important;max-width:100%!important}.hp-mail-title{font-size:20px!important;line-height:1.3!important}.hp-status-banner{padding:10px!important;font-size:15px!important;line-height:1.45!important}}</style></head><body class="hp-mail-body" style="font-family:Arial,sans-serif;color:#172b4d;margin:0;padding:20px;background:#f3f6fa"><main class="hp-mail-main" style="width:100%;max-width:1400px;margin:auto">'+banner+'<h1 class="hp-mail-title" style="font-size:22px;line-height:1.25;margin:0 0 8px;overflow-wrap:anywhere;word-wrap:break-word;word-break:break-word">'+escape(title)+'</h1><div style="color:#52657a;margin-bottom:16px">'+escape(dateLabel)+' · Hora de Panamá</div>'+warningHtml+cards+whatsappShare+'<p><a href="'+APP_URL+'">Abrir horario en la app</a></p></main></body></html>';
 return {from:{name:'Helicópteros Personales'+(publication.practice?' · SIMULACIÓN':''),address:from},to,subject:title,messageId:'<hp-itinerary-'+deliveryKey+'@'+domain+'>',text:intro,html,disableFileAccess:true,disableUrlAccess:true};
}
function deliverySummary(id,publication,recipients,receipts,updatedAt=new Date().toISOString()){
 const targets=[...new Set((Array.isArray(recipients)?recipients:[]).map(address).filter(Boolean))],byRecipient=targets.map(to=>receipts?.[hash(to)]||null),count=status=>byRecipient.filter(row=>row?.status===status).length,codeCounts={};
 const unaccountedCount=byRecipient.filter(row=>!['sent','review','failed','sending','retry'].includes(row?.status)).length;
 const retryTimes=byRecipient.map(row=>row?.status==='retry'?Number(row.nextAttemptAt):row?.status==='sending'?Number(row.startedAt)+240000:null).filter(value=>Number.isFinite(value)&&value>0);
 for(const row of byRecipient)if(typeof row?.code==='string')codeCounts[row.code]=(codeCounts[row.code]||0)+1;
 if(unaccountedCount)codeCounts['delivery-receipt-missing']=unaccountedCount;
 const notificationType=publication?.notificationType,kind=publication?.draft===true?'draft':['grounded-flight-reminder','grounded-flight-cancellation'].includes(notificationType)?notificationType:'publication';
 return {id,date:publication?.date||'',kind,recipientCount:targets.length,sentCount:count('sent'),reviewCount:count('review'),failedCount:count('failed'),pendingCount:count('sending')+count('retry'),unaccountedCount,codeCounts,...(retryTimes.length?{nextAttemptAt:Math.min(...retryTimes)}:{}),updatedAt};
}
async function deliver({db,event,from,recipients:targets,send,report=()=>{},now=()=>Date.now()}){
 const publication=event.data?.val(),id=event.params?.publicationId;
 const isReminderId=/^grounded-reminder-\d{4}-\d{2}-\d{2}-D[12]-[a-f0-9]{16}$/.test(String(id||'')),isGroundedCancellationId=/^grounded-cancellation-\d{4}-\d{2}-\d{2}-[a-f0-9]{18}$/.test(String(id||'')),isGroundedAlertId=isReminderId||isGroundedCancellationId;
 const validId=/^(publication-\d{4}-\d{2}-\d{2}|modified-\d{4}-\d{2}-\d{2}-[a-zA-Z0-9-]{12,100}|practice-\d{4}-\d{2}-\d{2}-[a-zA-Z0-9-]{12,100}|draft-\d{4}-\d{2}-\d{2}|aircraft-status-\d{4}-\d{2}-\d{2}-[a-zA-Z0-9-]{12,100})$/.test(id)||isGroundedAlertId,isDraftId=String(id||'').startsWith('draft-'),isStatusId=String(id||'').startsWith('aircraft-status-');
 if(!publication||publication.id!==id||!validId||!/\d{4}-\d{2}-\d{2}$/.test(publication.date)||!Array.isArray(publication.flights)&&!isStatusId||publication.practice===true&&!id.startsWith('practice-')||publication.draft===true&&!isDraftId||isDraftId&&publication.draft!==true||publication.notificationType==='aircraft-status'&&!isStatusId||isStatusId&&publication.notificationType!=='aircraft-status'||isReminderId&&publication.notificationType!=='grounded-flight-reminder'||isGroundedCancellationId&&publication.notificationType!=='grounded-flight-cancellation')throw Error('Evento de publicación del horario no válido.');
 const unique=[...new Set((targets||[]).map(address).filter(Boolean))],deliveryRoot='itineraryEmailDeliveries/'+id;
 if(!unique.length){report('recipients-empty',id);return;}
 let retry=false;
 for(const to of unique){
  const ref=db.ref(deliveryRoot+'/'+hash(to)),token=randomUUID(),startedAt=now();
  let claimed;
  try{claimed=await ref.transaction(old=>{
   if(['sent','failed','review'].includes(old?.status))return;
   if(old?.status==='retry'&&Number(old.nextAttemptAt)>startedAt)return;
   if(old?.status==='sending'){
    if(startedAt-old.startedAt<240000)return;
    return {...old,status:'review',code:'delivery-interrupted',updatedAt:startedAt};
   }
   if((old?.attempts||0)>=8)return {...old,status:'failed',code:'retry-limit',updatedAt:startedAt};
   return {status:'sending',attempts:(old?.attempts||0)+1,token,startedAt,updatedAt:startedAt};
  },undefined,false);}catch(error){
   const claimError=Error('No se pudo reclamar el envío antes de contactar SMTP.');
   claimError.cause=error;claimError.deliveryStage='claim';
   throw claimError;
  }
  const state=claimed.snapshot.val();
  if(!claimed.committed||state?.token!==token||state.status!=='sending'){
   if(state?.status==='sending'||state?.status==='retry')retry=true;
   if(claimed.committed&&['failed','review'].includes(state?.status))report(state.code,id);
   continue;
  }
  let outcome;
  try{
   const result=await send(message(publication,from,to));
   const accepted=Array.isArray(result?.accepted)&&result.accepted.some(value=>address(typeof value==='string'?value:value?.address)===to);
   if(!accepted){
    const errors=Array.isArray(result?.rejectedErrors)?result.rejectedErrors:[],first=errors[0]||{},responseCode=Number(first.responseCode)||undefined,command=String(first.command||result?.command||'').slice(0,32);
    const diagnostics={acceptedCount:Array.isArray(result?.accepted)?result.accepted.length:0,rejectedCount:Array.isArray(result?.rejected)?result.rejected.length:0,rejectedErrorCount:errors.length,responseCode:responseCode||null,command:command||''};
    throw Object.assign(Error('SMTP no confirmó la recepción.'),{responseCode,command,diagnostics});
   }
   outcome={status:'sent',acceptedAt:now(),code:'smtp-accepted'};
  }catch(error){
   const classification=failure(error),authRetry=error?.code==='EAUTH'&&Number(error?.responseCode)===535&&state.attempts===1,canRetry=classification.retry&&state.attempts<8||authRetry;
   const retryCode=authRetry?'smtp-auth-retry':classification.code;
   retry ||= canRetry;outcome={status:canRetry?'retry':classification.review?'review':'failed',code:canRetry?retryCode:classification.retry?'retry-limit':classification.code,...(canRetry?{nextAttemptAt:now()+30*60*1000}:{})};
   const diagnostics=error?.diagnostics||{responseCode:Number(error?.responseCode)||null,command:String(error?.command||'').slice(0,32)};
   if(error?.code)diagnostics.smtpErrorCode=String(error.code).slice(0,40);
   if(error?.errno)diagnostics.errno=String(error.errno).slice(0,40);
   if(error?.syscall)diagnostics.syscall=String(error.syscall).slice(0,40);
   report(outcome.code,id,diagnostics);
  }
  const finishedAt=now(),finalized=await ref.transaction(old=>{
   if(old===null)return {...state,...outcome,updatedAt:finishedAt};
   if(old.token!==token||old.status!=='sending')return old;
   return {...old,...outcome,updatedAt:finishedAt};
  },undefined,false);
  const saved=finalized.snapshot.val();
  if(!finalized.committed||saved?.token!==token||saved.status!==outcome.status||saved.code!==outcome.code){report('delivery-receipt-conflict',id);throw Error('No se confirmó el registro de entrega del horario.');}
 }
 if(retry)throw Error('Entrega del horario pendiente de reintento.');
}

module.exports={recipients,message,deliver,deliverySummary};
