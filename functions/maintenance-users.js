'use strict';

function directoryRows(authUsers,accounts={},userProfiles={},directorUid=''){
 return (Array.isArray(authUsers)?authUsers:[]).flatMap(user=>{
  const uid=String(user?.uid||''),account=accounts?.[uid]||{};
  if(!uid||user.disabled||account.mergedInto)return [];
  const name=String(account.profile?.name||userProfiles?.[uid]?.name||user.displayName||String(user.email||'').split('@')[0]||'').trim();
  if(!name)return [];
  return [{id:uid,name,role:uid===directorUid?'Director':String(account.role||'Usuario')}];
 }).sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'})||a.id.localeCompare(b.id));
}

async function listActiveUsers(auth,accounts={},userProfiles={},directorUid=''){
 const authUsers=[];let pageToken;
 do{
  const page=await auth.listUsers(100,pageToken);
  authUsers.push(...(Array.isArray(page?.users)?page.users:[]));
  pageToken=page?.pageToken||undefined;
 }while(pageToken);
 return directoryRows(authUsers,accounts,userProfiles,directorUid);
}

module.exports={directoryRows,listActiveUsers};
