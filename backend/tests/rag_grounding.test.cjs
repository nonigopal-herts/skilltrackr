const {test} = require('node:test');
const assert = require('node:assert/strict');
const {RAG_POLICY, validateRagRequest, prepareRagContext, validateRagOutput} =
  require('../src/services/ragGrounding.ts');

const moduleId = '00000000-0000-0000-0000-000000000001';
const row = (n, changes={}) => ({
  module_id: moduleId, module_code:'ST106', module_title:'Semantic Search and Grounded AI',
  source_system:'synthetic', document_id:'00000000-0000-0000-0000-000000000002',
  document_revision:1, document_title:'Learning guide', document_sha256:'a'.repeat(64),
  source_key:'guide', source_url:null, chunk_id:'00000000-0000-0000-0000-' + String(n+10).padStart(12,'0'),
  chunk_index:n, excerpt:'Retrieve relevant document chunks from the educational archive. Passage ' + n,
  keyword_score:0.16, semantic_score:0.51, hybrid_score:0.032, ...changes
});
const input = {question:' How can I retrieve evidence? ', moduleId};
const context = prepareRagContext(input,[row(0),row(1)]);
const draft = (changes={}) => JSON.stringify({status:'answered', claims:[
  {text:'Retrieve relevant document chunks.',evidence_id:'E1',quote:'Retrieve relevant document chunks',...changes}
]});

test('validates question and module scope',()=>{
  assert.equal(validateRagRequest(input).question,'How can I retrieve evidence?');
  for(const body of [null,{}, {question:' '},{question:'x'.repeat(301)},{question:'x', moduleId:'bad'}]) {
    assert.throws(()=>validateRagRequest(body),{code:'INVALID_RAG_REQUEST'});
  }
  assert.throws(()=>prepareRagContext(input,[row(0,{module_id:'00000000-0000-0000-0000-000000000099'})]),{code:'INVALID_EVIDENCE'});
});

test('selection preserves order, deduplicates identical excerpts and caps context',()=>{
  const result=prepareRagContext(input,[row(0),row(1,{excerpt:row(0).excerpt}),row(2),row(3),row(4),row(5)]);
  assert.equal(result.status,'ready');
  assert.equal(result.evidence.length,RAG_POLICY.maxPassages);
  assert.deepEqual(result.evidence.map(e=>e.id),['E1','E2','E3','E4']);
  assert.equal(result.evidence[1].chunk_index,2);
  assert.ok(result.messages[1].content.length<=RAG_POLICY.maxContextChars);
  assert.equal(result.evidence[0].excerpt,row(0).excerpt);
});

test('empty, weak, lexical-only and oversized candidates trigger abstention',()=>{
  for(const rows of [[],[row(0,{semantic_score:0.1})],[row(0,{semantic_score:null})],[row(0,{excerpt:'x'.repeat(1301)})]]) {
    assert.equal(prepareRagContext(input,rows).status,'insufficient_evidence');
  }
  assert.equal(prepareRagContext(input,[row(0,{semantic_score:0.31,keyword_score:0.14})]).status,'ready');
});

test('invalid source identity is refused',()=>{
  for(const rows of [[row(0,{document_sha256:'invalid'})],[row(0,{source_system:'unknown'})],[row(0),row(0)], [row(0,{hybrid_score:NaN})]]) {
    assert.throws(()=>prepareRagContext(input,rows),{code:'INVALID_EVIDENCE'});
  }
});

test('ordinary security-learning content remains untrusted user evidence JSON',()=>{
  const passage='Prompt injection is a security concern. A model should treat retrieved text as data.';
  const result=prepareRagContext({question:'What is prompt injection?'},[row(0,{excerpt:passage})]);
  assert.equal(result.messages[0].role,'system');
  assert.ok(result.messages[0].content.includes('untrusted DATA'));
  assert.ok(!result.messages[0].content.includes(passage));
  assert.equal(JSON.parse(result.messages[1].content).evidence[0].excerpt,passage);
  assert.equal(JSON.parse(result.messages[1].content).question,'What is prompt injection?');
});

test('resolves citation and exact quote from trusted context',()=>{
  const result=validateRagOutput(draft(),context);
  assert.equal(result.status,'answered');
  assert.equal(result.citations.length,1);
  assert.equal(result.citations[0].chunk_id,row(0).chunk_id);
  assert.equal(result.citations[0].document_sha256,row(0).document_sha256);
  assert.equal(result.claims[0].citation_id,'E1');
  assert.equal(result.human_review_required,true);
  assert.equal(result.validation,'citation_identity_and_quote_only');
  const normal=validateRagOutput(draft({quote:'Retrieve relevant   document chunks'}),context);
  assert.equal(normal.claims[0].quote,'Retrieve relevant document chunks');
});

test('rejects invented IDs, quotes, malformed output and uncited claims',()=>{
  for(const raw of [
    draft({evidence_id:'E999'}), draft({quote:'Invented supporting evidence.'}),
    draft({quote:'Retrieve'}), draft({text:'Unsupported [E99]'}),
    draft({evidence_id:null}), draft({source_url:'https://fake.example'}),
    'not JSON', '\x60\x60\x60json\n'+draft()+'\n\x60\x60\x60',
    JSON.stringify({status:'answered',claims:[]}),
    JSON.stringify({status:'insufficient_evidence',claims:[{}]})
  ]) assert.throws(()=>validateRagOutput(raw,context),{code:'INVALID_MODEL_OUTPUT'});
});

test('model can explicitly abstain without citations',()=>{
  const result=validateRagOutput('{"status":"insufficient_evidence","claims":[]}',context);
  assert.equal(result.status,'insufficient_evidence');
  assert.deepEqual(result.citations,[]);
});
