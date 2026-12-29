const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
require('ts-node/register/transpile-only');
const { validateCatalogue } = require('../src/verifiedCatalogue.ts');
const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../seeds/courses_verified_v1.json'), 'utf8'));

test('150 distinct resources, seven provider counts, honest nullable metadata', () => {
  const rows = validateCatalogue(source);
  assert.equal(rows.length, 150);
  assert.equal(new Set(rows.map(r=>r.url)).size, 150);
  assert.equal(new Set(rows.map(r=>r.provider)).size, 7);
  assert(rows.some(r=>r.price===null && r.duration_hours===null));
  assert(rows.some(r=>r.price==='paid'));
  assert(rows.some(r=>r.price==='free' && r.duration_hours>0 && r.skills.includes('React')));
});
test('reject malformed versions, counts, duplicate links, unknown domains and invented values', () => {
  for (const mutate of [
    m=>m.version='unknown',
    m=>m.entries.pop(),
    m=>m.entries[1].url=m.entries[0].url,
    m=>m.entries[0].url='https://untrusted.invalid',
    m=>m.entries[0].price='invented',
    m=>m.entries[0].duration_hours=0,
    m=>m.entries[0].source_url='http://untrusted.invalid',
    m=>m.entries[0].rating=9,
  ]) {
    const manifest=structuredClone(source);
    mutate(manifest);
    assert.throws(()=>validateCatalogue(manifest));
  }
});
