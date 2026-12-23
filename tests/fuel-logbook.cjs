const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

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

test('la bitácora ofrece combustible agregado por defecto y la opción No se gaseó',()=>{
 const source=fs.readFileSync(path.join(root,'registro.js'),'utf8');
 assert.match(source,/field\('fuelGallons','Combustible agregado · galones','0\.00'/);
 assert.match(source,/<option value="no-refuel">No se gaseó<\/option>/);
 assert.match(source,/será obligatoria a partir del 1 de enero de 2027/i);
});
