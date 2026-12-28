const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseStageSearch,createCanvasStage}=require('../src/services/canvasStage');
test('default and bounded search filters',()=>{
  assert.deepEqual(parseStageSearch(undefined,undefined),{query:'',status:'present'});
  assert.deepEqual(parseStageSearch(' learning ','all'),{query:'learning',status:'all'});
  for(const [q,s] of [['x'.repeat(151),'all'],[['duplicate'],'present'],['\x00','present'],['','published']]) {
    assert.throws(()=>parseStageSearch(q,s),{status:400});
  }
});
test('search uses bound query and unpublished scope',async()=>{
  const calls=[];
  const service=createCanvasStage(async(sql,args)=>{calls.push([sql,args]);return {rows:[]};});
  await service.list("x' OR '1'='1",'retired');
  assert.deepEqual(calls[0][1],["x' OR '1'='1",'retired']);
  assert.ok(!calls[0][0].includes("x' OR"));
  assert.match(calls[0][0],/NOT s\.is_published/);
  assert.match(calls[0][0],/module_documents/);
});
test('detail validates identifier, scopes lookup and returns missing status',async()=>{
  const calls=[];
  const service=createCanvasStage(async(sql,args)=>{calls.push([sql,args]);return {rows:[]};});
  await assert.rejects(service.detail('bad'),{status:400});
  assert.equal(calls.length,0);
  await assert.rejects(service.detail('12345678-1234-1234-1234-123456789012'),{status:404});
  assert.match(calls[0][0],/NOT s\.is_published/);
});
test('overview uses staging inventory and bounded real run records',async()=>{
  const calls=[];
  const service=createCanvasStage(async(sql)=>{calls.push(sql);return {rows:[{test:true}]};});
  const data=await service.overview();
  assert.equal(data.source_system,'canvas_mock');
  assert.equal(data.publication_policy,'unpublished_staging');
  assert.match(calls[0],/canvas_mock_stage/);
  assert.match(calls[1],/canvas_mock_sync_runs.*LIMIT 20/s);
});
