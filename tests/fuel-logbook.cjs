const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {createHarness,fixture,form}=require('./helpers/registro-dual-harness.cjs');

const root=path.resolve(__dirname,'..');
const access=require(path.join(root,'functions/pilot-flight-access.js'));

test('la captura de combustible es opcional hasta el 1 de enero de 2027 y se valida en hora Panamá',()=>{
 assert.doesNotThrow(()=>access.validateFuelEntry({bookStatus:'flown'},Date.parse('2026-12-31T15:00:00Z')));
 assert.throws(()=>access.validateFuelEntry({bookStatus:'flown'},Date.parse('2027-01-01T05:00:00Z')),/obligatorio desde el 1 de enero de 2027/);
 assert.doesNotThrow(()=>access.validateFuelEntry({bookStatus:'flown',fuelStatus:'refueled',fuelGallons100:1550},Date.parse('2027-01-01T05:00:00Z')));
 assert.doesNotThrow(()=>access.validateFuelEntry({bookStatus:'flown',fuelStatus:'no-refuel',fuelGallons100:0},Date.parse('2027-01-01T05:00:00Z')));
 assert.throws(()=>access.validateFuelEntry({bookStatus:'flown',fuelStatus:'no-refuel',fuelGallons100:100},Date.parse('2027-01-01T05:00:00Z')),/debe tener 0.00 galones/);
 assert.doesNotThrow(()=>access.validateFuelEntry({bookStatus:'cancelled'},Date.parse('2027-01-01T05:00:00Z')));
});

test('el promedio usa gaseos registrados y todas las horas de vuelo, incluso las sin gaseo o históricas',()=>{
 const source=fs.readFileSync(path.join(root,'dashboard.js'),'utf8');
 const start=source.indexOf('function calculateFuelStatistics(');
 const end=source.indexOf('\nfunction renderFuelStatistics()',start);
 assert.ok(start>=0&&end>start,'Debe existir la función pura de cálculo de estadísticas de combustible.');
 const calculate=vm.runInNewContext(source.slice(start,end)+'\ncalculateFuelStatistics;',{Intl,Map,Number,String});
 const result=calculate([
  {aircraft:'HP-1784',bookStatus:'flown',hours100:200,fuelStatus:'refueled',fuelGallons100:1000},
  {aircraft:'HP-1784',bookStatus:'flown',hours100:100,fuelStatus:'no-refuel',fuelGallons100:0},
  {aircraft:'HP-1784',hours100:150},
  {aircraft:'HP-1784',bookStatus:'cancelled',hours100:900,fuelStatus:'refueled',fuelGallons100:500},
  {aircraft:'HP-1784',bookStatus:'flown',hours100:800,fuelStatus:'refueled',fuelGallons100:400,voidedAt:'2026-12-20T00:00:00Z'},
  {aircraft:'RPA',bookStatus:'flown',hours100:700,fuelStatus:'refueled',fuelGallons100:400}
 ],[{reg:'HP-1784'},{reg:'RPA'}]);
 assert.equal(result.ordered.length,1);
 assert.equal(result.ordered[0].flightHours100,450);
 assert.equal(result.ordered[0].gallons100,1000);
 assert.equal(result.ordered[0].refuels,1);
 assert.equal(result.ordered[0].noRefuel,1);
 assert.equal(result.ordered[0].unreported,1);
 assert.equal(result.ordered[0].gallons100/result.ordered[0].flightHours100,1000/450);
});

test('la casilla única distingue galones, ausencia de gaseo y dato pendiente',()=>{
 const h=createHarness(),base=fixture();
 const read=fuelGallons=>h.prepareRegistration(base,form(base,{fuelGallons}),'fuel').entry;
 for(const [value,status,amount] of [['12.75','refueled',1275],['15,5','refueled',1550],['.01','refueled',1],['No se gaseó','no-refuel',0],['','unreported',0],['0.00','unreported',0]]){
  const entry=read(value);
  assert.deepEqual([entry.fuelStatus,entry.fuelGallons100],[status,amount]);
  access.validateFuelEntry(entry,Date.parse('2026-12-24T14:00:00Z'));
 }
 for(const value of ['-1','0.001','100000','1,2.3','1e3','No sé','12 galones'])assert.throws(()=>read(value),/galones/);
 assert.throws(()=>h.prepareRegistration(base,form(base,{fuelGallons:'12',fuelStatus:'no-refuel'}),'conflict'),/No se gaseó/);
});

test('el reporte de combustible respeta permiso de estadísticas generales y excluye registros cancelados',()=>{
 const {nativeView}=require(path.join(root,'functions/native-view.js'));
 const {normalize}=require(path.join(root,'functions/boxes.js'));
 const data={school:{registry:{entries:[
  {id:'fake-flown',aircraft:'HP-1784',bookStatus:'flown',hours100:100,fuelStatus:'refueled',fuelGallons100:250},
  {id:'fake-cancelled',aircraft:'HP-1784',bookStatus:'cancelled',hours100:100,fuelStatus:'refueled',fuelGallons100:999}
 ]}}};
 const account={role:'Gerente'};
 const winnersOnly=normalize({estadisticas:{actions:{view:true},boxes:{winners:{view:true}}}});
 const winnersView=nativeView(data,account,winnersOnly,'estadisticas').data;
 assert.equal(winnersView.school.registry.entries.some(entry=>'fuelGallons100' in entry),false,'sin el cuadro general no se proyectan cantidades de combustible');
 const generalStats=normalize({estadisticas:{actions:{view:true},boxes:{monthly:{view:true}}}});
 const statsView=nativeView(data,account,generalStats,'estadisticas').data;
 assert.deepEqual(statsView.school.registry.entries.map(entry=>[entry.bookStatus,entry.fuelGallons100]),[['flown',250],['cancelled',999]]);
 const dashboard=fs.readFileSync(path.join(root,'dashboard.js'),'utf8');
 const start=dashboard.indexOf('function calculateFuelStatistics('),end=dashboard.indexOf('\nfunction renderFuelStatistics()',start);
 const calculate=vm.runInNewContext(dashboard.slice(start,end)+'\ncalculateFuelStatistics;',{Intl,Map,Number,String});
 const result=calculate(statsView.school.registry.entries,[{reg:'HP-1784'}]).ordered[0];
 assert.equal(result.flightHours100,100,'bookStatus se proyecta para descartar vuelos cancelados');
 assert.equal(result.gallons100,250);
 assert.ok(dashboard.includes('escapeRecord(row.reg)'), 'el identificador de aeronave debe escapar HTML antes de insertarse en la página de Dirección');
 assert.ok(dashboard.includes('const row=rows.get(key);if(!row)continue;'),'las bitácoras con matrícula no registrada no deben crear filas de estadísticas');
});

test('una corrección de piloto no puede guardar una matrícula arbitraria en su bitácora',()=>{
 const before={fleet:{HP_1784:{}},pilotos:[{id:'pilot-fake',nombre:'Piloto Ficticio'}],school:{registry:{entries:[{id:'flight-fake',pilot:'Piloto Ficticio',pilotId:'pilot-fake',aircraft:'HP-1784',charge:false,serviceType:'instruction',hours100:100}]}}};
 const after=structuredClone(before);after.school.registry.entries[0].aircraft='<img src=x onerror=alert(1)>';
 assert.throws(()=>access.applyPilotRates(before,after,{role:'Piloto',syncStatus:'matched',recordKind:'pilot',recordId:'pilot-fake'}),/coincidir con una matrícula registrada/);
});
