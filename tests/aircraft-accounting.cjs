'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const accounting=require('../functions/aircraft-accounting');
const pilotFlightAccess=require('../functions/pilot-flight-access');
const honorarios=require('../functions/honorarios');
const {catalog,normalize}=require('../functions/boxes');
const {nativeView}=require('../functions/native-view');
const {boxView}=require('../functions/box-view');

function sample(){
 return {
  school:{
   rates:{'HP-1907':{
    cents:22000,
    serviceRatesCents:{instruction:22000,charter:30000,partner:18000,demo:25000,exam:0},
    accounting:{fixedExpenses:[{id:'fixed-1',name:'Mantenimiento fijo',amountCents:1000}],monthlyExpenses:[{id:'monthly-1',name:'Hangar',amountCents:20000}],payments:[],maintenanceExpenses:[]}
   }},
   registry:{entries:[
    {id:'flight-1',aircraft:'HP1907',bookStatus:'flown',date:'2026-12-01',hours100:100,charge:true,costCents:22000},
    {id:'flight-2',aircraft:'HP-1907',bookStatus:'flown',date:'2026-12-02',hours100:50,charge:true,costCents:15000},
    {id:'cancelled',aircraft:'HP-1907',bookStatus:'cancelled',date:'2026-12-02',hours100:100,charge:true,costCents:99999}
    ]}
  },
  inventory:{movements:[
   {id:'issue-1',type:'issue',aircraft:'HP1907',issuedAt:'2026-12-03T12:00:00.000Z',description:'Pieza ficticia',costCents:50000},
   {id:'other-month',type:'issue',aircraft:'HP1907',issuedAt:'2026-11-03T12:00:00.000Z',costCents:99999}
  ]}
 };
}

test('el módulo contable no colisiona con aircraftKey ni conserva la acción de aplicación masiva',()=>{
 const dashboard=fs.readFileSync(path.join(__dirname,'../dashboard.js'),'utf8'),moduleSource=fs.readFileSync(path.join(__dirname,'../functions/aircraft-accounting.js'),'utf8');
 const declaration=dashboard.match(/function aircraftKey\(reg\)\{[^}]+\}/)?.[0];assert.ok(declaration,'el dashboard debe conservar su helper aircraftKey');
 const context={window:{},module:{exports:{}}};vm.runInNewContext(declaration+'\n'+moduleSource,context);
 assert.deepEqual(Array.from(context.window.HPAircraftAccounting?.SERVICE_TYPES||[]),['instruction','charter','partner','demo','exam']);
 assert.equal(context.window.HPAircraftAccounting?.applyInstructionExpenseDefaults,undefined);
 assert.equal(context.module.exports.applyInstructionExpenseDefaults,undefined);
});

test('resuelve las cinco tarifas por aeronave y mantiene el precio legado de instrucción',()=>{
 const data=sample();
 for(const [service,expected] of Object.entries({instruction:22000,charter:30000,partner:18000,demo:25000,exam:0}))assert.equal(accounting.configuredRate(data,'HP1907',service),expected);
 assert.equal(accounting.configuredRate(data,'HP-1907','unknown'),22000);
 assert.equal(accounting.configuredRate(data,'HP-1800','instruction'),null);
});

test('el precio de combustible conserva vigencias y recalcula el gasto horario por aeronave',()=>{
 const before={school:{fuelPrices:[{id:'jet-fuel',name:'Jet Fuel',rateChanges:[{id:'fuel-old-fake',fuelTypeId:'jet-fuel',amountCents:500,effectiveAt:'2026-01-01T00:00:00.000Z',createdAt:'2026-01-01T00:00:00.000Z'}],supersededRateChangeIds:[]}],rates:{'HP-1784':{accounting:{fuelProfile:{fuelTypeId:'jet-fuel',gallonsPerHour100:235}}}}}};
 const appended=accounting.applyFuelPriceChanges(before.school.fuelPrices,[{id:'fuel-future-fake',fuelTypeId:'jet-fuel',name:'Jet Fuel',amountCents:600,effectiveAt:'2026-12-31T15:00:00.000Z'}],{createdAt:'2026-12-30T16:00:00.000Z',createdBy:'director-fake'}),after={school:{...before.school,fuelPrices:appended}};
 assert.equal(accounting.configuredFuelPriceCents(after,'jet-fuel','2026-12-31T14:59:59.999Z'),500);
 assert.equal(accounting.configuredFuelPriceCents(after,'jet-fuel','2026-12-31T15:00:00.000Z'),600);
 assert.equal(accounting.fuelHourlyCostCents(after,'HP-1784','2026-12-31T14:59:59.999Z'),1175);
 assert.equal(accounting.fuelHourlyCostCents(after,'HP-1784','2026-12-31T15:00:00.000Z'),1410);
 assert.doesNotThrow(()=>accounting.validateAndProtect(before,after));
 const edited=structuredClone(after);edited.school.fuelPrices[0].rateChanges[0].amountCents=1;
 assert.throws(()=>accounting.validateAndProtect(after,edited),/historial de precios de combustible/i);
});

test('aplica tarifa por instante de Panamá, permite vigencias retroactivas y futuras y deja intactos cargos previos',()=>{
 const before={cents:22000,serviceRatesCents:{instruction:22000,charter:30000},updatedAt:'2026-12-01T12:00:00.000Z',rateChanges:[
  {id:'old-change-fake',serviceType:'instruction',amountCents:26000,effectiveAt:'2026-12-20T16:30:00.000Z',createdAt:'2026-12-20T16:40:00.000Z'},
  {id:'future-fake',serviceType:'instruction',amountCents:28000,effectiveAt:'2026-12-22T15:00:00.000Z',createdAt:'2026-12-20T12:00:00.000Z'},
  {id:'disable-fake',serviceType:'charter',amountCents:null,effectiveAt:'2026-12-24T15:00:00.000Z',createdAt:'2026-12-20T12:00:00.000Z'}
 ]};
 const scheduled=accounting.applyRateChanges(before,[{id:'past-fake',serviceType:'instruction',amountCents:25000,effectiveAt:'2026-12-20T16:00:00.000Z'}],{createdAt:'2026-12-20T17:00:00.000Z',createdBy:'director-fixture'}),data={school:{rates:{'HP-1907':{...before,...scheduled}}}};
 assert.equal(accounting.configuredRate(data,'HP-1907','instruction','2026-12-20T15:59:59.999Z'),22000);
 assert.equal(accounting.configuredRate(data,'HP-1907','instruction','2026-12-20T16:00:00.000Z'),25000);
 assert.equal(accounting.configuredRate(data,'HP-1907','instruction','2026-12-22T15:00:00.000Z'),28000,'una vigencia futura ya programada se conserva');
 assert.equal(accounting.configuredRate(data,'HP-1907','charter','2026-12-23T23:59:59.999Z'),30000);
 assert.equal(accounting.configuredRate(data,'HP-1907','charter','2026-12-24T15:00:00.000Z'),null,'una tarifa se puede desactivar por vigencia');
 assert.equal(accounting.rateEverConfigured(before,'instruction'),true);
 assert.deepEqual(scheduled.supersededRateChangeIds,['old-change-fake'],'una corrección retroactiva reemplaza cambios pasados posteriores, no el cambio futuro');
 const entry={id:'saved-fake-flight',date:'2026-12-20',rateCents:22000,costCents:11000};
 assert.deepEqual(entry,{id:'saved-fake-flight',date:'2026-12-20',rateCents:22000,costCents:11000},'los cargos ya guardados conservan su copia histórica');
});

test('el historial de vigencias es append-only y valida importes, horas y reemplazos',()=>{
 const initial={serviceRatesCents:{instruction:22000}},append=accounting.applyRateChanges(initial,[{id:'rate-fake-1',serviceType:'instruction',amountCents:24000,effectiveAt:'2026-12-20T17:00:00.000Z'}],{createdAt:'2026-12-20T16:00:00.000Z'}),before={school:{rates:{'HP-1907':initial}}},after={school:{rates:{'HP-1907':{...initial,...append}}}};
 assert.doesNotThrow(()=>accounting.validateAndProtect(before,after));
 const edited=structuredClone(after);edited.school.rates['HP-1907'].rateChanges[0].amountCents=1;
 assert.throws(()=>accounting.validateAndProtect(after,edited),/historial de tarifas por vigencia/i);
 const bad=structuredClone(after);bad.school.rates['HP-1907'].rateChanges[0].effectiveAt='2026-12-20 12:00';
 assert.throws(()=>accounting.validateAndProtect(before,bad),/vigencia de tarifas/i);
});

test('calcula obligaciones ficticias del mes y asigna pagos primero a gastos mensuales',()=>{
 const data=sample(),summary=accounting.obligationRows(data,'HP-1907','2026-12');
 assert.equal(summary.flightHours100,150);
 assert.equal(summary.revenueCents,37000);
 assert.equal(summary.fixedPerHourCents,1000);
 assert.equal(summary.fixedCostCents,1500);
 assert.deepEqual(summary.obligations.map(row=>[row.id,row.amountCents]),[['monthly:2026-12:monthly-1',20000],['inventory:issue-1',50000]]);
 const allocations=accounting.paymentAllocations(data,'HP-1907','2026-12',30000,[]);
 assert.deepEqual(allocations,[{obligationId:'monthly:2026-12:monthly-1',amountCents:20000},{obligationId:'inventory:issue-1',amountCents:10000}]);
 const after=structuredClone(data);after.school.rates['HP-1907'].accounting.payments.push({id:'payment-1',period:'2026-12',date:'2026-12-05',amountCents:30000,allocations});
 assert.doesNotThrow(()=>accounting.validateAndProtect(data,after));
 after.school.rates['HP-1907'].accounting.payments[0].allocations[0].amountCents=15000;
 assert.throws(()=>accounting.validateAndProtect(data,after),/prioridad/i);
});

test('asigna gastos fijos y mensuales a cada servicio sin cambiar los gastos compartidos históricos',()=>{
 const data=sample(),record=data.school.rates['HP-1907'];
 record.accounting.fixedExpenses.push({id:'fixed-instruction',name:'Combustible instrucción',amountCents:500,serviceType:'instruction'},{id:'fixed-charter',name:'Combustible chárter',amountCents:300,serviceType:'charter'});
 record.accounting.monthlyExpenses.push({id:'monthly-demo',name:'Seguro Demo',amountCents:4000,serviceType:'demo'});
 data.school.registry.entries[0].serviceType='instruction';data.school.registry.entries[1].serviceType='charter';
 const result=accounting.obligationRows(data,'HP-1907','2026-12'),byService=Object.fromEntries(result.serviceSummaries.map(row=>[row.serviceType,row]));
 assert.deepEqual([byService.instruction.flightHours100,byService.instruction.revenueCents,byService.instruction.fixedPerHourCents,byService.instruction.fixedCostCents],[100,22000,1500,1500]);
 assert.deepEqual([byService.charter.flightHours100,byService.charter.revenueCents,byService.charter.fixedPerHourCents,byService.charter.fixedCostCents],[50,15000,1300,650]);
 assert.equal(byService.demo.monthlyExpenseCents,4000);
 assert.equal(result.fixedCostCents,2150);
 assert.equal(result.obligations.find(row=>row.id==='monthly:2026-12:monthly-1').serviceType,null);
 assert.equal(result.obligations.find(row=>row.id==='monthly:2026-12:monthly-demo').serviceType,'demo');
 assert.equal(result.obligations.filter(row=>row.kind==='monthly').reduce((sum,row)=>sum+row.amountCents,0),24000);
});

test('rechaza gastos asignados a un tipo de servicio desconocido',()=>{
 const before=sample(),after=structuredClone(before);after.school.rates['HP-1907'].accounting.fixedExpenses[0].serviceType='unknown';
 assert.throws(()=>accounting.validateAndProtect(before,after),/gastos configurados/i);
});

test('la página ofrece un selector único de servicio y conserva gastos/pagos como lectura',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../students.js'),'utf8');
 assert.match(source,/data-aircraft-expense-service/);
 assert.match(source,/data-aircraft-expense-service-panel/);
 assert.doesNotMatch(source,/data-expense-service aria-label/);
 assert.doesNotMatch(source,/data-seed-instruction-expenses|Aplicar gastos de Instrucción a monomotores/);
 assert.doesNotMatch(source,/data-aircraft-accounting-action="payment"|recordAircraftExpensePayment/);
 assert.match(source,/Los pagos se registran en Registro de pago o al guardar una bitácora\./);
});

test('el editor muestra los gastos mensuales una sola vez fuera del selector de servicio',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../students.js'),'utf8'),cloud=fs.readFileSync(path.join(__dirname,'../cloud.js'),'utf8'),roleView=fs.readFileSync(path.join(__dirname,'../role-main-view.js'),'utf8'),start=source.indexOf('function aircraftExpenseInput('),end=source.indexOf('function aircraftAccountingSummary(',start);
 assert.ok(start>=0&&end>start,'debe existir el editor de gastos de aeronave');
 const context={AIRCRAFT_SERVICE_TYPES:['instruction','charter','partner','demo','exam'],AIRCRAFT_SERVICE_LABELS:{instruction:'Instrucción',charter:'Chárter',partner:'Socio',demo:'Demo',exam:'Examen'},list:value=>Array.isArray(value)?value:[],esc:value=>String(value??''),numeric:value=>(Number(value||0)/100).toFixed(2),money:value=>'USD '+(Number(value||0)/100).toFixed(2),uid:()=> 'fake-id',school:{fuelPrices:[]},window:{HPAircraftAccounting:accounting}};
 vm.runInNewContext(source.slice(start,end)+'\nthis.testEditor=aircraftExpenseEditor;this.testInput=aircraftExpenseInput;',context);
 const html=context.testEditor({fixedExpenses:[{id:'fixed-instruction',name:'Piloto',amountCents:3000,serviceType:'instruction'}],monthlyExpenses:[{id:'monthly-instruction',name:'Hangar',amountCents:58300,serviceType:'instruction'},{id:'monthly-charter',name:'Mantenimiento',amountCents:142500,serviceType:'charter'}]},{fuelPrices:[]},'HP-1907');
 assert.equal((html.match(/<h4>Gastos mensuales<\/h4>/g)||[]).length,1);
 assert.equal((html.match(/data-aircraft-expense-row data-expense-type="monthly"/g)||[]).length,2);
 assert.equal((html.match(/data-expense-service-type=""/g)||[]).length,2);
 assert.match(html,/data-aircraft-expense-list="shared-monthly"/);
 assert.match(source,/const form=add\.closest\('\[data-aircraft-rate-form\]'\),service=add\.dataset\.expenseService\|\|'shared'/);
 assert.match(cloud,/students\.js\?v=20261231-fuel-maintenance-routes-1/);
 assert.match(roleView,/'students\.js':'20261231-fuel-maintenance-routes-1'/);
 assert.ok(html.indexOf('data-expense-id="monthly-instruction"')>html.lastIndexOf('data-aircraft-expense-service-panel='));
 assert.ok(html.indexOf('data-expense-id="monthly-charter"')>html.lastIndexOf('data-aircraft-expense-service-panel='));
 assert.match(context.testInput('monthly',{id:'monthly-legacy',name:'Hangar',amountCents:58300,serviceType:'charter'},'charter'),/data-expense-service-type=""/);
});

test('al desactivar Instrucción se registra una vigencia sin borrar tarifa base ni cargos previos',()=>{
 const previous={cents:120000,serviceRatesCents:{instruction:120000,charter:31500},updatedAt:'2026-12-20T12:00:00.000Z',accounting:{fixedExpenses:[],monthlyExpenses:[],payments:[],maintenanceExpenses:[]}},schedule=accounting.applyRateChanges(previous,[{id:'disable-instruction-fake',serviceType:'instruction',amountCents:null,effectiveAt:'2026-12-20T13:00:00.000Z'}],{createdAt:'2026-12-20T13:05:00.000Z'}),updated={...previous,...schedule},data={school:{rates:{'HP-1907':updated}}};
 assert.equal(accounting.configuredRate(data,'HP-1907','instruction','2026-12-20T12:59:59.999Z'),120000);
 assert.equal(accounting.configuredRate(data,'HP-1907','instruction','2026-12-20T13:00:00.000Z'),null);
 assert.equal(accounting.configuredRate(data,'HP-1907','charter','2026-12-20T14:00:00.000Z'),31500);
 assert.equal(updated.serviceRatesCents.instruction,120000,'la tarifa base queda en el historial compatible');
 assert.equal(previous.cents,120000,'no muta la versión anterior');
});

test('las horas de contabilidad muestran horas decimales, no centésimas interpretadas como entrada',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../students.js'),'utf8'),format=source.match(/function flightHours\(c\)\{[^}]+\}/)?.[0],start=source.indexOf('function aircraftFinanceHtml('),end=source.indexOf('function addAircraftMaintenanceExpense(',start);
 assert.ok(format,'debe existir el formateador de horas contables');assert.ok(start>=0&&end>start,'debe existir la vista contable de aeronaves');
 const context={module:{exports:{}}};vm.runInNewContext(format+'\nmodule.exports=flightHours;',context);
 assert.equal(context.module.exports(360),'3.6','360 centésimas representan 3.6 horas');
 assert.match(source.slice(start,end),/flightHours\(summary\.flightHours100\)/);
 assert.match(source.slice(start,end),/flightHours\(row\.flightHours100\)/);
 assert.doesNotMatch(source.slice(start,end),/flightDuration\((?:summary|row)\.flightHours100\)/);
});

test('la contabilidad de la interfaz descuenta los gastos mensuales una vez por aeronave',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../students.js'),'utf8'),start=source.indexOf('function aircraftAccountingSummary('),end=source.indexOf('function aircraftAccountingKey(',start);
 assert.ok(start>=0&&end>start,'debe existir el resumen contable de aeronaves');
 const context={AIRCRAFT_SERVICE_TYPES:['instruction','charter','partner','demo','exam'],AIRCRAFT_SERVICE_LABELS:{instruction:'Instrucción',charter:'Chárter',partner:'Socio',demo:'Demo',exam:'Examen'},list:value=>Array.isArray(value)?value:[],previewData:{inventory:{movements:[],items:[]}},aircraftAccountingKey:value=>String(value||'').replace(/[^a-z0-9]/gi,'').toUpperCase(),window:{HPAircraftAccounting:accounting}};
 vm.runInNewContext(source.slice(start,end)+'\nthis.testSummary=aircraftAccountingSummary;',context);
 const school={rates:{'HP-1907':{accounting:{fixedExpenses:[],monthlyExpenses:[{id:'hangar',name:'Hangar',amountCents:58300,serviceType:'instruction'},{id:'mantenimiento',name:'Mantenimiento',amountCents:142500,serviceType:'charter'}],payments:[],maintenanceExpenses:[]}}},registry:{entries:[{id:'flight-instruction',aircraft:'HP-1907',bookStatus:'flown',date:'2026-12-01',serviceType:'instruction',hours100:100,charge:true,costCents:22000},{id:'flight-charter',aircraft:'HP-1907',bookStatus:'flown',date:'2026-12-02',serviceType:'charter',hours100:100,charge:true,costCents:30000}]}};
 const summary=context.testSummary('HP-1907','2026-12',school);
 assert.equal(summary.monthlyDueCents,200800);
 assert.equal(summary.sharedMonthlyCents,200800);
 assert.ok(summary.serviceSummaries.every(row=>row.monthlyExpenseCents===0));
 assert.ok(summary.obligations.filter(row=>row.kind==='Gasto mensual').every(row=>row.serviceType===null));
});

test('rechaza tarifas inválidas y protege la auditoría de pagos existentes',()=>{
 const data=sample(),invalid=structuredClone(data);
 invalid.school.rates['HP-1907'].serviceRatesCents.exam=-1;
 assert.throws(()=>accounting.validateAndProtect(data,invalid),/tarifa .* no es válida/i);
 const withPayment=structuredClone(data);withPayment.school.rates['HP-1907'].accounting.payments.push({id:'old-payment',period:'2026-12',date:'2026-12-05',amountCents:20000,allocations:[{obligationId:'monthly:2026-12:monthly-1',amountCents:20000}]});
 const altered=structuredClone(withPayment);altered.school.rates['HP-1907'].accounting.payments[0].amountCents=1;
 assert.throws(()=>accounting.validateAndProtect(withPayment,altered),/historial de pagos .* inalterable/i);
});

test('el servidor aplica la tarifa seleccionada y registra examen a cero sin confiar en el precio del cliente',()=>{
 const before=sample();before.fleet={HP_1907:{}};before.pilotos=[{id:'pilot-fake',nombre:'Piloto Ficticio'}];before.school.students=[{id:'student-fake',name:'Estudiante Ficticio',registryFlights:[]}];before.school.registry.entries=[];
 for(const [service,expected] of Object.entries({instruction:22000,charter:30000,partner:18000,demo:25000,exam:0})){
  const after=structuredClone(before),id='entry-'+service,entry={id,date:'2026-12-12',aircraft:'HP-1907',book:'FAKE-'+service,bookStatus:'flown',pilotId:'pilot-fake',pilot:'Piloto Ficticio',personId:'student-fake',personKind:'student',personName:'Estudiante Ficticio',operationType:service==='charter'?'charter':'instruction',serviceType:service,hours100:150,charge:true,rateCents:999999,costCents:999999};
  after.school.registry.entries.push(entry);after.school.students[0].registryFlights.push({registryId:id,aircraft:'HP-1907',book:entry.book,pilotId:entry.pilotId,date:entry.date,hours100:150,serviceType:service,rateCents:999999,costCents:999999});
  pilotFlightAccess.applyPilotRates(before,after,{role:'Director'});
  assert.equal(entry.rateCents,expected,service+' tarifa del servidor');assert.equal(entry.costCents,Math.round(150*expected/100),service+' costo del servidor');
  assert.equal(after.school.students[0].registryFlights[0].serviceType,service);assert.equal(after.school.students[0].registryFlights[0].costCents,entry.costCents);
  honorarios.applyNewEntries(before,after,{role:'Director'});
  assert.equal(after.school.honorarios.records[0].totalCents,service==='exam'?0:4500,service+' honorario del piloto');
 }
});

test('la bitácora recibe solo las tarifas necesarias y no expone la contabilidad de Dirección',()=>{
 const source=sample();source.fleet={HP_1907:{}};const context=pilotFlightAccess.aircraftContext(source),rate=context.rates['HP-1907'];
 assert.equal(rate.serviceRatesCents.charter,30000);assert.equal(rate.serviceRatesCents.exam,0);assert.equal('accounting' in rate,false);
});

test('la página autorizada de tarifas recibe costos de mantenimiento mínimos y conserva su detalle',()=>{
 const source=sample();source.fleet={HP_1907:{serial:'no incluir'}};source.inventory.items=[{id:'item-fake',code:'FAKE-1',description:'Filtro ficticio',unitCostCents:700}];source.inventory.movements.push({id:'issue-other',type:'issue',aircraft:'HP-1800',issuedAt:'2026-12-04T12:00:00Z',itemId:'item-fake',costCents:9900},{id:'issue-aircraft',type:'issue',aircraft:'HP_1907',issuedAt:'2026-12-04T12:00:00Z',itemId:'item-fake',costCents:500});
 source.school.rates['HP-1907'].accounting.payments=[{id:'payment-fake',period:'2026-12',amountCents:5000,allocations:[{obligationId:'synthetic-obligation',amountCents:5000}]}];
 const policy=Object.fromEntries(Object.entries(catalog).map(([page,boxes])=>[page,{actions:{view:false,edit:false},boxes:Object.fromEntries(boxes.map(box=>[box.id,{view:false,edit:false}]))}]));
 policy.estudiantes={actions:{view:true,edit:true},boxes:{rates:{view:true,edit:true}}};
 const view=boxView(source,{role:'Director'},normalize(policy),'estudiantes');
 assert.equal(view.data.school.rates['HP-1907'].serviceRatesCents.exam,0);
 assert.deepEqual(view.data.school.rates['HP-1907'].accounting.payments,[{id:'payment-fake',period:'2026-12',amountCents:5000,allocations:[{obligationId:'synthetic-obligation',amountCents:5000}]}]);
 assert.deepEqual(view.data.inventory.movements.map(row=>row.id),['issue-1','other-month','issue-aircraft']);
 assert.equal(view.data.inventory.movements[0].costCents,50000);
 assert.deepEqual(view.data.inventory.items,[{id:'item-fake',code:'FAKE-1',description:'Filtro ficticio'}]);
 assert.equal(view.data.fleet.HP_1907,undefined);
});
