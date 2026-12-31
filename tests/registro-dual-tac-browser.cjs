'use strict';
// Real UI and calculation code; fictional state, in-memory persistence and no network.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const root = process.env.REGISTRO_SOURCE_ROOT ? path.resolve(process.env.REGISTRO_SOURCE_ROOT) : path.resolve(__dirname, '..');
const Honorarios = require(path.join(root, 'functions/honorarios'));
const Audit = require(path.join(root, 'functions/audit'));
const InspectionResets = require(path.join(root, 'functions/inspection-resets'));
const {validateNewMaintenanceEntries}=require(path.join(root,'functions/pilot-flight-access'));
let browser;
before(async () => { browser = await chromium.launch({
  ...(process.env.CHROME_BIN ? {executablePath: process.env.CHROME_BIN} : {}),
  headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
}); });
after(async () => { await browser?.close(); });

function fixture(meters) {
  return {fleet: {
    HP_880BL: {serial:'FICTICIO-880', component_schema_v2:true, status:'operativo',
      tac_izq_anterior:'500.00', tac_der_anterior:'800.00', hobbs_anterior:'1000.00',
      tac_izq_actual:'', tac_der_actual:'', hobbs_actual:'',
      horas_acum_50:'12.50', horas_totales:'12.50', horas_acum_100:'62.50', horas_limite:'62.50',
      ciclos_totales:'123.40', ciclos_limite:'456.70', helice1_ciclos:'89.01', helice2_ciclos:'234.56',
      limite_motor:'2000', limite_helice:'2000', helice1_limite:'2000', helice2_limite:'2000',
      bitacora_horas:[], bitacora_tac:[], bitacora_inspecciones:[], bitacora_reinicios_inspeccion:[], bitacora_vencimientos:[], ...meters},
    HP_1784: {serial:'FICTICIO-MONO', component_schema_v2:true, status:'operativo', tac_anterior:'100.00',
      horas_acum_50:'10.00', horas_totales:'10.00', horas_acum_100:'60.00', horas_limite:'60.00',
      ciclos_totales:'100.00', ciclos_limite:'200.00', bitacora_horas:[], bitacora_tac:[], bitacora_inspecciones:[]},
  }, pilotos:[{id:'pilot-fictional-permanent', nombre:'Piloto Ficticio', email:'pilot@example.test'}],
  itinerarios:[], undoFleet:{}, school:{version:1, fuelPrices:[{id:'jet-fuel',name:'Jet Fuel',rateChanges:[{id:'fuel-current-fictional',amountCents:300,effectiveAt:'2026-01-01T00:00:00.000Z'}],supersededRateChangeIds:[]}], rates:{'HP-880BL':{cents:9000,serviceRatesCents:{instruction:9000,charter:9000,partner:9000,demo:9000,exam:0},accounting:{fuelProfile:{fuelTypeId:'jet-fuel',gallonsPerHour100:100}}},'HP-1784':{cents:9000,serviceRatesCents:{instruction:9000,charter:9000,partner:9000,demo:9000,exam:0},accounting:{fuelProfile:{fuelTypeId:'jet-fuel',gallonsPerHour100:100}}}}, intakes:[],
    students:[{id:'student-fictional',name:'Estudiante Ficticio',createdDate:'2026-01-01',stage:'Interesado',funding:'Propio',courses:[],registryFlights:[],extraPayments:[]},{id:'maintenance-file-fictional',name:'Mantenimiento de aviones',createdDate:'2026-01-01',stage:'Interesado',funding:'Propio',courses:[],registryFlights:[],extraPayments:[]}],
    registry:{entries:[],clients:[],destinations:[]},paymentReceipts:[]}};
}
async function app(t, {width=1440, honorarios=false, delaySecondCommitMs=0, meters={}, touch=false, entries=[], roleView=null, maintenanceUsersPayload=[{id:'mechanic-fictional',name:'Mecánico de prueba',role:'Mecánico'}], maintenanceUsersDelayMs=0} = {}) {
  const page = await browser.newPage({viewport:{width,height:1000},hasTouch:touch}), errors=[];
  page.setDefaultTimeout(7000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', async d => { errors.push(d.message()); await d.dismiss(); });
  await page.route('**/*', r => r.fulfill({body:''}));
  await page.clock.install({time:new Date('2026-12-02T15:00:00Z')});
  let commitAttempts=0;
  await page.exposeFunction('validateFictionalCommit', async (before, after) => {
    // Exercise the stale-success race using controlled transport latency.
    if(++commitAttempts===2&&delaySecondCommitMs)await new Promise(resolve=>setTimeout(resolve,delaySecondCommitMs));
    if (honorarios) {
      Honorarios.applyDeletedConsequences(before, after, {role:'Director',uid:'director-fictional',reason:'Prueba de cascada ficticia'}, '2026-12-02T15:00:00.000Z');
      Honorarios.protect(before, after, {role:'Director'});
      Honorarios.applyNewEntries(before, after, {role:'Director'});
    }
    validateNewMaintenanceEntries(before,after,{role:'Director'});
    InspectionResets.protect(before, after, {role:'Director'});
    return {after, audit:Audit.diff(before, after)};
  });
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  await page.setContent(html);
  const initial=fixture(meters);initial.school.registry.entries=structuredClone(entries);
  await page.evaluate(({initial,roleView,maintenanceUsersPayload,maintenanceUsersDelayMs}) => {
    crypto.randomUUID ||= () => 'fixture-'+Math.random().toString(36).slice(2);
    window.CLOUD_INITIAL=initial; window.writes=[]; window.cloudErrors=[]; window.auditRows=[];window.AccountRegistration={api:async method=>{if(method==='maintenance-users'){if(maintenanceUsersDelayMs)await new Promise(resolve=>setTimeout(resolve,maintenanceUsersDelayMs));return {users:structuredClone(maintenanceUsersPayload)};}return {};}};
    if(roleView){window.ROLE_VIEW=roleView;window.maintenanceRequests=[];window.schoolRequest=async method=>{window.maintenanceRequests.push(method);if(method==='maintenance-users'){if(maintenanceUsersDelayMs)await new Promise(resolve=>setTimeout(resolve,maintenanceUsersDelayMs));return {users:structuredClone(maintenanceUsersPayload.map((user,index)=>({...user,id:user.id||'mechanic-role-'+index}))) };}return {};};}
    window.cloudWrite=async next => {
      if(window.rejectNext){window.rejectNext=false;throw Error('Persistencia ficticia rechazada');}
      const checked=await window.validateFictionalCommit(structuredClone(previewData),structuredClone(next));
      Object.assign(next,checked.after);window.auditRows.push(checked.audit);window.writes.push(structuredClone(next));
    };
    window.showCloudError=e=>window.cloudErrors.push(e.message);
  },{initial,roleView,maintenanceUsersPayload,maintenanceUsersDelayMs});
  for(const file of ['functions/boxes.js','functions/inspection-history.js','functions/aircraft-accounting.js','dashboard.js','students.js','registro.js','pilots-ui.js','box-ui.js'])
    await page.addScriptTag({path:path.join(root,file)});
  await page.addStyleTag({path:path.join(root,'students.css')});
  await page.evaluate(()=>{
    document.getElementById('access-screen').hidden=true;
    document.getElementById('dashboard-app').hidden=false;
    document.getElementById('tab-registro-bitacora').click();closeDrawer();
  });
  t.after(async()=>{await page.close();assert.deepEqual(errors,[],'No browser exceptions or unexpected alerts');});
  return page;
}
const snap=page=>page.evaluate(()=>structuredClone(previewData));
async function fillDual(page, readings={left:'501.25',right:'802.50',hobbs:'1002.75'}, hours='3.0') {
  const form=page.locator('#registro-form');
  await form.locator('[name=aircraft]').selectOption('HP-880BL');
  await form.locator('[name=pilot]').fill('Piloto Ficticio');
  await form.locator('[name=person]').fill('Estudiante Ficticio');
  for(const [name,value] of Object.entries({tacLeftCurrent:readings.left,tacRightCurrent:readings.right,hobbsCurrent:readings.hobbs,hours}))
    await form.locator('[name='+name+']').fill(value);
}
async function saveForm(page, check) {
  const expected=await page.evaluate(()=>({writes:writes.length+1,entries:previewData.school.registry.entries.length+1}));
  await page.locator('#registro-form [type=submit]').click();
  if(check)check(await page.locator('dialog.registro-confirm').innerText());
  await page.locator('dialog.registro-confirm [data-confirm]').click();
  try{await page.waitForFunction(expected=>writes.length===expected.writes&&previewData.school.registry.entries.length===expected.entries&&document.querySelector('#registro-form')?.getAttribute('aria-busy')!=='true',expected);}catch(error){const state=await page.evaluate(()=>({writes:writes.length,entries:previewData.school.registry.entries.length,error:document.querySelector('[data-registry-error]')?.textContent,cloudErrors,entry:previewData.school.registry.entries.at(-1)}));throw Error(error.message+' · '+JSON.stringify(state));}
  await page.locator('dialog.registro-confirm').waitFor({state:'detached'});
  await page.locator('[data-registry-success]').filter({hasText:'Registro guardado correctamente'}).waitFor();
}
async function showStatement(page) {
  await page.evaluate(()=>{
    document.querySelectorAll('.aircraft-panel').forEach(p=>p.classList.toggle('active',p.id==='panel-estudiantes'));
    School.refresh();closeDrawer();
  });
  const directory=page.locator('#school-student-list [data-student="student-fictional"]');
  if(await directory.count())await directory.click();
  const student=page.locator('[data-action=statement][data-student="student-fictional"]');
  await student.click();
  return page.locator('dialog.school-statement-dialog');
}
test('HP880BL suma la mayor diferencia al Hobbs anterior y conserva los TAC independientes al guardar',async t=>{
  const meters={tac_izq_anterior:'500.70',tac_der_anterior:'800.70',hobbs_anterior:'1000.99'};
  const page=await app(t,{width:390,meters,touch:true}),form=page.locator('#registro-form');
  const left=form.locator('[name=tacLeftCurrent]'),right=form.locator('[name=tacRightCurrent]'),hobbs=form.locator('[name=hobbsCurrent]');
  await form.locator('[name=aircraft]').selectOption('HP-880BL');
  await form.locator('[name=pilot]').fill('Piloto Ficticio');
  await form.locator('[name=person]').fill('Estudiante Ficticio');
  await left.fill('501.72');
  assert.equal(await hobbs.inputValue(),'');
  await right.fill('801.71');
  assert.equal(await hobbs.inputValue(),'1002.01');
  assert.equal(await form.locator('[data-aircraft-hours]').innerText(),'1.02 h');
  assert.match(await form.locator('[data-hobbs-hint]').innerText(),/1\.02 h.*1\.01 h\s+Hobbs 1000\.99 \+ 1\.02 = 1002\.01/);
  assert.equal(await form.locator('[name=hours]').inputValue(),'');
  await form.locator('[name=hours]').fill('1.3');
  const fuel=form.locator('[name=fuelGallons]');
  assert.equal(await form.locator('[data-fuel-field] input, [data-fuel-field] select, [name=fuelStatus]').count(),1);
  assert.equal(await fuel.getAttribute('inputmode'),'decimal');
  await fuel.fill('12,75');
  const routePassengers=form.locator('[name=routePassenger]');
  assert.equal(await routePassengers.count(),2);
  assert.equal(await routePassengers.nth(0).isVisible(),true,'The first destination must have a passenger-count field');
  assert.equal(await routePassengers.nth(0).getAttribute('aria-label'),'Cantidad de pasajeros');
  assert.equal(await routePassengers.nth(0).getAttribute('size'),'5');
  assert.match(await routePassengers.nth(0).evaluate(input=>getComputedStyle(input).width),/\d+px/);
  assert((await routePassengers.nth(0).boundingBox()).width>=100,'Passenger field should be wide enough to show five digits');
  const firstDestination=await form.locator('[name=destination]').nth(0).boundingBox(),firstPassenger=await routePassengers.nth(0).boundingBox();assert(firstPassenger.x>=firstDestination.x+firstDestination.width-2,'Passenger count should appear directly beside the first destination');
  await routePassengers.nth(0).fill('3');await routePassengers.nth(1).fill('2');
  await saveForm(page,summary=>{
    assert.match(summary,/1002\.01/);
    assert.match(summary,/12\.75 galones/);
    assert.match(summary,/Marcos Gelabert - MPMG → Calzada Larga - MPCL: 3/);
  });
  const data=await snap(page),d=data.fleet.HP_880BL,e=data.school.registry.entries[0];
  assert.deepEqual([e.tacLeftHours100,e.tacRightHours100,e.hobbsHours100,e.aircraftHours100,e.hours100],[102,101,102,102,130]);
  assert.deepEqual([e.fuelStatus,e.fuelGallons100,e.hobbsAccountingSource,e.fuelTypeId,e.fuelPriceCents,e.fuelGallonsPerHour100,e.fuelHourlyCostCents],['refueled',1275,'left','jet-fuel',300,100,300]);
  assert.deepEqual(e.routePassengers,[3,2]);
  assert.deepEqual([d.hobbs_anterior,d.horas_acum_50,d.horas_acum_100],['1002.01','13.52','63.52']);
  assert.deepEqual([d.ciclos_totales,d.ciclos_limite,d.helice1_ciclos,d.helice2_ciclos],['124.42','457.71','90.03','235.57']);
  await form.locator('[name=aircraft]').selectOption('HP-880BL');
  assert.equal(await form.locator('[name=hobbsPrevious]').inputValue(),'1002.01');
  assert.equal(await hobbs.inputValue(),'');
  assert.equal(await fuel.inputValue(),'');
});

test('el Hobbs se recalcula con el otro motor, empates y cambios de base sin arrastrar valores inválidos',async t=>{
  const page=await app(t,{meters:{hobbs_anterior:''}}),form=page.locator('#registro-form');
  const right=form.locator('[name=tacRightCurrent]'),hobbs=form.locator('[name=hobbsCurrent]'),base=form.locator('[name=hobbsPrevious]');
  await form.locator('[name=aircraft]').selectOption('HP-880BL');
  await right.fill('802.55');
  await form.locator('[name=tacLeftCurrent]').fill('501.25');
  assert.equal(await hobbs.inputValue(),'');
  await base.fill('1000.00');
  assert.equal(await hobbs.inputValue(),'1002.55');
  await hobbs.fill('1003.00');
  await form.locator('[name=hours]').fill('1.5');
  assert.equal(await hobbs.inputValue(),'1003.00');
  await right.fill('801.25');
  assert.equal(await hobbs.inputValue(),'1001.25');
  for(const value of ['','799.99','800.00','800.123']){
    await right.fill(value);
    assert.equal(await hobbs.inputValue(),'');
    assert.equal(await form.locator('[data-aircraft-hours]').innerText(),'—');
    assert.equal(await right.evaluate(el=>el.checkValidity()),false);
  }
  await right.fill('801.26');
  assert.equal(await hobbs.inputValue(),'1001.26');
  await base.fill('99999.99');
  assert.equal(await hobbs.inputValue(),'');
  assert.match(await form.locator('[data-hobbs-hint]').innerText(),/máximo/);
  assert.equal(await form.locator('[name=hours]').inputValue(),'1.5');
});

test('la flecha integrada permite alternar galones y No se gaseó en móvil',async t=>{
  const page=await app(t,{width:390,touch:true}),form=page.locator('#registro-form');
  const fuel=form.locator('[name=fuelGallons]'),toggle=form.locator('[data-fuel-toggle]'),choice=form.locator('[data-fuel-choice]');
  for(const reg of ['RPA','Simulador']){
    await form.locator('[name=aircraft]').selectOption(reg);
    assert.equal(await fuel.isVisible(),false);
    assert.equal(await toggle.isVisible(),false);
  }
  await form.locator('[name=aircraft]').selectOption('HP-1784');
  await form.locator('[name=bookStatus]').selectOption('weather');
  assert.equal(await fuel.isVisible(),false);
  await form.locator('[name=bookStatus]').selectOption('flown');
  await form.locator('[name=pilot]').fill('Piloto Ficticio');
  await form.locator('[name=person]').fill('Estudiante Ficticio');
  await form.locator('[name=current]').fill('101.00');
  await form.locator('[data-fuel-field]').evaluate(element=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const box=await fuel.boundingBox(),arrow=await toggle.boundingBox();
  // Chromium can report sub-pixel edges on mobile emulation. Allow one CSS
  // pixel for rounding while still checking that the arrow stays in the field.
  const rounding=1;
  assert(arrow.x>=box.x-rounding&&arrow.x+arrow.width<=box.x+box.width+rounding&&arrow.y>=box.y-rounding&&arrow.y+arrow.height<=box.y+box.height+rounding,JSON.stringify({box,arrow}));
  assert.equal(await toggle.locator('svg path').isVisible(),true);
  await fuel.fill('10.5');
  await toggle.tap();
  assert.equal(await choice.innerText(),'No se gaseó');
  await choice.tap();
  assert.equal(await fuel.inputValue(),'No se gaseó');
  await toggle.tap();
  assert.equal(await choice.innerText(),'Ingresar galones');
  await choice.tap();
  assert.equal(await fuel.inputValue(),'');
  await fuel.fill('10.555');
  assert.equal(await fuel.evaluate(el=>el.checkValidity()),false);
  await fuel.press('ArrowDown');
  await choice.press('Escape');
  assert.equal(await choice.isVisible(),false);
  await toggle.tap();await choice.tap();
  await saveForm(page,summary=>assert.match(summary,/No se gaseó/));
  const entry=(await snap(page)).school.registry.entries[0];
  assert.deepEqual([entry.fuelStatus,entry.fuelGallons100],['no-refuel',0]);
});

test('la bitácora muestra los TAC duales y rechaza diferencias mayores de 10.0 horas',async t=>{
  const page=await app(t),form=page.locator('#registro-form');
  await form.locator('[name=aircraft]').selectOption('HP-880BL');
  const left=form.locator('[name=tacLeftCurrent]'),right=form.locator('[name=tacRightCurrent]'),hours=form.locator('[name=hours]');
  assert.equal(await left.isVisible(),true);
  assert.equal(await hours.getAttribute('max'),'10.0');
  await form.locator('[name=pilot]').fill('Piloto Ficticio');
  await form.locator('[name=person]').fill('Estudiante Ficticio');
  await left.fill('510.01');
  await right.fill('802.50');
  await hours.fill('1.0');
  assert.match(await form.locator('[data-charge]').innerText(),/no pueden superar 10\.0/i);
  await form.locator('[type=submit]').click();
  assert.match(await form.locator('[data-registry-error]').innerText(),/supera 10\.0/i);
  assert.equal(await page.evaluate(()=>writes.length),0);
  assert.equal((await snap(page)).school.registry.entries.length,0);
});

for(const width of [1440,390]) test('Registro UI keeps manual Hobbs, person hours and statement charge distinct ('+width+'px)',async t=>{
  const page=await app(t,{width});await fillDual(page);
  assert.equal(await page.locator('[data-aircraft-hours]').innerText(),'2.75 h');
  assert.match(await page.locator('[data-time-hint]').innerText(),/Hobbs/);
  assert.doesNotMatch(await page.locator('[data-time-hint]').innerText(),/mayor delta/);
  await page.locator('#registro-form [type=submit]').click();
  const confirmation=await page.locator('dialog.registro-confirm').innerText();
  assert.match(confirmation,/2\.75 h/);assert.match(confirmation,/3\.0 h/);assert.match(confirmation,/270\.00/);
  await page.locator('dialog.registro-confirm [data-confirm]').click();
  await page.locator('[data-registry-success]').filter({hasText:'Registro guardado correctamente'}).waitFor();
  const data=await snap(page),d=data.fleet.HP_880BL,e=data.school.registry.entries[0];
  assert.equal(e.aircraftHours100,275);assert.equal(e.hours100,300);assert.equal(e.costCents,27000);assert.equal(await page.locator('#registro-form [name=hours]').getAttribute('step'),'0.1');
  assert.equal(d.horas_acum_50,'15.25');assert.equal(d.horas_acum_100,'65.25');
  assert.equal(d.ciclos_totales,'124.65');assert.equal(d.ciclos_limite,'459.20');
  assert.equal(d.helice1_ciclos,'90.26');assert.equal(d.helice2_ciclos,'237.06');
  assert.equal(d.bitacora_horas[0].hv,'2.75');assert.equal(d.bitacora_tac[0].hv,'2.75');
  assert.equal(await page.evaluate(()=>writes.length),1);
  const statement=await showStatement(page),text=await statement.innerText();
  assert.match(text,/3\.0/);assert.match(text,/270\.00/);
});

test('Registro UI retries a rejected correction once without duplicating logs, hours, charges or audit',async t=>{
  const page=await app(t);await fillDual(page);await saveForm(page);
  const before=await snap(page),id=before.school.registry.entries[0].id;
  await page.locator('[data-edit-registry="'+id+'"]').click();
  await page.locator('dialog [name=hobbsCurrent]').fill('1003.25');
  await page.locator('dialog [name=reason]').fill('Corrección ficticia de Hobbs');
  await page.evaluate(()=>window.rejectNext=true);
  await page.locator('dialog [type=submit]').click();
  await page.locator('dialog .record-error,dialog .school-error').filter({hasText:'No se pudo guardar'}).waitFor();
  assert.deepEqual(await snap(page),before);
  assert.equal(await page.evaluate(()=>writes.length),1);
  await page.locator('dialog [type=submit]').click();
  await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  const after=await snap(page),d=after.fleet.HP_880BL,e=after.school.registry.entries[0];
  assert.equal(d.horas_acum_50,'15.75');assert.equal(d.horas_acum_100,'65.75');
  for(const key of ['ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos'])assert.equal(d[key],before.fleet.HP_880BL[key]);
  assert.equal(e.hours100,300);assert.equal(e.costCents,27000);assert.equal(e.aircraftHours100,325);
  assert.equal(d.bitacora_horas.length,1);assert.equal(d.bitacora_tac.length,1);
  assert.equal(e.modifications.length,1);assert.equal(d.bitacora_tac[0].modificaciones.length,1);
  assert.equal(await page.evaluate(()=>writes.length),2);
  const audit=await page.evaluate(()=>auditRows.at(-1));
  assert(audit.some(row=>row.before==='15.25'&&row.after==='15.75'),'Actual audit records the inspection correction');
});

test('Registro UI removes two unpaid fictional flights out of order and restores dual bases and linked charges',async t=>{
  const page=await app(t,{delaySecondCommitMs:40});const initial=await snap(page);
  await fillDual(page);await saveForm(page);
  await fillDual(page,{left:'502.25',right:'804.00',hobbs:'1004.50'},'2.00');await saveForm(page);
  const entries=(await snap(page)).school.registry.entries;
  assert.equal(entries.length,2,'Both flight commits must finish before capturing the deletion list');
  assert.equal(await page.evaluate(()=>writes.length),2);
  for(const e of entries){
    const expectedWrites=await page.evaluate(()=>writes.length+1);
    await page.locator('[data-delete-registry="'+e.id+'"]').click();
    await page.locator('dialog [type=submit]').click();
    await page.waitForFunction(({id,count})=>writes.length===count&&!previewData.school.registry.entries.some(entry=>entry.id===id),{id:e.id,count:expectedWrites});
    await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  }
  const after=await snap(page),d=after.fleet.HP_880BL;
  for(const key of ['tac_izq_anterior','tac_der_anterior','hobbs_anterior','horas_acum_50','horas_acum_100','ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos'])assert.equal(d[key],initial.fleet.HP_880BL[key],key);
  assert.equal(d.bitacora_horas.length,0);assert.equal(d.bitacora_tac.length,0);
  assert.equal(after.school.registry.entries.length,0);assert.equal(after.school.registry.deletedEntries.length,2);
  assert.equal(after.school.students[0].registryFlights.length,0);
  assert.equal(await page.evaluate(()=>writes.length),4);
});

test('Real honorarium protection accepts Hobbs correction, rejects person-hour changes and cascades an authorized deletion',async t=>{
  const page=await app(t,{honorarios:true});await fillDual(page);await saveForm(page);
  const initial=await snap(page),id=initial.school.registry.entries[0].id;
  const report=Honorarios.report(initial,'pilot-fictional-permanent','2026-12-02');
  assert.equal(report.pilots[0].flightHours100,300);assert.equal(report.pilots[0].totalCents,15000);
  await page.locator('[data-edit-registry="'+id+'"]').click();
  await page.locator('dialog [name=hobbsCurrent]').fill('1003.25');
  await page.locator('dialog [name=reason]').fill('Hobbs ficticio sin alterar honorarios');
  await page.locator('dialog [type=submit]').click();await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  const corrected=await snap(page);
  assert.equal(corrected.school.registry.entries[0].aircraftHours100,325);
  assert.equal(corrected.fleet.HP_880BL.horas_acum_50,'15.75');
  assert.deepEqual(Honorarios.report(corrected,'pilot-fictional-permanent','2026-12-02'),report);
  await page.locator('[data-edit-registry="'+id+'"]').click();
  await page.locator('dialog [name=hours]').fill('3.50');
  await page.locator('dialog [name=reason]').fill('Intento ficticio bloqueado');
  await page.locator('dialog [type=submit]').click();
  await page.locator('dialog .record-error,dialog .school-error').filter({hasText:'No se pudo guardar'}).waitFor();
  assert.deepEqual(await snap(page),corrected);
  await page.evaluate(()=>document.querySelector('dialog[open]').close());
  await page.locator('[data-delete-registry="'+id+'"]').click();await page.locator('dialog [type=submit]').click();
  await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  const deleted=await snap(page);
  assert.equal(deleted.school.registry.entries.length,0);
  assert.equal(deleted.school.registry.deletedEntries.length,1);
  assert.equal(deleted.school.registry.deletedConsequences.length,1);
  assert.equal(deleted.school.registry.deletedConsequences[0].type,'pilot-honorarium');
  assert.equal(deleted.school.honorarios.records.length,0);
  assert.equal(deleted.fleet.HP_880BL.horas_acum_50,'12.50');
  assert.equal(await page.evaluate(()=>writes.length),3);
  assert.match((await page.evaluate(()=>cloudErrors)).join(' '),/honorarios/);
});

test('Monomotor UI retains the 1.275 suggestion and applies the configured rate automatically',async t=>{
  const page=await app(t),form=page.locator('#registro-form');
  await form.locator('[name=aircraft]').selectOption('HP-1784');
  await form.locator('[name=current]').fill('102.00');
  assert.equal(await form.locator('[name=hours]').inputValue(),'2.6');
  assert.equal(await page.locator('[data-aircraft-hours]').innerText(),'2.00 h');
  await form.locator('[name=pilot]').fill('Piloto Ficticio');await form.locator('[name=person]').fill('Estudiante Ficticio');
  await saveForm(page);const data=await snap(page),e=data.school.registry.entries[0],d=data.fleet.HP_1784;
  assert.equal(e.hours100,260);assert.equal(e.aircraftHours100,200);assert.equal(e.costCents,23400);
  assert.equal(d.horas_acum_50,'12.00');assert.equal(d.horas_acum_100,'62.00');
  assert.equal(d.ciclos_totales,'102.00');assert.equal(d.ciclos_limite,'202.00');
});

test('the five aircraft service rates are read-only and exam honorarium is zero',async t=>{
 const page=await app(t,{honorarios:true}),form=page.locator('#registro-form');
 await form.locator('[name=aircraft]').selectOption('HP-1784');
 const types=await form.locator('[name=serviceType] option').evaluateAll(options=>options.map(option=>option.value));
 assert.deepEqual(types,['instruction','charter','partner','demo','exam']);
 assert.equal(await form.locator('[name=rate]').evaluate(input=>input.readOnly),true);
 await form.locator('[name=serviceType]').selectOption('exam');
 assert.equal(await form.locator('[name=rate]').inputValue(),'0.00');
 await form.locator('[name=current]').fill('101.00');
 await form.locator('[name=pilot]').fill('Piloto Ficticio');await form.locator('[name=person]').fill('Estudiante Ficticio');
 await saveForm(page);
 const data=await snap(page),entry=data.school.registry.entries[0],flight=data.school.students[0].registryFlights[0];
 assert.equal(entry.serviceType,'exam');assert.equal(entry.rateCents,0);assert.equal(entry.costCents,0);
 assert.equal(flight.serviceType,'exam');assert.equal(flight.costCents,0);
 assert.equal(data.school.honorarios.records[0].totalCents,0);
});

test('Mantenimiento usa automáticamente el expediente Mantenimiento de aviones',async t=>{
 const page=await app(t,{honorarios:true}),form=page.locator('#registro-form');
 await form.locator('[name=aircraft]').selectOption('HP-1784');
 await form.locator('[name=bookStatus]').selectOption('maintenance-entry');
 assert.equal(await form.locator('[name=person]').inputValue(),'Mantenimiento de aviones');
 assert.equal(await form.locator('[name=person]').evaluate(input=>input.readOnly),true);
 assert.equal(await form.locator('[name=pilot]').isVisible(),false);assert.equal(await form.locator('[name=copilot]').isVisible(),false);
 await form.locator('[data-book-menu-toggle]').click();await form.locator('[data-book-mode=none]').click();
 await form.locator('[name=mechanicName]').fill('Mecánico');await form.locator('[data-mechanic-choice="mechanic-fictional"]').click();await form.locator('[name=maintenanceType]').selectOption('other');await form.locator('[name=maintenanceOther]').fill('Prueba sintética de bomba');await form.locator('[name=current]').fill('101.00');
 await saveForm(page);
 const data=await snap(page),entry=data.school.registry.entries[0];
 assert.equal(entry.bookStatus,'maintenance-entry');assert.equal(entry.personId,'maintenance-file-fictional');assert.equal(entry.personName,'Mantenimiento de aviones');
 assert.equal(entry.mechanicId,'mechanic-fictional');assert.equal(entry.mechanicName,'Mecánico de prueba');assert.equal(entry.maintenanceType,'other');assert.equal(entry.maintenanceOther,'Prueba sintética de bomba');
 assert.equal(entry.noLogbook,true);assert.equal(entry.book,'');assert.equal(entry.hours100,0);assert.equal(entry.aircraftHours100,100);assert.equal(entry.maintenanceFuelCostCents,300);
 assert.equal(data.fleet.HP_1784.tac_anterior,'101.00');assert.equal(data.fleet.HP_1784.horas_acum_100,'61.00');
 assert.equal(data.school.honorarios?.records,undefined);
});

test('mantenimiento muestra y predetermina el siguiente número de bitácora del avión',async t=>{
 const entries=[
  {id:'log-flown-3428',aircraft:'HP-1784',book:'3428',bookStatus:'flown',createdAt:'2026-12-01T10:00:00.000Z'},
  {id:'log-maintenance-3429',aircraft:'HP-1784',book:'3429',bookStatus:'maintenance-entry',createdAt:'2026-12-01T11:00:00.000Z'},
  {id:'log-no-show',aircraft:'HP-1784',book:'',bookStatus:'no-show',createdAt:'2026-12-01T12:00:00.000Z'},
 ];
 const page=await app(t,{entries}),form=page.locator('#registro-form'),book=form.locator('[name=book]');
 await form.locator('[name=aircraft]').selectOption('HP-1784');
 assert.equal(await book.inputValue(),'3430');
 await form.locator('[name=bookStatus]').selectOption('maintenance-entry');
 assert.equal(await book.isVisible(),true,'The book input must remain visible when maintenance is set to enter a number');
 assert.equal(await book.isEnabled(),true);assert.equal(await book.inputValue(),'3430');
 await form.locator('[data-book-menu-toggle]').click();await form.locator('[data-book-mode=none]').click();
 assert.equal(await book.isVisible(),true,'Maintenance must use one visible combined logbook control');assert.equal(await book.isEnabled(),false);assert.equal(await book.getAttribute('placeholder'),'Sin bitácora');assert.equal(await form.locator('[data-maintenance-book-mode]').count(),0);
 await form.locator('[data-book-menu-toggle]').click();await form.locator('[data-book-mode=number]').click();
 assert.equal(await book.isVisible(),true);assert.equal(await book.isEnabled(),true);assert.equal(await book.inputValue(),'3430');
});

test('el directorio de mecánicos aparece al abrir la casilla aunque la consulta termine después del primer toque',async t=>{
 const users=[{id:'mechanic-ana',name:'Ana Bárcenas',role:'Piloto'},{id:'mechanic-carlos',name:'Carlos Díaz',role:'Usuario'}];
 const page=await app(t,{width:390,maintenanceUsersPayload:users,maintenanceUsersDelayMs:80}),form=page.locator('#registro-form');
 await form.locator('[name=aircraft]').selectOption('HP-1784');await form.locator('[name=bookStatus]').selectOption('maintenance-entry');
 const mechanic=form.locator('[name=mechanicName]');await mechanic.focus();
 await page.locator('[data-mechanic-choice="mechanic-ana"]').waitFor({state:'visible'});await page.locator('[data-mechanic-choice="mechanic-carlos"]').waitFor({state:'visible'});
 await mechanic.fill('carl');assert.equal(await page.locator('[data-mechanic-choice]').count(),1);assert.equal(await page.locator('[data-mechanic-choice="mechanic-carlos"]').isVisible(),true);
 await page.locator('[data-mechanic-choice="mechanic-carlos"]').click();assert.equal(await mechanic.inputValue(),'Carlos Díaz');assert.equal(await mechanic.evaluate(input=>input.dataset.userId),'mechanic-carlos');
});

test('la lista de mecánicos muestra el error de consulta y permite reintentar',async t=>{
 const page=await app(t),form=page.locator('#registro-form');let calls=0;
 await page.evaluate(()=>{window.AccountRegistration.api=async method=>{if(method!=='maintenance-users')return {};if(++window.maintenanceCalls===1){await new Promise(resolve=>setTimeout(resolve,80));throw Error('Error ficticio 503');}return {users:[{id:'mechanic-recovered',name:'Mecánico Recuperado',role:'Piloto'}]};};window.maintenanceCalls=0;});
 await form.locator('[name=aircraft]').selectOption('HP-1784');await form.locator('[name=bookStatus]').selectOption('maintenance-entry');
 const mechanic=form.locator('[name=mechanicName]');await mechanic.focus();await page.locator('[data-mechanic-retry]').waitFor({state:'visible'});
 await page.locator('[data-mechanic-retry]').click();await page.locator('[data-mechanic-choice="mechanic-recovered"]').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>maintenanceCalls),2);await page.locator('[data-mechanic-choice="mechanic-recovered"]').click();assert.equal(await mechanic.inputValue(),'Mecánico Recuperado');
});

test('el selector de mecánico usa el canal de consulta de páginas con rol y permite filtrar usuarios',async t=>{
 const page=await app(t,{roleView:{role:'Director',name:'Dirección ficticia',currentPilotId:''}}),form=page.locator('#registro-form');
 await form.locator('[name=aircraft]').selectOption('HP-1784');await form.locator('[name=bookStatus]').selectOption('maintenance-entry');
 await page.waitForFunction(()=>maintenanceRequests.includes('maintenance-users'));
 const mechanic=form.locator('[name=mechanicName]');await mechanic.fill('mecá');
 assert.equal(await page.locator('[data-mechanic-choice="mechanic-fictional"]').count(),1);
 assert.match(await page.locator('[data-mechanic-choice="mechanic-fictional"]').innerText(),/Mecánico de prueba/);
 await page.locator('[data-mechanic-choice="mechanic-fictional"]').click();
 assert.equal(await mechanic.inputValue(),'Mecánico de prueba');
});

async function failCommittedRenderOnce(page) {
  await page.evaluate(()=>{
    const write=window.cloudWrite;
    window.cloudWrite=async next=>{
      window.cloudWrite=write;
      next.pilotos[0].notes='Cambio ficticio para ejercitar la sincronización visual '+writes.length;
      await write(next);
    };
    const render=renderPilotos;
    renderPilotos=function(...args){renderPilotos=render;throw Error('Fallo visual ficticio después de confirmar');};
  });
}
test('confirmed create and correction survive a postcommit rendering error without repeat writes',async t=>{
  const page=await app(t);await fillDual(page);await failCommittedRenderOnce(page);await saveForm(page);
  const initial=await snap(page),id=initial.school.registry.entries[0].id;
  assert.equal(initial.fleet.HP_880BL.horas_acum_50,'15.25');assert.equal(await page.evaluate(()=>writes.length),1);
  await page.locator('[data-edit-registry="'+id+'"]').click();
  await page.locator('dialog [name=hobbsCurrent]').fill('1003.25');
  await page.locator('dialog [name=reason]').fill('Corrección ficticia con fallo visual');
  await failCommittedRenderOnce(page);
  await page.locator('dialog [type=submit]').click();await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  const corrected=await snap(page);
  assert.equal(corrected.fleet.HP_880BL.horas_acum_50,'15.75');assert.equal(corrected.school.registry.entries[0].modifications.length,1);
  assert.equal(await page.evaluate(()=>writes.length),2);
  await page.locator('[data-edit-registry="'+id+'"]').click();
  await page.locator('dialog [name=reason]').fill('Reintento idéntico ficticio');
  await page.locator('dialog [type=submit]').click();await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  assert.deepEqual(await snap(page),corrected);assert.equal(await page.evaluate(()=>writes.length),2);
});

test('a failed form refresh after confirmed registration retains its draft ID for an idempotent retry',async t=>{
  const page=await app(t);await fillDual(page);
  await page.evaluate(()=>{const refresh=School.refresh;School.refresh=()=>{School.refresh=refresh;throw Error('Fallo ficticio al refrescar Estudiantes');};});
  await page.locator('#registro-form [type=submit]').click();await page.locator('dialog.registro-confirm [data-confirm]').click();
  await page.locator('[data-registry-success]').filter({hasText:'Los cambios se guardaron'}).waitFor();
  const committed=await snap(page);assert.equal(committed.school.registry.entries.length,1);assert.equal(await page.evaluate(()=>writes.length),1);
  await page.locator('#registro-form [type=submit]').click();
  await page.locator('[data-registry-success]').filter({hasText:'Registro guardado correctamente'}).waitFor();
  assert.deepEqual(await snap(page),committed);assert.equal(await page.evaluate(()=>writes.length),1);
  assert.equal(await page.locator('dialog.registro-confirm').count(),0,'The already confirmed registration must not ask for a second commit');
});

test('a confirmed deletion closes its modal and preserves reversal when refreshing the screen fails',async t=>{
  const page=await app(t);await fillDual(page);await saveForm(page);
  const id=(await snap(page)).school.registry.entries[0].id;
  await page.evaluate(()=>{const refresh=School.refresh;School.refresh=()=>{School.refresh=refresh;throw Error('Fallo ficticio tras eliminación confirmada');};});
  await page.locator('[data-delete-registry="'+id+'"]').click();await page.locator('dialog [type=submit]').click();
  await page.locator('dialog.school-dialog').waitFor({state:'detached'});
  const after=await snap(page);
  assert.equal(after.school.registry.entries.length,0);assert.equal(after.school.registry.deletedEntries.length,1);
  assert.equal(after.fleet.HP_880BL.horas_acum_50,'12.50');assert.equal(after.school.students[0].registryFlights.length,0);
  assert.equal(await page.evaluate(()=>writes.length),2);
  assert.match((await page.evaluate(()=>cloudErrors)).join(' '),/Los cambios se guardaron/);
});
