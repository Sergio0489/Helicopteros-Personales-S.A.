'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const Recovery = require('../functions/director-save-recovery');

const requestId = '77777777-7777-4777-8777-777777777777';
const payload = JSON.stringify({fleet: {fictional: {note: 'synthetic'}}});
const payloadHash = createHash('sha256').update(payload).digest('hex');
const statusBody = {requestId, payloadHash, operation: 'operation-before'};
const request = {requestId, payloadHash, baseOperation: 'operation-before'};

test('recovery request validates the exact payload hash and UUID', () => {
  assert.deepEqual(Recovery.parseRequest({...statusBody, payload}), request);
  assert.throws(() => Recovery.parseRequest({...statusBody, payload: payload + ' '}), /no coincide/);
  assert.throws(() => Recovery.parseRequest({...statusBody, requestId: 'not-an-id', payload}), /Identificador/);
  assert.throws(() => Recovery.normalizeStatusRequest({...request, payloadHash: 'bad'}), /huella/);
  assert.equal(Recovery.parseRequest({payload}), null, 'older app versions retain their current request format');
});

test('receipts are isolated by director and report only the matching payload', () => {
  let root = {operation: 'operation-before', revision: 4};
  root = Recovery.attachReceipt(root, 'director-a', request, {operation: 'operation-saved', revision: 5}, '2026-12-12T12:00:00.000Z');
  root.operation = 'operation-saved'; root.revision = 5;
  assert.deepEqual(Recovery.status(root, 'director-a', request), {
    status: 'committed', operation: 'operation-saved', revision: 5, savedAt: '2026-12-12T12:00:00.000Z'
  });
  assert.equal(Recovery.status(root, 'director-a', {...request, payloadHash: '0'.repeat(64)}).status, 'conflict');
  assert.equal(Recovery.status(root, 'director-b', request).status, 'conflict');
});

test('receipts expire and remain bounded per director and across all directors', () => {
  const now = '2026-12-12T12:00:00.000Z', root = {operation: 'operation-before', directorSaveReceipts: {}};
  for (let i = 0; i < 320; i++) {
    const owner = 'director-' + (i % 4), id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    root.directorSaveReceipts[owner] ||= {};
    root.directorSaveReceipts[owner][id] = {savedAt: new Date(Date.parse(now) - i * 1000).toISOString(), operation: 'old'};
  }
  root.directorSaveReceipts['director-0']['expired-receipt'] = {savedAt: '2026-01-01T00:00:00.000Z'};
  const result = Recovery.attachReceipt(root, 'director-0', request, {operation: 'new-operation', revision: 99}, now);
  const rows = Object.values(result.directorSaveReceipts).flatMap(Object.values);
  assert(rows.length <= 150);
  assert(Object.keys(result.directorSaveReceipts['director-0']).length <= 50);
  assert.equal(result.directorSaveReceipts['director-0']['expired-receipt'], undefined);
  assert(result.directorSaveReceipts['director-0'][requestId]);
});


test('recovery client assets receive a new browser cache key', () => {
  const html = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../index.html'), 'utf8');
  assert.match(html, /cloud\.js\?v=20261219-aircraft-service-expense-editor-1/);
  assert.match(html, /registration\.js\?v=20261212-save-recovery-1/);
});
