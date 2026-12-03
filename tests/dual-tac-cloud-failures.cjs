'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourceRoot = process.env.DASHBOARD_SOURCE_ROOT || path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(sourceRoot, 'cloud.js'), 'utf8');
const helperStart = source.indexOf('function restoreCloudUiAfterWrite(){');
const helperEnd = source.indexOf('function showCloudError(', helperStart);
const start = source.indexOf('async function cloudRequest(');
const end = source.indexOf('window.cloudResetInspectionBar=', start);
assert.ok(helperStart >= 0 && helperEnd > helperStart && start >= 0 && end > start, 'load the real UI restore helper, request and cloud writers');
const writerSource = source.slice(helperStart, helperEnd) + '\n' + source.slice(start, end);
const clone = value => structuredClone(value);

// Entirely fictional snapshots. Panel arithmetic is exercised in dual-tac-persisted-save.cjs.
// These tests verify the real cloud writer's transaction and recovery boundaries.
function initialSnapshot() {
  return {
    fleet: { HP_880BL: {
      tac_izq_anterior: '500.00', tac_izq_actual: '',
      tac_der_anterior: '800.00', tac_der_actual: '',
      hobbs_anterior: '1000.00', hobbs_actual: '',
      horas_acum_50: '10.00', horas_totales: '10.00',
      horas_acum_100: '60.00', horas_limite: '60.00',
      ciclos_totales: '100.00', ciclos_limite: '200.00',
      helice1_ciclos: '300.00', helice2_ciclos: '400.00',
      bitacora_tac: [], bitacora_horas: [], bitacora_vencimientos: [],
      bitacora_inspecciones: [{ fecha: '01/11/2026', tipo: 50, proxima: 100, hour_offset: 0 }]
    } },
    undoFleet: {}, pilotos: [], itinerarios: []
  };
}
function savedFlight(before) {
  const next = clone(before), d = next.fleet.HP_880BL;
  Object.assign(d, {
    tac_izq_anterior: '501.25', tac_der_anterior: '802.50', hobbs_anterior: '1002.50',
    horas_acum_50: '12.50', horas_totales: '12.50', horas_acum_100: '62.50', horas_limite: '62.50',
    ciclos_totales: '101.25', ciclos_limite: '202.50', helice1_ciclos: '301.25', helice2_ciclos: '402.50'
  });
  const readings = {
    tacLeftPrevious100: 50000, tacLeftCurrent100: 50125, tacLeftHours100: 125,
    tacRightPrevious100: 80000, tacRightCurrent100: 80250, tacRightHours100: 250,
    hobbsPrevious100: 100000, hobbsCurrent100: 100250, hobbsHours100: 250,
    hobbsMeasuredHours100: 250, hobbsAccountingSource: 'right'
  };
  d.bitacora_tac.push({ id: 'fictional-flight-1', hour_index: 0, hv: '2.50', ...readings });
  d.bitacora_horas.push({ tac_id: 'fictional-flight-1', hv: '2.50', acum: '62.50', ...readings });
  d.bitacora_vencimientos.push({ componentes: [
    { key: 'motor', ingresadas: 1.25, total: 101.25 },
    { key: 'helices', ingresadas: 2.50, total: 202.50 },
    { key: 'helice1', ingresadas: 1.25, total: 301.25 },
    { key: 'helice2', ingresadas: 2.50, total: 402.50 }
  ] });
  next.undoFleet.HP_880BL = [clone(before.fleet.HP_880BL)];
  return next;
}
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

function cloudHarness(audited) {
  const initial = initialSnapshot(), nodes = new Map(), attempts = [], errors = [], statuses = [];
  const remote = { data: clone(initial), revision: 7, operation: 'fictional-initial', etag: 'fictional-etag-7', commits: 0 };
  let fault = '', hold = null, sequence = 0;
  const entered = deferred();
  const node = id => { if (!nodes.has(id)) nodes.set(id, {}); return nodes.get(id); };
  const response = (status, value, etag = remote.etag) => ({
    status, ok: status >= 200 && status < 300, json: async () => clone(value),
    headers: { get: name => name.toLowerCase() === 'etag' ? etag : null }
  });
  async function persist(data, expected, operation) {
    attempts.push({ data: clone(data), expected });
    entered.resolve();
    if (hold) await hold.promise;
    if (fault === 'reject') throw Error('Fallo ficticio antes de persistir');
    if (expected !== (audited ? remote.operation : remote.etag)) {
      if (audited) throw Error('Los datos cambiaron. Actualiza los datos.');
      return response(412, {});
    }
    remote.data = clone(data); remote.revision++; remote.commits++;
    remote.operation = operation || 'fictional-committed-' + remote.revision;
    remote.etag = 'fictional-etag-' + remote.revision;
    if (fault === 'response-lost') throw Error('Fallo ficticio: respuesta perdida después de persistir');
    return audited ? { operation: remote.operation, revision: remote.revision } : response(200, {}, remote.etag);
  }
  const context = {
    window: { FIREBASE_CONFIG: { databaseURL: 'https://fixture.invalid' } },
    cloudBusy: false, cloudBlocked: false, cloudETag: remote.etag, cloudVersion: remote.revision,
    cloudOperation: remote.operation, lastCloudPayload: JSON.stringify(initial),
    firebase: { auth: () => ({ currentUser: { uid: 'fictional-director', getIdToken: async () => 'fictional-token' } }) },
    isDirectorUser: () => true, el: node,
    setCloudStatus: message => statuses.push(message), showCloudError: error => errors.push(error.message),
    structuredClone, URL, AbortController, setTimeout, clearTimeout,
    crypto: { randomUUID: () => 'fictional-operation-' + (++sequence) },
    AccountRegistration: { api: async (action, extra) => {
      if (action === 'permission-capabilities') return { auditHistory: audited };
      assert.equal(action, 'director-save');
      return persist(JSON.parse(extra.payload), extra.operation);
    } },
    fetch: async (_url, options) => {
      assert.equal(audited, false, 'audited writer must not use the legacy PUT path');
      assert.equal(options.method, 'PUT');
      const envelope = JSON.parse(options.body);
      assert.equal(envelope.revision, context.cloudVersion + 1);
      return persist(JSON.parse(envelope.payload), options.headers['if-match'], envelope.operation);
    }
  };
  vm.createContext(context); vm.runInContext(writerSource, context, { filename: 'cloud.js:writer' });
  return {
    initial, context, remote, attempts, errors, statuses, nodes,
    write: data => context.window.cloudWrite(data),
    fault: value => { fault = value; },
    hold: () => { hold = deferred(); return { entered: entered.promise, release: () => hold.resolve() }; },
    // Model loading a freshly read authoritative envelope before enabling another write.
    // This is deliberately not a claim that the dashboard refresh UI itself is exercised.
    loadAuthoritative: () => {
      context.cloudETag = remote.etag; context.cloudVersion = remote.revision;
      context.cloudOperation = remote.operation; context.lastCloudPayload = JSON.stringify(remote.data);
      context.cloudBlocked = false;
      return clone(remote.data);
    },
    externalChange: () => {
      remote.data.fleet.HP_880BL.estatus_nota = 'Cambio ficticio de otro equipo';
      remote.revision++; remote.operation = 'fictional-external'; remote.etag = 'fictional-external-etag';
    }
  };
}

for (const audited of [true, false]) {
  const mode = audited ? 'audited' : 'legacy';
  test(`${mode}: a complete HP880BL snapshot commits once and an identical save adds nothing`, async () => {
    const h = cloudHarness(audited), next = savedFlight(h.initial);
    assert.equal(await h.write(next), true);
    assert.deepEqual(h.remote.data, next, 'all histories, totals and undo persist in the same snapshot');
    assert.equal(await h.write(clone(next)), true);
    assert.equal(h.attempts.length, 1); assert.equal(h.remote.commits, 1);
    assert.equal(h.context.cloudBusy, false); assert.equal(h.context.cloudBlocked, false);
    assert.equal(h.nodes.get('dashboard-app').inert, false);
    assert.equal(h.nodes.get('cloud-busy').hidden, true);
  });

  test(`${mode}: rejection preserves all saved data, blocks blind retry, and permits one retry after reload`, async () => {
    const h = cloudHarness(audited), next = savedFlight(h.initial);
    h.fault('reject');
    await assert.rejects(h.write(next), /antes de persistir/);
    assert.deepEqual(h.remote.data, h.initial); assert.equal(h.remote.commits, 0);
    assert.deepEqual(h.context.window.failedCloudData, next);
    assert.equal(h.context.cloudBlocked, true); assert.equal(h.context.cloudBusy, false);
    assert.equal(h.context.lastCloudPayload, JSON.stringify(h.initial));
    await assert.rejects(h.write(next), /Actualiza los datos/);
    assert.equal(h.attempts.length, 1, 'a blocked retry does not reach persistence');
    assert.deepEqual(h.loadAuthoritative(), h.initial);
    h.fault(''); assert.equal(await h.write(next), true);
    assert.equal(h.remote.commits, 1); assert.deepEqual(h.remote.data, next);
    assert.equal(h.context.window.failedCloudData, null);
  });

  test(`${mode}: a lost acknowledgment cannot cause a second commit after the saved snapshot is reloaded`, async () => {
    const h = cloudHarness(audited), next = savedFlight(h.initial);
    h.fault('response-lost');
    await assert.rejects(h.write(next), /respuesta perdida/);
    assert.equal(h.remote.commits, 1); assert.deepEqual(h.remote.data, next);
    assert.equal(h.context.cloudBlocked, true); assert.deepEqual(h.context.window.failedCloudData, next);
    await assert.rejects(h.write(next), /Actualiza los datos/);
    assert.equal(h.attempts.length, 1);
    const fresh = h.loadAuthoritative();
    h.fault(''); assert.equal(await h.write(fresh), true);
    assert.equal(h.attempts.length, 1); assert.equal(h.remote.commits, 1);
    for (const key of ['bitacora_tac', 'bitacora_horas', 'bitacora_vencimientos']) {
      assert.equal(h.remote.data.fleet.HP_880BL[key].length, 1, key + ' must not duplicate');
    }
    assert.deepEqual(h.remote.data, next);
  });

  test(`${mode}: stale operation or ETag rejects the whole snapshot and retains the newer remote data`, async () => {
    const h = cloudHarness(audited), next = savedFlight(h.initial);
    h.externalChange(); const authoritative = clone(h.remote.data);
    await assert.rejects(h.write(next), /datos cambiaron|otro equipo/);
    assert.deepEqual(h.remote.data, authoritative); assert.equal(h.remote.commits, 0);
    assert.equal(h.context.cloudBlocked, true); assert.equal(h.context.cloudBusy, false);
    await assert.rejects(h.write(next), /Actualiza los datos/);
    assert.equal(h.attempts.length, 1);
    assert.deepEqual(h.context.window.failedCloudData, next);
  });

  test(`${mode}: concurrent writers cannot commit the same flight twice`, async () => {
    const h = cloudHarness(audited), next = savedFlight(h.initial), gate = h.hold();
    const first = h.write(next); await gate.entered;
    assert.equal(h.context.cloudBusy, true);
    try {
      await assert.rejects(h.write(clone(next)), /termine el guardado actual/);
      assert.equal(h.attempts.length, 1); assert.equal(h.remote.commits, 0);
    } finally { gate.release(); }
    assert.equal(await first, true);
    assert.equal(h.remote.commits, 1); assert.deepEqual(h.remote.data, next);
    assert.equal(h.context.cloudBusy, false);
  });
}
