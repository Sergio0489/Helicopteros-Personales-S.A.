'use strict';
(function(root){
 const iso=v=>{const s=String(v||'');if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);return m?`${m[3]}-${m[2]}-${m[1]}`:'';};
 function monthEnd(value){const m=String(value||'').match(/^(\d{2})\/(\d{4})$/)||String(value||'').match(/^(\d{4})-(\d{2})$/)?.slice(0,1).concat(String(value).slice(5,7),String(value).slice(0,4));if(!m||+m[1]<1||+m[1]>12)return '';return new Date(Date.UTC(+m[2],+m[1],0)).toISOString().slice(0,10);}
 function items(p){return [['Licencia de instructor',p.instructorExpiry],['Instructor de RPA',p.rpaInstructorExpiry],['Certificado médico',monthEnd(iso(p.medico).slice(0,7))],['Verificación de chárter',p.charter],...(p.verificaciones||[]).map(v=>['Verificación '+(v.nombre||''),v.fecha])].filter(([,d])=>iso(d)).map(([label,d])=>({label,date:iso(d)}));}
 function alerts(p,date='',time='',now=Date.now()){const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Panama'}).format(now);const target=iso(date)||today;const at=Math.max(now,Date.parse(target+'T'+(time||'00:00')+':00-05:00')||now);return items(p).map(i=>{const days=Math.round((Date.parse(i.date)-Date.parse(target>today?target:today))/86400000),expired=at>=Date.parse(i.date+'T12:01:00-05:00');return {...i,days,expired,level:expired?'danger':days<=5?'orange':days<=30?'warn':'ok'};});}
 function assertAssignment(pilots,names,date,time){for(const name of names.filter(Boolean)){const p=(pilots||[]).find(p=>String(p.nombre||'').trim().toLowerCase()===String(name).trim().toLowerCase());if(!p)continue;const expired=alerts(p,date,time).filter(a=>a.expired);if(expired.length)throw Error('No se puede asignar a '+name+': '+expired.map(a=>a.label+' vencido ('+a.date+')').join(', ')+'. Actualiza su expediente.');}}
 function validateChanges(before,after){for(const [oldRows,newRows,registry]of [[before.itinerarios,after.itinerarios,false],[before.school?.registry?.entries,after.school?.registry?.entries,true]])for(const f of newRows||[]){const old=(oldRows||[]).find(x=>x.id===f.id);if(old&&(registry?['pilot','copilot','date','aircraft']:['piloto','fecha','horaInicio','horaFin','aeronave']).every(k=>old[k]===f[k]))continue;if(f.deleted||f.cancelled||f.anulado)continue;assertAssignment(before.pilotos,registry?[f.pilot,f.copilot]:[f.piloto],registry?f.date:f.fecha,registry?'':f.horaFin||f.horaInicio);}}
 const api={iso,monthEnd,items,alerts,assertAssignment,validateChanges};if(typeof module==='object'&&module.exports)module.exports=api;else root.PilotValidity=api;
})(typeof globalThis!=='undefined'?globalThis:this);

function isMultimotor(reg){return ['HP-880BL','HP-18BLM','HP-1805BLM','HP1186'].includes(reg);}
function isDualTAC(reg){return ['HP880BL'].includes(String(reg||'').replace(/-/g,'').toUpperCase());}
const DUAL_TAC_METERS=[
 {key:'left',label:'TAC motor izquierdo',previous:'tac_izq_anterior',current:'tac_izq_actual',previousLog:'tacLeftPrevious100',currentLog:'tacLeftCurrent100',hoursLog:'tacLeftHours100'},
 {key:'right',label:'TAC motor derecho',previous:'tac_der_anterior',current:'tac_der_actual',previousLog:'tacRightPrevious100',currentLog:'tacRightCurrent100',hoursLog:'tacRightHours100'},
 {key:'hobbs',label:'Hobbs',previous:'hobbs_anterior',current:'hobbs_actual',previousLog:'hobbsPrevious100',currentLog:'hobbsCurrent100',hoursLog:'hobbsHours100'}
];
function hasDualTACLog(record){return !!record&&['tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100'].every(k=>record[k]!==undefined&&record[k]!==null&&record[k]!==''&&Number.isFinite(Number(record[k])));}
// ===== DRAWER HAMBURGUESA (móvil) =====
function openDrawer() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('drawerOverlay').classList.add('active');
  document.body.style.overflow = 'hidden';
}
function closeDrawer() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('drawerOverlay').classList.remove('active');
  document.body.style.overflow = '';
}
function initDrawer() {
  // Cerrar drawer al seleccionar un tab
  var sidebar = document.getElementById('sidebar');
  if (sidebar) {
    sidebar.addEventListener('click', function(e) {
      if (e.target.closest('.aircraft-tab')) closeDrawer();
    });
  }
}

// Vista independiente: copia inicial + almacenamiento solo en este navegador.
let previewData = structuredClone(window.CLOUD_INITIAL);
// Initialize missing per-side data without assuming an engine or propeller value.
for(const reg of ['HP-880BL','HP-18BLM','HP-1805BLM','HP1186']){
 const d=previewData.fleet[reg.replace(/[^a-zA-Z0-9]/g,'_')]||{};
 if(!d.component_schema_v2){
   for(const kind of ['motor','helice']){
     d[kind+'_serie_izq'] ??= d[kind+'_serie']||'';
     for(const field of ['fabricante','modelo','serie']) d[kind+'_'+field+'_der'] ??= '';
   }
   if(reg==='HP1186'){
     d.motor_fabricante_der ||= 'Lycoming';d.motor_modelo_der ||= 'TIO-540-J2BD';
     d.helice_fabricante_der ||= 'Hartzell';d.helice_modelo_der ||= 'HC-C4YR-2';
   }else{
     if(reg!=='HP-880BL'){
       d.helice_horas_sin_lado=d.ciclos_limite;
       d.ciclos_limite='';d.limite_helice='';
       if(parseFloat(d.helice_horas_sin_lado)>0)d.estatus_nota=(d.estatus_nota||'')+'\nHoras de hélices del registro anterior, sin lado identificado: '+d.helice_horas_sin_lado+' h. Pendiente de distribuir por lado.';
     }
     for(const key of ['ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos'])if(d[key]==null || parseFloat(d[key])===0)d[key]='';
     for(const key of ['limite_motor','limite_helice','helice1_limite','helice2_limite'])d[key]='';
   }
   d.component_schema_v2=true;
 }
 previewData.fleet[reg.replace(/[^a-zA-Z0-9]/g,'_')]=d;
}
const db={ref(path){return {
 async set(value){const next=structuredClone(previewData);next[path]=structuredClone(value);return commitPreview(next);},
 on(event,cb){cb({val:()=>structuredClone(previewData[path]||null)});},
 once(event,cb){cb({val:()=>structuredClone(previewData[path]||null)});}
};}};
function exportPreview(){ const blob=new Blob([JSON.stringify(window.failedCloudData||previewData,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob);a.download='respaldo-charters-sergio.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000); }
function panamaISO(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Panama',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function isoFecha(s){if(!s)return ''; if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;const m=s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);return m?m[3]+'-'+m[2]+'-'+m[1]:'';}
function fechaVista(s){const v=isoFecha(s);return v?v.slice(8)+'/'+v.slice(5,7)+'/'+v.slice(0,4):s;}
function dayNumber(s){const iso=isoFecha(s); if(!iso)return NaN;const [y,m,d]=iso.split('-').map(Number);const dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?dt.getTime()/86400000:NaN;}
// Firebase save/load
const aircraftDirty = new Set();
previewData.undoFleet ||= {};
function aircraftKey(reg){return reg.replace(/[^a-zA-Z0-9]/g,'_');}
function decodeAircraft(value){
  const d=structuredClone(value||{});
  for(const key of ['mantenimiento','documentos','bitacora_horas','bitacora_pedidos','bitacora_vencimientos']){
    if(d[key] && !Array.isArray(d[key]))d[key]=Object.keys(d[key]).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(k=>d[key][k]);
  }
  return d;
}
function updateUndoButtons(){
  fleet.forEach((ac,idx)=>{const b=document.getElementById('undo-btn-'+idx);if(b)b.disabled=!aircraftDirty.has(idx)&&!(previewData.undoFleet[aircraftKey(ac.reg)]||[]).length;});
}
async function commitPreview(next,onCommitted){
 try{window.HPCompany?.validateChanges(previewData,arguments[0]);window.HPSchoolInformation?.validateChanges(previewData,arguments[0]);PilotValidity.validateChanges(previewData,arguments[0]);window.HPSchoolCertificates?.validateChanges(previewData,arguments[0]);}catch(e){alert(e.message);return false;}

 try{await window.cloudWrite(next);const flightsChanged=JSON.stringify(previewData.itinerarios)!==JSON.stringify(next.itinerarios),inventoryChanged=JSON.stringify(previewData.inventory||null)!==JSON.stringify(next.inventory||null),pilotsChanged=JSON.stringify(previewData.pilotos||[])!==JSON.stringify(next.pilotos||[]);previewData=structuredClone(next);onCommitted?.();if(inventoryChanged)try{window.InventoryUI?.refresh?.();}catch(error){window.showCloudError(Error('El inventario se guardó, pero no se pudo actualizar su vista: '+error.message));}if(pilotsChanged){pilotosData.splice(0,pilotosData.length,...structuredClone(next.pilotos||[]));renderPilotos();window.PilotDossiers?.refresh();window.Registro?.refresh();}if(flightsChanged&&window.DASHBOARD_READY){flightsData=structuredClone(next.itinerarios||[]);renderDailySchedule();}return true;}
 catch(e){if(window.ROLE_VIEW){pilotosData.splice(0,pilotosData.length,...structuredClone(previewData.pilotos||[]));flightsData=structuredClone(previewData.itinerarios||[]);renderPilotos();renderCalendar();if(calSelectedDate)renderDayFlights(calSelectedDate);}window.showCloudError(e);return false;}
}
window.HPInventoryGet=()=>structuredClone(previewData);
function syncMergedCatalogMaintenanceState(next,beforeEventIds){
 const events=Array.isArray(next?.inventory?.catalogEvents)?next.inventory.catalogEvents.filter(event=>event?.type==='merged'&&!beforeEventIds.has(event.id)):[];
 if(!events.length||!window.HPInventoryCatalog?.repointReferences)return false;
 let updated=false;
 for(let idx=0;idx<fleet.length;idx++){
  const reg=fleet[idx].reg,key=aircraftKey(reg),snapshot={fleet:{[key]:structuredClone(state[idx]||{})}};let changed=false;
  for(const event of events){
   const target=next.inventory.items.find(item=>item.id===event.targetItemId);if(!target)continue;
   window.HPInventoryCatalog.repointReferences(previewData,event.sourceItemId,target);
   const before=JSON.stringify(snapshot.fleet[key].mantenimiento||[]);
   window.HPInventoryCatalog.repointReferences(snapshot,event.sourceItemId,target);
   changed ||= before!==JSON.stringify(snapshot.fleet[key].mantenimiento||[]);
  }
  if(changed){state[idx]=snapshot.fleet[key];renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);renderBitacoraPedidos(idx);updated=true;}
 }
 if(updated)updateUndoButtons();
 return updated;
}
function syncLotDateCorrectionMaintenanceState(next,beforeCorrectionIds){
 const events=Array.isArray(next?.inventory?.lotDateCorrections)?next.inventory.lotDateCorrections.filter(event=>!beforeCorrectionIds.has(event?.id)):[];
 let updated=false;
 for(const event of events){
  const idx=fleet.findIndex(aircraft=>String(aircraft.reg||'').replace(/[^a-zA-Z0-9]/g,'_')===String(event.aircraft||'').replace(/[^a-zA-Z0-9]/g,'_'));
  if(idx<0)continue;
  const serverAircraft=decodeAircraft(next.fleet?.[aircraftKey(event.aircraft)]||{}),local=state[idx];if(!local)continue;
  const sourceTask=(serverAircraft.mantenimiento||[]).find(task=>String(task.id||'')===String(event.taskId));
  const localTask=(local.mantenimiento||[]).find(task=>String(task.id||'')===String(event.taskId));
  const sourcePiece=sourceTask?.piezas?.find(piece=>String(piece.id||'')===String(event.pieceId));
  const localPiece=localTask?.piezas?.find(piece=>String(piece.id||'')===String(event.pieceId));
  if(!sourcePiece||!localPiece)continue;
  for(const field of ['fecha_recibida','fecha_consumo','dias_entrega'])localPiece[field]=sourcePiece[field];
  const sourceLog=(serverAircraft.bitacora_pedidos||[]).find(row=>String(row.piezaId||'')===String(event.pieceId));
  const localLog=(local.bitacora_pedidos||[]).find(row=>String(row.piezaId||'')===String(event.pieceId));
  if(sourceLog&&localLog)for(const field of ['fecha_recibida','dias'])localLog[field]=sourceLog[field];
  renderMaintList(idx,local.mantenimiento);renderSeguimiento(idx);renderBitacoraPedidos(idx);updated=true;
 }
 if(updated)updateUndoButtons();
 return updated;
}
window.HPInventoryCommit=async next=>{const beforeEventIds=new Set((previewData.inventory?.catalogEvents||[]).map(event=>event?.id)),beforeCorrectionIds=new Set((previewData.inventory?.lotDateCorrections||[]).map(event=>event?.id));const saved=await commitPreview(next);if(!saved)throw Error('No se pudo guardar el inventario. Revisa la conexión e intenta de nuevo.');syncMergedCatalogMaintenanceState(next,beforeEventIds);syncLotDateCorrectionMaintenanceState(next,beforeCorrectionIds);return true;};
async function saveData(reg,data,options={}){
  const key=aircraftKey(reg),next=structuredClone(previewData);
  if(options.inventory)next.inventory=structuredClone(options.inventory);
  const before=decodeAircraft(previewData.fleet[key]),after=decodeAircraft(data);
  appendVencimientoRecord(reg,before,after);
  if(JSON.stringify(before)!==JSON.stringify(after)){
    if(options.clearUndo){next.undoFleet||={};delete next.undoFleet[key];}else{next.undoFleet||={};const history=next.undoFleet[key] ||= [];history.push(before);if(history.length>20)history.shift();}
    next.fleet[key]=after;
  }
  const ok=await commitPreview(next,options.onCommitted);
  if(ok){
    data.bitacora_vencimientos=structuredClone(after.bitacora_vencimientos||[]);
    const idx=fleet.findIndex(ac=>ac.reg===reg);
    if(idx>=0){state[idx].bitacora_vencimientos=structuredClone(data.bitacora_vencimientos);renderVencimientoLog(idx);}
  }
  return ok;
}
async function undoAircraft(idx){
  const key=aircraftKey(fleet[idx].reg),next=structuredClone(previewData);
  let restored;
  if(aircraftDirty.has(idx)) restored=decodeAircraft(next.fleet[key]);
  else {const history=next.undoFleet[key]||[];if(!history.length)return;restored=decodeAircraft(history.pop());next.fleet[key]=restored;}
  const linked=d=>(d.bitacora_tac||[]).filter(r=>r.registryId).map(r=>[r.registryId,r.anterior,r.actual,r.hv]);
  if(!aircraftDirty.has(idx)&&JSON.stringify(linked(previewData.fleet[key]||{}))!==JSON.stringify(linked(restored))){alert('Este cambio está vinculado a Registro. Usa Corregir horas / TAC allí para mantener la sincronización.');return;}
  if(!await commitPreview(next))return;
  state[idx]=structuredClone(restored);aircraftDirty.delete(idx);
  const old=document.getElementById('panel-'+idx),replacement=buildPanel(fleet[idx],state[idx],idx);
  replacement.className=old.className;old.replaceWith(replacement);
  refreshPanel(idx);setupDates();updateSummary();buildResumen();updateUndoButtons();
  const msg=document.getElementById('save-msg-'+idx);msg.textContent='↶ Cambios deshechos';msg.style.opacity='1';
}
function loadData(reg) {
  return null;
}

async function loadAllFromFirebase() {
  if (!db) return {};
  return new Promise((resolve) => {
    db.ref('fleet').once('value', (snapshot) => {
      resolve(snapshot.val() || {});
    });
  });
}

async function savePilotos() {
  if (db) {
    const ok=await db.ref('pilotos').set(pilotosData);
    if(ok){
      renderPilotos();
      updatePilotDropdown();
      buildResumen();
      window.PilotDossiers?.refresh();
      window.Registro?.refresh();
    }
    return ok;
  }
}

const fleet = [
  { reg: "HP-1784", model: "Piper Warrior",        type: "fixed" },
  { reg: "HP-1819", model: "Piper Cherokee",       type: "fixed" },
  { reg: "HP-1930", model: "Grob G115",            type: "fixed" },
  { reg: "HP-1815", model: "Piper Warrior",        type: "fixed" },
  { reg: "HP-1579", model: "Piper Archer",         type: "fixed" },
  { reg: "HP-1907", model: "Piper Cherokee",       type: "fixed" },
  { reg: "HP-880BL",  model: "Piper Seneca",         type: "fixed" },
  { reg: "HP-18BLM",  model: "Beechcraft King Air",  type: "fixed" },
  {reg:"HP1186",model:"Piper Navajo Panther PA-31-325",type:"fixed"},
  { reg: "HP-1805BLM",model: "Piper Navajo", type: "fixed" },
  {reg:"HP-11BL",model:"Bell 206",type:"rotor"},
];

// Persistent data store (localStorage)
// localStorage saveData removed - using Firebase only
function loadData(reg) { return null; }

// Default empty aircraft data
function defaultAc(ac) {
  return {
    status: "",
    serial: "", year: "", voltaje: "", motor_fabricante: "", motor_modelo: "", motor_serie: "", helice_fabricante: "", helice_modelo: "", helice_serie: "", limite_motor: "", limite_helice: "", horas_diarias: "", horas_acum_50: "", horas_acum_100: "", bitacora_horas: [], ultimo_venc_hv: "", ultimo_venc_fecha: "",
    ...(isDualTAC(ac.reg)?{tac_izq_anterior:"",tac_izq_actual:"",tac_der_anterior:"",tac_der_actual:"",hobbs_anterior:"",hobbs_actual:""}:{}),
    horas_totales: "", horas_limite: "", fecha_50: "", fecha_100: "",
    ciclos_totales: "", ciclos_limite: "",
    helice1_ciclos: "", helice1_limite: "", fecha_helice1: "",
    helice2_ciclos: "", helice2_limite: "", fecha_helice2: "",
    horas_desde_revision: "", horas_hasta_revision: "", estatus_nota: "",
    mantenimiento: [
      { nombre: "", fecha: "", resuelto: false, piezas: [] },
      { nombre: "", fecha: "", resuelto: false, piezas: [] },
      { nombre: "", fecha: "", resuelto: false, piezas: [] },
    ],
    documentos: [
      { nombre: "Certificado de Aeronavegabilidad", vence: "", estado: "" },
      { nombre: "Matrícula", vence: "", estado: "" },
      { nombre: "ELT", vence: "", estado: "" },
      { nombre: "Pitot Estático", vence: "", estado: "" },
      { nombre: "Transponder/Encoder", vence: "", estado: "" },
      { nombre: "Peso y Balance", vence: "", estado: "" },

    ]
  };
}

function normalizeAircraftState(ac, value, previous = {}) {
  const defaultValues = defaultAc(ac);
  const prior = previous && typeof previous === 'object' && !Array.isArray(previous)
    ? structuredClone(previous)
    : {};
  const stored = value && typeof value === 'object' && !Array.isArray(value)
    ? structuredClone(value)
    : {};
  const normalized = Object.assign(structuredClone(defaultValues), prior, stored);
  for (const [key, fallback] of Object.entries(defaultValues)) {
    if (Array.isArray(fallback) && !Array.isArray(normalized[key])) {
      normalized[key] = Array.isArray(prior[key])
        ? structuredClone(prior[key])
        : structuredClone(fallback);
    }
  }
  return normalized;
}

function daysUntil(dateStr) { const n=dayNumber(dateStr)-dayNumber(panamaISO());return Number.isFinite(n)?n:null; }
function daysBadge(days) {
  if (days === null) return '<span class="days-badge days-empty">—</span>';
  if (days < 0) return `<span class="days-badge days-danger">VENC</span>`;
  if (days <= 5) return `<span class="days-badge days-orange">${days}d</span>`;
  if (days <= 30) return `<span class="days-badge days-warn">${days}d</span>`;
  return `<span class="days-badge days-ok">${days}d</span>`;
}
function pct(v, l) {
  const n = parseFloat(v), lim = parseFloat(l);
  if (!n || !lim) return null;
  return Math.min(100, Math.round(n / lim * 100));
}
// Hour indicators use the configured component limit.
function updateHorasWarning(input,limit) {
  if(!input)return;
  const value=Number(input.value||0);
  const level=[50,100].includes(limit)?inspectionFill(value,limit):(value>=limit?'fill-danger':'fill-ok');
  input.style.background=level==='fill-danger'?'rgba(204,17,34,.12)':level==='fill-warn'?'rgba(234,190,0,.15)':'';
  input.style.borderColor=level==='fill-danger'?'var(--danger)':level==='fill-warn'?'var(--warn)':'';
}

function setFechaHoy(elemId) {
  const el = document.getElementById(elemId);
  if (el) el.textContent = fechaVista(panamaISO());
}

// Shared by aircraft bars, Pendientes and itinerary warnings. Never invent a limit.
function vencHoursLevel(hv, limit) {
  if(hv==='' || hv==null || !Number.isFinite(Number(hv)) || !(Number(limit)>0) || !Number.isFinite(Number(limit)))return 'empty';
  const used=Number(hv),max=Number(limit);
  return used>=max?'danger':used>=max*.8?'warn':'ok';
}
function vencBarPct(hv, limit) {
  if(vencHoursLevel(hv,limit)==='empty')return 0;
  return Math.max(0,Math.min(100,Math.round(Number(hv)/Number(limit)*100)));
}
function vencBarCls(hv, limit) {
  return 'fill-'+vencHoursLevel(hv,limit);
}
function vencBarLabel(hv, limit) {
  if(!(Number(limit)>0)||!Number.isFinite(Number(limit)))return 'Límite pendiente de confirmar';
  if(vencHoursLevel(hv,limit)==='empty')return '—';
  const rem=Number(limit)-Number(hv),used=Math.round(Number(hv)/Number(limit)*100);
  return rem>0?`Quedan ${rem.toFixed(2)} HV (${100-used}%)`:'VENCIDO';
}
function aircraftHourAlerts(reg,d) {
  return vencimientoSnapshot(reg,d).map(c=>({...c,level:vencHoursLevel(c.total,c.limite)}))
    .filter(c=>c.level==='warn'||c.level==='danger');
}
// Configuration notices belong in Pendientes, not in expiration calculations.
function aircraftHourConfigurationAlerts(reg,d) {
  return vencimientoSnapshot(reg,d)
    .filter(c=>c.total!==null && (!(c.limite>0) || !Number.isFinite(c.limite)))
    .map(c=>({...c,level:'info'}));
}
function updateVencBar(tipo, idx, val, limit) {
  limit=state[idx][VENC_FIELD_MAP[tipo].limiteField];
  const tipoId = tipo === 'motor' ? 'motor' : (tipo === 'helices' ? 'helices' : tipo);
  const pb = document.getElementById('pb-' + tipoId + '-' + idx);
  const pct = document.getElementById('pct-' + tipoId + '-' + idx);
  if (pb) { pb.style.width = vencBarPct(val, limit) + '%'; pb.className = 'progress-fill ' + vencBarCls(val, limit); }
  if (pct) pct.textContent = vencBarLabel(val, limit);
  renderVencimientoLog(idx);
}

function fillCls(p) {
  if (p === null) return 'fill-empty';
  if (p >= 90) return 'fill-danger';
  if (p >= 70) return 'fill-warn';
  return 'fill-ok';
}
function buildGauge(val, max, color) {
  const v = parseFloat(val), m = parseFloat(max);
  if (!v || !m) return `<svg class="gauge-svg" viewBox="0 0 120 70"><path d="M 5 65 A 55 55 0 0 1 115 65" fill="none" stroke="#243550" stroke-width="10" stroke-linecap="round"/></svg>`;
  const p = Math.min(1, v / m);
  const r=55, cx=60, cy=65;
  const x2 = cx + r * Math.cos(Math.PI + p * Math.PI);
  const y2 = cy + r * Math.sin(Math.PI + p * Math.PI);
  const lg = p > 0.5 ? 1 : 0;
  return `<svg class="gauge-svg" viewBox="0 0 120 70">
    <path d="M 5 65 A 55 55 0 0 1 115 65" fill="none" stroke="#243550" stroke-width="10" stroke-linecap="round"/>
    <path d="M 5 65 A 55 55 0 ${lg} 1 ${x2} ${y2}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round" opacity="0.9"/>
  </svg>`;
}
function gaugeColor(v, m) {
  const p = parseFloat(v) / parseFloat(m);
  if (!p || isNaN(p)) return '#243550';
  if (p >= 0.85) return '#ff4455';
  if (p >= 0.6) return '#ffaa00';
  return '#00e599';
}

// Render one "Vencimiento en Horas" item (Motor, Helices, Helice1, Helice2, etc.)
// fieldMapKey: key in VENC_FIELD_MAP. manualInputId: id for the manual total input.
function vencItemHtml(idx, label, fieldMapKey, manualInputId, value, limite, fechaField, data, isLast) {
  const v = value !== undefined && value !== '' ? parseFloat(value).toFixed(2) : '';
  return `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
            <span class="field-label">${label}</span>
            <div style="display:flex;align-items:center;gap:6px">
              <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">Total manual:</span>
              <input type="number" class="field-input" id="${manualInputId}-${idx}" value="${v}" placeholder="0.00" min="0" step="0.01" inputmode="decimal" style="width:75px;font-size:10px" oninput="establecerTotalVenc('${fieldMapKey}',${idx},this.value)">
              <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">HV</span>
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:flex-end;gap:4px;margin-bottom:2px">
            <span style="font-family:'Orbitron',sans-serif;font-size:13px;color:var(--text)" id="acum-${fieldMapKey}-${idx}">${value!=='' && value!=null ? parseFloat(value).toFixed(2) : '—'}</span>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">/</span>
            <input type="number" id="limite-${fieldMapKey}-${idx}" value="${limite??''}" placeholder="Pendiente" min="0" step="0.01" inputmode="decimal" style="width:65px;font-family:'IBM Plex Mono',monospace;font-size:9px;border:1px solid var(--border);border-radius:8px;background:var(--panel2);color:var(--accent);text-align:center;padding:1px 4px" oninput="updateLimiteVenc('${fieldMapKey}',${idx},this.value)">
            <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--accent)">HV</span>
          </div>
          <div class="progress-bar" style="margin-bottom:2px">
            <div id="pb-${fieldMapKey}-${idx}" class="progress-fill ${vencBarCls(value,limite)}" style="width:${vencBarPct(value,limite)}%"></div>
          </div>
          <div style="display:flex;justify-content:space-between${isLast ? '' : ';margin-bottom:10px'}">
            <span class="pct-text" id="pct-${fieldMapKey}-${idx}">${vencBarLabel(value,limite)}</span>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">Actualizado: <span id="fecha-${fieldMapKey}-${idx}" style="color:var(--accent)">${fechaField||'—'}</span></span>
          </div>`;
}

function componentIcon(kind){
 const shape=kind==='motor'
 ? '<rect x="9" y="8" width="10" height="12" rx="2"/><path d="M9 10H4v3h5M9 16H3v3h6M19 10h5v3h-5M19 16h6v3h-6M11 8V5h6v3M12 20v3h4v-3M6 9v5M5 15v5M22 9v5M23 15v5"/>'
 : '<path d="M14 12C11 8 10 2 14 2c4 0 3 6 0 10ZM16 15c5-1 10 1 8 4s-7 1-8-4ZM12 15c-2 5-7 8-9 5s3-6 9-5Z"/><circle cx="14" cy="14" r="2.5"/>';
 return `<svg class="component-icon" viewBox="0 0 28 28" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}

function componentInfoMultimotor(kind, data, idx) {
  const title = kind === 'motor' ? componentIcon('motor')+' MOTORES' : componentIcon('helice')+' HÉLICES';
  const escapeAttr = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  return `<div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px">
    <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--accent2);letter-spacing:2px;margin-bottom:6px">${title}</div>
    ${['izq','der'].map(side => {
      const name = side === 'izq' ? 'IZQUIERDO' : 'DERECHO';
      return `<div style="margin-top:8px">
        <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:6px">${kind === 'motor' ? 'MOTOR' : 'HÉLICE'} ${side === 'izq' && kind === 'helice' ? 'IZQUIERDA' : side === 'der' && kind === 'helice' ? 'DERECHA' : name}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
        ${[['fabricante','FABRICANTE'],['modelo','MODELO'],['serie','N.º DE SERIE']].map(([field,label]) => {
          const key = kind + '_' + field + (side === 'der' ? '_der' : '');
          const initial = field === 'serie' ? data[kind + '_serie_' + side] : data[key];
          return `<div><div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">${label}</div><input type="text" class="field-input" id="${key}-${idx}" aria-label="${kind === 'motor' ? 'Motor' : 'Hélice'} ${side === 'izq' ? 'izquierdo' : 'derecho'} ${label.toLowerCase()}" value="${escapeAttr(initial)}" placeholder="${label === 'N.º DE SERIE' ? 'N.º de serie' : label}" style="width:100%;font-size:11px"></div>`;
        }).join('')}
        </div>
      </div>`;
    }).join('')}
  </div>`;
}

function buildPanel(ac, data, idx) {
  const panel = document.createElement('div');
  panel.className = 'aircraft-panel';
  panel.id = 'panel-' + idx;

  panel.innerHTML = `

    <div class="aircraft-header aircraft-detail-header">
      <div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <div class="aircraft-reg">${ac.reg}</div>
          <button class="save-btn" style="padding:8px 12px" onclick="savePanel(${idx})">💾 GUARDAR</button>
          <button class="save-btn" id="undo-btn-${idx}" style="padding:8px 12px;background:var(--panel2);color:var(--accent);box-shadow:none;border:1px solid var(--border)" onclick="undoAircraft(${idx})" title="Deshacer últimos cambios" aria-label="Deshacer últimos cambios" disabled>↶</button>
          <span class="save-msg" style="margin-left:0" id="save-msg-${idx}" aria-live="polite">✓ Guardado</span>
        </div>
        <div class="aircraft-model-line">${ac.model} ${ac.type === 'rotor' ? '· Helicóptero' : '· Ala fija'}</div>
      </div>
      <div class="status-select-wrap">
        <select class="status-select" id="status-${idx}" onchange="onStatusChange(${idx},this.value)">
          <option value="" ${!data.status?'selected':''}>Sin registrar</option>
          <option value="operativo" ${data.status==='operativo'?'selected':''}>✅ Operativo</option>
          <option value="mantenimiento" ${data.status==='mantenimiento'?'selected':''}>🔧 Mantenimiento</option>
          <option value="aog" ${data.status==='aog'?'selected':''}>🔴 GROUNDED</option>
        </select>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:8px">
          <div>
            <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">N.º DE SERIE</div>
            <input type="text" class="field-input" id="serial-${idx}" value="${data.serial||''}" placeholder="Ej: 12345" style="width:100%;font-size:11px">
          </div>
          <div>
            <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">AÑO</div>
            <input type="text" class="field-input" id="year-${idx}" value="${data.year||''}" placeholder="2020" style="width:100%;font-size:11px">
          </div>
          <div>
            <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">VOLTAJE</div>
            <input type="text" class="field-input" id="voltaje-${idx}" value="${data.voltaje||''}" placeholder="12V / 24V" style="width:100%;font-size:11px">
          </div>
        </div>
        ${isMultimotor(ac.reg) ? componentInfoMultimotor('motor', data, idx) : `
        <div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px">
          <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--accent2);letter-spacing:2px;margin-bottom:6px">${componentIcon('motor')} MOTOR</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">FABRICANTE</div>
              <input type="text" class="field-input" id="motor_fabricante-${idx}" value="${data.motor_fabricante||''}" placeholder="Ej: Lycoming" style="width:100%;font-size:11px">
            </div>
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">MODELO</div>
              <input type="text" class="field-input" id="motor_modelo-${idx}" value="${data.motor_modelo||''}" placeholder="Ej: O-360" style="width:100%;font-size:11px">
            </div>
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">N.º DE SERIE</div>
              <input type="text" class="field-input" id="motor_serie-${idx}" value="${data.motor_serie||''}" placeholder="N.º de serie" style="width:100%;font-size:11px">
            </div>
          </div>
        </div>
        `}
        ${isMultimotor(ac.reg) ? componentInfoMultimotor('helice', data, idx) : `
        <div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px">
          <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--accent2);letter-spacing:2px;margin-bottom:6px">${componentIcon('helice')} HÉLICE</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">FABRICANTE</div>
              <input type="text" class="field-input" id="helice_fabricante-${idx}" value="${data.helice_fabricante||''}" placeholder="Ej: Hartzell" style="width:100%;font-size:11px">
            </div>
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">MODELO</div>
              <input type="text" class="field-input" id="helice_modelo-${idx}" value="${data.helice_modelo||''}" placeholder="Ej: HC-C2YK" style="width:100%;font-size:11px">
            </div>
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:3px">N.º DE SERIE</div>
              <input type="text" class="field-input" id="helice_serie-${idx}" value="${data.helice_serie||''}" placeholder="N.º de serie" style="width:100%;font-size:11px">
            </div>
          </div>
        </div>
        `}
      </div>
    </div>

    <div class="divider-label">⏱ Horas de vuelo y ciclos</div>
    <div class="section-grid">
      <div class="card">
        <div class="card-title">✈ Inspección de 50 / 100 horas</div>

        ${isDualTAC(ac.reg)?`<div class="dual-tac-meter-grid">${DUAL_TAC_METERS.map(m=>`<div class="dual-tac-meter"><div class="field-label dual-tac-meter-title">${m.label}</div><div class="dual-tac-readings"><label class="field-label dual-tac-reading"><span>TAC anterior</span><input type="number" class="field-input" id="tac-${m.key}-anterior-${idx}" aria-label="${m.label} anterior" min="0" max="99999.99" step="0.01" inputmode="decimal" placeholder="00000.00" value="${data[m.previous]??''}" oninput="updateTAC(${idx},'${m.key==='hobbs'?'hobbs-previous':'engine'}')"></label><label class="field-label dual-tac-reading"><span>${m.key==='hobbs'?'TAC actual · automático · editable':'TAC actual'}</span><input type="number" class="field-input" id="tac-${m.key}-actual-${idx}" aria-label="${m.label} actual${m.key==='hobbs'?' calculado automáticamente y editable':''}" ${m.key==='hobbs'?'title="El Hobbs automático puede editarse manualmente."':''} min="0" max="99999.99" step="0.01" inputmode="decimal" placeholder="00000.00" value="${data[m.current]??''}" oninput="updateTAC(${idx},'${m.key==='hobbs'?'hobbs':'engine'}')"></label></div></div>`).join('')}</div>`:`<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px">
          <label class="field-label">TAC anterior<input type="number" class="field-input" id="tac-anterior-${idx}" aria-label="TAC anterior" min="0" max="99999.99" step="0.01" inputmode="decimal" placeholder="00000.00" value="${data.tac_anterior||''}" style="width:100%;margin-top:6px" oninput="updateTAC(${idx})"></label>
          <label class="field-label">TAC actual<input type="number" class="field-input" id="tac-actual-${idx}" aria-label="TAC actual" min="0" max="99999.99" step="0.01" inputmode="decimal" placeholder="00000.00" style="width:100%;margin-top:6px" oninput="updateTAC(${idx})"></label>
        </div>`}
        <div id="tac-msg-${idx}" aria-live="polite" style="font-size:11px;color:var(--muted);margin-bottom:10px">${isDualTAC(ac.reg)?'Hobbs actual = Hobbs anterior + mayor diferencia de motor. HV = Hobbs actual − Hobbs anterior. Ambos se pueden editar.':'Ingresa ambos TAC para calcular las horas.'}</div>
        <div class="inspection-controls"><button type="button" class="record-btn" onclick="openRecordEditor('inspection',${idx},-1,50)">✓ Resuelto · 50 horas</button><button type="button" class="record-btn" onclick="openRecordEditor('inspection',${idx},-1,100)">✓ Resuelto · 100 horas</button></div>
        <div class="field-row" style="margin-bottom:4px">
          <span class="field-label">Horas del día</span>
          <div style="display:flex;align-items:center;gap:6px">
            <input type="number" class="field-input" id="horas_diarias-${idx}" value="${data.horas_diarias||''}" placeholder="0.00" min="0" step="0.01" inputmode="decimal" style="width:80px" oninput="${isDualTAC(ac.reg)?`updateTAC(${idx},'horas_diarias')`:''}">
            <span class="field-unit">HV</span>
          </div>
        </div>
        <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);text-align:right;margin-bottom:10px">
          Último ingreso: <span id="fecha-diaria-${idx}" style="color:var(--accent)">${data.fecha_diaria||'—'}</span>
        </div>
        <div style="border-top:1px solid var(--border);padding-top:10px;margin-bottom:8px">
          <div class="field-row" style="margin-bottom:2px">
            <span class="field-label">Acum. 50 h</span>
            <div><input type="number" class="field-input" id="edit-acum50-${idx}" min="0" max="99999.99" step="0.01" inputmode="decimal" aria-label="Horas acumuladas de 50 horas" value="${parseFloat(data.horas_acum_50||0).toFixed(2)}" oninput="editInspectionHours(${idx},this)" style="width:100px"><span class="field-unit"> HV</span><span id="acum50-${idx}" hidden>${parseFloat(data.horas_acum_50||0).toFixed(2)} HV</span></div>
          </div>
          <div class="progress-bar" style="margin-bottom:8px">
            <div id="pb-50-${idx}" class="progress-fill ${inspectionFill(data.horas_acum_50, 50)}" style="width:${Math.min(100,parseFloat(data.horas_acum_50||0)/50*100)}%"></div>
          </div>
          <div class="field-row" style="margin-bottom:2px">
            <span class="field-label">Acum. 100 h</span>
            <span style="font-family:'Orbitron',sans-serif;font-size:13px;color:var(--text)" id="acum100-${idx}">${parseFloat(data.horas_acum_100||0).toFixed(2)} HV</span>
          </div>
          <div class="progress-bar">
            <div id="pb-100-${idx}" class="progress-fill ${inspectionFill(data.horas_acum_100, 100)}" style="width:${Math.min(100,parseFloat(data.horas_acum_100||0)/100*100)}%"></div>
          </div>
          ${canResetInspectionBar()?`<div class="inspection-controls" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><button type="button" class="record-btn" onclick="resetInspectionBar(${idx},50)" aria-label="Reiniciar barra de inspección de 50 horas">Reiniciar barra 50 h</button><button type="button" class="record-btn" onclick="resetInspectionBar(${idx},100)" aria-label="Reiniciar barra de inspección de 100 horas">Reiniciar barra 100 h</button></div>`:''}
          <div id="inspection-reset-log-${idx}" class="inspection-reset-history"></div>
        </div>
        <input type="hidden" id="horas_totales-${idx}" value="${data.horas_acum_50||''}">
        <input type="hidden" id="horas_limite-${idx}" value="${data.horas_acum_100||''}">
        <span id="fecha50-${idx}" style="display:none"></span>
        <span id="fecha100-${idx}" style="display:none"></span>
        <div id="pct-horas-${idx}" style="display:none"></div>
        <div id="pb-horas-${idx}" style="display:none"></div>
      </div>

      <div class="card" data-flight-log="${isDualTAC(ac.reg)?'dual':'standard'}">
        <div class="card-title">📋 Bitácora de Horas de Vuelo</div>
        <div class="flight-log-help"${isDualTAC(ac.reg)?'':' hidden'}>Cada registro muestra ambos TAC y el Hobbs medido; el tiempo contable de Hobbs y las inspecciones usa el TAC con mayor diferencia.</div>
        <div class="flight-log-header"${isDualTAC(ac.reg)?' hidden':''} style="display:grid;grid-template-columns:1fr 1fr 65px 65px 1.6fr;gap:6px;padding:4px 0;border-bottom:1px solid var(--dim)">
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">FECHA</span><span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">HORA</span><span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">HV DÍA</span><span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">ACUM.</span><span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">${isDualTAC(ac.reg)?'LECTURAS · TAC / HOBBS':' '}</span>
        </div>
        <div id="bitacora-horas-${idx}">
          <div style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">⚙️ Vencimientos en Horas</div>
        <div class="field-row" style="margin-bottom:4px">
          <span class="field-label">Horas del día</span>
          <div style="display:flex;align-items:center;gap:6px">
            <input type="number" class="field-input" id="horas-venc-dia-${idx}" placeholder="0.00" min="0" step="0.01" inputmode="decimal" style="width:80px" oninput="${isDualTAC(ac.reg)?`updateTAC(${idx},'horas-venc-dia')`:''}">
            <span class="field-unit">HV</span>
          </div>
        </div>
        <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px">
          ${vencItemHtml(idx, isMultimotor(ac.reg) ? 'Motor izquierdo' : 'Motor', 'motor', 'motor-manual', data.ciclos_totales, (isMultimotor(ac.reg)?data.limite_motor:data.limite_motor), data.fecha_motor, data, false)}
          ${vencItemHtml(idx, isMultimotor(ac.reg) ? 'Motor derecho' : 'Hélices', 'helices', 'helices-manual', data.ciclos_limite, data.limite_helice, data.fecha_helices, data, !isMultimotor(ac.reg))}
          ${isMultimotor(ac.reg) ? `
          <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:6px">
            ${vencItemHtml(idx, 'Hélice izquierda', 'helice1', 'helice1-manual', data.helice1_ciclos, data.helice1_limite, data.fecha_helice1, data, false)}
            ${vencItemHtml(idx, 'Hélice derecha', 'helice2', 'helice2-manual', data.helice2_ciclos, data.helice2_limite, data.fecha_helice2, data, true)}
          </div>` : ''}
        </div>
        <input type="hidden" id="ciclos_totales-${idx}" value="${data.ciclos_totales||''}">
        <input type="hidden" id="ciclos_limite-${idx}" value="${data.ciclos_limite||''}">
        ${isMultimotor(ac.reg) ? `
        <input type="hidden" id="helice1_ciclos-${idx}" value="${data.helice1_ciclos||''}">
        <input type="hidden" id="helice2_ciclos-${idx}" value="${data.helice2_ciclos||''}">` : ''}
        <div style="display:none"><div id="pb-ciclos-${idx}"></div><span id="pct-ciclos-${idx}"></span></div>
        <div id="ultimo-venc-${idx}" style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px;display:${data.ultimo_venc_hv?'flex':'none'};justify-content:space-between;align-items:center">
          <div>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">ÚLTIMO REGISTRO: </span>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:var(--accent);font-weight:700">${data.ultimo_venc_hv ? parseFloat(data.ultimo_venc_hv).toFixed(2) : ''} HV</span>
            <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-left:8px">${data.ultimo_venc_fecha||''}</span>
          </div>
          <button onclick="revertirVenc(${idx})" style="background:transparent;border:none;color:var(--danger);cursor:pointer;font-size:16px;padding:0 4px" title="Revertir último ingreso">✕</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">📊 Estatus</div>
        <div style="text-align:center;padding:12px 0 8px">
          <div id="estatus-badge-${idx}" style="font-family:'Orbitron',sans-serif;font-size:14px;font-weight:900;letter-spacing:1px;padding:10px 16px;border-radius:8px;display:inline-block;${
            data.status==='operativo'?'color:var(--ok);background:rgba(0,119,68,0.1);border:1px solid var(--ok)':
            data.status==='mantenimiento'?'color:var(--warn);background:rgba(204,119,0,0.1);border:1px solid var(--warn)':
            'color:var(--danger);background:rgba(204,17,34,0.1);border:1px solid var(--danger)'
          }">${
            (
              data.status==='operativo'?'✅ OPERATIVO':
              data.status==='mantenimiento'?'🔧 MANTENIMIENTO':
              data.status==='aog'?'🔴 GROUNDED':'SIN REGISTRAR'
            )
          }</div>
        </div>
        <div style="margin-top:8px">
          <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-bottom:4px">NOTA</div>
          <textarea id="estatus_nota-${idx}" placeholder="Motivo o descripción..." style="width:100%;font-family:'IBM Plex Sans',sans-serif;font-size:11px;padding:6px 8px;border:1px solid var(--border);border-radius:3px;background:var(--panel2);color:var(--text);resize:vertical;min-height:60px">${data.estatus_nota||''}</textarea>
        </div>
        <input type="hidden" id="horas_desde-${idx}" value="${data.horas_desde_revision||''}">
        <input type="hidden" id="horas_hasta-${idx}" value="${data.horas_hasta_revision||''}">
        <div id="gauge-wrap-${idx}" style="display:none"></div>
        <div id="gauge-val-${idx}" style="display:none"></div>
      </div>
    </div>

    <div class="divider-label">🔧 Taller</div>
    <div class="section-grid-2">
      <div class="card">
        <div class="card-title">🔧 Pendientes de Taller</div>
        <div style="display:grid;grid-template-columns:1fr 150px 60px auto auto;gap:8px;border-bottom:1px solid var(--dim);padding-bottom:6px;margin-bottom:4px">
          <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">TAREA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">FECHA DE CREACIÓN</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">DÍAS</span>
          <span></span>
          <span></span>
        </div>
        <div id="maint-list-${idx}"></div>
        <button class="add-row-btn" onclick="addMaintRow(${idx})">+ Agregar tarea</button>
      </div>
      <div class="card">
        <div class="card-title">📖 Bitácora de Mantenimientos</div>
        <div id="bitacora-list-${idx}">
          <div style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">📦 Seguimiento de Pedidos</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 80px 60px;gap:8px;padding:4px 0;border-bottom:1px solid var(--dim);margin-bottom:4px">
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">PIEZA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">TAREA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">PROVEEDOR</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">F. PEDIDO</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--warn)">DÍAS</span>
        </div>
        <div id="seguimiento-${idx}">
          <div style="font-family:IBM Plex Mono,monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin pedidos pendientes</div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">📦 Bitácora de Pedidos Recibidos</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 80px 80px 60px 30px;gap:6px;padding:4px 0;border-bottom:1px solid var(--dim);margin-bottom:4px">
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">PIEZA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">TAREA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">PROVEEDOR</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">PEDIDA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">RECIBIDA</span>
          <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">DÍAS</span>
          <span></span>
        </div>
        <div id="bitacora-pedidos-${idx}">
          <div style="font-family:IBM Plex Mono,monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>
        </div>
      </div>

      <div class="card" style="grid-column:1 / -1">
        <div class="card-title">📋 Bitácora de Vencimientos en Horas</div>
        <div id="venc-log-${idx}"></div>
      </div>
      <div class="card">
        <div class="card-title">📋 Documentos y certificaciones</div>
        <div id="doc-list-${idx}"></div>
        <button class="add-row-btn" onclick="addDocRow(${idx})">+ Agregar documento</button>
        <div class="emerg-section">
          <div class="emerg-title" onclick="toggleEmerg(${idx})">🚨 Equipos de Emergencia <span id="emerg-arrow-${idx}">▾</span></div>
          <div class="emerg-body" id="emerg-body-${idx}">${emergencyFieldsHtml(idx,data)}</div>
        </div>
      </div>
    </div>



    <div class="divider-label">📋 Bitácoras de tacómetros e inspecciones</div>
    <div class="section-grid-2">
      <div class="card"><div class="card-title">📋 Bitácora de Tacómetros</div><div id="tac-log-${idx}"></div></div>
      <div class="card"><div class="card-title">🔧 Bitácora de Inspecciones</div><div id="inspection-log-${idx}"></div></div>
    </div>
  `;

  arrangeAircraftHeader(panel);
  arrangeAircraftCards(panel);
  return panel;
}

function arrangeAircraftHeader(panel){
 const header=panel.querySelector('.aircraft-detail-header');if(!header)return;
 const identity=header.firstElementChild,info=header.querySelector('.status-select-wrap');
 const reg=identity.querySelector('.aircraft-reg'),model=identity.querySelector('.aircraft-model-line');
 const buttons=Array.from(identity.querySelectorAll('.save-btn')),msg=identity.querySelector('.save-msg');
 const select=info.querySelector('.status-select');
 const intro=document.createElement('div');intro.className='aircraft-heading';intro.append(reg,model);
 const toolbar=document.createElement('div');toolbar.className='aircraft-toolbar';
 const statusLabel=document.createElement('label');statusLabel.className='aircraft-status-control';
 const caption=document.createElement('span');caption.textContent='ESTATUS';statusLabel.append(caption,select);
 toolbar.append(...buttons,statusLabel);
 const details=document.createElement('div');details.className='aircraft-header-details';
 Array.from(info.children).forEach(child=>details.appendChild(child));
 Array.from(details.children).slice(1).forEach((child,i)=>{child.classList.add('header-component',i===0?'header-motor':'header-propeller');child.firstElementChild.classList.add('header-component-title');});
 header.replaceChildren(intro,toolbar,msg,details);
}

function arrangeAircraftCards(panel) {
  const sections = [
    ['inspection', 'Inspección de 50 / 100 horas'],
    ['flight', 'Bitácora de Horas de Vuelo'],
    ['venc', 'Vencimientos en Horas'],
    ['status', 'Estatus'],
    ['tac', 'Bitácora de Tacómetros'],
    ['inspections', 'Bitácora de Inspecciones'],
    ['pending', 'Pendientes de Taller'],
    ['maintenance', 'Bitácora de Mantenimientos'],
    ['tracking', 'Seguimiento de Pedidos'],
    ['orders', 'Bitácora de Pedidos Recibidos']
  ];
  const cards = Array.from(panel.querySelectorAll('.card'));
  const grid = document.createElement('div');
  grid.className = 'aircraft-layout';
  const anchor = panel.querySelector('.divider-label');
  panel.insertBefore(grid, anchor);
  sections.push(['hours-history','Bitácora de Vencimientos en Horas'],['documents','Documentos y certificaciones']);
  sections.forEach(([key, title]) => {
    const card = cards.find(c => c.querySelector('.card-title')?.textContent.includes(title));
    if (!card) return;
    card.dataset.section = key;
    grid.appendChild(card);
    if (['tracking', 'orders'].includes(key)) {
      const header = card.querySelector('.card-title').nextElementSibling;
      const list = header.nextElementSibling;
      const scroll = document.createElement('div');
      scroll.className = 'compact-table-scroll';
      scroll.tabIndex = 0;
      scroll.setAttribute('role', 'region');
      scroll.setAttribute('aria-label', title + ': desplazar horizontalmente');
      const content = document.createElement('div');
      content.className = 'compact-table-content';
      card.insertBefore(scroll, header);
      scroll.appendChild(content);
      content.append(header, list);
    }
  });
  const workshop=document.createElement('div');
  workshop.className='workshop-row';
  const pending=grid.querySelector('[data-section="pending"]');
  const maintenance=grid.querySelector('[data-section="maintenance"]');
  if(pending&&maintenance){grid.insertBefore(workshop,pending);workshop.append(pending,maintenance);}
  const ordersRow=document.createElement('div');
  ordersRow.className='workshop-row orders-row';
  const tracking=grid.querySelector('[data-section="tracking"]');
  const orders=grid.querySelector('[data-section="orders"]');
  if(tracking&&orders){grid.insertBefore(ordersRow,tracking);ordersRow.append(tracking,orders);}
  panel.querySelectorAll(':scope > .divider-label').forEach(el => el.remove());
  panel.querySelectorAll(':scope > .section-grid, :scope > .section-grid-2').forEach(el => {
    if (!el.children.length) el.remove();
  });
}


function adjustedInspectionHours(old50,old100,new50){
 const a=tacCents(String(new50));if(!Number.isFinite(a))return null;
 const b=Math.round(Number(old100||0)*100)+a-Math.round(Number(old50||0)*100);
 if(b<0)return null;
 return {h50:(a/100).toFixed(2),h100:(b/100).toFixed(2)};
}
function editInspectionHours(idx,input){
 const d=state[idx],v=adjustedInspectionHours(d.horas_acum_50,d.horas_acum_100,input.value);
 input.setCustomValidity(v?'':'Ingresa horas válidas; el acumulado de 100 no puede quedar negativo.');
 if(!v)return;
 d.horas_acum_50=v.h50;d.horas_acum_100=v.h100;d.horas_totales=v.h50;d.horas_limite=v.h100;
 for(const n of [50,100]){
  const value=d['horas_acum_'+n],label=document.getElementById('acum'+n+'-'+idx),bar=document.getElementById('pb-'+n+'-'+idx);
  if(label)label.textContent=value+' HV';
  if(bar){bar.style.width=Math.min(100,Number(value)/n*100)+'%';bar.className='progress-fill '+(inspectionFill(value,n));}
 }
}
const EMERGENCY_TYPES=[['salvavidas','🦺 Salvavidas',4],['extintor','🧯 Extintores',1],['flares','🚨 Flares',2],['botiquin','🩹 Botiquín',1]];
function equipmentDates(d,key,min){
 const stored=d['emerg_'+key+'_fechas'];const dates=Array.isArray(stored)?stored.slice():[d['emerg_'+key]||''];
 while(dates.length<min)dates.push('');return dates;
}
function emergencyFieldsHtml(idx,d){
 return '<div class="emergency-equipment-grid">'+EMERGENCY_TYPES.map(([key,label,min])=>{
 const dates=equipmentDates(d,key,min),canAdd=true;
 return `<div class="equipment-column"><div class="field-label">${label}</div><div class="equipment-dates">${dates.map((value,j)=>`<div class="equipment-date"><label for="emerg-${key}-${idx}-${j}">${key==='botiquin'?'Vencimiento':'Unidad '+(j+1)}</label><input type="date" class="doc-date-input" data-equipment="${key}" data-preserve-empty data-default-today-on-open id="emerg-${key}-${idx}-${j}" value="${value}" onchange="changeEmergencyDate(${idx},'${key}',${j},this)"><span class="emerg-badge">${docStatusBadge(value)}</span></div>`).join('')}</div>${canAdd?`<button type="button" class="add-row-btn" onclick="addEmergencyDate(${idx},'${key}')">+ Agregar fecha</button>`:''}</div>`;
 }).join('')+'</div>';
}
function changeEmergencyDate(idx,key,j,input){
 const d=state[idx],min=EMERGENCY_TYPES.find(x=>x[0]===key)[2],dates=equipmentDates(d,key,min);
 dates[j]=input.value;d['emerg_'+key+'_fechas']=dates;d['emerg_'+key]=dates[0]||'';
 input.closest('.equipment-date').querySelector('.emerg-badge').innerHTML=docStatusBadge(input.value);
}
function collectEmergencyDates(idx,d){
 for(const [key,,min] of EMERGENCY_TYPES){
  const fields=Array.from(document.querySelectorAll('#emerg-body-'+idx+' input[data-equipment="'+key+'"]'));
  const dates=fields.length?fields.map(x=>x.value):equipmentDates(d,key,min);
  d['emerg_'+key+'_fechas']=dates;d['emerg_'+key]=dates[0]||'';
 }
}
function addEmergencyDate(idx,key){
 if(!EMERGENCY_TYPES.some(t=>t[0]===key))return;
 const d=state[idx];collectEmergencyDates(idx,d);d['emerg_'+key+'_fechas'].push('');
 document.getElementById('emerg-body-'+idx).innerHTML=emergencyFieldsHtml(idx,d);
}
function emergencyAlerts(d){return EMERGENCY_TYPES.flatMap(([key,label,min])=>equipmentDates(d,key,min).map((fecha,j)=>[label.replace(/^\S+\s/, '')+' '+(j+1),fecha]));}

function diasTranscurridos(fechaStr) {const n=dayNumber(panamaISO())-dayNumber(fechaStr);return Number.isFinite(n)?n:null;}

function estadoPiezaBadge(estado) {
  if (estado === 'disponible') return '<span style="font-family:IBM Plex Mono,monospace;font-size:8px;padding:1px 6px;border-radius:8px;background:rgba(0,102,204,0.1);color:var(--accent)">DISPONIBLE</span>';
  if (estado === 'pedida') return '<span style="font-family:IBM Plex Mono,monospace;font-size:8px;padding:1px 6px;border-radius:8px;background:rgba(204,119,0,0.1);color:var(--warn)">PEDIDA</span>';
  if (estado === 'recibida') return '<span style="font-family:IBM Plex Mono,monospace;font-size:8px;padding:1px 6px;border-radius:8px;background:rgba(0,119,68,0.1);color:var(--ok)">RECIBIDA</span>';
  if (estado === 'inventario') return '<span style="font-family:IBM Plex Mono,monospace;font-size:8px;padding:1px 6px;border-radius:8px;background:rgba(0,119,68,0.1);color:var(--ok)">INVENTARIO</span>';
  return '<span style="font-family:IBM Plex Mono,monospace;font-size:8px;padding:1px 6px;border-radius:8px;background:var(--dim);color:var(--muted)">PENDIENTE</span>';
}

function isDirectorView() {
  return !window.ROLE_VIEW || window.ROLE_VIEW.role === 'Director';
}
function canResetInspectionBar(){return !window.ROLE_VIEW&&typeof window.isDirectorUser==='function'&&window.isDirectorUser();}
function requestInspectionResetReason(reg,limitHours){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='record-dialog';
  dialog.innerHTML='<form><h3>Reiniciar barra de inspección de '+limitHours+' horas · '+escapeRecord(reg)+'</h3><p>El acumulado se pondrá en cero y el motivo quedará registrado en el historial.</p><label class="full-field">Motivo obligatorio<textarea name="reason" maxlength="500" rows="4" required placeholder="Explica por qué se reinicia esta barra"></textarea></label><div class="record-error" role="alert"></div><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="submit" class="save-btn">Reiniciar barra</button></div></form>';
  const form=dialog.querySelector('form'),input=form.elements.reason;let settled=false;
  const finish=value=>{if(settled)return;settled=true;resolve(value);};
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
  input.oninput=()=>input.setCustomValidity('');
  form.onsubmit=event=>{event.preventDefault();const reason=input.value.trim();if(!reason){input.setCustomValidity('El motivo es obligatorio.');input.reportValidity();return;}finish(reason);dialog.close();};
  dialog.addEventListener('close',()=>{finish('');dialog.remove();});
  document.body.append(dialog);dialog.showModal();input.focus();
 });
}
async function resetInspectionBar(idx,limitHours){
  limitHours=Number(limitHours);
  if(!canResetInspectionBar()||![50,100].includes(limitHours)||!fleet[idx])return false;
  const reg=fleet[idx].reg,reason=await requestInspectionResetReason(reg,limitHours);if(!reason)return false;
  if(aircraftDirty.has(idx)&&!await savePanel(idx))return false;
  if(!canResetInspectionBar())return false;
  if(aircraftDirty.size){alert('Guarda primero los cambios pendientes en las demás aeronaves.');return false;}
  if(window.hasDraftChanges?.()){alert('Guarda o descarta los cambios pendientes antes de reiniciar una barra.');return false;}
  const d=state[idx],key='horas_acum_'+limitHours,current=Number(d[key]||0);
  if(!Number.isFinite(current)||current<0){alert('El acumulado actual no es válido. Revisa las horas antes de reiniciar.');return false;}
  if(typeof window.cloudResetInspectionBar!=='function'){alert('No está disponible el guardado seguro del reinicio. Actualiza la aplicación e inténtalo de nuevo.');return false;}
  const previousReason=window.ChangeHistory?.getReason?.()||'';
  const requestId=globalThis.crypto?.randomUUID?.()||'reset-'+Date.now()+'-'+Math.random().toString(16).slice(2);
  window.ChangeHistory?.setReason?.(reason.trim());
  let result;
  const app=document.getElementById('dashboard-app'),busyIndicator=document.getElementById('cloud-busy');
  const wasInert=app?.inert??false,wasBusyHidden=busyIndicator?.hidden??true,wasBusyText=busyIndicator?.textContent||'';
  if(app){app.dataset.inspectionResetLock='true';app.inert=true;}
  if(busyIndicator){busyIndicator.hidden=false;busyIndicator.textContent='Consultando y guardando reinicio…';}
  try{result=await window.cloudResetInspectionBar({reg,limitHours,expectedBefore:current.toFixed(2),id:requestId,reason:reason.trim()});}
  catch(error){window.ChangeHistory?.setReason?.(previousReason);alert(error.message||'No se pudo guardar el reinicio.');return false;}
  finally{
    if(app){delete app.dataset.inspectionResetLock;app.inert=wasInert;}
    if(busyIndicator){busyIndicator.hidden=wasBusyHidden;busyIndicator.textContent=wasBusyText;}
  }
  if(result.stale){
    window.ChangeHistory?.setReason?.(previousReason);
    state[idx]=normalizeAircraftState(fleet[idx],result.aircraft,state[idx]);aircraftDirty.delete(idx);refreshPanel(idx);updateSummary();buildResumen();
    alert('Las horas cambiaron desde que abriste el panel. Actualicé los datos; revisa el acumulado y vuelve a reiniciar si aún corresponde.');
    if(result.rebased)location.reload();
    return false;
  }
  if(!result.ok){window.ChangeHistory?.setReason?.(previousReason);return false;}
  if(result.noChange)window.ChangeHistory?.setReason?.(previousReason);
  if(result.alreadyApplied)window.ChangeHistory?.consume?.(reason.trim());
  state[idx]=normalizeAircraftState(fleet[idx],result.aircraft,state[idx]);aircraftDirty.delete(idx);refreshPanel(idx);updateSummary();buildResumen();updateUndoButtons();
  if(result.rebased)location.reload();
  return true;
}
function requestInspectionDeleteReason(reg,record){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog');dialog.className='record-dialog';
  dialog.innerHTML='<form><h3>Eliminar inspección · '+escapeRecord(reg)+'</h3><p>Registro del '+escapeRecord(record.fecha)+' · '+escapeRecord(record.tipo)+' horas. El cambio se guardará en el historial.</p><label class="full-field">Motivo obligatorio<textarea name="reason" maxlength=500 rows=4 required placeholder="Explica por qué se creó esta inspección por error"></textarea></label><div class="record-error" role="alert"></div><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="submit" class="save-btn">Eliminar inspección</button></div></form>';
  const form=dialog.querySelector('form'),input=form.elements.reason;let settled=false;
  const finish=value=>{if(settled)return;settled=true;resolve(value);};
  dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();input.oninput=()=>input.setCustomValidity('');
  form.onsubmit=event=>{event.preventDefault();const reason=input.value.trim();if(!reason){input.setCustomValidity('El motivo es obligatorio.');input.reportValidity();return;}finish(reason);dialog.close();};
  dialog.addEventListener('close',()=>{finish('');dialog.remove();});document.body.append(dialog);dialog.showModal();input.focus();
 });
}
function inspectionResetOffsets(d,limitHours){return window.HPInspectionHistory.resetEvents(d,limitHours).map(event=>event.offset);}
function recomputeInspectionAccumulators(d){window.HPInspectionHistory.rebuild(d);}
async function deleteInspectionRecord(idx,ri){
 if(!canResetInspectionBar()||!fleet[idx])return false;
 const initial=state[idx]?.bitacora_inspecciones?.[ri];if(!initial)return false;
 const reason=await requestInspectionDeleteReason(fleet[idx].reg,initial);if(!reason)return false;
 if(aircraftDirty.has(idx)&&!await savePanel(idx))return false;
 if(!canResetInspectionBar())return false;
 const d=structuredClone(state[idx]),records=Array.isArray(d.bitacora_inspecciones)?d.bitacora_inspecciones:[],record=records[ri],logs=Array.isArray(d.bitacora_horas)?d.bitacora_horas:[];
 if(!record||![50,100].includes(Number(record.tipo))||!Number.isInteger(record.hour_offset)||record.hour_offset<0||record.hour_offset>logs.length){alert('No se puede recalcular esta inspección porque falta su posición en la bitácora.');return false;}
 const previousReason=window.ChangeHistory?.getReason?.()||'';records.splice(ri,1);d.bitacora_inspecciones=records;d.proxima_inspeccion=records.length?records[records.length-1].proxima:'';
 try{window.HPInspectionHistory.rebuild(d,{anchors:[{record,index:ri}]});}catch(error){alert(error.message||'No se pudo reconstruir el historial. No se eliminó la inspección.');return false;}
 d.bitacora_horas=logs;
 window.ChangeHistory?.setReason?.(reason.trim());
 const ok=await saveData(fleet[idx].reg,d);if(!ok){window.ChangeHistory?.setReason?.(previousReason);return false;}
 state[idx]=d;aircraftDirty.delete(idx);refreshPanel(idx);updateTAC(idx);updateSummary();buildResumen();updateUndoButtons();return true;
}

function diasEntreFechas(inicio, fin) {
  const a = dayNumber(inicio), b = dayNumber(fin);
  return Number.isFinite(a) && Number.isFinite(b) ? b - a : null;
}

function diasEntregaVista(dias) {
  return dias === null || dias === undefined ? '—' : dias < 0 ? 'Revisar fechas' : dias + 'd';
}

function maintenancePermission(page,box,action='edit'){
  const view=window.ROLE_VIEW;if(!view||view.role==='Director')return true;
  return !!window.HPBoxes?.permissions(view.policy||{},page,box)?.[action];
}
function normalizeInventorySearch(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();}
function inventoryUnitNeedsReview(item){return Array.isArray(item?.unitHistory)&&item.unitHistory.some(change=>change?.kind!=='before-stock');}
function inventoryBalanceIndex(inventory={}){
  const usedByLot=new Map();
  for(const move of inventory.movements||[])if(move.type==='issue'||move.type==='count-adjustment'&&move.adjustmentDirection==='decrease')usedByLot.set(move.lotId,(usedByLot.get(move.lotId)||0)+Number(move.quantity||0));
  const availableByLot=new Map(),availableByItem=new Map();
  for(const lot of inventory.lots||[]){const available=Math.max(0,Number(lot.quantity||0)-(usedByLot.get(lot.id)||0));availableByLot.set(lot.id,available);if(!['unserviceable','quarantine'].includes(lot.condition))availableByItem.set(lot.itemId,(availableByItem.get(lot.itemId)||0)+available);}
  return {availableByLot,availableByItem};
}
function maintenanceInventoryCodeKey(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/gi,'').toUpperCase();}
function generatedMaintenanceInventoryCode(name,items){
  const slug=normalizeInventorySearch(name).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').toUpperCase()||'ARTICULO';
  const base=('MNT-'+slug).slice(0,94),codes=new Set((items||[]).map(item=>maintenanceInventoryCodeKey(item.code)));
  let candidate=base,suffix=2;
  while(codes.has(maintenanceInventoryCodeKey(candidate))){const ending='-'+suffix++;candidate=base.slice(0,100-ending.length)+ending;}
  return candidate;
}
function maintenanceReceiptLots(inventory,requestId){return (inventory?.lots||[]).filter(lot=>lot.purchaseRequestId===requestId&&lot.source==='receipt').slice().sort((a,b)=>String(a.receivedAt||'').localeCompare(String(b.receivedAt||''))||String(a.id).localeCompare(String(b.id)));}
function latestMaintenanceReceiptDate(lots){return (lots||[]).map(lot=>lot.receivedAt).filter(value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')).sort().at(-1)||'';}
function maintenanceReceiptIsSynchronized(piece,lots,requestedQuantity){
  if(!piece||piece.estado!=='recibida'||!Array.isArray(lots)||!lots.length)return false;
  const quantity=Number(requestedQuantity),received=lots.reduce((sum,lot)=>sum+Number(lot.quantity||0),0);
  if(!Number.isFinite(quantity)||Math.abs(received-quantity)>1e-9)return false;
  const expected=lots.map(lot=>String(lot.id)).sort(),declared=(Array.isArray(piece.inventoryReceiptLotIds)?piece.inventoryReceiptLotIds:piece.inventoryReceiptLotId?[piece.inventoryReceiptLotId]:[]).map(String).sort();
  return expected.length===declared.length&&expected.every((id,index)=>id===declared[index])&&piece.fecha_recibida===latestMaintenanceReceiptDate(lots);
}
function setMaintenanceReceiptLots(piece,lots){
  const ids=(lots||[]).map(lot=>String(lot.id)),legacyId=String(piece.inventoryReceiptLotId||'');piece.inventoryReceiptLotIds=ids;
  if(ids.length===1)piece.inventoryReceiptLotId=ids[0];else if(!ids.includes(legacyId))delete piece.inventoryReceiptLotId;
  const latest=latestMaintenanceReceiptDate(lots);if(latest)piece.fecha_recibida=latest;
}
function ensureMaintenanceCatalogItem(piece,inventory,{allowCreate=true,confirmCreate=false}={}){
  inventory.items ||= [];
  const name=String(piece?.nombre||'').trim(),enteredCode=String(piece?.code||'').trim();
  if(!window.HPInventoryCatalog?.match)throw Error('No se pudo cargar la validación del catálogo. Recarga la página antes de guardar el pedido.');
  const match=window.HPInventoryCatalog.match(inventory.items,enteredCode,name);
  if(match.ambiguous)throw Error(match.matchedBy==='code'?'Ese código coincide con más de un artículo. Revisa el catálogo antes de guardar el pedido.':'Hay varios artículos con un nombre equivalente. Indica el código correcto para evitar duplicados.');
  let item=match.item||null;
  // A unique catalog code is authoritative. Keep the requested name as entered
  // (it may be an invoice alias) and link the order to that existing catalog item.
  if(item){piece.code=item.code;piece.inventoryItemId=item.id;return {item,created:false};}
  if(!allowCreate)return {item:null,created:false};
  if(!maintenancePermission('inventario','catalog','edit'))throw Error('El artículo no existe en el inventario. Tu cargo necesita permiso para agregarlo al catálogo antes de guardar el pedido.');
  if(!name)throw Error('Escribe el nombre del artículo antes de guardarlo en el inventario.');
  if(confirmCreate&&!window.confirm(`No existe “${name}”${enteredCode?' ('+enteredCode+')':''} en el catálogo. Si continúas, se creará el artículo sin saldo y se guardarán el pedido y la recepción con los datos ingresados. ¿Deseas continuar?`))return {item:null,created:false,cancelled:true};
  const code=enteredCode||generatedMaintenanceInventoryCode(name,inventory.items);
  if(inventory.items.some(row=>maintenanceInventoryCodeKey(row.code)===maintenanceInventoryCodeKey(code)))throw Error('Ya existe un artículo con ese código. Revisa el nombre y el código.');
  item={id:globalThis.crypto?.randomUUID?.()||`maintenance-item-${Date.now()}-${inventory.items.length}`,code,description:name,unit:'pieza',unitLabel:'pieza',minimumStock:null,traceabilityMode:'none',active:true};
  inventory.items.push(item);piece.code=item.code;piece.inventoryItemId=item.id;
  return {item,created:true};
}

function ensureMaintenanceIdentifiers(task,piece,idx,mi,pi){
  const makeId=(kind,position)=>globalThis.crypto?.randomUUID?.()||`${kind}-${Date.now()}-${idx}-${mi}-${position}`;
  if(task&&(task.id==null||String(task.id).trim()===''))task.id=makeId('maintenance-task','task');
  if(piece&&(piece.id==null||String(piece.id).trim()===''))piece.id=makeId('maintenance-piece',pi);
  return {taskId:task?.id,pieceId:piece?.id};
}

function syncMaintenancePieceForm(piece,form){
  if(!piece||!form)return piece;
  for(const key of ['nombre','code','fecha_pedido','proveedor','quantity','unitPriceCents','fecha_recibida','deliveredBy','receivedBy']){
    const input=form.querySelector(`[data-piece-field="${key}"]`);if(!input)continue;
    const value=String(input.value??'');
    if(key==='quantity')piece.quantity=value.trim()===''?null:Number(value);
    else if(key==='unitPriceCents')piece.unitPriceCents=value.trim()===''?null:Math.round(Number(value)*100);
    else piece[key]=value;
  }
  return piece;
}

function changePieceMode(idx,mi,pi,value){
  const task=state[idx]?.mantenimiento?.[mi],piece=task?.piezas?.[pi];if(!task||!piece||piece.inventoryMovementIds?.length)return;
  if(piece.inventoryRequestId&&value!=='recibido'){alert('Esta pieza ya tiene un pedido registrado en Inventario. Conserva el origen “Por pedido” y marca “Recibido” cuando llegue.');renderMaintList(idx,state[idx].mantenimiento);return;}
  ensureMaintenanceIdentifiers(task,piece,idx,mi,pi);
  piece.workflowVersion=1;piece.tipo=value==='inventario'?'inventario':'pedido';
  piece.estado=value==='recibido'?'recibida':value==='inventario'?'inventario':'pedida';
  if(value==='inventario'){piece.inventorySearch=piece.inventoryItemLabel||'';piece.quantity??=1;piece.fecha_consumo||=panamaISO();}
  aircraftDirty.add(idx);updateUndoButtons();
  renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);
}

async function confirmInventoryPiece(idx,mi,pi){
  const aircraft=fleet[idx],task=state[idx]?.mantenimiento?.[mi],piece=task?.piezas?.[pi];
  if(!aircraft||!task||!piece||piece.tipo!=='inventario'||piece.inventoryMovementIds?.length)return false;
  if(!maintenancePermission('inventario','issues')){alert('Tu cargo no tiene permiso para entregar artículos del inventario.');return false;}
  const inv=previewData.inventory||{},balances=inventoryBalanceIndex(inv),item=(inv.items||[]).find(row=>row.id===piece.inventoryItemId),quantity=Number(piece.quantity),issueDate=isoFecha(piece.fecha_consumo),lots=(inv.lots||[]).filter(lot=>lot.itemId===piece.inventoryItemId&&!['unserviceable','quarantine'].includes(lot.condition)).map(lot=>({lot,available:balances.availableByLot.get(lot.id)||0})).filter(row=>row.available>1e-9).sort((a,b)=>String(a.lot.receivedAt||a.lot.createdAt||'').localeCompare(String(b.lot.receivedAt||b.lot.createdAt||''))||String(a.lot.lotNumber||'').localeCompare(String(b.lot.lotNumber||''),'es',{numeric:true}));
  if(!item||item.active===false||item.needsReconciliation||inventoryUnitNeedsReview(item)){alert('Selecciona un producto activo y con unidad revisada.');return false;}
  if(!Number.isFinite(quantity)||quantity<=0||!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)||!piece.deliveredBy?.trim()||!piece.receivedBy?.trim()){alert('Completa cantidad, fecha, quién entrega y quién recibe.');return false;}
  const stock=lots.reduce((sum,row)=>sum+row.available,0);if(quantity>stock+1e-9){alert(`Existencia insuficiente. Disponible: ${stock} ${item.unitLabel||item.unit||'unidad'}.`);return false;}
  ensureMaintenanceIdentifiers(task,piece,idx,mi,pi);
  const deliveredBy=String(piece.deliveredBy).trim(),receivedBy=String(piece.receivedBy).trim();
  let remaining=quantity;const allocations=[];for(const row of lots){if(remaining<=1e-9)break;const amount=Math.min(remaining,row.available);allocations.push({...row,quantity:amount});remaining-=amount;}
  const knownCost=allocations.every(row=>Number.isFinite(row.lot.unitCostCents)),totalCents=knownCost?allocations.reduce((sum,row)=>sum+Math.round(row.quantity*row.lot.unitCostCents),0):null;
  const lotSummary=allocations.map(row=>`${row.lot.lotNumber||'Lote'} (${row.lot.supplier||'sin proveedor'}): ${row.quantity}`).join('\n');
  const costSummary=totalCents==null||!maintenancePermission('inventario','costs','view')?'':'\nCosto estimado: USD '+(totalCents/100).toFixed(2);
  const rememberPending=async()=>{const pending=structuredClone(previewData),key=aircraftKey(aircraft.reg),pendingAircraft=decodeAircraft(pending.fleet[key]||state[idx]);pendingAircraft.mantenimiento=structuredClone(state[idx].mantenimiento||[]);const pendingTask=pendingAircraft.mantenimiento.find(row=>row.id===task.id),pendingPiece=pendingTask?.piezas?.find(row=>row.id===piece.id);if(!pendingPiece)throw Error('La pieza ya no existe.');pendingPiece.inventoryMovementIds=[];pendingPiece.tipo='inventario';pendingPiece.estado='inventario';pending.fleet[key]=pendingAircraft;pending.inventory ||= {version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[]};await window.HPInventoryCommit(pending);state[idx].mantenimiento=structuredClone(pendingAircraft.mantenimiento);renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);};
  if(!window.confirm(`Se descontarán ${quantity} ${item.unitLabel||item.unit||'unidad'} de ${item.code} · ${item.description} para ${aircraft.reg} el ${issueDate}.\n${lotSummary}${costSummary}\n\n¿Confirmas el descuento?`)){try{await rememberPending();alert('No se descontó ninguna cantidad. La pieza quedó pendiente de confirmación y la tarea no se podrá cerrar hasta confirmar el descuento o cambiar el origen.');}catch(error){alert(error.message||'No se pudo guardar la pieza pendiente. No se descontó inventario.');}return false;}
  const next=structuredClone(previewData);next.inventory ||= {version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[]};next.inventory.movements ||= [];
  const nextAircraft=decodeAircraft(next.fleet[aircraftKey(aircraft.reg)]||state[idx]);nextAircraft.mantenimiento=structuredClone(state[idx].mantenimiento||[]);const nextTask=(nextAircraft.mantenimiento||[]).find(row=>row.id===task.id);
  if(!nextTask)throw Error('La tarea cambió. Actualiza la página.');
  const nextPiece=(nextTask.piezas||[]).find(row=>row.id===piece.id);if(!nextPiece)throw Error('La pieza ya no existe.');
  const movementIds=[];for(const allocation of allocations){const id=globalThis.crypto?.randomUUID?.()||`maintenance-issue-${Date.now()}-${movementIds.length}`;movementIds.push(id);next.inventory.movements.push({id,type:'issue',itemId:item.id,lotId:allocation.lot.id,quantity:allocation.quantity,aircraft:aircraft.reg,deliveredBy,receivedBy,maintenanceReference:String(task.nombre||task.id).slice(0,180),maintenanceTaskId:String(task.id),maintenancePieceId:String(piece.id),maintenanceDate:issueDate});}
  Object.assign(nextPiece,{workflowVersion:1,tipo:'inventario',estado:'inventario',inventoryMovementIds:movementIds,inventoryItemId:item.id,inventoryItemLabel:item.code+' · '+item.description,quantity,fecha_consumo:issueDate,deliveredBy,receivedBy,unit:item.unitLabel||item.unit||'unidad'});next.fleet[aircraftKey(aircraft.reg)]=nextAircraft;
  try{await window.HPInventoryCommit(next);state[idx].mantenimiento=structuredClone(nextAircraft.mantenimiento);state[idx].mantenimiento[mi]=structuredClone(nextTask);renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);renderBitacoraPedidos(idx);updateUndoButtons();return true;}
  catch(error){alert(error.message||'No se pudo descontar el inventario.');renderMaintList(idx,state[idx].mantenimiento);return false;}
}

function renderMaintList(idx, items) {
  const container = document.getElementById('maint-list-' + idx);
  if (!container) return;
  const expanded=new Set([...container.querySelectorAll('[id^="piezas-"]')].filter(node=>node.style.display!=='none').map(node=>node.id));
  container.innerHTML = '';
  if (!items || !items.length) return;
  items.forEach((m, mi) => {
    if (m.resuelto) return; // skip resolved tasks
    const director = isDirectorView();
    const dias = diasTranscurridos(m.fecha);
    const piezas = Array.isArray(m.piezas) ? m.piezas : [];
    const wrap = document.createElement('div');
    wrap.style = 'border-bottom:1px solid var(--border);padding:10px 0';
    wrap.id = 'maint-wrap-' + idx + '-' + mi;

    // Main row
    const mainRow = document.createElement('div');
    mainRow.className = 'workshop-task-row' + (director ? ' workshop-task-row-director' : '');
    mainRow.style = `display:grid;grid-template-columns:1fr 150px 60px auto auto${director ? ' auto' : ''};gap:8px;align-items:center;margin-bottom:6px`;
    mainRow.innerHTML = `
      <input type="text" class="maint-input" placeholder="Tarea de mantenimiento" value="${m.nombre||''}" onchange="updateMaint(${idx},${mi},'nombre',this.value)">
      <input type="date" class="maint-input" aria-label="Fecha de creación del pendiente" title="Fecha de creación" value="${isoFecha(m.fecha)||''}" onchange="updateMaint(${idx},${mi},'fecha',this.value);renderMaintList(${idx},state[${idx}].mantenimiento)">
      <span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:var(--accent);font-weight:700;text-align:center">${dias !== null ? dias + 'd' : '—'}</span>
      <button onclick="togglePiezas(${idx},${mi})" style="font-family:'IBM Plex Mono',monospace;font-size:8px;background:transparent;border:1px solid var(--border);border-radius:8px;padding:2px 7px;cursor:pointer;color:var(--muted)">🔩 Piezas</button>
      <button onclick="resolverTarea(${idx},${mi})" style="font-family:'IBM Plex Mono',monospace;font-size:8px;background:rgba(0,119,68,0.1);border:1px solid var(--ok);border-radius:8px;padding:2px 7px;cursor:pointer;color:var(--ok)">✓ Resuelto</button>
      ${director ? `<button type="button" onclick="eliminarPendienteTaller(${idx},${mi})" title="Eliminar pendiente de taller" aria-label="Eliminar pendiente de taller" style="font-family:'IBM Plex Mono',monospace;font-size:8px;background:rgba(180,30,30,.08);border:1px solid var(--danger);border-radius:8px;padding:2px 7px;cursor:pointer;color:var(--danger)">✕ Eliminar</button>` : ''}
    `;
    wrap.appendChild(mainRow);

    // Piezas section
    const piezasDiv = document.createElement('div');
    piezasDiv.id = 'piezas-' + idx + '-' + mi;
    piezasDiv.style = `display:${expanded.has(piezasDiv.id)?'block':'none'};margin-left:12px;margin-top:4px`;

    piezas.forEach((p, pi) => {
      const pRow = document.createElement('div');
      pRow.dataset.maintenancePieceForm=`${idx}-${mi}-${pi}`;
      const mode=p.tipo==='inventario'||p.estado==='inventario'?'inventario':p.estado==='recibida'?'recibido':'pedido';
      const isInventory=mode==='inventario';
      const issued=Array.isArray(p.inventoryMovementIds)&&p.inventoryMovementIds.length>0;
      const orderSaved=Boolean(p.inventoryRequestId);
      const savedRequest=(previewData.inventory?.reorderRequests||[]).find(row=>row.id===p.inventoryRequestId);
      const receivedLots=orderSaved?maintenanceReceiptLots(previewData.inventory,savedRequest?.id):[];
      const receivedQuantity=receivedLots.reduce((sum,lot)=>sum+Number(lot.quantity||0),0);
      const requestedQuantity=Number(savedRequest?.quantity??p.quantity??0);
      const receiptPartial=orderSaved&&receivedQuantity>1e-9&&receivedQuantity<requestedQuantity-1e-9;
      const latestReceiptDate=latestMaintenanceReceiptDate(receivedLots);
      const receiptDates=[...new Set(receivedLots.map(lot=>lot.receivedAt).filter(Boolean))].sort();
      const costEditable=maintenancePermission('inventario','costs');
      const issueEditable=maintenancePermission('inventario','issues');
      const catalogEditable=maintenancePermission('inventario','catalog');
      const orderCanSavePrice=orderSaved&&costEditable&&savedRequest?.unitPriceCents==null;
      const orderReceiptSaved=orderSaved&&maintenanceReceiptIsSynchronized(p,receivedLots,requestedQuantity);
      const orderStatusMessage=!orderSaved
        ?catalogEditable?'Si el artículo no existe, al guardar podrás confirmar su creación; se agregará sin saldo y se registrará su lote recibido.':'Si el artículo no existe, un usuario con permiso de catálogo deberá agregarlo para guardar el pedido.'
        :receiptPartial?`Recepción parcial: ${receivedQuantity} de ${requestedQuantity}; faltan ${Math.max(0,requestedQuantity-receivedQuantity)}. Fechas de lote: ${receiptDates.join(', ')}.`
        :orderReceiptSaved?`✓ Pedido recibido en ${receivedLots.length} lote${receivedLots.length===1?'':'s'}. Fecha de última recepción: ${latestReceiptDate}.`
        :receivedQuantity>=requestedQuantity-1e-9?`Recepción completa en Inventario. Selecciona “Recibido” y guarda la recepción para sincronizar ${receivedLots.length} lote${receivedLots.length===1?'':'s'} con Mantenimiento.`
        :p.estado==='recibida'&&!costEditable?'✓ Pedido guardado. Llegada anotada; falta que un usuario con permiso de costos registre el lote. El saldo sigue en 0.'
        :orderCanSavePrice?'✓ Pedido guardado en Inventario. Falta guardar el precio unitario antes de recibir el lote.'
        :'✓ Pedido guardado en Inventario. El saldo sigue en 0 hasta registrar la recepción del lote.';
      const showOrderSaveButton=!orderReceiptSaved&&(p.estado==='recibida'||!orderSaved||orderCanSavePrice);
      const orderSaveControl=showOrderSaveButton
        ?`<button type="button" onclick="recibirPieza(${idx},${mi},${pi})" style="font-family:'IBM Plex Mono',monospace;font-size:9px;background:rgba(0,119,68,0.1);color:var(--ok);border:1px solid var(--ok);border-radius:8px;padding:6px 8px;cursor:pointer">${p.estado==='recibida'?'Guardar recepción':orderSaved?'Guardar precio':'Guardar pedido'}</button>`
        :`<span role="status" style="font:600 10px 'IBM Plex Mono',monospace;color:var(--ok)">${orderReceiptSaved?'✓ Lote recibido':'✓ Pedido guardado'}</span>`;
      pRow.style = 'padding:6px 0;border-bottom:1px solid var(--dim)';
      const orderFields = !isInventory ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;align-items:end;padding-left:8px;margin-top:6px">
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">CÓDIGO (opcional)<input type="text" maxlength="100" data-piece-field="code" class="maint-input" placeholder="Código del artículo" value="${escapeRecord(p.code||'')}" ${orderSaved?'disabled':''} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'code',this.value)"></label>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">FECHA DEL PEDIDO<input type="date" data-piece-field="fecha_pedido" class="maint-input" value="${escapeRecord(p.fecha_pedido||'')}" ${orderSaved?'disabled':''} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'fecha_pedido',this.value)"></label>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">PROVEEDOR<input type="text" maxlength="180" data-piece-field="proveedor" class="maint-input" placeholder="Proveedor" value="${escapeRecord(p.proveedor||'')}" ${orderSaved?'disabled':''} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'proveedor',this.value)"></label>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">CANTIDAD<input type="number" min="0.001" step="0.001" data-piece-field="quantity" class="maint-input" value="${escapeRecord(p.quantity??1)}" ${orderSaved?'disabled':''} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'quantity',this.value)"></label>
          <label data-permission-page="inventario" data-permission-box="costs" style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">PRECIO UNITARIO (USD)<input type="number" min="0" step="0.01" data-piece-field="unitPriceCents" class="maint-input" value="${Number.isSafeInteger(p.unitPriceCents)?(p.unitPriceCents/100).toFixed(2):''}" ${costEditable&&(!orderSaved||savedRequest?.unitPriceCents==null)?'':'disabled title="Requiere permiso de costos o el precio del pedido ya está registrado"'} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'unitPriceCents',this.value)"></label>
          ${p.estado==='recibida'?`<label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">${receivedLots.length?'ÚLTIMA RECEPCIÓN':'FECHA DE RECEPCIÓN'}<input type="date" class="maint-input" value="${escapeRecord(latestReceiptDate||p.fecha_recibida||'')}" ${receivedLots.length?'disabled title="La fecha se toma de los lotes recibidos en Inventario"':''} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'fecha_recibida',this.value)"></label><label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">REFERENCIA / FACTURA<input type="text" maxlength="80" class="maint-input" value="${escapeRecord(p.purchaseReference||'')}" placeholder="Referencia del proveedor" style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'purchaseReference',this.value)"></label><label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">LOTE DEL FABRICANTE<input type="text" maxlength="120" class="maint-input" value="${escapeRecord(p.manufacturerLot||'')}" placeholder="Opcional" style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'manufacturerLot',this.value)"></label><label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">CONDICIÓN<select class="maint-input" onchange="updatePieza(${idx},${mi},${pi},'condition',this.value)"><option value="" ${!p.condition?'selected':''}>Sin informar</option><option value="serviceable" ${p.condition==='serviceable'?'selected':''}>Apta para servicio</option><option value="unserviceable" ${p.condition==='unserviceable'?'selected':''}>No utilizable</option><option value="quarantine" ${p.condition==='quarantine'?'selected':''}>Cuarentena</option></select></label><label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">VENCE<input type="date" class="maint-input" value="${escapeRecord(p.expiresAt||'')}" style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'expiresAt',this.value)"></label><label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">CERTIFICADO / REFERENCIA<input type="text" maxlength="180" class="maint-input" value="${escapeRecord(p.certificateReference||'')}" style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'certificateReference',this.value)"></label>`:''}
          ${p.estado==='recibida'?`<label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">ENTREGÓ<input type="text" maxlength="120" class="maint-input" value="${escapeRecord(p.deliveredBy||'')}" placeholder="Nombre" style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'deliveredBy',this.value)"></label><label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">RECIBIÓ<input type="text" maxlength="120" class="maint-input" value="${escapeRecord(p.receivedBy||'')}" placeholder="Nombre" style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'receivedBy',this.value)"></label>`:''}
          <div role="status" aria-live="polite" style="grid-column:1/-1;font:600 11px 'IBM Plex Sans',sans-serif;color:${orderSaved?'var(--ok)':'var(--muted)'};background:${orderSaved?'rgba(0,119,68,0.10)':'transparent'};border:${orderSaved?'1px solid rgba(0,119,68,0.45)':'0'};border-radius:8px;padding:${orderSaved?'7px 9px':'0'}">${orderStatusMessage}</div>
          ${orderSaveControl}
        </div>` : `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;align-items:end;padding-left:8px;margin-top:6px">
          <div style="grid-column:1/-1;font:8px 'IBM Plex Mono',monospace;color:var(--muted)"><label for="piece-inventory-search-${idx}-${mi}-${pi}">BUSCAR EN INVENTARIO</label><span style="display:grid;grid-template-columns:minmax(0,1fr) 42px;gap:5px;margin-top:3px"><input id="piece-inventory-search-${idx}-${mi}-${pi}" data-piece-inventory-search type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="piece-inventory-options-${idx}-${mi}-${pi}" class="maint-input" placeholder="Escribe código o nombre" value="${escapeRecord(p.inventorySearch||p.inventoryItemLabel||'')}" ${issueEditable&&!issued?'':'disabled'} style="font-size:10px;width:100%;margin:0"><button type="button" data-piece-inventory-toggle aria-label="Mostrar todos los artículos del inventario" aria-expanded="false" ${issueEditable&&!issued?'':'disabled'} style="font-size:16px;border:1px solid var(--border);border-radius:8px;background:var(--panel2);color:var(--text);cursor:pointer">▾</button></span></div>
          <div id="piece-inventory-options-${idx}-${mi}-${pi}" data-piece-inventory-results role="listbox" style="grid-column:1/-1;display:none;max-height:250px;overflow-y:auto;gap:4px;padding:5px;border:1px solid var(--border);border-radius:8px;background:var(--panel2)"></div>
          <div style="font:10px 'IBM Plex Sans',sans-serif;color:var(--text)">${p.inventoryItemId?`Artículo: ${escapeRecord(p.inventoryItemLabel||'Seleccionado')}`:'Selecciona un artículo de la lista.'}</div>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">CANTIDAD<input type="number" min="0.001" step="0.001" class="maint-input" value="${escapeRecord(p.quantity??1)}" ${issueEditable&&!issued?'':'disabled'} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'quantity',this.value)"></label>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">FECHA DE ENTREGA<input type="date" class="maint-input" value="${escapeRecord(p.fecha_consumo||panamaISO())}" ${issueEditable&&!issued?'':'disabled'} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'fecha_consumo',this.value)"></label>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">ENTREGÓ<input type="text" class="maint-input" placeholder="Nombre" value="${escapeRecord(p.deliveredBy||'')}" ${issueEditable&&!issued?'':'disabled'} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'deliveredBy',this.value)"></label>
          <label style="font:8px 'IBM Plex Mono',monospace;color:var(--muted)">RECIBIÓ<input type="text" class="maint-input" placeholder="Nombre" value="${escapeRecord(p.receivedBy||'')}" ${issueEditable&&!issued?'':'disabled'} style="font-size:10px;width:100%;margin-top:3px" onchange="updatePieza(${idx},${mi},${pi},'receivedBy',this.value)"></label>
          ${issued?`<span role="status" style="font-size:10px;color:var(--ok)">✓ Descuento confirmado · ${p.inventoryMovementIds.length} lote(s)</span>`:`<button type="button" data-piece-inventory-confirm ${issueEditable?'':'disabled title="Requiere permiso para asignar inventario"'} style="font-size:9px;background:var(--accent);color:white;border:1px solid var(--accent);border-radius:8px;padding:6px 8px;cursor:pointer">Confirmar y descontar</button>`}
        </div>`;
      pRow.innerHTML = `
        <div style="display:grid;grid-template-columns:minmax(140px,1fr) minmax(140px,180px) auto;gap:6px;align-items:center">
          <input type="text" maxlength="240" data-piece-field="nombre" class="maint-input" placeholder="Nombre o descripción de la pieza" value="${escapeRecord(p.nombre||'')}" ${issued||orderSaved?'disabled':''} style="font-size:10px" onchange="updatePieza(${idx},${mi},${pi},'nombre',this.value)">
          <select aria-label="Origen de la pieza" onchange="changePieceMode(${idx},${mi},${pi},this.value)" ${issued?'disabled':''} style="font-family:'IBM Plex Mono',monospace;font-size:9px;padding:5px 6px;border:1px solid var(--border);border-radius:8px;background:var(--panel2);color:var(--text)">
            <option value="pedido" ${mode==='pedido'?'selected':''}>Por pedido</option>
            <option value="recibido" ${mode==='recibido'?'selected':''}>Recibido</option>
            <option value="inventario" ${mode==='inventario'?'selected':''}>En inventario</option>
          </select>
          <button type="button" onclick="removePieza(${idx},${mi},${pi})" ${issued?'disabled title="La entrega confirmada no se puede borrar"':''} style="background:transparent;border:none;color:var(--danger);cursor:pointer;font-size:12px">✕</button>
        </div>${orderFields}
      `;
      if(isInventory){
        const search=pRow.querySelector('[data-piece-inventory-search]'),results=pRow.querySelector('[data-piece-inventory-results]');
        const toggle=pRow.querySelector('[data-piece-inventory-toggle]');
        const updateResults=(open=true)=>{
          const inv=previewData.inventory||{},query=normalizeInventorySearch(search?.value||''),balances=inventoryBalanceIndex(inv),catalog=Array.isArray(inv.items)?inv.items:[];
          p.inventorySearch=search?.value||'';
          const matches=catalog.filter(item=>!query||normalizeInventorySearch([item.code,item.description].join(' ')).includes(query));
          if(!results)return;results.replaceChildren();
          if(!matches.length){const empty=document.createElement('div');empty.textContent=query?'No hay artículos que coincidan.':'El inventario no tiene artículos registrados.';empty.style.cssText='font-size:10px;color:var(--muted);padding:6px';results.appendChild(empty);}
          for(const item of matches){
            const available=balances.availableByItem.get(item.id)||0;
            const unavailableReason=available<=0?'Sin existencia':item.active===false?'Inactivo':item.needsReconciliation?'Requiere conciliación':inventoryUnitNeedsReview(item)?'Unidad por revisar':'';
            const disabled=!!unavailableReason||!issueEditable||issued;
            const button=document.createElement('button');button.type='button';button.setAttribute('role','option');button.setAttribute('aria-disabled',String(disabled));button.disabled=disabled;
            button.textContent=`${item.code} · ${item.description} · ${available} ${item.unitLabel||item.unit||'unidad'}${unavailableReason?' · '+unavailableReason:''}`;
            button.title=unavailableReason||(!issueEditable?'Requiere permiso para asignar inventario':'');
            button.style.cssText='display:block;width:100%;text-align:left;font-size:9px;border:1px solid var(--border);border-radius:7px;padding:7px;background:var(--panel);color:var(--text);cursor:pointer';
            if(disabled)button.style.cssText+=';opacity:.58;cursor:not-allowed';
            button.onclick=()=>{if(disabled)return;p.inventoryItemId=item.id;p.inventoryItemLabel=item.code+' · '+item.description;p.nombre=p.nombre||item.description;p.inventorySearch=p.inventoryItemLabel;aircraftDirty.add(idx);updateUndoButtons();renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);};results.appendChild(button);
          }
          results.style.display=open?'grid':'none';
          if(toggle){toggle.textContent=open?'▴':'▾';toggle.setAttribute('aria-label',open?'Ocultar artículos del inventario':'Mostrar todos los artículos del inventario');}
          toggle?.setAttribute('aria-expanded',String(open));search?.setAttribute('aria-expanded',String(open));
        };
        search?.addEventListener('input',()=>{
          if(p.inventoryItemId){const selected=(previewData.inventory?.items||[]).find(item=>item.id===p.inventoryItemId),current=normalizeInventorySearch(search.value),allowed=[p.inventoryItemLabel,selected?.code,selected?.description].map(normalizeInventorySearch);if(!allowed.includes(current)){delete p.inventoryItemId;delete p.inventoryItemLabel;}}
          updateResults(true);
        });
        toggle?.addEventListener('click',()=>{
          const opening=results?.style.display==='none';
          if(opening&&search)search.value='';
          updateResults(opening);
        });
        updateResults(false);
        pRow.querySelector('[data-piece-inventory-confirm]')?.addEventListener('click',()=>confirmInventoryPiece(idx,mi,pi));
      }
      piezasDiv.appendChild(pRow);
    });

    const addPiezaBtn = document.createElement('button');
    addPiezaBtn.className = 'add-row-btn';
    addPiezaBtn.style = 'margin-top:4px;font-size:10px';
    addPiezaBtn.textContent = '+ Agregar pieza';
    addPiezaBtn.onclick = () => addPieza(idx, mi);
    piezasDiv.appendChild(addPiezaBtn);
    wrap.appendChild(piezasDiv);
    container.appendChild(wrap);
  });
}

function togglePiezas(idx, mi) {
  const d = document.getElementById('piezas-' + idx + '-' + mi);
  if (d) d.style.display = d.style.display === 'none' ? 'block' : 'none';
}

function updatePieza(idx, mi, pi, key, val) {
  if (!state[idx].mantenimiento[mi].piezas) state[idx].mantenimiento[mi].piezas = [];
  const piece=state[idx].mantenimiento[mi].piezas[pi];if(!piece)return;
  if(['inventoryMovementIds','purchaseMovementId'].includes(key))return;
  if(piece.inventoryRequestId&&['nombre','code','fecha_pedido','proveedor','quantity'].includes(key))return;
  if(piece.inventoryRequestId&&key==='unitPriceCents'){
    const request=(previewData.inventory?.reorderRequests||[]).find(row=>row.id===piece.inventoryRequestId);
    if(request?.unitPriceCents!=null)return;
  }
  if(key==='unitPriceCents')piece[key]=String(val).trim()===''?null:Math.round(Number(val)*100);
  else if(key==='quantity')piece[key]=String(val).trim()===''?null:Number(val);
  else piece[key]=val;
}

function addPieza(idx, mi) {
  const task=state[idx]?.mantenimiento?.[mi];if(!task)return;
  if (!task.piezas) task.piezas = [];
  const piece={workflowVersion:1,nombre:'',tipo:'pedido',estado:'pedida',quantity:1,fecha_pedido:'',proveedor:''};
  ensureMaintenanceIdentifiers(task,piece,idx,mi,task.piezas.length);
  if(maintenancePermission('inventario','costs','edit'))piece.unitPriceCents=null;
  task.piezas.push(piece);
  aircraftDirty.add(idx);updateUndoButtons();
  renderMaintList(idx, state[idx].mantenimiento);
  // Re-open piezas section
  setTimeout(() => {
    const d = document.getElementById('piezas-' + idx + '-' + mi);
    if (d) d.style.display = 'block';
  }, 50);
}

function removePieza(idx, mi, pi) {
  if((state[idx].mantenimiento[mi].piezas[pi]?.inventoryMovementIds||[]).length||state[idx].mantenimiento[mi].piezas[pi]?.purchaseMovementId){alert('La pieza tiene un movimiento registrado; no se puede borrar.');return;}
  if(state[idx].mantenimiento[mi].piezas[pi]?.inventoryRequestId){alert('La pieza ya tiene un pedido registrado en Inventario; no se puede borrar.');return;}
  if (!window.confirm("¿Eliminar esta pieza del mantenimiento?")) return;
  state[idx].mantenimiento[mi].piezas.splice(pi, 1);
  aircraftDirty.add(idx);updateUndoButtons();
  renderMaintList(idx, state[idx].mantenimiento);
}

async function recibirPieza(idx, mi, pi) {
  const aircraft=fleet[idx],task=state[idx]?.mantenimiento?.[mi],pieza=task?.piezas?.[pi];
  if (!pieza||!task||!aircraft) return;
  const pieceForm=globalThis.document?.querySelector(`[data-maintenance-piece-form="${idx}-${mi}-${pi}"]`);
  syncMaintenancePieceForm(pieza,pieceForm);
  const previous = structuredClone(state[idx]);
  if(!String(pieza.nombre||'').trim()||!/^\d{4}-\d{2}-\d{2}$/.test(pieza.fecha_pedido||'')||!String(pieza.proveedor||'').trim()||!Number.isFinite(Number(pieza.quantity))||Number(pieza.quantity)<=0){alert('Completa el nombre de la pieza, la fecha del pedido, el proveedor y una cantidad válida.');return;}
  if(!maintenancePermission('inventario','lots','edit')){alert('Tu cargo necesita permiso de Entradas por lote para registrar el pedido en Inventario.');return;}
  const costsEditable=maintenancePermission('inventario','costs','edit');
  if(costsEditable&&(!Number.isSafeInteger(pieza.unitPriceCents)||pieza.unitPriceCents<0)){alert('Ingresa el precio unitario de la pieza en USD.');return;}
  if(pieza.estado==='recibida'&&!costsEditable&&(!/^\d{4}-\d{2}-\d{2}$/.test(pieza.fecha_recibida||'')||!String(pieza.deliveredBy||'').trim()||!String(pieza.receivedBy||'').trim())){alert('Indica la fecha de llegada y quién entregó y recibió la pieza.');return;}
  ensureMaintenanceIdentifiers(task,pieza,idx,mi,pi);
  pieza.workflowVersion=1;pieza.tipo='pedido';
  pieza.estado ||= 'pedida';
  let saveOptions={};
  let partialReceiptMessage='';
  try{
    const inventory=structuredClone(previewData.inventory||{version:1,items:[],lots:[],movements:[],countSessions:[],reorderRequests:[],reorderEvents:[],aircraftExpenses:[]});
    inventory.reorderRequests ||= [];inventory.reorderEvents ||= [];inventory.lots ||= [];inventory.movements ||= [];
    const requestId=pieza.inventoryRequestId||`maintenance-order:${pieza.id}`,request=inventory.reorderRequests.find(row=>row.id===requestId);
    if(pieza.estado==='recibida'&&!costsEditable&&!request)throw Error('Primero guarda el pedido en Inventario. Para crear un artículo y registrar su lote en un solo paso se requiere permiso de costos.');
    let item=null;
    if(request){
      item=inventory.items.find(row=>row.id===request.itemId)||null;
      if(!item)throw Error('El artículo del pedido ya no está en el catálogo. Actualiza Inventario antes de recibirlo.');
      pieza.code=item.code;pieza.inventoryItemId=item.id;
      if(request.itemId!==item.id||Number(request.quantity)!==Number(pieza.quantity)||request.orderDate!==pieza.fecha_pedido||String(request.aircraft||'').replace(/_/g,'-')!==String(aircraft.reg||'').replace(/_/g,'-')||request.maintenanceTaskId!==String(task.id)||request.maintenancePieceId!==String(pieza.id))throw Error('El pedido guardado no coincide con estos datos. Actualiza la página y revisa el inventario.');
      if(request.unitPriceCents!=null&&request.unitPriceCents!==pieza.unitPriceCents)throw Error('El precio del pedido ya está guardado y no se puede cambiar.');
    }else{
      const catalog=ensureMaintenanceCatalogItem(pieza,inventory,{allowCreate:true,confirmCreate:true});
      if(catalog.cancelled){state[idx]=previous;renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);return;}
      item=catalog.item;
      if(!item)throw Error('No se encontró el artículo en Inventario; revisa el código o el nombre.');
      pieza.inventoryRequestId=requestId;pieza.inventoryItemId=item.id;
      const newRequest={id:requestId,itemId:item.id,quantity:Number(pieza.quantity),reason:`Mantenimiento ${aircraft.reg} · ${String(task.nombre||'Taller').slice(0,100)}`.slice(0,180),source:'maintenance',aircraft:aircraft.reg,maintenanceTaskId:String(task.id),maintenancePieceId:String(pieza.id),orderDate:pieza.fecha_pedido};
      if(maintenancePermission('inventario','costs','edit')&&Number.isSafeInteger(pieza.unitPriceCents)&&pieza.unitPriceCents>=0)newRequest.unitPriceCents=pieza.unitPriceCents;
      inventory.reorderRequests.push(newRequest);
      inventory.reorderEvents.push({id:`mt-ordered:${pieza.id}`,requestId,type:'ordered',supplier:String(pieza.proveedor).trim(),reference:String(pieza.purchaseReference||'').trim()});
    }
    pieza.inventoryRequestId=requestId;pieza.inventoryItemId=item.id;
    if(pieza.estado==='recibida'&&!costsEditable){
      if(!request)throw Error('Primero guarda el pedido en Inventario.');
      const received=maintenanceReceiptLots(inventory,requestId),receivedQty=received.reduce((sum,lot)=>sum+Number(lot.quantity||0),0),quantity=Number(pieza.quantity);
      if(receivedQty>quantity+1e-9)throw Error('La cantidad recibida supera la cantidad del pedido. Actualiza Inventario.');
      if(received.length){setMaintenanceReceiptLots(pieza,received);if(receivedQty<quantity-1e-9){pieza.estado='pedida';partialReceiptMessage=`Recepción parcial: ${receivedQty} de ${quantity}. Falta registrar ${Math.max(0,quantity-receivedQty)}.`;}}
      aircraftDirty.add(idx);updateUndoButtons();
      const saved=await savePanel(idx);
      if(!saved)state[idx]=previous;
      renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);renderBitacoraPedidos(idx);if(saved&&partialReceiptMessage)alert(partialReceiptMessage);
      return;
    }
    if(pieza.estado==='recibida'){
      if(!Number.isSafeInteger(pieza.unitPriceCents)||pieza.unitPriceCents<0)throw Error('Un usuario con permiso de costos debe registrar el precio unitario antes de recibir la pieza.');
      const received=maintenanceReceiptLots(inventory,requestId),receivedQty=received.reduce((sum,lot)=>sum+Number(lot.quantity||0),0),quantity=Number(pieza.quantity);
      if(received.length){
        if(receivedQty>quantity+1e-9||received.some(lot=>!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(lot.receivedAt||'')||lot.itemId!==item.id||lot.supplier!==pieza.proveedor||lot.unitPriceCents!==pieza.unitPriceCents))throw Error('Las recepciones deben corresponder al artículo, proveedor y precio del pedido, con una fecha válida por lote.');
        setMaintenanceReceiptLots(pieza,received);
        if(receivedQty<quantity-1e-9){
          pieza.estado='pedida';
          partialReceiptMessage=`Recepción parcial guardada: ${receivedQty} de ${quantity}. Falta registrar ${Math.max(0,quantity-receivedQty)}.`;
        }else{
          pieza.estado='recibida';
          if(!String(pieza.deliveredBy||'').trim()||!String(pieza.receivedBy||'').trim())throw Error('Indica quién entregó y quién recibió la pieza al asignarla a la aeronave.');
        }
      }else{
        if(!/^\d{4}-\d{2}-\d{2}$/.test(pieza.fecha_recibida||'')||!String(pieza.deliveredBy||'').trim()||!String(pieza.receivedBy||'').trim())throw Error('Indica la fecha de recepción, quién entregó y quién recibió la pieza.');
        const totalCostCents=Math.round(quantity*pieza.unitPriceCents),batchId=`mt-batch:${pieza.id}`,manufacturerLot=String(pieza.manufacturerLot||'').trim()||null,condition=pieza.condition||null,expiresAt=isoFecha(pieza.expiresAt)||null,certificateReference=String(pieza.certificateReference||'').trim()||null;
        if(!Number.isSafeInteger(totalCostCents)||totalCostCents<0)throw Error('El precio y la cantidad superan el monto permitido.');
        if(item.traceabilityMode==='batch'&&(!manufacturerLot||!condition))throw Error('Este producto requiere número de lote del fabricante y condición de recepción.');
        const lotId=`mt-lot:${pieza.id}`;inventory.lots.push({id:lotId,itemId:item.id,source:'receipt',batchId,batchTotalCents:totalCostCents,receivedAt:pieza.fecha_recibida,supplier:String(pieza.proveedor).trim(),lotNumber:String(pieza.purchaseReference||`MT-${pieza.id.slice(0,12)}`).slice(0,80),quantity,unitPriceCents:pieza.unitPriceCents,totalCostCents,purchaseRequestId:requestId,manufacturerLot,condition,expiresAt,certificateReference});setMaintenanceReceiptLots(pieza,[inventory.lots.at(-1)]);
      }
    }
    saveOptions={inventory};
  }catch(error){state[idx]=previous;alert(error.message||'No se pudo vincular la pieza con el inventario.');renderMaintList(idx,state[idx].mantenimiento);renderSeguimiento(idx);return;}
  const saved = await savePanel(idx,saveOptions);
  if (!saved) state[idx] = previous;
  renderMaintList(idx, state[idx].mantenimiento);
  renderSeguimiento(idx);
  renderBitacoraPedidos(idx);
  if(saved&&partialReceiptMessage)alert(partialReceiptMessage);
}

function setLogbookViewport(container,entries=Array.from(container?.children||[]),leadingHeight=0) {
  if(!container)return;
  container.classList.add('logbook-scroll');
  if(!container.getClientRects().length){container.style.maxHeight='';container.style.overflowY='';container.dataset.logbookPending='true';return;}
  delete container.dataset.logbookPending;
  if(entries.length<=4){container.style.maxHeight='';container.style.overflowY='';return;}
  const heightOf=entry=>Array.isArray(entry)?entry.reduce((sum,row)=>sum+row.getBoundingClientRect().height,0):entry.getBoundingClientRect().height;
  const height=leadingHeight+entries.slice(0,4).reduce((sum,entry)=>sum+heightOf(entry),0);
  container.style.maxHeight=Math.ceil(height+4)+'px';container.style.overflowY='auto';
}
function setTableLogbookViewport(container) {
  if(!container)return;const table=container.querySelector('.aircraft-log-table'),body=table?.tBodies?.[0];if(!table||!body){container.classList.add('logbook-scroll');container.style.maxHeight='';container.style.overflowY='';return;}
  const rows=[...body.rows],entries=[];
  for(let i=0;i<rows.length;i++){if(rows[i].classList.contains('log-audit-row'))continue;const group=[rows[i]];if(rows[i+1]?.classList.contains('log-audit-row'))group.push(rows[++i]);entries.push(group);}
  setLogbookViewport(container,entries,table.tHead?.getBoundingClientRect().height||0);
}
function refreshAircraftLogbookViewports(idx) {
  const panel=document.getElementById('panel-'+idx);if(!panel)return;
  panel.querySelectorAll('.logbook-scroll').forEach(container=>{
    if(container.classList.contains('venc-log-component')){const children=[...container.children];setLogbookViewport(container,children.slice(2),(children[0]?.getBoundingClientRect().height||0)+(children[1]?.getBoundingClientRect().height||0));}
    else if(container.querySelector('.aircraft-log-table'))setTableLogbookViewport(container);
    else if(!container.classList.contains('inspection-reset-entries')||container.closest('details')?.open)setLogbookViewport(container);
  });
  panel.querySelectorAll('.venc-log-component:not(.logbook-scroll)').forEach(container=>{const children=[...container.children];setLogbookViewport(container,children.slice(2),(children[0]?.getBoundingClientRect().height||0)+(children[1]?.getBoundingClientRect().height||0));});
}
function newestLogEntries(rows,dateKeys=['fecha']) {
  return (rows||[]).map((r,index)=>({r,index})).sort((a,b)=>{
    const dateOf=row=>dateKeys.map(key=>dayNumber(row[key])).find(Number.isFinite)??-Infinity;
    return dateOf(b.r)-dateOf(a.r)||b.index-a.index;
  });
}
function renderBitacoraPedidos(idx) {
  const container = document.getElementById('bitacora-pedidos-' + idx);
  if (!container) return;
  const items = state[idx].bitacora_pedidos || [];
  if (!items.length) {
    container.innerHTML = '<div style="font-family:IBM Plex Mono,monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>';
    setLogbookViewport(container);
    return;
  }
  const director = isDirectorView();
  const ordered=newestLogEntries(items,['fecha_recibida','fecha_pedido']).map(({r,index:origIdx})=>({r,origIdx}));
  container.innerHTML = ordered.map(({r,origIdx}) => {
    const isLast = origIdx === items.length - 1;
    const linked=!!r.expenseMovementId;
    return `<div style="display:grid;grid-template-columns:1fr 1fr 1fr 80px 80px 60px ${isLast?'30px':'30px'};gap:6px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border)">
      <span style="font-family:'IBM Plex Sans',sans-serif;font-size:11px;font-weight:700;color:var(--text)">${escapeRecord(r.pieza)}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">${escapeRecord(r.tarea||'—')}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--text)">${escapeRecord(r.proveedor)}</span>
      ${director&&!linked ? `<input type="date" data-preserve-empty class="maint-input" aria-label="Fecha de creación del pedido" value="${r.fecha_pedido==='—'?'':r.fecha_pedido||''}" onchange="updateOrderLogDate(${idx},${origIdx},'fecha_pedido',this.value)" style="font-size:10px;min-width:0;width:100%">` : `<span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">${escapeRecord(fechaVista(r.fecha_pedido))}</span>`}
      ${director&&!linked ? `<input type="date" data-preserve-empty class="maint-input" aria-label="Fecha de recepción del pedido" value="${r.fecha_recibida||''}" onchange="updateOrderLogDate(${idx},${origIdx},'fecha_recibida',this.value)" style="font-size:10px;min-width:0;width:100%">` : `<span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--ok)">${escapeRecord(fechaVista(r.fecha_recibida))}</span>`}
      <span style="font-family:'Orbitron',monospace;font-size:10px;color:var(--accent);font-weight:700">${diasEntregaVista(diasEntreFechas(r.fecha_pedido, r.fecha_recibida))}</span>
      ${isLast&&!linked ? `<button onclick="eliminarBitacoraPedido(${idx},${origIdx})" style="background:transparent;border:none;color:var(--danger);cursor:pointer;font-size:12px;padding:0">✕</button>` : isLast&&linked?'<span title="Pedido vinculado a un gasto contable; registro histórico protegido" aria-label="Registro histórico protegido">🔒</span>':'<span></span>'}
    </div>`;
  }).join('');
  setLogbookViewport(container);
}

function eliminarBitacoraPedido(idx, ri) {
  if (!window.confirm("¿Eliminar este registro de la bitácora de pedidos?")) return;
  state[idx].bitacora_pedidos.splice(ri, 1);
  renderBitacoraPedidos(idx);
  savePanel(idx);
}

async function updateOrderLogDate(idx, ri, key, value) {
  if (!isDirectorView() || !['fecha_pedido','fecha_recibida'].includes(key)) return;
  const before = structuredClone(state[idx]);
  const record = state[idx].bitacora_pedidos?.[ri];
  if (!record) return;
  record[key] = value;
  record.dias = diasEntreFechas(record.fecha_pedido, record.fecha_recibida);
  const linkedId = record.piezaId;
  let linkedPiece = null;
  for (const task of state[idx].mantenimiento || []) {
    if (linkedId) linkedPiece = (task.piezas || []).find(p => p.id === linkedId) || null;
    else if (task.nombre === record.tarea) linkedPiece = (task.piezas || []).find(p => p.estado === 'recibida' && p.nombre === record.pieza && (p.proveedor || '—') === record.proveedor) || null;
    if (linkedPiece) break;
  }
  if (linkedPiece) {
    linkedPiece.fecha_pedido = record.fecha_pedido;
    linkedPiece.fecha_recibida = record.fecha_recibida;
    linkedPiece.dias_entrega = record.dias;
  }
  const saved = await savePanel(idx);
  if (!saved) state[idx] = before;
  renderBitacoraPedidos(idx);
  renderSeguimiento(idx);
}

async function updatePendingOrderDate(idx, mi, pi, value) {
  const before = structuredClone(state[idx]);
  const piece = state[idx].mantenimiento?.[mi]?.piezas?.[pi];
  if (!piece) return;
  piece.fecha_pedido = value;
  const saved = await savePanel(idx);
  if (!saved) state[idx] = before;
  renderMaintList(idx, state[idx].mantenimiento);
  renderSeguimiento(idx);
  renderBitacoraPedidos(idx);
}

function renderSeguimiento(idx) {
  const container = document.getElementById('seguimiento-' + idx);
  if (!container) return;
  const items = state[idx].mantenimiento || [];
  const pedidas = [];
  items.forEach(m => {
    if (!m.nombre || m.resuelto) return;
    (m.piezas || []).forEach(p => {
      if (p.estado === 'pedida' && p.nombre) {
        const dias = p.fecha_pedido ? diasTranscurridos(p.fecha_pedido) : null;
        pedidas.push({ tarea: m.nombre, pieza: p.nombre, proveedor: p.proveedor||'—', fecha: p.fecha_pedido||'—', dias, mi:items.indexOf(m), pi:(m.piezas||[]).indexOf(p) });
      }
    });
  });
  if (!pedidas.length) {
    container.innerHTML = '<div style="font-family:IBM Plex Mono,monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin pedidos pendientes</div>';
    return;
  }
  const director = isDirectorView();
  container.innerHTML = pedidas.map(p => `
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr 80px 60px;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid var(--border)">
      <span style="font-family:'IBM Plex Sans',sans-serif;font-size:11px;font-weight:700;color:var(--text)">${p.pieza}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">${p.tarea}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--text)">${p.proveedor}</span>
      ${director ? `<input type="date" data-preserve-empty class="maint-input" aria-label="Fecha de creación del pedido" value="${p.fecha==='—'?'':p.fecha}" onchange="updatePendingOrderDate(${idx},${p.mi},${p.pi},this.value)" style="font-size:10px;min-width:0;width:100%">` : `<span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">${fechaVista(p.fecha)}</span>`}
      <span style="font-family:'Orbitron',monospace;font-size:10px;color:var(--warn);font-weight:700">${p.dias !== null ? p.dias+'d' : '—'}</span>
    </div>`).join('');
}

function requestMaintenanceResolution(reg, taskName) {
  return new Promise(resolve => {
    const dialog=document.createElement('dialog');dialog.className='record-dialog';
    dialog.innerHTML='<form><h3>Resolver pendiente de taller · '+escapeRecord(reg)+'</h3><p><strong>Reporte:</strong> '+escapeRecord(taskName)+'</p><label class="full-field">Trabajo realizado · obligatorio<textarea name="resolution" maxlength="2000" rows="5" required placeholder="Describe el trabajo realizado para resolver el pendiente"></textarea></label><div class="record-error" role="alert"></div><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="submit" class="save-btn">Guardar y resolver</button></div></form>';
    const form=dialog.querySelector('form'),input=form.elements.resolution;let settled=false;
    const finish=value=>{if(settled)return;settled=true;resolve(value);};
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
    input.oninput=()=>input.setCustomValidity('');
    form.onsubmit=event=>{event.preventDefault();const resolution=input.value.trim();if(!resolution){input.setCustomValidity('Describe el trabajo realizado.');input.reportValidity();return;}finish(resolution);dialog.close();};
    dialog.addEventListener('close',()=>{finish('');dialog.remove();});
    document.body.append(dialog);dialog.showModal();input.focus();
  });
}

async function resolverTarea(idx, mi) {
  const task=state[idx]?.mantenimiento?.[mi];if(!task||task.resuelto)return false;
  const reg=fleet[idx].reg,pieces=Array.isArray(task.piezas)?task.piezas:[];
  for(const piece of pieces.filter(row=>row?.workflowVersion===1)){
    if(!String(piece.nombre||'').trim()){alert('Completa el nombre de cada pieza antes de cerrar la tarea.');return false;}
    if(piece.tipo==='inventario'&&(!Array.isArray(piece.inventoryMovementIds)||!piece.inventoryMovementIds.length)){alert('Confirma el descuento del artículo del inventario antes de cerrar la tarea.');return false;}
    if(piece.tipo==='pedido'&&(piece.estado!=='recibida'||!/^\d{4}-\d{2}-\d{2}$/.test(piece.fecha_recibida||''))){alert('Registra la fecha de recepción de todas las piezas por pedido antes de cerrar la tarea.');return false;}
    if(piece.tipo==='pedido'&&(!/^\d{4}-\d{2}-\d{2}$/.test(piece.fecha_pedido||'')||!String(piece.proveedor||'').trim()||!Number.isFinite(Number(piece.quantity))||Number(piece.quantity)<=0)){alert('Cada pieza por pedido necesita fecha, proveedor y cantidad válidos.');return false;}
    if(piece.tipo==='pedido'&&(maintenancePermission('inventario','costs','view')||piece.inventoryRequestId)&&(!Number.isSafeInteger(piece.unitPriceCents)||piece.unitPriceCents<0)){alert('Antes de cerrar, un usuario con permiso de costos debe registrar el precio unitario de cada pieza por pedido.');return false;}
    if(piece.tipo==='pedido'&&piece.inventoryRequestId){
      if(!maintenancePermission('inventario','issues','edit')){alert('Tu cargo necesita permiso de entregas de inventario para cerrar esta tarea.');return false;}
      if(!String(piece.deliveredBy||'').trim()||!String(piece.receivedBy||'').trim()){alert('Completa quién entregó y quién recibió cada pieza por pedido.');return false;}
      const request=(previewData.inventory?.reorderRequests||[]).find(row=>row.id===piece.inventoryRequestId),lots=(previewData.inventory?.lots||[]).filter(lot=>lot.purchaseRequestId===piece.inventoryRequestId),received=lots.reduce((sum,lot)=>sum+Number(lot.quantity||0),0);
      if(!request||Math.abs(received-Number(piece.quantity))>1e-9){alert('Registra el lote recibido de esta pieza en Inventario antes de cerrar la tarea.');return false;}
    }
  }
  const resolution=await requestMaintenanceResolution(reg,task.nombre);if(!resolution)return false;
  const before=structuredClone(state[idx]);
  const today=panamaISO();
  state[idx].mantenimiento[mi].resuelto=true;
  state[idx].mantenimiento[mi].fecha_resuelto=today;
  state[idx].mantenimiento[mi].resolucion=resolution;
  const draftKey='aircraft:'+reg;
  let saved=false;
  try{
    window.DraftRecovery?.capture(draftKey);
    saved=await saveData(reg,structuredClone(state[idx]));
    if(saved)await window.DraftRecovery?.clear(draftKey);
  }catch(e){showCloudError(e);}
  if(!saved){
    state[idx]=before;
    refreshPanel(idx);
    const msg=document.getElementById('save-msg-'+idx);
    if(msg){msg.textContent='✗ Error al guardar';msg.style.color='var(--danger)';msg.style.opacity='1';}
    return false;
  }
  if(typeof previewData!=='undefined'&&previewData.fleet?.[aircraftKey(reg)])state[idx]=decodeAircraft(previewData.fleet[aircraftKey(reg)]);
  aircraftDirty.delete(idx);
  renderMaintList(idx, state[idx].mantenimiento);
  renderBitacora(idx, state[idx].mantenimiento);
  if(typeof renderBitacoraPedidos==='function')renderBitacoraPedidos(idx);
  const msg=document.getElementById('save-msg-'+idx);
  if(msg){msg.textContent='✓ Guardado';msg.style.color='var(--ok)';msg.style.opacity='1';setTimeout(()=>msg.style.opacity='0',2500);}
  updateUndoButtons();
  updateSummary();
  return true;
}

function renderBitacora(idx, items) {
  const container = document.getElementById('bitacora-list-' + idx);
  if (!container) return;
  const resueltos = (items || []).filter(m => m.resuelto && m.nombre);
  if (!resueltos.length) {
    container.innerHTML = `<div style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>`;
    setLogbookViewport(container);
    return;
  }
  // Need original indices for delete
  const allItems = items || [],ordered=allItems.map((m,origIdx)=>({m,origIdx})).filter(({m})=>m.resuelto&&m.nombre).sort((a,b)=>{
    const dateOf=m=>[m.fecha_resuelto,m.fecha].map(dayNumber).find(Number.isFinite)??-Infinity;
    return dateOf(b.m)-dateOf(a.m)||b.origIdx-a.origIdx;
  });
  container.innerHTML = ordered.map(({m,origIdx}) => {
    const piezas = Array.isArray(m.piezas) ? m.piezas.filter(p => p.nombre) : [];
    const diasTotal = m.fecha && m.fecha_resuelto ? (() => {
      const n=diasEntreFechas(m.fecha,m.fecha_resuelto);
      return n!==null && n>=0 ? n+'d' : 'Revisar fechas';
    })() : '—';
    const director = isDirectorView();
    const dates = director ? `
      <label style="display:flex;flex-direction:column;gap:2px;font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">CREADO
        <input type="date" data-preserve-empty class="maint-input" aria-label="Fecha de creación del mantenimiento" value="${isoFecha(m.fecha)||''}" onchange="updateMaintenanceLogDate(${idx},${origIdx},'fecha',this.value)" style="font-size:10px;min-width:0;width:118px">
      </label>
      <label style="display:flex;flex-direction:column;gap:2px;font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">RESUELTO
        <input type="date" data-preserve-empty class="maint-input" aria-label="Fecha de cierre del mantenimiento" value="${isoFecha(m.fecha_resuelto)||''}" onchange="updateMaintenanceLogDate(${idx},${origIdx},'fecha_resuelto',this.value)" style="font-size:10px;min-width:0;width:118px">
      </label>` : `
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">Inicio: ${fechaVista(m.fecha)||'—'}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--ok);font-weight:700">✓ ${fechaVista(m.fecha_resuelto)||'—'}</span>`;
    return `<div style="padding:8px 12px;border-bottom:1px solid var(--border);background:rgba(0,119,68,0.03)">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:4px">
        <span style="font-family:'IBM Plex Sans',sans-serif;font-size:11px;font-weight:700;color:var(--text)"><strong>Reporte:</strong> ${escapeRecord(m.nombre)}</span>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          ${dates}
          <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">Duración: ${diasTotal}</span>
          <button onclick="eliminarBitacora(${idx},${origIdx})" style="background:transparent;border:none;color:var(--danger);cursor:pointer;font-size:14px;padding:0 4px" title="Eliminar registro">✕</button>
        </div>
      </div>
      ${m.description && m.description !== m.nombre ? `<div style="font-family:'IBM Plex Sans',sans-serif;font-size:10px;color:var(--muted);margin:4px 0"><strong>Detalle reportado:</strong> ${escapeRecord(m.description)}</div>` : ''}
      <div style="font-family:'IBM Plex Sans',sans-serif;font-size:10px;color:var(--text);margin:4px 0"><strong>Trabajo realizado:</strong> ${escapeRecord(m.resolucion||'Sin detalle registrado')}</div>
      ${piezas.length ? `<div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-top:2px">
        Piezas: ${piezas.map(p => `<span style="margin-right:8px">${p.nombre} (${p.estado||'disponible'})</span>`).join('')}
      </div>` : ''}
    </div>`;
  }).join('');
  if (!container.innerHTML.trim()) container.innerHTML = '<div style="font-family:IBM Plex Mono,monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>';
  setLogbookViewport(container);
}

async function updateMaintenanceLogDate(idx, mi, key, value) {
  if (!isDirectorView() || !['fecha','fecha_resuelto'].includes(key)) return;
  const before = structuredClone(state[idx]);
  const task = state[idx].mantenimiento?.[mi];
  if (!task) return;
  task[key] = value;
  const saved = await savePanel(idx);
  if (!saved) state[idx] = before;
  renderMaintList(idx, state[idx].mantenimiento);
  renderBitacora(idx, state[idx].mantenimiento);
}

async function eliminarPendienteTaller(idx, mi) {
  if (!isDirectorView()) return;
  const task = state[idx].mantenimiento?.[mi];
  if (!task || task.resuelto) return;
  if (!window.confirm('¿Eliminar este pendiente de taller? Esta acción no se puede deshacer.')) return;
  const previous = structuredClone(state[idx]);
  state[idx].mantenimiento.splice(mi, 1);
  const saved = await savePanel(idx);
  if (!saved) state[idx] = previous;
  renderMaintList(idx, state[idx].mantenimiento);
  renderBitacora(idx, state[idx].mantenimiento);
  renderSeguimiento(idx);
  renderBitacoraPedidos(idx);
}

function eliminarBitacora(idx, mi) {
  if (!window.confirm("¿Eliminar este registro de la bitácora de mantenimiento?")) return;
  state[idx].mantenimiento.splice(mi, 1);
  savePanel(idx);
  renderBitacora(idx, state[idx].mantenimiento);
}

function docStatusBadge(vence) {
  if (!vence) return '<span class="doc-status-badge-inner" style="color:var(--muted)">—</span>';
  const days = daysUntil(vence);
  if (days === null) return `<span class="doc-status-badge-inner" style="color:var(--muted)">—</span>`;
  if (days < 0) return `<span class="doc-status-badge-inner" style="color:var(--danger)"><span class="dot" style="background:var(--danger)"></span>VENCIDO</span>`;
  if (days <= 5) return `<span class="doc-status-badge-inner" style="color:var(--orange)"><span class="dot" style="background:var(--orange)"></span>POR VENCER (${days}d)</span>`;
  if (days <= 30) return `<span class="doc-status-badge-inner" style="color:var(--warn)"><span class="dot" style="background:var(--warn)"></span>POR VENCER (${days}d)</span>`;
  return `<span class="doc-status-badge-inner" style="color:var(--ok)"><span class="dot" style="background:var(--ok)"></span>VIGENTE</span>`;
}

function renderDocList(idx, items) {
  const container = document.getElementById('doc-list-' + idx);
  container.innerHTML = '';
  items.forEach((d, di) => {
    const row = document.createElement('div');
    row.className = 'doc-row';
    row.innerHTML = `
      <input type="text" class="doc-name-input" value="${d.nombre}" placeholder="Nombre del documento" onchange="updateDoc(${idx},${di},'nombre',this.value)">
      <input type="date" class="doc-date-input" value="${d.vence}" onchange="updateDoc(${idx},${di},'vence',this.value);this.closest('.doc-row').querySelector('.doc-status-badge').innerHTML=docStatusBadge(this.value)">
      <span class="doc-status-badge">${docStatusBadge(d.vence)}</span>
    `;
    container.appendChild(row);
  });
}

// Preset statuses
const presetStatus = {
  "HP-1819":  "operativo",
  "HP-1907":  "mantenimiento",
  "HP-1784":  "aog",
  "HP-1815":  "operativo",
  "HP-1579":  "mantenimiento",
  "HP-1930":  "operativo",
  "HP-880BL":   "mantenimiento",
  "HP-18BLM":   "operativo",
  "HP-11BL":    "operativo",
  "HP-1805BLM": "aog",
};

// Preset data per aircraft
const presetData = {
  "HP-1819": { ciclos_totales: "500", ciclos_limite: "1150" },
};

// State - initialized with presets, then overwritten by Firebase data
const state = fleet.map((ac, idx) => {
  const base = defaultAc(ac);
  Object.assign(base,previewData.fleet[ac.reg.replace(/[^a-zA-Z0-9]/g,'_')]||{});
  return base;
});

function updateMaint(idx, mi, key, val) {
  state[idx].mantenimiento[mi][key] = val;
}
function updateMaintDate(idx, mi, val) {
  state[idx].mantenimiento[mi].fecha = val;
  document.getElementById(`days-badge-${idx}-${mi}`).innerHTML = daysBadge(daysUntil(val));
}
function updateDoc(idx, di, key, val) {
  state[idx].documentos[di][key] = val;
}

function addMaintRow(idx) {
  const createdAt=new Date().toISOString(),id=globalThis.crypto?.randomUUID?.()||'maintenance-'+Date.now()+'-'+Math.random().toString(16).slice(2);
  state[idx].mantenimiento.push({ id, createdAt, nombre: '', fecha: panamaISO(), resuelto: false, piezas: [] });
  renderMaintList(idx, state[idx].mantenimiento);
}
function addDocRow(idx) {
  state[idx].documentos.push({ nombre: '', vence: '', estado: '' });
  renderDocList(idx, state[idx].documentos);
}

function toggleEmerg(idx) {
  const body = document.getElementById('emerg-body-' + idx);
  const arrow = document.getElementById('emerg-arrow-' + idx);
  const visible = body.style.display !== 'none';
  body.style.display = visible ? 'none' : 'block';
  arrow.textContent = visible ? '▸' : '▾';
}

function getHoraPanama() {
  return new Date().toLocaleTimeString('es-PA', {hour:'2-digit',minute:'2-digit',timeZone:'America/Panama',hour12:true});
}
function getFechaPanama() {
  return fechaVista(panamaISO());
}

function renderBitacoraHoras(idx, items) {
  const container = document.getElementById('bitacora-horas-' + idx);
  if (!container) return;
  const registros = Array.isArray(items) ? items : [];
  if (!registros.length) {
    container.classList.remove('flight-log-list-dual');
    container.innerHTML = '<div style="font-family:IBM Plex Mono,monospace;font-size:9px;color:var(--muted);text-align:center;padding:8px 0">Sin registros</div>';
    setLogbookViewport(container);
    return;
  }
  if (isDualTAC(fleet[idx].reg)) {
    const meterValue=v=>v!==''&&v!=null&&Number.isFinite(Number(v))?(Number(v)/100).toFixed(2):'—';
    container.classList.add('flight-log-list-dual');
    container.innerHTML=newestLogEntries(registros).map(({r,index:origIdx})=>{
      const isLast=origIdx===registros.length-1;
      const meters=hasDualTACLog(r)?DUAL_TAC_METERS.map(m=>{
        const stem=m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs';
        if(m.key==='hobbs'){const measured=r.hobbsMeasuredHours100??r.hobbsHours100,accounted=r.hobbsMeasuredHours100!==undefined?r.hobbsHours100:Math.round(Number(r.hv||0)*100),source=r.hobbsAccountingSource==='left'?'motor izquierdo':r.hobbsAccountingSource==='right'?'motor derecho':Number(r.tacLeftHours100)>=Number(r.tacRightHours100)?'motor izquierdo':'motor derecho';return '<div class="flight-log-meter"><strong class="flight-log-meter-name">Hobbs</strong><div><small class="flight-log-reading-label">Anterior</small><b class="flight-log-reading-value">'+meterValue(r.hobbsPrevious100)+'</b></div><div><small class="flight-log-reading-label">Actual</small><b class="flight-log-reading-value">'+meterValue(r.hobbsCurrent100)+'</b></div><div><small class="flight-log-reading-label">Hobbs medido</small><b class="flight-log-reading-value">'+meterValue(measured)+' h</b></div><div><small class="flight-log-reading-label">Contable · TAC '+source+'</small><b class="flight-log-reading-value">'+meterValue(accounted)+' h</b></div></div>';}
        return '<div class="flight-log-meter"><strong class="flight-log-meter-name">'+escapeRecord(m.label)+'</strong><div><small class="flight-log-reading-label">Anterior</small><b class="flight-log-reading-value">'+meterValue(r[stem+'Previous100'])+'</b></div><div><small class="flight-log-reading-label">Actual</small><b class="flight-log-reading-value">'+meterValue(r[stem+'Current100'])+'</b></div><div><small class="flight-log-reading-label">Horas</small><b class="flight-log-reading-value">'+meterValue(r[stem+'Hours100'])+' h</b></div></div>';
      }).join(''):'<div class="flight-log-legacy">Registro histórico con TAC único</div>';
      return '<article class="flight-log-entry-dual'+(isLast?' flight-log-entry-latest':'')+'"><div class="flight-log-summary">'+[['Fecha',r.fecha||'—'],['Hora',r.hora||'—'],['HV día',parseFloat(r.hv||0).toFixed(2)+' h'],['Acumulado',parseFloat(r.acum||0).toFixed(2)+' h']].map(([label,value])=>'<div><small class="flight-log-summary-label">'+label+'</small><b class="flight-log-summary-value">'+escapeRecord(value)+'</b></div>').join('')+'</div><div class="flight-log-meters">'+meters+'</div>'+(isLast?'<div class="flight-log-delete"><button type="button" onclick="eliminarHoraBitacora('+idx+','+origIdx+')" aria-label="Eliminar último registro del '+escapeRecord(r.fecha||'')+'" title="Eliminar último registro">Eliminar último registro</button></div>':'')+'</article>';
    }).join('');
    setLogbookViewport(container);
    return;
  }
  container.classList.remove('flight-log-list-dual');
  // Show most recent first
  const lastIdx = registros.length - 1;
  const meterValue=v=>v!==''&&v!=null&&Number.isFinite(Number(v))?(Number(v)/100).toFixed(2):'—';
  const meterDetails=r=>isDualTAC(fleet[idx].reg)?hasDualTACLog(r)?DUAL_TAC_METERS.map(m=>{
    const stem=m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs';
    const p=r[stem+'Previous100'],c=r[stem+'Current100'],h=r[stem+'Hours100'];
    return '<span style="display:inline-block;margin-right:8px">'+m.label+': '+meterValue(p)+' → '+meterValue(c)+' ('+meterValue(h)+' h)</span>';
  }).join(''):'Registro histórico con TAC único':'—';
  container.innerHTML = newestLogEntries(registros).map(({r,index:origIdx}) => {
    const isLast = origIdx === lastIdx;
    return `<div style="display:grid;grid-template-columns:1fr 1fr 65px 65px 1.6fr;gap:6px;align-items:center;padding:5px 0;border-bottom:1px solid var(--border)${isLast?';background:rgba(0,102,204,0.04)':''}">
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--text)">${r.fecha||'—'}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">${r.hora||'—'}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--accent);font-weight:700">${parseFloat(r.hv||0).toFixed(2)}</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--text)">${parseFloat(r.acum||0).toFixed(2)}</span>
      <span style="font-size:8px;line-height:1.6;color:var(--muted)">${meterDetails(r)}${isLast ? `<button onclick="eliminarHoraBitacora(${idx},${origIdx})" style="background:transparent;border:none;color:var(--danger);cursor:pointer;font-size:12px;padding:0" title="Eliminar último registro">✕</button>` : ''}</span>
    </div>`;
  }).join('');
  setLogbookViewport(container);
}

// Allow correcting the date of any bitacora_horas entry (e.g. when hours were
// entered in bulk today but actually correspond to a previous month).
function editarFechaBitacora(idx, ri, isoValue) {
  const d = state[idx];
  if (!d.bitacora_horas || !d.bitacora_horas[ri] || !isoValue) return;
  const [yyyy, mm, dd] = isoValue.split('-');
  d.bitacora_horas[ri].fecha = `${dd}/${mm}/${yyyy}`;
  savePanel(idx);
  // Refresh stats if visible
  const statsPanelEl = document.getElementById('panel-estadisticas');
  if (statsPanelEl && statsPanelEl.classList.contains('active')) buildEstadisticas();
}


function eliminarHoraBitacora(idx, ri) {
  const linked=state[idx].bitacora_horas?.[ri]?.registryId;if(linked){window.Registro.edit(linked);return;}
  if (!window.confirm("¿Eliminar este registro de horas de vuelo? Sus horas se descontarán de los acumulados de inspección.")) return;
  const d = state[idx];
  if (!d.bitacora_horas || !d.bitacora_horas[ri]) return;
  const hv = parseFloat(d.bitacora_horas[ri].hv || 0);
  // Subtract from accumulators
  d.horas_acum_50 = Math.max(0, parseFloat(d.horas_acum_50||0) - hv).toFixed(2);
  d.horas_acum_100 = Math.max(0, parseFloat(d.horas_acum_100||0) - hv).toFixed(2);
  d.bitacora_horas.splice(ri, 1);
  // Update display
  const a50 = document.getElementById('acum50-' + idx);
  const a100 = document.getElementById('acum100-' + idx);
  if (a50) a50.textContent = parseFloat(d.horas_acum_50).toFixed(2) + ' HV';
  {const edit=document.getElementById('edit-acum50-'+idx);if(edit)edit.value=Number(d.horas_acum_50||0).toFixed(2);}
  if (a100) a100.textContent = parseFloat(d.horas_acum_100).toFixed(2) + ' HV';
  const pb50 = document.getElementById('pb-50-' + idx);
  const pb100 = document.getElementById('pb-100-' + idx);
  if (pb50) pb50.style.width = Math.min(100, parseFloat(d.horas_acum_50)/50*100) + '%';
  if (pb100) pb100.style.width = Math.min(100, parseFloat(d.horas_acum_100)/100*100) + '%';
  if(pb50)pb50.className='progress-fill '+inspectionFill(d.horas_acum_50,50);
  if(pb100)pb100.className='progress-fill '+inspectionFill(d.horas_acum_100,100);
  renderBitacoraHoras(idx, d.bitacora_horas);
  savePanel(idx);
}

function updateEstatusBadge(idx, status, label) {
  const badge = document.getElementById('estatus-badge-' + idx);
  if (!badge) return;
  const styles = {
    operativo:    'color:var(--ok);background:rgba(0,119,68,0.1);border:1px solid var(--ok)',
    mantenimiento:'color:var(--warn);background:rgba(204,119,0,0.1);border:1px solid var(--warn)',
    aog:          'color:var(--danger);background:rgba(204,17,34,0.1);border:1px solid var(--danger)'
  };
  badge.style.cssText = `font-family:'Orbitron',sans-serif;font-size:14px;font-weight:900;letter-spacing:1px;padding:10px 16px;border-radius:8px;display:inline-block;${styles[status]||styles.operativo}`;
  badge.textContent = (status==='operativo'?'✅ OPERATIVO':status==='mantenimiento'?'🔧 MANTENIMIENTO':status==='aog'?'🔴 GROUNDED':'SIN REGISTRAR');
}

// Generic mapping for "Vencimientos en Horas" fields, supports motor/helices and helice1/helice2 (HP-880BL)
const VENC_FIELD_MAP = {
  motor:    { dataField: 'ciclos_totales', limiteField: 'limite_motor',  acumId: 'acum-motor-',    hiddenId: 'ciclos_totales-' },
  helices:  { dataField: 'ciclos_limite',  limiteField: 'limite_helice', acumId: 'acum-helices-',  hiddenId: 'ciclos_limite-' },
  helice1:  { dataField: 'helice1_ciclos', limiteField: 'helice1_limite',acumId: 'acum-helice1-',  hiddenId: 'helice1_ciclos-' },
  helice2:  { dataField: 'helice2_ciclos', limiteField: 'helice2_limite',acumId: 'acum-helice2-',  hiddenId: 'helice2_ciclos-' }
};

function getLimite(tipo, idx) {
  const map = VENC_FIELD_MAP[tipo];
  const el = document.getElementById('limite-' + tipo + '-' + idx);
  return parseFloat(el ? el.value : (state[idx][map.limiteField]) || 2000) || 2000;
}

function updateLimiteVenc(tipo, idx, val) {
  const d = state[idx];
  const map = VENC_FIELD_MAP[tipo];
  const l = Number(val);
  d[map.limiteField] = Number.isFinite(l)&&l>0 ? String(l) : '';
  updateVencBar(tipo, idx, d[map.dataField], l);
}

function establecerTotalVenc(tipo, idx, val) {
  const d = state[idx];
  const map = VENC_FIELD_MAP[tipo];
  const v = parseFloat(val) || 0;
  d[map.dataField] = v.toFixed(2);
  const el = document.getElementById(map.hiddenId + idx);
  if (el) el.value = d[map.dataField];
  const am = document.getElementById(map.acumId + idx);
  if (am) am.textContent = v.toFixed(2);
  updateVencBar(tipo, idx, v, getLimite(tipo, idx));
}


function revertirVenc(idx) {
  if(state[idx].ultimo_venc_registry_id){window.Registro.edit(state[idx].ultimo_venc_registry_id);return;}
  if (!window.confirm("¿Revertir el último ingreso de horas? Sus horas se descontarán de los acumulados de vencimiento.")) return;
  const d = state[idx];
  if (!d.ultimo_venc_hv) return;
  const hv = parseFloat(d.ultimo_venc_hv);
  const isHP880 = isMultimotor(fleet[idx].reg);
  const vencTipos = isHP880 ? ['motor','helices','helice1','helice2'] : ['motor','helices'];
  const lastComponents=new Map((d.bitacora_vencimientos?.at(-1)?.componentes||[]).map(c=>[c.key,Number(c.ingresadas||0)]));
  vencTipos.forEach(tipo => {
    const map = VENC_FIELD_MAP[tipo];
    const applied=isDualTAC(fleet[idx].reg)&&lastComponents.has(tipo)?lastComponents.get(tipo):hv;
    d[map.dataField] = Math.max(0, parseFloat(d[map.dataField]||0) - applied).toFixed(2);
    const manInp = document.getElementById((tipo==='motor'?'motor-manual':tipo==='helices'?'helices-manual':tipo+'-manual') + '-' + idx);
    if (manInp) manInp.value = d[map.dataField] || '';
    const limInp = document.getElementById('limite-' + tipo + '-' + idx);
    if (limInp) limInp.value = d[map.limiteField] || '2000';
    const acumEl = document.getElementById(map.acumId + idx);
    if (acumEl) acumEl.textContent = parseFloat(d[map.dataField]||0).toFixed(2);
    updateVencBar(tipo, idx, d[map.dataField], 2000);
    const hiddenEl = document.getElementById(map.hiddenId + idx);
    if (hiddenEl) hiddenEl.value = d[map.dataField];
  });
  d.ultimo_venc_hv = '';
  d.ultimo_venc_fecha = '';
  const ulDiv = document.getElementById('ultimo-venc-' + idx);
  if (ulDiv) ulDiv.style.display = 'none';
  savePanel(idx);
}

function getVal(id) { const el = document.getElementById(id); return el ? el.value : ''; }

// Sync status dropdown with estatus badge
function onStatusChange(idx, val) {
  const d = state[idx];
  d.status = val;
  d.estatus_label = '';
  const label = val==='operativo'?'✅ OPERATIVO':val==='mantenimiento'?'🔧 MANTENIMIENTO':val==='aog'?'🔴 GROUNDED':'SIN REGISTRAR';
  updateEstatusBadge(idx, val, d.estatus_label || label);
  // Update tab badge
  const aircraftTab = document.querySelector('#sidebar-tabs .aircraft-tab[data-idx="'+idx+'"]');
  if (aircraftTab) {
    const dot = aircraftTab.querySelector('.tab-badge');
    if (dot) dot.className = 'tab-badge ' + (val==='operativo'?'badge-ok':val==='mantenimiento'?'badge-warn':val==='aog'?'badge-danger':'badge-empty');
  }
}


function tacCents(raw){
  if(raw==='' || raw==null)return null;
  if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(String(raw)))return NaN;
  const [whole,frac='']=String(raw).split('.');return Number(whole)*100+Number(frac.padEnd(2,'0'));
}
function tacDifference(previous,current){
  const a=tacCents(previous),b=tacCents(current);
  if(a===null || b===null)return null;
  if(!Number.isFinite(a)||!Number.isFinite(b)||b<a)return NaN;
  return (b-a)/100;
}
function dualTACInputValues(idx){
 const readings={};let any=false,complete=true;const saved=typeof state==='undefined'?{}:(state[idx]||{}),changed=(value,prior)=>!Object.is(tacCents(value),tacCents(prior));
 for(const meter of DUAL_TAC_METERS){
  const previous=document.getElementById('tac-'+meter.key+'-anterior-'+idx),current=document.getElementById('tac-'+meter.key+'-actual-'+idx);
  if(!previous||!current)continue;
  previous.setCustomValidity('');
  let delta=tacDifference(previous.value,current.value);if(Number.isFinite(delta)&&delta<=0)delta=NaN;
  // Los TAC anteriores guardados son la base de la próxima lectura, no una lectura incompleta nueva.
  if(changed(previous.value,saved[meter.previous])||changed(current.value,saved[meter.current]))any=true;
  current.setCustomValidity(current.value!==''&&Number.isNaN(delta)?meter.label+': el TAC actual debe ser mayor al anterior, con máximo 5 dígitos y 2 decimales.':'');
  if(current.value===''||previous.value===''||!Number.isFinite(delta))complete=false;
  readings[meter.key]={previous:previous.value,current:current.value,delta,label:meter.label,manualOverride:current.dataset.manualOverride==='true'};
 }
 return {readings,any,complete};
}
function updateTAC(idx,source=''){
 const reg=fleet[idx]?.reg,msg=document.getElementById('tac-msg-'+idx);
 if(isDualTAC(reg)){
  let values=dualTACInputValues(idx);
  const leftInput=values.readings.left,rightInput=values.readings.right;
  const motorInputs=[leftInput,rightInput],motorsEntered=motorInputs.every(r=>r&&r.previous!==''&&r.current!==''),motorsComplete=motorInputs.every(r=>r&&r.previous!==''&&r.current!==''&&Number.isFinite(r.delta)&&r.delta>0);
  const invalidMotors=motorInputs.filter(r=>r&&r.previous!==''&&r.current!==''&&!Number.isFinite(r.delta));
  const winner=motorsComplete?(leftInput.delta>=rightInput.delta?leftInput:rightInput):null;
  const engineDelta=motorsComplete?Math.max(leftInput.delta,rightInput.delta):null;
  const hobbsPrevious=document.getElementById('tac-hobbs-anterior-'+idx),hobbsCurrent=document.getElementById('tac-hobbs-actual-'+idx);
  const hourInputs=['horas_diarias-','horas-venc-dia-'].map(id=>document.getElementById(id+idx)).filter(Boolean);
  let manualInputError='';
  const clearHourErrors=()=>hourInputs.forEach(el=>{el.setCustomValidity('');delete el.dataset.manualError;});
  if(source==='engine'||source==='hobbs-previous'){
   if(hobbsCurrent){delete hobbsCurrent.dataset.manualOverride;delete hobbsCurrent.dataset.autoError;}
   clearHourErrors();
  }
  if(source==='hobbs'){
   clearHourErrors();
   if(hobbsCurrent?.value==='')delete hobbsCurrent.dataset.manualOverride;
   else if(hobbsCurrent)hobbsCurrent.dataset.manualOverride='true';
  }
  if(source==='horas_diarias'||source==='horas-venc-dia'){
   clearHourErrors();
   const edited=document.getElementById(source+'-'+idx),hoursCents=tacCents(edited?.value||''),base=tacCents(hobbsPrevious?.value||'');
   if(edited?.value===''){
    if(hobbsCurrent)delete hobbsCurrent.dataset.manualOverride;
   }else if(edited){
    if(!Number.isFinite(hoursCents)||hoursCents<=0)manualInputError='HV del día debe ser mayor que cero y tener máximo 5 dígitos y 2 decimales.';
    else if(!Number.isFinite(base))manualInputError='Ingresa un TAC anterior válido de Hobbs antes de editar las horas del día.';
    else if(base+hoursCents>9999999)manualInputError='El Hobbs calculado supera el máximo de 99,999.99.';
    if(manualInputError){edited.setCustomValidity(manualInputError);edited.dataset.manualError=manualInputError;}
    else{
     edited.setCustomValidity('');delete edited.dataset.manualError;
     if(hobbsCurrent){hobbsCurrent.value=((base+hoursCents)/100).toFixed(2);hobbsCurrent.dataset.manualOverride='true';delete hobbsCurrent.dataset.autoError;}
     hourInputs.forEach(el=>{el.value=(hoursCents/100).toFixed(2);el.setCustomValidity('');delete el.dataset.manualError;});
    }
   }
  }
  const hobbsBase=tacCents(hobbsPrevious?.value||'');
  let hobbsDelta=null,autoError='';
  if(hobbsCurrent){
   hobbsCurrent.readOnly=false;
   if(hobbsCurrent.dataset.manualOverride==='true'){
    const actual=tacCents(hobbsCurrent.value);
    if(!Number.isFinite(hobbsBase))hobbsCurrent.setCustomValidity('Ingresa un TAC anterior válido de Hobbs.');
    else if(!Number.isFinite(actual)||actual<=hobbsBase)hobbsCurrent.setCustomValidity('El TAC actual de Hobbs debe ser mayor al anterior.');
    else{hobbsCurrent.setCustomValidity('');hobbsDelta=(actual-hobbsBase)/100;}
   }else if(motorsComplete&&Number.isFinite(engineDelta)&&Number.isFinite(hobbsBase)){
    const hoursCents=Math.round(engineDelta*100),hobbsCurrentCents=hobbsBase+hoursCents;
    hobbsCurrent.dataset.autoCalculated='true';
    if(hobbsCurrentCents>9999999){hobbsCurrent.value='';autoError='El Hobbs calculado supera el máximo de 99,999.99. Revisa el TAC anterior.';hobbsCurrent.dataset.autoError=autoError;}
    else{hobbsCurrent.value=(hobbsCurrentCents/100).toFixed(2);hobbsCurrent.setCustomValidity('');hobbsDelta=(tacCents(hobbsCurrent.value)-hobbsBase)/100;delete hobbsCurrent.dataset.autoError;}
   }else if(hobbsCurrent.dataset.autoCalculated==='true'){
    hobbsCurrent.value='';delete hobbsCurrent.dataset.autoCalculated;delete hobbsCurrent.dataset.autoError;hobbsCurrent.setCustomValidity('');
   }
  }
  values=dualTACInputValues(idx);
  const persistedHourError=hourInputs.map(el=>el.dataset.manualError||'').find(Boolean)||'';
  if(!manualInputError&&!persistedHourError)hourInputs.forEach(el=>{el.value=Number.isFinite(hobbsDelta)?hobbsDelta.toFixed(2):'';el.readOnly=false;});
  autoError=autoError||document.getElementById('tac-hobbs-actual-'+idx)?.dataset.autoError||'';
  const motorWarnings=invalidMotors.map(r=>{const previous=tacCents(r.previous),current=tacCents(r.current);return Number.isFinite(previous)&&Number.isFinite(current)&&current<=previous?r.label+': el TAC actual ('+r.current+') debe ser mayor al anterior ('+r.previous+').':r.label+': ingresa lecturas válidas; el TAC actual debe ser mayor al anterior.';});
  const hobbsError=hobbsCurrent?.validationMessage||'',hourError=manualInputError||persistedHourError;
  if(hourError)msg.textContent=hourError;
  else if(autoError)msg.textContent=autoError;
  else if(motorWarnings.length)msg.textContent=motorWarnings.join(' ')+' No se calculan Hobbs ni HV hasta corregirlo.';
  else if(!motorsEntered)msg.textContent=values.any?'Completa TAC anterior y actual de los dos motores para calcular Hobbs y las horas del día.':'Ingresa TAC anterior y actual de los dos motores para calcular Hobbs y las horas del día.';
  else if(motorsComplete&&!Number.isFinite(hobbsBase))msg.textContent='El TAC anterior de Hobbs debe ser válido para calcular su lectura actual.';
  else if(hobbsError)msg.textContent=hobbsError;
  else if(values.complete)msg.textContent=hobbsCurrent?.dataset.manualOverride==='true'?'Ajuste manual aplicado: HV del día = Hobbs actual ('+hobbsCurrent.value+') − Hobbs anterior ('+hobbsPrevious.value+') = '+hobbsDelta.toFixed(2)+' h.':'Diferencia izquierda: '+values.readings.left.delta.toFixed(2)+' h · diferencia derecha: '+values.readings.right.delta.toFixed(2)+' h · Hobbs anterior '+hobbsPrevious.value+' + '+engineDelta.toFixed(2)+' h = '+hobbsCurrent.value+' · HV del día: '+hobbsCurrent.value+' − '+hobbsPrevious.value+' = '+hobbsDelta.toFixed(2)+' h ('+winner.label+').';
  else msg.textContent='Revisa los TAC para calcular correctamente Hobbs y las horas del día.';
  msg.style.color=hourError||autoError||motorWarnings.length||hobbsError||!values.complete?'var(--danger)':'var(--muted)';return;
 }
  const previous=document.getElementById('tac-anterior-'+idx),current=document.getElementById('tac-actual-'+idx);
  const delta=tacDifference(previous.value,current.value);
  current.setCustomValidity(Number.isNaN(delta)?'El TAC actual debe ser igual o mayor al anterior, con máximo 5 dígitos y 2 decimales.':'');
  const hasTAC=current.value!=='';
  for(const id of ['horas_diarias-','horas-venc-dia-']){
    const el=document.getElementById(id+idx);if(!el)continue;
    if(hasTAC && !el.readOnly)el.dataset.manualHours=el.value;
    if(hasTAC)el.value=Number.isFinite(delta)?delta.toFixed(2):'';
    else if(el.readOnly)el.value=el.dataset.manualHours||'';
    el.readOnly=hasTAC;
  }
  msg.textContent=Number.isNaN(delta)?'Revisa el TAC: no se admiten diferencias negativas.':delta===null?'Ingresa ambos TAC para calcular las horas.':'Diferencia: '+delta.toFixed(2)+' HV · se aplica una vez al guardar.';
  msg.style.color=Number.isNaN(delta)?'var(--danger)':'var(--muted)';
}
function escapeRecord(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderAudit(audit){return (audit||[]).length?`<details><summary>Historial de modificaciones (${audit.length})</summary>${audit.map(a=>`<div class="record-audit"><b>${escapeRecord(a.fecha)} · ${escapeRecord(a.hora)}</b><div>Motivo: ${escapeRecord(a.razon)}</div><div>Antes: ${escapeRecord(JSON.stringify(a.antes))}</div><div>Después: ${escapeRecord(JSON.stringify(a.despues))}</div></div>`).join('')}</details>`:'';}
function inspectionTACRows(records){
  const ordered=records.map((r,index)=>({r,index})).sort((a,b)=>{
    const da=dayNumber(a.r.fecha),db=dayNumber(b.r.fecha);
    return (Number.isFinite(da)&&Number.isFinite(db)?da-db:0)||a.index-b.index;
  });
  return ordered.map((entry,i)=>{
    const previous=i>0?ordered[i-1].r.tac:null;
    const prior=previous===null||previous===''?null:tacCents(String(previous));
    const current=tacCents(String(entry.r.tac??''));
    return {...entry,previous:prior!==null&&Number.isFinite(prior)?(prior/100).toFixed(2):null,
      hours:prior!==null&&Number.isFinite(prior)&&Number.isFinite(current)?((current-prior)/100).toFixed(2):null};
  }).reverse();
}
function renderInspectionResetHistory(idx){
 const el=document.getElementById('inspection-reset-log-'+idx);if(!el)return;
 const records=Array.isArray(state[idx].bitacora_reinicios_inspeccion)?state[idx].bitacora_reinicios_inspeccion:[];
 el.innerHTML=records.length?'<details><summary>Reinicios registrados ('+records.length+')</summary><div class="inspection-reset-entries">'+newestLogEntries(records,['fecha','createdAt']).map(({r})=>'<div class="record-audit"><b>'+escapeRecord(r.fecha||fechaVista(r.createdAt))+' · '+escapeRecord(r.hora||'')+' · '+escapeRecord(r.limitHours)+' horas</b><div>'+escapeRecord(r.before)+' → '+escapeRecord(r.after)+' HV</div><div>Motivo: '+escapeRecord(r.reason)+'</div></div>').join('')+'</div></details>':'';
 const details=el.querySelector('details');if(details)details.ontoggle=()=>{if(details.open)setLogbookViewport(el.querySelector('.inspection-reset-entries'));};
}
function renderTACLogs(idx){
 const d=state[idx],tac=document.getElementById('tac-log-'+idx),insp=document.getElementById('inspection-log-'+idx);renderInspectionResetHistory(idx);
 const number=v=>v!==''&&v!=null&&Number.isFinite(Number(v))?Number(v).toFixed(2):'—';
 const dateCell=(kind,r,i)=>'<td><span>'+escapeRecord(fechaVista(r.fecha))+'</span><small>'+escapeRecord(r.hora||'')+'</small>'+
   (kind==='inspection'?'<small>Insp. '+escapeRecord(r.tipo)+' h · Próxima '+escapeRecord(r.proxima)+' h</small>':'')+
   '<button type="button" class="log-row-edit" onclick="openRecordEditor(\''+kind+'\','+idx+','+i+')" aria-label="Modificar registro del '+escapeRecord(fechaVista(r.fecha))+'">Editar</button>'+(kind==='inspection'&&canResetInspectionBar()?'<button type="button" class="log-row-edit log-row-delete" style="color:var(--danger);border-color:var(--danger)" onclick="deleteInspectionRecord('+idx+','+i+')" aria-label="Eliminar inspección del '+escapeRecord(fechaVista(r.fecha))+'">Eliminar</button>':'')+'</td>';
 const dual=isDualTAC(fleet[idx].reg),audit=(r,span=4)=>(r.modificaciones||[]).length?'<tr class="log-audit-row"><td colspan="'+span+'">'+renderAudit(r.modificaciones)+'</td></tr>':'';
 const table=(headers,rows)=>'<table class="aircraft-log-table"><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
 if(tac)tac.innerHTML=(d.bitacora_tac||[]).length?dual?table(['Fecha','TAC motor izquierdo · anterior → actual · horas','TAC motor derecho · anterior → actual · horas','Hobbs · lecturas · medido / contable'],
   newestLogEntries(d.bitacora_tac).map(({r,index:i})=>{const val=v=>v!==''&&v!=null&&Number.isFinite(Number(v))?(Number(v)/100).toFixed(2):'—';const meter=(stem)=>val(r[stem+'Previous100'])+' → '+val(r[stem+'Current100'])+' · '+val(r[stem+'Hours100'])+' h';const measured=r.hobbsMeasuredHours100??r.hobbsHours100,accounted=r.hobbsMeasuredHours100!==undefined?r.hobbsHours100:Number(r.hv||0)*100,source=r.hobbsAccountingSource==='left'?'motor izquierdo':r.hobbsAccountingSource==='right'?'motor derecho':Number(r.tacLeftHours100)>=Number(r.tacRightHours100)?'motor izquierdo':'motor derecho',hobbs=val(r.hobbsPrevious100)+' → '+val(r.hobbsCurrent100)+' · medido '+val(measured)+' h · contable '+val(accounted)+' h (TAC '+source+')';return '<tr class="log-record-row">'+dateCell('tac',r,i)+(hasDualTACLog(r)?'<td>'+meter('tacLeft')+'</td><td>'+meter('tacRight')+'</td><td>'+hobbs+'</td>':'<td colspan="3">Registro histórico con TAC único: '+escapeRecord(number(r.anterior))+' → '+escapeRecord(number(r.actual))+' · '+escapeRecord(number(r.hv))+' h</td>')+'</tr>'+audit(r,4);}).join('')
 ):table(['Fecha','TAC Anterior','TAC Actual','Horas'],
   newestLogEntries(d.bitacora_tac).map(({r,index:i})=>'<tr class="log-record-row">'+dateCell('tac',r,i)+'<td>'+escapeRecord(number(r.anterior))+'</td><td>'+escapeRecord(number(r.actual))+'</td><td>'+escapeRecord(number(r.hv))+'</td></tr>'+audit(r)).join('')
 ):'<div class="record-empty">Sin tacómetros registrados</div>';
 if(insp)insp.innerHTML=(d.bitacora_inspecciones||[]).length?table(['Fecha','TAC Insp. Anterior','TAC Actual','Horas'],
   inspectionTACRows(d.bitacora_inspecciones).map(({r,index,previous,hours})=>'<tr class="log-record-row">'+dateCell('inspection',r,index)+'<td title="'+(previous===null?'No hay un TAC de inspección anterior registrado':'TAC de la inspección anterior')+'">'+(previous===null?'Pendiente':escapeRecord(previous))+'</td><td>'+escapeRecord(number(r.tac))+'</td><td title="'+(hours!==null&&Number(hours)<0?'Revisar: el TAC actual es menor al anterior':'Diferencia entre los dos TAC')+'">'+(hours===null?'—':escapeRecord(hours))+'</td></tr>'+audit(r)).join('')
 ):'<div class="record-empty">Sin inspecciones registradas</div>';
 setTableLogbookViewport(tac);setTableLogbookViewport(insp);
}
async function openRecordEditor(kind,idx,ri=-1,tipo=50){
 if(kind==='tac'&&state[idx].bitacora_tac?.[ri]?.registryId){window.Registro.edit(state[idx].bitacora_tac[ri].registryId);return;}
 if(aircraftDirty.has(idx)&&!await savePanel(idx))return;
 const d=state[idx],newInspection=kind==='inspection'&&ri===-1;
 const r=newInspection?{fecha:getFechaPanama(),tipo,tac:d.tac_anterior||'',proxima:tipo===50?100:50}:kind==='tac'?d.bitacora_tac[ri]:d.bitacora_inspecciones[ri];
 const logValue=v=>v!==undefined&&v!==null&&v!==''?(Number(v)/100).toFixed(2):'',dualTacFields=isDualTAC(fleet[idx].reg)&&hasDualTACLog(r)?DUAL_TAC_METERS.map(m=>{const stem=m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs',meterLabel=m.key==='hobbs'?'Hobbs':m.label;return '<label>'+meterLabel+' · anterior<input name="'+m.key+'Anterior" type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" value="'+escapeRecord(logValue(r[stem+'Previous100']))+'" required></label><label>'+meterLabel+' · actual<input name="'+m.key+'Actual" type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" value="'+escapeRecord(logValue(r[stem+'Current100']))+'" required></label>';}).join(''):'';
 const dialog=document.createElement('dialog');dialog.className='record-dialog';
 dialog.innerHTML=`<form><h3>${newInspection?'Registrar inspección resuelta':kind==='tac'?'Modificar registro de TAC':'Modificar inspección'}</h3><div class="record-form"><label>Fecha<input name="fecha" value="${escapeRecord(r.fecha)}" placeholder="DD/MM/AAAA" required></label>${kind==='tac'?(isDualTAC(fleet[idx].reg)&&hasDualTACLog(r)?dualTacFields:`<label>TAC anterior<input name="anterior" type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" value="${escapeRecord(r.anterior)}" required></label><label>TAC actual<input name="actual" type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" value="${escapeRecord(r.actual)}" required></label>`):`<label>Inspección realizada<select name="tipo"><option value="50" ${Number(r.tipo)===50?'selected':''}>50 horas</option><option value="100" ${Number(r.tipo)===100?'selected':''}>100 horas</option></select></label><label>Tacómetro<input name="tac" type="number" min="0" max="99999.99" step="0.01" inputmode="decimal" value="${escapeRecord(r.tac)}" required></label><label>Próxima inspección<select name="proxima"><option value="50" ${Number(r.proxima)===50?'selected':''}>50 horas</option><option value="100" ${Number(r.proxima)===100?'selected':''}>100 horas</option></select></label>`}${!newInspection?'<label class="full-field">Motivo de la modificación<textarea name="razon" required placeholder="Explica por qué corriges este registro"></textarea></label>':''}</div><div class="record-error" role="alert"></div><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button class="save-btn" type="submit">Guardar registro</button></div></form>`;
 document.body.appendChild(dialog);dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());
 dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const f=Object.fromEntries(new FormData(event.target));const error=await applyRecordChange(kind,idx,ri,f);if(error){dialog.querySelector('.record-error').textContent=error;return;}dialog.close();};dialog.showModal();
}
function adjustRecordedHours(d,r,delta,{components=true}={}){
 if(!delta)return;
 let hi=Number.isInteger(r.hour_index)?r.hour_index:(d.bitacora_horas||[]).findIndex(h=>h.tac_id===r.id || h.fecha===r.fecha&&h.hora===r.hora&&Number(h.hv)===Number(r.hv));
 if(hi<0)throw Error('No se encontró el registro de horas vinculado. No se aplicó la modificación.');
 const reset50=inspectionResetOffsets(d,50),reset100=inspectionResetOffsets(d,100);
 const last50=reset50.length?Math.max(...reset50):null,last100=reset100.length?Math.max(...reset100):null;
 const add=key=>{const n=Number(d[key]||0)+delta;if(n<0)throw Error('La corrección produciría horas negativas. Revisa las lecturas.');d[key]=n.toFixed(2);};
 if(last50===null||hi>=last50)add('horas_acum_50');
 if(last100===null||hi>=last100)add('horas_acum_100');
 if(components){
  for(const key of ['ciclos_totales','ciclos_limite'])add(key);
  if(isMultimotor(fleetRecordReg(d)))for(const key of ['helice1_ciclos','helice2_ciclos'])add(key);
 }
 window.HPInspectionHistory.shiftInspectionSnapshots(d,hi,delta);
 const nextReset=reset100.filter(at=>at>hi).reduce((nearest,at)=>Math.min(nearest,at),Infinity);
 for(let i=hi;i<d.bitacora_horas.length&&i<nextReset;i++)d.bitacora_horas[i].acum=(Number(d.bitacora_horas[i].acum||0)+delta).toFixed(2);
 d.bitacora_horas[hi].hv=(Number(d.bitacora_horas[hi].hv)+delta).toFixed(2);
 recomputeInspectionAccumulators(d);
}
function adjustDualAircraftComponents(d,leftChange,rightChange){
 for(const [key,change]of [['ciclos_totales',leftChange],['helice1_ciclos',leftChange],['ciclos_limite',rightChange],['helice2_ciclos',rightChange]]){if(!change)continue;const value=Number(d[key]||0)+change;if(value<0)throw Error('La corrección produciría horas negativas. Revisa las lecturas.');d[key]=value.toFixed(2);}
}
function fleetRecordReg(d){return d.audit_aircraft_reg||'';}
async function applyRecordChange(kind,idx,ri,f){
 if(kind==='tac'&&state[idx].bitacora_tac?.[ri]?.registryId)return 'Corrige este registro desde Registro para mantener las horas sincronizadas.';
 if(!Number.isFinite(dayNumber(f.fecha)))return 'Ingresa una fecha válida DD/MM/AAAA.';
 if(ri>=0&&!String(f.razon||'').trim())return 'El motivo de la modificación es obligatorio.';
 const original=structuredClone(state[idx]),d=structuredClone(state[idx]);d.audit_aircraft_reg=fleet[idx].reg;
 let committed=false;
 try{
 if(kind==='tac'){
   const r=d.bitacora_tac[ri];
   if(isDualTAC(fleet[idx].reg)&&hasDualTACLog(r)){
     const old={},next={};
     for(const m of DUAL_TAC_METERS){
       const stem=m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs',previous=tacCents(f[m.key+'Anterior']),current=tacCents(f[m.key+'Actual']),hours=tacDifference(f[m.key+'Anterior'],f[m.key+'Actual']);
       if(!Number.isFinite(hours)||hours<=0)return 'Revisa TAC anterior y actual de '+m.label+'.';
       old[m.key]={previous:Number(r[stem+'Previous100']),current:Number(r[stem+'Current100']),hours:Number(r[stem+'Hours100'])};
       next[m.key]={previous,current,hours:current-previous};
     }
     const readingsChanged=DUAL_TAC_METERS.some(m=>next[m.key].previous!==old[m.key].previous||next[m.key].current!==old[m.key].current);
     if(!readingsChanged&&f.fecha===r.fecha)return '';
     const hi=Number.isInteger(r.hour_index)?r.hour_index:(d.bitacora_horas||[]).findIndex(h=>h.tac_id===r.id||h.registryId&&h.registryId===r.registryId),linked=d.bitacora_horas?.[hi];
     if(!linked)return 'No se encontró el registro de horas vinculado. No se aplicó la modificación.';
     const oldHours=tacCents(r.hv),hobbsChanged=next.hobbs.previous!==old.hobbs.previous||next.hobbs.current!==old.hobbs.current;
     if(!Number.isFinite(oldHours))return 'El registro no tiene horas contabilizadas válidas.';
     // Preserve historical accounting on date/engine-only edits; a Hobbs edit applies only its difference.
     next.hobbs.measured=next.hobbs.hours;
     if(!hobbsChanged)next.hobbs.hours=oldHours;
     const winner=next.left.hours>=next.right.hours?'left':'right',maintenanceChange=(next.hobbs.hours-oldHours)/100;
     const before={fecha:r.fecha,hv:r.hv,...Object.fromEntries(DUAL_TAC_METERS.flatMap(m=>{const stem=m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs';return [[stem+'Previous100',r[stem+'Previous100']],[stem+'Current100',r[stem+'Current100']],[stem+'Hours100',r[stem+'Hours100']]];})),hobbsMeasuredHours100:r.hobbsMeasuredHours100,hobbsAccountingSource:r.hobbsAccountingSource};
     if(maintenanceChange)adjustRecordedHours(d,r,maintenanceChange,{components:false});
     adjustDualAircraftComponents(d,(next.left.hours-old.left.hours)/100,(next.right.hours-old.right.hours)/100);
     linked.fecha=f.fecha;linked.hv=(next.hobbs.hours/100).toFixed(2);
     Object.assign(r,{fecha:f.fecha,hv:linked.hv,hobbsAccountingSource:winner});
     for(const m of DUAL_TAC_METERS){
       const stem=m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs',reading=next[m.key];
       for(const target of [r,linked]){
         target[stem+'Previous100']=reading.previous;target[stem+'Current100']=reading.current;target[stem+'Hours100']=reading.hours;
         if(m.key==='hobbs'){target.hobbsMeasuredHours100=reading.measured;target.hobbsAccountingSource=winner;}
       }
       if(ri===d.bitacora_tac.length-1){d[m.previous]=(reading.current/100).toFixed(2);d[m.current]='';}
     }
     r.modificaciones ||= [];r.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:f.razon.trim(),antes:before,despues:{fecha:r.fecha,hv:r.hv,...Object.fromEntries(DUAL_TAC_METERS.map(m=>[m.key+'Actual',r[(m.key==='left'?'tacLeft':m.key==='right'?'tacRight':'hobbs')+'Current100']]))}});
     if(ri===d.bitacora_tac.length-1)d.ultimo_venc_hv=r.hv;
   }else{
     const hv=tacDifference(f.anterior,f.actual);if(!Number.isFinite(hv))return 'Revisa los TAC: máximo 5 dígitos, 2 decimales y diferencia no negativa.';
     const before={fecha:r.fecha,anterior:r.anterior,actual:r.actual,hv:r.hv};adjustRecordedHours(d,r,hv-Number(r.hv));
     const linked=d.bitacora_horas[r.hour_index??-1];if(linked)linked.fecha=f.fecha;
     Object.assign(r,{fecha:f.fecha,anterior:Number(f.anterior).toFixed(2),actual:Number(f.actual).toFixed(2),hv:hv.toFixed(2)});
     r.modificaciones ||= [];r.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:f.razon.trim(),antes:before,despues:{fecha:r.fecha,anterior:r.anterior,actual:r.actual,hv:r.hv}});
     if(ri===d.bitacora_tac.length-1)d.tac_anterior=r.actual;
   }
 }else{
   const tipo=Number(f.tipo),proxima=Number(f.proxima),tac=tacCents(f.tac);if(![50,100].includes(tipo)||![50,100].includes(proxima)||!Number.isFinite(tac))return 'Revisa el tipo de inspección y el tacómetro.';
   d.bitacora_inspecciones ||= [];
   if(ri===-1){
     const r={fecha:f.fecha,hora:getHoraPanama(),tac:(tac/100).toFixed(2),tipo,proxima,hour_offset:(d.bitacora_horas||[]).length,before50:d.horas_acum_50||'0',before100:d.horas_acum_100||'0',modificaciones:[]};
     d.bitacora_inspecciones.push(r);d.horas_acum_50='0.00';if(tipo===100)d.horas_acum_100='0.00';d.proxima_inspeccion=proxima;
   }else{
     const r=d.bitacora_inspecciones[ri],before={fecha:r.fecha,tac:r.tac,tipo:r.tipo,proxima:r.proxima};
     const oldTipo=r.tipo;Object.assign(r,{fecha:f.fecha,tac:(tac/100).toFixed(2),tipo,proxima});r.modificaciones ||= [];r.modificaciones.push({fecha:getFechaPanama(),hora:getHoraPanama(),razon:f.razon.trim(),antes:before,despues:{fecha:r.fecha,tac:r.tac,tipo,proxima}});
     if(ri===d.bitacora_inspecciones.length-1)d.proxima_inspeccion=proxima;
     if(oldTipo!==tipo)recomputeInspectionAccumulators(d);
   }
   d.horas_totales=d.horas_acum_50;d.horas_limite=d.horas_acum_100;
 }
 delete d.audit_aircraft_reg;
 if(!await saveData(fleet[idx].reg,d,{onCommitted:()=>{committed=true;}})){
   if(!committed)return 'No se pudo guardar. El registro anterior se conserva.';
   Object.assign(d,decodeAircraft(previewData.fleet[aircraftKey(fleet[idx].reg)]));
 }
 state[idx]=d;aircraftDirty.delete(idx);refreshPanel(idx);updateTAC(idx);updateSummary();buildResumen();updateUndoButtons();return '';
 }catch(e){
   if(!committed){state[idx]=original;return e.message;}
   state[idx]=decodeAircraft(previewData.fleet[aircraftKey(fleet[idx].reg)]);aircraftDirty.delete(idx);
   try{refreshPanel(idx);updateTAC(idx);updateSummary();buildResumen();updateUndoButtons();}catch{}
   showCloudError(Error('El registro se guardó, pero no se pudo actualizar la pantalla: '+e.message));return '';
 }
}
async function savePanelInternal(idx,options={}){
  const dual=isDualTAC(fleet[idx].reg);
  // Detect user changes before recalculation can overwrite a persisted manual Hobbs reading.
  if(dual&&dualTACInputValues(idx).any)updateTAC(idx);
  const hobbsAutoError=dual?document.getElementById('tac-hobbs-actual-'+idx)?.dataset.autoError:'';
  if(hobbsAutoError){alert(hobbsAutoError);return false;}
  const dualInputs=dual?dualTACInputValues(idx):null;
  let delta=null,meterLog=null,priorRaw='',currentRaw='';
  if(dual){
    const manualHoursError=['horas_diarias-','horas-venc-dia-'].map(id=>document.getElementById(id+idx)).find(el=>el?.dataset.manualError);
    if(manualHoursError){manualHoursError.reportValidity();return false;}
    if(dualInputs.any&&!dualInputs.complete){const missing=DUAL_TAC_METERS.map(m=>({m,p:document.getElementById('tac-'+m.key+'-anterior-'+idx),c:document.getElementById('tac-'+m.key+'-actual-'+idx)})).find(x=>!x.p.value||!x.c.value);if(missing){const needsPrevious=!missing.p.value||missing.m.key==='hobbs',field=needsPrevious?missing.p:missing.c;field.setCustomValidity(needsPrevious?'Ingresa un TAC anterior válido de '+missing.m.label+'.':'Ingresa el TAC actual de '+missing.m.label+'.');field.reportValidity();}else document.querySelector('#panel-'+idx+' input:invalid')?.reportValidity();return false;}
    if(dualInputs.any){const winner=dualInputs.readings.left.delta>=dualInputs.readings.right.delta?'left':'right';delta=dualInputs.readings.hobbs.delta;meterLog={};for(const meter of DUAL_TAC_METERS){const reading=dualInputs.readings[meter.key],stem=meter.key==='left'?'tacLeft':meter.key==='right'?'tacRight':'hobbs';meterLog[stem+'Previous100']=tacCents(reading.previous);meterLog[stem+'Current100']=tacCents(reading.current);meterLog[stem+'Hours100']=meter.key==='hobbs'?Math.round(delta*100):Math.round(reading.delta*100);if(meter.key==='hobbs')meterLog.hobbsMeasuredHours100=Math.round(reading.delta*100);}meterLog.hobbsAccountingSource=winner;}
    else for(const id of ['horas_diarias-','horas-venc-dia-']){const el=document.getElementById(id+idx);if(el)el.value='';}
  }else{
    const previous=document.getElementById('tac-anterior-'+idx),current=document.getElementById('tac-actual-'+idx);
    priorRaw=previous?.value||'';currentRaw=current?.value||'';
    if(currentRaw!==''){updateTAC(idx);if(priorRaw===''){previous.setCustomValidity('Ingresa el TAC anterior.');previous.reportValidity();return false;}previous.setCustomValidity('');}
    else if(previous)previous.setCustomValidity('');
    delta=currentRaw!==''?tacDifference(priorRaw,currentRaw):null;
    if(currentRaw!==''&&!Number.isFinite(delta))return false;
  }
  const invalid=document.querySelector('#panel-'+idx+' input:invalid');if(invalid){invalid.reportValidity();return false;}
  const before=structuredClone(state[idx]);
  const manualHours=document.getElementById('horas_diarias-'+idx)?.value||'';
  const vencHours=document.getElementById('horas-venc-dia-'+idx)?.value||'';
  const d=state[idx],fecha=getFechaPanama(),hora=getHoraPanama();
  d.active_tac_id='';
  if(dual&&meterLog){
    d.bitacora_tac ||= [];d.active_tac_id='tac-'+Date.now()+'-'+d.bitacora_tac.length;d.bitacora_tac.push({id:d.active_tac_id,hour_index:(d.bitacora_horas||[]).length,fecha,hora,anterior:'',actual:'',hv:delta.toFixed(2),...meterLog});d.active_meter_log=meterLog;
    for(const meter of DUAL_TAC_METERS){const current=tacCents(dualInputs.readings[meter.key].current);d[meter.previous]=(current/100).toFixed(2);d[meter.current]='';document.getElementById('tac-'+meter.key+'-anterior-'+idx).value=d[meter.previous];document.getElementById('tac-'+meter.key+'-actual-'+idx).value='';}
  }else if(!dual&&priorRaw!=='')d.tac_anterior=(tacCents(priorRaw)/100).toFixed(2);
  if(!dual&&delta!==null){
    d.bitacora_tac ||= [];d.active_tac_id='tac-'+Date.now()+'-'+d.bitacora_tac.length;d.bitacora_tac.push({id:d.active_tac_id,hour_index:(d.bitacora_horas||[]).length,fecha,hora,anterior:(tacCents(priorRaw)/100).toFixed(2),actual:(tacCents(currentRaw)/100).toFixed(2),hv:delta.toFixed(2)});
    d.tac_anterior=(tacCents(currentRaw)/100).toFixed(2);
    if(delta===0){d.bitacora_horas ||= [];d.bitacora_horas.push({fecha,hora,hv:'0.00',tac_id:d.active_tac_id,acum:d.horas_acum_100||'0.00'});}
  }
  let ok=false,committed=false;
  try{ok=await savePanelLegacy(idx,{...options,onCommitted:()=>{committed=true;options.onCommitted?.();}});}
  catch(error){showCloudError(error);}
  // A display error after confirmation must not roll back an already saved flight.
  if(committed&&!ok){state[idx]=decodeAircraft(previewData.fleet[aircraftKey(fleet[idx].reg)]);ok=true;const savedMessage=document.getElementById('save-msg-'+idx);if(savedMessage)savedMessage.textContent='✓ Guardado';}
  if(!ok){
    state[idx]=before;const old=document.getElementById('panel-'+idx),replacement=buildPanel(fleet[idx],state[idx],idx);replacement.className=old.className;old.replaceWith(replacement);refreshPanel(idx);
    if(dual){for(const meter of DUAL_TAC_METERS){document.getElementById('tac-'+meter.key+'-anterior-'+idx).value=dualInputs.readings[meter.key].previous;document.getElementById('tac-'+meter.key+'-actual-'+idx).value=dualInputs.readings[meter.key].current;}if(dualInputs.readings.hobbs.manualOverride)document.getElementById('tac-hobbs-actual-'+idx).dataset.manualOverride='true';}
    else {document.getElementById('tac-anterior-'+idx).value=priorRaw;document.getElementById('tac-actual-'+idx).value=currentRaw;}
    document.getElementById('horas_diarias-'+idx).value=manualHours;document.getElementById('horas-venc-dia-'+idx).value=vencHours;
    updateTAC(idx);aircraftDirty.add(idx);updateUndoButtons();return false;
  }
  if(!dual){const previous=document.getElementById('tac-anterior-'+idx),current=document.getElementById('tac-actual-'+idx);if(previous)previous.value=d.tac_anterior||'';if(current)current.value='';}
  else for(const meter of DUAL_TAC_METERS){const current=document.getElementById('tac-'+meter.key+'-actual-'+idx);if(current){delete current.dataset.manualOverride;delete current.dataset.autoCalculated;delete current.dataset.autoError;current.setCustomValidity('');}}
  for(const id of ['horas_diarias-','horas-venc-dia-']){const el=document.getElementById(id+idx);el.value='';el.readOnly=false;delete el.dataset.manualHours;}
  const msg=document.getElementById('tac-msg-'+idx);if(msg)msg.textContent=dual&&meterLog?'Lecturas registradas. Hobbs e inspecciones: '+delta.toFixed(2)+' h. Motores y hélices: diferencia TAC de cada lado. Ingresa las siguientes lecturas actuales.':delta!==null?'TAC registrado. Ingresa la siguiente lectura actual.':'Ingresa ambos TAC para calcular las horas.';
  renderVencimientoLog(idx);
  renderTACLogs(idx);return true;
}

async function savePanelLegacy(idx,options={}) {
  const invalid=document.querySelector('#panel-'+idx+' input:invalid');if(invalid){invalid.reportValidity();return false;}

  const d = state[idx];
  const ac = fleet[idx];
  d.status        = getVal('status-' + idx);
  d.estatus_label = '';
  updateEstatusBadge(idx,d.status,'');
  d.serial        = getVal('serial-' + idx);
  d.year          = getVal('year-' + idx);
  d.voltaje           = getVal('voltaje-' + idx);
  d.motor_fabricante  = getVal('motor_fabricante-' + idx);
  d.motor_modelo      = getVal('motor_modelo-' + idx);
  d.motor_serie       = getVal('motor_serie-' + idx);
  d.helice_fabricante = getVal('helice_fabricante-' + idx);
  d.helice_modelo     = getVal('helice_modelo-' + idx);
  d.helice_serie      = getVal('helice_serie-' + idx);
  if (isMultimotor(ac.reg)) {
    for (const kind of ['motor','helice']) {
      d[kind + '_serie_izq'] = getVal(kind + '_serie-' + idx);
      for (const field of ['fabricante','modelo','serie']) {
        d[kind + '_' + field + '_der'] = getVal(kind + '_' + field + '_der-' + idx);
      }
    }
  }

  // Daily hours accumulation
  const hvDiariasRaw = parseFloat(getVal('horas_diarias-' + idx) || 0);
  if (hvDiariasRaw > 0) {
    const fecha = getFechaPanama();
    const hora = getHoraPanama();
    d.horas_acum_50 = (parseFloat(d.horas_acum_50 || 0) + hvDiariasRaw).toFixed(2);
    d.horas_acum_100 = (parseFloat(d.horas_acum_100 || 0) + hvDiariasRaw).toFixed(2);
    d.fecha_diaria = fecha + ' ' + hora;
    if (!Array.isArray(d.bitacora_horas)) d.bitacora_horas = [];
    d.bitacora_horas.push({ fecha, hora, tac_id:d.active_tac_id||'', hv: hvDiariasRaw.toFixed(2), acum: d.horas_acum_100,...(d.active_meter_log||{}) });
    d.horas_diarias = '';
    // Status changes only through the manual selector.
    // Update display immediately
    const inp = document.getElementById('horas_diarias-' + idx);
    if (inp) inp.value = '';
    const fd = document.getElementById('fecha-diaria-' + idx);
    if (fd) fd.textContent = d.fecha_diaria;
    const a50 = document.getElementById('acum50-' + idx);
    const a100 = document.getElementById('acum100-' + idx);
    if (a50) a50.textContent = parseFloat(d.horas_acum_50).toFixed(2) + ' HV';
  {const edit=document.getElementById('edit-acum50-'+idx);if(edit)edit.value=Number(d.horas_acum_50||0).toFixed(2);}
    if (a100) a100.textContent = parseFloat(d.horas_acum_100).toFixed(2) + ' HV';
    const pb50 = document.getElementById('pb-50-' + idx);
    const pb100 = document.getElementById('pb-100-' + idx);
    if (pb50) { pb50.style.width = Math.min(100, parseFloat(d.horas_acum_50)/50*100) + '%'; pb50.className = 'progress-fill ' + (inspectionFill(d.horas_acum_50, 50)); }
    if (pb100) { pb100.style.width = Math.min(100, parseFloat(d.horas_acum_100)/100*100) + '%'; pb100.className = 'progress-fill ' + (inspectionFill(d.horas_acum_100, 100)); }
    renderBitacoraHoras(idx, d.bitacora_horas);
  }
  if(d.active_meter_log&&hvDiariasRaw<=0){
    d.bitacora_horas ||= [];d.fecha_diaria=getFechaPanama()+' '+getHoraPanama();d.bitacora_horas.push({fecha:d.fecha_diaria.split(' ')[0],hora:d.fecha_diaria.split(' ').slice(1).join(' '),tac_id:d.active_tac_id||'',hv:'0.00',acum:d.horas_acum_100||'0.00',...d.active_meter_log});renderBitacoraHoras(idx,d.bitacora_horas);
  }
  d.horas_totales = d.horas_acum_50 || '';
  d.horas_limite  = d.horas_acum_100 || '';
  d.fecha_50      = state[idx].fecha_50 || d.fecha_50 || '';
  d.fecha_100     = state[idx].fecha_100 || d.fecha_100 || '';
  // Daily hours for motor+helices (+ helice1/helice2 for HP-880BL)
  const hvVencDia = parseFloat(document.getElementById('horas-venc-dia-' + idx)?.value || 0);
  if (hvVencDia > 0) {
    const fechaV = getFechaPanama();
    const horaV = getHoraPanama();
    const isHP880 = isMultimotor(fleet[idx].reg);
    const dual=isDualTAC(fleet[idx].reg)&&d.active_meter_log;
    const vencChanges=dual?{motor:Number(d.active_meter_log.tacLeftHours100||0)/100,helices:Number(d.active_meter_log.tacRightHours100||0)/100,helice1:Number(d.active_meter_log.tacLeftHours100||0)/100,helice2:Number(d.active_meter_log.tacRightHours100||0)/100}:Object.fromEntries((isHP880?['motor','helices','helice1','helice2']:['motor','helices']).map(k=>[k,hvVencDia]));
    Object.entries(vencChanges).filter(([,hours])=>hours>0).forEach(([tipo,hours]) => {
      const map = VENC_FIELD_MAP[tipo];
      d[map.dataField] = (parseFloat(d[map.dataField] || 0) + hours).toFixed(2);
      const fechaFieldName = tipo === 'motor' ? 'fecha_motor' : tipo === 'helices' ? 'fecha_helices' : 'fecha_' + tipo;
      d[fechaFieldName] = fechaV + ' ' + horaV;
      const acumEl = document.getElementById(map.acumId + idx);
      if (acumEl) acumEl.textContent = parseFloat(d[map.dataField]||0).toFixed(2);
      updateVencBar(tipo, idx, d[map.dataField], getLimite(tipo, idx));
      const fEl = document.getElementById('fecha-' + tipo + '-' + idx);
      if (fEl) fEl.textContent = fechaV;
      const manualEl=document.getElementById(tipo+'-manual-'+idx);
      if(manualEl)manualEl.value=d[map.dataField];
      const hiddenEl = document.getElementById(map.hiddenId + idx);
      if (hiddenEl) hiddenEl.value = d[map.dataField];
    });
    // Save ultimo registro
    delete d.ultimo_venc_registry_id;
    d.ultimo_venc_hv = hvVencDia.toFixed(2);
    d.ultimo_venc_fecha = fechaV + ' ' + horaV;
    const ulDiv = document.getElementById('ultimo-venc-' + idx);
    if (ulDiv) {
      ulDiv.style.display = 'flex';
      ulDiv.querySelector('span:nth-child(2)').textContent = hvVencDia.toFixed(2) + ' HV';
      ulDiv.querySelector('span:nth-child(3)').textContent = d.ultimo_venc_fecha;
    }
    // Clear input
    const vencInp = document.getElementById('horas-venc-dia-' + idx);
    if (vencInp) vencInp.value = '';
  }
  d.horas_desde_revision = getVal('horas_desde-' + idx);
  d.horas_hasta_revision = getVal('horas_hasta-' + idx);
  const notaEl = document.getElementById('estatus_nota-' + idx);
  if (notaEl) d.estatus_nota = notaEl.value;
  d.fecha_motor   = state[idx].fecha_motor   || d.fecha_motor   || '';
  d.fecha_helices = state[idx].fecha_helices || d.fecha_helices || '';
  d.limite_motor = getVal('limite-motor-' + idx) || (isMultimotor(ac.reg)?'':d.limite_motor||'2000');
  d.limite_helice = getVal('limite-helices-' + idx) || (isMultimotor(ac.reg)?'':d.limite_helice||'2000');
  if (isMultimotor(fleet[idx].reg)) {
    d.fecha_helice1  = state[idx].fecha_helice1  || d.fecha_helice1  || '';
    d.fecha_helice2  = state[idx].fecha_helice2  || d.fecha_helice2  || '';
    d.helice1_limite = getVal('limite-helice1-' + idx) || '';
    d.helice2_limite = getVal('limite-helice2-' + idx) || '';
  }
  delete d.active_meter_log;
  collectEmergencyDates(idx,d);

  // Update progress bars
  const hp = pct(d.horas_totales, d.horas_limite);
  const pb_h = document.getElementById('pb-horas-' + idx);
  pb_h.style.width = (hp || 0) + '%';
  pb_h.className = 'progress-fill ' + fillCls(hp);
  document.getElementById('pct-horas-' + idx).textContent = hp !== null ? hp + '% del límite' : '—';

  const cp = pct(d.ciclos_totales, d.ciclos_limite);
  const pb_c = document.getElementById('pb-ciclos-' + idx);
  pb_c.style.width = (cp || 0) + '%';
  pb_c.className = 'progress-fill ' + fillCls(cp);
  document.getElementById('pct-ciclos-' + idx).textContent = cp !== null ? cp + '% del límite' : '—';

  // Update gauge
  const gc = gaugeColor(d.horas_desde_revision, d.horas_hasta_revision);
  const gw = document.getElementById('gauge-wrap-' + idx); if (gw) gw.innerHTML = buildGauge(d.horas_desde_revision, d.horas_hasta_revision, gc);
  const gaugeVal = document.getElementById('gauge-val-' + idx);
  if (gaugeVal) {
    gaugeVal.textContent = d.horas_desde_revision && d.horas_hasta_revision
      ? d.horas_desde_revision + ' / ' + d.horas_hasta_revision + ' HV' : '— / — HV';
    gaugeVal.style.color = gc;
  }

  // Update sidebar badge
  const badge = document.querySelector(`#sidebar-tabs .aircraft-tab[data-idx="${idx}"] .tab-badge`);
  if (badge) {
    badge.className = 'tab-badge ' + (d.status === 'operativo' ? 'badge-ok' : d.status === 'mantenimiento' ? 'badge-warn' : d.status === 'aog' ? 'badge-danger' : 'badge-empty');
  }

  const cleanData = structuredClone(d);

  const ok = await saveData(ac.reg, cleanData,options);
  if(ok) aircraftDirty.delete(idx);
  updateUndoButtons();
  updateSummary();

  const msg = document.getElementById('save-msg-' + idx);
  if (msg) {
    msg.textContent = ok ? '✓ Guardado' : '✗ Error al guardar';
    msg.style.color = ok ? 'var(--ok)' : 'var(--danger)';
    msg.style.opacity = '1';
    setTimeout(() => msg.style.opacity = '0', 2500);
  }
  return ok;
}

function updateSummary() {
  let ok=0, maint=0, aog=0;
  state.forEach(d => {
    if (d.status === 'operativo') ok++;
    else if (d.status === 'mantenimiento') maint++;
    else if (d.status === 'aog') aog++;
  });
  document.getElementById('sum-total').textContent = fleet.length;
  document.getElementById('sum-ok').textContent = ok || '—';
  document.getElementById('sum-maint').textContent = maint || '—';
  document.getElementById('sum-aog').textContent = aog || '—';
}

// Build everything
const sidebarEl = document.getElementById('sidebar-tabs');
const contentEl = document.getElementById('content-area');

// RESUMEN tab at top
const resumenTab = document.createElement('div');
resumenTab.className = 'aircraft-tab active';
resumenTab.innerHTML = '<div class="tab-reg" style="font-size:10px;color:var(--accent)">⚠️ PENDIENTES</div>';
resumenTab.addEventListener('click', () => {
  document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
  resumenTab.classList.add('active');
  document.getElementById('panel-resumen').classList.add('active');
  buildResumen();
});
sidebarEl.insertBefore(resumenTab, sidebarEl.firstChild);

// ESTADISTICAS tab below PENDIENTES
const statsTab = document.createElement('div');
statsTab.className = 'aircraft-tab';
statsTab.innerHTML = '<div class="tab-reg" style="font-size:10px;color:var(--accent)">📊 ESTADÍSTICAS</div>';
statsTab.addEventListener('click', () => {
  document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
  statsTab.classList.add('active');
  document.getElementById('panel-estadisticas').classList.add('active');
  buildEstadisticas();
});
sidebarEl.insertBefore(statsTab, resumenTab.nextSibling);

fleet.forEach((ac, idx) => {
  // Insert each category heading before its first aircraft.
  const category = ac.type==='rotor'?'HELICÓPTERO':isMultimotor(ac.reg)?'MULTIMOTOR':'MONOMOTOR';
  const prev = fleet[idx-1];
  const previousCategory = !prev?'':prev.type==='rotor'?'HELICÓPTERO':isMultimotor(prev.reg)?'MULTIMOTOR':'MONOMOTOR';
  if(category!==previousCategory){
    const hdr=document.createElement('div');
    hdr.className='sidebar-group-title';
    hdr.textContent=category;
    sidebarEl.appendChild(hdr);
  }
  const tab = document.createElement('div');
  tab.className = 'aircraft-tab' + (idx === 0 ? ' active' : '');
  tab.dataset.idx = idx;
  const d = state[idx];
  const badgeCls = d.status === 'operativo' ? 'badge-ok' : d.status === 'mantenimiento' ? 'badge-warn' : d.status === 'aog' ? 'badge-danger' : 'badge-empty';
  tab.innerHTML = `
    ${ac.img ? `<div style="width:100%;height:44px;margin-bottom:6px;overflow:hidden;position:relative">
      <img src="${ac.img}" style="width:100%;height:100%;object-fit:cover;object-position:center;filter:brightness(0.9) contrast(1.1)">
      <div style="position:absolute;inset:0;background:linear-gradient(to bottom,transparent 40%,var(--panel) 100%)"></div>
    </div>` : ''}
    <div class="tab-reg">${ac.reg}</div>
    <div class="tab-model">${ac.model}</div>
    <div class="tab-badge ${badgeCls}"></div>
  `;
  tab.addEventListener('click', () => {
    document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('panel-' + idx).classList.add('active');
    refreshAircraftLogbookViewports(idx);
  });
  sidebarEl.appendChild(tab);

  const panel = buildPanel(ac, d, idx);
  contentEl.appendChild(panel);
  renderMaintList(idx, d.mantenimiento);
  renderBitacora(idx, d.mantenimiento);
  renderSeguimiento(idx);
  renderBitacoraPedidos(idx);
  renderBitacoraHoras(idx, d.bitacora_horas);
  renderDocList(idx, d.documentos);
  renderVencimientoLog(idx);
  renderTACLogs(idx);
});

// Build Vigencia de pilotos panel
const pilotosPanel = document.createElement('div');
pilotosPanel.className = 'aircraft-panel';
pilotosPanel.id = 'panel-pilotos';
pilotosPanel.innerHTML = `
  <div class="aircraft-header">
    <div>
      <div class="aircraft-reg" >👨‍✈️ PILOTOS</div>
      <div class="aircraft-model-line">ADMINISTRATIVOS · LICENCIAS Y HABILITACIONES</div>
    </div>
  </div>
  <div class="divider-label">✈ Pilotos</div>
  <div class="card">
    <div class="card-title">👨‍✈️ Registro de Vigencias</div>
    <div style="overflow-x:auto">
    <div class="pilotos-table-header" style="display:grid;grid-template-columns:minmax(0,1.15fr) repeat(3,minmax(0,1.2fr)) repeat(2,minmax(0,1.45fr)) 18px;gap:6px;padding:8px 0;border-bottom:1px solid var(--dim);min-width:0;width:100%">
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">NOMBRE DEL PILOTO</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">INSTRUCTOR DE VUELO</span>
      <span style="font-size:9px;color:var(--muted)">INSTRUCTOR RPA</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">CERT. MÉDICO</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">VERIFICACIONES DE ESCUELA</span>
      <span style="font-family:'IBM Plex Mono',monospace;font-size:9px;color:var(--muted)">VERIFICACIONES DE CHÁRTER</span>
      <span></span>
    </div>
    <div id="pilotos-list"></div>
    </div>
    <button class="add-row-btn" onclick="addPilotoRow()">+ Agregar piloto</button>
  </div>
`;
const pilotTableStyle=document.createElement('style');pilotTableStyle.textContent=`
#pilotos-list .pilot-vigency-row>*{min-width:0;max-width:100%;box-sizing:border-box;font-size:11px;line-height:1.5;overflow-wrap:break-word}
#pilotos-list .maint-input{min-width:0;width:100%;box-sizing:border-box;font-size:11px!important}
#pilotos-list small{font-size:10px;font-weight:500;display:block;margin-bottom:4px}
#pilotos-list p{margin:5px 0;font-size:11px;line-height:1.5}
#pilotos-list .pilot-vigency-row>span{font-size:10px;white-space:normal}
#pilotos-list .pilot-vigency-row>button{justify-self:center}
#pilotos-list .pilot-vigency-row{column-gap:4px!important}
#panel-pilotos .pilotos-table-header{column-gap:4px!important}
#panel-pilotos .pilotos-table-header>span{min-width:0;font-size:8px!important;overflow-wrap:anywhere}
#pilotos-list .pilot-vigency-row .maint-input{font-size:10px!important;padding:4px;min-height:26px;border-radius:5px}
#pilotos-list .pilot-vigency-row .app-date-input{background-size:12px;background-position:right 3px center;padding-right:17px!important;font-variant-numeric:tabular-nums}
#pilotos-list .pilot-vigency-row small,#pilotos-list .pilot-vigency-row p{font-size:9px;line-height:1.35}
#pilotos-list .pilot-vigency-row b{font-size:10px}
#pilotos-list .pilot-vigency-row>span>span{font-size:9px!important;padding:2px!important;display:inline-block;max-width:100%;box-sizing:border-box}

#pilotos-list .pilot-date-pair{display:flex;gap:3px;align-items:center;min-width:0;max-width:100%}
#pilotos-list .pilot-date-pair .maint-input{flex:1 1 80px;width:80px;min-width:0;font-size:9px!important;padding:3px 2px;min-height:24px}
#pilotos-list .pilot-date-pair .app-date-input{background-image:none;padding-right:2px!important}
#pilotos-list .pilot-days-pill{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;border-radius:999px;padding:3px 5px;font-size:9px;font-weight:700;line-height:1.2;white-space:nowrap;box-shadow:0 0 4px #0002}
#pilotos-list .pilot-check-list{display:grid;gap:5px}
#pilotos-list .pilot-check-item{padding:4px 0;border-bottom:1px solid var(--border)}
#pilotos-list .pilot-vigency-card{padding:12px;border:1px solid var(--border);border-radius:10px;margin-bottom:12px}
#pilotos-list .pilot-vigency-card section{margin-top:10px}
#pilotos-list .pilot-vigency-card .pilot-date-pair{max-width:230px}
@media(max-width:1100px){#panel-pilotos .pilotos-table-header{display:none!important}}
`;document.head.appendChild(pilotTableStyle);
contentEl.appendChild(pilotosPanel);

const pilotosData = [];
function pilotExpiryBadge(date){const a=PilotValidity.alerts({instructorExpiry:date})[0];if(!a)return '';return '<span class="pilot-days-pill" style="background:'+({danger:'#ef3333',orange:'#ff9900',warn:'#ffc600',ok:'#07883e'})[a.level]+';color:'+(a.level==='danger'||a.level==='ok'?'white':'#111')+'" title="'+(a.expired?'Vencido':a.days+' días restantes')+'">'+a.days+'d</span>';}
function sortedPilotEntries(rows=pilotosData){return rows.map((p,i)=>({p,i})).sort((a,b)=>{const x=String(a.p.nombre||'').trim(),y=String(b.p.nombre||'').trim();return (!x)-(!y)||x.localeCompare(y,'es',{sensitivity:'base',numeric:true})||a.i-b.i;});}
function renderPilotos(){
 const container=document.getElementById('pilotos-list');container.innerHTML='';const mobile=window.innerWidth<=1100;
 sortedPilotEntries().forEach(({p,i})=>{
  const dateCell=(date,code)=>'<div class="pilot-date-pair"><input type="date" data-preserve-empty class="maint-input" value="'+escapeRecord(date==='na'?'':date||'')+'" onchange="'+code+';renderPilotos();savePilotos()">'+pilotExpiryBadge(date)+'</div>';
  const direct=(key)=>dateCell(p[key], 'pilotosData['+i+'].'+key+'='+(key==='medico'?'PilotValidity.monthEnd(this.value.slice(0,7))':'this.value'));
  const verificationColumn=service=>'<div class="pilot-check-list">'+(p.verificaciones||[]).map((v,vi)=>({v,vi})).filter(({v})=>v.service===service||v.service==='both').map(({v,vi})=>'<div class="pilot-check-item"><b>'+escapeRecord(v.nombre||'Sin aeronave')+'</b><small>'+escapeRecord(v.modelo||'')+'</small>'+dateCell(v.fecha,'pilotosData['+i+'].verificaciones['+vi+'].fecha=this.value')+'</div>').join('')+'</div>';
  const legacy=p.charter?'<div class="pilot-check-item"><small>Chárter · registro anterior</small>'+direct('charter')+'</div>':'';
  const unclassified=(p.verificaciones||[]).filter(v=>!['instruction','charter','both'].includes(v.service));
  const pending=unclassified.length?'<div class="pilot-check-item"><small>Pendientes de clasificar en el expediente</small>'+unclassified.map(v=>'<div><b>'+escapeRecord(v.nombre||'')+'</b><div class="pilot-date-pair"><span>'+escapeRecord(fechaVista(v.fecha||''))+'</span>'+pilotExpiryBadge(v.fecha)+'</div></div>').join('')+'</div>':'';
  const name='<input type="text" class="maint-input" placeholder="Nombre del piloto" value="'+escapeRecord(p.nombre||'')+'" onchange="pilotosData['+i+'].nombre=this.value;savePilotos()">';
  const remove='<button onclick="eliminarPiloto('+i+')" style="background:transparent;border:none;color:var(--danger);cursor:pointer;padding:0">✕</button>';
  const row=document.createElement('div');
  const sections=[['Instructor de vuelo',direct('instructorExpiry')],['Instructor de RPA',direct('rpaInstructorExpiry')],['Certificado médico',direct('medico')],['Verificaciones de escuela',verificationColumn('instruction')],['Verificaciones de chárter',verificationColumn('charter')+legacy+pending]];
  if(mobile){row.className='pilot-vigency-card';row.innerHTML='<div class="school-row">'+name+remove+'</div>'+sections.map(([label,html])=>'<section><small>'+label+'</small>'+html+'</section>').join('');}
  else{row.className='pilot-vigency-row';row.style='display:grid;grid-template-columns:minmax(0,1.15fr) repeat(3,minmax(0,1.2fr)) repeat(2,minmax(0,1.45fr)) 18px;gap:4px;align-items:start;padding:8px 0;border-bottom:1px solid var(--border);min-width:0;width:100%';row.innerHTML=name+sections.map(([label,html],j)=>'<div class="'+(j===3?'pilot-school-verifications':j===4?'pilot-charter-verifications':'')+'">'+html+'</div>').join('')+remove;}
  container.appendChild(row);
 });
}
function addPilotoRow() {
  pilotosData.push({ nombre: '', licencia: '', medico: '', charter: '', escuela: '', verificaciones: [] });
  renderPilotos();
}
// localStorage savePilotos removed - using Firebase only
renderPilotos();

// Build Escuela panel
const escuelaPanel = document.createElement('div');
escuelaPanel.className = 'aircraft-panel';
escuelaPanel.id = 'panel-escuela';
escuelaPanel.innerHTML = `
  <div class="aircraft-header">
    <div>
      <div class="aircraft-reg">🎓 ESCUELA</div>
      <div class="aircraft-model-line">ADMINISTRATIVOS · HP FLIGHT SCHOOL</div>
    </div>
  </div>
  <div class="divider-label">📚 Escuela</div>
  <div class="card">
    <div class="card-title">Próximamente...</div>
  </div>
`;
contentEl.appendChild(escuelaPanel);

// Build Empresa panel
const empresaPanel = document.createElement('div');
empresaPanel.className = 'aircraft-panel';
empresaPanel.id = 'panel-empresa';
empresaPanel.innerHTML = `
  <div class="aircraft-header">
    <div>
      <div class="aircraft-reg">🚁 HP CHARTER</div>
      <div class="aircraft-model-line">ADMINISTRATIVOS · DOCUMENTOS EMPRESA</div>
    </div>
  </div>
  <div class="divider-label">🏢 Empresa</div>
  <div class="card">
    <div class="card-title">Próximamente...</div>
  </div>
`;
contentEl.appendChild(empresaPanel);

// Build Resumen panel
const resumenPanel = document.createElement('div');
resumenPanel.className = 'aircraft-panel active';
resumenPanel.id = 'panel-resumen';
resumenPanel.innerHTML = `
  <div style="margin-bottom:20px">
    <div class="aircraft-reg">PENDIENTES</div>
    <div class="aircraft-model-line">TAREAS PENDIENTES · ALERTAS ACTIVAS</div>
  </div>
  <div id="resumen-content"><div style="font-family:'IBM Plex Mono',monospace;font-size:11px;color:var(--muted);padding:20px 0">Cargando...</div></div>
`;
contentEl.insertBefore(resumenPanel, contentEl.firstChild);

// Build Estadisticas panel
const statsPanel = document.createElement('div');
statsPanel.className = 'aircraft-panel';
statsPanel.id = 'panel-estadisticas';
statsPanel.innerHTML = `
  <div style="margin-bottom:20px">
    <div class="aircraft-reg">ESTADÍSTICAS</div>
    <div class="aircraft-model-line">HORAS VOLADAS POR MES · POR MATRÍCULA</div>
  </div>
  <div class="card" style="margin-bottom:18px;padding:18px">
    <div class="card-title" style="margin-bottom:10px" id="stats-year-title">🏆 Horas Voladas por Aeronave — Año</div>
    <div id="stats-ranking-chart-wrap"><canvas id="stats-chart-ranking"></canvas></div>
  </div>
  <div class="card" style="margin-bottom:18px;padding:18px">
    <div style="height:340px"><canvas id="stats-chart"></canvas></div>
  </div>
  <div class="card" style="margin-bottom:18px;padding:18px">
    <div class="card-title" style="margin-bottom:10px">📈 Total de Horas Voladas — Flota Completa</div>
    <div style="height:260px"><canvas id="stats-chart-total"></canvas></div>
  </div>
  <section class="card" id="stats-fuel-report" style="margin-bottom:18px;padding:18px"></section>
  <section class="card" id="registro-transport-report" style="margin-bottom:18px;padding:18px"></section>
`;
contentEl.insertBefore(statsPanel, resumenPanel.nextSibling);

function calculateFuelStatistics(entries,aircrafts){
 const normalize=value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase();
 const visibleAircrafts=(aircrafts||[]).filter(aircraft=>!['RPA','SIMULADOR'].includes(normalize(aircraft.reg)));
 const rows=new Map(visibleAircrafts.map(aircraft=>[normalize(aircraft.reg),{reg:aircraft.reg,gallons100:0,flightHours100:0,refuels:0,noRefuel:0,unreported:0}]));
 for(const entry of entries||[]){
  if(entry?.voidedAt||entry?.deletedAt||entry?.bookStatus&&entry.bookStatus!=='flown'||['RPA','SIMULADOR'].includes(normalize(entry?.aircraft)))continue;
  const key=normalize(entry?.aircraft);if(!key)continue;
  let row=rows.get(key);if(!row){row={reg:String(entry.aircraft),gallons100:0,flightHours100:0,refuels:0,noRefuel:0,unreported:0};rows.set(key,row);}
  const hours=Number(entry?.hours100);if(Number.isSafeInteger(hours)&&hours>0)row.flightHours100+=hours;
  const gallons=Number(entry?.fuelGallons100);
  if(entry?.fuelStatus==='refueled'&&Number.isSafeInteger(gallons)&&gallons>0){row.gallons100+=gallons;row.refuels++;}
  else if(entry?.fuelStatus==='no-refuel')row.noRefuel++;
  else row.unreported++;
 }
 const number=value=>new Intl.NumberFormat('es-PA',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value);
 const ordered=[...rows.values()].sort((a,b)=>{const ai=visibleAircrafts.findIndex(ac=>normalize(ac.reg)===normalize(a.reg)),bi=visibleAircrafts.findIndex(ac=>normalize(ac.reg)===normalize(b.reg));return (ai<0?Number.MAX_SAFE_INTEGER:ai)-(bi<0?Number.MAX_SAFE_INTEGER:bi)||a.reg.localeCompare(b.reg,undefined,{numeric:true});});
 const total=ordered.reduce((sum,row)=>({gallons100:sum.gallons100+row.gallons100,flightHours100:sum.flightHours100+row.flightHours100,refuels:sum.refuels+row.refuels,noRefuel:sum.noRefuel+row.noRefuel,unreported:sum.unreported+row.unreported}),{gallons100:0,flightHours100:0,refuels:0,noRefuel:0,unreported:0});
 return {ordered,total,number};
}
function renderFuelStatistics(){
 const target=document.getElementById('stats-fuel-report');if(!target)return;
 const {ordered,total,number}=calculateFuelStatistics(previewData?.school?.registry?.entries||[],fleet);
 target.innerHTML='<h3>Combustible por aeronave</h3><p class="school-muted">Promedio = todos los galones agregados ÷ todas las horas de vuelo registradas. Incluye las horas de bitácoras marcadas “No se gaseó” y las históricas sin dato de combustible; ambas siguen consumiendo combustible cargado antes. Este promedio no es una lectura directa del motor.</p><div style="overflow-x:auto"><table class="aac-table"><thead><tr>'+['Aeronave','Gaseos registrados','Galones agregados','Horas de vuelo contadas','Promedio (gal/h)','No se gaseó','Sin dato de gaseo'].map(label=>'<th>'+label+'</th>').join('')+'</tr></thead><tbody>'+ordered.map(row=>'<tr><td>'+row.reg+'</td><td>'+row.refuels+'</td><td>'+number(row.gallons100/100)+'</td><td>'+(row.flightHours100/100).toFixed(1)+'</td><td>'+(row.flightHours100?number(row.gallons100/row.flightHours100):'—')+'</td><td>'+row.noRefuel+'</td><td>'+row.unreported+'</td></tr>').join('')+'</tbody><tfoot><tr><th>Total</th><td>'+total.refuels+'</td><td>'+number(total.gallons100/100)+'</td><td>'+(total.flightHours100/100).toFixed(1)+'</td><td>'+(total.flightHours100?number(total.gallons100/total.flightHours100):'—')+'</td><td>'+total.noRefuel+'</td><td>'+total.unreported+'</td></tr></tfoot></table></div>';
}

function buildEstadisticas() {
  renderFuelStatistics();
  window.Registro?.renderReport();

  // Parse "MM/DD/YYYY" (es-PA locale format used by getFechaPanama) -> {year, month, monthKey "YYYY-MM"}
  function parseFecha(fecha) {
    if (!fecha) return null;
    const parts = fecha.split('/');
    if (parts.length !== 3) return null;
    const [dd, mm, yyyy] = parts;
    if (!dd || !mm || !yyyy) return null;
    const monthNum = parseInt(mm, 10);
    if (isNaN(monthNum) || monthNum < 1 || monthNum > 12) return null;
    const mmPadded = mm.padStart(2, '0');
    return { year: yyyy, month: mmPadded, key: `${yyyy}-${mmPadded}` };
  }

  // Aggregate hours by aircraft + month
  const monthSet = new Set(); // all month keys seen, across fleet
  const dataByAc = []; // { reg, model, monthly: {key: hours}, total }

  state.forEach((d, idx) => {
    const monthly = {};
    let total = 0;
    (d.bitacora_horas || []).forEach(r => {
      const f = parseFecha(r.fecha);
      const hv = parseFloat(r.hv || 0);
      if (!f || isNaN(hv)) return;
      monthly[f.key] = (monthly[f.key] || 0) + hv;
      total += hv;
      monthSet.add(f.key);
    });
    dataByAc.push({ reg: fleet[idx].reg, model: fleet[idx].model, monthly, total });
  });

  if (monthSet.size === 0) return;

  // Sort months chronologically
  const months = Array.from(monthSet).sort();
  const MESES = ['','Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  function monthLabel(key) {
    const [y, m] = key.split('-');
    return `${MESES[parseInt(m,10)]} ${y}`;
  }

  // ===== Horizontal ranking chart: total hours per aircraft for the most recent year =====
  const years = Array.from(new Set(months.map(m => m.split('-')[0]))).sort();
  const currentYear = years[years.length - 1];
  const ranking = dataByAc.map(ac => {
    let yearTotal = 0;
    Object.entries(ac.monthly).forEach(([key, hrs]) => {
      if (key.split('-')[0] === currentYear) yearTotal += hrs;
    });
    return { reg: ac.reg, model: ac.model, total: yearTotal };
  }).filter(a => a.total > 0).sort((a,b) => b.total - a.total);

  const titleEl = document.getElementById('stats-year-title');
  if (titleEl) titleEl.textContent = `🏆 Horas Voladas por Aeronave — ${currentYear}`;

  const rankingWrap = document.getElementById('stats-ranking-chart-wrap');
  const rankingCanvas = document.getElementById('stats-chart-ranking');
  if (rankingCanvas) {
    if (rankingWrap) rankingWrap.style.height = Math.max(180, ranking.length * 38) + 'px';
    if (window._statsChartRanking) { window._statsChartRanking.destroy(); }
    window._statsChartRanking = new Chart(rankingCanvas, {
      type: 'bar',
      data: {
        labels: ranking.map(a => a.reg),
        datasets: [{
          label: 'Horas voladas (HV)',
          data: ranking.map(a => +a.total.toFixed(2)),
          backgroundColor: ranking.map((_, i) => i === 0 ? '#0059b3' : '#7ea6d4'),
          borderRadius: 4
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { beginAtZero: true, title: { display: true, text: 'Horas (HV)', color: '#09142a' }, ticks: { font: { family: "'IBM Plex Mono', monospace", size: 10 }, color: '#4d6880' }, grid: { color: 'rgba(9,20,42,0.08)' } },
          y: { ticks: { font: { family: "'Orbitron', sans-serif", size: 11 }, color: '#09142a' }, grid: { display: false } }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (item) => item.parsed.x.toFixed(2) + ' HV'
            }
          }
        }
      }
    });
  }

  // ===== Bar chart: hours per month, grouped by aircraft =====
  const PALETTE = ['#0059b3','#c47000','#006638','#b80f1e','#6a3fb5','#0aa3a3','#a0522d','#3d5a80','#8a8a00','#9b1d6b','#2e8b57','#5a5a5a'];
  const chartCanvas = document.getElementById('stats-chart');
  if (chartCanvas) {
    if (window._statsChart) { window._statsChart.destroy(); }
    window._statsChart = new Chart(chartCanvas, {
      type: 'bar',
      plugins: [{
        id: 'aircraftRegistrationLabels',
        afterDatasetsDraw(chart) {
          const { ctx } = chart;
          chart.data.datasets.forEach((dataset, datasetIndex) => {
            if (!chart.isDatasetVisible(datasetIndex)) return;
            chart.getDatasetMeta(datasetIndex).data.forEach((bar, index) => {
              if (!(Number(dataset.data[index]) > 0)) return;
              const { x, y, base, width } = bar.getProps(['x', 'y', 'base', 'width'], false);
              if (![x, y, base, width].every(Number.isFinite) || width <= 0) return;
              const label = dataset.label;
              ctx.save();
              ctx.font = 'bold ' + Math.min(10, Math.max(7, width - 2)) + 'px "IBM Plex Mono", monospace';
              const fitsInside = Math.abs(base - y) >= ctx.measureText(label).width + 10;
              ctx.translate(x, base - 5);
              ctx.rotate(-Math.PI / 2);
              ctx.textAlign = 'left';
              ctx.textBaseline = 'middle';
              ctx.fillStyle = fitsInside ? '#ffffff' : '#09142a';
              if (!fitsInside) {
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                ctx.lineJoin = 'round';
                ctx.strokeText(label, 0, 0);
              }
              ctx.fillText(label, 0, 0);
              ctx.restore();
            });
          });
        }
      }],
      data: {
        labels: months.map(monthLabel),
        datasets: dataByAc.map((ac, i) => ({
          label: ac.reg,
          data: months.map(m => ac.monthly[m] ? +ac.monthly[m].toFixed(2) : 0),
          backgroundColor: PALETTE[i % PALETTE.length]
        }))
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { font: { family: "'IBM Plex Mono', monospace", size: 10 }, color: '#4d6880' }, grid: { display: false } },
          y: { beginAtZero: true, title: { display: true, text: 'Horas (HV)', color: '#09142a' }, ticks: { font: { family: "'IBM Plex Mono', monospace", size: 10 }, color: '#4d6880' }, grid: { color: 'rgba(9,20,42,0.08)' } }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              footer: (items) => {
                const total = items.reduce((s, it) => s + it.parsed.y, 0);
                return 'Total mes: ' + total.toFixed(2) + ' HV';
              }
            }
          }
        }
      }
    });
  }

  // ===== Line chart: total fleet hours per month =====
  const totalsByMonth = months.map(m => {
    let t = 0;
    dataByAc.forEach(ac => { t += (ac.monthly[m] || 0); });
    return +t.toFixed(2);
  });
  const totalCanvas = document.getElementById('stats-chart-total');
  if (totalCanvas) {
    if (window._statsChartTotal) { window._statsChartTotal.destroy(); }
    window._statsChartTotal = new Chart(totalCanvas, {
      type: 'line',
      data: {
        labels: months.map(monthLabel),
        datasets: [{
          label: 'Total Flota (HV)',
          data: totalsByMonth,
          borderColor: '#0059b3',
          backgroundColor: 'rgba(0,89,179,0.12)',
          fill: true,
          tension: 0.25,
          pointBackgroundColor: '#0059b3',
          pointRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { ticks: { font: { family: "'IBM Plex Mono', monospace", size: 10 }, color: '#4d6880' }, grid: { display: false } },
          y: { beginAtZero: true, title: { display: true, text: 'Horas (HV)', color: '#09142a' }, ticks: { font: { family: "'IBM Plex Mono', monospace", size: 10 }, color: '#4d6880' }, grid: { color: 'rgba(9,20,42,0.08)' } }
        },
        plugins: {
          legend: { display: false }
        }
      }
    });
  }


}

function buildResumen() {
  const DAYS_WARN = 30;
  const container = document.getElementById('resumen-content');
  let sections = {};

  // Helper to add alert
  function addAlert(category, reg, item, detail, type, dueDays=null) {
    if (!sections[category]) sections[category] = [];
    sections[category].push({ reg, item, detail, type, dueDays });
  }

  // Check each aircraft
  state.forEach((d, idx) => {
    const reg = fleet[idx].reg;

    // Documents & Certificaciones
    if (d.documentos) {
      d.documentos.forEach(doc => {
        if (!doc.nombre || !doc.vence) return;
        const days = daysUntil(doc.vence);
        if (days !== null && days <= DAYS_WARN) {
          addAlert('📋 Documentos y certificaciones', reg, doc.nombre, days < 0 ? 'VENCIDO' : `Vence en ${days} días`, dateAlertLevel(days),days);
        }
      });
    }

    // Equipos de emergencia
    const emergs = emergencyAlerts(d);
    emergs.forEach(([name,fecha]) => {
      if (!fecha) return;
      const days=daysUntil(fecha);
      if(days!==null&&days<=DAYS_WARN)addAlert('🚨 Equipos de Emergencia',reg,name,days<0?'VENCIDO':`Vence en ${days} días`,dateAlertLevel(days),days);
    });

    for(const c of aircraftHourAlerts(reg,d)){
      addAlert('⚙️ Vencimientos en Horas',reg,c.label,vencBarLabel(c.total,c.limite),c.level);
    }

    for(const c of aircraftHourConfigurationAlerts(reg,d)){
      addAlert('ℹ️ Configuración de mantenimiento',reg,c.label,'Límite pendiente de configurar','info');
    }

    // Include every applicable inspection warning, including the yellow threshold.
    for(const limit of [50,100]){
      if(limit===50&&Number(d.proxima_inspeccion||50)===100)continue;
      const hours=Number(d['horas_acum_'+limit]||(limit===50?d.horas_totales:d.horas_limite)||0);
      if(hours>=limit-10){
        addAlert('✈ Inspecciones',reg,'Insp. '+limit+' hrs',
          hours>=limit?'Límite alcanzado ('+hours.toFixed(2)+' HV)':'Quedan '+(limit-hours).toFixed(2)+' HV',
          hours>=limit?'danger':'warn');
      }
    }
  });

  // Check piezas pedidas (seguimiento)
  state.forEach((d, idx) => {
    const reg = fleet[idx].reg;
    (d.mantenimiento || []).forEach(m => {
      if (!m.nombre || m.resuelto) return;
      (m.piezas || []).forEach(p => {
        if (p.estado === 'pedida' && p.nombre) {
          const dias = p.fecha_pedido ? diasTranscurridos(p.fecha_pedido) : null;
          const detail = dias !== null ? `${dias} días en tránsito${p.proveedor ? ' · ' + p.proveedor : ''}` : `Pendiente${p.proveedor ? ' · ' + p.proveedor : ''}`;
          addAlert('📦 Seguimiento de Pedidos', reg, p.nombre, detail, 'warn');
        }
      });
    });
  });

  pilotosData.forEach(p=>PilotValidity.alerts(p).filter(a=>a.level!=='ok').forEach(a=>addAlert('👨‍✈️ Vigencia de pilotos',p.nombre,a.label,a.expired?'VENCIDO':`Vence en ${a.days} días`,a.level,a.days)));

  for(const certificate of window.HPSchoolCertificates?.alerts(previewData.school?.charter?.certificates,undefined,window.HPCompany?.value(previewData.school))||[])addAlert('🚁 Certificados de HP CHARTER','HP CHARTER',certificate.name,certificate.label,certificate.level,certificate.days);
  for(const certificate of window.HPSchoolCertificates?.alerts(previewData.school?.certificates,undefined,previewData.school?.information)||[])addAlert('🎓 Certificados de escuela','HP FLIGHT SCHOOL',certificate.name,certificate.label,certificate.level,certificate.days);

  // Render - grouped by aircraft registration
  if (Object.keys(sections).length === 0) {
    container.innerHTML = `<div style="text-align:center;padding:40px 0;font-family:'IBM Plex Mono',monospace;font-size:12px;color:var(--ok)">Sin tareas registradas. Los datos faltantes requieren revisión.</div>`;
    return;
  }

  const byReg={};
  Object.entries(sections).forEach(([cat,items])=>items.forEach(item=>{
    const key=cat.toLocaleLowerCase('es').includes('pilotos')?'👨‍✈️ VIGENCIA DE PILOTOS':item.reg;
    (byReg[key]||=[]).push({...item,cat});
  }));
  const regOrder=fleet.map(ac=>ac.reg);
  Object.values(byReg).forEach(items=>items.sort(comparePendingAlerts));
  const sortedRegs=Object.keys(byReg).sort((a,b)=>{
    const priority=comparePendingAlerts(byReg[a][0],byReg[b][0]);
    if(priority)return priority;
    const ia=regOrder.indexOf(a),ib=regOrder.indexOf(b);
    return (ia<0?Infinity:ia)-(ib<0?Infinity:ib)||a.localeCompare(b);
  });
  const allItems=Object.values(byReg).flat();
  const urgent=allItems.filter(item=>item.type==='danger').length;
  const configuration=allItems.filter(item=>item.type==='info').length;
  let html=`<div class="pending-overview"><div><strong>${allItems.length}</strong><span>Alertas totales</span></div><div class="pending-urgent"><strong>${urgent}</strong><span>Prioridad alta</span></div><div class="pending-upcoming"><strong>${allItems.length-urgent-configuration}</strong><span>Avisos próximos</span></div>${configuration?`<div class="pending-configuration"><strong>${configuration}</strong><span>Configuración pendiente</span></div>`:''}</div><div class="pendientes-grid">`;
  sortedRegs.forEach(reg=>{
    const items=byReg[reg],total=items.length,isPilotoGroup=reg.includes('VIGENCIA'),isSchoolGroup=reg==='HP FLIGHT SCHOOL';
    const regLabel=isPilotoGroup
      ? `<span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:var(--accent2)">${escapeRecord(reg)}</span>`
      : `<span style="font-family:'Orbitron',sans-serif;font-size:11px;color:var(--accent)">${escapeRecord(reg)}</span>`;
    html+=`<div class="pending-uniform-card" data-alert-kind="${isPilotoGroup?'pilots':isSchoolGroup?'school':reg==='HP CHARTER'?'charter':'aircraft'}"><div class="divider-label pending-card-heading">${regLabel}<span style="font-family:'IBM Plex Mono',monospace;font-size:8px;background:rgba(204,17,34,0.1);color:var(--danger);padding:2px 6px;border-radius:8px">${total} pendiente${total>1?'s':''}</span></div><div class="card pending-card-scroll" tabindex="0" role="region" aria-label="Alertas de ${escapeRecord(reg)}">`;
    items.forEach(item=>{
      const color=item.type==='info'?'var(--accent)':item.type==='danger'?'var(--danger)':item.type==='orange'?'var(--orange)':'var(--warn)';
      const bg=item.type==='info'?'rgba(0,89,179,.08)':item.type==='danger'?'rgba(255,0,40,.13)':item.type==='orange'?'#ffb268':'var(--signal-yellow)';
      const rowLabel=isPilotoGroup
        ? `<div style="font-family:'IBM Plex Sans',sans-serif;font-size:11px;font-weight:700;color:var(--text)">${escapeRecord(item.reg)}</div><div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted);margin-top:2px">${escapeRecord(item.item)}</div>`
        : `<div style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">${escapeRecord(item.cat)}</div><div style="font-family:'IBM Plex Sans',sans-serif;font-size:11px;font-weight:700;color:var(--text);margin-top:2px">${escapeRecord(item.item)}</div>`;
      html+=`<div class="alert-row" data-alert-level="${item.type}" style="background:${bg}"><div>${rowLabel}</div><span style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:${color};font-weight:700;white-space:nowrap">${escapeRecord(item.detail)}</span></div>`;
    });
    html+='</div></div>';
  });
  html+='</div>';
  container.innerHTML = html;
}

// Resolver horas — pone en 0 y guarda
function resolverHoras(reg, item) {
  const idx = fleet.findIndex(a => a.reg === reg);
  if (idx === -1) return;
  const d = state[idx];
  if(item.includes('50 hrs')||item.includes('100 hrs')){openRecordEditor('inspection',idx,-1,item.includes('100 hrs')?100:50);return;}

  if (item === 'Motor' || item === 'Motor 1') {
    d.ciclos_totales = '0';
    const el = document.getElementById('ciclos_totales-'+idx);
    if(el) { el.value='0'; updateVencBar('motor',idx,'0',parseFloat(d.limite_motor||2000)); updateHorasWarning(el,parseFloat(d.limite_motor||2000)); }
  }
  else if (item === 'Hélices' || item === 'Motor 2') {
    d.ciclos_limite = '0';
    const el = document.getElementById('ciclos_limite-'+idx);
    if(el) { el.value='0'; updateVencBar('helices',idx,'0',parseFloat(d.limite_helice||2000)); updateHorasWarning(el,parseFloat(d.limite_helice||2000)); }
  }
  else if (item === 'Hélice 1' || item === 'Hélice 2') {
    const tipo = item === 'Hélice 1' ? 'helice1' : 'helice2';
    const map = VENC_FIELD_MAP[tipo];
    d[map.dataField] = '0';
    const el = document.getElementById(map.hiddenId + idx);
    if (el) el.value = '0';
    const am = document.getElementById(map.acumId + idx);
    if (am) am.textContent = '0.0';
    const manInp = document.getElementById(tipo + '-manual-' + idx);
    if (manInp) manInp.value = '0.0';
    updateVencBar(tipo, idx, '0', parseFloat(d[map.limiteField]||2000));
  }
  else if (item.includes('50 hrs')) {
    // Resetear acum_50 a 0 y fijar acum_100 exactamente en 50
    d.horas_acum_50 = '0';
    d.horas_totales = '0';
    d.horas_acum_100 = '50';
    d.horas_limite = '50';
    const a50 = document.getElementById('acum50-'+idx);
    const pb50 = document.getElementById('pb-50-'+idx);
    const a100 = document.getElementById('acum100-'+idx);
    const pb100 = document.getElementById('pb-100-'+idx);
    if(a50) a50.textContent = '0.0 HV';
    if(pb50) { pb50.style.width='0%'; pb50.className='progress-fill fill-ok'; }
    if(a100) a100.textContent = '50.0 HV';
    if(pb100) { pb100.style.width='50%'; pb100.className='progress-fill fill-ok'; }
  }
  else if (item.includes('100 hrs')) {
    // Resetear todo — nuevo ciclo completo
    d.horas_acum_50 = '0';
    d.horas_totales = '0';
    d.horas_acum_100 = '0';
    d.horas_limite = '0';
    const a50 = document.getElementById('acum50-'+idx);
    const pb50 = document.getElementById('pb-50-'+idx);
    const a100 = document.getElementById('acum100-'+idx);
    const pb100 = document.getElementById('pb-100-'+idx);
    if(a50) a50.textContent = '0.0 HV';
    if(pb50) { pb50.style.width='0%'; pb50.className='progress-fill fill-ok'; }
    if(a100) a100.textContent = '0.0 HV';
    if(pb100) { pb100.style.width='0%'; pb100.className='progress-fill fill-ok'; }
  }

  d.estatus_label = ''; // Preserve the manually selected status.
  const sel2 = document.getElementById('status-' + idx);
  if (sel2) sel2.value = d.status || '';
  updateEstatusBadge(idx, d.status, '');
  savePanel(idx);
  setTimeout(() => buildResumen(), 500);
}

// Resolver doc — actualiza fecha y guarda
function resolverDoc(reg, item, cat, newDate) {
  if (!newDate) { alert('Por favor, ingresa la nueva fecha de vencimiento.'); return; }
  const idx = fleet.findIndex(a => a.reg === reg);

  if (idx !== -1) {
    const d = state[idx];
    // Match document name
    if (cat.includes('Emergencia')) {
      if (item.includes('Salvavidas')) d.emerg_salvavidas = newDate;
      else if (item.includes('Extintor')) d.emerg_extintor = newDate;
      else if (item.includes('Flares')) d.emerg_flares = newDate;
      else if (item.includes('Botiquín')) d.emerg_botiquin = newDate;
      // Update field in panel
      const emerMap = {'Salvavidas':'salvavidas','Extintor':'extintor','Flares':'flares','Botiquín':'botiquin'};
      Object.entries(emerMap).forEach(([k,v]) => {
        if(item.includes(k)) { const el=document.getElementById('emerg-'+v+'-'+idx); if(el) el.value=newDate; }
      });
    } else {
      // Update in documentos array
      d.documentos.forEach(doc => {
        if (doc.nombre && doc.nombre.toLowerCase().includes(item.toLowerCase())) {
          doc.vence = newDate;
        }
      });
      renderDocList(idx, d.documentos);
    }
    savePanel(idx);
  } else {
    // Piloto
    pilotosData.forEach(p => {
      if (p.nombre === reg) {
        if (item === 'Licencia') p.licencia = newDate;
        if (item === 'Cert. Médico') p.medico = newDate;
        if (item === 'Verif. Escuela') p.escuela = newDate;
        if (item.startsWith('Verif. ') && item !== 'Verif. Escuela') {
          const nombreVerif = item.slice('Verif. '.length);
          (p.verificaciones || []).forEach(v => {
            if (v.nombre === nombreVerif) v.fecha = newDate;
          });
        }
        if (item === 'Verificación adicional') {
          (p.verificaciones || []).forEach(v => {
            if (!v.nombre) v.fecha = newDate;
          });
        }
      }
    });
    savePilotos();
    renderPilotos();
  }
  setTimeout(() => buildResumen(), 500);
}

buildResumen();

updateSummary();

// Rebuild resumen after Firebase loads (delayed)
setTimeout(() => { buildResumen(); updateSummary(); }, 3000);

// Add ADMINISTRATIVOS at bottom of sidebar
const adminHdr = document.createElement('div');
adminHdr.className = 'sidebar-group-title';
adminHdr.textContent = 'ADMINISTRATIVOS';
sidebarEl.appendChild(adminHdr);

// Vigencia de pilotos tab
const pilotosTab = document.createElement('div');
pilotosTab.className = 'aircraft-tab';
pilotosTab.innerHTML = '<div class="tab-reg" style="font-size:10px">👨‍✈️ PILOTOS</div>';
pilotosTab.addEventListener('click', () => {
  document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
  pilotosTab.classList.add('active');
  document.getElementById('panel-pilotos').classList.add('active');
});
sidebarEl.appendChild(pilotosTab);

// Escuela tab
const escuelaTab = document.createElement('div');
escuelaTab.className = 'aircraft-tab';
escuelaTab.innerHTML = '<div class="tab-reg" style="font-size:10px">🎓 ESCUELA</div>';
escuelaTab.addEventListener('click', () => {
  document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
  escuelaTab.classList.add('active');
  document.getElementById('panel-escuela').classList.add('active');
});
sidebarEl.appendChild(escuelaTab);

// Empresa tab
const empresaTab = document.createElement('div');
empresaTab.className = 'aircraft-tab';
empresaTab.innerHTML = '<div class="tab-reg" style="font-size:10px">🚁 HP CHÁRTER</div>';
empresaTab.addEventListener('click', () => {
  document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
  empresaTab.classList.add('active');
  document.getElementById('panel-empresa').classList.add('active');
});
sidebarEl.appendChild(empresaTab);

// Itinerarios tab
const itinerariosTab = document.createElement('div');
itinerariosTab.className = 'aircraft-tab';
itinerariosTab.innerHTML = '<div class="tab-reg" style="font-size:10px">🗓️ ITINERARIOS</div>';
itinerariosTab.addEventListener('click', () => {
  document.querySelectorAll('.aircraft-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p => p.classList.remove('active'));
  itinerariosTab.classList.add('active');
  document.getElementById('panel-itinerarios').classList.add('active');
  renderCalendar();
});
sidebarEl.appendChild(itinerariosTab);

// ===== ITINERARIOS PANEL =====
const itinerariosPanel = document.createElement('div');
itinerariosPanel.className = 'aircraft-panel';
itinerariosPanel.id = 'panel-itinerarios';
itinerariosPanel.innerHTML = `
  <div class="aircraft-header">
    <div>
      <div class="aircraft-reg" style="font-size:20px">🗓️ ITINERARIO</div>
      <div class="aircraft-model-line">PROGRAMACIÓN DE VUELOS</div>
    </div>
  </div>

  <div class="section-grid-2">
    <div class="card">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
        <button onclick="changeMonth(-1)" style="background:transparent;border:1px solid var(--border);border-radius:8px;color:var(--text);cursor:pointer;padding:4px 12px;font-size:16px;-webkit-tap-highlight-color:transparent">‹</button>
        <span id="cal-month-label" style="font-family:'IBM Plex Mono',monospace;font-size:12px;font-weight:700;color:var(--text)"></span>
        <button onclick="changeMonth(1)" style="background:transparent;border:1px solid var(--border);border-radius:8px;color:var(--text);cursor:pointer;padding:4px 12px;font-size:16px;-webkit-tap-highlight-color:transparent">›</button>
      </div>
      <div class="cal-grid" style="margin-bottom:6px">
        <div class="cal-header-cell">DOM</div>
        <div class="cal-header-cell">LUN</div>
        <div class="cal-header-cell">MAR</div>
        <div class="cal-header-cell">MIÉ</div>
        <div class="cal-header-cell">JUE</div>
        <div class="cal-header-cell">VIE</div>
        <div class="cal-header-cell">SÁB</div>
      </div>
      <div class="cal-grid" id="cal-cells"></div>
    </div>

    <div class="card">
      <div class="card-title" id="cal-day-title">Selecciona una fecha</div>
      <div id="cal-day-flights" style="margin-bottom:12px">
        <div style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:var(--muted);text-align:center;padding:20px 0">Toca una fecha en el calendario</div>
      </div>

      <div class="add-flight-form">
        <div class="card-title" style="margin-bottom:10px">+ Agregar Vuelo</div>
        <div class="form-grid">
          <div class="form-field" style="grid-column:1/-1">
            <label class="form-label">Fecha</label>
            <input type="date" id="flight-date" class="maint-input" style="font-size:11px">
          </div>
          <div class="form-field">
            <label class="form-label">Hora de inicio</label>
            <input type="time" id="flight-time-start" class="maint-input" style="font-size:11px">
          </div>
          <div class="form-field">
            <label class="form-label">Hora de finalización</label>
            <input type="time" id="flight-time-end" class="maint-input" style="font-size:11px">
          </div>
          <div class="form-field">
            <label class="form-label">Piloto</label>
            <select id="flight-pilot" class="form-select">
              <option value="">Seleccionar...</option>
            </select>
          </div>
          <div class="form-field">
            <label class="form-label">Aeronave <span style="font-size:8px;color:var(--muted)">(opcional)</span></label>
            <button type="button" class="flight-aircraft-picker record-btn" onclick="openFlightAircraftPicker()" aria-label="Elegir aeronave para el vuelo">Elegir aeronave</button>
            <select id="flight-ac" class="form-select">
              <option value="">Sin asignar</option>
              ${fleet.map(a => `<option value="${a.reg}">${a.reg} — ${a.model}</option>`).join('')}
            </select>
          </div>
          <div class="form-field" style="grid-column:1/-1">
            <label class="form-label">Estudiante / Cliente</label>
            <input type="search" id="flight-student" class="maint-input" placeholder="Buscar estudiante o cliente…" autocomplete="off" aria-label="Estudiante / Cliente" aria-controls="flight-person-options" oninput="this.dataset.personKey=\'\';renderFlightPeople()" onfocus="renderFlightPeople()"><div id="flight-person-options" class="flight-person-options" hidden></div>
          </div>
        </div>
        <button onclick="addFlight()" style="margin-top:10px;width:100%;padding:8px;background:linear-gradient(135deg,var(--accent2),var(--accent));border:none;border-radius:8px;color:#fff;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent">
          GUARDAR VUELO
        </button>
      </div>
    </div>
  </div>
`;
contentEl.appendChild(itinerariosPanel);

// ===== ITINERARIOS LOGIC =====
let flightsData = [];
let calYear = Number(panamaISO().slice(0,4));
let calMonth = Number(panamaISO().slice(5,7))-1;
let calSelectedDate = null;

// Colores por aeronave
const AC_COLORS = [
  '#0059b3','#c47000','#006638','#b80f1e','#6a0dad',
  '#007b8a','#8b4513','#2e8b57','#8b0000','#4682b4'
];
function acColor(reg) {
  const idx = fleet.findIndex(a => a.reg === reg);
  return AC_COLORS[idx % AC_COLORS.length] || '#0059b3';
}

// ===== FERIADOS PANAMA =====
const FERIADOS_PA = {
  // Fijos todos los años
  '01-01': 'Año Nuevo',
  '01-09': 'Día de los Mártires',
  '05-01': 'Día del Trabajo',
  '11-03': 'Separación de Panamá de Colombia',
  '11-04': 'Separación de Panamá de Colombia',
  '11-05': 'Día de Colón',
  '11-10': 'Grito de Independencia',
  '11-28': 'Independencia de España',
  '12-08': 'Día de las Madres',
  '12-20': 'Día de Duelo Nacional',
  '12-25': 'Navidad',
  // Carnaval y Semana Santa varían por año
  // 2025
  '2025-03-04': 'Carnaval',
  '2025-04-18': 'Viernes Santo',
  // 2026
  '2026-02-16': 'Lunes de Carnaval',
  '2026-02-17': 'Martes de Carnaval',
  '2026-04-03': 'Viernes Santo',
  // 2027
  '2027-02-08': 'Lunes de Carnaval',
  '2027-02-09': 'Martes de Carnaval',
  '2027-03-26': 'Viernes Santo',
};

function getFeriado(dateStr) {
  // Buscar primero fecha exacta (YYYY-MM-DD), luego patrón fijo (MM-DD)
  if (FERIADOS_PA[dateStr]) return FERIADOS_PA[dateStr];
  const mmdd = dateStr.slice(5); // MM-DD
  return FERIADOS_PA[mmdd] || null;
}

function changeMonth(dir) {
  calMonth += dir;
  if (calMonth > 11) { calMonth = 0; calYear++; }
  if (calMonth < 0) { calMonth = 11; calYear--; }
  renderCalendar();
}

function renderCalendar() {
  renderAircraftPlanner();
  renderDailySchedule();
  if (!document.getElementById('cal-month-label')) return;
  const label = new Date(calYear, calMonth, 1).toLocaleDateString('es-PA', { month:'long', year:'numeric' }).toUpperCase();
  document.getElementById('cal-month-label').textContent = label;

  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const today = new Date();
  const todayStr = panamaISO();

  // Build map of flights per date
  const flightsByDate = {};
  flightsData.forEach(f => {
    if (!flightsByDate[f.fecha]) flightsByDate[f.fecha] = [];
    flightsByDate[f.fecha].push(f);
  });

  const container = document.getElementById('cal-cells');
  container.innerHTML = '';

  // Empty cells before first day
  for (let i = 0; i < firstDay; i++) {
    const empty = document.createElement('div');
    empty.className = 'cal-cell other-month';
    container.appendChild(empty);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const cell = document.createElement('div');
    const feriado = getFeriado(dateStr);
    const isHoliday = !!feriado;
    cell.className = 'cal-cell' +
      (dateStr === todayStr ? ' today' : '') +
      (dateStr === calSelectedDate ? ' selected' : '') +
      (isHoliday ? ' holiday' : '');
    const flights = flightsByDate[dateStr] || [];
    const dots = flights.slice(0,6).map(f => `<span class="cal-dot" style="background:${acColor(f.aeronave)}"></span>`).join('');
    const feriadoLabel = feriado ? `<div class="cal-holiday-label">${feriado}</div>` : '';
    cell.innerHTML = `<div class="cal-day-num">${d}</div><div class="cal-dots">${dots}</div>${feriadoLabel}`;
    cell.addEventListener('click', () => selectDate(dateStr));
    container.appendChild(cell);
  }
}

function selectDate(dateStr) {
  calSelectedDate = dateStr;
  if (!document.getElementById('flight-date')) return window.HPItineraryUI?.openDate(dateStr);
  // Update date input in form
  document.getElementById('flight-date').value = dateStr;
  // Update selected cell style
  document.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('selected'));
  renderCalendar();
  renderDayFlights(dateStr);
}

function fmt12h(timeStr) {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2,'0')} ${ampm}`;
}

function getAircraftWarnings(reg, flightDate=panamaISO()) {
  const daysUntil=value=>flightDaysUntil(value,flightDate);
  const idx = fleet.findIndex(a => a.reg === reg);
  if (idx === -1) return [];
  const d = state[idx];
  const warnings = [];

  // En mantenimiento
  if (d.status === 'mantenimiento' || d.status === 'aog') {
    warnings.push({ level: 'danger', msg: d.estatus_label || (d.status === 'aog' ? '🔴 GROUNDED' : '🔧 EN MANTENIMIENTO') });
  }

  // Inspección 50 hrs
  const acum50 = parseFloat(d.horas_acum_50 || 0);
  if (acum50 >= 50 && Number(d.proxima_inspeccion||50)!==100) warnings.push({ level: 'danger', msg: `🔧 INSP. 50 HRS VENCIDA (${acum50.toFixed(2)} HV)` });
  else if (acum50 >= 40) warnings.push({ level: 'warn', msg: `⚠️ Insp. 50 hrs próxima (${acum50.toFixed(2)}/50 HV)` });

  // Inspección 100 hrs
  const acum100 = parseFloat(d.horas_acum_100 || 0);
  if (acum100 >= 100) warnings.push({ level: 'danger', msg: `🔧 INSP. 100 HRS VENCIDA (${acum100.toFixed(2)} HV)` });
  else if (acum100 >= 90) warnings.push({ level: 'warn', msg: `⚠️ Insp. 100 hrs próxima (${acum100.toFixed(2)}/100 HV)` });

  for(const c of aircraftHourAlerts(reg,d)){
    warnings.push({level:c.level,msg:c.label+(c.level==='danger'?' VENCIDO':' próximo')+' ('+c.total.toFixed(2)+' / '+c.limite+' HV)'});
  }
  emergencyAlerts(d).forEach(([label,date])=>{
    const days=daysUntil(date);
    if(days!==null&&days<=30)warnings.push({level:dateAlertLevel(days),msg:label+(days<0?' VENCIDO':' vence en '+days+'d')});
  });

  // Documentos vencidos o por vencer
  if (d.documentos) {
    d.documentos.forEach(doc => {
      if (!doc.nombre || !doc.vence) return;
      const days = daysUntil(doc.vence);
      if (days !== null && days < 0) warnings.push({ level: 'danger', msg: `📄 ${doc.nombre} VENCIDO` });
      else if (days !== null && days <= 30) warnings.push({ level: dateAlertLevel(days), msg: `📄 ${doc.nombre} vence en ${days}d` });
    });
  }

  return warnings;
}

function timesToMinutes(t) {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function hasConflict(fecha, horaInicio, horaFin, aeronave, excludeIdx) {
  if (!aeronave || !horaInicio || !horaFin) return false;
  const newStart = timesToMinutes(horaInicio);
  const newEnd = timesToMinutes(horaFin);
  if (newStart === null || newEnd === null || newStart >= newEnd) return false;
  return flightsData.some((f, i) => {
    if (i === excludeIdx) return false;
    if (f.fecha !== fecha || f.aeronave !== aeronave) return false;
    const s = timesToMinutes(f.horaInicio || f.hora);
    const e = timesToMinutes(f.horaFin);
    if (s === null) return false;
    const end = e !== null ? e : s + 60; // si no tiene fin, asumir 1 hora
    return newStart < end && newEnd > s;
  });
}

function renderDayFlights(dateStr) {
  renderAircraftPlanner();
  if (!document.getElementById('cal-day-title')) return;
  const [y, m, d] = dateStr.split('-');
  const label = fechaVista(dateStr);
  document.getElementById('cal-day-title').textContent = label;

  const flights = flightsData.filter(f => f.fecha === dateStr).sort((a,b) => (a.horaInicio||a.hora||'').localeCompare(b.horaInicio||b.hora||''));
  const container = document.getElementById('cal-day-flights');

  if (flights.length === 0) {
    container.innerHTML = `<div style="font-family:'IBM Plex Mono',monospace;font-size:10px;color:var(--muted);text-align:center;padding:16px 0">Sin vuelos programados</div>`;
    return;
  }

  // Agrupar por aeronave (sin asignar = grupo propio)
  const groups = {};
  flights.forEach(f => {
    const key = f.aeronave || '__sin_asignar__';
    if (!groups[key]) groups[key] = [];
    groups[key].push(f);
  });

  // Ordenar grupos: aeronaves asignadas primero (por orden de flota), sin asignar al final
  const fleetOrder = fleet.map(a => a.reg);
  const sortedKeys = Object.keys(groups).sort((a, b) => {
    if (a === '__sin_asignar__') return 1;
    if (b === '__sin_asignar__') return -1;
    return fleetOrder.indexOf(a) - fleetOrder.indexOf(b);
  });

  let html = '';
  sortedKeys.forEach(key => {
    const isUnassigned = key === '__sin_asignar__';
    const color = isUnassigned ? 'var(--muted)' : acColor(key);
    const groupFlights = groups[key];

    html += `<div style="margin-bottom:12px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;padding-bottom:4px;border-bottom:2px solid ${color}40">
        <span style="font-family:'Orbitron',sans-serif;font-size:10px;font-weight:700;color:${color}">${isUnassigned ? 'SIN ASIGNAR' : key}</span>
        <span style="font-family:'IBM Plex Mono',monospace;font-size:8px;color:var(--muted)">${groupFlights.length} vuelo${groupFlights.length>1?'s':''}</span>
      </div>`;

    groupFlights.forEach(f => {
      const globalIdx = flightsData.indexOf(f);
      const horaInicio = f.horaInicio || f.hora || '';
      const horaFin = f.horaFin || '';
      const timeStr = horaInicio ? (horaFin ? `${fmt12h(horaInicio)} → ${fmt12h(horaFin)}` : fmt12h(horaInicio)) : '-- : --';
      const acVal = f.aeronave || '';

      const warnings = acVal ? getAircraftWarnings(acVal) : [];
      const warningsHtml = warnings.length ? `
        <div style="margin-top:4px;display:flex;flex-direction:column;gap:3px">
          ${warnings.map(w => `
            <div style="font-family:'IBM Plex Mono',monospace;font-size:8px;padding:2px 8px;border-radius:4px;
              background:${w.level==='danger'?'rgba(184,15,30,0.1)':w.level==='orange'?'rgba(234,110,10,0.1)':'rgba(234,190,0,0.12)'};
              color:${w.level==='danger'?'var(--danger)':w.level==='orange'?'var(--orange)':'var(--warn)'}">
              ${w.msg}
            </div>`).join('')}
        </div>` : '';

      const pilotOptions = pilotosData.filter(p=>p.nombre).map(p => {
        const status = getPilotoStatus(p);
        const prefix = status === 'vencido' ? '🔴 ' : status === 'urgente' ? '🟠 ' : status === 'proximo' ? '🟡 ' : '';
        const disabled = ''; // Vencimientos requieren confirmación al guardar.
        return `<option value="${p.nombre}" ${p.nombre===f.piloto?'selected':''}${disabled}>${prefix}${p.nombre}</option>`;
      }).join('');

      html += `<div id="planner-flight-${globalIdx}" tabindex="-1" class="flight-card" style="flex-direction:column;align-items:stretch;gap:6px;border-left:3px solid ${color};margin-bottom:6px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div class="flight-time" style="font-size:13px">${timeStr}</div>
          <button type="button" class="record-btn" onclick="openFlightTimeEditor(${globalIdx})">Editar horas</button>
          <button onclick="deleteFlight(${globalIdx})" style="background:transparent;border:none;color:var(--danger);cursor:pointer;font-size:16px;padding:4px;-webkit-tap-highlight-color:transparent;flex-shrink:0">✕</button>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <select onchange="updateFlightAc(${globalIdx},this.value,'${dateStr}')" style="font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:700;padding:3px 8px;border-radius:6px;border:1px solid ${color};background:${acVal ? color+'22' : 'var(--panel2)'};color:${color};cursor:pointer;-webkit-tap-highlight-color:transparent">
            <option value="" ${!acVal?'selected':''}>Sin asignar</option>
            ${fleet.map(a => `<option value="${a.reg}" ${a.reg===acVal?'selected':''}>${a.reg}</option>`).join('')}
          </select>
          <select onchange="updateFlightPilot(${globalIdx},this.value)" style="font-family:'IBM Plex Sans',sans-serif;font-size:10px;padding:3px 8px;border-radius:6px;border:1px solid var(--border);background:var(--panel2);color:var(--text);cursor:pointer;-webkit-tap-highlight-color:transparent">
            <option value="">👨‍✈️ Sin piloto</option>
            ${pilotOptions}
          </select>
          ${f.estudiante ? `<span style="font-family:'IBM Plex Sans',sans-serif;font-size:10px;color:var(--muted)">🎓 ${f.estudiante}</span>` : ''}
        </div>
        ${warningsHtml}
      </div>`;
    });

    html += `</div>`;
  });

  container.innerHTML = html;
}

function getPilotoStatus(p){const a=PilotValidity.alerts(p);return a.some(x=>x.expired)?'vencido':a.some(x=>x.level==='orange')?'urgente':a.some(x=>x.level==='warn')?'proximo':'ok';}
function getPilotoVencimientos(p,flightDate=panamaISO(),time=''){return PilotValidity.alerts(p,flightDate,time).filter(a=>a.level!=='ok').map(a=>({...a,estado:a.expired?'VENCIDO':`vence en ${a.days}d`}));}

function updatePilotDropdown() {
  const sel = document.getElementById('flight-pilot');
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">Seleccionar...</option>' +
    pilotosData.filter(p => p.nombre).map(p => {
      const status = getPilotoStatus(p);
      const prefix = status === 'vencido' ? '🔴 ' : status === 'urgente' ? '🟠 ' : status === 'proximo' ? '🟡 ' : '';
      const disabled = ''; // Vencimientos requieren confirmación al guardar.
      return `<option value="${p.nombre}"${disabled}>${prefix}${p.nombre}${status === 'vencido' ? ' (VENCIDO)' : (status === 'proximo'||status === 'urgente') ? ' (por vencer)' : ''}</option>`;
    }).join('');
  sel.value = current;
}

function addFlight() {
  const fecha = document.getElementById('flight-date').value;
  const horaInicio = document.getElementById('flight-time-start').value;
  const horaFin = document.getElementById('flight-time-end').value;
  const aeronave = document.getElementById('flight-ac').value;
  const piloto = document.getElementById('flight-pilot').value;
  const estudiante = document.getElementById('flight-student').value.trim();

  if (!fecha || !Number.isFinite(dayNumber(fecha))) { alert('Ingresa una fecha válida.'); return; }
  if (!horaInicio || !horaFin || timesToMinutes(horaFin)<=timesToMinutes(horaInicio)) { alert('Ingresa las horas de inicio y finalización. La hora de fin debe ser posterior, dentro del mismo día.'); return; }

  // Validar conflicto de horario si hay aeronave asignada
  if (aeronave && horaInicio && horaFin) {
    if (hasConflict(fecha, horaInicio, horaFin, aeronave, -1)) {
      alert(`⚠️ ${aeronave} ya tiene un vuelo en ese horario.\n\nVerifica los vuelos del día antes de asignar.`);
      return;
    }
  }

  if(!confirmFlightScheduling({fecha,aeronave,piloto,horaInicio,horaFin}))return;

  const person=resolveFlightPerson();
  if(estudiante&&!person){alert('Selecciona un estudiante o cliente de la lista de expedientes.');document.getElementById('flight-student').focus();return;}
  const flight = { fecha, horaInicio, horaFin, aeronave, piloto, estudiante:person?person.record.name:'', ...(person?{personId:person.record.id,personKind:person.kind}:{}), id: Date.now() };
  flightsData.push(flight);
  if (db) db.ref('itinerarios').set(flightsData);

  document.getElementById('flight-time-start').value = '';
  document.getElementById('flight-time-end').value = '';
  document.getElementById('flight-ac').value = '';updateFlightAircraftPicker();
  document.getElementById('flight-pilot').value = '';
  document.getElementById('flight-student').value = '';document.getElementById('flight-student').dataset.personKey='';document.getElementById('flight-person-options').hidden=true;

  renderCalendar();
  if (calSelectedDate === fecha) renderDayFlights(fecha);
}

function updateFlightPilot(globalIdx, newPilot) {
  if (!flightsData[globalIdx]) return;
  if(!confirmFlightScheduling({...flightsData[globalIdx],piloto:newPilot})){
    if(calSelectedDate)renderDayFlights(calSelectedDate);
    return;
  }
  flightsData[globalIdx].piloto = newPilot;
  if (db) db.ref('itinerarios').set(flightsData);
  if (calSelectedDate) renderDayFlights(calSelectedDate);
}

function updateFlightAc(globalIdx, newAc, dateStr) {
  if (!flightsData[globalIdx]) return;
  const f = flightsData[globalIdx];

  // Validar conflicto si se está asignando una aeronave
  if (newAc && f.horaInicio && f.horaFin) {
    if (hasConflict(f.fecha, f.horaInicio, f.horaFin, newAc, globalIdx)) {
      alert(`⚠️ ${newAc} ya tiene un vuelo en ese horario.\n\nNo se puede asignar esta aeronave.`);
      // Revertir el select visualmente
      if (calSelectedDate) renderDayFlights(calSelectedDate);
      return;
    }
  }

  if(!confirmFlightScheduling({...f,aeronave:newAc})){
    if(calSelectedDate)renderDayFlights(calSelectedDate);
    return;
  }
  flightsData[globalIdx].aeronave = newAc;
  if (db) db.ref('itinerarios').set(flightsData);
  renderCalendar();
  if (calSelectedDate) renderDayFlights(calSelectedDate);
}

function deleteFlight(idx) {
  if (!window.confirm("¿Eliminar este vuelo del itinerario?")) return;
  flightsData.splice(idx, 1);
  if (db) db.ref('itinerarios').set(flightsData);
  renderCalendar();
  if (calSelectedDate) renderDayFlights(calSelectedDate);
}

// Clock
function updateClock() {
  const now = new Date();
  document.getElementById('clock').textContent = now.toLocaleTimeString('es-PA', { hour12: true, hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Panama' });
  document.getElementById('dateStr').textContent = fechaVista(panamaISO()) + ' · PANAMÁ';
}
updateClock(); setInterval(updateClock, 1000);

// Refresh a single aircraft panel from state
function refreshPanel(idx) {
  const d = state[idx];
  const prev=document.getElementById('tac-anterior-'+idx);if(prev)prev.value=d.tac_anterior||'';
  if(isDualTAC(fleet[idx].reg))for(const meter of DUAL_TAC_METERS){
    const previous=document.getElementById('tac-'+meter.key+'-anterior-'+idx),current=document.getElementById('tac-'+meter.key+'-actual-'+idx);
    if(previous){previous.value=d[meter.previous]??'';previous.setCustomValidity('');}
    if(current){current.value=d[meter.current]??'';current.setCustomValidity('');delete current.dataset.manualOverride;delete current.dataset.autoCalculated;delete current.dataset.autoError;}
  }
  renderVencimientoLog(idx);
  renderTACLogs(idx);
  const g = id => document.getElementById(id + idx);
  const sv = (id, val) => { const el = g(id); if (el) el.value = val || ''; };
  const st = (id, val) => { const el = g(id); if (el) el.textContent = val || '—'; };

  sv('status-', d.status);
  updateEstatusBadge(idx, d.status, d.estatus_label || '');
  const notaEl2 = document.getElementById('estatus_nota-' + idx);
  if (notaEl2 && d.estatus_nota) notaEl2.value = d.estatus_nota;
  sv('serial-', d.serial);
  sv('year-', d.year);
  sv('voltaje-', d.voltaje);
  sv('motor_fabricante-', d.motor_fabricante);
  sv('motor_modelo-', d.motor_modelo);
  sv('motor_serie-', d.motor_serie);
  sv('helice_fabricante-', d.helice_fabricante);
  sv('helice_modelo-', d.helice_modelo);
  sv('helice_serie-', d.helice_serie);
  if (isMultimotor(fleet[idx].reg)) {
    for (const kind of ['motor','helice']) {
      sv(kind + '_serie-', d[kind + '_serie_izq']);
      for (const field of ['fabricante','modelo','serie']) {
        const key = kind + '_' + field + '_der';
        sv(key + '-', d[key]);
      }
    }
  }

  sv('horas_diarias-', '');
  // Update accumulators display
  const a50 = document.getElementById('acum50-' + idx);
  const a100 = document.getElementById('acum100-' + idx);
  if (a50) a50.textContent = parseFloat(d.horas_acum_50||0).toFixed(2) + ' HV';
  {const edit=document.getElementById('edit-acum50-'+idx);if(edit)edit.value=Number(d.horas_acum_50||0).toFixed(2);}
  if (a100) a100.textContent = parseFloat(d.horas_acum_100||0).toFixed(2) + ' HV';
  const pb50r = document.getElementById('pb-50-' + idx);
  const pb100r = document.getElementById('pb-100-' + idx);
  if (pb50r) { pb50r.style.width = Math.min(100,parseFloat(d.horas_acum_50||0)/50*100)+'%'; pb50r.className='progress-fill '+(inspectionFill(d.horas_acum_50, 50)); }
  if (pb100r) { pb100r.style.width = Math.min(100,parseFloat(d.horas_acum_100||0)/100*100)+'%'; pb100r.className='progress-fill '+(inspectionFill(d.horas_acum_100, 100)); }
  const fd = document.getElementById('fecha-diaria-' + idx);
  if (fd && d.fecha_diaria) fd.textContent = d.fecha_diaria;
  renderBitacoraHoras(idx, d.bitacora_horas);
  sv('horas_totales-', d.horas_acum_50);
  sv('horas_limite-', d.horas_limite);
  sv('ciclos_totales-', d.ciclos_totales);
  sv('ciclos_limite-', d.ciclos_limite);
  // Update motor/helices accum display
  const amot = document.getElementById('acum-motor-' + idx);
  const ahel = document.getElementById('acum-helices-' + idx);
  if (amot) amot.textContent = d.ciclos_totales!=='' && d.ciclos_totales!=null ? parseFloat(d.ciclos_totales).toFixed(2) : '—';
  if (ahel) ahel.textContent = d.ciclos_limite!=='' && d.ciclos_limite!=null ? parseFloat(d.ciclos_limite).toFixed(2) : '—';
  if (d.ciclos_totales) updateVencBar('motor', idx, d.ciclos_totales, parseFloat(d.limite_motor||2000));
  if (d.ciclos_limite) updateVencBar('helices', idx, d.ciclos_limite, parseFloat(d.limite_helice||2000));
  const fm = document.getElementById('fecha-motor-' + idx);
  if (fm && d.fecha_motor) fm.textContent = d.fecha_motor;
  const fh = document.getElementById('fecha-helices-' + idx);
  if (fh && d.fecha_helices) fh.textContent = d.fecha_helices;
  // Helice1/Helice2 (HP-880BL)
  if (isMultimotor(fleet[idx].reg)) {
    sv('helice1_ciclos-', d.helice1_ciclos);
    sv('helice2_ciclos-', d.helice2_ciclos);
    const ah1 = document.getElementById('acum-helice1-' + idx);
    const ah2 = document.getElementById('acum-helice2-' + idx);
    if (ah1) ah1.textContent = d.helice1_ciclos!=='' && d.helice1_ciclos!=null ? parseFloat(d.helice1_ciclos).toFixed(2) : '—';
    if (ah2) ah2.textContent = d.helice2_ciclos!=='' && d.helice2_ciclos!=null ? parseFloat(d.helice2_ciclos).toFixed(2) : '—';
    if (d.helice1_ciclos) updateVencBar('helice1', idx, d.helice1_ciclos, parseFloat(d.helice1_limite||2000));
    if (d.helice2_ciclos) updateVencBar('helice2', idx, d.helice2_ciclos, parseFloat(d.helice2_limite||2000));
    const fh1 = document.getElementById('fecha-helice1-' + idx);
    if (fh1 && d.fecha_helice1) fh1.textContent = d.fecha_helice1;
    const fh2 = document.getElementById('fecha-helice2-' + idx);
    if (fh2 && d.fecha_helice2) fh2.textContent = d.fecha_helice2;
  }
  // Ultimo venc registro
  const ulDiv = document.getElementById('ultimo-venc-' + idx);
  if (ulDiv && d.ultimo_venc_hv) {
    ulDiv.style.display = 'flex';
    const spans = ulDiv.querySelectorAll('span');
    if (spans[1]) spans[1].textContent = parseFloat(d.ultimo_venc_hv).toFixed(2) + ' HV';
    if (spans[2]) spans[2].textContent = d.ultimo_venc_fecha || '';
  }
  sv('horas_desde-', d.horas_desde_revision);
  sv('horas_hasta-', d.horas_hasta_revision);
  const emergencyBody=document.getElementById('emerg-body-'+idx);if(emergencyBody)emergencyBody.innerHTML=emergencyFieldsHtml(idx,d);
  const edit50=document.getElementById('edit-acum50-'+idx);if(edit50)edit50.value=Number(d.horas_acum_50||0).toFixed(2);
  st('fecha50-', d.fecha_50);
  st('fecha100-', d.fecha_100);

  if (d.horas_totales) updateHorasWarning(g('horas_totales-'), 50);
  if (d.horas_limite) updateHorasWarning(g('horas_limite-'), 100);
  if (d.ciclos_totales) { updateVencBar('motor', idx, d.ciclos_totales, 2000); updateHorasWarning(g('ciclos_totales-'), 2000); }
  if (d.ciclos_limite) { updateVencBar('helices', idx, d.ciclos_limite, 2000); updateHorasWarning(g('ciclos_limite-'), 2000); }

  renderMaintList(idx, d.mantenimiento);
  renderBitacora(idx, d.mantenimiento);
  renderSeguimiento(idx);
  renderBitacoraPedidos(idx);
  renderBitacoraHoras(idx, d.bitacora_horas);
  renderDocList(idx, d.documentos);

  // Update sidebar badge
  const tab = document.querySelector('#sidebar-tabs .aircraft-tab[data-idx="'+idx+'"]');
  if (tab) {
    const badge = tab.querySelector('.tab-badge');
    if (badge) badge.className = 'tab-badge ' + (d.status === 'operativo' ? 'badge-ok' : d.status === 'mantenimiento' ? 'badge-warn' : d.status === 'aog' ? 'badge-danger' : 'badge-empty');
  }
}

// Load all data from Firebase with real-time listener
if (db) {
  db.ref('fleet').on('value', (snapshot) => {
    const firebaseData = snapshot.val() || {};
    fleet.forEach((ac, idx) => {
      const key = ac.reg.replace(/[^a-zA-Z0-9]/g, '_');
      if (firebaseData[key]) {
        const fbData = firebaseData[key];
        // Convert Firebase objects back to arrays
        ['mantenimiento','documentos','bitacora_horas','bitacora_pedidos','bitacora_vencimientos'].forEach(arrKey => {
          if (fbData[arrKey] && typeof fbData[arrKey] === 'object' && !Array.isArray(fbData[arrKey])) {
            fbData[arrKey] = Object.keys(fbData[arrKey]).sort().map(k => fbData[arrKey][k]);
          }
        });
        Object.assign(state[idx], fbData);
        refreshPanel(idx);
      }
    });
    updateSummary();
    buildResumen();
    // Also rebuild resumen if it's currently visible
    const resPanel = document.getElementById('panel-resumen');
    if (resPanel && resPanel.classList.contains('active')) buildResumen();
    const statsPanelEl = document.getElementById('panel-estadisticas');
    if (statsPanelEl && statsPanelEl.classList.contains('active')) buildEstadisticas();

  });

  db.ref('pilotos').on('value', (snapshot) => {
    const saved = snapshot.val();
    if (saved && Array.isArray(saved)) {
      const activeEl = document.activeElement;
      const inPilotosTable = activeEl && activeEl.closest && activeEl.closest('#pilotos-list');
      if (inPilotosTable) return;
      pilotosData.length = 0;
      saved.forEach(p => pilotosData.push(p));
      renderPilotos();
      updatePilotDropdown();
    }
  });

  db.ref('itinerarios').on('value', (snapshot) => {
    const saved = snapshot.val();
    flightsData.length = 0;
    if (saved && Array.isArray(saved)) {
      saved.forEach(f => flightsData.push(f));
    }
    renderDailySchedule();
    // Re-render calendar if visible
    const panel = document.getElementById('panel-itinerarios');
    if (panel && panel.classList.contains('active')) {
      renderCalendar();
      if (calSelectedDate) renderDayFlights(calSelectedDate);
    }
  });
}

// Inicializar drawer hamburguesa
initDrawer();

// Actualización desde la app
function checkForUpdate() {
  const btn = document.getElementById('updateBtn');
  if (btn) btn.textContent = '⏳';
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' });
  }
  // Forzar recarga desde red ignorando caché
  setTimeout(() => {
    window.location.reload(true);
  }, 400);
}

// Mostrar el botón solo cuando la app está instalada (standalone) o en móvil
if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
  const btn = document.getElementById('updateBtn');
  if (btn) btn.style.display = 'block';
}

// Register service worker for PWA (installable + offline app shell)
// Service worker desactivado en esta copia de revisión.

const valueDescriptor=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
let datePicker=null,dateInput=null,dateView='';
function calendarDays(month){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,0)).getUTCDate();}
function shiftCalendarMonth(month,delta){const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);}
function closeDatePicker(){dateInput?.setAttribute('aria-expanded','false');datePicker?.remove();datePicker=null;dateInput=null;}
function positionDatePicker(){
 if(!datePicker)return;if(!dateInput?.isConnected){closeDatePicker();return;}
 const rect=dateInput.getBoundingClientRect(),w=datePicker.offsetWidth,h=datePicker.offsetHeight;
 datePicker.style.left=Math.max(8,Math.min(rect.left,innerWidth-w-8))+'px';
 datePicker.style.top=Math.max(8,rect.bottom+h+8<innerHeight?rect.bottom+5:rect.top-h-5)+'px';
}
function selectInputDate(value){const input=dateInput;if(!input)return;closeDatePicker();input.value=value;input.setCustomValidity('');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));if(input.isConnected)input.focus({preventScroll:true});}
function drawDatePicker(){
 const [year,month]=dateView.split('-').map(Number),selected=isoFecha(valueDescriptor.get.call(dateInput)),today=panamaISO();
 const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
 const cells=Array((new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7).fill('<span></span>');
 for(let d=1;d<=calendarDays(dateView);d++){const value=dateView+'-'+String(d).padStart(2,'0');cells.push('<button type="button" data-day="'+value+'" aria-label="'+fechaVista(value)+'" aria-pressed="'+(value===selected)+'"'+(value===today?' aria-current="date"':'')+'>'+d+'</button>');}
 datePicker.innerHTML='<div class="app-calendar-title"><strong>Elegir fecha</strong><button type="button" data-close aria-label="Cerrar calendario">×</button></div><div class="app-calendar-nav"><button type="button" data-prev aria-label="Mes anterior">‹</button><select aria-label="Mes">'+months.map((name,i)=>'<option value="'+(i+1)+'"'+(i+1===month?' selected':'')+'>'+name+'</option>').join('')+'</select><input type="number" aria-label="Año" min="1900" max="9999" value="'+year+'"><button type="button" data-next aria-label="Mes siguiente">›</button></div><div class="app-calendar-grid">'+['L','M','M','J','V','S','D'].map(d=>'<span>'+d+'</span>').join('')+cells.join('')+'</div><div class="app-calendar-footer"><button type="button" data-today>Hoy</button><button type="button" data-clear>Borrar fecha</button></div><small>También puedes escribir DD/MM/AAAA.</small>';
 const update=()=>{const y=Number(datePicker.querySelector('input').value),m=Number(datePicker.querySelector('select').value);if(Number.isInteger(y)&&y>=1900&&y<=9999){dateView=y+'-'+String(m).padStart(2,'0');drawDatePicker();}};
 datePicker.querySelector('input').onchange=update;datePicker.querySelector('select').onchange=update;positionDatePicker();
}
function openDatePicker(input){
 if(input.disabled||input.readOnly)return;closeDatePicker();
 if(input.hasAttribute('data-default-today-on-open')&&!valueDescriptor.get.call(input)){
  input.value=panamaISO();
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
 }
 dateInput=input;
 const raw=valueDescriptor.get.call(input);dateView=(Number.isFinite(dayNumber(raw))?isoFecha(raw):panamaISO()).slice(0,7);
 datePicker=document.createElement('div');datePicker.className='app-calendar';datePicker.id='app-date-calendar';datePicker.setAttribute('role','dialog');datePicker.setAttribute('aria-label','Elegir fecha');
 input.setAttribute('aria-expanded','true');input.setAttribute('aria-controls',datePicker.id);(input.closest('dialog')||document.body).appendChild(datePicker);
 for(const type of ['pointerdown','input','change'])datePicker.addEventListener(type,e=>e.stopPropagation());
 datePicker.onclick=e=>{const b=e.target.closest('button');if(!b)return;e.preventDefault();if(b.dataset.day)return selectInputDate(b.dataset.day);if(b.hasAttribute('data-today'))return selectInputDate(panamaISO());if(b.hasAttribute('data-clear'))return selectInputDate('');if(b.hasAttribute('data-close')){closeDatePicker();input.focus();return;}if(b.hasAttribute('data-prev')||b.hasAttribute('data-next')){const next=shiftCalendarMonth(dateView,b.hasAttribute('data-prev')?-1:1);if(/^\d{4}-\d{2}$/.test(next)&&Number(next.slice(0,4))>=1900){dateView=next;drawDatePicker();}}};
 datePicker.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(e.target.tagName==='BUTTON')e.target.click();else e.target.dispatchEvent(new Event('change'));}});drawDatePicker();
}
function prepareDateInput(el){
 if(el.dataset.dateReady)return;el.dataset.dateReady='1';const native=el.type==='date',old=el.value;
 el.type='text';el.placeholder='DD/MM/AAAA';el.inputMode='numeric';el.autocomplete='off';el.dataset.fecha='1';el.classList.add('app-date-input');el.setAttribute('aria-haspopup','dialog');el.setAttribute('aria-expanded','false');
 if(native)Object.defineProperty(el,'value',{get(){return isoFecha(valueDescriptor.get.call(this));},set(v){valueDescriptor.set.call(this,fechaVista(v));},configurable:true});
 el.value=fechaVista(old||(!window.ROLE_VIEW&&!el.hasAttribute('data-preserve-empty')&&!el.closest('.school-stage-panel[hidden]')?panamaISO():''));
 const validate=()=>{const raw=valueDescriptor.get.call(el);el.setCustomValidity(raw&&!Number.isFinite(dayNumber(raw))?'Usa una fecha válida DD/MM/AAAA.':'');};
 el.addEventListener('input',()=>{const raw=valueDescriptor.get.call(el);if(/^\d{8}$/.test(raw))valueDescriptor.set.call(el,raw.slice(0,2)+'/'+raw.slice(2,4)+'/'+raw.slice(4));validate();});
 el.addEventListener('change',e=>{validate();if(!el.checkValidity()){el.reportValidity();e.stopImmediatePropagation();return;}el.value=fechaVista(el.value);},true);
 el.addEventListener('click',()=>openDatePicker(el));el.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();openDatePicker(el);datePicker.querySelector('[aria-pressed="true"]')?.focus();}});
}
function setupDates(){document.querySelectorAll('input[type="date"],input[placeholder="DD/MM/AAAA"]').forEach(prepareDateInput);if(dateInput&&!dateInput.isConnected)closeDatePicker();}
setupDates();new MutationObserver(setupDates).observe(document.body,{childList:true,subtree:true});
document.addEventListener('pointerdown',e=>{if(datePicker&&e.target!==dateInput&&!datePicker.contains(e.target))closeDatePicker();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&datePicker){e.preventDefault();e.stopImmediatePropagation();const input=dateInput;closeDatePicker();input?.focus();}},true);
window.addEventListener('resize',positionDatePicker);document.addEventListener('scroll',positionDatePicker,true);

function markAircraftDirty(event){
  const panel=event.target.closest('.aircraft-panel');const match=panel?.id.match(/^panel-(\d+)$/);
  if(match){aircraftDirty.add(Number(match[1]));updateUndoButtons();}
}
document.addEventListener('input',markAircraftDirty,true);
document.addEventListener('change',markAircraftDirty,true);
let confirmedNavigation=false;
document.addEventListener('click',async event=>{
  if(confirmedNavigation)return;
  const tab=event.target.closest('#sidebar-tabs .aircraft-tab');if(!tab)return;
  const active=Array.from(document.querySelectorAll('.aircraft-panel.active')).find(p=>/^panel-\d+$/.test(p.id));
  if(!active)return;const idx=Number(active.id.slice(6));
  if(tab.dataset.idx===String(idx))return;
  const key=aircraftKey(fleet[idx].reg);
  // Restricted views normalize/redact previewData after building the panels.
  // Those differences are not user edits and must never trigger a write on navigation.
  const changed=window.ROLE_VIEW
    ? window.ROLE_VIEW.editable&&aircraftDirty.has(idx)
    : aircraftDirty.has(idx)||JSON.stringify(decodeAircraft(state[idx]))!==JSON.stringify({...defaultAc(fleet[idx]),...decodeAircraft(previewData.fleet[key])});
  if(changed){event.preventDefault();event.stopImmediatePropagation();if(await savePanel(idx)){confirmedNavigation=true;try{tab.click();}finally{confirmedNavigation=false;}}}
},true);
updateUndoButtons();

// Datos consultables copiados el 08/10/2026. Itinerarios históricos pendientes del respaldo JSON.

let panelSavePending=false;
async function savePanel(idx,options={}){
 if(panelSavePending)return false;
 panelSavePending=true;
 try{window.DraftRecovery?.capture('aircraft:'+fleet[idx].reg);const ok=await savePanelInternal(idx,options);if(ok)await window.DraftRecovery?.clear('aircraft:'+fleet[idx].reg);return ok;}catch(e){showCloudError(e);return false;}finally{panelSavePending=false;}
}
window.installAircraftDrafts=()=>{
 const install=()=>fleet.forEach((ac,idx)=>{
  const root=document.getElementById('panel-'+idx);if(!root)return;
  window.DraftRecovery?.bind('aircraft:'+ac.reg,root,()=>({state:structuredClone(state[idx]),fields:DraftRecovery.fields(root)}),draft=>{
   state[idx]=structuredClone(draft.state);const replacement=buildPanel(ac,state[idx],idx);replacement.className=root.className;root.replaceWith(replacement);refreshPanel(idx);setupDates();
   DraftRecovery.applyFields(replacement,draft.fields);aircraftDirty.add(idx);updateTAC(idx);updateSummary();buildResumen();updateUndoButtons();
  },ac.reg);
 });install();new MutationObserver(install).observe(contentEl,{childList:true,subtree:true});
};
window.hasDraftChanges=()=>aircraftDirty.size>0;
window.exportCurrentData=()=>exportPreview();

window.DASHBOARD_READY=true;

function eliminarPiloto(index) {
  if (!window.confirm('¿Eliminar este piloto y todos sus registros?')) return;
  pilotosData.splice(index, 1);
  renderPilotos();
  savePilotos();
}
function eliminarVerificacionPiloto(index, verificationIndex) {
  if (!window.confirm('¿Eliminar esta verificación del piloto?')) return;
  pilotosData[index].verificaciones.splice(verificationIndex, 1);
  renderPilotos();
  savePilotos();
}


// Component snapshots use the same fields as the first-row expiration card.
function vencimientoComponents(reg) {
  return isMultimotor(reg)
    ? [['motor','Motor izquierdo','Motor'],['helices','Motor derecho','Motor'],['helice1','Hélice izquierda','Hélice'],['helice2','Hélice derecha','Hélice']]
    : [['motor','Motor','Motor'],['helices','Hélice','Hélice']];
}
function vencimientoSnapshot(reg,d) {
  return vencimientoComponents(reg).map(([key,label,group])=>{
    const map=VENC_FIELD_MAP[key];
    const value=d[map.dataField],limit=d[map.limiteField];
    const total=value!==''&&value!=null&&Number.isFinite(Number(value))?Number(value):null;
    const limite=Number(limit)>0?Number(limit):null;
    return {key,label,group,total,limite,remanentes:total!==null&&limite!==null?+(limite-total).toFixed(2):null};
  });
}
function appendVencimientoRecord(reg,before,after) {
  const old=vencimientoSnapshot(reg,before),current=vencimientoSnapshot(reg,after);
  if(!current.some((c,i)=>c.total!==old[i].total||c.limite!==old[i].limite))return;
  const components=current.map((c,i)=>({...c,ingresadas:c.total!==null?+(c.total-(old[i].total||0)).toFixed(2):null,limiteModificado:c.limite!==old[i].limite}));
  after.bitacora_vencimientos=structuredClone(before.bitacora_vencimientos||[]);
  after.bitacora_vencimientos.push({fecha:getFechaPanama(),hora:getHoraPanama(),componentes:components});
}
function renderVencimientoLog(idx) {
  const el=document.getElementById('venc-log-'+idx);if(!el)return;
  const d=state[idx],current=vencimientoSnapshot(fleet[idx].reg,d);
  const records=Array.isArray(d.bitacora_vencimientos)?d.bitacora_vencimientos:[];
  const number=v=>v===null||v===undefined?'—':Number(v).toFixed(2);
  el.innerHTML='<div class="venc-log-groups">'+['Motor','Hélice'].map(group=>
    '<section class="venc-log-group">'+current.filter(c=>c.group===group).map(c=>{
      const entries=newestLogEntries(records).map(({r})=>({r,c:(r.componentes||[]).find(x=>x.key===c.key)})).filter(x=>x.c);
      return '<div class="venc-log-component"><div class="venc-log-label">'+c.label+'</div>'+
        '<div class="venc-log-row venc-log-head"><span>FECHA</span><span>HORA</span><span>HORAS INGRESADAS</span><span>HORAS TOTALES</span><span>HORAS REMANENTES</span></div>'+
        (entries.length?entries.map(({r,c},i)=>'<div class="venc-log-row'+(i===0?' venc-log-latest':'')+'"><span>'+escapeRecord(fechaVista(r.fecha))+'</span><span class="venc-log-time">'+escapeRecord(r.hora||'—')+'</span><span class="venc-log-hours">'+number(c.ingresadas)+'</span><span>'+number(c.total)+'</span><span>'+number(c.remanentes)+'</span></div>').join(''):'<div class="venc-log-empty">Sin registros</div>')+'</div>';
    }).join('')+'</section>'
  ).join('')+'</div>';
  el.querySelectorAll('.venc-log-component').forEach(component=>{const children=[...component.children],headerHeight=(children[0]?.getBoundingClientRect().height||0)+(children[1]?.getBoundingClientRect().height||0);setLogbookViewport(component,children.slice(2),headerHeight);});
}

function dailyScheduleDate(now=new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
    timeZone:'America/Panama',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(now).map(p=>[p.type,p.value]));
  const tomorrow=Number(parts.hour)*60+Number(parts.minute)>=20*60+30;
  const date=new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)+(tomorrow?1:0))).toISOString().slice(0,10);
  return {date,tomorrow};
}

function dailyScheduleGroups(date) {
  const allowed=reg=>!window.ROLE_VIEW||HPBoxes.aircraftAllowed(window.ROLE_VIEW.policy,reg);
  const groups=new Map(fleet.filter(ac=>allowed(ac.reg)).map(ac=>[ac.reg,[]]));
  flightsData.filter(f=>isoFecha(f.fecha)===date&&allowed(f.aeronave)).slice().sort((a,b)=>
    (a.horaInicio||a.hora||'99:99').localeCompare(b.horaInicio||b.hora||'99:99')
  ).forEach(f=>{
    const reg=String(f.aeronave||'').trim();
    if(!groups.has(reg))groups.set(reg,[]);
    groups.get(reg).push(f);
  });
  const rank=reg=>{const i=fleet.findIndex(ac=>ac.reg===reg);return i<0?fleet.length:i;};
  return [...groups.entries()].sort(([a,af],[b,bf])=>{
    if(!a)return 1;
    if(!b)return -1;
    return bf.length-af.length||rank(a)-rank(b)||a.localeCompare(b);
  });
}
function scheduleWeekday(date) {
  return new Intl.DateTimeFormat('es-PA',{weekday:'long',timeZone:'America/Panama'})
    .format(new Date(date+'T12:00:00Z'));
}
function scheduleAircraftColors(reg) {
  const colors={
    HP1579:['#b9e4f7','#83c9ec','#163c50'],
    HP1815:['#f9bf77','#f39836','#4b2705'],
    HP1784:['#b62532','#8e1622','#ffffff'],
    HP1819:['#70412c','#4e2d1f','#ffffff'],
    HP1907:['#292b30','#111216','#ffffff'],
    HP1930:['#267146','#14532d','#ffffff'],
    HP880BL:['#164a89','#991f2f','#ffffff'],
    HP18BLM:['#181a1f','#991f2f','#ffffff'],
    HP1805BLM:['#164a89','#526174','#ffffff'],
    HP11BL:['#7c243d','#501328','#ffffff'],
    HP1186:['#ffffff','#ffffff','#25354a']
  };
  const key=String(reg||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  return colors[key]||colors[key.replace(/BL$/,'')]||['#e9eff6','#dbe5f0','#25354a'];
}

function renderDailySchedule() {
  const panel=document.getElementById('panel-horario-dia');if(!panel)return;
  const base=dailyScheduleDate().date;
  if(panel.dataset.scheduleBase!==base){panel.dataset.scheduleBase=base;panel.dataset.dayOffset='0';panel.dataset.scheduleSelectedDate='';}
  const offset=Number(panel.dataset.dayOffset||0);
  const date=panel.dataset.scheduleSelectedDate||scheduleOffsetDate(base,offset),groups=dailyScheduleGroups(date);
  panel.dataset.scheduleDate=date;
  const dayLabel=document.getElementById('schedule-tab-day');
  if(dayLabel)dayLabel.textContent='('+scheduleWeekday(date)+')';
  const count=groups.reduce((sum,[,flights])=>sum+flights.length,0);
  panel.innerHTML='<div class="card daily-schedule-header"><div><div class="card-title">HORARIO DEL DÍA ('+escapeRecord(scheduleWeekday(date).toUpperCase())+')</div><div class="daily-schedule-date">'+escapeRecord(fechaVista(date))+' · Hora de Panamá</div></div><div class="daily-schedule-count">'+count+' vuelo'+(count===1?'':'s')+'<small>Solo lectura · Itinerario</small></div></div>'+
    '<div class="schedule-day-picker" role="group" aria-label="Seleccionar día del horario">'+[0,1,2,3].map(n=>{
      const optionDate=scheduleOffsetDate(base,n);
      return '<button type="button" class="schedule-day-option" data-day-offset="'+n+'" aria-pressed="'+(n===offset)+'" onclick="selectScheduleOffset('+n+')"><span>'+escapeRecord(scheduleWeekday(optionDate))+'</span><strong>'+escapeRecord(fechaVista(optionDate))+'</strong><small>'+(n===0?'Día inicial':'+'+n+' día'+(n===1?'':'s'))+'</small></button>';
    }).join('')+'</div>'+
    '<div class="daily-schedule-grid">'+groups.map(([reg,flights])=>{
      const ac=fleet.find(a=>a.reg===reg);
      const [first,second,ink]=scheduleAircraftColors(reg);
      return '<section class="card daily-schedule-aircraft"><div class="daily-schedule-heading" style="--aircraft-header-start:'+first+';--aircraft-header-end:'+second+';--aircraft-header-ink:'+ink+'"><div><h2>'+escapeRecord(reg||'Sin aeronave asignada')+'</h2>'+(ac?'<small>'+escapeRecord(ac.model)+'</small>':'')+'</div><span>'+flights.length+' vuelo'+(flights.length===1?'':'s')+'</span></div>'+
        (flights.length?flights.map(f=>{
          const start=f.horaInicio||f.hora,end=f.horaFin;
          const time=start?fmt12h(start)+(end?' → '+fmt12h(end):''):'Hora por definir';
          const index=flightsData.indexOf(f);
          return '<article id="schedule-flight-'+index+'" data-flight-index="'+index+'" tabindex="-1" class="daily-schedule-flight"><div class="flight-time">'+escapeRecord(time)+'</div><div class="daily-schedule-person"><small>Piloto</small><span>'+escapeRecord(f.piloto||'Sin asignar')+'</span></div>'+(f.estudiante?'<div class="daily-schedule-person"><small>Estudiante</small><span>'+escapeRecord(f.estudiante)+'</span></div>':'')+'</article>';
        }).join(''):'<div class="daily-schedule-empty">Sin vuelos programados</div>')+'</section>';
    }).join('')+'</div>';
}
const dailySchedulePanel=document.createElement('div');
dailySchedulePanel.id='panel-horario-dia';
dailySchedulePanel.className='aircraft-panel';
contentEl.appendChild(dailySchedulePanel);
const dailyScheduleTab=document.createElement('div');
dailyScheduleTab.className='aircraft-tab';
dailyScheduleTab.innerHTML='<div class="tab-reg" style="font-size:10px;color:var(--accent)">🕒 HORARIO DEL DÍA<small id="schedule-tab-day" class="schedule-tab-day"></small></div>';
dailyScheduleTab.addEventListener('click',()=>{
  document.querySelectorAll('.aircraft-tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.aircraft-panel').forEach(p=>p.classList.remove('active'));
  dailyScheduleTab.classList.add('active');
  dailySchedulePanel.classList.add('active');
  renderDailySchedule();
});
sidebarEl.prepend(dailyScheduleTab);
renderDailySchedule();
setInterval(()=>{
  if(dailySchedulePanel.dataset.scheduleBase!==dailyScheduleDate().date)renderDailySchedule();
},1000);

function plannerRange(f) {
  const start=timesToMinutes(f.horaInicio||f.hora),rawEnd=timesToMinutes(f.horaFin);
  if(!Number.isFinite(start)||start<0||start>=1440)return null;
  const end=Number.isFinite(rawEnd)&&rawEnd>start?Math.min(rawEnd,1440):Math.min(start+60,1440);
  return {start,end,estimated:!Number.isFinite(rawEnd)||rawEnd<=start};
}
function plannerTime(minutes) {
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}
function plannerChangeDay(offset) {
  const date=new Date((calSelectedDate||panamaISO())+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+offset);
  plannerSelectDate(date.toISOString().slice(0,10));
}
function plannerSelectDate(date) {
  calYear=Number(date.slice(0,4));calMonth=Number(date.slice(5,7))-1;
  selectDate(date);
}
function plannerChooseSlot(idx,minutes) {
  const date=calSelectedDate||panamaISO(),reg=fleet[idx].reg;
  const flights=flightsData.filter(f=>f.fecha===date&&f.aeronave===reg);
  const ranges=flights.map(plannerRange).filter(Boolean);
  if(ranges.some(r=>minutes>=r.start&&minutes<r.end)){alert('Ese horario ya tiene un vuelo programado.');return;}
  const next=ranges.filter(r=>r.start>minutes).reduce((n,r)=>Math.min(n,r.start),1439);
  const end=Math.min(minutes+60,next);
  if(end<=minutes)return;
  document.getElementById('flight-date').value=date;
  document.getElementById('flight-ac').value=reg;updateFlightAircraftPicker();
  document.getElementById('flight-time-start').value=plannerTime(minutes);
  document.getElementById('flight-time-end').value=plannerTime(end);
  document.getElementById('planner-form-context').textContent=reg+' · '+fechaVista(date)+' · '+fmt12h(plannerTime(minutes));
  const form=document.querySelector('#panel-itinerarios .add-flight-form');
  form.scrollIntoView({behavior:'smooth',block:'center'});
  document.getElementById('flight-pilot').focus({preventScroll:true});
}
function plannerShowFlight(index) {
  const f=flightsData[index];if(!f)return;
  const target=document.getElementById('planner-flight-'+index);
  if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.focus({preventScroll:true});}
}
function renderAircraftPlanner() {
  const body=document.getElementById('planner-timeline');if(!body)return;
  const date=calSelectedDate||panamaISO();
  document.getElementById('planner-date-label').textContent=scheduleWeekday(date)+' · '+fechaVista(date);
  const filter=document.getElementById('planner-aircraft-filter').value;
  const daily=flightsData.map((f,i)=>({f,i})).filter(({f})=>isoFecha(f.fecha)===date);
  const shown=fleet.map((ac,idx)=>({ac,idx})).filter(({ac})=>!filter||ac.reg===filter);
  const left=body.scrollLeft,top=body.scrollTop;
  body.innerHTML='<div class="planner-grid"><div class="planner-row planner-hours"><div class="planner-reg">Aeronave</div><div class="planner-track"><div class="planner-normal-band"></div><span class="planner-boundary-label" style="left:27.083333%">6:30 AM</span><span class="planner-boundary-label" style="left:77.083333%">6:30 PM</span>'+Array.from({length:24},(_,h)=>'<span style="left:'+(h/24*100)+'%">'+fmt12h(plannerTime(h*60))+'</span>').join('')+'</div></div>'+
    shown.map(({ac,idx})=>{
      const colors=scheduleAircraftColors(ac.reg);
      const entries=daily.filter(({f})=>f.aeronave===ac.reg&&plannerRange(f));
      // Give overlapping imported flights separate lanes so none are hidden.
      const lanes=[];const placed=entries.slice().sort((a,b)=>plannerRange(a.f).start-plannerRange(b.f).start).map(item=>{
        const r=plannerRange(item.f);let lane=lanes.findIndex(end=>end<=r.start);
        if(lane<0)lane=lanes.length;lanes[lane]=r.end;return {...item,r,lane};
      });
      return '<div class="planner-row"><div class="planner-reg" style="background:linear-gradient(110deg,'+colors[0]+','+colors[1]+');color:'+colors[2]+'">'+escapeRecord(ac.reg)+'</div><div class="planner-track" style="height:'+Math.max(80,lanes.length*70+10)+'px">'+
        Array.from({length:48},(_,i)=>'<button type="button" class="planner-slot'+(i>=13&&i<37?' planner-normal-hours':'')+(i===13||i===37?' planner-hours-boundary':'')+'" style="left:'+(i/48*100)+'%" onclick="plannerChooseSlot('+idx+','+(i*30)+')" aria-label="Programar '+escapeRecord(ac.reg)+' a las '+plannerTime(i*30)+'" title="Programar a las '+plannerTime(i*30)+'"></button>').join('')+
        placed.map(({f,i,r,lane})=>'<button type="button" class="planner-flight '+(r.end-r.start<45?'planner-flight-tiny':r.end-r.start<110?'planner-flight-compact':'planner-flight-wide')+'" style="left:'+(r.start/1440*100)+'%;width:'+((r.end-r.start)/1440*100)+'%;top:'+(lane*70+5)+'px;background:'+colors[0]+';color:'+colors[2]+'" onclick="plannerShowFlight('+i+')" aria-label="'+escapeRecord('Ver vuelo: '+fmt12h(plannerTime(r.start))+' a '+(f.horaFin?fmt12h(f.horaFin):'fin pendiente'))+'" title="'+escapeRecord(fmt12h(plannerTime(r.start))+' – '+(f.horaFin?fmt12h(f.horaFin):'Fin pendiente')+' · '+(f.piloto||'Sin piloto'))+'">'+plannerFlightLabel(f,r)+'</button>').join('')+'</div></div>';
    }).join('')+'</div>';
  body.scrollLeft=body.dataset.positioned?left:360;
  body.scrollTop=top;body.dataset.positioned='1';
  const incomplete=daily.filter(({f})=>!fleet.some(ac=>ac.reg===f.aeronave)||!plannerRange(f)).length;
  document.getElementById('planner-summary').textContent=daily.length+' vuelo'+(daily.length===1?' programado':'s programados')+(incomplete?' · '+incomplete+' sin aeronave u horario: consulta el detalle inferior.':'');
}
function installAircraftPlanner() {
  const panel=document.getElementById('panel-itinerarios');
  const layout=panel.querySelector('.section-grid-2');layout.classList.add('planner-lower');
  const board=document.createElement('section');board.className='card planner-board';
  board.innerHTML='<div class="planner-toolbar"><div><div class="card-title">CALENDARIO POR AERONAVE</div><div id="planner-date-label"></div></div><div class="planner-day-controls"><button type="button" class="record-btn" onclick="plannerChangeDay(-1)" aria-label="Día anterior">‹</button><button type="button" class="record-btn" onclick="plannerSelectDate(panamaISO())">Hoy</button><button type="button" class="record-btn" onclick="plannerChangeDay(1)" aria-label="Día siguiente">›</button></div><label>Aeronave<select id="planner-aircraft-filter" onchange="renderAircraftPlanner()"><option value="">Todas las aeronaves</option>'+fleet.map(ac=>'<option value="'+escapeRecord(ac.reg)+'">'+escapeRecord(ac.reg)+'</option>').join('')+'</select></label></div><p class="planner-help">Toca un espacio sin vuelo programado para preparar una reserva. Toca un vuelo para ver su detalle y horas completas. Las barras muy cortas usan un reloj. Horas de Panamá.</p><div id="planner-summary" class="planner-help"></div><div id="planner-timeline" class="planner-scroll" tabindex="0" role="region" aria-label="Calendario de aeronaves. Desplaza horizontalmente para ver las horas."></div><p class="planner-help">Franja sombreada: 6:30 AM a 6:30 PM. Los espacios vacíos indican disponibilidad de horario; las alertas de la aeronave se revisan al guardar. Los vuelos antiguos sin hora de fin ocupan una hora estimada.</p>';
  panel.insertBefore(board,layout);
  const form=panel.querySelector('.add-flight-form');
  form.insertAdjacentHTML('afterbegin','<p id="planner-form-context" class="planner-help">Selecciona una aeronave y un horario en el calendario, o completa los campos.</p>');
  plannerSelectDate(panamaISO());
}
installAircraftPlanner();

function validFlightTime(value) {return /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);}
async function saveFlightTimes(index,start,end,expected) {
  const current=flightsData[index];
  if(!current||JSON.stringify(current)!==expected)return 'El vuelo cambió. Cierra y vuelve a abrir la edición.';
  if(!validFlightTime(start)||!validFlightTime(end)||timesToMinutes(end)<=timesToMinutes(start))return 'Ingresa inicio y fin válidos; el fin debe ser posterior dentro del mismo día.';
  if(hasConflict(current.fecha,start,end,current.aeronave,index))return 'La aeronave ya tiene otro vuelo en ese horario.';
  if(!confirmFlightScheduling(current))return 'Cambio cancelado: no se confirmó la programación con alertas.';
  const updated=structuredClone(flightsData);
  updated[index]={...updated[index],horaInicio:start,horaFin:end};
  if(Object.hasOwn(updated[index],'hora'))updated[index].hora=start;
  const next=structuredClone(previewData);next.itinerarios=updated;
  if(!await commitPreview(next))return 'No se pudo guardar. Se conservan las horas anteriores.';
  flightsData.splice(0,flightsData.length,...updated);
  renderCalendar();
  if(calSelectedDate)renderDayFlights(calSelectedDate);
  return '';
}
function openFlightTimeEditor(index) {
  const flight=flightsData[index];if(!flight)return;
  const expected=JSON.stringify(flight),dialog=document.createElement('dialog');
  dialog.className='record-dialog';
  dialog.innerHTML='<h3>Editar horas del vuelo</h3><p class="planner-help">'+escapeRecord(flight.aeronave||'Sin aeronave')+' · '+escapeRecord(fechaVista(flight.fecha))+' · Hora de Panamá</p><form><div class="record-form"><label>Hora de inicio<input name="start" type="time" required value="'+escapeRecord(flight.horaInicio||flight.hora||'')+'"></label><label>Hora de culminación<input name="end" type="time" required value="'+escapeRecord(flight.horaFin||'')+'"></label></div><p class="record-error" role="alert"></p><div class="record-actions"><button type="button" class="record-btn" data-cancel>Cancelar</button><button type="submit" class="record-btn">Guardar horas</button></div></form>';
  document.body.appendChild(dialog);
  let saving=false;
  dialog.querySelector('[data-cancel]').onclick=()=>{if(!saving)dialog.close();};
  dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.querySelector('form').onsubmit=async event=>{
    event.preventDefault();if(saving)return;
    saving=true;const button=dialog.querySelector('[type="submit"]');button.disabled=true;
    try{
      const result=await saveFlightTimes(index,dialog.querySelector('[name="start"]').value,dialog.querySelector('[name="end"]').value,expected);
      if(result)dialog.querySelector('.record-error').textContent=result;else dialog.close();
    }catch(error){dialog.querySelector('.record-error').textContent='No se pudo guardar. Intenta nuevamente.';}
    finally{saving=false;button.disabled=false;}
  };
  dialog.showModal();
}

function flightDaysUntil(value,flightDate) {
  const expiry=dayNumber(value),today=dayNumber(panamaISO()),scheduled=dayNumber(flightDate);
  if(!Number.isFinite(expiry))return null;
  return expiry-Math.max(today,Number.isFinite(scheduled)?scheduled:today);
}
function confirmFlightScheduling(flight) {
  try{PilotValidity.assertAssignment(pilotosData,[flight.piloto],flight.fecha,flight.horaFin||flight.horaInicio);}catch(e){alert(e.message);return false;}
  const warnings=[];
  const pilot=pilotosData.find(p=>p.nombre===flight.piloto);
  if(pilot){
    getPilotoVencimientos(pilot,flight.fecha).forEach(item=>{
      warnings.push('Piloto '+flight.piloto+': '+item.label+' — '+item.estado);
    });
  }
  if(flight.aeronave){
    getAircraftWarnings(flight.aeronave,flight.fecha).filter(w=>w.level==='danger').forEach(w=>{
      warnings.push('Aeronave '+flight.aeronave+': '+w.msg);
    });
  }
  if(!warnings.length)return true;
  return window.confirm('CONFIRMACIÓN REQUERIDA\nVuelo: '+fechaVista(flight.fecha)+'\n\n'+warnings.map(w=>'• '+w).join('\n')+'\n\n¿Confirmas guardar la programación con estas alertas?\nCancelar impide guardar el cambio.');
}


function dateAlertLevel(days){return days<0?'danger':days<=5?'orange':days<=30?'warn':'ok';}
function inspectionFill(hours,limit){const n=Number(hours||0);return n<=0?'fill-empty':n>=limit?'fill-danger':n>=limit-10?'fill-warn':'fill-ok';}

function plannerFlightLabel(f,r){
  if(r.end-r.start<45)return '<b class="planner-tiny-icon" aria-hidden="true">◷</b>';
  const start=escapeRecord(fmt12h(plannerTime(r.start))),end=escapeRecord(f.horaFin?fmt12h(f.horaFin):'Fin pendiente');
  return '<div class="planner-flight-times"><b class="planner-start">'+start+'</b><b class="planner-end">'+end+'</b></div><span class="planner-flight-pilot">'+escapeRecord(f.piloto||'Sin piloto')+'</span>';
}

function comparePendingAlerts(a,b){
  const dateA=Number.isFinite(a.dueDays)?a.dueDays:Infinity;
  const dateB=Number.isFinite(b.dueDays)?b.dueDays:Infinity;
  if(dateA!==dateB)return dateA<dateB?-1:1;
  const severity={danger:0,orange:1,warn:2};
  return (severity[a.type]??3)-(severity[b.type]??3);
}

function scheduleOffsetDate(base,offset){
  const date=new Date(base+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+offset);
  return date.toISOString().slice(0,10);
}
function selectScheduleOffset(offset){
  if(!Number.isInteger(offset)||offset<0||offset>3)return;
  const panel=document.getElementById('panel-horario-dia');
  const base=dailyScheduleDate().date;
  if(panel.dataset.scheduleBase!==base)renderDailySchedule();
  const target=scheduleOffsetDate(base,offset);
  if(target===panel.dataset.scheduleDate)return;
  if(target!==panamaISO()&&!window.confirm('¿Estás seguro de que quieres ver una fecha diferente a la de hoy?\n\nVer: '+scheduleWeekday(target)+' '+fechaVista(target)+'\nHoy: '+fechaVista(panamaISO())))return;
  panel.dataset.scheduleSelectedDate='';
  panel.dataset.dayOffset=String(offset);
  renderDailySchedule();
  panel.querySelector('[data-day-offset="'+offset+'"]')?.focus({preventScroll:true});
}

function selectScheduleDate(date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return;
  const parsed=new Date(date+'T12:00:00Z');
  if(Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)return;
  const panel=document.getElementById('panel-horario-dia');if(!panel)return;
  panel.dataset.scheduleSelectedDate=date;
  renderDailySchedule();
}

// Keep the existing tab nodes and their click/save handlers while grouping the fleet.
function organizeSidebar(){
 const group=document.createElement('details');group.id='sidebar-aircraft-group';group.className='sidebar-aircraft-group';
 const summary=document.createElement('summary');summary.className='sidebar-aircraft-toggle';summary.textContent='✈️ AERONAVES';
 const items=document.createElement('div');items.id='sidebar-aircraft-items';items.className='sidebar-aircraft-items';summary.setAttribute('aria-controls',items.id);
 group.append(summary,items);
 Array.from(sidebarEl.children).forEach(node=>{
  if(node.matches('.aircraft-tab[data-idx]')||(node.classList.contains('sidebar-group-title')&&['MONOMOTOR','MULTIMOTOR','HELICÓPTERO'].includes(node.textContent.trim())))items.appendChild(node);
 });
 adminHdr.remove();
 sidebarEl.replaceChildren(dailyScheduleTab,resumenTab,group,pilotosTab,itinerariosTab,escuelaTab,empresaTab,statsTab);
 // Students inserts its tab immediately after Itinerario when its module loads.
}
organizeSidebar();





function updateFlightAircraftPicker(){
 const select=document.getElementById('flight-ac'),button=document.querySelector('.flight-aircraft-picker');
 if(select&&button)button.textContent=select.value||'Elegir aeronave';
}
function openFlightAircraftPicker(){
 const select=document.getElementById('flight-ac');
 if(!select||select.disabled||(window.ROLE_VIEW&&!window.ROLE_VIEW.editable))return;
 closeDatePicker();
 const dialog=document.createElement('dialog');dialog.className='flight-aircraft-dialog';
 dialog.innerHTML='<div class="flight-aircraft-picker-heading"><strong>Seleccionar aeronave</strong><button type="button" class="record-btn" data-close aria-label="Cerrar">×</button></div><div class="flight-aircraft-options">'+Array.from(select.options).map((option,i)=>'<button type="button" data-option="'+i+'" aria-pressed="'+(option.value===select.value)+'" '+(option.disabled?'disabled':'')+'>'+escapeRecord(option.textContent)+'</button>').join('')+'</div>';
 dialog.addEventListener('click',event=>{
  const choice=event.target.closest('[data-option]');
  if(choice&&!choice.disabled){select.selectedIndex=Number(choice.dataset.option);select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));updateFlightAircraftPicker();dialog.close();}
  else if(event.target.closest('[data-close]'))dialog.close();
 });
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.appendChild(dialog);dialog.showModal();
}
document.getElementById('flight-ac')?.addEventListener('change',updateFlightAircraftPicker);
updateFlightAircraftPicker();


function flightPeople(){
 const school=previewData.school||{};
 return [...(Array.isArray(school.students)?school.students:[]).map(record=>({kind:'student',record})),...(Array.isArray(school.registry?.clients)?school.registry.clients:[]).map(record=>({kind:'client',record}))].filter(p=>p.record.id&&p.record.name).sort((a,b)=>a.record.name.localeCompare(b.record.name,'es'));
}
function flightPersonKey(p){return p.kind+':'+p.record.id;}
function resolveFlightPerson(){
 const input=document.getElementById('flight-student'),people=flightPeople();
 const chosen=people.find(p=>flightPersonKey(p)===input.dataset.personKey&&p.record.name===input.value.trim());
 if(input.dataset.personKey)return chosen||null;
 const matches=people.filter(p=>p.record.name.trim().toLocaleLowerCase('es')===input.value.trim().toLocaleLowerCase('es'));
 return matches.length===1?matches[0]:null;
}
function renderFlightPeople(){
 const input=document.getElementById('flight-student'),box=document.getElementById('flight-person-options');
 const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const q=normalize(input.value.trim()),people=flightPeople().filter(p=>normalize(p.record.name).includes(q));
 box.innerHTML=people.length?people.map((p,i)=>'<button type="button" data-person-index="'+i+'"><strong>'+escapeRecord(p.record.name)+'</strong><small>'+ (p.kind==='student'?'Estudiante':'Cliente')+(p.record.identity?' · '+escapeRecord(p.record.identity):'')+'</small></button>').join(''):'<p>No hay expedientes coincidentes.</p>';
 box.hidden=false;
 box.onclick=event=>{const button=event.target.closest('[data-person-index]');if(!button)return;const p=people[Number(button.dataset.personIndex)];if(!p)return;input.value=p.record.name;input.dataset.personKey=flightPersonKey(p);box.hidden=true;input.dispatchEvent(new Event('change',{bubbles:true}));};
}
document.addEventListener('pointerdown',event=>{const box=document.getElementById('flight-person-options'),input=document.getElementById('flight-student');if(box&&event.target!==input&&!box.contains(event.target))box.hidden=true;});
document.getElementById('flight-student')?.addEventListener('keydown',event=>{const box=document.getElementById('flight-person-options');if(event.key==='Escape')box.hidden=true;if(event.key==='ArrowDown'){event.preventDefault();if(box.hidden)renderFlightPeople();box.querySelector('button')?.focus();}});



setInterval(()=>{if(!document.hidden){buildResumen();updatePilotDropdown();window.PilotDossiers?.refresh();}},30000);

function personAge(birthDate,at=panamaISO()){const born=isoFecha(birthDate);if(!Number.isFinite(dayNumber(born))||born>at)return '';const years=Number(at.slice(0,4))-Number(born.slice(0,4))-(at.slice(5)<born.slice(5)?1:0);return years;}
