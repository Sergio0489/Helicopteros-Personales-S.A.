'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const H = require('./helpers/registro-dual-harness.cjs');

// The complete production director-save handler, its guards, honoraria and audit
// run locally. Only the Firebase SDK transport/auth adapters are in-memory fakes.
// REGISTRO_SOURCE_ROOT selects both browser functions and server modules together.
function server(initial) {
  const director = require(path.join(H.root, 'functions/role-ids.js')).DIRECTOR_UID;
  const user = {uid: director, email: 'director@example.test', emailVerified: true, disabled: false};
  const store = {
    dashboard: {schemaVersion: 1, operation: 'fictional-before', revision: 4, payload: JSON.stringify(initial)},
    accountRequests: {[director]: {role: 'Director', assignedAt: '2026-01-01T00:00:00.000Z', profile: {name: 'Director Ficticio'}}},
  };
  const get = key => key.split('/').filter(Boolean).reduce((value, part) => value?.[part], store) ?? null;
  function put(key, value) {
    const parts = key.split('/').filter(Boolean), last = parts.pop();
    if (last === undefined) { for (const name of Object.keys(store)) delete store[name]; Object.assign(store, structuredClone(value)); return; }
    let target = store; for (const part of parts) target = target[part] ||= {};
    target[last] = structuredClone(value);
  }
  const snapshot = value => ({val: () => structuredClone(value), exists: () => value !== null});
  const db = {ref: (key = '') => ({
    get: async () => snapshot(get(key)),
    transaction: async update => {
      const previous = structuredClone(get(key)), next = update(structuredClone(previous));
      if (next === undefined) return {committed: false, snapshot: snapshot(previous)};
      put(key, next); return {committed: true, snapshot: snapshot(next)};
    },
    update: async patch => { for (const [name, value] of Object.entries(patch)) put([key, name].filter(Boolean).join('/'), value); },
  })};
  const endpoints = {};
  vm.runInNewContext(fs.readFileSync(path.join(H.root, 'functions/index.js'), 'utf8'), {
    // Use host JSON so the real CommonJS guards and VM handler share one data
    // realm, as they do in production; otherwise deepStrictEqual rejects arrays
    // solely because their prototypes came from different test VM contexts.
    Buffer, URL, URLSearchParams, JSON, structuredClone, exports: endpoints,
    require(id) {
      if (id === 'firebase-functions/v2/https') return {onRequest: (_options, handler) => handler};
      if (id === 'firebase-admin/app') return {initializeApp() {}};
      if (id === 'firebase-admin/auth') return {getAuth: () => ({
        verifyIdToken: async token => { assert.equal(token, 'fictional-token'); return {uid: user.uid}; },
        getUser: async uid => { assert.equal(uid, user.uid); return structuredClone(user); },
      })};
      if (id === 'firebase-admin/database') return {getDatabase: () => db};
      return require(id.startsWith('./') ? path.join(H.root, 'functions', id.slice(2)) : id);
    },
  }, {filename: 'director-save-production-handler.js'});
  return {
    payload: () => JSON.parse(store.dashboard.payload),
    snapshot: () => structuredClone(store),
    operation: () => store.dashboard.operation,
    audit: () => Object.values(store.dashboard.auditPending || {}),
    async save(payload, reason = 'Prueba de integración ficticia', operation = store.dashboard.operation) {
      let status = 200, body;
      const response = {set() {}, status(value) { status = value; return response; }, json(value) { body = value; }, end() {}};
      await endpoints.accountRegistration({method: 'POST', headers: {authorization: 'Bearer fictional-token'},
        body: {action: 'director-save', payload: JSON.stringify(payload), operation, reason}}, response);
      return {status, body: structuredClone(body)};
    },
  };
}
async function registered() {
  const h = H.createHarness(), base = H.fixture(), db = server(base);
  const result = await db.save(H.createFlight(h, base));
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return {h, db, result};
}

test('director-save persists manual Hobbs once with one pilot honorarium and one complete audit event', async () => {
  const h = H.createHarness(), base = H.fixture(), db = server(base), operation = db.operation();
  const submitted = H.createFlight(h, base), result = await db.save(submitted, 'Alta ficticia de Hobbs manual', operation);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = db.payload(), entry = H.entry(saved), aircraft = H.aircraft(saved);
  assert.equal(entry.aircraftHours100, 275); assert.equal(aircraft.horas_acum_50, '15.25');
  assert.equal(aircraft.bitacora_horas[0].hv, '2.75');
  assert.equal(entry.hours100, 300); assert.equal(entry.costCents, 60000);
  assert.equal(entry.pilotHonorarium.flightHours100, 300); assert.equal(entry.pilotHonorarium.totalCents, 15000);
  assert.equal(saved.school.honorarios.records.length, 1);
  assert.equal(result.body.schoolSync.school.registry.entries[0].pilotHonorarium.totalCents, 15000);
  assert.equal(db.audit().length, 1); assert.equal(db.audit()[0].meta.reason, 'Alta ficticia de Hobbs manual');
  const changes = Object.values(db.audit()[0].chunks).flat();
  assert(changes.some(change => change.path.endsWith('aircraftHours100') && change.after === 275));
  assert(changes.some(change => change.path.endsWith('horas_acum_50') && change.before === '12.50' && change.after === '15.25'));
  const committed = db.snapshot(), retry = await db.save(submitted, 'Reintento ficticio', operation);
  assert.equal(retry.status, 409); assert.match(retry.body.error, /datos cambiaron/i);
  assert.deepEqual(db.snapshot(), committed, 'a replay cannot duplicate hours, fees or audit');
});

test('director-save accepts a Hobbs correction and preserves person hours, charge and posted pilot honorarium', async () => {
  const {h, db} = await registered(), before = db.payload();
  const proposed = h.prepareCorrection(before, 'flight-a', H.correction(before, 'flight-a', {hobbsCurrent: '1003.25'})).next;
  const result = await db.save(proposed, 'Corrección ficticia solo Hobbs');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = db.payload(), aircraft = H.aircraft(saved);
  assert.equal(H.entry(saved).aircraftHours100, 325); assert.equal(aircraft.horas_acum_50, '15.75');
  assert.equal(aircraft.horas_acum_100, '65.75'); assert.equal(aircraft.bitacora_horas[0].hv, '3.25');
  assert.equal(aircraft.ciclos_totales, '124.65'); assert.equal(aircraft.ciclos_limite, '459.20');
  assert.deepEqual(H.linkedFlight(saved), H.linkedFlight(before));
  assert.deepEqual(saved.school.honorarios, before.school.honorarios);
  assert.deepEqual(H.entry(saved).pilotHonorarium, H.entry(before).pilotHonorarium);
  assert.equal(H.entry(saved).modifications.length, 1);
  assert.equal(db.audit().length, 2);
  const changes = Object.values(db.audit().at(-1).chunks).flat();
  assert(changes.some(change => change.path.endsWith('aircraftHours100') && change.before === 275 && change.after === 325));
  assert(!changes.some(change => change.action === 'Modificado' && change.path.endsWith('costCents')),
    'audit may copy the unchanged charge into its new before/after snapshots, but cannot modify the charge');
});

test('director-save rejects changing person hours after pilot honoraria were posted and leaves memory unchanged', async () => {
  const {h, db} = await registered(), before = db.payload(), committed = db.snapshot();
  const proposed = h.prepareCorrection(before, 'flight-a', H.correction(before, 'flight-a', {hours: '3.50'})).next;
  const result = await db.save(proposed);
  assert.equal(result.status, 409); assert.match(result.body.error, /honorarios registrados/);
  assert.deepEqual(db.snapshot(), committed, 'payload, operation, revision and pending audit are unchanged');
});

test('director-save rejects deleting a flight with posted pilot honoraria and preserves all linked records', async () => {
  const {h, db} = await registered(), before = db.payload(), committed = db.snapshot();
  const proposed = h.prepareDeletion(before, 'flight-a').next, result = await db.save(proposed);
  assert.equal(result.status, 409); assert.match(result.body.error, /eliminar.*honorarios/i);
  assert.deepEqual(db.snapshot(), committed);
});

test('director-save accepts a legacy flight deletion before an inspection and audits the complete linked reversal', async () => {
  const h = H.createHarness(), initial = H.sequence(h), aircraft = H.aircraft(initial);
  // Existing historical entries have no posted pilot honoraria. Their accounted
  // hours are taken from their persisted rows, including when testing the baseline.
  const aHours = Number(aircraft.bitacora_horas[0].hv), bHours = Number(aircraft.bitacora_horas[1].hv), cHours = Number(aircraft.bitacora_horas[2].hv);
  aircraft.bitacora_inspecciones = [{tipo: 100, proxima: 50, hour_offset: 2,
    fecha: '02/12/2026', hora: '10:00 a. m.', before50: (12.5 + aHours + bHours).toFixed(2), before100: (62.5 + aHours + bHours).toFixed(2)}];
  for (const field of ['horas_acum_50', 'horas_acum_100', 'horas_totales', 'horas_limite']) aircraft[field] = cHours.toFixed(2);
  aircraft.bitacora_horas[2].acum = cHours.toFixed(2);
  const db = server(initial), proposed = h.prepareDeletion(initial, 'flight-a').next;
  const result = await db.save(proposed, 'Eliminación histórica ficticia verificada');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = db.payload(), d = H.aircraft(saved);
  assert.equal(d.bitacora_horas.length, 2); assert.equal(d.bitacora_tac.length, 2);
  assert.equal(d.horas_acum_50, cHours.toFixed(2)); assert.equal(d.horas_acum_100, cHours.toFixed(2));
  assert.equal(d.bitacora_inspecciones[0].hour_offset, 1);
  assert.equal(d.bitacora_inspecciones[0].before50, (12.5 + bHours).toFixed(2));
  assert.equal(d.bitacora_inspecciones[0].before100, (62.5 + bHours).toFixed(2));
  assert.equal(d.bitacora_horas[0].acum, (62.5 + bHours).toFixed(2));
  assert.equal(d.ciclos_totales, '125.90'); assert.equal(d.ciclos_limite, '459.20');
  assert.equal(saved.school.registry.entries.length, 2); assert.equal(saved.school.students[0].registryFlights.length, 2);
  assert.equal(saved.school.registry.deletedEntries[0].id, 'flight-a');
  assert.equal(saved.school.honorarios?.records?.length || 0, 0, 'historical survivors do not receive new honoraria');
  assert.equal(db.audit().length, 1);
  const changes = Object.values(db.audit()[0].chunks).flat();
  assert(changes.some(change => change.action === 'Eliminado' && change.path.includes('flight-a')));
  assert(changes.some(change => change.path.includes('bitacora_inspecciones') && change.path.endsWith('hour_offset') && change.before === 2 && change.after === 1));
});
