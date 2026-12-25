const {test} = require('node:test');
const assert = require('node:assert/strict');
const {LOCAL_LLM, quoteChoices, buildResponseSchema, requestLocalDraft} =
  require('../src/services/localRagModel.ts');
const {prepareRagContext, validateRagOutput} = require('../src/services/ragGrounding.ts');
const row = {
  module_id:'00000000-0000-0000-0000-000000000001', module_code:'ST106', module_title:'Semantic Search',
  source_system:'synthetic', document_id:'00000000-0000-0000-0000-000000000002', document_revision:1,
  document_title:'Overview', document_sha256:'a'.repeat(64), source_key:'overview', source_url:null,
  chunk_id:'00000000-0000-0000-0000-000000000003', chunk_index:0,
  excerpt:'Retrieve relevant document chunks. Use source evidence to ground answers.',
  keyword_score:0.16, semantic_score:0.51, hybrid_score:0.032
};
const context=prepareRagContext({question:'How do I retrieve evidence?'},[row]);
const raw=JSON.stringify({status:'answered',claims:[{text:'Retrieve relevant document chunks.',evidence_id:'E1',quote:'Retrieve relevant document chunks.'}]});
const good = {model:LOCAL_LLM.alias,choices:[{finish_reason:'stop',message:{content:raw}}],usage:{prompt_tokens:100,completion_tokens:40,total_tokens:140}};
const mock = data => async()=>({ok:true,json:async()=>data});

test('quote options are actual source substrings and bounded',()=>{
  const text='A long passage '+('source material '.repeat(40))+'ends. A second useful sentence.';
  const quotes=quoteChoices(text);
  assert.ok(quotes.length>0 && quotes.length<=3);
  assert.ok(quotes.every(q=>q.length>=12 && q.length<=320 && text.includes(q)));
});

test('schema pairs known citation with actual quote options',()=>{
  const schema=buildResponseSchema(context);
  const alternative=schema.properties.claims.items.oneOf[0];
  assert.deepEqual(alternative.properties.evidence_id.enum,['E1']);
  assert.ok(alternative.properties.quote.enum.includes('Retrieve relevant document chunks.'));
  assert.ok(!alternative.properties.quote.enum.includes('Invented quote'));
});

test('requests local structured inference with bounded options',async()=>{
  const response=await requestLocalDraft(context,async(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:8010/v1/chat/completions');
    const body=JSON.parse(opts.body);
    assert.equal(body.model,LOCAL_LLM.alias);
    assert.equal(body.stream,false);
    assert.equal(body.temperature,0);
    assert.equal(body.max_tokens,400);
    assert.equal(body.response_format.type,'json_schema');
    assert.equal(body.messages[0].role,'system');
    assert.equal(body.messages[1].role,'user');
    assert.equal(opts.redirect,'error');
    return {ok:true,json:async()=>good};
  });
  assert.equal(validateRagOutput(response.raw,context).status,'answered');
  assert.equal(response.usage.total_tokens,140);
  assert.ok(response.elapsed_ms>=0);
});

test('wrong model, truncated output and tool calls fail closed',async()=>{
  for (const value of [null,{...good,model:'other'}, {...good,choices:[{finish_reason:'length',message:{content:raw}}]},
    {...good,choices:[{finish_reason:'stop',message:{content:raw,tool_calls:[{}]}}]},
    {...good,choices:[{finish_reason:'stop',message:{content:''}}]}]) {
    await assert.rejects(requestLocalDraft(context,mock(value)),{code:'INVALID_MODEL_RESPONSE'});
  }
});

test('network and timeout are distinct labelled errors',async()=>{
  await assert.rejects(requestLocalDraft(context,async()=>{throw Error('offline')}),{code:'LOCAL_MODEL_UNAVAILABLE',status:503});
  await assert.rejects(requestLocalDraft(context,async()=>{throw new DOMException('timeout','TimeoutError')}),{code:'LOCAL_MODEL_TIMEOUT',status:504});
});

test('citation validator still refuses an invented quotation from model',async()=>{
  const output={...good,choices:[{finish_reason:'stop',message:{content:JSON.stringify({
    status:'answered',claims:[{text:'Invented claim',evidence_id:'E1',quote:'Invented supporting quotation'}]
  })}}]};
  const result=await requestLocalDraft(context,mock(output));
  assert.throws(()=>validateRagOutput(result.raw,context),{code:'INVALID_MODEL_OUTPUT'});
});
