'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('./helpers/registro-dual-harness.cjs');
const {createHarness, fixture, form, correction, createFlight, sequence, aircraft, entry,
  linkedFlight, totals, meterKeys, project, clone, plain, Honorarios, Audit, ResetGuard} = H;

const initialTotals = {
  horas_acum_50: '12.50', horas_acum_100: '62.50', horas_totales: '12.50', horas_limite: '62.50',
  ciclos_totales: '123.40', ciclos_limite: '456.70', helice1_ciclos: '89.01', helice2_ciclos: '234.56',
};
function expectedTotals(left, right, hobbs) {
  const cents = {horas_acum_50: 1250 + hobbs, horas_totales: 1250 + hobbs,
    horas_acum_100: 6250 + hobbs, horas_limite: 6250 + hobbs,
    ciclos_totales: 12340 + left, ciclos_limite: 45670 + right,
    helice1_ciclos: 8901 + left, helice2_ciclos: 23456 + right};
  return Object.fromEntries(Object.entries(cents).map(([k, v]) => [k, (v / 100).toFixed(2)]));
}
function assertHours(data, id, cents) {
  const d = aircraft(data), e = entry(data, id);
  assert.equal(e.aircraftHours100, cents);
  assert.equal(d.bitacora_tac.find(r => r.registryId === id).hv, (cents / 100).toFixed(2));
  assert.equal(d.bitacora_horas.find(r => r.registryId === id).hv, (cents / 100).toFixed(2));
}
function legacyFlight(h) {
  const d = createFlight(h), a = aircraft(d), e = entry(d);
  // Existing Registro rows counted max(TAC)=2.50 despite measured Hobbs=2.75.
  for (const k of ['horas_acum_50', 'horas_totales']) a[k] = '15.00';
  for (const k of ['horas_acum_100', 'horas_limite']) a[k] = '65.00';
  for (const row of [e, ...a.bitacora_tac, ...a.bitacora_horas]) {
    row.hobbsHours100 = 275; delete row.hobbsMeasuredHours100; delete row.hobbsAccountingSource;
  }
  e.aircraftHours100 = 250; a.bitacora_tac[0].hv = '2.50';
  a.bitacora_horas[0].hv = '2.50'; a.bitacora_horas[0].acum = '65.00';
  a.ultimo_venc_hv = '2.50';
  return d;
}

test('Registro creation counts manual Hobbs independently of engine TAC, person hours and charge', () => {
  const h = createHarness(), base = fixture(), pristine = clone(base), result = createFlight(h, base), d = aircraft(result);
  assert.deepEqual(base, pristine, 'preparation must not mutate the input snapshot');
  assert.deepEqual(totals(d), expectedTotals(125, 250, 275));
  assertHours(result, 'flight-a', 275);
  assert.equal(d.bitacora_tac[0].hobbsHours100, 275);
  assert.equal(entry(result).hours100, 300); assert.equal(linkedFlight(result).hours100, 300);
  assert.equal(entry(result).costCents, 60000); assert.equal(linkedFlight(result).costCents, 60000);
  assert.deepEqual(project(d, meterKeys), {tac_izq_anterior: '501.25', tac_der_anterior: '802.50', hobbs_anterior: '1002.75'});
  assert.equal(d.bitacora_tac.length, 1); assert.equal(d.bitacora_horas.length, 1);
  assert.equal(d.bitacora_vencimientos.length, 1); assert.equal(result.school.registry.entries.length, 1);
});

test('Registro records flight time in tenths while TAC and Hobbs retain hundredths', () => {
  const h = createHarness(), base = fixture();
  base.school.rates['HP-880BL'].cents = 12345;
  base.school.rates['HP-880BL'].serviceRatesCents.instruction = 12345;
  const result = createFlight(h, base, 'flight-a', {
    tacLeftCurrent: '500.01', tacRightCurrent: '800.02', hobbsCurrent: '1001.27', hours: '1.3', rate: '123.45',
  });
  assert.deepEqual(totals(aircraft(result)), expectedTotals(1, 2, 127));
  assertHours(result, 'flight-a', 127);
  assert.equal(entry(result).hours100, 130);
  assert.equal(entry(result).costCents, 16049);
  assert.throws(() => h.prepareRegistration(fixture(), form(fixture(), {hours: '1.27'}), 'hundredths-rejected'), /incrementos de 0\.1/);
});

test('one-decimal correction preserves unchanged legacy hundredths and allows a new tenth', () => {
  const h = createHarness(), data = createFlight(h, fixture(), 'flight-a', {hours: '2.5'});
  const e = entry(data), flight = linkedFlight(data);
  e.hours100 = flight.hours100 = 255;
  e.costCents = flight.costCents = 51000;
  const unchanged = h.prepareCorrection(data, 'flight-a', correction(data, 'flight-a', {
    hours: '2.5', originalHours100: '255',
  }));
  assert.equal(entry(unchanged.next).hours100, 255);
  assert.equal(entry(unchanged.next).costCents, 51000);
  assert.equal(linkedFlight(unchanged.next).hours100, 255);
  assert.equal(linkedFlight(unchanged.next).costCents, 51000);
  assert.equal(entry(unchanged.next).modifications.length, 0);
  assert.equal(entry(data).hours100, 255);
  const changed = h.prepareCorrection(data, 'flight-a', correction(data, 'flight-a', {
    hours: '2.7', originalHours100: '255',
  })).next;
  assert.equal(entry(changed).hours100, 270);
  assert.equal(linkedFlight(changed).hours100, 270);
});

test('cancellations and no-shows do not advance the flown logbook sequence', () => {
  const h = createHarness(), data = fixture();
  data.school.registry.entries = [
    {id: 'flight-fictional', aircraft: 'HP-880BL', book: 'FICTICIA-009', bookStatus: 'flown'},
    {id: 'cancel-fictional', aircraft: 'HP-880BL', book: '', bookStatus: 'cancelled'},
    {id: 'noshow-fictional', aircraft: 'HP-880BL', book: '', bookStatus: 'no-show'},
    {id: 'weather-fictional', aircraft: 'HP-880BL', book: 'FICTICIA-999', bookStatus: 'weather'},
    {id: 'maintenance-fictional', aircraft: 'HP-880BL', book: '', bookStatus: 'maintenance'},
  ];
  assert.equal(h.nextBook('HP-880BL', data), 'FICTICIA-010');
  data.school.registry.entries = [{id: 'legacy-fictional', aircraft: 'HP-880BL', book: 'REGISTRO-004'}];
  assert.equal(h.nextBook('HP-880BL', data), 'REGISTRO-005', 'legacy flown logbooks without a status remain in sequence');
  data.school.registry.entries = data.school.registry.entries.filter(row => row.bookStatus === 'cancelled');
  assert.equal(h.nextBook('HP-880BL', data), '1', 'an aircraft without a flown log starts at one');
});

test('consecutive registrations and duplicate request IDs cannot double-count hours, logs or charges', () => {
  const h = createHarness(), first = createFlight(h), before = clone(first);
  const duplicate = h.prepareRegistration(first, form(fixture()), 'flight-a');
  assert.equal(duplicate.duplicate, true); assert.deepEqual(plain(duplicate.next), before);
  const result = sequence(h);
  assert.deepEqual(totals(aircraft(result)), expectedTotals(375, 500, 625));
  assert.deepEqual(result.school.registry.entries.map(r => r.aircraftHours100), [275, 150, 200]);
  assert.equal(result.school.students[0].registryFlights.length, 3);
  assert.equal(result.school.students[0].registryFlights.reduce((n, r) => n + r.costCents, 0), 130000);
});

for (const [name, changes] of [
  ['missing right current', {tacRightCurrent: ''}],
  ['missing Hobbs current', {hobbsCurrent: ''}],
  ['missing previous meter', {tacLeftPrevious: ''}],
  ['backward meter', {tacRightCurrent: '799.00'}],
  ['stale previous meter', {tacLeftPrevious: '499.00'}],
  ['invalid precision', {hobbsCurrent: '1002.751'}],
]) test('incomplete or invalid capture is atomic: ' + name, () => {
  const h = createHarness(), base = fixture(), before = clone(base);
  assert.throws(() => createFlight(h, base, 'flight-a', changes), /lecturas|cambió|Hobbs|TAC/i);
  assert.deepEqual(base, before);
});

for (const [name, changes] of [
  ['left engine', {tacLeftCurrent: '500.00'}],
  ['right engine', {tacRightCurrent: '800.00'}],
  ['Hobbs', {hobbsCurrent: '1000.00'}],
]) test('new dual capture rejects a zero delta for ' + name + ' consistently with the dashboard', () => {
  const h = createHarness(), base = fixture(), before = clone(base);
  assert.throws(() => createFlight(h, base, 'flight-a', changes), /lecturas|mayor|positivo|Hobbs|TAC/i);
  assert.deepEqual(base, before);
});

test('dual correction rejects incomplete, backward and zero changed readings atomically', () => {
  const h = createHarness(), base = createFlight(h), original = clone(base);
  for (const changes of [{hobbsCurrent: ''}, {tacLeftCurrent: '499.99'}, {tacRightCurrent: '800.00'}]) {
    assert.throws(() => h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', changes)), /lecturas|mayor|positivo|Hobbs|TAC/i);
    assert.deepEqual(base, original);
  }
});

test('negative component correction is rejected without leaking partially changed inspection totals', () => {
  const h = createHarness(), base = createFlight(h); aircraft(base).ciclos_totales = '0.10';
  const original = clone(base);
  assert.throws(() => h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {
    tacLeftCurrent: '500.50', hobbsCurrent: '1001.00',
  })), /negativ/i);
  assert.deepEqual(base, original);
});

test('an uncharged flight keeps a zero linked charge after person and Hobbs correction', () => {
  const h = createHarness(), base = createFlight(h, fixture(), 'flight-a', {charge: false, rate: '200.00'});
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {hours: '3.50', hobbsCurrent: '1003.25'})).next;
  assertHours(next, 'flight-a', 325); assert.equal(entry(next).hours100, 350);
  assert.equal(entry(next).costCents, 0); assert.equal(linkedFlight(next).costCents, 0);
});

test('engine-only correction changes its engine and propeller, preserving Hobbs, inspections and person ledger', () => {
  const h = createHarness(), base = createFlight(h), original = clone(base);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {tacLeftCurrent: '501.75'})).next;
  assert.deepEqual(totals(aircraft(next)), expectedTotals(175, 250, 275));
  assertHours(next, 'flight-a', 275);
  assert.deepEqual(linkedFlight(next), linkedFlight(base)); assert.deepEqual(base, original);
  assert.equal(entry(next).modifications.length, 1);
  assert.equal(aircraft(next).bitacora_tac[0].modificaciones.length, 1);
});

test('Hobbs-only correction changes inspection balances and both linked hour logs without changing components', () => {
  const h = createHarness(), base = createFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {hobbsCurrent: '1003.25'})).next;
  assert.deepEqual(totals(aircraft(next)), expectedTotals(125, 250, 325));
  assertHours(next, 'flight-a', 325);
  assert.equal(aircraft(next).bitacora_tac[0].hobbsHours100, 325);
  assert.equal(aircraft(next).bitacora_horas[0].hobbsHours100, 325);
  assert.equal(entry(next).hobbsHours100, 325);
  assert.equal(aircraft(next).ultimo_venc_hv, '3.25');
  assert.equal(aircraft(next).bitacora_vencimientos.length, aircraft(base).bitacora_vencimientos.length);
  assert.deepEqual(linkedFlight(next), linkedFlight(base));
});

test('downward correction subtracts each component once and retains historical balances', () => {
  const h = createHarness(), base = createFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {
    tacLeftCurrent: '500.50', tacRightCurrent: '800.75', hobbsCurrent: '1001.00',
  })).next;
  assert.deepEqual(totals(aircraft(next)), expectedTotals(50, 75, 100));
  assertHours(next, 'flight-a', 100);
  const final = h.prepareDeletion(next, 'flight-a').next;
  assert.deepEqual(totals(aircraft(final)), initialTotals);
  assert.equal(final.school.students[0].registryFlights.length, 0);
});

test('person-only correction changes student hours and linked charge without rewriting aircraft history', () => {
  const h = createHarness(), base = createFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {hours: '3.50'})).next;
  assert.deepEqual(aircraft(next), aircraft(base));
  assertHours(next, 'flight-a', 275);
  assert.equal(entry(next).hours100, 350); assert.equal(linkedFlight(next).hours100, 350);
  assert.equal(entry(next).costCents, 70000); assert.equal(linkedFlight(next).costCents, 70000);
  assert.equal(entry(next).modifications[0].before.costCents, 60000);
  assert.equal(entry(next).modifications[0].after.costCents, 70000);
});

test('legacy engine-only correction preserves historical accounted hours when measured Hobbs differs', () => {
  const h = createHarness(), base = legacyFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {tacLeftCurrent: '501.75'})).next;
  assert.deepEqual(totals(aircraft(next)), expectedTotals(175, 250, 250));
  assertHours(next, 'flight-a', 250);
  assert.equal(entry(next).hobbsCurrent100 - entry(next).hobbsPrevious100, 275);
});

test('legacy person-only correction preserves accounted aircraft hours and every aircraft byte', () => {
  const h = createHarness(), base = legacyFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {hours: '3.50'})).next;
  assertHours(next, 'flight-a', 250); assert.deepEqual(aircraft(next), aircraft(base));
  assert.equal(linkedFlight(next).costCents, 70000);
});

test('explicit legacy Hobbs correction uses old accounted hours as the delta baseline', () => {
  const h = createHarness(), base = legacyFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {hobbsCurrent: '1003.25'})).next;
  assert.deepEqual(totals(aircraft(next)), expectedTotals(125, 250, 325));
  assertHours(next, 'flight-a', 325);
});

test('repeating identical correction creates no extra audit, undo, hours or component record', () => {
  const h = createHarness(), base = createFlight(h), input = correction(base, 'flight-a', {hobbsCurrent: '1003.25'});
  const once = h.prepareCorrection(base, 'flight-a', input).next;
  const twice = h.prepareCorrection(once, 'flight-a', input).next;
  assert.deepEqual(plain(twice), plain(once));
});

test('correction audit retains exact before/after aircraft hours, meter readings, reason and charges', () => {
  const h = createHarness(), base = createFlight(h);
  const next = h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {
    hobbsCurrent: '1003.25', hours: '3.50', reason: 'Rectificación ficticia documentada',
  })).next;
  const audit = entry(next).modifications.at(-1);
  assert.equal(audit.reason, 'Rectificación ficticia documentada');
  assert.equal(audit.before.aircraftHours100, 275); assert.equal(audit.after.aircraftHours100, 325);
  assert.equal(audit.before.hobbsCurrent100, 100275); assert.equal(audit.after.hobbsCurrent100, 100325);
  assert.equal(audit.before.costCents, 60000); assert.equal(audit.after.costCents, 70000);
  const diff = Audit.diff(base, next);
  assert(diff.some(row => row.path.endsWith('horas_acum_50') && row.before === '15.25' && row.after === '15.75'));
  assert(diff.some(row => row.path.endsWith('aircraftHours100') && row.before === 275 && row.after === 325));
  assert(!diff.some(row => row.path.includes('ciclos_totales')));
});

test('latest correction rejects a missing linked hours row without changing the input', () => {
  const h = createHarness(), base = createFlight(h); aircraft(base).bitacora_horas = [];
  const original = clone(base);
  assert.throws(() => h.prepareCorrection(base, 'flight-a', correction(base, 'flight-a', {tacLeftCurrent: '501.75'})), /horas|vinculad/i);
  assert.deepEqual(base, original);
});

test('historical dual meter correction rebases a continuous suffix with an audit and unchanged charges', () => {
  const h = createHarness(), good = sequence(h), base = clone(good), a = aircraft(base);
  const target = entry(base, 'flight-b'), following = entry(base, 'flight-c');
  const targetGood = clone(target), followingGood = clone(following), targetTac = a.bitacora_tac.find(row => row.registryId === target.id), followingTac = a.bitacora_tac.find(row => row.registryId === following.id);
  const addOffset = (row, key, amount) => { row[key] = Number(row[key]) + amount; };
  for (const [previous, current, duration] of [
    ['tacLeftPrevious100', 'tacLeftCurrent100', 'tacLeftHours100'],
    ['tacRightPrevious100', 'tacRightCurrent100', 'tacRightHours100'],
    ['hobbsPrevious100', 'hobbsCurrent100', 'hobbsHours100'],
  ]) {
    addOffset(target, current, 90000); addOffset(target, duration, 90000);
    addOffset(targetTac, current, 90000); addOffset(targetTac, duration, 90000);
    const targetHour = a.bitacora_horas.find(row => row.registryId === target.id);
    addOffset(targetHour, current, 90000); addOffset(targetHour, duration, 90000);
    addOffset(following, previous, 90000); addOffset(following, current, 90000);
    addOffset(followingTac, previous, 90000); addOffset(followingTac, current, 90000);
    const followingHour = a.bitacora_horas.find(row => row.registryId === following.id);
    addOffset(followingHour, previous, 90000); addOffset(followingHour, current, 90000);
  }
  target.aircraftHours100 += 90000; targetTac.hv = '901.50'; a.bitacora_horas.find(row => row.registryId === target.id).hv = '901.50';
  for (const field of ['tac_izq_anterior','tac_der_anterior','hobbs_anterior']) following.aircraftBefore[field] = (Number(following.aircraftBefore[field]) + 900).toFixed(2);
  for (const key of ['horas_acum_50','horas_acum_100','horas_totales','horas_limite','ciclos_totales','ciclos_limite','helice1_ciclos','helice2_ciclos']) a[key] = (Number(a[key]) + 900).toFixed(2);
  for (const row of a.bitacora_horas) if ([target.id, following.id].includes(row.registryId)) row.acum = (Number(row.acum) + 900).toFixed(2);
  for (const row of a.bitacora_vencimientos) if ([target.id, following.id].includes(row.registryId)) for (const component of row.componentes) {
    if (component.total !== null) { component.total = +(Number(component.total) + 900).toFixed(2); component.remanentes = component.limite == null ? null : +(Number(component.limite) - component.total).toFixed(2); }
    if (row.registryId === target.id) component.ingresadas = +(Number(component.ingresadas || 0) + 900).toFixed(2);
  }
  for (const [key, value] of [['tac_izq_anterior',followingGood.tacLeftCurrent100],['tac_der_anterior',followingGood.tacRightCurrent100],['hobbs_anterior',followingGood.hobbsCurrent100]]) a[key] = (Number(value) / 100 + 900).toFixed(2);
  const result = h.prepareCorrection(base, 'flight-b', correction(base, 'flight-b', {
    tacLeftCurrent: (targetGood.tacLeftCurrent100 / 100).toFixed(2),
    tacRightCurrent: (targetGood.tacRightCurrent100 / 100).toFixed(2),
    hobbsCurrent: (targetGood.hobbsCurrent100 / 100).toFixed(2),
    hours: '1.5', originalHours100: '150',
  })).next;
  const correctedAircraft = aircraft(result), correctedTarget = entry(result, 'flight-b'), correctedFollowing = entry(result, 'flight-c');
  for (const key of ['tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100']) assert.equal(correctedTarget[key], targetGood[key]);
  for (const key of ['tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100']) assert.equal(correctedFollowing[key], followingGood[key]);
  assert.deepEqual(totals(correctedAircraft), totals(aircraft(good)));
  for (const key of meterKeys) assert.equal(correctedAircraft[key], aircraft(good)[key]);
  assert.equal(correctedTarget.hours100, targetGood.hours100); assert.equal(correctedFollowing.hours100, followingGood.hours100);
  assert.equal(correctedTarget.costCents, targetGood.costCents); assert.equal(linkedFlight(result, 'flight-b').costCents, linkedFlight(good, 'flight-b').costCents);
  assert.equal(correctedFollowing.costCents, followingGood.costCents); assert.equal(linkedFlight(result, 'flight-c').costCents, linkedFlight(good, 'flight-c').costCents);
  assert.ok(correctedFollowing.modifications.some(row => /rebas/i.test(row.reason)));
  assert.ok(correctedAircraft.bitacora_tac.find(row => row.registryId === 'flight-c').modificaciones.some(row => /rebas/i.test(row.razon)));
  assert.equal(correctedAircraft.bitacora_vencimientos.at(-1).registryId, 'flight-b');
  assert.ok(correctedAircraft.bitacora_vencimientos.slice(0,-1).flatMap(row => row.modificaciones || []).some(row => /rebase/i.test(row.razon)));
  const actualDeletion = h.prepareDeletion(result, 'flight-b').next, expectedDeletion = h.prepareDeletion(good, 'flight-b').next;
  const snapshotState = data => aircraft(data).bitacora_vencimientos.map(row => ({registryId: row.registryId, componentes: row.componentes}));
  assert.deepEqual(snapshotState(actualDeletion), snapshotState(expectedDeletion), 'la eliminación revierte también el delta de la corrección añadida al final');
  assert.deepEqual(totals(aircraft(actualDeletion)), totals(aircraft(expectedDeletion)));
  assert.deepEqual(aircraft(actualDeletion).bitacora_tac.map(({modificaciones,...row})=>row), aircraft(expectedDeletion).bitacora_tac.map(({modificaciones,...row})=>row));
  assert.deepEqual(aircraft(actualDeletion).bitacora_horas, aircraft(expectedDeletion).bitacora_horas);
  assert.equal(actualDeletion.school.registry.deletedEntries[0].modifications.length, 1, 'la auditoría queda en la entrada eliminada');
  assert.ok(aircraft(actualDeletion).bitacora_tac.some(row=>row.modificaciones?.some(audit=>/rebas/i.test(audit.razon))), 'se conserva la auditoría de rebase en el historial restante');
});


const permutations = [
  ['flight-a', 'flight-b', 'flight-c'], ['flight-a', 'flight-c', 'flight-b'],
  ['flight-b', 'flight-a', 'flight-c'], ['flight-b', 'flight-c', 'flight-a'],
  ['flight-c', 'flight-a', 'flight-b'], ['flight-c', 'flight-b', 'flight-a'],
];
for (const order of permutations) test('dual deletion restores totals, charges and earliest bases in order ' + order.join(', '), () => {
  const h = createHarness(), base = fixture(), movements = {
    'flight-a': [125, 250, 275], 'flight-b': [200, 100, 150], 'flight-c': [50, 150, 200],
  };
  let data = sequence(h, base), remaining = new Set(Object.keys(movements));
  const deleted = new Set();
  for (const id of order) {
    const original = clone(data); data = h.prepareDeletion(data, id).next;
    remaining.delete(id); deleted.add(id);
    const sums = [...remaining].reduce((acc, rid) => acc.map((v, i) => v + movements[rid][i]), [0, 0, 0]);
    assert.deepEqual(totals(aircraft(data)), expectedTotals(...sums));
    assert.equal(aircraft(data).bitacora_tac.length, remaining.size);
    assert.equal(aircraft(data).bitacora_horas.length, remaining.size);
    assert.equal(data.school.registry.entries.length, remaining.size);
    assert.equal(data.school.students[0].registryFlights.length, remaining.size);
    assert.equal(data.school.registry.deletedEntries.length, deleted.size);
    assert.equal(original.school.registry.entries.length, remaining.size + 1);
    for (const snapshot of data.undoFleet[H.key]) {
      assert(!snapshot.bitacora_tac.some(row => deleted.has(row.registryId)), 'undo cannot resurrect a deleted TAC');
      assert(!snapshot.bitacora_horas.some(row => deleted.has(row.registryId)), 'undo cannot resurrect deleted hours');
    }
    for (const row of aircraft(data).bitacora_vencimientos) assert(!deleted.has(row.registryId));
    for (const row of aircraft(data).bitacora_tac)
      assert.equal(aircraft(data).bitacora_horas[row.hour_index].registryId, row.registryId);
  }
  assert.deepEqual(project(aircraft(data), meterKeys), project(aircraft(base), meterKeys));
  assert.equal(data.school.students[0].registryFlights.reduce((n, row) => n + row.costCents, 0), 0);
});

test('deleting the latest flight restores the previous flight Hobbs in the latest-hours indicator', () => {
  const h = createHarness(), data = sequence(h), next = h.prepareDeletion(data, 'flight-c').next;
  assert.equal(aircraft(next).ultimo_venc_registry_id, 'flight-b');
  assert.equal(aircraft(next).ultimo_venc_hv, '1.50', 'the prior flight Hobbs differs from both engine deltas');
  assert.deepEqual(project(aircraft(next), meterKeys), {
    tac_izq_anterior: '503.25', tac_der_anterior: '803.50', hobbs_anterior: '1004.25',
  });
});

test('historical deletion shifts later component audit totals and remaining limits by each engine delta', () => {
  const h = createHarness(), data = sequence(h), next = h.prepareDeletion(data, 'flight-a').next;
  const records = aircraft(next).bitacora_vencimientos;
  assert.equal(records.length, 2);
  const first = Object.fromEntries(records[0].componentes.map(c => [c.key, c]));
  assert.equal(first.motor.total, 125.40); assert.equal(first.motor.ingresadas, 2.00);
  assert.equal(first.helices.total, 457.70); assert.equal(first.helices.ingresadas, 1.00);
  assert.equal(first.helice1.total, 91.01); assert.equal(first.helice2.total, 235.56);
  assert.equal(first.motor.remanentes, 1874.60); assert.equal(first.helices.remanentes, 1642.30);
  const last = Object.fromEntries(records[1].componentes.map(c => [c.key, c]));
  assert.equal(last.motor.total, 125.90); assert.equal(last.helices.total, 459.20);
  assert.equal(last.helice1.total, 91.51); assert.equal(last.helice2.total, 237.06);
  const removed = next.school.registry.deletedEntries.at(-1);
  assert.equal(removed.id, 'flight-a'); assert.equal(removed.aircraftHours100, 275);
  assert.equal(removed.costCents, 60000); assert.match(removed.deletedAt, /^2026-/);
});

test('legacy out-of-order deletion uses meter continuity when creation timestamps are absent or equal', () => {
  const h = createHarness(), base = fixture(); let data = sequence(h, base);
  for (const e of data.school.registry.entries) { delete e.aircraftPreviousTacId; e.createdAt = 'fecha legada inválida'; }
  for (const id of ['flight-b', 'flight-a', 'flight-c']) data = h.prepareDeletion(data, id).next;
  assert.deepEqual(totals(aircraft(data)), initialTotals);
  assert.deepEqual(project(aircraft(data), meterKeys), project(aircraft(base), meterKeys));
});

test('ambiguous legacy predecessor history is rejected instead of choosing an arbitrary dual baseline', () => {
  const h = createHarness(); let data = sequence(h);
  for (const e of data.school.registry.entries) delete e.aircraftPreviousTacId;
  data = h.prepareDeletion(data, 'flight-a').next;
  data.school.registry.deletedEntries.push({...clone(data.school.registry.deletedEntries[0]), id: 'ambiguous-old-a'});
  data = h.prepareDeletion(data, 'flight-b').next;
  const original = clone(data);
  assert.throws(() => h.prepareDeletion(data, 'flight-c'), /base|historial|cadena|ambigu|seguridad|lecturas/i);
  assert.deepEqual(data, original);
});

test('a new meter chain restores its own baseline rather than a previously deleted flight chain', () => {
  const h = createHarness(); let data = sequence(h);
  for (const id of ['flight-a', 'flight-b', 'flight-c']) data = h.prepareDeletion(data, id).next;
  Object.assign(aircraft(data), {tac_izq_anterior: '700.00', tac_der_anterior: '900.00', hobbs_anterior: '1200.00'});
  const newBase = clone(data);
  data = createFlight(h, data, 'new-a', {book: 'NUEVA-1', tacLeftCurrent: '701.00', tacRightCurrent: '902.00', hobbsCurrent: '1202.25'});
  data = createFlight(h, data, 'new-b', {book: 'NUEVA-2', tacLeftCurrent: '703.00', tacRightCurrent: '903.00', hobbsCurrent: '1204.00'});
  data = h.prepareDeletion(data, 'new-a').next; data = h.prepareDeletion(data, 'new-b').next;
  assert.deepEqual(totals(aircraft(data)), totals(aircraft(newBase)));
  assert.deepEqual(project(aircraft(data), meterKeys), project(aircraft(newBase), meterKeys));
});

test('a new chain can reuse old meter readings without attaching to old deleted predecessors', () => {
  const h = createHarness(); let data = sequence(h);
  for (const id of ['flight-a', 'flight-b', 'flight-c']) data = h.prepareDeletion(data, id).next;
  // Deliberately reuse the final readings of the old first flight as a new baseline.
  Object.assign(aircraft(data), {tac_izq_anterior: '501.25', tac_der_anterior: '802.50', hobbs_anterior: '1002.75'});
  const newBase = clone(data);
  data = createFlight(h, data, 'new-a', {book: 'NUEVA-1', tacLeftCurrent: '503.25', tacRightCurrent: '803.50', hobbsCurrent: '1004.25'});
  data = h.prepareDeletion(data, 'new-a').next;
  assert.deepEqual(project(aircraft(data), meterKeys), project(aircraft(newBase), meterKeys));
});

test('deleting an old flight shifts inspection snapshots and offsets without undoing a later reset', () => {
  const h = createHarness(); let data = sequence(h), d = aircraft(data);
  d.bitacora_inspecciones = [{tipo: 100, proxima: 50, hour_offset: 2, fecha: '02/12/2026', hora: '8:00 a. m.', before50: '16.75', before100: '66.75'}];
  d.horas_acum_50 = d.horas_acum_100 = d.horas_totales = d.horas_limite = '2.00';
  d.bitacora_horas[2].acum = '2.00';
  const next = h.prepareDeletion(data, 'flight-a').next, a = aircraft(next);
  assert.equal(a.horas_acum_50, '2.00'); assert.equal(a.horas_acum_100, '2.00');
  assert.equal(a.bitacora_inspecciones[0].before50, '14.00');
  assert.equal(a.bitacora_inspecciones[0].before100, '64.00');
  assert.equal(a.bitacora_inspecciones[0].hour_offset, 1);
  assert.equal(a.bitacora_horas[1].acum, '2.00');
  assert.doesNotThrow(() => ResetGuard.protect(data, next, {role: 'Director'}));
});

test('manual 50-hour reset retains its event and moves only the effective deletion boundary', () => {
  const h = createHarness(); let data = sequence(h), d = aircraft(data);
  d.bitacora_reinicios_inspeccion = [{id: 'fictional-reset', limitHours: 50, before: '16.75', after: '0.00',
    hour_offset: 2, effective_hour_offset: 2, reason: 'Reinicio ficticio', createdAt: '2026-12-02T13:00:00.000Z'}];
  d.horas_acum_50 = d.horas_totales = '2.00';
  const beforeReset = clone(d.bitacora_reinicios_inspeccion[0]), next = h.prepareDeletion(data, 'flight-a').next;
  const a = aircraft(next), reset = a.bitacora_reinicios_inspeccion[0];
  assert.deepEqual(reset, {...beforeReset, effective_hour_offset: 1});
  assert.equal(a.horas_acum_50, '2.00'); assert.equal(a.horas_acum_100, '66.00');
  assert.doesNotThrow(() => ResetGuard.protect(data, next, {role: 'Director'}));
});

test('a flight correction before a later inspection adjusts its snapshot and preserves current inspection balances', () => {
  const h = createHarness(), data = createFlight(h), d = aircraft(data);
  d.bitacora_inspecciones = [{tipo: 100, proxima: 50, hour_offset: 1,
    fecha: '02/12/2026', hora: '10:00 a. m.', before50: '15.25', before100: '65.25'}];
  d.horas_acum_50 = d.horas_acum_100 = d.horas_totales = d.horas_limite = '0.00';
  const next = h.prepareCorrection(data, 'flight-a', correction(data, 'flight-a', {hobbsCurrent: '1003.25'})).next;
  assert.equal(aircraft(next).horas_acum_50, '0.00'); assert.equal(aircraft(next).horas_acum_100, '0.00');
  assert.equal(aircraft(next).bitacora_inspecciones[0].before50, '15.75');
  assert.equal(aircraft(next).bitacora_inspecciones[0].before100, '65.75');
  assert.doesNotThrow(() => ResetGuard.protect(data, next, {role: 'Director'}));
});

test('deletion rejects a missing hours link without removing the entry, student hours or charge', () => {
  const h = createHarness(), data = createFlight(h); aircraft(data).bitacora_horas = [];
  const original = clone(data);
  assert.throws(() => h.prepareDeletion(data, 'flight-a'), /horas vinculada/i);
  assert.deepEqual(data, original);
});

test('a damaged dual TAC cannot fall back to conventional component reversal on deletion', () => {
  const h = createHarness(), data = createFlight(h);
  delete aircraft(data).bitacora_tac[0].tacRightHours100;
  const original = clone(data);
  assert.throws(() => h.prepareDeletion(data, 'flight-a'), /lecturas|dual|bitácora|TAC/i);
  assert.deepEqual(data, original);
});

test('course-linked student hours and charge are corrected and removed in their original course', () => {
  const h = createHarness(), base = fixture();
  base.school.students[0].courses = [{id: 'course-fictional', type: 'multi', status: 'Activo', flights: [], payments: [{id: 'paid-fictional', cents: 10000}]}];
  const data = createFlight(h, base);
  assert.equal(entry(data).courseId, 'course-fictional'); assert.equal(linkedFlight(data).hours100, 300);
  const corrected = h.prepareCorrection(data, 'flight-a', correction(data, 'flight-a', {hours: '3.50'})).next;
  assert.equal(linkedFlight(corrected).costCents, 70000);
  const next = h.prepareDeletion(corrected, 'flight-a').next;
  assert.equal(next.school.students[0].courses[0].flights.length, 0);
  assert.deepEqual(next.school.students[0].courses[0].payments, base.school.students[0].courses[0].payments);
});

test('charter client charges and pilot ground time stay independent of aircraft Hobbs', () => {
  const h = createHarness(), base = fixture();
  const data = createFlight(h, base, 'flight-a', {operationType: 'charter', person: 'Cliente Ficticio', timeOnGround: '1.25'});
  assert.equal(entry(data).personKind, 'client'); assert.equal(entry(data).timeOnGround100, 125);
  assert.equal(linkedFlight(data).costCents, 60000);
  const pay = Honorarios.addFlightPay(entry(data), {flightCents: 5000, groundCents: 5000});
  assert.equal(pay.flightHours100, 300); assert.equal(pay.flightPayCents, 15000);
  assert.equal(pay.groundPayCents, 6250); assert.equal(pay.totalCents, 21250);
  const next = h.prepareDeletion(data, 'flight-a').next;
  assert.equal(next.school.registry.clients[0].flights.length, 0);
});

test('real pilot honoraria use person flight hours and accept a meter-only correction without duplication', () => {
  const h = createHarness(), base = fixture(), data = createFlight(h, base);
  Honorarios.applyNewEntries(base, data, {role: 'Director'});
  assert.equal(entry(data).pilotHonorarium.flightHours100, 300);
  assert.equal(entry(data).pilotHonorarium.totalCents, 15000);
  assert.equal(data.school.honorarios.records.length, 1);
  const next = h.prepareCorrection(data, 'flight-a', correction(data, 'flight-a', {hobbsCurrent: '1003.25'})).next;
  assert.doesNotThrow(() => Honorarios.protect(data, next));
  Honorarios.applyNewEntries(data, next, {role: 'Director'});
  assert.deepEqual(next.school.honorarios, data.school.honorarios);
  const report = Honorarios.report(next, 'pilot-fictional', '2026-12-02');
  assert.equal(report.rows.length, 1); assert.equal(report.pilots[0].flightHours100, 300);
  assert.equal(report.pilots[0].totalCents, 15000);
});

test('existing server protection still rejects changing person hours or deleting a flight with posted honoraria', () => {
  const h = createHarness(), base = fixture(), data = createFlight(h, base);
  Honorarios.applyNewEntries(base, data, {role: 'Director'});
  const corrected = h.prepareCorrection(data, 'flight-a', correction(data, 'flight-a', {hours: '3.50'})).next;
  assert.throws(() => Honorarios.protect(data, corrected), /honorarios registrados/);
  const deleted = h.prepareDeletion(data, 'flight-a').next;
  assert.throws(() => Honorarios.protect(data, deleted), /bitácora eliminada|honorarios.*retiran|eliminación auditada/i);
  assert.equal(data.school.honorarios.records.length, 1);
});

test('monomotor registration, correction and deletion keep conventional TAC and linked charge behavior', () => {
  const h = createHarness(), base = fixture();
  base.fleet.HP_1784 = {tac_anterior: '100.00', horas_acum_50: '10.00', horas_totales: '10.00',
    horas_acum_100: '60.00', horas_limite: '60.00', ciclos_totales: '20.00', ciclos_limite: '30.00',
    limite_motor: '2000', limite_helice: '2000', bitacora_tac: [], bitacora_horas: [], bitacora_vencimientos: []};
  const data = h.prepareRegistration(base, form(base, {aircraft: 'HP-1784', previous: '100.00', current: '102.00', hours: '2.6'}), 'mono-a').next;
  const d = aircraft(data, 'HP-1784');
  assert.equal(d.horas_acum_50, '12.00'); assert.equal(d.ciclos_totales, '22.00'); assert.equal(d.ciclos_limite, '32.00');
  assert.equal(entry(data, 'mono-a').aircraftHours100, 200); assert.equal(linkedFlight(data, 'mono-a').hours100, 260);
  const corrected = h.prepareCorrection(data, 'mono-a', correction(data, 'mono-a', {current: '102.50', hours: '3.00'})).next;
  assert.equal(aircraft(corrected, 'HP-1784').horas_acum_50, '12.50');
  assert.equal(aircraft(corrected, 'HP-1784').ciclos_totales, '22.50');
  assert.equal(linkedFlight(corrected, 'mono-a').costCents, 60000);
  const next = h.prepareDeletion(corrected, 'mono-a').next, final = aircraft(next, 'HP-1784');
  assert.equal(final.horas_acum_50, '10.00'); assert.equal(final.horas_acum_100, '60.00');
  assert.equal(final.ciclos_totales, '20.00'); assert.equal(final.ciclos_limite, '30.00'); assert.equal(final.tac_anterior, '100.00');
  assert.deepEqual(aircraft(next), aircraft(base), 'the dual aircraft stays untouched');
});
