'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const inventory = require('../functions/inventory');
const maintenanceParts = require('../functions/maintenance-parts');

const dashboard = fs.readFileSync(path.join(__dirname, '../dashboard.js'), 'utf8');
const account = { role: 'Mecánico', uid: 'fictional-user', profile: { name: 'Técnico ficticio' } };
const item = { id: 'item-1', code: '6-600', description: 'LLANTAS 6-600', unit: 'pieza', unitLabel: 'pieza', active: true, minimumStock: 0, traceabilityMode: 'none', unitLabelHistory: [] };
const requestId = 'maintenance-order:piece-1';
const emptyInventory = () => ({ version: 1, items: [structuredClone(item)], lots: [], movements: [], countSessions: [], reorderRequests: [], reorderEvents: [], aircraftExpenses: [] });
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
  const context = {};
  vm.runInNewContext(dashboard.slice(start, end), context);
  const piece = { nombre: 'LLANTA 6-600', code: '6-600' };
  const linked = context.ensureMaintenanceCatalogItem(piece, { items: [structuredClone(item)], lots: [] });
  assert.equal(linked.item.id, item.id);
  assert.equal(linked.created, false);
  assert.equal(piece.inventoryItemId, item.id);
  assert.equal(piece.code, item.code);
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
