'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/registro-dual-harness.cjs');
const Dashboard = require('./helpers/dual-tac-save-harness.cjs');
const {createHarness, createFlight, sequence, correction, aircraft, clone, ResetGuard} = H;
const director = {role: 'Director'};
const protect = (before, after, actor = director) => ResetGuard.protect(before, after, actor);

// Valid proposals come from the real Registro / dashboard functions. All
// subsequent mutations represent invalid submitted payloads, never live data.
function corrected(changes = {hobbsCurrent: '1003.25'}) {
  const h = createHarness(), before = createFlight(h);
  return {before, after: h.prepareCorrection(before, 'flight-a', correction(before, 'flight-a', changes)).next};
}
function row(data) { return aircraft(data).bitacora_horas[0]; }
function tac(data) { return aircraft(data).bitacora_tac[0]; }
function meter(data, name, value) { row(data)[name] = value; tac(data)[name] = value; }
function withInspection(data) {
  const d = aircraft(data), offset = d.bitacora_horas.length;
  d.bitacora_inspecciones = [{tipo: 100, proxima: 50, hour_offset: offset,
    fecha: '02/12/2026', hora: '10:00 a. m.', before50: d.horas_acum_50, before100: d.horas_acum_100}];
  d.horas_acum_50 = d.horas_acum_100 = d.horas_totales = d.horas_limite = '0.00';
  return data;
}

test('server accepts real Registro Hobbs metadata together with its recalculated hours', () => {
  const {before, after} = corrected(), original = clone(before), proposed = clone(after);
  assert.equal(row(after).hv, '3.25');
  assert.doesNotThrow(() => protect(before, after));
  assert.deepEqual(before, original); assert.deepEqual(after, proposed, 'validation is read-only');
});

test('server accepts simultaneous Hobbs and independent engine/propeller corrections', () => {
  const {before, after} = corrected({hobbsCurrent: '1003.25', tacLeftCurrent: '501.75', tacRightCurrent: '802.00'});
  assert.equal(aircraft(after).ciclos_totales, '125.15');
  assert.equal(aircraft(after).ciclos_limite, '458.70');
  assert.doesNotThrow(() => protect(before, after));
});

test('server accepts the unchanged PR113 dashboard correction path, including linked date changes', async () => {
  const h = Dashboard.createHarness(); h.enter();
  h.set('horas_diarias', '2.75', 'horas_diarias');
  assert.equal(await h.save(), true);
  const before = h.persisted();
  assert.equal(await h.edit(1, {fecha: '30/11/2026', hobbsActual: '1003.25', leftActual: '501.75'}), '');
  const after = h.persisted();
  assert.equal(after.bitacora_horas[1].fecha, '30/11/2026');
  assert.doesNotThrow(() => protect({fleet: {HP_880BL: before}}, {fleet: {HP_880BL: after}}));
});

test('server keeps the Director restriction for corrections that change inspection accumulators', () => {
  const {before, after} = corrected();
  for (const role of ['Piloto', 'Estudiante', 'Gerente']) {
    assert.throws(() => protect(before, after, {role}), /Solo el Director/);
  }
});

for (const [name, change] of [
  ['registry identity', data => { row(data).registryId = 'another-flight'; tac(data).registryId = 'another-flight'; }],
  ['TAC identity', data => { row(data).tac_id = 'another-tac'; tac(data).id = 'another-tac'; }],
  ['row time', data => { row(data).hora = '11:00 a. m.'; tac(data).hora = '11:00 a. m.'; }],
  ['unmatched date', data => { row(data).fecha = '03/12/2026'; }],
  ['arbitrary hour field', data => { row(data).unapproved = 'injected'; }],
  ['arbitrary TAC field', data => { tac(data).unapproved = 'injected'; }],
  ['wrong linked index', data => { tac(data).hour_index = 7; }],
  ['missing linked TAC', data => { aircraft(data).bitacora_tac = []; }],
  ['mismatched TAC reading', data => { tac(data).hobbsCurrent100 += 1; }],
  ['false left engine delta', data => { meter(data, 'tacLeftHours100', 126); }],
  ['false right engine delta', data => { meter(data, 'tacRightHours100', 249); }],
  ['false measured Hobbs', data => { meter(data, 'hobbsMeasuredHours100', 324); }],
  ['false accounted Hobbs', data => { meter(data, 'hobbsHours100', 324); }],
  ['wrong winning TAC', data => { meter(data, 'hobbsAccountingSource', 'left'); }],
  ['missing dual metadata', data => { delete row(data).tacRightHours100; delete tac(data).tacRightHours100; }],
  ['fractional meter hundredths', data => { meter(data, 'tacLeftCurrent100', 50125.5); }],
  ['meter beyond accepted range', data => { meter(data, 'tacLeftCurrent100', 10000000); }],
  ['backward engine meter', data => { meter(data, 'tacLeftCurrent100', 49999); }],
  ['forged engine accumulator', data => { aircraft(data).ciclos_totales = '124.66'; }],
  ['forged propeller accumulator', data => { aircraft(data).helice2_ciclos = '237.07'; }],
]) test('server rejects a dual correction with ' + name, () => {
  const {before, after} = corrected(), original = clone(before);
  change(after);
  assert.throws(() => protect(before, after));
  assert.deepEqual(before, original);
});

test('a dual hv-only payload cannot evade meter validation by keeping every meter unchanged', () => {
  const before = createFlight(createHarness()), after = clone(before), d = aircraft(after);
  row(after).hv = tac(after).hv = '3.25'; row(after).acum = '65.75';
  d.horas_acum_50 = d.horas_totales = '15.75'; d.horas_acum_100 = d.horas_limite = '65.75';
  assert.throws(() => protect(before, after), /TAC duales/);
});

test('converting legacy meter numbers to strings cannot disguise an unchanged Hobbs reading', () => {
  const before = createFlight(createHarness()), d = aircraft(before);
  row(before).hv = tac(before).hv = '2.50'; row(before).acum = '65.00';
  d.horas_acum_50 = d.horas_totales = '15.00'; d.horas_acum_100 = d.horas_limite = '65.00';
  delete row(before).hobbsMeasuredHours100; delete tac(before).hobbsMeasuredHours100;
  const after = clone(before), a = aircraft(after);
  meter(after, 'hobbsPrevious100', '100000'); meter(after, 'hobbsCurrent100', '100275');
  meter(after, 'hobbsMeasuredHours100', 275);
  row(after).hv = tac(after).hv = '2.75'; row(after).acum = '65.25';
  a.horas_acum_50 = a.horas_totales = '15.25'; a.horas_acum_100 = a.horas_limite = '65.25';
  assert.throws(() => protect(before, after), /TAC duales/);
});

test('matching fabricated Hobbs fields cannot replace the independent current-minus-previous check', () => {
  const {before, after} = corrected(), d = aircraft(after);
  row(after).hv = tac(after).hv = '3.50'; row(after).acum = '66.00';
  meter(after, 'hobbsHours100', 350); meter(after, 'hobbsMeasuredHours100', 350);
  d.horas_acum_50 = d.horas_totales = '16.00'; d.horas_acum_100 = d.horas_limite = '66.00';
  assert.throws(() => protect(before, after), /TAC duales/);
});

test('the dual-metadata exception is scoped to HP880BL', () => {
  const {before, after} = corrected();
  before.fleet.HP_1784 = before.fleet.HP_880BL; delete before.fleet.HP_880BL;
  after.fleet.HP_1784 = after.fleet.HP_880BL; delete after.fleet.HP_880BL;
  assert.throws(() => protect(before, after), /fila seleccionada/);
});

test('server rejects changed metadata on an unrelated hours row while correcting the latest flight', () => {
  const h = createHarness(), before = sequence(h);
  const after = h.prepareCorrection(before, 'flight-c', correction(before, 'flight-c', {hobbsCurrent: '1006.75'})).next;
  aircraft(after).bitacora_horas[0].hobbsCurrent100 += 1;
  assert.throws(() => protect(before, after), /fila seleccionada/);
});

test('server rejects an unrelated TAC mutation and simultaneous second-hour correction', () => {
  const h = createHarness(), before = sequence(h);
  const after = h.prepareCorrection(before, 'flight-c', correction(before, 'flight-c', {hobbsCurrent: '1006.75'})).next;
  const alteredTAC = clone(after); aircraft(alteredTAC).bitacora_tac[0].tacLeftCurrent100 += 1;
  assert.throws(() => protect(before, alteredTAC), /TAC duales/);
  const secondHour = clone(after); aircraft(secondHour).bitacora_horas[0].hv = '3.00';
  assert.throws(() => protect(before, secondHour), /sola fila/);
});

test('duplicate TAC identity cannot authorize an ambiguous linked hour correction', () => {
  const {before, after} = corrected();
  aircraft(before).bitacora_tac.push(clone(tac(before)));
  aircraft(after).bitacora_tac.push(clone(tac(before)));
  assert.throws(() => protect(before, after), /TAC duales/);
});

test('server accepts historical Hobbs correction only with shifted inspection snapshot and cumulative row', () => {
  const h = createHarness(), before = withInspection(createFlight(h));
  const after = h.prepareCorrection(before, 'flight-a', correction(before, 'flight-a', {hobbsCurrent: '1003.25'})).next;
  assert.equal(aircraft(after).bitacora_inspecciones[0].before100, '65.75');
  assert.equal(row(after).acum, '65.75');
  assert.doesNotThrow(() => protect(before, after));
  const stale = clone(after); aircraft(stale).bitacora_inspecciones[0].before100 = '65.25';
  assert.throws(() => protect(before, stale), /historial de inspecciones/);
  const forged = clone(after); row(forged).acum = '65.25';
  assert.throws(() => protect(before, forged), /acumulados de la bitácora/);
  for (const role of ['Piloto', 'Gerente', 'Estudiante']) {
    assert.throws(() => protect(before, after, {role}), /Solo el Director/,
      'historical corrections stay restricted even when current accumulators remain zero');
  }
});

test('server shifts pre-anchor cumulative rows when an old flight is removed and rejects their stale values', () => {
  const h = createHarness(), before = sequence(h), d = aircraft(before);
  d.bitacora_inspecciones = [{tipo: 100, proxima: 50, hour_offset: 2,
    fecha: '02/12/2026', hora: '10:00 a. m.', before50: '16.75', before100: '66.75'}];
  d.horas_acum_50 = d.horas_acum_100 = d.horas_totales = d.horas_limite = '2.00';
  d.bitacora_horas[2].acum = '2.00';
  const after = h.prepareDeletion(before, 'flight-a').next;
  assert.equal(row(after).acum, '64.00');
  assert.equal(aircraft(after).bitacora_horas[1].acum, '2.00');
  assert.doesNotThrow(() => protect(before, after));
  const stale = clone(after); row(stale).acum = '66.75';
  assert.throws(() => protect(before, stale), /acumulados de la bitácora/);
  const wrongReset = clone(after); aircraft(wrongReset).bitacora_inspecciones[0].hour_offset = 2;
  assert.throws(() => protect(before, wrongReset), /historial de inspecciones/);
});
