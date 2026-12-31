'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {directoryRows,listActiveUsers}=require('../functions/maintenance-users');

test('directorio de mecánicos incluye usuarios activos sin nombre de perfil y filtra cuentas deshabilitadas o unificadas',()=>{
 const rows=directoryRows([
  {uid:'pilot-1',email:'daniel@example.test'},
  {uid:'user-2',displayName:'Carlos Díaz'},
  {uid:'disabled-3',displayName:'Deshabilitado',disabled:true},
  {uid:'merged-4',displayName:'Cuenta secundaria'},
 ],{ 'user-2':{role:'Piloto'},'merged-4':{mergedInto:'primary-1'} },{},'director-1');
 assert.deepEqual(rows,[
  {id:'user-2',name:'Carlos Díaz',role:'Piloto'},
  {id:'pilot-1',name:'daniel',role:'Usuario'},
 ]);
});

test('consulta de mecánicos recorre todas las páginas de Firebase Auth usando únicamente usuarios ficticios',async()=>{
 const calls=[];const pages=[
  {users:[{uid:'uid-a',displayName:'Ana Piloto'}],pageToken:'next-page'},
  {users:[{uid:'uid-b',displayName:'Bruno Mecánico'}]},
 ];
 const auth={listUsers:async(limit,token)=>{calls.push([limit,token||null]);return pages[calls.length-1];}};
 const rows=await listActiveUsers(auth,{}, {},'director-fictional');
 assert.deepEqual(calls,[[100,null],[100,'next-page']]);
 assert.deepEqual(rows,[{id:'uid-a',name:'Ana Piloto',role:'Usuario'},{id:'uid-b',name:'Bruno Mecánico',role:'Usuario'}]);
});

test('accountRegistration enruta la consulta autenticada de mecánicos antes de rechazar operaciones desconocidas',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../functions/index.js'),'utf8'),handler=source.indexOf("if(action==='maintenance-users')"),fallback=source.indexOf("if(!['submit','status'].includes(action))");
 assert(handler>=0&&fallback>handler,'maintenance-users must have its own server action before the unknown-operation fallback');
 assert.match(source.slice(handler,fallback),/maintenanceUsers\.listActiveUsers\(getAuth\(\)/);
 assert.match(source.slice(handler,fallback),/res\.json\(\{users\}\);return;/);
});
