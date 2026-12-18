'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const createReader=require('../functions/dashboard-snapshot-cache');

function fakeDatabase(initial){
 let root=structuredClone(initial),fullReads=0,markerReads=0,delayFullReads=false;
 const db={ref(path){return {get(){
  if(path==='dashboard/operation'){
   markerReads++;
   return Promise.resolve({val:()=>root?.operation||null});
  }
  if(path==='dashboard'){
   fullReads++;
   const snapshot=structuredClone(root);
   return new Promise(resolve=>setTimeout(()=>resolve({val:()=>snapshot}),delayFullReads?10:0));
  }
  throw Error('Unexpected database path: '+path);
 }};}};
 return {db,counts:()=>({fullReads,markerReads}),replace(next){root=structuredClone(next);},delay(){delayFullReads=true;}};
}

test('downloads one dashboard snapshot per operation and returns isolated copies',async()=>{
 const fake=fakeDatabase({operation:'op-1',payload:'initial'}),read=createReader();
 const first=await read(fake.db);first.payload='mutated by caller';
 const second=await read(fake.db);
 assert.equal(second.payload,'initial');
 assert.deepEqual(fake.counts(),{fullReads:1,markerReads:2});
 fake.replace({operation:'op-2',payload:'updated'});
 const updated=await read(fake.db);
 assert.equal(updated.payload,'updated');
 assert.deepEqual(fake.counts(),{fullReads:2,markerReads:3});
});

test('coalesces concurrent cold reads for the same operation',async()=>{
 const fake=fakeDatabase({operation:'op-1',payload:'initial'}),read=createReader();fake.delay();
 const [first,second]=await Promise.all([read(fake.db),read(fake.db)]);
 assert.equal(first.payload,'initial');
 assert.equal(second.payload,'initial');
 assert.deepEqual(fake.counts(),{fullReads:1,markerReads:2});
});

test('a refreshed root can seed the cache after account synchronization',async()=>{
 const fake=fakeDatabase({operation:'op-1',payload:'initial'}),read=createReader();
 await read(fake.db);
 const refreshed={operation:'op-2',payload:'synced'};fake.replace(refreshed);read.remember(fake.db,refreshed);
 assert.equal((await read(fake.db)).payload,'synced');
 assert.deepEqual(fake.counts(),{fullReads:1,markerReads:2});
});
