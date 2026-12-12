'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../registration.js'), 'utf8');
const start = source.indexOf(' async function api('), end = source.indexOf(' async function ready()', start);
assert(start >= 0 && end > start, 'load the production registration API wrapper');
function apiHarness(fetcher) {
  const context = {
    endpoint: 'https://fixture.invalid/accountRegistration',
    firebase: {auth: () => ({currentUser: {uid: 'fictional-director', getIdToken: async () => 'fictional-token'}})},
    window: {ChangeHistory: {getReason: () => '', consume() {}}}, fetch: fetcher,
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end) + '\nglobalThis.__api=api;', context, {filename: 'registration.js:api'});
  return context.__api;
}

test('registration API preserves HTTP status when Firebase rejects a save', async () => {
  const api = apiHarness(async () => ({status: 500, ok: false, json: async () => ({error: 'server failure'})}));
  await assert.rejects(api('director-save', {payload: '{}'}), error => error.status === 500 && /server failure/.test(error.message));
});

test('registration API preserves status when a server error has a non-JSON response', async () => {
  const api = apiHarness(async () => ({status: 502, ok: false, json: async () => {throw Error('HTML error page');}}));
  await assert.rejects(api('director-save', {payload: '{}'}), error => error.status === 502);
});

test('registration API marks transport failures separately from HTTP failures', async () => {
  const api = apiHarness(async () => {throw Error('network unreachable');});
  await assert.rejects(api('director-save', {payload: '{}'}), error => error.status === 0);
});
