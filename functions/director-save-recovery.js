'use strict';

const {createHash} = require('node:crypto');
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAYLOAD_HASH = /^[0-9a-f]{64}$/i;
const RECEIPT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const RECEIPTS_PER_DIRECTOR = 50;
const RECEIPTS_TOTAL_MAX = 150;

function validRequestId(value) {
  if (typeof value !== 'string' || !REQUEST_ID.test(value)) throw Error('Identificador de guardado no válido.');
  return value.toLowerCase();
}

function validBaseOperation(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 200) throw Error('La versión base del guardado no es válida.');
  return value;
}

function normalizeStatusRequest(body = {}) {
  if (typeof body.payloadHash !== 'string' || !PAYLOAD_HASH.test(body.payloadHash)) throw Error('La huella del guardado no es válida.');
  return {
    requestId: validRequestId(body.requestId),
    payloadHash: body.payloadHash.toLowerCase(),
    baseOperation: validBaseOperation(body.operation),
  };
}

function parseRequest(body = {}) {
  const hasId = body.requestId != null;
  const hasHash = body.payloadHash != null;
  if (!hasId && !hasHash) return null; // Older clients retain the existing save contract.
  if (!hasId || !hasHash || typeof body.payload !== 'string') throw Error('Falta información para confirmar el guardado.');
  const request = normalizeStatusRequest(body);
  const actualHash = createHash('sha256').update(body.payload, 'utf8').digest('hex');
  if (request.payloadHash !== actualHash) throw Error('El contenido del guardado no coincide con su identificador.');
  return request;
}

function matchingReceipt(root, uid, request) {
  const receipt = root?.directorSaveReceipts?.[uid]?.[request.requestId];
  if (!receipt) return null;
  if (receipt.payloadHash !== request.payloadHash || (receipt.baseOperation ?? null) !== request.baseOperation) return false;
  return receipt;
}

function attachReceipt(root, uid, request, saved, now) {
  const current = root?.directorSaveReceipts && typeof root.directorSaveReceipts === 'object'
    ? root.directorSaveReceipts : {};
  const records = {...(current[uid] && typeof current[uid] === 'object' ? current[uid] : {})};
  const cutoff = Date.parse(now) - RECEIPT_MAX_AGE_MS;
  for (const [id, receipt] of Object.entries(records)) {
    const timestamp = Date.parse(receipt?.savedAt || '');
    if (!Number.isFinite(timestamp) || timestamp < cutoff) delete records[id];
  }
  records[request.requestId] = {
    payloadHash: request.payloadHash,
    baseOperation: request.baseOperation,
    operation: saved.operation,
    revision: saved.revision,
    savedAt: now,
  };
  const newest = Object.entries(records)
    .sort((a, b) => Date.parse(b[1]?.savedAt || '') - Date.parse(a[1]?.savedAt || ''))
    .slice(0, RECEIPTS_PER_DIRECTOR);
  const all = {...current, [uid]: Object.fromEntries(newest)};
  const bounded = Object.entries(all).flatMap(([owner, entries]) =>
    Object.entries(entries || {}).map(([id, receipt]) => ({owner, id, receipt})))
    .sort((a, b) => Date.parse(b.receipt?.savedAt || '') - Date.parse(a.receipt?.savedAt || ''))
    .slice(0, RECEIPTS_TOTAL_MAX);
  const retained = {};
  for (const {owner, id, receipt} of bounded) (retained[owner] ||= {})[id] = receipt;
  return {...root, directorSaveReceipts: retained};
}

function status(root, uid, request) {
  const receipt = matchingReceipt(root, uid, request);
  if (receipt === false) return {status: 'conflict', operation: root?.operation || null, revision: root?.revision || 0};
  if (receipt) return {
    status: 'committed', operation: receipt.operation, revision: receipt.revision, savedAt: receipt.savedAt,
  };
  if ((root?.operation || null) === request.baseOperation) {
    return {status: 'not-committed', operation: root?.operation || null, revision: root?.revision || 0};
  }
  return {status: 'conflict', operation: root?.operation || null, revision: root?.revision || 0};
}

module.exports = {attachReceipt, matchingReceipt, normalizeStatusRequest, parseRequest, status};
