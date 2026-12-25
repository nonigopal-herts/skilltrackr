import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchCatalogue, fetchSearch, fetchDetail, filterRankedItems, validateSearch,
  formatDuration, formatScore, safeSourceUrl, sourceLabel
} from '../src/lib/moduleExplorer.js';

const item = { module_id: 'abc', title: 'Example', difficulty: 'beginner' };
const ok = data => ({ ok: true, status: 200, json: async () => data });

test('catalogue calls same-origin API with cancellation', async () => {
  const signal = new AbortController().signal;
  const data = await fetchCatalogue('/api/', signal, async (url, options) => {
    assert.equal(url, '/api/modules?limit=50');
    assert.equal(options.signal, signal);
    return ok({ count: 1, items: [item] });
  });
  assert.equal(data.count, 1);
});

test('all search modes use POST with validated body', async () => {
  for (const mode of ['keyword', 'semantic', 'hybrid']) {
    const result = await fetchSearch('/api', " semantic search ", mode, 5, undefined, async (url, options) => {
      assert.equal(url, '/api/modules/search');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { query: 'semantic search', mode, limit: 5 });
      return ok({ mode, count: 1, items: [item] });
    });
    assert.equal(result.mode, mode);
  }
});

test('invalid searches are rejected before network calls', async () => {
  for (const values of [[' ', 'keyword', 5], ['x'.repeat(301), 'hybrid', 5], ['x', 'other', 5], ['x','hybrid',51]]) {
    assert.throws(() => validateSearch(...values), { code: 'INVALID_SEARCH' });
    await assert.rejects(fetchSearch('/api', ...values, undefined, async () => assert.fail()), { status: 400 });
  }
});

test('model unavailable remains explicit; mode mismatch is rejected', async () => {
  const response = { ok: false, status: 503, json: async () => ({ code: 'EMBEDDING_UNAVAILABLE', error: 'Try keyword search.' }) };
  await assert.rejects(fetchSearch('/api', 'x', 'hybrid', 5, undefined, async () => response),
    { code: 'EMBEDDING_UNAVAILABLE', status: 503 });
  await assert.rejects(fetchSearch('/api', 'x', 'hybrid', 5, undefined, async () => ok({ mode: 'keyword', count: 0, items: [] })),
    { code: 'INVALID_RESPONSE' });
});

test('detail identity and documents validated', async () => {
  const detail = await fetchDetail('/api', 'abc', undefined, async (url) => {
    assert.equal(url, '/api/modules/abc');
    return ok({ ...item, documents: [] });
  });
  assert.equal(detail.module_id, 'abc');
  await assert.rejects(fetchDetail('/api', 'abc', undefined, async () => ok({ module_id: 'other', documents: [] })),
    { code: 'INVALID_RESPONSE' });
});

test('difficulty filter preserves source ranking', () => {
  const items = [item, { ...item, module_id: 'def', difficulty: 'advanced' }, { ...item, module_id: 'ghi' }];
  assert.deepEqual(filterRankedItems(items, 'beginner').map(x => x.rank), [1, 3]);
  assert.equal(filterRankedItems(items, 'all').length, 3);
  assert.equal(filterRankedItems(items, 'intermediate').length, 0);
});

test('formatting does not imply probability; invalid links rejected', () => {
  assert.equal(formatScore(0.032522, 6), '0.032522');
  assert.equal(formatScore(null), 'Not matched');
  assert.equal(formatScore(0), '0.0000');
  assert.equal(formatDuration(95), '1h 35m');
  assert.equal(formatDuration(null), 'Duration not specified');
  assert.equal(sourceLabel('canvas_mock'), 'Mock Canvas');
  for (const value of ['javascript:alert(1)', 'data:text/html,hi', '//example.com', 'https://user:pw@example.com', null]) assert.equal(safeSourceUrl(value), null);
  assert.equal(safeSourceUrl('https://example.org/docs'), 'https://example.org/docs');
});

test('aborted request stays aborted, network failure is readable', async () => {
  await assert.rejects(fetchCatalogue('/api', undefined, async () => { throw new DOMException('Cancelled', 'AbortError'); }), { name: 'AbortError' });
  await assert.rejects(fetchCatalogue('/api', undefined, async () => { throw new TypeError('Network failed'); }), { code: 'NETWORK_ERROR' });
});
