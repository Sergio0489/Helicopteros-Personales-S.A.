'use strict';

const list=value=>Array.isArray(value)?value:[];
const normalizedEmail=value=>String(value||'').trim().toLowerCase();
const normalizedIdentity=value=>String(value||'').normalize('NFKC').toUpperCase().replace(/[^\p{L}\p{N}]/gu,'');
const refKey=ref=>String(ref?.kind||'')+':'+String(ref?.id||'');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function fail(message){throw Error(message);}

function validate(before,after,account){
 const oldClients=new Map(list(before?.school?.registry?.clients).map(row=>[String(row?.id||''),row]));
 const clients=new Map(list(after?.school?.registry?.clients).map(row=>[String(row?.id||''),row]));
 const changedExistingLinks=[...clients.values()].filter(client=>oldClients.has(String(client?.id||''))&&String(oldClients.get(String(client.id))?.pilotId||'')!==String(client?.pilotId||''));
 const oldLinks=before?.school?.identityLinks||{},links=after?.school?.identityLinks||{};
 const changedLinkKeys=new Set([...Object.keys(oldLinks),...Object.keys(links)].filter(key=>!same(oldLinks[key],links[key])));
 const newLinkedClients=[...clients.values()].filter(client=>client?.pilotId&&!oldClients.has(String(client.id||'')));
 if(!changedLinkKeys.size&&!newLinkedClients.length&&!changedExistingLinks.length)return;
 if(account?.role!=='Director')fail('Solo Dirección puede vincular un expediente de piloto con uno de cliente.');
 if(changedExistingLinks.length)fail('La vinculación piloto–cliente solo se puede crear al abrir un expediente nuevo.');
 if(!newLinkedClients.length)fail('La vinculación de personas no se puede modificar ni eliminar desde esta página.');
 const pilots=new Map(list(after?.pilotos).map(pilot=>[String(pilot?.id||''),pilot]));
 const expectedLinks=new Map();
 for(const client of newLinkedClients){
  const pilotId=String(client.pilotId),pilot=pilots.get(pilotId);
  if(!client.id||!pilot)fail('La vinculación debe apuntar a un piloto existente y a un cliente nuevo.');
  if(normalizedEmail(client.email)!==normalizedEmail(pilot.email)||normalizedIdentity(client.identity)!==normalizedIdentity(pilot.identity))fail('El correo y la identificación del cliente deben coincidir con el expediente del piloto.');
  const existing=Object.entries(oldLinks).find(([,link])=>list(link?.records).some(ref=>ref?.kind==='pilot'&&String(ref.id)===pilotId));
  const matching=Object.entries(links).filter(([,link])=>list(link?.records).some(ref=>ref?.kind==='pilot'&&String(ref.id)===pilotId)&&list(link?.records).some(ref=>ref?.kind==='client'&&String(ref.id)===String(client.id)));
  if(matching.length!==1)fail('La relación piloto–cliente debe guardarse en un único grupo de identidad.');
  const [linkKey]=matching[0];if(existing&&existing[0]!==linkKey)fail('Usa el grupo de identidad existente del piloto.');expectedLinks.set(linkKey,{pilotId,clientId:String(client.id),existing:existing?.[0]===linkKey});
 }
 if(changedLinkKeys.size!==expectedLinks.size)fail('Solo se permite agregar el cliente nuevo al grupo de identidad del piloto correspondiente.');
 for(const key of changedLinkKeys){
  const expected=expectedLinks.get(key),old=oldLinks[key],next=links[key];
  if(!expected||!next||!Array.isArray(next.records))fail('La vinculación de personas no se puede modificar ni eliminar desde esta página.');
  const oldRecords=list(old?.records),nextRecords=list(next.records),expectedRef={kind:'client',id:expected.clientId};
  if(old){
   const oldKeys=oldRecords.map(refKey),nextKeys=nextRecords.map(refKey);
   if(expected.pilotId!==String(oldRecords.find(ref=>ref?.kind==='pilot')?.id||'')||nextKeys.length!==oldKeys.length+1||oldKeys.some((ref,index)=>nextKeys[index]!==ref)||refKey(nextRecords.at(-1))!==refKey(expectedRef))fail('Solo se permite agregar el cliente nuevo sin cambiar los miembros del grupo existente.');
   const oldMetadata=Object.fromEntries(Object.entries(old).filter(([k])=>k!=='records')),nextMetadata=Object.fromEntries(Object.entries(next).filter(([k])=>k!=='records'));
   if(!same(oldMetadata,nextMetadata))fail('No se pueden cambiar los datos de un grupo de identidad existente.');
  }else{
   const refs=nextRecords.map(refKey);
   if(refs.length!==2||!refs.includes('pilot:'+expected.pilotId)||!refs.includes(refKey(expectedRef)))fail('El grupo nuevo solo puede contener el piloto y su cliente correspondiente.');
   if(Object.keys(next).some(k=>!['records','linkedAt'].includes(k)))fail('El grupo nuevo contiene campos no permitidos.');
  }
 }
 for(const client of newLinkedClients){
  const link=Object.values(links).find(row=>list(row?.records).some(ref=>ref?.kind==='pilot'&&String(ref.id)===String(client.pilotId))&&list(row?.records).some(ref=>ref?.kind==='client'&&String(ref.id)===String(client.id)));
  if(!link)fail('La vinculación del cliente con el piloto no quedó completa.');
 }
}

module.exports={validate};
