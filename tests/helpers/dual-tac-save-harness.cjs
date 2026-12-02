'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// No Firebase, browser, network or production data is used by this harness.
// Only DOM rendering is replaced: calculation, save, log creation, correction,
// rollback and inspection replay execute the actual dashboard functions.
const root = process.env.DASHBOARD_SOURCE_ROOT
  ? path.resolve(process.env.DASHBOARD_SOURCE_ROOT) : path.resolve(__dirname, '../..');
const dashboard = fs.readFileSync(path.join(root, 'dashboard.js'), 'utf8');
const History = require(path.join(root, 'functions/inspection-history.js'));
function section(start, end) {
  const from = dashboard.indexOf(start), to = dashboard.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing dashboard source section: ${start}`);
  return dashboard.slice(from, to);
}
const source = [
  section('function isMultimotor(', '// ===== DRAWER'),
  section('function aircraftKey(', 'async function undoAircraft('),
  section('function isoFecha(', '// Firebase save/load'),
  section('const VENC_FIELD_MAP =', 'function updateLimiteVenc('),
  section('function getVal(', '// Sync status'),
  section('function tacCents(', 'function escapeRecord('),
  section('function adjustRecordedHours(', 'function updateSummary('),
  section('let panelSavePending=false;', 'window.installAircraftDrafts='),
  section('function vencimientoComponents(', 'function renderVencimientoLog('),
  section('function inspectionResetOffsets(', 'async function deleteInspectionRecord('),
  section('function refreshPanel(', '// Load all data from Firebase')
].join('\n');

const totalsKeys = ['horas_acum_50', 'horas_acum_100', 'horas_totales', 'horas_limite',
  'ciclos_totales', 'ciclos_limite', 'helice1_ciclos', 'helice2_ciclos'];
const historyKeys = ['bitacora_tac', 'bitacora_horas', 'bitacora_vencimientos',
  'bitacora_inspecciones', 'bitacora_reinicios_inspeccion'];
const limitKeys = ['limite_motor', 'limite_helice', 'helice1_limite', 'helice2_limite'];
const meterFields = {
  left: ['tac_izq_anterior', 'tac_izq_actual'],
  right: ['tac_der_anterior', 'tac_der_actual'],
  hobbs: ['hobbs_anterior', 'hobbs_actual']
};
const clone = value => structuredClone(value);
const plain = value => JSON.parse(JSON.stringify(value));
function project(value, keys) { return Object.fromEntries(keys.map(key => [key, plain(value[key])])); }
function totals(value) { return project(value, totalsKeys); }
function histories(value) { return project(value, historyKeys); }
function fixture(overrides = {}) {
  const oldMeter = {
    tacLeftPrevious100: 48750, tacLeftCurrent100: 50000, tacLeftHours100: 1250,
    tacRightPrevious100: 78750, tacRightCurrent100: 80000, tacRightHours100: 1250,
    hobbsPrevious100: 98750, hobbsCurrent100: 100000, hobbsHours100: 1250,
    hobbsMeasuredHours100: 1250, hobbsAccountingSource: 'left'
  };
  return {
    status: 'operativo', estatus_label: '', estatus_nota: 'Aeronave ficticia',
    serial: 'FICTICIO-880', year: '2000', voltaje: '28',
    motor_fabricante: 'Fabricante ficticio', motor_modelo: 'Modelo ficticio', motor_serie: 'M-IZQ-FICTICIO',
    motor_serie_izq: 'M-IZQ-FICTICIO', motor_fabricante_der: 'Fabricante ficticio', motor_modelo_der: 'Modelo ficticio', motor_serie_der: 'M-DER-FICTICIO',
    helice_fabricante: 'Fabricante ficticio', helice_modelo: 'Modelo ficticio', helice_serie: 'H-IZQ-FICTICIO',
    helice_serie_izq: 'H-IZQ-FICTICIO', helice_fabricante_der: 'Fabricante ficticio', helice_modelo_der: 'Modelo ficticio', helice_serie_der: 'H-DER-FICTICIO',
    tac_izq_anterior: '500.00', tac_izq_actual: '', tac_der_anterior: '800.00', tac_der_actual: '', hobbs_anterior: '1000.00', hobbs_actual: '',
    horas_acum_50: '12.50', horas_acum_100: '62.50', horas_totales: '12.50', horas_limite: '62.50',
    ciclos_totales: '123.40', ciclos_limite: '456.70', helice1_ciclos: '89.01', helice2_ciclos: '234.56',
    limite_motor: '2000', limite_helice: '2100', helice1_limite: '2200', helice2_limite: '2300',
    fecha_50: '01/11/2026', fecha_100: '01/10/2026', fecha_motor: '29/11/2026 8:00 a. m.', fecha_helices: '29/11/2026 8:00 a. m.',
    fecha_helice1: '29/11/2026 8:00 a. m.', fecha_helice2: '29/11/2026 8:00 a. m.',
    horas_desde_revision: '5.00', horas_hasta_revision: '100.00', horas_diarias: '', proxima_inspeccion: '100', component_schema_v2: true,
    bitacora_tac: [{id: 'fictional-old-tac', registryId: 'fictional-registry-flight', hour_index: 0, fecha: '29/11/2026', hora: '8:00 a. m.', hv: '12.50', ...oldMeter}],
    bitacora_horas: [{tac_id: 'fictional-old-tac', registryId: 'fictional-registry-flight', fecha: '29/11/2026', hora: '8:00 a. m.', hv: '12.50', acum: '62.50', ...oldMeter}],
    bitacora_vencimientos: [{fecha: '29/11/2026', hora: '8:00 a. m.', componentes: [{key: 'motor', total: 123.4, ingresadas: 12.5}, {key: 'helices', total: 456.7, ingresadas: 12.5}, {key: 'helice1', total: 89.01, ingresadas: 12.5}, {key: 'helice2', total: 234.56, ingresadas: 12.5}]}],
    bitacora_inspecciones: [{tipo: 50, proxima: 100, fecha: '01/11/2026', hora: '7:00 a. m.', hour_offset: 0, before50: '40.00', before100: '50.00', modificaciones: []}],
    bitacora_reinicios_inspeccion: [{id: 'fictional-reset-50', limitHours: 50, hour_offset: 0, effective_hour_offset: 0, before: '0.00', after: '0.00', reason: 'Prueba ficticia', createdAt: '2026-11-01T12:05:00.000Z'}],
    ...clone(overrides)
  };
}

function field(value = '', numeric = false) {
  const children = new Map();
  return {
    value: String(value ?? ''), numeric, dataset: {}, style: {}, readOnly: false,
    validationMessage: '', reports: 0, textContent: '', className: '',
    setCustomValidity(message) { this.validationMessage = message; },
    checkValidity() {
      return !this.validationMessage && (!this.numeric || this.value === '' ||
        (/^\d{1,5}(?:\.\d{1,2})?$/.test(this.value) && Number(this.value) <= 99999.99));
    },
    reportValidity() { this.reports++; return this.checkValidity(); },
    querySelector(selector) { if (!children.has(selector)) children.set(selector, field()); return children.get(selector); },
    querySelectorAll(selector) { return [0, 1, 2].map(i => this.querySelector(selector + ':' + i)); },
    replaceWith() {}
  };
}
function createHarness(initial = fixture(), options = {}) {
  const elements = new Map(), reg = options.reg || 'HP-880BL', key = reg.replace(/[^a-zA-Z0-9]/g, '_');
  let durable = {fleet: {[key]: clone(initial)}, undoFleet: {}, itinerarios: [], pilotos: []};
  const attempts = [], errors = [], alerts = [];
  let outcome = 'ok', gate = null;
  const node = id => { if (!elements.has(id)) elements.set(id, field()); return elements.get(id); };
  function render(d) {
    elements.clear();
    for (const [meter, fields] of Object.entries(meterFields)) {
      elements.set(`tac-${meter}-anterior-0`, field(d[fields[0]], true));
      elements.set(`tac-${meter}-actual-0`, field(d[fields[1]], true));
    }
    for (const id of ['horas_diarias-0', 'horas-venc-dia-0']) elements.set(id, field('', true));
    for (const name of ['status', 'serial', 'year', 'voltaje', 'estatus_nota', 'motor_fabricante', 'motor_modelo', 'motor_serie', 'helice_fabricante', 'helice_modelo', 'helice_serie', 'motor_fabricante_der', 'motor_modelo_der', 'motor_serie_der', 'helice_fabricante_der', 'helice_modelo_der', 'helice_serie_der']) node(name + '-0').value = d[name] || '';
    for (const [type, name] of [['motor', 'limite_motor'], ['helices', 'limite_helice'], ['helice1', 'helice1_limite'], ['helice2', 'helice2_limite']]) node('limite-' + type + '-0').value = d[name] || '';
    node('horas_desde-0').value = d.horas_desde_revision || '';
    node('horas_hasta-0').value = d.horas_hasta_revision || '';
    return node('panel-0');
  }
  const noop = () => {};
  const context = {
    state: [clone(initial)], previewData: clone(durable), fleet: [{reg}], aircraftDirty: new Set([0]),
    structuredClone, Date, console,
    document: {
      getElementById: node,
      querySelector(selector) { return selector.endsWith(' input:invalid') ? [...elements.values()].find(el => !el.checkValidity()) || null : null; }
    },
    window: {
      HPInspectionHistory: History,
      async cloudWrite(next) {
        attempts.push(clone(next));
        if (gate) await gate;
        const current = outcome; outcome = 'ok';
        if (current === 'reject') throw Error('Fallo de persistencia ficticio');
        durable = clone(next);
        if (current === 'response-loss') throw Error('Respuesta ficticia perdida después de guardar');
        return true;
      },
      showCloudError: error => errors.push(error.message)
    },
    PilotValidity: {validateChanges: noop},
    alert: message => alerts.push(message), showCloudError: error => errors.push(error.message),
    getFechaPanama: () => '01/12/2026', getHoraPanama: () => '8:00 p. m.',
    renderVencimientoLog: noop, renderTACLogs: noop, renderBitacoraHoras: noop,
    renderMaintList: noop, renderBitacora: noop, renderSeguimiento: noop,
    renderBitacoraPedidos: noop, renderDocList: noop, updateHorasWarning: noop,
    emergencyFieldsHtml: () => '',
    updateEstatusBadge: noop, updateVencBar: noop, updateSummary: noop, buildResumen: noop,
    collectEmergencyDates: noop, inspectionFill: () => '', pct: () => 0, fillCls: () => '',
    gaugeColor: () => '', buildGauge: () => '', setTimeout: () => 0,
    buildPanel: (_ac, d) => render(d),
  };
  render(initial);
  vm.createContext(context); vm.runInContext(source, context, {filename: 'dashboard-save-extract.js'});
  const run = code => vm.runInContext(code, context);
  return {
    elements, context, attempts, errors, alerts,
    input: id => node(id.endsWith('-0') ? id : id + '-0'),
    set(id, value, sourceName) {
      this.input(id).value = String(value);
      context.aircraftDirty.add(0);
      if (sourceName) context.updateTAC(0, sourceName);
    },
    enter(left = '501.25', right = '802.50') {
      this.set('tac-left-actual', left, 'engine'); this.set('tac-right-actual', right, 'engine');
    },
    save: () => context.savePanel(0),
    persisted: () => clone(durable.fleet[key]),
    state: () => clone(context.state[0]),
    payload: () => clone(durable),
    failNext: () => { outcome = 'reject'; },
    loseResponseNext: () => { outcome = 'response-loss'; },
    pause() { let release; gate = new Promise(resolve => { release = resolve; }); return () => { gate = null; release(); }; },
    rejectSaveDataOnce() { run("const originalSaveDataForTest=saveData;let rejectOnceForTest=true;saveData=async(...args)=>{if(rejectOnceForTest){rejectOnceForTest=false;throw Error('Rechazo inesperado ficticio');}return originalSaveDataForTest(...args);};"); },
    edit(index, changes = {}) {
      const r = context.state[0].bitacora_tac[index];
      const form = {fecha: r.fecha, razon: 'Corrección ficticia', leftAnterior: (r.tacLeftPrevious100 / 100).toFixed(2), leftActual: (r.tacLeftCurrent100 / 100).toFixed(2), rightAnterior: (r.tacRightPrevious100 / 100).toFixed(2), rightActual: (r.tacRightCurrent100 / 100).toFixed(2), hobbsAnterior: (r.hobbsPrevious100 / 100).toFixed(2), hobbsActual: (r.hobbsCurrent100 / 100).toFixed(2), ...changes};
      return context.applyRecordChange('tac', 0, index, form);
    },
    run
  };
}
module.exports = {createHarness, fixture, totals, histories, totalsKeys, historyKeys, limitKeys, meterFields, project, plain};
