const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');

test('las tarifas se administran desde la página central, sin duplicados en aeronaves',()=>{
 const students=read('students.js'),dashboard=read('dashboard.js'),boxes=read('functions/boxes.js'),css=read('students.css');
 assert.doesNotMatch(students,/school-aircraft-rate|school-tab-rate|decorateAircraftPanel|decorateRates/);
 assert.doesNotMatch(dashboard,/School\\?\\.decorateAircraftPanel/);
 assert.doesNotMatch(boxes,/Tarifa de la aeronave|school-aircraft-rate/);
 assert.match(boxes,/\\['rates','Tarifas de aeronaves y servicios','Tarifas de aeronaves'/);
 assert.match(students,/handlers=\\{rate:\\(\\)=>editRate\\(b\\.dataset\\.reg\\)/,'la edición permanece accesible desde Tarifas');
 assert.doesNotMatch(css,/school-aircraft-rate|school-tab-rate/);
});

test('las páginas y vistas por cargo solicitan las versiones nuevas de caché',()=>{
 const version='20261220-aircraft-tariffs-central-1',html=read('index.html'),cloud=read('cloud.js'),roleView=read('role-main-view.js');
 assert.match(html,new RegExp('students\\\\.css\\\\?v='+version));
 assert.match(html,new RegExp('functions/boxes\\\\.js\\\\?v='+version));
 assert.match(html,new RegExp('role-main-view\\\\.js\\\\?v='+version));
 assert.match(cloud,new RegExp('dashboard\\\\.js\\\\?v='+version));
 assert.match(cloud,new RegExp('students\\\\.js\\\\?v='+version));
 for(const file of ['dashboard.js','students.css','functions/boxes.js','students.js'])assert.match(roleView,new RegExp("'"+file.replace('.','\\\\.')+"':'"+version+"'"));
});
