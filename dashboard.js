Warning: truncated output (original token count: 72936)
Total output lines: 4165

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
window.HPInventoryCommit=async next=>{const beforeEventIds=new Set((previewData.inventory?.catalogEvents||[]).map(event=>event?.id));const saved=await commitPreview(next);if(!saved)throw Error('No se pudo guardar el inventario. Revisa la conexión e intenta de nuevo.');syncMergedCatalogMaintenanceState(next,beforeEventIds);return true;};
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
            <div id="pb-5…54936 tokens truncated…1900&&y<=9999){dateView=y+'-'+String(m).padStart(2,'0');drawDatePicker();}};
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
