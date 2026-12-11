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
  inventory.protect({ fleet: {}, inventory: empty }, after, { role: 'Director', uid: 'fictional-director', profile: { name: 'Director ficticio' } }, '2026-12-11T18:00:00.000Z');
  maintenanceParts.protect({ fleet: {}, inventory: empty }, after);
  assert.equal(after.inventory.items.length, 1);
  assert.equal(after.inventory.items[0].code, 'FILTER-NEW-TEST');
  assert.equal(after.inventory.reorderRequests.length, 1);
  assert.equal(after.inventory.reorderEvents.length, 1);
  assert.equal(after.inventory.lots.length, 1);
  assert.equal(after.inventory.lots[0].quantity, 1);
  assert.equal(after.inventory.lots[0].receivedAt, '2026-12-11');
  assert.equal(after.inventory.lots[0].purchaseRequestId, after.inventory.reorderRequests[0].id);

  const partial = structuredClone(after);
  Object.assign(partial.inventory.lots[0], { quantity: 0.5, totalCostCents: 6173, batchTotalCents: 6173, unitCostCents: 12346 });
  assert.throws(() => inventory.protect({ fleet: {}, inventory: empty }, partial, { role: 'Director', uid: 'fictional-director', profile: { name: 'Director ficticio' } }, '2026-12-11T18:00:00.000Z'), /Solo se puede marcar como pedido/,
    'the atomic exception only allows a fully received maintenance request');

  const genericBefore = emptyInventory(), generic = structuredClone(genericBefore);
  generic.reorderRequests.push({ id: 'generic-request', itemId: item.id, quantity: 1, reason: 'Pedido ficticio' });
  generic.reorderEvents.push({ id: 'generic-ordered', requestId: 'generic-request', type: 'ordered', supplier: 'Proveedor ficticio', reference: 'PO-TEST' });
  generic.lots.push({ id: 'generic-lot', itemId: item.id, source: 'receipt', batchId: 'generic-batch', batchTotalCents: 1000, receivedAt: '2026-12-11', supplier: 'Proveedor ficticio', lotNumber: 'LOTE-GENERIC', quantity: 1, unitPriceCents: 1000, totalCostCents: 1000, purchaseRequestId: 'generic-request' });
  assert.throws(() => inventory.protect({ fleet: {}, inventory: genericBefore }, { fleet: {}, inventory: generic }, { role: 'Director', uid: 'fictional-director', profile: { name: 'Director ficticio' } }, '2026-12-11T18:00:00.000Z'), /Solo se puede marcar como pedido/,
    'ordinary replenishment requests cannot use the maintenance-only atomic exception');
});

test('catalog merge refreshes open aircraft maintenance state without discarding unrelated edits', () => {
  const sourceId = 'duplicate-6-600', target = { id: 'canonical-6-600', code: '6-600', description: 'LLANTAS 6-600' };
  const state = [{ draftNote: 'cambio local pendiente', mantenimiento: [{ id: 'task-1', nombre: 'Revisar llanta', piezas: [{ id: 'piece-1', inventoryItemId: sourceId, code: 'MNT-LLANTA-6-600', inventoryItemLabel: 'MNT-LLANTA-6-600 · Llanta 6-600' }] }] }];
  const renders = [];
  const previewData = { inventory: { items: [target], lots: [], movements: [], reorderRequests: [], aircraftExpenses: [], countSessions: [] }, fleet: {}, undoFleet: { HP1186: [{ mantenimiento: [{ id: 'task-undo', piezas: [{ id: 'piece-undo', inventoryItemId: sourceId, code: 'MNT-LLANTA-6-600', inventoryItemLabel: 'MNT-LLANTA-6-600 · Llanta 6-600' }] }] }] } };
  const context = {
    state, previewData, fleet: [{ reg: 'HP1186' }], window: { HPInventoryCatalog: productCatalog },
    aircraftKey: reg => reg.replace(/[^a-zA-Z0-9]/g, '_'), structuredClone,
    renderMaintList: idx => renders.push(`maintenance:${idx}`), renderSeguimiento: idx => renders.push(`followup:${idx}`),
    renderBitacoraPedidos: idx => renders.push(`orders:${idx}`), updateUndoButtons: () => renders.push('undo')
  };
  const start = dashboard.indexOf('function syncMergedCatalogMaintenanceState(');
  const end = dashboard.indexOf('\nasync function saveData(', start);
  assert.ok(start >= 0 && end > start, 'aircraft maintenance synchronization helper must be present');
  vm.runInNewContext(dashboard.slice(start, end), context);
  const next = { inventory: { items: [target], catalogEvents: [{ id: 'merge-1', type: 'merged', sourceItemId: sourceId, targetItemId: target.id }] } };
  assert.equal(context.syncMergedCatalogMaintenanceState(next, new Set()), true);
  const savedPiece = state[0].mantenimiento[0].piezas[0];
  assert.equal(savedPiece.inventoryItemId, target.id);
  assert.equal(savedPiece.code, target.code);
  assert.equal(savedPiece.inventoryItemLabel, '6-600 · LLANTAS 6-600');
  const savedUndoPiece = previewData.undoFleet.HP1186[0].mantenimiento[0].piezas[0];
  assert.equal(savedUndoPiece.inventoryItemId, target.id, 'local undo snapshots stay canonical after merging');
  assert.equal(savedUndoPiece.code, target.code);
  assert.equal(savedUndoPiece.inventoryItemLabel, '6-600 · LLANTAS 6-600');
  assert.equal(state[0].draftNote, 'cambio local pendiente', 'unrelated unsaved aircraft edits remain intact');
  assert.deepEqual(renders, ['maintenance:0', 'followup:0', 'orders:0', 'undo']);
});

test('maintenance order keeps stock at zero until receipt, then logs and consumes its received lot on close', () => {
  const before = fixture();
  const ordered = structuredClone(before);
  const piece = {
    id: 'piece-1', workflowVersion: 1, nombre: 'LLANTA 6-600', code: item.code,
    tipo: 'pedido', estado: 'pedida', inventoryRequestId: requestId, inventoryItemId: item.id,
    quantity: 1, fecha_pedido: '2026-12-07', proveedor: 'MAPIEX', unitPriceCents: 17500
  };
  ordered.fleet.HP1186.mantenimiento[0].piezas.push(piece);
  ordered.inventory.reorderRequests.push({
    id: requestId, itemId: item.id, quantity: 1, reason: 'Mantenimiento HP1186 · Revisión ficticia',
    source: 'maintenance', aircraft: 'HP1186', maintenanceTaskId: 'task-1', maintenancePieceId: 'piece-1',
    orderDate: piece.fecha_pedido, unitPriceCents: piece.unitPriceCents
  });
  ordered.inventory.reorderEvents.push({ id: 'mt-ordered:piece-1', requestId, type: 'ordered', supplier: piece.proveedor, reference: '' });

  inventory.protect(before, ordered, account, '2026-12-07T15:00:00.000Z');
  maintenanceParts.protect(before, ordered);
  assert.equal(ordered.inventory.lots.length, 0);
  assert.equal(quantityAvailable(ordered), 0, 'an open purchase must not increase available stock');

  const received = structuredClone(ordered);
  Object.assign(received.fleet.HP1186.mantenimiento[0].piezas[0], {
    estado: 'recibida', fecha_recibida: '2026-12-08', deliveredBy: 'Entrega ficticia', receivedBy: 'Recepción ficticia',
    inventoryReceiptLotId: 'mt-lot:piece-1'
  });
  received.inventory.lots.push({
    id: 'mt-lot:piece-1', itemId: item.id, source: 'receipt', batchId: 'mt-batch:piece-1',
    batchTotalCents: 17500, receivedAt: '2026-12-08', supplier: 'MAPIEX', lotNumber: 'Factura ficticia',
    quantity: 1, unitPriceCents: 17500, totalCostCents: 17500, purchaseRequestId: requestId,
    manufacturerLot: null, condition: null, expiresAt: null, certificateReference: null
  });
  inventory.protect(ordered, received, account, '2026-12-08T15:00:00.000Z');
  maintenanceParts.protect(ordered, received);
  assert.equal(quantityAvailable(received), 1, 'the received lot becomes available');

  const closed = structuredClone(received);
  closed.fleet.HP1186.mantenimiento[0].resuelto = true;
  maintenanceParts.prepareClose(received, closed, account, '2026-12-08T16:00:00.000Z', { inventoryIssueAllowed: true });
  inventory.protect(received, closed, account, '2026-12-08T16:00:00.000Z');
  maintenanceParts.protect(received, closed);
  const closedPiece = closed.fleet.HP1186.mantenimiento[0].piezas[0];
  assert.equal(quantityAvailable(closed), 0, 'closing the task consumes the received stock');
  assert.equal(closed.inventory.movements.length, 1);
  assert.equal(closed.inventory.movements[0].lotId, 'mt-lot:piece-1');
  assert.equal(closed.inventory.movements[0].costCents, 17500);
  assert.equal(closed.inventory.movements[0].deliveredBy, 'Entrega ficticia');
  assert.equal(closed.inventory.movements[0].receivedBy, 'Recepción ficticia');
  assert.equal(closedPiece.tipo, 'inventario');
  assert.equal(closed.fleet.HP1186.bitacora_pedidos[0].piezaId, 'piece-1');
  assert.equal(closed.fleet.HP1186.bitacora_pedidos[0].expenseMovementId, closed.inventory.movements[0].id);

  const denied = structuredClone(received);
  denied.fleet.HP1186.mantenimiento[0].resuelto = true;
  assert.throws(() => maintenanceParts.prepareClose(received, denied, account, '2026-12-08T16:00:00.000Z', { inventoryIssueAllowed: false }), /permiso de entregas de inventario/i);
});

test('maintenance accepts two partial receipts with different dates and closes only after the full quantity arrives', () => {
  const before = splitOrderFixture(), partial = structuredClone(before), firstLot = splitReceiptLots()[0];
  partial.inventory.lots.push(firstLot);
  Object.assign(partial.fleet.HPTEST1.mantenimiento[0].piezas[0], { inventoryReceiptLotIds: [firstLot.id], fecha_recibida: firstLot.receivedAt });
  inventory.protect(before, partial, account, '2026-12-10T16:00:00.000Z');
  maintenanceParts.protect(before, partial);
  assert.equal(quantityAvailable(partial), 2);
  const incompleteClose = structuredClone(partial);
  incompleteClose.fleet.HPTEST1.mantenimiento[0].resuelto = true;
  assert.throws(() => maintenanceParts.prepareClose(partial, incompleteClose, account, '2026-12-10T17:00:00.000Z', { inventoryIssueAllowed: true }), /Marca como recibidas/i);

  const secondPartial = structuredClone(partial), secondLot = splitReceiptLots()[1];
  secondPartial.inventory.lots.push(secondLot);
  inventory.protect(partial, secondPartial, account, '2026-12-11T16:00:00.000Z');
  maintenanceParts.protect(partial, secondPartial);
  assert.equal(secondPartial.fleet.HPTEST1.mantenimiento[0].piezas[0].fecha_recibida, firstLot.receivedAt, 'an open piece may retain its previous summary until Maintenance links the new receipt');
  assert.equal(quantityAvailable(secondPartial), 5);

  const received = structuredClone(secondPartial), receivedPiece = received.fleet.HPTEST1.mantenimiento[0].piezas[0];
  Object.assign(receivedPiece, { estado: 'recibida', inventoryReceiptLotIds: [firstLot.id, secondLot.id], fecha_recibida: secondLot.receivedAt, deliveredBy: 'Técnico ficticio', receivedBy: 'Mecánico ficticio' });
  inventory.protect(secondPartial, received, account, '2026-12-11T17:00:00.000Z');
  maintenanceParts.protect(secondPartial, received);

  const closed = structuredClone(received);
  closed.fleet.HPTEST1.mantenimiento[0].resuelto = true;
  maintenanceParts.prepareClose(received, closed, account, '2026-12-11T18:00:00.000Z', { inventoryIssueAllowed: true });
  inventory.protect(received, closed, account, '2026-12-11T18:00:00.000Z');
  maintenanceParts.protect(received, closed);
  const closedPiece = closed.fleet.HPTEST1.mantenimiento[0].piezas[0], moves = closed.inventory.movements;
  assert.deepEqual(closedPiece.inventoryReceiptLotIds, [firstLot.id, secondLot.id]);
  assert.equal(closedPiece.fecha_recibida, secondLot.receivedAt, 'the legacy summary date is the latest delivery');
  assert.equal(quantityAvailable(closed), 0);
  assert.equal(moves.length, 2);
  assert.deepEqual(moves.map(move => [move.lotId, move.quantity, move.maintenanceDate]), [[firstLot.id, 2, firstLot.receivedAt], [secondLot.id, 3, secondLot.receivedAt]]);
  assert.equal(moves.reduce((sum, move) => sum + move.costCents, 0), 50000);
  assert.equal(closed.fleet.HPTEST1.bitacora_pedidos[0].fecha_recibida, secondLot.receivedAt);
  assert.equal(closed.fleet.HPTEST1.bitacora_pedidos[0].inventoryMovementIds.length, 2);
});

test('a complete inventory receipt remains actionable until Maintenance syncs its lot IDs and latest date', () => {
  const start = dashboard.indexOf('function maintenanceReceiptLots(');
  const end = dashboard.indexOf('\nfunction ensureMaintenanceCatalogItem(', start);
  assert.ok(start >= 0 && end > start, 'maintenance receipt synchronization helpers must be present');
  const context = {};
  vm.runInNewContext(dashboard.slice(start, end), context);
  const lots = [
    { id: 'lot-sync-a', quantity: 2, receivedAt: '2026-12-10' },
    { id: 'lot-sync-b', quantity: 3, receivedAt: '2026-12-11' }
  ];
  const piece = { estado: 'recibida', quantity: 5, fecha_recibida: '2026-12-10', inventoryReceiptLotIds: ['lot-sync-a'] };
  assert.equal(context.maintenanceReceiptIsSynchronized(piece, lots, 5), false, 'stale partial lot IDs and date must keep the receipt action visible');
  assert.match(dashboard, /const orderReceiptSaved=orderSaved&&maintenanceReceiptIsSynchronized\(p,receivedLots,requestedQuantity\)/);
  assert.match(dashboard, /const showOrderSaveButton=!orderReceiptSaved&&\(p\.estado==='recibida'\|\|!orderSaved\|\|orderCanSavePrice\)/);
  context.setMaintenanceReceiptLots(piece, lots);
  assert.equal(piece.fecha_recibida, '2026-12-11');
  assert.equal(context.maintenanceReceiptIsSynchronized(piece, lots, 5), true, 'the action can close only after every lot and the latest date are linked');
});

test('maintenance records quarantined or unserviceable receipts but blocks installation and closure', () => {
  for (const condition of ['quarantine', 'unserviceable']) {
    const before = splitOrderFixture(), received = structuredClone(before), lot = {
      ...splitReceiptLots()[0], id: `lot-${condition}`, quantity: 5, totalCostCents: 50000,
      batchTotalCents: 50000, condition
    };
    received.inventory.lots.push(lot);
    Object.assign(received.fleet.HPTEST1.mantenimiento[0].piezas[0], {
      estado: 'recibida', inventoryReceiptLotIds: [lot.id], fecha_recibida: lot.receivedAt,
      deliveredBy: 'Técnico ficticio', receivedBy: 'Mecánico ficticio'
    });
    inventory.protect(before, received, account, '2026-12-11T16:00:00.000Z');
    maintenanceParts.protect(before, received);

    const closed = structuredClone(received);
    closed.fleet.HPTEST1.mantenimiento[0].resuelto = true;
    assert.throws(() => maintenanceParts.prepareClose(received, closed, account, '2026-12-11T17:00:00.000Z', { inventoryIssueAllowed: true }), /cantidad completa|lote recibido/i, `${condition} receipt must not be installed or closed`);
    assert.equal(closed.inventory.movements.length, 0, `${condition} lot must not create a consumption movement`);
  }
});

test('Director can merge a duplicate catalog item and keep the Mapiex request, receipt lot, cost and fleet history linked', () => {
  const director = { role: 'Director', uid: 'fictional-director', profile: { name: 'Directora ficticia' } };
  const source = { id: 'duplicate-6-600', code: 'MNT-LLANTA-6-600', description: 'Llanta 6-600', unit: 'pieza', unitLabel: 'pieza', active: true, minimumStock: 0, traceabilityMode: 'none' };
  const target = { ...structuredClone(item), id: 'canonical-6-600', minimumStock: 3 };
  const before = fixture();
  before.inventory.items = [target, source];
  const requestId = 'maintenance-order:piece-mapiex';
  before.inventory.reorderRequests.push({ id: requestId, itemId: source.id, quantity: 1, reason: 'Mantenimiento HP880BL', createdAt: '2026-12-07T15:00:00.000Z', createdByName: 'Técnico ficticio', source: 'maintenance', aircraft: 'HP1186', maintenanceTaskId: 'task-1', maintenancePieceId: 'piece-mapiex', orderDate: '2026-12-07', unitPriceCents: 17500 });
  before.inventory.reorderEvents.push({ id: 'ordered-mapiex', requestId, type: 'ordered', supplier: 'Mapiex', reference: 'FICT-PO' });
  before.inventory.lots.push({ id: 'mapiex-lot', itemId: source.id, source: 'receipt', batchId: 'mapiex-batch', batchTotalCents: 17500, receivedAt: '2026-12-09', supplier: 'Mapiex', lotNumber: 'FICT-PO', quantity: 1, unitPriceCents: 17500, totalCostCents: 17500, unitCostCents: 17500, purchaseRequestId: requestId });
  const piece = { id: 'piece-mapiex', inventoryItemId: source.id, code: source.code, inventoryRequestId: requestId, nombre: source.description, tipo: 'pedido', estado: 'recibida', quantity: 1, fecha_pedido: '2026-12-07', fecha_recibida: '2026-12-09', proveedor: 'Mapiex', unitPriceCents: 17500 };
  before.fleet.HP1186.mantenimiento[0].piezas = [structuredClone(piece)];
  before.undoFleet = { HP1186: [{ mantenimiento: [{ id: 'task-1', piezas: [structuredClone(piece)] }] }] };
  const after = structuredClone(before);
  after.inventory.items.find(row => row.id === source.id).active = false;
  after.inventory.items.find(row => row.id === source.id).mergedIntoItemId = target.id;
  after.inventory.catalogEvents.push({ id: 'catalog-merge-mapiex', type: 'merged', sourceItemId: source.id, targetItemId: target.id });

  inventory.protect(before, after, director, '2026-12-09T18:00:00.000Z');
  const mergedRequest = after.inventory.reorderRequests.find(row => row.id === requestId);
  const mergedLot = after.inventory.lots.find(row => row.id === 'mapiex-lot');
  assert.equal(mergedRequest.itemId, target.id);
  assert.equal(mergedLot.itemId, target.id);
  assert.equal(mergedLot.quantity, 1);
  assert.equal(mergedLot.receivedAt, '2026-12-09');
  assert.equal(mergedLot.supplier, 'Mapiex');
  assert.equal(mergedLot.totalCostCents, 17500);
  assert.equal(after.inventory.items.find(row => row.id === source.id).mergedIntoItemId, target.id);
  assert.equal(after.inventory.items.find(row => row.id === source.id).archivedByUid, director.uid);
  assert.equal(after.inventory.catalogEvents[0].recordedByUid, director.uid);
  assert.equal(after.fleet.HP1186.mantenimiento[0].piezas[0].inventoryItemId, target.id);
  assert.equal(after.fleet.HP1186.mantenimiento[0].piezas[0].code, target.code);
  assert.equal(after.undoFleet.HP1186[0].mantenimiento[0].piezas[0].inventoryItemId, target.id);
  assert.equal(after.undoFleet.HP1186[0].mantenimiento[0].piezas[0].code, target.code);
  assert.equal(after.inventory.items.find(row => row.id === target.id).minimumStock, 3);

  const staleRestore = structuredClone(after);
  staleRestore.fleet.HP1186.mantenimiento[0].piezas[0].inventoryItemId = source.id;
  staleRestore.fleet.HP1186.mantenimiento[0].piezas[0].code = source.code;
  staleRestore.undoFleet.HP1186[0].mantenimiento[0].piezas[0].inventoryItemId = source.id;
  staleRestore.undoFleet.HP1186[0].mantenimiento[0].piezas[0].code = source.code;
  inventory.protect(after, staleRestore, director, '2026-12-09T19:00:00.000Z');
  assert.equal(staleRestore.fleet.HP1186.mantenimiento[0].piezas[0].inventoryItemId, target.id, 'a later restore cannot bring back the duplicate link');
  assert.equal(staleRestore.undoFleet.HP1186[0].mantenimiento[0].piezas[0].inventoryItemId, target.id, 'saved undo snapshots stay canonical too');
});

test('Director can auditably correct a closed Mapiex lot date and sync the linked maintenance log without changing stock or cost', () => {
  const director = { role: 'Director', uid: 'fictional-director', profile: { name: 'Director ficticio' } };
  const before = fixture(), requestId = 'maintenance-order:piece-mapiex', lotId = 'mapiex-lot';before.fleet={HP_880BL:before.fleet.HP1186};const task=before.fleet.HP_880BL.mantenimiento[0];
  task.nombre = 'Llanta de nariz hueva';task.resuelto = true;
  const piece = { id: 'piece-mapiex', workflowVersion: 1, nombre: 'Llanta 6-600', code: item.code, tipo: 'inventario', estado: 'inventario', inventoryRequestId: requestId, inventoryReceiptLotId: lotId, inventoryItemId: item.id, inventoryItemLabel: '6-600 · LLANTAS 6-600', inventoryMovementIds: ['issue-mapiex'], quantity: 1, unit: 'pieza', fecha_pedido: '2026-12-07', fecha_recibida: '2026-12-09', fecha_consumo: '2026-12-09', proveedor: 'Mapiex', unitPriceCents: 17500, deliveredBy: 'Mapiex', receivedBy: 'Kevin' };
  task.piezas = [piece];
  before.fleet.HP_880BL.bitacora_pedidos = [{ id: piece.id, piezaId: piece.id, pieza: piece.nombre, tarea: task.nombre, proveedor: piece.proveedor, fecha_pedido: piece.fecha_pedido, fecha_recibida: piece.fecha_recibida, dias: 2, quantity: 1, currency: 'USD', expenseMovementId: 'issue-mapiex', inventoryMovementIds: ['issue-mapiex'] }];
  before.inventory.reorderRequests.push({ id: requestId, itemId: item.id, quantity: 1, reason: 'Mantenimiento HP880BL · Llanta de nariz hueva', source: 'maintenance', aircraft: 'HP-880BL', maintenanceTaskId: task.id, maintenancePieceId: piece.id, orderDate: piece.fecha_pedido, unitPriceCents: 17500 });
  before.inventory.reorderEvents.push({ id: 'ordered-mapiex', requestId, type: 'ordered', supplier: 'Mapiex', reference: 'FICT-PO' });
  before.inventory.lots.push({ id: lotId, itemId: item.id, source: 'receipt', batchId: 'mapiex-batch', batchTotalCents: 17500, receivedAt: '2026-12-09', supplier: 'Mapiex', lotNumber: 'LOTE-3BD487EF', quantity: 1, unitPriceCents: 17500, totalCostCents: 17500, unitCostCents: 17500, purchaseRequestId: requestId });
  before.inventory.movements.push({ id: 'issue-mapiex', type: 'issue', itemId: item.id, lotId, quantity: 1, aircraft: 'HP-880BL', deliveredBy: 'Mapiex', receivedBy: 'Kevin', maintenanceReference: task.nombre, maintenanceTaskId: task.id, maintenancePieceId: piece.id, maintenanceDate: '2026-12-09', issuedAt: '2026-12-09T18:00:00.000Z', costCents: 17500, unitCostCentsSnapshot: 17500, currency: 'USD' });

  const after = structuredClone(before);
  after.inventory.lotDateCorrections.push({ id: 'date-correction-1', lotId, previousDate: '2026-12-09', newDate: '2026-12-07' });
  inventory.applyLotDateCorrections(before, after, director, '2026-12-09T20:00:00.000Z');
  maintenanceParts.protect(before, after);
  inventory.protect(before, after, director, '2026-12-09T20:00:00.000Z');

  const correctedLot = after.inventory.lots.find(row => row.id === lotId), correctedPiece = after.fleet.HP_880BL.mantenimiento[0].piezas[0], correctedOrder = after.fleet.HP_880BL.bitacora_pedidos[0], correctedIssue = after.inventory.movements.find(row => row.id === 'issue-mapiex'), correction = after.inventory.lotDateCorrections[0];
  assert.equal(correctedLot.receivedAt, '2026-12-07');
  assert.equal(correctedLot.quantity, 1);
  assert.equal(correctedLot.supplier, 'Mapiex');
  assert.equal(correctedLot.totalCostCents, 17500);
  assert.equal(correctedPiece.fecha_recibida, '2026-12-07');
  assert.equal(correctedPiece.fecha_consumo, '2026-12-07');
  assert.equal(correctedPiece.deliveredBy, 'Mapiex');
  assert.equal(correctedPiece.receivedBy, 'Kevin');
  assert.equal(correctedOrder.fecha_recibida, '2026-12-07');
  assert.equal(correctedOrder.dias, 0);
  assert.equal(correctedIssue.maintenanceDate, '2026-12-07');
  assert.equal(correctedIssue.lotId, lotId);
  assert.equal(correctedIssue.costCents, 17500);
  assert.equal(quantityAvailable(after), 0);
  assert.equal(correction.previousDate, '2026-12-09');
  assert.equal(correction.newDate, '2026-12-07');
  assert.equal(correction.recordedByUid, director.uid);
  assert.equal(correction.recordedByName, director.profile.name);
});

test('Director can correct one lot date in a split maintenance receipt without changing the other lot or its cost', () => {
  const director = { role: 'Director', uid: 'fictional-director', profile: { name: 'Directora ficticia' } };
  const before = splitClosedFixture();
  const correct = (lotId, previousDate, newDate, correctionId) => {
    const after = structuredClone(before);
    after.inventory.lotDateCorrections.push({ id: correctionId, lotId, previousDate, newDate });
    inventory.applyLotDateCorrections(before, after, director, '2026-12-12T18:00:00.000Z');
    maintenanceParts.protect(before, after);
    inventory.protect(before, after, director, '2026-12-12T18:00:00.000Z');
    return after;
  };

  const earlier = correct('lot-split-a', '2026-12-10', '2026-12-09', 'correction-split-a');
  const earlierPiece = earlier.fleet.HPTEST1.mantenimiento[0].piezas[0];
  assert.equal(earlier.inventory.lots.find(lot => lot.id === 'lot-split-a').receivedAt, '2026-12-09');
  assert.equal(earlier.inventory.lots.find(lot => lot.id === 'lot-split-b').receivedAt, '2026-12-11');
  assert.equal(earlierPiece.fecha_recibida, '2026-12-11', 'summary stays on the latest delivery');
  assert.equal(earlier.fleet.HPTEST1.bitacora_pedidos[0].fecha_recibida, '2026-12-11');
  assert.equal(earlier.inventory.movements.find(move => move.id === 'issue-split-a').maintenanceDate, '2026-12-09');
  assert.equal(earlier.inventory.movements.find(move => move.id === 'issue-split-b').maintenanceDate, '2026-12-11');
  assert.equal(earlier.inventory.lots.find(lot => lot.id === 'lot-split-a').quantity, 2);
  assert.equal(earlier.inventory.lots.find(lot => lot.id === 'lot-split-a').totalCostCents, 20000);
  assert.equal(earlier.inventory.lotDateCorrections[0].recordedByUid, director.uid);
  assert.equal(quantityAvailable(earlier), 0);

  const latest = correct('lot-split-b', '2026-12-11', '2026-12-12', 'correction-split-b');
  assert.equal(latest.fleet.HPTEST1.mantenimiento[0].piezas[0].fecha_recibida, '2026-12-12');
  assert.equal(latest.fleet.HPTEST1.bitacora_pedidos[0].fecha_recibida, '2026-12-12');
  assert.equal(latest.inventory.movements.find(move => move.id === 'issue-split-a').maintenanceDate, '2026-12-10');
  assert.equal(latest.inventory.movements.find(move => move.id === 'issue-split-b').maintenanceDate, '2026-12-12');
  assert.equal(latest.inventory.movements.reduce((sum, move) => sum + move.costCents, 0), 50000);
  assert.equal(quantityAvailable(latest), 0);
});

test('lot date correction rejects non-Directors, stale dates, and attempts to change quantity or price', () => {
  const director = { role: 'Director', uid: 'fictional-director', profile: { name: 'Director ficticio' } };
  const before = fixture(), requestId = 'maintenance-order:piece-mapiex', lotId = 'mapiex-lot';before.fleet={HP_880BL:before.fleet.HP1186};const task=before.fleet.HP_880BL.mantenimiento[0];
  task.resuelto = true;task.piezas = [{ id: 'piece-mapiex', workflowVersion: 1, nombre: 'Llanta 6-600', tipo: 'inventario', estado: 'inventario', inventoryRequestId: requestId, inventoryReceiptLotId: lotId, inventoryItemId: item.id, inventoryMovementIds: ['issue-mapiex'], quantity: 1, fecha_pedido: '2026-12-07', fecha_recibida: '2026-12-09', fecha_consumo: '2026-12-09', proveedor: 'Mapiex', unitPriceCents: 17500, deliveredBy: 'Mapiex', receivedBy: 'Kevin' }];
  before.fleet.HP_880BL.bitacora_pedidos = [{ piezaId: 'piece-mapiex', pieza: 'Llanta 6-600', tarea: task.nombre, proveedor: 'Mapiex', fecha_pedido: '2026-12-07', fecha_recibida: '2026-12-09', dias: 2, quantity: 1, expenseMovementId: 'issue-mapiex', inventoryMovementIds: ['issue-mapiex'] }];
  before.inventory.reorderRequests.push({ id: requestId, itemId: item.id, quantity: 1, reason: 'Mantenimiento HP880BL', source: 'maintenance', aircraft: 'HP-880BL', maintenanceTaskId: task.id, maintenancePieceId: 'piece-mapiex', orderDate: '2026-12-07', unitPriceCents: 17500 });
  before.inventory.reorderEvents.push({ id: 'ordered-mapiex', requestId, type: 'ordered', supplier: 'Mapiex', reference: 'FICT-PO' });
  before.inventory.lots.push({ id: lotId, itemId: item.id, source: 'receipt', batchId: 'mapiex-batch', batchTotalCents: 17500, receivedAt: '2026-12-09', supplier: 'Mapiex', lotNumber: 'FICT-PO', quantity: 1, unitPriceCents: 17500, totalCostCents: 17500, unitCostCents: 17500, purchaseRequestId: requestId });
  before.inventory.movements.push({ id: 'issue-mapiex', type: 'issue', itemId: item.id, lotId, quantity: 1, aircraft: 'HP-880BL', deliveredBy: 'Mapiex', receivedBy: 'Kevin', maintenanceReference: task.nombre, maintenanceTaskId: task.id, maintenancePieceId: 'piece-mapiex', maintenanceDate: '2026-12-09', costCents: 17500 });

  const attempt = () => { const after = structuredClone(before);after.inventory.lotDateCorrections.push({ id: 'date-correction-1', lotId, previousDate: '2026-12-09', newDate: '2026-12-07' });return after; };
  assert.throws(() => inventory.applyLotDateCorrections(before, attempt(), account, '2026-12-09T20:00:00.000Z'), /Solo el Director/i);
  const stale = attempt();stale.inventory.lotDateCorrections[0].previousDate = '2026-12-08';
  assert.throws(() => inventory.applyLotDateCorrections(before, stale, director, '2026-12-09T20:00:00.000Z'), /no es válida|cambió/i);
  const altered = attempt();altered.inventory.lots[0].quantity = 2;
  assert.throws(() => inventory.applyLotDateCorrections(before, altered, director, '2026-12-09T20:00:00.000Z'), /lote cambió/i);
  const corrected = attempt();inventory.applyLotDateCorrections(before, corrected, director, '2026-12-09T20:00:00.000Z');corrected.inventory.lots[0].unitPriceCents = 1;
  assert.throws(() => inventory.protect(before, corrected, director, '2026-12-09T20:00:00.000Z'), /solo puede cambiar la fecha/i);
});

test('server rejects a maintenance request that points at a new duplicate when a unique name match exists', () => {
  const before = fixture();
  const after = structuredClone(before), duplicate = { id: 'new-duplicate', code: 'MNT-LLANTA-6-600', description: 'Llanta 6-600', unit: 'pieza', unitLabel: 'pieza', active: true, traceabilityMode: 'none' }, requestId = 'maintenance-order:duplicate';
  after.inventory.items.push(duplicate);
  after.fleet.HP1186.mantenimiento[0].piezas.push({ id: 'piece-duplicate', inventoryItemId: duplicate.id, code: duplicate.code, inventoryRequestId: requestId, nombre: duplicate.description, tipo: 'pedido', estado: 'pedida', quantity: 1, fecha_pedido: '2026-12-09', proveedor: 'Mapiex', unitPriceCents: 17500 });
  after.inventory.reorderRequests.push({ id: requestId, itemId: duplicate.id, quantity: 1, reason: 'Mantenimiento HP1186', source: 'maintenance', aircraft: 'HP1186', maintenanceTaskId: 'task-1', maintenancePieceId: 'piece-duplicate', orderDate: '2026-12-09', unitPriceCents: 17500 });
  after.inventory.reorderEvents.push({ id: 'ordered-duplicate', requestId, type: 'ordered', supplier: 'Mapiex', reference: '' });
  assert.throws(() => inventory.protect(before, after, account, '2026-12-09T18:00:00.000Z'), /vincularse al artículo existente/i);
});

test('catalog archive is Director-only and cannot hide a product with stock or an open order', () => {
  const director = { role: 'Director', uid: 'fictional-director' };
  const before = fixture(), after = structuredClone(before);
  after.inventory.items[0].active = false;
  after.inventory.catalogEvents.push({ id: 'catalog-archive', type: 'archived', sourceItemId: item.id });
  assert.throws(() => inventory.protect(before, after, account, '2026-12-09T18:00:00.000Z'), /Solo el Director/i);

  const stocked = fixture();stocked.inventory.lots.push({ id: 'stocked-lot', itemId: item.id, quantity: 1 });
  const hideStock = structuredClone(stocked);hideStock.inventory.items[0].active = false;hideStock.inventory.catalogEvents.push({ id: 'catalog-archive-stock', type: 'archived', sourceItemId: item.id });
  assert.throws(() => inventory.protect(stocked, hideStock, director, '2026-12-09T18:00:00.000Z'), /mantiene existencia/i);

  const open = fixture();open.inventory.reorderRequests.push({ id: 'open-order', itemId: item.id, quantity: 1 });
  const hideOpen = structuredClone(open);hideOpen.inventory.items[0].active = false;hideOpen.inventory.catalogEvents.push({ id: 'catalog-archive-open', type: 'archived', sourceItemId: item.id });
  assert.throws(() => inventory.protect(open, hideOpen, director, '2026-12-09T18:00:00.000Z'), /pedido abierto/i);

  const empty = fixture(), archive = structuredClone(empty);archive.inventory.items[0].active = false;archive.inventory.catalogEvents.push({ id: 'catalog-archive-empty', type: 'archived', sourceItemId: item.id });
  inventory.protect(empty, archive, director, '2026-12-09T18:00:00.000Z');
  assert.equal(archive.inventory.items[0].active, false);
  assert.equal(archive.inventory.items[0].archivedByUid, director.uid);
  assert.equal(archive.inventory.catalogEvents[0].type, 'archived');
});
