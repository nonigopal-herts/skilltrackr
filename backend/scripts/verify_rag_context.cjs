/** Accept real database evidence JSON on stdin, not generated model output. */
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { prepareRagContext, validateRagOutput, RAG_POLICY } = require('../src/services/ragGrounding.ts');

const expected = process.argv[2];
const question = process.argv[3];
assert.ok(['ready','abstain'].includes(expected));
const rows = JSON.parse(fs.readFileSync(0,'utf8'));
const context = prepareRagContext({question}, rows);
if (expected === 'ready') {
  assert.equal(context.status,'ready');
  assert.ok(context.evidence.some(e=>e.module_code==='ST106'));
  assert.ok(context.evidence.length <= RAG_POLICY.maxPassages);
  assert.ok(context.messages[1].content.length <= RAG_POLICY.maxContextChars);
  console.log('Real context: PASS (' + context.evidence.length + ' selected of ' + rows.length + ' candidates)');
  for(const e of context.evidence) console.log(e.id, e.module_code, 'revision='+e.document_revision,
    'semantic='+e.semantic_score?.toFixed(4), 'keyword='+e.keyword_score?.toFixed(4));
  // Deterministic, synthetic draft to exercise source identity and exact quote;
  // no generative LLM is invoked by this checkpoint.
  const source = context.evidence.find(e=>e.module_code==='ST106');
  const quote = source.excerpt.trim().replace(/\s+/gu,' ').slice(0,140);
  const answer = validateRagOutput(JSON.stringify({status:'answered',claims:[
    {text:quote, evidence_id:source.id, quote}
  ]}),context);
  assert.equal(answer.citations[0].chunk_id, source.chunk_id);
  assert.equal(answer.citations[0].document_sha256, source.document_sha256);
  assert.throws(()=>validateRagOutput(JSON.stringify({status:'answered',claims:[
    {text:quote,evidence_id:'E999',quote}
  ]}),context),{code:'INVALID_MODEL_OUTPUT'});
  console.log('Real source identity and fabricated citation rejection: PASS (synthetic draft)');
} else {
  if(context.status !== 'insufficient_evidence') {
    console.error('Out-of-domain sample unexpectedly selected evidence:', context.evidence.map(e=>({
      module:e.module_code, semantic:e.semantic_score, keyword:e.keyword_score
    })));
  }
  assert.equal(context.status,'insufficient_evidence');
  console.log('Out-of-domain sample abstention: PASS (heuristic, not calibration)');
}
