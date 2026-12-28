'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {createHash} = require('node:crypto');
const H = require('./helpers/registro-dual-harness.cjs');

// The complete production director-save handler, its guards, honoraria and audit
// run locally. Only the Firebase SDK transport/auth adapters are in-memory fakes.
// REGISTRO_SOURCE_ROOT selects both browser functions and server modules together.
function server(initial, options = {}) {
  const director = require(path.join(H.root, 'functions/role-ids.js')).DIRECTOR_UID;
  const uid = options.uid || director, role = options.role || (uid === director ? 'Director' : 'Piloto');
  const user = {uid, email: options.email || 'director@example.test', emailVerified: true, disabled: false};
  const store = {
    dashboard: options.dashboard || {schemaVersion: 1, operation: 'fictional-before', revision: 4, payload: JSON.stringify(initial)},
    accountRequests: {[director]: {role: 'Director', assignedAt: '2026-01-01T00:00:00.000Z', profile: {name: 'Director Ficticio'}}, ...(uid === director ? {} : {[uid]: {role, assignedAt: '2026-01-01T00:00:00.000Z', profile: {name: 'Usuario Ficticio'}}})},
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
        verifyIdToken: async token => { assert.equal(token, options.token || 'fictional-token'); return {uid: user.uid}; },
        getUser: async requestedUid => { assert.equal(requestedUid, user.uid); return structuredClone(user); },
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
    async save(payload, reason = 'Prueba de integración ficticia', operation = store.dashboard.operation, requestId = null) {
      let status = 200, body;
      const response = {set() {}, status(value) { status = value; return response; }, json(value) { body = value; }, end() {}};
      const payloadText = JSON.stringify(payload), requestBody = {action: 'director-save', payload: payloadText, operation, reason};
      if (requestId) { requestBody.requestId = requestId; requestBody.payloadHash = createHash('sha256').update(payloadText).digest('hex'); }
      await endpoints.accountRegistration({method: 'POST', headers: {authorization: 'Bearer ' + (options.token || 'fictional-token')}, body: requestBody}, response);
      return {status, body: structuredClone(body)};
    },
    async saveStatus(requestId, payloadHash, operation = store.dashboard.operation, token = options.token || 'fictional-token') {
      let status = 200, body;
      const response = {set() {}, status(value) { status = value; return response; }, json(value) { body = value; }, end() {}};
      await endpoints.accountRegistration({method: 'POST', headers: {authorization: 'Bearer ' + token},
        body: {action: 'director-save-status', requestId, payloadHash, operation}}, response);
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

test('director-save deletes a charter entry and reverses its linked hours, charge, statistics and honorarium while preserving another flight', async () => {
  const {h, db} = await registered(), first = db.payload();
  const charter = H.createFlight(h, first, 'flight-b', {book: 'FICTICIA-CH', serviceType: 'charter', operationType: 'charter', person: 'Cliente Ficticio', tacLeftCurrent: '503.25', tacRightCurrent: '803.50', hobbsCurrent: '1004.25', hours: '1.50'});
  const created = await db.save(charter, 'Crear charter ficticio');
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const before = db.payload(), proposed = h.prepareDeletion(before, 'flight-b').next;
  const result = await db.save(proposed, 'Eliminar charter ficticio');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = db.payload(), aircraft = H.aircraft(saved);
  assert.deepEqual(saved.school.registry.entries.map(row => row.id), ['flight-a']);
  assert.deepEqual(saved.school.students[0].registryFlights.map(row => row.registryId), ['flight-a']);
  assert.equal(aircraft.bitacora_tac.length, 1);
  assert.equal(aircraft.bitacora_horas.length, 1);
  assert.deepEqual(saved.school.honorarios.records.map(row => row.entryId), ['flight-a']);
  assert.equal(saved.school.registry.deletedEntries.length, 1);
  assert.equal(saved.school.registry.deletedEntries[0].id, 'flight-b');
  assert.equal(saved.school.registry.deletedEntries[0].deletedBy, require(path.join(H.root, 'functions/role-ids.js')).DIRECTOR_UID);
  assert.equal(saved.school.registry.deletedEntries[0].deletionReason, 'Eliminar charter ficticio');
  assert.deepEqual(saved.school.registry.deletedConsequences.map(row => row.type), ['pilot-honorarium']);
  assert.equal(saved.school.registry.deletedConsequences[0].record.entryId, 'flight-b');
  const accounting = require(path.join(H.root, 'functions/aircraft-accounting.js')).obligationRows(saved, 'HP-880BL', '2026-12');
  assert.equal(accounting.flightHours100, 300);
  assert.equal(accounting.serviceSummaries.find(row => row.serviceType === 'charter').flightHours100, 0);
  assert.equal(accounting.serviceSummaries.find(row => row.serviceType === 'instruction').flightHours100, 300);
  assert.equal(accounting.serviceSummaries.find(row => row.serviceType === 'charter').revenueCents, 0);
  const honorarios = require(path.join(H.root, 'functions/honorarios.js')).report(saved, 'pilot-fictional', '2026-12-02');
  assert.deepEqual(honorarios.rows.map(row => row.entryId), ['flight-a']);
  assert.equal(honorarios.pilots[0].totalCents, 15000);
  assert.equal(db.audit().length, 3);
  const changes = Object.values(db.audit().at(-1).chunks).flat();
  assert(changes.some(change => change.action === 'Eliminado' && change.path.includes('flight-b')));
  assert(changes.some(change => change.path.includes('deletedConsequences')));
});
test('director-save deletes a no-show charge and honorarium, preserving the original signature in the audit', async () => {
  const h = H.createHarness(), base = H.fixture();
  const entry = {id: 'no-show-a', aircraft: 'HP-880BL', equipmentKind: 'vuelo', book: 'FICTICIA-NS',
    bookStatus: 'no-show', date: '2026-12-02', pilot: 'Instructor Ficticio', pilotId: 'pilot-fictional',
    personId: 'student-fictional', personKind: 'student', personName: 'Estudiante Ficticio',
    operationType: 'instruction', serviceType: 'instruction', hours100: 0, timeOnGround100: 0,
    cancellationReason: '', createdAt: '2026-12-02T14:00:00.000Z', modifications: []};
  const withEntry = structuredClone(base); withEntry.school.registry.entries.push(entry);
  const createDb = server(base), created = await createDb.save(withEntry, 'Crear no-show ficticio');
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const before = createDb.payload();
  assert.equal(before.school.students[0].expenses.length, 1);
  assert.equal(before.school.honorarios.records.length, 1);
  before.school.students[0].expenses[0].acceptance = {acceptedAt: '2026-12-02T15:00:00.000Z',
    acceptedByName: 'Estudiante Ficticio', signature: 'firma-ficticia'};
  const db = server(before), proposed = h.prepareDeletion(before, 'no-show-a').next;
  const result = await db.save(proposed, 'Eliminar no-show ficticio');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = db.payload();
  assert.deepEqual(saved.school.students[0].expenses, []);
  assert.deepEqual(saved.school.honorarios.records, []);
  assert.equal(saved.school.registry.entries.length, 0);
  assert.deepEqual(saved.school.registry.deletedConsequences.map(row => row.type).sort(),
    ['no-show-expense', 'pilot-honorarium']);
  const archived = saved.school.registry.deletedConsequences.find(row => row.type === 'no-show-expense');
  assert.equal(archived.record.acceptance.signature, 'firma-ficticia');
  assert.equal(archived.deletedBy, require(path.join(H.root, 'functions/role-ids.js')).DIRECTOR_UID);
});

test('server rejects a forged deletion tombstone and a non-Director cannot remove linked records', async () => {
  const {h, db} = await registered(), before = db.payload(), tampered = h.prepareDeletion(before, 'flight-a').next;
  tampered.school.registry.deletedEntries[0].costCents += 1;
  const committed = db.snapshot(), deniedTampering = await db.save(tampered, 'Intento ficticio de alterar el borrado');
  assert.equal(deniedTampering.status, 409); assert.deepEqual(db.snapshot(), committed);
  const pilot = server(before, {uid: 'pilot-fictional', role: 'Piloto'}), pilotBefore = pilot.snapshot();
  const deniedRole = await pilot.save(h.prepareDeletion(before, 'flight-a').next, 'Intento ficticio de piloto');
  assert.equal(deniedRole.status, 403); assert.deepEqual(pilot.snapshot(), pilotBefore);
});

test('delete confirmation names the consequences and says the audit keeps original values', () => {
  const source = fs.readFileSync(path.join(H.root, 'registro.js'), 'utf8');
  assert.match(source, /Se revertirán las horas, el cargo de la persona, los honorarios y los resultados derivados de estadísticas y contabilidad/);
  assert.match(source, /La auditoría conservará una constancia del borrado y sus valores originales/);
  assert.match(source, /Se retirarán el cargo del estudiante y los honorarios del instructor/);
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

test('director-save can remove a normal latest flight after an unchanged legacy 901.40-hour Seneca entry', async () => {
  const h = H.createHarness(), initial = H.sequence(h);
  const legacy = H.entry(initial, 'flight-b'), latest = H.entry(initial, 'flight-c'), aircraft = H.aircraft(initial);
  Object.assign(legacy, {tacLeftPrevious100: 560372, tacLeftCurrent100: 650511, tacLeftHours100: 90139,
    tacRightPrevious100: 561271, tacRightCurrent100: 651411, tacRightHours100: 90140,
    hobbsPrevious100: 189601, hobbsCurrent100: 279741, hobbsHours100: 90140,
    hobbsMeasuredHours100: 90140, hobbsAccountingSource: 'right', aircraftHours100: 90140});
  Object.assign(latest, {tacLeftPrevious100: 650511, tacLeftCurrent100: 650669, tacLeftHours100: 158,
    tacRightPrevious100: 651411, tacRightCurrent100: 651564, tacRightHours100: 153,
    hobbsPrevious100: 279741, hobbsCurrent100: 279899, hobbsHours100: 158,
    hobbsMeasuredHours100: 158, hobbsAccountingSource: 'left', aircraftHours100: 158});
  const copyMeters = (row, entry) => {
    for (const field of ['tacLeftPrevious100','tacLeftCurrent100','tacLeftHours100','tacRightPrevious100','tacRightCurrent100','tacRightHours100','hobbsPrevious100','hobbsCurrent100','hobbsHours100','hobbsMeasuredHours100','hobbsAccountingSource']) row[field] = entry[field];
  };
  copyMeters(aircraft.bitacora_horas[1], legacy); copyMeters(aircraft.bitacora_tac[1], legacy);
  copyMeters(aircraft.bitacora_horas[2], latest); copyMeters(aircraft.bitacora_tac[2], latest);
  aircraft.bitacora_horas[1].hv = aircraft.bitacora_tac[1].hv = '901.40';
  aircraft.bitacora_horas[1].acum = '966.65';
  aircraft.bitacora_horas[2].hv = aircraft.bitacora_tac[2].hv = '1.58';
  aircraft.bitacora_horas[2].acum = '968.23';
  Object.assign(aircraft, {tac_izq_anterior:'6506.69',tac_der_anterior:'6515.64',hobbs_anterior:'2798.99',
    horas_acum_50:'918.23',horas_totales:'918.23',horas_acum_100:'968.23',horas_limite:'968.23'});

  const db = server(initial), proposed = h.prepareDeletion(initial, 'flight-c').next;
  const result = await db.save(proposed, 'Eliminar última bitácora después de dato histórico ficticio');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  const saved = db.payload(), survivingLegacy = H.entry(saved, 'flight-b'), current = H.aircraft(saved);
  assert.equal(survivingLegacy.aircraftHours100, 90140);
  assert.equal(current.bitacora_horas[1].hv, '901.40');
  assert.equal(current.bitacora_horas.some(row => row.registryId === 'flight-c'), false);
  assert.equal(current.tac_izq_anterior, '6505.11');
  assert.equal(current.tac_der_anterior, '6514.11');
  assert.equal(current.hobbs_anterior, '2797.41');
  assert.equal(saved.school.registry.deletedEntries.at(-1).id, 'flight-c');
});


test('an uncertain response is recovered idempotently without duplicating audit or revision', async () => {
  const base = H.fixture(), db = server(base), requestId = '11111111-1111-4111-8111-111111111111';
  const operation = db.operation(), submitted = H.createFlight(H.createHarness(), base);
  const first = await db.save(submitted, 'Guardado ficticio con respuesta perdida', operation, requestId);
  assert.equal(first.status, 200);
  const committed = db.snapshot().dashboard;
  const retry = await db.save(submitted, 'Guardado ficticio con respuesta perdida', operation, requestId);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.deduplicated, true);
  assert.equal(retry.body.operation, committed.operation);
  assert.equal(db.snapshot().dashboard.revision, committed.revision);
  assert.equal(db.snapshot().dashboard.payload, committed.payload, 'the duplicate request leaves the committed snapshot untouched');
  assert.equal(db.audit().length, 1, 'retry must not append a duplicate audit event');
  const hash = createHash('sha256').update(JSON.stringify(submitted)).digest('hex');
  assert.deepEqual((await db.saveStatus(requestId, hash, operation)).body,
    {status: 'committed', operation: committed.operation, revision: committed.revision, savedAt: committed.directorSaveReceipts[require(path.join(H.root, 'functions/role-ids.js')).DIRECTOR_UID][requestId].savedAt});
});

test('a request id cannot be reused for different payload content', async () => {
  const base = H.fixture(), db = server(base), requestId = '22222222-2222-4222-8222-222222222222';
  const operation = db.operation(), submitted = H.createFlight(H.createHarness(), base);
  assert.equal((await db.save(submitted, 'Guardado ficticio', operation, requestId)).status, 200);
  const after = db.snapshot(), altered = structuredClone(submitted);
  altered.fleet.HP_880BL.estatus_nota = 'Contenido diferente ficticio';
  const retry = await db.save(altered, 'Guardado ficticio', operation, requestId);
  assert.equal(retry.status, 409);
  assert.match(retry.body.error, /identificador/);
  assert.deepEqual(db.snapshot(), after);
});

test('save status is scoped to the authenticated director and cannot reveal another director receipt', async () => {
  const base = H.fixture(), directorDb = server(base), requestId = '33333333-3333-4333-8333-333333333333';
  const operation = directorDb.operation(), submitted = H.createFlight(H.createHarness(), base);
  await directorDb.save(submitted, 'Guardado ficticio', operation, requestId);
  const hash = createHash('sha256').update(JSON.stringify(submitted)).digest('hex');
  const pilotDb = server(base, {uid: 'fictional-pilot', role: 'Piloto', token: 'fictional-pilot-token'});
  const denied = await pilotDb.saveStatus(requestId, hash, operation);
  assert.equal(denied.status, 403);
  const otherDirectorDb = server(base, {uid: 'fictional-other-director', role: 'Director', token: 'other-director-token', dashboard: directorDb.snapshot().dashboard});
  const isolated = await otherDirectorDb.saveStatus(requestId, hash, operation);
  assert.equal(isolated.status, 200);
  assert.equal(isolated.body.status, 'conflict');
  assert.equal(isolated.body.operation, directorDb.operation());
  assert.equal(Object.hasOwn(isolated.body, 'savedAt'), false);
});

test('status distinguishes safe retry from a stale base before resending', async () => {
  const base = H.fixture(), db = server(base), firstId = '44444444-4444-4444-8444-444444444444';
  const baseOperation = db.operation(), submitted = H.createFlight(H.createHarness(), base);
  const hash = createHash('sha256').update(JSON.stringify(submitted)).digest('hex');
  assert.equal((await db.saveStatus(firstId, hash, baseOperation)).body.status, 'not-committed');
  await db.save(submitted, 'Guardado ficticio', baseOperation, firstId);
  const savedOperation = db.operation(), secondId = '55555555-5555-4555-8555-555555555555';
  assert.equal((await db.saveStatus(secondId, hash, baseOperation)).body.status, 'conflict');
  assert.notEqual(savedOperation, baseOperation);
});
