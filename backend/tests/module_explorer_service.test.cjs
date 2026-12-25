const {test} = require('node:test');
const assert = require('node:assert/strict');
const {searchModules, listModules, moduleDetail, validateSearch, validateEmbedding} =
  require('../src/services/moduleExplorer.ts');

const vector = [1, ...Array(383).fill(0)];

test('keyword never invokes model and binds query', async () => {
  const q = "x'; DROP TABLE learning_modules; --";
  const result = await searchModules({query:q, mode:'keyword', limit:3}, async(sql, params) => {
    assert.match(sql, /search_module_keywords\(\$1, \$2\)/);
    assert.ok(!sql.includes(q));
    assert.deepEqual(params, [q,3]);
    return {rows:[{module_id:'one', keyword_score:0.3}]};
  }, async () => { throw Error('unexpected model call'); });
  assert.equal(result.count, 1);
  assert.equal(result.items[0].semantic_score, null);
});

test('semantic and hybrid use parameters and normalise ranks', async () => {
  for (const mode of ['semantic','hybrid']) {
    const result = await searchModules({query:' database ',mode,limit:5}, async(sql, params) => {
      assert.match(sql, new RegExp('search_module_' + mode));
      assert.deepEqual(params, mode === 'semantic' ? [JSON.stringify(vector),5] : ['database',JSON.stringify(vector),5]);
      return {rows:[{semantic_rank:'2',semantic_score:0.5}]};
    }, async q => {assert.equal(q,'database'); return vector;});
    assert.equal(result.items[0].semantic_rank,2);
    assert.equal(result.items[0].keyword_rank,null);
  }
});

test('invalid requests do not call dependencies', async () => {
  for (const body of [null, [], {}, {query:' '},{query:'x'.repeat(301)},{query:'x\x00'},
    {query:'x',mode:'other'}, {query:'x',limit:'5'}, {query:'x',limit:51}]) {
    await assert.rejects(searchModules(body, async()=>assert.fail(), async()=>assert.fail()), {status:400});
  }
  assert.equal(validateSearch({query:'x'}).mode,'hybrid');
});

test('invalid model output does not call database', async () => {
  for (const v of [[], Array(384).fill(0), [NaN,...Array(383).fill(0)]]) {
    assert.throws(()=>validateEmbedding(v), {status:503});
    await assert.rejects(searchModules({query:'x'},async()=>assert.fail(),async()=>v),{status:503});
  }
});

test('browse and details restrict catalogue scope', async () => {
  const id='00000000-0000-0000-0000-000000000001';
  const db=async(sql,params)=>{
    assert.match(sql,/m.is_published/);
    assert.match(sql,/canvas_mock/);
    if (params[0]===id) assert.match(sql,/d.is_current/);
    return {rows:[{module_id:id}]};
  };
  assert.equal((await listModules(db,'5')).count,1);
  assert.equal((await moduleDetail(db,id)).module_id,id);
  await assert.rejects(listModules(db,'1x'),{status:400});
  await assert.rejects(moduleDetail(db,'bad'),{status:400});
  await assert.rejects(moduleDetail(async()=>({rows:[]}),id),{status:404});
});
