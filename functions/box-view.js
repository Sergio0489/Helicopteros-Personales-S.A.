'use strict';
const {catalog,permissions,normalize,aircraftAllowed}=require('./boxes');
const {boxFor,allowed}=require('./box-write');
const {nativeView}=require('./native-view');
const {report:monthlyReport}=require('./monthly-winners');
const {visiblePages}=require('./access');
const clone=v=>JSON.parse(JSON.stringify(v));
function filterTree(value,path,data,test){
 if(value===null||typeof value!=='object')return test(path)?value:undefined;
 const out=Array.isArray(value)?[]:{};
 for(const [key,v]of Object.entries(value)){const found=filterTree(v,[...path,key],data,test);if(found!==undefined)out[key]=found;}
 if(Array.isArray(value)){if(!out.some(v=>v!==undefined))return undefined;return out.map(v=>v??{});}
 if(!Object.keys(out).length)return test(path)?{}:undefined;
 if(value.id!==undefined)out.id=value.id;
 return out;
}
function merge(a,b){if(b===undefined)return a;if(!a||typeof a!=='object'||!b||typeof b!=='object')return b;if(Array.isArray(b)){if(!Array.isArray(a))return b;const out=a.slice();b.forEach((v,i)=>{const j=v?.id!=null?out.findIndex(x=>x?.id===v.id):i;if(j<0)out.push(v);else out[j]=merge(out[j],v);});return out;}const out={...a};for(const k of Object.keys(b))out[k]=merge(out[k],b[k]);return out;}
function projectedPath(projection,source,path){
 let shown=projection,original=source;
 for(const part of path){
  if(Array.isArray(original)&&Array.isArray(shown)&&/^\d+$/.test(String(part))){
   const row=original[Number(part)],index=row?.id==null?Number(part):shown.findIndex(item=>String(item?.id)===String(row.id));
   if(index<0)return false;original=row;shown=shown[index];
  }else{original=original?.[part];shown=shown?.[part];}
  if(shown===undefined)return false;
 }
 return shown!==undefined;
}
function boxView(data,account,rawPolicy,page){
 data=require('./company').project(data);
 const policy=normalize(rawPolicy),base=nativeView(data,account,policy,page);
 if(page==='estadisticas'&&permissions(policy,page,'winners').view)base.monthlyWinners=monthlyReport(data);
 if(page==='estudiantes'&&account.role==='Estudiante'&&permissions(policy,page,'account').view){return {...base,policy,boxes:policy[page].boxes,editable:false,ownStatement:true};}
 const fine=filterTree(base.data,[],base.data,path=>{const pair=boxFor(path,base.data);if(page==='pendientes'&&path[0]==='school'&&path[1]==='information')return ['certificates','certificatesEmpty'].includes(path[2]);if(page==='estudiantes'&&permissions(policy,'estudiantes','rates').view&&path[0]==='inventory'&&['items','movements'].includes(path[1]))return true;if(pair?.[0]==='inventario'&&pair?.[1]==='costs')return allowed(policy,path,base.data,'view');if(!pair||pair[0]!==page)return true;return allowed(policy,path,base.data,'view');})||{};
 if(page==='horario'){fine.itinerarios=(fine.itinerarios||[]).filter(f=>aircraftAllowed(policy,f.aeronave));return {...base,data:fine,policy,boxes:policy[page]?.boxes||{},editable:false};}
 // Include editable source records only when this role has explicit view access to them.
 const sources=clone(data);delete sources.undoFleet;if(sources.school)delete sources.school.paymentReceiverNames;
 if(account.role==='Piloto'){
  const own=account.syncStatus==='matched'&&account.recordKind==='pilot'?account.recordId:null;
  sources.pilotos=(sources.pilotos||[]).filter(p=>own&&p.id===own);
 }
 if(account.role==='Administrativo'&&sources.school){sources.school.personnel=(sources.school.personnel||[]).filter(p=>account.syncStatus==='matched'&&account.recordKind==='personnel'&&p.id===account.recordId&&p.authUid===account.uid);}
 if(account.role==='Estudiante'){
  sources.school ||= {};sources.school.students=(sources.school.students||[]).filter(p=>account.recordKind==='student'&&account.syncStatus==='matched'&&p.id===account.recordId);
  sources.pilotos=[];sources.itinerarios=[];
  sources.school.registry ||= {};sources.school.registry.clients=(sources.school.registry.clients||[]).filter(p=>account.recordKind==='client'&&account.syncStatus==='matched'&&p.id===account.recordId);
  const own=account.syncStatus==='matched'?account.recordKind+':'+account.recordId:null;
  sources.school.registry.entries=(sources.school.registry.entries||[]).filter(e=>own===e.personKind+':'+e.personId);
  sources.school.registry.deletedEntries=[];sources.school.deletedStudents=[];
  sources.school.paymentReceipts=(sources.school.paymentReceipts||[]).filter(r=>r.personKey===own);
  sources.school.balanceAlertDismissals=Object.fromEntries(Object.entries(sources.school.balanceAlertDismissals||{}).filter(([key])=>key===own));
 }
 // Inicio needs the same explicitly authorized, minimal fields as the pages
 // exposed by the user's role so its local search can index those pages.
 // Other pages may receive only cross-page context already projected above.
 const visible=filterTree(sources,[],sources,path=>{const pair=boxFor(path,sources);return pair?.[0]===page?allowed(policy,path,sources,'view'):projectedPath(fine,sources,path);})||{};
 return {...base,data:merge(fine,visible),policy,boxes:policy[page]?.boxes||{},editable:Object.values(policy[page]?.boxes||{}).some(b=>b.edit)};
}
function homeSearchIndex(data,account,rawPolicy){
 const policy=normalize(rawPolicy),pages=visiblePages(policy);let projection={};
 for(const {id}of pages)projection=merge(projection,boxView(data,account,policy,id).data);
 return require('../home-search-model').build(projection,{pages,policy});
}
module.exports={boxView,homeSearchIndex};

