'use strict';

function createDashboardSnapshotReader(){
 let cachedDb=null,cachedOperation=null,cachedJson=null,inFlight=null;
 function remember(db,root){
  if(!root||typeof root!=='object'){
   cachedDb=null;cachedOperation=null;cachedJson=null;return;
  }
  cachedDb=db;cachedOperation=root.operation||null;cachedJson=JSON.stringify(root);
 }
 async function read(db){
  const operation=(await db.ref('dashboard/operation').get()).val()||null;
  if(cachedDb===db&&cachedJson!==null&&cachedOperation===operation)return JSON.parse(cachedJson);
  if(inFlight?.db===db&&inFlight.operation===operation){
   const json=await inFlight.promise;
   return json===null?null:JSON.parse(json);
  }
  const load={db,operation,promise:null};
  load.promise=(async()=>{
   const root=(await db.ref('dashboard').get()).val()||null;
   remember(db,root);
   return root?JSON.stringify(root):null;
  })();
  inFlight=load;
  try{
   const json=await load.promise;
   return json===null?null:JSON.parse(json);
  }finally{
   if(inFlight===load)inFlight=null;
  }
 }
 read.remember=remember;
 return read;
}

module.exports=createDashboardSnapshotReader;
