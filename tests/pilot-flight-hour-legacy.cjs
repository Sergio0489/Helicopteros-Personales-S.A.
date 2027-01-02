'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateFlightHourLimits } = require('../functions/pilot-flight-access');

function baseWithLegacyHistory() {
  return {
    fleet: {
      HP_1815: {
        bitacora_tac: [
          { fecha: '30/12/2026', hv: '901.40', anterior: '10541.00', actual: '11442.40' },
        ],
        bitacora_horas: [
          { fecha: '30/12/2026', hv: '901.40', acum: '11442.40' },
        ],
      },
    },
    school: { registry: { entries: [] } },
  };
}

function appendOneHourFlight(root) {
  const after = structuredClone(root);
  const id = 'synthetic-flight-10560';
  after.school.registry.entries.push({
    id,
    aircraft: 'HP-1815',
    bookStatus: 'flown',
    hours100: 100,
    aircraftHours100: 100,
    tacPrevious100: 1056060,
    tacCurrent100: 1056160,
  });
  after.fleet.HP_1815.bitacora_tac.push({
    id: 'registro-' + id,
    registryId: id,
    hv: '1.00',
    anterior: '10560.60',
    actual: '10561.60',
  });
  after.fleet.HP_1815.bitacora_horas.push({
    registryId: id,
    hv: '1.00',
    acum: '10561.60',
  });
  return after;
}

test('un vuelo de 1.00 h no se bloquea por filas históricas sin ID de 901.40 h', () => {
  const before = baseWithLegacyHistory();
  const after = appendOneHourFlight(before);
  assert.doesNotThrow(() => validateFlightHourLimits(before, after));
});

test('el tope de 10.0 h sigue aplicándose a una fila TAC nueva sin identificador', () => {
  const before = baseWithLegacyHistory();
  const after = appendOneHourFlight(before);
  after.fleet.HP_1815.bitacora_horas.push({ fecha: '01/01/2027', hv: '10.01', acum: '10571.61' });
  assert.throws(() => validateFlightHourLimits(before, after), /10\.0 horas/i);
});

test('una edición de una fila histórica sin ID sigue validándose', () => {
  const before = baseWithLegacyHistory();
  const after = structuredClone(before);
  after.fleet.HP_1815.bitacora_horas[0].hv = '901.41';
  assert.throws(() => validateFlightHourLimits(before, after), /10\.0 horas/i);
});

test('el guardado de un piloto valida la bitácora nueva vinculada y omite históricos no vinculados', () => {
  const before = baseWithLegacyHistory();
  const after = appendOneHourFlight(before);
  after.fleet.HP_1815.bitacora_horas[0].hv = '901.41';
  after.fleet.HP_1815.bitacora_tac[0].hv = '901.41';
  assert.throws(() => validateFlightHourLimits(before, after), /10\.0 horas/i);
  assert.doesNotThrow(() => validateFlightHourLimits(before, after, { pilotSave: true }));

  const invalidEntry = appendOneHourFlight(before);
  invalidEntry.school.registry.entries.at(-1).hours100 = 1001;
  assert.throws(() => validateFlightHourLimits(before, invalidEntry, { pilotSave: true }), /10\.0 horas/i);

  const invalidLinkedHistory = appendOneHourFlight(before);
  invalidLinkedHistory.fleet.HP_1815.bitacora_horas.at(-1).hv = '10.01';
  assert.throws(() => validateFlightHourLimits(before, invalidLinkedHistory, { pilotSave: true }), /10\.0 horas/i);
});

test('un vuelo de 1.00 h no se bloquea si la sincronización mueve la fila histórica sin ID', () => {
  const before = baseWithLegacyHistory();
  const after = appendOneHourFlight(before);
  after.fleet.HP_1815.bitacora_tac.reverse();
  after.fleet.HP_1815.bitacora_horas.reverse();
  assert.doesNotThrow(() => validateFlightHourLimits(before, after));
});
