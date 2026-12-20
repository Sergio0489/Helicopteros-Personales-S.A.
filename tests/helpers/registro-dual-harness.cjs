'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Production calculation, Registro mutation and inspection functions run unchanged.
// No browser, Firebase, network, credentials or operational records are involved.
const root = process.env.REGISTRO_SOURCE_ROOT
  ? path.resolve(process.env.REGISTRO_SOURCE_ROOT) : path.resolve(__dirname, '../..');
const dashboard = fs.readFileSync(path.join(root, 'dashboard.js'), 'utf8');
const registro = fs.readFileSync(path.join(root, 'registro.js'), 'utf8');
const History = require(path.join(root, 'functions/inspection-history.js'));
const Honorarios = require(path.join(root, 'functions/honorarios.js'));
const Audit = require(path.join(root, 'functions/audit.js'));
const ResetGuard = require(path.join(root, 'functions/inspection-resets.js'));
const AircraftAccounting = require(path.join(root, 'functions/aircraft-accounting.js'));

function section(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing production source section: ${start}`);
  return source.slice(from, to);
}
const source = [
  section(dashboard, 'function isMultimotor(', 'function isDualTAC('),
  section(dashboard, 'function isoFecha(', '// Firebase save/load'),
  section(dashboard, 'function aircraftKey(', 'function updateUndoButtons('),
  section(dashboard, 'function inspectionResetOffsets(', 'async function deleteInspectionRecord('),
  section(dashboard, 'const VENC_FIELD_MAP =', 'function getLimite('),
  dashboard.split('\n').find(line => line.startsWith('function escapeRecord(')),
  section(dashboard, 'function adjustRecordedHours(', 'async function applyRecordChange('),
  section(dashboard, 'function vencimientoComponents(', 'function renderVencimientoLog('),
  section(registro, 'const flightHours=', 'function deleteEntry('),
  section(registro, 'function nextBook(', 'let pending=false'),
].join('\n');

const reg = 'HP-880BL', key = 'HP_880BL';
const totalsKeys = ['horas_acum_50', 'horas_acum_100', 'horas_totales', 'horas_limite',
  'ciclos_totales', 'ciclos_limite', 'helice1_ciclos', 'helice2_ciclos'];
const meterKeys = ['tac_izq_anterior', 'tac_der_anterior', 'hobbs_anterior'];
const clone = value => structuredClone(value);
const plain = value => JSON.parse(JSON.stringify(value));
const project = (value, keys) => Object.fromEntries(keys.map(k => [k, value[k]]));
const totals = value => project(value, totalsKeys);
const aircraft = (data, registration = reg) => data.fleet[registration.replace(/[^a-zA-Z0-9]/g, '_')];
const entry = (data, id = 'flight-a') => data.school.registry.entries.find(row => row.id === id);
const linkedFlight = (data, id = 'flight-a') => {
  const e = entry(data, id), person = e.personKind === 'student'
    ? data.school.students.find(p => p.id === e.personId)
    : data.school.registry.clients.find(p => p.id === e.personId);
  const rows = e.courseId ? person.courses.find(c => c.id === e.courseId).flights
    : e.personKind === 'student' ? person.registryFlights : person.flights;
  return rows.find(row => row.registryId === id);
};
function fixture(overrides = {}) {
  return {
    fleet: {[key]: {
      serial: 'FICTICIO-HP880', component_schema_v2: true,
      tac_izq_anterior: '500.00', tac_der_anterior: '800.00', hobbs_anterior: '1000.00',
      tac_izq_actual: '', tac_der_actual: '', hobbs_actual: '',
      horas_acum_50: '12.50', horas_totales: '12.50',
      horas_acum_100: '62.50', horas_limite: '62.50',
      ciclos_totales: '123.40', ciclos_limite: '456.70',
      helice1_ciclos: '89.01', helice2_ciclos: '234.56',
      limite_motor: '2000', limite_helice: '2100', helice1_limite: '2200', helice2_limite: '2300',
      bitacora_horas: [], bitacora_tac: [], bitacora_inspecciones: [],
      bitacora_reinicios_inspeccion: [], bitacora_vencimientos: [],
      ...clone(overrides),
    }},
    undoFleet: {}, itinerarios: [],
    pilotos: [{id: 'pilot-fictional', nombre: 'Instructor Ficticio', email: 'pilot@example.test'}],
    school: {version: 1, rates: {
      'HP-880BL': {cents: 20000, serviceRatesCents: {instruction: 20000, charter: 20000, partner: 20000, demo: 20000, exam: 0}},
      'HP-1784': {cents: 20000, serviceRatesCents: {instruction: 20000, charter: 20000, partner: 20000, demo: 20000, exam: 0}},
    }, students: [{id: 'student-fictional', name: 'Estudiante Ficticio',
      identity: 'DOCUMENTO-FICTICIO', courses: [], registryFlights: []}],
      registry: {entries: [], clients: [], destinations: [], deletedEntries: []}},
  };
}
function createHarness() {
  let id = 0;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : ['2026-12-02T14:00:00.000Z'])); }
    static now() { return Date.parse('2026-12-02T14:00:00.000Z'); }
  }
  const context = {
    structuredClone, Date: Clock, console,
    crypto: {randomUUID: () => 'fictional-generated-' + (++id)},
    fleet: [{reg, type: 'fixed'}, {reg: 'HP-1784', type: 'fixed'}],
    previewData: fixture(), window: {HPInspectionHistory: History, HPAircraftAccounting: AircraftAccounting},
    getFechaPanama: () => '02/12/2026', getHoraPanama: () => '9:00 a. m.',
  };
  vm.createContext(context);
  vm.runInContext(source, context, {filename: 'registro-production-extract.js'});
  const api = vm.runInContext('({prepareRegistration, prepareCorrection, prepareDeletion, reverseAircraftRecord, deletionNeedsKey, number100, nextBook})', context);
  // Normalize VM realm prototypes at the test boundary, without replacing any calculation.
  return Object.fromEntries(Object.entries(api).map(([name, fn]) => [name, (...args) => clone(fn(...args))]));
}
function form(base, changes = {}) {
  const d = aircraft(base);
  return {aircraft: reg, book: 'FICTICIA-1', bookStatus: 'flown', date: '02/12/2026',
    pilot: 'Instructor Ficticio', person: 'Estudiante Ficticio', operationType: 'instruction',
    origin: 'Aeropuerto Ficticio A', destinations: ['Aeropuerto Ficticio B'], out: '0', back: '0',
    tacLeftPrevious: d.tac_izq_anterior, tacLeftCurrent: '501.25',
    tacRightPrevious: d.tac_der_anterior, tacRightCurrent: '802.50',
    hobbsPrevious: d.hobbs_anterior, hobbsCurrent: '1002.75',
    hours: '3.00', charge: true, rate: '200.00', observation: 'Solo datos ficticios', ...changes};
}
function correction(data, id = 'flight-a', changes = {}) {
  const e = entry(data, id);
  return {hours: (e.hours100 / 100).toFixed(2),
    current: e.tacCurrent100 === null ? '' : (e.tacCurrent100 / 100).toFixed(2),
    tacLeftCurrent: (e.tacLeftCurrent100 / 100).toFixed(2),
    tacRightCurrent: (e.tacRightCurrent100 / 100).toFixed(2),
    hobbsCurrent: (e.hobbsCurrent100 / 100).toFixed(2),
    reason: 'Corrección ficticia verificable', ...changes};
}
function createFlight(h, base = fixture(), id = 'flight-a', changes = {}) {
  return h.prepareRegistration(base, form(base, changes), id).next;
}
function sequence(h, base = fixture()) {
  const a = createFlight(h, base);
  const b = createFlight(h, a, 'flight-b', {book: 'FICTICIA-2', tacLeftCurrent: '503.25',
    tacRightCurrent: '803.50', hobbsCurrent: '1004.25', hours: '1.50'});
  return createFlight(h, b, 'flight-c', {book: 'FICTICIA-3', tacLeftCurrent: '503.75',
    tacRightCurrent: '805.00', hobbsCurrent: '1006.25', hours: '2.00'});
}
module.exports = {root, createHarness, fixture, form, correction, createFlight, sequence,
  reg, key, aircraft, entry, linkedFlight, totals, meterKeys, project, clone, plain,
  History, Honorarios, Audit, ResetGuard};
