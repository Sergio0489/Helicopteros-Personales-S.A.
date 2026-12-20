const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('las tarifas se administran desde la página central, sin duplicados en aeronaves',()=>{
 const students=read('students.js'),dashboard=read('dashboard.js'),boxes=read('functions/boxes.js'),css=read('students.css');
 assert.doesNotMatch(students,/school-aircraft-rate|school-tab-rate|decorateAircraftPanel|decorateRates/);
 assert.ok(!dashboard.includes('School?.decorateAircraftPanel'));
 assert.ok(!boxes.includes('Tarifa de la aeronave')&&!boxes.includes('school-aircraft-rate'));
 assert.ok(boxes.includes("['rates','Tarifas de aeronaves y servicios','Tarifas de aeronaves'"));
 assert.ok(students.includes('handlers={rate:()=>editRate(b.dataset.reg)'), 'la edición permanece accesible desde Tarifas');
 assert.doesNotMatch(css,/school-aircraft-rate|school-tab-rate/);
});

test('las páginas y vistas por cargo solicitan las versiones nuevas de caché',()=>{
 const version='20261220-aircraft-rate-effective-1',html=read('index.html'),cloud=read('cloud.js'),roleView=read('role-main-view.js');
 for(const file of ['cloud.js','role-main-view.js'])assert.ok(html.includes(file+'?v='+version));
 for(const file of ['functions/aircraft-accounting.js','students.js','registro.js'])assert.ok(cloud.includes(file+'?v='+version));
 for(const file of ['functions/aircraft-accounting.js','students.js','registro.js'])assert.ok(roleView.includes("'"+file+"':'"+version+"'"));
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
