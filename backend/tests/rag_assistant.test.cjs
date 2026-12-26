const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRagAssistant } = require('../src/services/ragAssistant.ts');
const { LOCAL_LLM, LocalModelError } = require('../src/services/localRagModel.ts');

const moduleId = '11111111-1111-1111-1111-111111111111';
const excerpt = 'Learners should inspect cited passages before accepting a generated answer.';
const row = {
  module_id: moduleId, module_code: 'ST106', module_title: 'Grounded AI', source_system: 'synthetic',
  document_id: '22222222-2222-2222-2222-222222222222', document_revision: 1,
  document_title: 'Learning guide', document_sha256: 'a'.repeat(64),
  source_key: 'guide', source_url: null,
  chunk_id: '33333333-3333-3333-3333-333333333333', chunk_index: 0,
  excerpt, keyword_score: 0.5, semantic_score: 0.7, hybrid_score: 0.03
};
const vector = [1, ...Array(383).fill(0)];
const question = 'How can I check evidence?';
const raw = JSON.stringify({ status: 'answered', claims: [{ text: 'Inspect the cited passages.', evidence_id: 'E1', quote: excerpt }] });
function draft(content = raw) {
  return { raw: content, model: LOCAL_LLM.alias, elapsed_ms: 42,
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, extra: 'not public' } };
}
function fixtures(overrides = {}) {
  return {
    db: async () => ({ rows: [row] }), embed: async () => vector,
    generate: async () => draft(), ...overrides
  };
}

test('bound query, module scope, source citation and whitelisted metrics', async () => {
  let called = 0;
  const ask = createRagAssistant(fixtures({
    db: async (sql, params) => {
      assert.match(sql, /search_module_evidence\(\$1, \$2::vector, \$3, \$4::uuid\)/);
      assert.ok(!sql.includes(question));
      assert.deepEqual(params, [question, JSON.stringify(vector), 6, moduleId]);
      return { rows: [row] };
    },
    generate: async context => { called++; assert.equal(context.evidence[0].id, 'E1'); return draft(); }
  }));
  const result = await ask({ question: '  ' + question + ' ', moduleId });
  assert.equal(called, 1);
  assert.match(result.request_id, /^[0-9a-f-]{36}$/);
  assert.equal(result.status, 'answered');
  assert.equal(result.human_review_required, true);
  assert.equal(result.validation, 'citation_identity_and_quote_only');
  assert.equal(result.claims[0].citation_id, result.citations[0].id);
  assert.equal(result.citations[0].document_id, row.document_id);
  assert.deepEqual(result.diagnostics.usage, { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 });
  assert.equal(result.diagnostics.model_called, true);
  assert.equal(result.diagnostics.generation_ms, 42);
  assert.equal(result.diagnostics.candidate_count, 1);
  assert.equal(result.diagnostics.selected_count, 1);
  assert.ok(result.diagnostics.total_ms >= result.diagnostics.retrieval_ms);
  assert.ok(!('raw' in result) && !('messages' in result));
});

test('invalid request or embedding fails before database and model calls', async () => {
  const ask = createRagAssistant(fixtures({
    embed: async () => [], db: async () => assert.fail('database called'),
    generate: async () => assert.fail('model called')
  }));
  await assert.rejects(ask({question:'',moduleId:'invalid'}), {status:400,code:'INVALID_RAG_REQUEST'});
  await assert.rejects(ask({question}), {status:503,code:'EMBEDDING_UNAVAILABLE'});
});

test('empty or irrelevant evidence abstains before generation', async () => {
  for (const [rows, reason] of [[[], 'no_candidates'], [[{...row, semantic_score:0.01, keyword_score:0.01}], 'no_relevant_context']]) {
    const ask = createRagAssistant(fixtures({db:async()=>({rows}),generate:async()=>assert.fail('model called')}));
    const result = await ask({question});
    assert.equal(result.status,'insufficient_evidence');
    assert.equal(result.reason,reason);
    assert.deepEqual(result.claims,[]);
    assert.deepEqual(result.citations,[]);
    assert.equal(result.diagnostics.model_called,false);
    assert.equal(result.diagnostics.model,null);
    assert.equal(result.diagnostics.usage,null);
  }
});

test('rejects cross-module evidence and invented quotes', async () => {
  const ask = createRagAssistant(fixtures({generate:async()=>assert.fail('model called')}));
  await assert.rejects(ask({question,moduleId:'44444444-4444-4444-4444-444444444444'}),{status:502,code:'INVALID_EVIDENCE'});
  const bad = createRagAssistant(fixtures({generate:async()=>draft(raw.replace(excerpt,'This quotation was simply invented by the model.'))}));
  await assert.rejects(bad({question}),{status:502,code:'INVALID_MODEL_OUTPUT'});
});

test('valid model abstention does not release claims or citations', async () => {
  const ask = createRagAssistant(fixtures({generate:async()=>draft('{"status":"insufficient_evidence","claims":[]}')}));
  const result = await ask({question});
  assert.equal(result.reason,'model_abstained');
  assert.equal(result.diagnostics.model_called,true);
  assert.deepEqual(result.claims,[]);
  assert.deepEqual(result.citations,[]);
});

test('single-flight guard rejects concurrent requests and resets after failure', async () => {
  let unblock;
  const gate = new Promise(resolve=>{unblock=resolve});
  let attempts=0;
  const ask = createRagAssistant(fixtures({generate:async()=>{
    if (++attempts===1) { await gate; throw new LocalModelError(503,'LOCAL_MODEL_UNAVAILABLE','Offline'); }
    return draft();
  }}));
  const result = ask({question});
  const rejection = assert.rejects(result,{status:503,code:'LOCAL_MODEL_UNAVAILABLE'});
  try { await assert.rejects(ask({question}),{status:429,code:'RAG_BUSY'}); }
  finally { unblock(); }
  await rejection;
  assert.equal((await ask({question})).status,'answered');
});
