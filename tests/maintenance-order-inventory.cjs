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
