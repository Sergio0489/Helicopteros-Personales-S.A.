'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const inventory = require('../functions/inventory');
const productCatalog = require('../functions/inventory-catalog');
const maintenanceParts = require('../functions/maintenance-parts');

const dashboard = fs.readFileSync(path.join(__dirname, '../dashboard.js'), 'utf8');
const account = { role: 'Mecánico', uid: 'fictional-user', profile: { name: 'Técnico ficticio' } };
const item = { id: 'item-1', code: '6-600', description: 'LLANTAS 6-600', unit: 'pieza', unitLabel: 'pieza', active: true, minimumStock: 0, traceabilityMode: 'none', unitLabelHistory: [] };
const requestId = 'maintenance-order:piece-1';
const emptyInventory = () => ({ version: 1, items: [structuredClone(item)], lots: [], movements: [], countSessions: [], reorderRequests: [], reorderEvents: [], aircraftExpenses: [], catalogEvents: [], lotDateCorrections: [] });
const fixture = () => ({
  fleet: { HP1186: { mantenimiento: [{ id: 'task-1', nombre: 'Revisión ficticia', resuelto: false, piezas: [] }], bitacora_pedidos: [] } },
  inventory: emptyInventory()
});
const quantityAvailable = data => data.inventory.lots
  .filter(lot => lot.itemId === item.id)
  .reduce((sum, lot) => sum + Number(lot.quantity || 0) - data.inventory.movements
    .filter(move => move.lotId === lot.id && (move.type === 'issue' || move.type === 'count-adjustment' && move.adjustmentDirection === 'decrease'))
    .reduce((used, move) => used + Number(move.quantity || 0), 0), 0);
const splitOrderFixture = () => {
  const data = fixture(), aircraft = data.fleet.HP1186;
  data.fleet = { HPTEST1: aircraft };
  data.inventory.items = [{ ...structuredClone(item), code: 'FILTER-TEST', description: 'Filtro ficticio' }];
  const requestId = 'maintenance-order:piece-split';
  aircraft.mantenimiento[0].nombre = 'Inspección ficticia de filtros';
  aircraft.mantenimiento[0].piezas = [{
    id: 'piece-split', workflowVersion: 1, nombre: 'Filtro de prueba', code: 'FILTER-TEST',
    tipo: 'pedido', estado: 'pedida', inventoryRequestId: requestId, inventoryItemId: item.id,
    quantity: 5, unit: 'pieza', fecha_pedido: '2026-12-07', proveedor: 'Proveedor ficticio', unitPriceCents: 10000
  }];
  data.inventory.reorderRequests.push({
    id: requestId, itemId: item.id, quantity: 5, reason: 'Mantenimiento ficticio HPTEST1',
    source: 'maintenance', aircraft: 'HPTEST1', maintenanceTaskId: 'task-1', maintenancePieceId: 'piece-split',
    orderDate: '2026-12-07', unitPriceCents: 10000
  });
  data.inventory.reorderEvents.push({ id: 'ordered-split', requestId, type: 'ordered', supplier: 'Proveedor ficticio', reference: 'ORDEN-TEST' });
  return data;
};
const splitReceiptLots = () => [
  { id: 'lot-split-a', itemId: item.id, source: 'receipt', batchId: 'batch-split-a', batchTotalCents: 20000, receivedAt: '2026-12-10', supplier: 'Proveedor ficticio', lotNumber: 'LOTE-TEST-A', quantity: 2, unitPriceCents: 10000, totalCostCents: 20000, unitCostCents: 10000, purchaseRequestId: 'maintenance-order:piece-split' },
  { id: 'lot-split-b', itemId: item.id, source: 'receipt', batchId: 'batch-split-b', batchTotalCents: 30000, receivedAt: '2026-12-11', supplier: 'Proveedor ficticio', lotNumber: 'LOTE-TEST-B', quantity: 3, unitPriceCents: 10000, totalCostCents: 30000, unitCostCents: 10000, purchaseRequestId: 'maintenance-order:piece-split' }
];
const splitClosedFixture = () => {
  const data = splitOrderFixture(), aircraft = data.fleet.HPTEST1, task = aircraft.mantenimiento[0], piece = task.piezas[0], lots = splitReceiptLots();
  task.resuelto = true;
  Object.assign(piece, { tipo: 'inventario', estado: 'inventario', inventoryReceiptLotIds: lots.map(lot => lot.id), inventoryMovementIds: ['issue-split-a', 'issue-split-b'], fecha_recibida: '2026-12-11', fecha_consumo: '2026-12-11', deliveredBy: 'Técnico ficticio', receivedBy: 'Mecánico ficticio' });
  data.inventory.lots.push(...lots);
  const moves = lots.map((lot, index) => ({
    id: `issue-split-${index ? 'b' : 'a'}`, type: 'issue', itemId: item.id, lotId: lot.id, quantity: lot.quantity,
    aircraft: 'HPTEST1', deliveredBy: piece.deliveredBy, receivedBy: piece.receivedBy,
    maintenanceReference: task.nombre, maintenanceTaskId: task.id, maintenancePieceId: piece.id,
    maintenanceDate: lot.receivedAt, issuedAt: `${lot.receivedAt}T15:00:00.000Z`, costCents: lot.totalCostCents,
    unitCostCentsSnapshot: lot.unitCostCents, currency: 'USD'
  }));
  data.inventory.movements.push(...moves);
  aircraft.bitacora_pedidos = [{ id: piece.id, piezaId: piece.id, pieza: piece.nombre, tarea: task.nombre, proveedor: piece.proveedor, fecha_pedido: piece.fecha_pedido, fecha_recibida: piece.fecha_recibida, dias: 4, quantity: piece.quantity, currency: 'USD', expenseMovementId: moves[0].id, inventoryMovementIds: moves.map(move => move.id) }];
  return data;
};

test('maintenance order links by unique code even when the entered name is an alias', () => {
  const start = dashboard.indexOf('function normalizeInventorySearch(');
  const end = dashboard.indexOf('\nfunction ensureMaintenanceIdentifiers(', start);
  assert.ok(start >= 0 && end > start, 'maintenance catalog helper must be present');
  const context = { window: { HPInventoryCatalog: productCatalog } };
  vm.runInNewContext(dashboard.slice(start, end), context);
  const piece = { nombre: 'LLANTA 6-600', code: '6-600' };
  const linked = context.ensureMaintenanceCatalogItem(piece, { items: [structuredClone(item)], lots: [] });
  assert.equal(linked.item.id, item.id);
  assert.equal(linked.created, false);
  assert.equal(piece.inventoryItemId, item.id);
  assert.equal(piece.code, item.code);

  const byName = { nombre: 'Llanta 6-600', code: '' };
  const nameLinked = context.ensureMaintenanceCatalogItem(byName, { items: [structuredClone(item)], lots: [] });
  assert.equal(nameLinked.item.id, item.id, 'singular/plural name variants must reuse the existing product');
  assert.equal(nameLinked.created, false);
  assert.equal(byName.code, item.code);
});

test('confirming a missing catalog item creates it and saves the order and receipt together', async () => {
  const helperStart = dashboard.indexOf('function normalizeInventorySearch(');
  const helperEnd = dashboard.indexOf('\nfunction ensureMaintenanceIdentifiers(', helperStart);
  const syncStart = dashboard.indexOf('function syncMaintenancePieceForm(');
  const syncEnd = dashboard.indexOf('\nfunction changePieceMode(', syncStart);
  const receiveStart = dashboard.indexOf('async function recibirPieza(');
  const receiveEnd = dashboard.indexOf('\nfunction setLogbookViewport(', receiveStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart && syncStart >= 0 && syncEnd > syncStart && receiveStart >= 0 && receiveEnd > receiveStart, 'catalog, form synchronization and receipt functions must be present');
  const source = dashboard.slice(helperStart, helperEnd) + '\n' + dashboard.slice(syncStart, syncEnd) + '\n' + dashboard.slice(receiveStart, receiveEnd);
  const makeContext = confirmation => {
    const piece = {
      id: 'piece-new-item', workflowVersion: 1, nombre: '', code: '',
      tipo: 'pedido', estado: 'recibida', quantity: null, fecha_pedido: '', proveedor: '',
      unitPriceCents: null, fecha_recibida: '', deliveredBy: '', receivedBy: ''
    };
    const fields = { nombre: 'Filtro ficticio nuevo', code: 'FILTER-NEW-TEST', fecha_pedido: '2026-12-10', proveedor: 'Proveedor ficticio', quantity: '1', unitPriceCents: '123.45', fecha_recibida: '2026-12-11', deliveredBy: 'Técnico ficticio', receivedBy: 'Mecánico ficticio' };
    const formSelector = `[data-maintenance-piece-form="${[0, 0, 0].join('-')}"]`;
    const state = [{ mantenimiento: [{ id: 'task-new-item', nombre: 'Cambio ficticio de filtro', resuelto: false, piezas: [piece] }], bitacora_pedidos: [] }];
    let confirmations = 0, savedOptions = null;
    const context = {
      window: { HPInventoryCatalog: productCatalog, confirm: message => { confirmations++;assert.match(message,/Filtro ficticio nuevo/);return confirmation; } },
      crypto: { randomUUID: () => 'synthetic-item-id' }, structuredClone,
      document: { querySelector: selector => selector === formSelector ? { querySelector: field => { const match = field.match(/data-piece-field="([^"]+)"/);return match&&Object.hasOwn(fields,match[1])?{value:fields[match[1]]}:null; } } : null },
      fleet: [{ reg: 'HPTEST1' }], state, previewData: { inventory: inventory.empty() },
      maintenancePermission: () => true, ensureMaintenanceIdentifiers: () => {},
      savePanel: async (_idx, options) => { savedOptions = options || null;return true; },
      isoFecha: value => value || '', aircraftDirty: new Set(), updateUndoButtons: () => {},
      renderMaintList: () => {}, renderSeguimiento: () => {}, renderBitacoraPedidos: () => {},
      alert: message => { throw new Error(`unexpected alert: ${message}`); }
    };
    vm.runInNewContext(source, context);
    return { context, state, get confirmations() { return confirmations; }, get savedOptions() { return savedOptions; } };
  };

  const cancelled = makeContext(false);
  await cancelled.context.recibirPieza(0, 0, 0);
  assert.equal(cancelled.confirmations, 1);
  assert.equal(cancelled.savedOptions, null, 'declining creation saves nothing');
  assert.equal(cancelled.state[0].mantenimiento[0].piezas[0].inventoryItemId, undefined);

  const accepted = makeContext(true);
  await accepted.context.recibirPieza(0, 0, 0);
  assert.equal(accepted.confirmations, 1);
  assert.ok(accepted.savedOptions?.inventory, 'the accepted path commits inventory with the aircraft record');
  const empty = inventory.empty(), after = { fleet: { HPTEST1: structuredClone(accepted.state[0]) }, inventory: structuredClone(accepted.savedOptions.inventory) };
  inventory.protect({ fleet: {}, inventory: empty }, after, { role: 'Director', 