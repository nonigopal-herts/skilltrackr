/** Actual retrieved evidence + local CPU generative model + output validator. */
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {prepareRagContext, validateRagOutput} = require('../src/services/ragGrounding.ts');
const {requestLocalDraft} = require('../src/services/localRagModel.ts');

(async()=>{
  const expected = process.argv[2];
  const question = process.argv[3];
  assert.ok(['answered','abstain'].includes(expected));
  const rows = JSON.parse(fs.readFileSync(0,'utf8'));
  const context = prepareRagContext({question},rows);
  if(expected==='abstain') {
    assert.equal(context.status,'insufficient_evidence');
    console.log('Out-of-domain abstention before generation: PASS (model not called)');
    return;
  }
  assert.equal(context.status,'ready');
  assert.ok(context.evidence.some(e=>e.module_code==='ST106'));
  const output = await requestLocalDraft(context);
  console.log('Local model:',output.model,'duration_ms='+output.elapsed_ms,'usage='+JSON.stringify(output.usage));
  let answer;
  try {
    answer=validateRagOutput(output.raw,context);
  } catch(error){
    // This is a synthetic-data smoke test; print only a bounded draft for debugging.
    console.error('Draft refused:', error.code);
    console.error('Local model draft (unreleased):', output.raw.slice(0,1500));
    throw error;
  }
  assert.equal(answer.status,'answered','Model abstained on the in-domain sample; no answer was invented');
  assert.ok(answer.claims.length>=1 && answer.citations.length>=1);
  assert.ok(answer.citations.some(e=>e.module_code==='ST106'),'Expected ST106 citation in answer');
  assert.ok(answer.human_review_required);
  for(const claim of answer.claims) console.log(claim.citation_id+': '+claim.text);
  for(const source of answer.citations) console.log('Source',source.id,source.module_code,source.document_title,'revision='+source.document_revision);
  console.log('Actual local generation and citation validation: PASS (human review required)');
})().catch(error=>{console.error(error.code || error.name, error.message);process.exitCode=1});
