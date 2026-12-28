'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

const sourceRoot = process.env.DASHBOARD_SOURCE_ROOT || path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(sourceRoot, 'cloud.js'), 'utf8');
const recoveryStart = source.indexOf('const pendingSaveKey=uid=>');
const recoveryEnd = source.indexOf('function accessMessage(', recoveryStart);
const helperStart = source.indexOf('function restoreCloudUiAfterWrite(){');
const helperEnd = source.indexOf('function showCloudError(', helperStart);
const start = source.indexOf('async function cloudRequest(');
const end = source.indexOf('window.cloudResetInspectionBar=', start);
assert.ok(helperStart >= 0 && helperEnd > helperStart && start >= 0 && end > start, 'load the real UI restore helper, request and cloud writers');
const writerSource = 'let saveRecoveryEnabled=false,pendingSaveNotice=\'\';\n' + source.slice(recoveryStart, recoveryEnd) + '\n' + source.slice(helperStart, helperEnd) + '\n' + source.slice(start, end);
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

function cloudHarness(audited, initialOverride = null) {
  const initial = clone(initialOverride || initialSnapshot()), nodes = new Map(), attempts = [], errors = [], statuses = [], storage = new Map();
  const remote = { data: clone(initial), revision: 7, operation: 'fictional-initial', etag: 'fictional-etag-7', commits: 0, receipt: null };
  let fault = '', statusFault = false, hold = null, sequence = 0;
  const entered = deferred();
  const node = id => { if (!nodes.has(id)) nodes.set(id, {}); return nodes.get(id); };
  const response = (status, value, etag = remote.etag) => ({
    status, ok: status >= 200 && status < 300, json: async () => clone(value),
    headers: { get: name => name.toLowerCase() === 'etag' ? etag : null }
  });
  function error(message, status) { const result = Error(message); result.status = status; return result; }
  async function persist(data, expected, request = {}) {
    attempts.push({ data: clone(data), expected, requestId: request.requestId, payloadHash: request.payloadHash });
    entered.resolve();
    if (hold) await hold.promise;
    if (fault === 'reject' || fault === 'reject-once') {
      if (fault === 'reject-once') fault = '';
      throw error('Fallo ficticio antes de persistir', 500);
    }
    if (expected !== (audited ? remote.operation : remote.etag)) {
      if (audited) throw error('Los datos cambiaron. Actualiza los datos.', 409);
      return response(412, {});
    }
    remote.data = clone(data); remote.revision++; remote.commits++;
    remote.operation = 'fictional-committed-' + remote.revision;
    remote.etag = 'fictional-etag-' + remote.revision;
    if (audited && request.requestId) remote.receipt = {
      requestId: request.requestId, payloadHash: request.payloadHash,
      baseOperation: request.operation, operation: remote.operation, revision: remote.revision
    };
    if (fault === 'response-lost' || fault === 'response-lost-concurrent') {
      if (fault === 'response-lost-concurrent') externalChange();
      throw error('Fallo ficticio: respuesta perdida después de persistir', 500);
    }
    return audited ? { operation: remote.operation, revision: remote.revision } : response(200, {}, remote.etag);
  }
  function externalChange() {
    remote.data.fleet.HP_880BL.estatus_nota = 'Cambio ficticio de otro equipo';
    remote.revision++; remote.operation = 'fictional-external-' + remote.revision; remote.etag = 'fictional-external-etag';
  }
  const sessionStorage = {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  };
  const context = {
    window: { FIREBASE_CONFIG: { databaseURL: 'https://fixture.invalid' }, sessionStorage },
    cloudBusy: false, cloudBlocked: false, cloudETag: remote.etag, cloudVersion: remote.revision,
    cloudOperation: remote.operation, lastCloudPayload: JSON.stringify(initial), previewData: clone(initial),
    firebase: { auth: () => ({ currentUser: { uid: 'fictional-director', getIdToken: async () => 'fictional-token' } }) },
    isDirectorUser: () => true, el: node, validateBackup: value => value,
    setCloudStatus: message => statuses.push(message), showCloudError: error => errors.push(error.message),
    structuredClone, URL, AbortController, setTimeout, clearTimeout, TextEncoder, Uint8Array,
    crypto: { randomUUID: () => '00000000-0000-4000-8000-' + String(++sequence).padStart(12, '0'), subtle: webcrypto.subtle },
    AccountRegistration: { api: async (action, extra = {}) => {
      if (action === 'permission-capabilities') return { auditHistory: audited, saveRecovery: audited };
      if (action === 'director-save-status') {
        if (statusFault) throw error('Fallo ficticio al confirmar el guardado', 0);
        const receipt = remote.receipt;
        if (receipt && receipt.requestId === extra.requestId && receipt.payloadHash === extra.payloadHash && receipt.baseOperation === extra.operation) {
          statuses.push('committed'); return { status: 'committed', operation: receipt.operation, revision: receipt.revision };
        }
        const status = extra.operation === remote.operation ? 'not-committed' : 'conflict';
        statuses.push(status); return { status, operation: remote.operation, revision: remote.revision };
      }
      assert.equal(action, 'director-save');
      return persist(JSON.parse(extra.payload), extra.operation, extra);
    } },
    fetch: async (_url, options) => {
      if (options.method === 'GET') return response(200, {
        schemaVersion: 1, revision: remote.revision, operation: remote.operation,
        payload: JSON.stringify(remote.data)
      }, remote.etag);
      assert.equal(audited, false, 'audited writer must not use the legacy PUT path');
      assert.equal(options.method, 'PUT');
      const envelope = JSON.parse(options.body);
      assert.equal(envelope.revision, context.cloudVersion + 1);
      return persist(JSON.parse(envelope.payload), options.headers['if-match'], {requestId: envelope.operation});
    }
  };
  vm.createContext(context); vm.runInContext(writerSource, context, { filename: 'cloud.js:writer' });
  return {
    initial, context, remote, attempts, errors, statuses, nodes,
    write: data => context.window.cloudWrite(data),
    fault: value => { fault = value; },
    statusFault: value => { statusFault = value; },
    hold: () => { hold = deferred(); return { entered: entered.promise, release: () => hold.resolve() }; },
    loadAuthoritative: () => {
      context.cloudETag = remote.etag; context.cloudVersion = remote.revision;
      context.cloudOperation = remote.operation; context.lastCloudPayload = JSON.stringify(remote.data);
      context.cloudBlocked = false;
      return clone(remote.data);
    },
    externalChange
  };
}

test('a stale Director deletion rebases once when its exact target is unchanged and preserves newer unrelated data', async () => {
  const registry = require('./helpers/registro-dual-harness.cjs'), h = registry.createHarness();
  const initial = registry.sequence(h), target = clone(registry.entry(initial, 'flight-c'));
  const cloud = cloudHarness(true, initial), staleDeletion = h.prepareDeletion(initial, target.id).next;
  cloud.externalChange();
  await assert.rejects(() => cloud.write(staleDeletion), /Los datos cambiaron/i);
  assert.equal(cloud.remote.data.school.registry.entries.length, 3, 'the rejected stale write changes no records');
  assert.equal(cloud.context.cloudBlocked, true);

  const fresh = await cloud.context.window.refreshRegistryDeletionSnapshot(target);
  const rebasedDeletion = h.prepareDeletion(fresh, target.id).next;
  assert.equal(await cloud.write(rebasedDeletion), true);
  assert.deepEqual(cloud.remote.data.school.registry.entries.map(row => row.id), ['flight-a', 'flight-b']);
  assert.equal(cloud.remote.data.fleet.HP_880BL.estatus_nota, 'Cambio ficticio de otro equipo');
  assert.equal(cloud.remote.data.school.registry.deletedEntries.at(-1).id, target.id);
  assert.equal(cloud.remote.commits, 1, 'only the rebased deletion is committed');
  assert.equal(cloud.context.cloudBlocked, false);
});

test('a stale Director deletion stops when the selected registry entry itself changed', async () => {
  const registry = require('./helpers/registro-dual-harness.cjs'), h = registry.createHarness();
  const initial = registry.sequence(h), target = clone(registry.entry(initial, 'flight-c'));
  const cloud = cloudHarness(true, initial);
  cloud.remote.data.school.registry.entries.find(row => row.id === target.id).observation = 'Cambio ficticio concurrente';
  cloud.remote.operation = 'fictional-external-8'; cloud.remote.revision++;
  await assert.rejects(() => cloud.context.window.refreshRegistryDeletionSnapshot(target), /bitácora cambió/i);
  assert.equal(cloud.remote.data.school.registry.entries.length, 3);
  assert.equal(cloud.remote.commits, 0, 'a changed target is never deleted or overwritten');
  assert.equal(cloud.context.cloudOperation, 'fictional-initial', 'the stale local version is not silently accepted');
});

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
    await assert.rejects(h.write(next), audited ? /todavía no se guardó/ : /antes de persistir/);
    assert.deepEqual(h.remote.data, h.initial); assert.equal(h.remote.commits, 0);
    assert.deepEqual(h.context.window.failedCloudData, next);
    assert.equal(h.context.cloudBusy, false);
    assert.equal(h.context.cloudBlocked, !audited);
    assert.equal(h.context.lastCloudPayload, JSON.stringify(h.initial));
    if (audited) assert.equal(h.attempts.length, 2, 'one automatic retry reuses the same idempotency key');
    else {
      await assert.rejects(h.write(next), /Actualiza los datos/);
      assert.equal(h.attempts.length, 1, 'a blocked retry does not reach persistence');
      assert.deepEqual(h.loadAuthoritative(), h.initial);
    }
    h.fault(''); assert.equal(await h.write(next), true);
    assert.equal(h.remote.commits, 1); assert.deepEqual(h.remote.data, next);
    assert.equal(h.context.window.failedCloudData, null);
  });

  test(`${mode}: a lost acknowledgment cannot cause a second commit after the saved snapshot is reloaded`, async () => {
    const h = cloudHarness(audited), next = savedFlight(h.initial);
    h.fault('response-lost');
    if (audited) assert.equal(await h.write(next), true);
    else await assert.rejects(h.write(next), /respuesta perdida/);
    assert.equal(h.remote.commits, 1); assert.deepEqual(h.remote.data, next);
    assert.equal(h.context.cloudBlocked, !audited);
    if (audited) assert.equal(h.context.window.failedCloudData, null); else assert.deepEqual(h.context.window.failedCloudData, next);
    assert.equal(h.attempts.length, 1, 'a confirmed save is not replayed');
    if (!audited) {
      await assert.rejects(h.write(next), /Actualiza los datos/);
      const fresh = h.loadAuthoritative();
      h.fault(''); assert.equal(await h.write(fresh), true);
      assert.equal(h.attempts.length, 1); assert.equal(h.remote.commits, 1);
    }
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


test('audited: a definite pre-commit failure gets one safe retry with the same request id and payload hash', async () => {
  const h = cloudHarness(true), next = savedFlight(h.initial);
  h.fault('reject-once');
  assert.equal(await h.write(next), true);
  assert.equal(h.attempts.length, 2);
  assert.equal(h.attempts[0].requestId, h.attempts[1].requestId);
  assert.equal(h.attempts[0].payloadHash, h.attempts[1].payloadHash);
  assert.equal(h.remote.commits, 1);
  assert.deepEqual(h.remote.data, next);
  assert.equal(h.context.cloudBlocked, false);
  assert(h.statuses.includes('not-committed'));
});

test('audited: confirming an earlier commit never overwrites a later concurrent snapshot', async () => {
  const h = cloudHarness(true), next = savedFlight(h.initial);
  h.fault('response-lost-concurrent');
  await assert.rejects(h.write(next), /El guardado se confirmó; después se guardaron cambios más recientes/);
  assert.equal(h.attempts.length, 1, 'the saved payload was not resent');
  assert.equal(h.remote.commits, 1);
  assert.equal(h.remote.data.fleet.HP_880BL.estatus_nota, 'Cambio ficticio de otro equipo');
  assert.equal(h.context.cloudBlocked, true);
  assert.equal(h.context.cloudOperation, h.remote.operation);
  assert.equal(h.context.window.failedCloudData, null);
  await assert.rejects(h.write(next), /Actualiza los datos/);
  assert.equal(h.attempts.length, 1);
});

test('audited: unavailable status service preserves the draft and refuses a blind replay', async () => {
  const h = cloudHarness(true), next = savedFlight(h.initial);
  h.fault('response-lost'); h.statusFault(true);
  await assert.rejects(h.write(next), /No pude confirmar el resultado del guardado/);
  assert.equal(h.attempts.length, 1);
  assert.equal(h.remote.commits, 1);
  assert.equal(h.context.cloudBlocked, true);
  assert.deepEqual(h.context.window.failedCloudData, next);
});

test('audited: a reloaded pending request can be confirmed without replaying its payload', async () => {
  const h = cloudHarness(true), next = savedFlight(h.initial), requestId = 'abcdefab-cdef-4abc-8def-abcdefabcdef';
  const payload = JSON.stringify(next), payloadHash = Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))), b => b.toString(16).padStart(2, '0')).join('');
  h.remote.data = clone(next); h.remote.revision++; h.remote.operation = 'fictional-committed-reload'; h.remote.receipt = {requestId, payloadHash, baseOperation: 'fictional-initial', operation: h.remote.operation, revision: h.remote.revision};
  h.context.window.sessionStorage.setItem('hp.director-save-pending.v1:fictional-director', JSON.stringify({uid: 'fictional-director', requestId, payloadHash, baseOperation: 'fictional-initial'}));
  assert.equal(await h.context.recoverPendingSaveOnLoad('fictional-director'), true);
  assert.equal(h.context.window.sessionStorage.getItem('hp.director-save-pending.v1:fictional-director'), null);
  assert.equal(h.attempts.length, 0);
});
