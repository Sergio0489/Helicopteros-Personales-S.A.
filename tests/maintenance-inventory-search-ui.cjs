'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const dashboard = fs.readFileSync(path.join(__dirname, '..', 'dashboard.js'), 'utf8');

test('opening the inventory dropdown clears the selected-label filter', () => {
  const match = dashboard.match(/toggle\?\.addEventListener\('click',\(\)=>\{([\s\S]*?)\n\s*\}\);/);
  assert.ok(match, 'inventory dropdown must have an explicit toggle handler');
  const clearFilter = match[1].indexOf("if(opening&&search)search.value='';");
  const refreshResults = match[1].indexOf('updateResults(opening)');
  assert.ok(clearFilter >= 0, 'opening the catalog must clear the previous text filter');
  assert.ok(refreshResults > clearFilter, 'catalog results must refresh after clearing the filter');
});

test('the inventory picker filters the full catalog and disables unavailable items', () => {
  assert.match(dashboard, /catalog\.filter\(item=>!query\|\|normalizeInventorySearch\(\[item\.code,item\.description\]\.join\(' '\)\)\.includes\(query\)\)/);
  assert.match(dashboard, /available<=0\?'Sin existencia'/);
  assert.match(dashboard, /const disabled=!!unavailableReason\|\|!issueEditable\|\|issued;/);
});
