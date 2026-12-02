'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHarness, fixture, totals, histories, limitKeys, meterFields, project} = require('./helpers/dual-tac-save-harness.cjs');

const cents = value => Math.round(Number(value) * 100);
const plus = (value, delta) => ((cents(value) + cents(delta)) / 100).toFixed(2);
function expectedTotals(before, left, right, hv) {
  return {
    horas_acum_50: plus(before.horas_acum_50, hv), horas_acum_100: plus(before.horas_acum_100, hv),
    horas_totales: plus(before.horas_totales, hv), horas_limite: plus(before.horas_limite, hv),
    ciclos_totales: plus(before.ciclos_totales, left), ciclos_limite: plus(before.ciclos_limite, right),
    helice1_ciclos: plus(before.helice1_ciclos, left), helice2_ciclos: plus(before.helice2_ciclos, right)
  };
}
function assertNoNewHours(before, after) {
  assert.deepEqual(totals(after), totals(before), 'every independent accumulated total remains unchanged');
  assert.deepEqual(histories(after), histories(before), 'existing logs, inspections and resets remain unchanged');
  assert.deepEqual(project(after, limitKeys), project(before, limitKeys), 'component limits remain unchanged');
}
function assertFlight(before, after, left, right, hv) {
  assert.deepEqual(totals(after), expectedTotals(before, left, right, hv));
  for (const name of ['bitacora_tac', 'bitacora_horas', 'bitacora_vencimientos']) {
    assert.equal(after[name].length, before[name].length + 1, name + ': one new row');
    assert.deepEqual(after[name].slice(0, -1), before[name], name + ': prior rows remain untouched');
  }
  for (const name of ['bitacora_inspecciones', 'bitacora_reinicios_inspeccion']) assert.deepEqual(after[name], before[name]);
  assert.deepEqual(project(after, limitKeys), project(before, limitKeys));
  const tac = after.bitacora_tac.at(-1), hours = after.bitacora_horas.at(-1);
  assert.equal(tac.hv, Number(hv).toFixed(2)); assert.equal(hours.hv, tac.hv);
  assert.equal(tac.hour_index, after.bitacora_horas.length - 1); assert.equal(hours.tac_id, tac.id);
  assert.equal(hours.acum, after.horas_acum_100);
  for (const row of [tac, hours]) {
    assert.equal(row.tacLeftHours100, cents(left)); assert.equal(row.tacRightHours100, cents(right));
    assert.equal(row.hobbsHours100, cents(hv)); assert.equal(row.hobbsMeasuredHours100, cents(hv));
    assert.equal(row.tacLeftCurrent100 - row.tacLeftPrevious100, cents(left));
    assert.equal(row.tacRightCurrent100 - row.tacRightPrevious100, cents(right));
    assert.equal(row.hobbsCurrent100 - row.hobbsPrevious100, cents(hv));
  }
  const increments = Object.fromEntries(after.bitacora_vencimientos.at(-1).componentes.map(c => [c.key, c.ingresadas]));
  assert.deepEqual(increments, {motor: left, helices: right, helice1: left, helice2: right});
  for (const [meter, [previous, current]] of Object.entries(meterFields)) {
    const stem = meter === 'left' ? 'tacLeft' : meter === 'right' ? 'tacRight' : 'hobbs';
    assert.equal(cents(after[previous]), tac[stem + 'Current100']); assert.equal(after[current], '');
  }
  assert.equal(new Set(after.bitacora_tac.map(r => r.id)).size, after.bitacora_tac.length);
}
async function recordedSnapshot(manualHours) {
  const h = createHarness(); h.enter();
  if (manualHours) h.set('horas_diarias', manualHours, 'horas_diarias');
  assert.equal(await h.save(), true, h.errors.join('; '));
  return h.persisted();
}
function retainCurrentReadings(snapshot) {
  const result = structuredClone(snapshot), row = result.bitacora_tac.at(-1);
  for (const [meter, [previous, current]] of Object.entries(meterFields)) {
    const stem = meter === 'left' ? 'tacLeft' : meter === 'right' ? 'tacRight' : 'hobbs';
    result[previous] = (row[stem + 'Previous100'] / 100).toFixed(2);
    result[current] = (row[stem + 'Current100'] / 100).toFixed(2);
  }
  return result;
}

test('persisted previous TAC values permit metadata-only saves without adding hours or logs', async () => {
  const initial = fixture(), h = createHarness(initial);
  h.set('estatus_nota', 'Nota ficticia actualizada');
  assert.equal(await h.save(), true, h.errors.join('; '));
  assert.equal(h.persisted().estatus_nota, 'Nota ficticia actualizada');
  assertNoNewHours(initial, h.persisted());
  assert.equal(await h.save(), true); assertNoNewHours(initial, h.persisted());
});

for (const [label, manual] of [['automatic', undefined], ['manually corrected', '2.75']]) {
  test(`complete ${label} readings already persisted are not a second flight on save or reload`, async () => {
    const initial = retainCurrentReadings(await recordedSnapshot(manual)), h = createHarness(initial);
    h.set('estatus_nota', 'Se conserva la captura ficticia guardada');
    assert.equal(await h.save(), true, h.errors.join('; ')); assertNoNewHours(initial, h.persisted());
    assert.equal(await h.save(), true); assertNoNewHours(initial, h.persisted());
    const reloaded = createHarness(h.persisted());
    assert.equal(await reloaded.save(), true); assertNoNewHours(initial, reloaded.persisted());
  });
}

test('numeric-equivalent persisted TAC formatting is not a new reading', async () => {
  const initial = fixture(), h = createHarness(initial);
  h.set('tac-left-anterior', '500.0'); h.set('tac-right-anterior', '800'); h.set('tac-hobbs-anterior', '1000.0');
  assert.equal(await h.save(), true); assertNoNewHours(initial, h.persisted());
});

test('a flight advances each engine and propeller by its own TAC and inspection counters by Hobbs', async () => {
  const initial = fixture(), h = createHarness(initial); h.enter();
  assert.equal(h.input('tac-hobbs-actual').value, '1002.50');
  assert.equal(await h.save(), true, h.errors.join('; '));
  assertFlight(initial, h.persisted(), 1.25, 2.5, 2.5);
  assert.deepEqual(totals(h.state()), totals(h.persisted()));
  assert.deepEqual(histories(h.state()), histories(h.persisted()));
});

test('two consecutive flights plus repeated save and reload never replay the first hours', async () => {
  const h = createHarness(), initial = h.persisted(); h.enter(); assert.equal(await h.save(), true);
  const first = h.persisted(); assertFlight(initial, first, 1.25, 2.5, 2.5);
  assert.equal(await h.save(), true); assertNoNewHours(first, h.persisted());
  h.enter('502.00', '803.00'); assert.equal(await h.save(), true);
  const second = h.persisted(); assertFlight(first, second, 0.75, 0.5, 0.75);
  assert.equal(second.hobbs_anterior, '1003.25');
  const reloaded = createHarness(second); assert.equal(await reloaded.save(), true); assertNoNewHours(second, reloaded.persisted());
  reloaded.enter('503.00', '804.25'); assert.equal(await reloaded.save(), true);
  assertFlight(second, reloaded.persisted(), 1, 1.25, 1.25);
});

test('rapid duplicate save while persistence is pending produces only one accepted flight', async () => {
  const h = createHarness(), initial = h.persisted(); h.enter(); const release = h.pause();
  const first = h.save(); assert.equal(await h.save(), false);
  assert.equal(h.attempts.length, 1); release(); assert.equal(await first, true);
  assertFlight(initial, h.persisted(), 1.25, 2.5, 2.5);
  assert.equal(await h.save(), true); assertNoNewHours(h.persisted(), h.state());
});

const incompleteCases = [
  ['left only', h => h.set('tac-left-actual', '501.25', 'engine')],
  ['right only', h => h.set('tac-right-actual', '802.50', 'engine')],
  ['missing left previous', h => { h.enter(); h.set('tac-left-anterior', '', 'engine'); }],
  ['missing right previous', h => { h.enter(); h.set('tac-right-anterior', '', 'engine'); }],
  ['missing Hobbs previous', h => { h.enter(); h.set('tac-hobbs-anterior', '', 'hobbs-previous'); }],
  ['equal left TAC', h => h.enter('500.00', '802.50')],
  ['decreasing right TAC', h => h.enter('501.25', '799.99')],
  ['invalid precision', h => h.enter('501.251', '802.50')],
  ['invalid numeric input', h => h.enter('no-es-numero', '802.50')],
  ['out-of-range TAC', h => h.enter('100000', '802.50')],
  ['Hobbs overflow', h => { h.set('tac-hobbs-anterior', '99999.50', 'hobbs-previous'); h.enter(); }],
  ['manual hours without engines', h => h.set('horas_diarias', '2.75', 'horas_diarias')],
  ['manual zero HV', h => { h.enter(); h.set('horas_diarias', '0', 'horas_diarias'); }],
  ['negative manual HV', h => { h.enter(); h.set('horas-venc-dia', '-1', 'horas-venc-dia'); }],
  ['invalid manual precision', h => { h.enter(); h.set('horas_diarias', '2.751', 'horas_diarias'); }]
];
for (const [label, enter] of incompleteCases) {
  test(`incomplete or invalid capture (${label}) writes nothing and preserves all persisted history`, async () => {
    const initial = fixture(), h = createHarness(initial); enter(h);
    assert.equal(await h.save(), false); assert.equal(h.attempts.length, 0);
    assert.deepEqual(h.persisted(), initial); assert.deepEqual(h.state(), initial);
  });
}

test('completing an initially rejected capture saves exactly one flight', async () => {
  const initial = fixture(), h = createHarness(initial); h.set('tac-left-actual', '501.25', 'engine');
  assert.equal(await h.save(), false); h.set('tac-right-actual', '802.50', 'engine');
  assert.equal(await h.save(), true); assertFlight(initial, h.persisted(), 1.25, 2.5, 2.5);
});

for (const source of ['hobbs', 'horas_diarias', 'horas-venc-dia']) {
  test(`manual correction through ${source} uses 2.75 Hobbs hours but keeps engine-specific totals`, async () => {
    const initial = fixture(), h = createHarness(initial); h.enter();
    const id = source === 'hobbs' ? 'tac-hobbs-actual' : source;
    h.set(id, source === 'hobbs' ? '1002.75' : '2.75', source);
    assert.equal(await h.save(), true, h.errors.join('; ')); assertFlight(initial, h.persisted(), 1.25, 2.5, 2.75);
    const saved = h.persisted(); assert.equal(await h.save(), true); assertNoNewHours(saved, h.persisted());
    h.enter('502.00', '803.00'); assert.equal(await h.save(), true); assertFlight(saved, h.persisted(), 0.75, 0.5, 0.75);
    assert.equal(h.persisted().hobbs_anterior, '1003.50');
  });
}

for (const manual of [false, true]) {
  test(`failed persistence rolls back ${manual ? 'manual' : 'automatic'} hours and permits one retry after transport recovery`, async () => {
    const initial = fixture(), h = createHarness(initial); h.enter();
    if (manual) h.set('horas_diarias', '2.75', 'horas_diarias');
    h.failNext(); assert.equal(await h.save(), false); assert.deepEqual(h.persisted(), initial); assert.deepEqual(h.state(), initial);
    assert.equal(h.input('tac-left-anterior').value, '500.00'); assert.equal(h.input('tac-left-actual').value, '501.25');
    assert.equal(h.input('tac-hobbs-actual').value, manual ? '1002.75' : '1002.50');
    assert.equal(h.context.aircraftDirty.has(0), true);
    // The memory adapter has recovered. Production cloud blocking/reload is
    // covered separately by dual-tac-cloud-failures.cjs.
    assert.equal(await h.save(), true, h.errors.join('; ')); assertFlight(initial, h.persisted(), 1.25, 2.5, manual ? 2.75 : 2.5);
    const saved = h.persisted(); assert.equal(await h.save(), true); assertNoNewHours(saved, h.persisted());
  });
}

test('unexpected persistence rejection restores in-memory counters and readings before a retry', async () => {
  const initial = fixture(), h = createHarness(initial); h.enter(); h.rejectSaveDataOnce();
  assert.equal(await h.save(), false); assert.deepEqual(h.persisted(), initial); assert.deepEqual(h.state(), initial);
  assert.equal(h.input('tac-left-actual').value, '501.25'); assert.equal(h.input('tac-hobbs-actual').value, '1002.50');
  assert.equal(await h.save(), true); assertFlight(initial, h.persisted(), 1.25, 2.5, 2.5);
});

test('a lost success response followed by a fresh persisted reload never creates a second flight', async () => {
  const initial = fixture(), h = createHarness(initial); h.enter(); h.loseResponseNext();
  assert.equal(await h.save(), false); assert.deepEqual(h.state(), initial);
  const committed = h.persisted(); assertFlight(initial, committed, 1.25, 2.5, 2.5);
  const reloaded = createHarness(committed); assert.equal(await reloaded.save(), true); assertNoNewHours(committed, reloaded.persisted());
});

for (const displayFunction of ['updateSummary', 'renderVencimientoLog']) {
  test(`a ${displayFunction} display failure after commit preserves the acknowledged flight without replay`, async () => {
    const initial = fixture(), h = createHarness(initial); h.enter();
    let failures = 0;
    h.context[displayFunction] = () => { if (failures++ === 0) throw Error('Fallo de pantalla ficticio después del guardado'); };
    assert.equal(await h.save(), true, 'the completed persistence remains a successful save');
    assertFlight(initial, h.persisted(), 1.25, 2.5, 2.5);
    assert.deepEqual(totals(h.state()), totals(h.persisted()));
    assert.deepEqual(histories(h.state()), histories(h.persisted()));
    assert.equal(h.input('tac-left-actual').value, '');
    assert.equal(h.input('tac-left-anterior').value, '501.25');
    const committed = h.persisted(); assert.equal(await h.save(), true); assertNoNewHours(committed, h.persisted());
  });
}

test('editing an existing manual Hobbs record retains HV, linkage and original log counts', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial);
  assert.equal(await h.edit(1, {fecha: '30/11/2026'}), '');
  const after = h.persisted(); assert.deepEqual(totals(after), totals(initial));
  assert.equal(after.bitacora_tac.length, 2); assert.equal(after.bitacora_horas.length, 2);
  assert.equal(after.bitacora_vencimientos.length, initial.bitacora_vencimientos.length);
  assert.equal(after.bitacora_tac[1].hv, '2.75'); assert.equal(after.bitacora_horas[1].hv, '2.75');
  assert.equal(after.bitacora_tac[1].hobbsHours100, 275); assert.equal(after.bitacora_horas[1].hobbsHours100, 275);
  assert.equal(after.bitacora_tac[1].modificaciones.length, 1);
  assert.equal(after.bitacora_tac[1].modificaciones[0].antes.hv, '2.75');
  assert.equal(after.bitacora_horas[1].fecha, '30/11/2026');
  assert.equal(after.bitacora_horas[1].tac_id, after.bitacora_tac[1].id);
});

test('correcting saved Hobbs by +0.50 changes inspections by +0.50 and adds no engine or propeller hours', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial);
  assert.equal(await h.edit(1, {hobbsActual: '1003.25'}), '');
  const after = h.persisted(); assert.deepEqual(totals(after), expectedTotals(initial, 0, 0, 0.5));
  assert.equal(after.bitacora_tac[1].hv, '3.25'); assert.equal(after.bitacora_horas[1].hv, '3.25');
  assert.equal(after.bitacora_tac[1].hobbsHours100, 325); assert.equal(after.bitacora_horas[1].hobbsHours100, 325);
  assert.equal(after.bitacora_tac.length, 2); assert.equal(after.bitacora_horas.length, 2);
  assert.equal(after.bitacora_vencimientos.length, initial.bitacora_vencimientos.length);
  assert.equal(after.hobbs_anterior, '1003.25'); assert.equal(after.hobbs_actual, '');
});

test('a downward Hobbs correction subtracts only inspection hours and preserves small component balances', async () => {
  const initial = await recordedSnapshot('2.75');
  for (const key of ['ciclos_totales', 'ciclos_limite', 'helice1_ciclos', 'helice2_ciclos']) initial[key] = '0.10';
  const h = createHarness(initial);
  assert.equal(await h.edit(1, {hobbsActual: '1002.25'}), '');
  const after = h.persisted();
  assert.deepEqual(totals(after), expectedTotals(initial, 0, 0, -0.5));
  assert.equal(after.bitacora_tac[1].hv, '2.25'); assert.equal(after.bitacora_horas[1].hv, '2.25');
  assert.equal(after.bitacora_tac.length, initial.bitacora_tac.length);
  assert.equal(after.bitacora_horas.length, initial.bitacora_horas.length);
  assert.deepEqual(after.bitacora_vencimientos, initial.bitacora_vencimientos);
  assert.equal(after.hobbs_anterior, '1002.25');
});

test('a correction that would make an engine balance negative is rejected without a partial write', async () => {
  const initial = await recordedSnapshot('2.75'); initial.ciclos_totales = '0.10';
  const h = createHarness(initial);
  assert.match(await h.edit(1, {leftActual: '500.75', hobbsActual: '1002.25'}), /horas negativas/);
  assert.equal(h.attempts.length, 0);
  assert.deepEqual(h.state(), initial); assert.deepEqual(h.persisted(), initial);
});

test('a repeated identical historical correction adds no audit rows, hours or persistence attempts', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial);
  assert.equal(await h.edit(1), ''); assert.equal(h.attempts.length, 0);
  assert.deepEqual(h.persisted(), initial); assert.deepEqual(h.state(), initial);
  assert.equal(await h.edit(1, {hobbsActual: '1003.25'}), '');
  const corrected = h.persisted(), attempts = h.attempts.length;
  assert.equal(await h.edit(1), ''); assert.equal(h.attempts.length, attempts);
  assert.deepEqual(h.persisted(), corrected);
});

test('latest-record correction refreshes the displayed baseline for the next same-session flight', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial);
  assert.equal(await h.edit(1, {leftActual: '501.50', hobbsActual: '1003.25'}), '');
  const corrected = h.persisted();
  assert.equal(h.input('tac-left-anterior').value, '501.50');
  assert.equal(h.input('tac-hobbs-anterior').value, '1003.25');
  assert.equal(await h.save(), true); assertNoNewHours(corrected, h.persisted());
  h.enter('502.00', '803.00'); assert.equal(await h.save(), true);
  assertFlight(corrected, h.persisted(), 0.5, 0.5, 0.5);
  assert.equal(h.persisted().hobbs_anterior, '1003.75');
});

test('correcting one engine updates only that engine and propeller when Hobbs is unchanged', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial);
  assert.equal(await h.edit(1, {leftActual: '501.50'}), '');
  const after = h.persisted(); assert.deepEqual(totals(after), expectedTotals(initial, 0.25, 0, 0));
  assert.equal(after.bitacora_tac[1].hv, '2.75'); assert.equal(after.bitacora_horas[1].hv, '2.75');
  assert.equal(after.bitacora_tac[1].tacLeftHours100, 150); assert.equal(after.bitacora_horas[1].tacLeftHours100, 150);
  assert.equal(after.bitacora_vencimientos.length, initial.bitacora_vencimientos.length + 1);
  assert.equal(after.tac_izq_anterior, '501.50');
});

test('date-only and Hobbs-only corrections preserve unknown component totals as blank', async () => {
  const initial = await recordedSnapshot('2.75');
  const componentKeys = ['ciclos_totales', 'ciclos_limite', 'helice1_ciclos', 'helice2_ciclos'];
  for (const key of componentKeys) initial[key] = '';
  const h = createHarness(initial); assert.equal(await h.edit(1, {fecha: '30/11/2026'}), '');
  assert.deepEqual(totals(h.persisted()), totals(initial));
  assert.equal(await h.edit(1, {hobbsActual: '1003.25'}), '');
  const after = h.persisted();
  assert.deepEqual(project(after, componentKeys), project(initial, componentKeys));
  for (const key of ['horas_acum_50', 'horas_acum_100', 'horas_totales', 'horas_limite']) assert.equal(after[key], plus(initial[key], 0.5));
  assert.equal(after.bitacora_vencimientos.length, initial.bitacora_vencimientos.length);
  assert.equal(after.bitacora_tac.length, initial.bitacora_tac.length); assert.equal(after.bitacora_horas.length, initial.bitacora_horas.length);
});

test('a legacy record keeps its accounted HV when measured Hobbs differs and readings are unchanged', async () => {
  const initial = await recordedSnapshot();
  for (const row of [initial.bitacora_tac[1], initial.bitacora_horas[1]]) {
    row.hobbsCurrent100 = 100275; row.hobbsMeasuredHours100 = 275;
  }
  initial.hobbs_anterior = '1002.75';
  const h = createHarness(initial); assert.equal(await h.edit(1, {fecha: '30/11/2026'}), '');
  assert.deepEqual(totals(h.persisted()), totals(initial));
  assert.equal(h.persisted().bitacora_tac[1].hv, '2.50'); assert.equal(h.persisted().bitacora_horas[1].hv, '2.50');
  assert.equal(h.persisted().bitacora_tac[1].hobbsMeasuredHours100, 275);
});

test('historical correction before a 100-hour inspection preserves present balances and shifts inspection snapshots', async () => {
  const initial = await recordedSnapshot('2.75');
  initial.bitacora_inspecciones.push({tipo: 100, proxima: 50, fecha: '01/12/2026', hora: '9:00 p. m.', hour_offset: 2, before50: initial.horas_acum_50, before100: initial.horas_acum_100, modificaciones: []});
  initial.bitacora_horas.push({tac_id: 'fictional-later-flight', fecha: '02/12/2026', hora: '8:00 a. m.', hv: '3.00', acum: '3.00'});
  initial.bitacora_tac.push({id: 'fictional-later-flight', hour_index: 2, hv: '3.00'});
  initial.horas_acum_50 = initial.horas_totales = initial.horas_acum_100 = initial.horas_limite = '3.00';
  initial.tac_izq_anterior = '504.25'; initial.tac_der_anterior = '805.50'; initial.hobbs_anterior = '1005.75';
  const h = createHarness(initial); assert.equal(await h.edit(1, {leftActual: '501.50', hobbsActual: '1003.25'}), '');
  const after = h.persisted(); assert.deepEqual(totals(after), {...totals(initial), ciclos_totales: plus(initial.ciclos_totales, 0.25), helice1_ciclos: plus(initial.helice1_ciclos, 0.25)});
  assert.equal(after.bitacora_inspecciones[1].before50, plus(initial.bitacora_inspecciones[1].before50, 0.5));
  assert.equal(after.bitacora_inspecciones[1].before100, plus(initial.bitacora_inspecciones[1].before100, 0.5));
  assert.equal(after.bitacora_horas[1].acum, plus(initial.bitacora_horas[1].acum, 0.5));
  assert.equal(after.bitacora_horas[2].acum, '3.00');
  assert.deepEqual(project(after, Object.values(meterFields).flat()), project(initial, Object.values(meterFields).flat()));
  assert.deepEqual(after.bitacora_reinicios_inspeccion, initial.bitacora_reinicios_inspeccion);
  assert.equal(after.bitacora_tac.length, initial.bitacora_tac.length); assert.equal(after.bitacora_horas.length, initial.bitacora_horas.length);
});

test('failed historical correction retains original record, totals, audit history and meter baseline', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial); h.failNext();
  assert.match(await h.edit(1, {hobbsActual: '1003.25'}), /No se pudo guardar/);
  assert.deepEqual(h.persisted(), initial); assert.deepEqual(h.state(), initial);
  assert.equal(await h.edit(1, {hobbsActual: '1003.25'}), '');
  assert.deepEqual(totals(h.persisted()), expectedTotals(initial, 0, 0, 0.5));
  assert.equal(h.persisted().bitacora_tac[1].modificaciones.length, 1);
});

test('a display error after a committed correction cannot roll back state or remove component history on retry', async () => {
  const initial = await recordedSnapshot('2.75'), h = createHarness(initial);
  let failures = 0;
  h.context.renderVencimientoLog = () => { if (failures++ === 0) throw Error('Fallo visual ficticio tras corregir'); };
  const correction = {leftActual: '501.50', hobbsActual: '1003.25'};
  assert.equal(await h.edit(1, correction), '', 'a correction already persisted remains successful');
  const committed = h.persisted(); assert.deepEqual(totals(committed), expectedTotals(initial, 0.25, 0, 0.5));
  assert.deepEqual(totals(h.state()), totals(committed)); assert.deepEqual(histories(h.state()), histories(committed));
  assert.equal(committed.bitacora_vencimientos.length, initial.bitacora_vencimientos.length + 1);
  assert.equal(committed.bitacora_tac[1].modificaciones.length, 1);
  const attempts = h.attempts.length;
  assert.equal(await h.edit(1, correction), ''); assert.equal(h.attempts.length, attempts);
  assert.deepEqual(h.persisted(), committed, 'retry neither recreates a correction nor removes its component-history row');
});

test('records linked to Registro retain their permission boundary and cannot be edited through this panel', async () => {
  const initial = fixture(), h = createHarness(initial);
  assert.match(await h.edit(0, {hobbsActual: '1001.00'}), /desde Registro/);
  assert.equal(h.attempts.length, 0); assert.deepEqual(h.persisted(), initial); assert.deepEqual(h.state(), initial);
});
