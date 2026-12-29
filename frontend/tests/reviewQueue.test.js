import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeReviewDecision, stateLabel, REVIEW_DATASETS, reviewListPath } from '../src/lib/reviewQueue.js'
const item={original_claims:[{text:'Original answer',citation_id:'E1',quote:'Source excerpt'}],original_citations:[{id:'E1',excerpt:'Source excerpt. Compare the evidence.'}]}
test('approval and rejection only transmit the choice and reason',()=>{
  assert.deepEqual(makeReviewDecision('approved',' checked ',[],item),{decision:'approved',rationale:'checked'})
  assert.deepEqual(makeReviewDecision('rejected','Incomplete',[],item),{decision:'rejected',rationale:'Incomplete'})
})
test('reject missing choice or rationale',()=>{
  assert.throws(()=>makeReviewDecision('','ok',[],item),/Select/)
  assert.throws(()=>makeReviewDecision('approved',' ',[],item),/rationale/)
})
test('edited claim uses exact frozen quotation and known source',()=>{
  assert.deepEqual(makeReviewDecision('edited','corrected',[{text:'Compare evidence',citation_id:'E1',quote:'Compare the evidence.'}],item),
    {decision:'edited',rationale:'corrected',editedClaims:[{text:'Compare evidence',citation_id:'E1',quote:'Compare the evidence.'}]})
  for(const claim of [{text:'invented',citation_id:'E1',quote:'Not in source'},{text:'wrong ID',citation_id:'E2',quote:'Source excerpt'}]){
    assert.throws(()=>makeReviewDecision('edited','reason',[claim],item),/exactly occurs/)
  }
})
test('reject unchanged edit or invalid number of claims',()=>{
  assert.throws(()=>makeReviewDecision('edited','reason',item.original_claims,item),/actual correction/)
  assert.throws(()=>makeReviewDecision('edited','reason',[],item),/one to three/)
})
test('state labels are explicit',()=>{
  assert.equal(stateLabel('pending'),'Pending')
  assert.equal(stateLabel('rejected'),'Rejected')
  assert.equal(stateLabel('invented'),'Unknown')
})

test('dataset selection sends exact frozen hashes and the status together',()=>{
  for(const [key,file] of [['historical','rag-v1.json'],['technical','rag-technical-v2.json']]){
    const report=JSON.parse(readFileSync(new URL('../../evaluation/reports/'+file,import.meta.url),'utf8'))
    const query=new URL('http://local'+reviewListPath('pending',key)).searchParams
    assert.equal(query.get('dataset'),report.dataset_sha256)
    assert.equal(query.get('status'),'pending')
    assert.equal(REVIEW_DATASETS[key].hash,report.dataset_sha256)
  }
  assert.throws(()=>reviewListPath('pending','unknown'),/Invalid review filter/)
  assert.throws(()=>reviewListPath('pending','toString'),/Invalid review filter/)
  assert.throws(()=>reviewListPath('bad','technical'),/Invalid review filter/)
})
