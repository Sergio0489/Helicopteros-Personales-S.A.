const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Accounting=require('../functions/aircraft-accounting.js');

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('las tarifas se administran desde la página central, sin duplicados en aeronaves',()=>{
 const students=read('students.js'),dashboard=read('dashboard.js'),boxes=read('functions/boxes.js'),css=read('students.css');
 assert.doesNotMatch(students,/school-aircraft-rate|school-tab-rate|decorateAircraftPanel|decorateRates/);
 assert.ok(!dashboard.includes('School?.decorateAircraftPanel'));
 assert.ok(!boxes.includes('Tarifa de la aeronave')&&!boxes.includes('school-aircraft-rate'));
 assert.ok(boxes.includes("['rates','Tarifas de aeronaves y servicios','Tarifas de aeronaves'"));
 assert.ok(students.includes('handlers={rate:()=>editRate(b.dataset.reg)'), 'la edición permanece accesible desde Tarifas');
 assert.doesNotMatch(css,/school-aircraft-rate|school-tab-rate/);
 assert.match(css,/school-aircraft-fuel-prices \.school-aircraft-expense-row\{display:flex;justify-content:flex-start/,'fuel price stays next to its type rather than at the far edge of the card');
});

test('las páginas y vistas por cargo solicitan las versiones nuevas de caché',()=>{
 const version='20261231-fuel-maintenance-routes-1',formVersion='20261231-maintenance-name-text-1',cssVersion='20261231-maintenance-picker-2',html=read('index.html'),cloud=read('cloud.js'),roleView=read('role-main-view.js');
 for(const file of ['cloud.js','role-main-view.js'])assert.ok(html.includes(file+'?v='+formVersion));
 for(const file of ['functions/aircraft-accounting.js','students.js'])assert.ok(cloud.includes(file+'?v='+version));
 assert.ok(cloud.includes('registro.js?v='+formVersion));
 for(const file of ['functions/aircraft-accounting.js','students.js'])assert.ok(roleView.includes("'"+file+"':'"+version+"'"));
 assert.ok(roleView.includes("'registro.js':'"+formVersion+"'"));
 assert.ok(html.includes('students.css?v='+cssVersion)&&roleView.includes("'students.css':'"+cssVersion+"'"),'leave unchanged mobile styles on their existing cache key');
 assert.match(roleView,/add\(aircraftAccounting\);add\(students\);add\(registro\)/,'las vistas por cargo cargan el calculador antes de Bitácora');
});

test('el formulario pregunta fecha y hora de vigencia solo cuando se modifica una tarifa existente',()=>{
 const students=read('students.js');
 assert.match(students,/type="datetime-local" name="rateEffectiveAt"/);
 assert.match(students,/Fecha y hora de vigencia · Panamá \(UTC-5\)/);
 assert.match(students,/Elige una fecha y hora de vigencia válidas en hora de Panamá/);
 assert.match(students,/rateEverConfigured\(record,type\)/);
 assert.match(students,/Confirma la vigencia de las tarifas de/);
 assert.match(students,/tarifa nueva/);
 const names=['panamaDateTimeValue','panamaEffectiveInstant','panamaDateTimeLabel'],fragments=names.map(name=>students.match(new RegExp('function '+name+'\\([\\s\\S]*?\\n\\}'))?.[0]);
 assert.ok(fragments.every(Boolean),'se deben convertir las fechas con zona fija Panamá');
 const context={Intl,Date,module:{exports:{}}};vm.runInNewContext(fragments.join('\n')+'\nmodule.exports={panamaDateTimeValue,panamaEffectiveInstant,panamaDateTimeLabel};',context);
 assert.equal(context.module.exports.panamaDateTimeValue(new Date('2026-12-20T17:30:00.000Z')),'2026-12-20T12:30');
 assert.equal(context.module.exports.panamaEffectiveInstant('2026-12-20T12:30'),'2026-12-20T17:30:00.000Z');
 assert.equal(context.module.exports.panamaEffectiveInstant('2026-02-30T12:30'),null);
});

test('las consultas del editor y las sesiones de curso usan el objeto school y la vigencia efectiva',()=>{
 const students=read('students.js'),extract=name=>{const fragment=students.match(new RegExp('function '+name+'\\([\\s\\S]*?\\n\\}'))?.[0];assert.ok(fragment,'falta '+name);return fragment;};
 const context={module:{exports:{}},window:{HPAircraftAccounting:Accounting},fleet:[{reg:'HP-1907'}],aircraftAccountingKey:value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase()};
 vm.runInNewContext(extract('configuredAircraftRate')+'\n'+extract('courseSessionRate')+'\nmodule.exports={configuredAircraftRate,courseSessionRate};',context);
 const scheduled=Accounting.applyRateChanges({serviceRatesCents:{instruction:22000}},[{id:'rate-fictional',serviceType:'instruction',amountCents:26000,effectiveAt:'2026-12-21T15:00:00.000Z'}],{createdAt:'2026-12-20T14:00:00.000Z'});
 const school={rates:{'HP-1907':{serviceRatesCents:{instruction:22000},...scheduled},RPA:{cents:9000}}},api=context.module.exports;
 assert.equal(api.configuredAircraftRate(school,'HP-1907','instruction','2026-12-20T14:00:00.000Z'),22000);
 assert.equal(api.courseSessionRate(school,{id:'HP-1907'},'2026-12-21T15:00:00.000Z'),26000);
 assert.equal(api.courseSessionRate(school,{id:'RPA'},'2026-12-21T15:00:00.000Z'),9000);
 assert.equal(api.courseSessionRate(school,{id:'HP-1907'},'2026-12-21T14:59:59.999Z'),22000);
});
