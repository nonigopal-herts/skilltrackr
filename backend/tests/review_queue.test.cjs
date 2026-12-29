const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validateDecision, validReviewId, createReviewQueue} = require('../src/services/reviewQueue');
const id = '12345678-1234-1234-1234-123456789012';
test('accept approved, rejected and correctly shaped edits', () => {
  assert.deepEqual(validateDecision({decision:'approved',rationale:' checked '}), {decision:'approved',rationale:'checked',editedClaims:null});
  assert.equal(validateDecision({decision:'rejected',rationale:'Incomplete'}).decision,'rejected');
  assert.equal(validateDecision({decision:'edited',rationale:'Corrected',editedClaims:[{text:'Claim',citation_id:'E1',quote:'Source'}]}).editedClaims.length,1);
});
test('refuse caller identity, unsupported state, empty reason and invalid edits', () => {
  for (const body of [
    {decision:'approved',rationale:'ok',reviewer_id:id},
    {decision:'pending',rationale:'ok'}, {decision:'approved',rationale:' '},
    {decision:'rejected',rationale:'ok',editedClaims:[]},
    {decision:'edited',rationale:'ok',editedClaims:[]},
    {decision:'edited',rationale:'ok',editedClaims:[{text:'a',quote:'b',citation_id:'E5'}]},
    {decision:'edited',rationale:'ok',editedClaims:[{text:'a',quote:'b',citation_id:'E1',actor:id}]}
  ]) assert.throws(() => validateDecision(body), {status:400});
});
test('status, identifier and inputs are bound or rejected', async () => {
  assert.ok(validReviewId(id));
  assert.equal(validReviewId('invalid'),false);
  const calls = [];
  const service = createReviewQueue(async (sql, args) => {calls.push([sql,args]); return {rows:[]};});
  await assert.rejects(service.list("' OR 1=1"), {status:400});
  await assert.rejects(service.detail('bad'), {status:400});
  assert.equal(calls.length,0);
  await service.list('pending');
  assert.deepEqual(calls[0][1],['pending',null]);
  await service.decide(id,id,{decision:'approved',rationale:"It's supported"});
  assert.equal(calls[1][1][3],"It's supported");
  assert.ok(!calls[1][0].includes("It's supported"));
});
test('database conflicts, evidence constraints and missing item are mapped', async () => {
  for (const [code,status] of [['23505',409],['23514',422],['23503',404]]) {
    const service = createReviewQueue(async () => {throw Object.assign(new Error('DB detail'),{code});});
    await assert.rejects(service.decide(id,id,{decision:'approved',rationale:'ok'}), {status});
  }
});

test('dataset hash is a bound filter and malformed or repeated filters are refused', async () => {
  const calls = [];
  const service = createReviewQueue(async (sql, args) => {calls.push([sql,args]); return {rows:[]};});
  const digest = 'a'.repeat(64);
  for (const value of ["' OR 1=1", "", "A".repeat(64), [digest,digest], {hash:digest}]) {
    await assert.rejects(service.list('all',value), {status:400});
  }
  assert.equal(calls.length,0);
  await service.list('pending',digest);
  assert.deepEqual(calls[0][1],['pending',digest]);
  assert.ok(calls[0][0].includes('dataset_sha256=$2'));
  assert.ok(!calls[0][0].includes(digest));
});
