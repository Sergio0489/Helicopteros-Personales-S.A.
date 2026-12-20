const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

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
 const version='20261220-aircraft-tariffs-central-1',html=read('index.html'),cloud=read('cloud.js'),roleView=read('role-main-view.js');
 for(const file of ['students.css','functions/boxes.js','role-main-view.js'])assert.ok(html.includes(file+'?v='+version));
 for(const file of ['dashboard.js','students.js'])assert.ok(cloud.includes(file+'?v='+version));
 for(const file of ['dashboard.js','students.css','functions/boxes.js','students.js'])assert.ok(roleView.includes("'"+file+"':'"+version+"'"));
});
