import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askRag, describeAbstention, validateQuestion, validateRagResponse } from '../src/lib/ragAssistant.js';

const moduleId = '11111111-1111-1111-1111-111111111111';
const otherModule = '22222222-2222-2222-2222-222222222222';
const requestId = '33333333-3333-3333-3333-333333333333';
const quote = 'Inspect cited passages before accepting a generated answer.';
const source = {
  id: 'E1', module_id: moduleId, module_code: 'ST106', module_title: 'Grounded AI',
  source_system: 'synthetic', document_id: '44444444-4444-4444-4444-444444444444',
  chunk_id: '55555555-5555-5555-5555-555555555555', document_title: 'Learning guide',
  document_revision: 1, chunk_index: 0, source_key: 'guide', document_sha256: 'a'.repeat(64),
  excerpt: quote
};
const diagnostics = {
  candidate_count: 1, selected_count: 1, retrieval_ms: 20, model_called: true,
  model: 'skilltrackr-qwen25-1.5b-q4km', generation_ms: 100, total_ms: 121,
  usage: { prompt_tokens: 90, completion_tokens: 10, total_tokens: 100 }
};
function answer() {
  return {
    request_id: requestId, status: 'answered', human_review_required: true,
    validation: 'citation_identity_and_quote_only',
    claims: [{ text: 'Inspect passages.', citation_id: 'E1', quote }],
    citations: [{ ...source }], diagnostics: { ...diagnostics }
  };
}
function abstained(reason = 'no_relevant_context') {
  return {
    request_id: requestId, status: 'insufficient_evidence', reason, claims: [], citations: [],
    diagnostics: { ...diagnostics, selected_count: 0, model_called: false,
      model: null, generation_ms: null, total_ms: 25, usage: null }
  };
}
const fetchResponse = (data, status = 200) => ({
  ok: status >= 200 && status < 300, status, json: async () => data
});

test('input normalization, Unicode bounds and optional module scope', () => {
  assert.deepEqual(validateQuestion('  What is RAG?  ', moduleId), { question: 'What is RAG?', moduleId });
  assert.equal(validateQuestion('🌱'.repeat(300)).question.length, 600);
  for (const invalid of ['', '   ', 'x'.repeat(301), 'bad\x00value']) {
    assert.throws(() => validateQuestion(invalid), { code: 'INVALID_RAG_REQUEST' });
  }
  assert.throws(() => validateQuestion('Question', 'invalid'), { code: 'INVALID_MODULE_ID' });
});

test('same-origin POST, selected scope, abort signal and valid response', async () => {
  const signal = new AbortController().signal;
  const result = await askRag('/api/', ' Question ', moduleId, signal, async (url, options) => {
    assert.equal(url, '/api/rag/ask');
    assert.equal(options.method, 'POST');
    assert.equal(options.signal, signal);
    assert.equal(options.cache, 'no-store');
    assert.deepEqual(JSON.parse(options.body), { question: 'Question', moduleId });
    return fetchResponse(answer());
  });
  assert.equal(result.claims[0].citation_id, result.citations[0].id);
});

test('reject inconsistent citation, wrong scope, invented quote and missing review flag', () => {
  const samples = [
    { ...answer(), human_review_required: false },
    { ...answer(), citations: [] },
    { ...answer(), claims: [{ text: 'Claim', citation_id: 'E2', quote }] },
    { ...answer(), claims: [{ text: 'Claim', citation_id: 'E1', quote: 'A fabricated quotation not in the source.' }] },
    { ...answer(), diagnostics: { ...diagnostics, selected_count: 5 } }
  ];
  for (const sample of samples) assert.throws(() => validateRagResponse(sample), { code: 'INVALID_RESPONSE' });
  assert.throws(() => validateRagResponse(answer(), otherModule), { code: 'INVALID_RESPONSE' });
});

test('abstention before model and by model; never display claims on abstention', () => {
  assert.equal(validateRagResponse(abstained()).status, 'insufficient_evidence');
  const modelAbstained = { ...abstained('model_abstained'), diagnostics: { ...diagnostics } };
  assert.equal(validateRagResponse(modelAbstained).reason, 'model_abstained');
  assert.throws(() => validateRagResponse({ ...abstained(), claims: answer().claims }), { code: 'INVALID_RESPONSE' });
  assert.throws(() => validateRagResponse(abstained('constructor')), { code: 'INVALID_RESPONSE' });
  assert.match(describeAbstention('no_relevant_context'), /relevance threshold/);
});

test('explicit busy, model-offline, invalid model output and opaque server errors', async () => {
  for (const [status, code, expected] of [
    [429, 'RAG_BUSY', /busy/], [503, 'LOCAL_MODEL_UNAVAILABLE', /offline/],
    [502, 'INVALID_MODEL_OUTPUT', /validation/], [500, 'RAG_FAILED', /could not complete/]
  ]) {
    await assert.rejects(askRag('/api', 'Question', null, undefined, async () =>
      fetchResponse({ error: { code, message: 'private internal stack' } }, status)),
      e => e.status === status && e.code === code && expected.test(e.message) && !e.message.includes('private'));
  }
});

test('network, malformed success JSON and abort handling', async () => {
  await assert.rejects(askRag('/api', 'Question', null, undefined, async () => { throw new Error('network'); }), { code: 'NETWORK_ERROR' });
  await assert.rejects(askRag('/api', 'Question', null, undefined, async () => ({
    ok: true, status: 200, json: async () => { throw new Error('invalid json'); }
  })), { code: 'INVALID_RESPONSE' });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(askRag('/api', 'Question', null, controller.signal, async () => { throw controller.signal.reason; }), { name: 'AbortError' });
});

test('explicit safety rejection messages never expose raw server payloads', async () => {
  for (const code of ['UNSAFE_RAG_REQUEST','UNSAFE_EVIDENCE']) {
    await assert.rejects(
      askRag('/api','Question',null,undefined,async()=>fetchResponse({
        error:{code,message:'UNTRUSTED_DEBUG_DETAIL'}
      },422)),
      error=>error.code===code && error.status===422 &&
        /safety guard/.test(error.message) && !error.message.includes('UNTRUSTED_DEBUG_DETAIL')
    );
  }
});
