/** Real local PostgreSQL and Express HTTP; all fixtures and decisions roll back. */
const assert = require('node:assert/strict');
const {randomUUID, randomBytes, createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {Pool} = require('pg');
const express = require('express');
const jwt = require('jsonwebtoken');
const {createReviewRouter} = require('../src/routes/reviewQueue');

(async () => {
  const pool = new Pool({connectionString:process.env.DATABASE_URL});
  const client = await pool.connect();
  let server;
  try {
    await client.query('BEGIN');
    // A savepoint per HTTP database operation allows testing a refused INSERT
    // without aborting the outer rollback-only fixture transaction.
    const db = async (sql, params) => {
      await client.query('SAVEPOINT review_request');
      try {
        const result = await client.query(sql,params);
        await client.query('RELEASE SAVEPOINT review_request');
        return result;
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT review_request');
        await client.query('RELEASE SAVEPOINT review_request');
        throw error;
      }
    };
    async function addUser() {
      const result = await client.query('INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id',
        ['review-fixture-'+randomUUID()+'@example.invalid','not-a-login']);
      return result.rows[0].id;
    }
    const reviewer = await addUser(), ordinary = await addUser();
    await client.query('INSERT INTO rag_reviewers(user_id) VALUES($1)',[reviewer]);
    const saved = JSON.parse(readFileSync(path.join(__dirname,'../../evaluation/reports/rag-v1.json'),'utf8'));
    const answer = saved.cases.find(c => c.case_id==='RAG-001');
    const runId = randomUUID(), reportHash = createHash('sha256').update(runId).digest('hex');
    const ids = [];
    for (const caseId of ['RAG-901','RAG-902','RAG-903']) {
      const result = await client.query('INSERT INTO rag_review_items(source_run_id,source_case_id,source_report_sha256,dataset_sha256,question,reference_answer,rubric,original_claims,original_citations) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb) RETURNING id',
        [runId,caseId,reportHash,saved.dataset_sha256,answer.question,answer.reference_answer,answer.rubric,JSON.stringify(answer.claims),JSON.stringify(answer.citations)]);
      ids.push(result.rows[0].id);
    }
    const secret = randomBytes(48).toString('hex');
    const token = jwt.sign({id:reviewer,email:'fixture@example.invalid'},secret,{expiresIn:'1h'});
    const ordinaryToken = jwt.sign({id:ordinary},secret,{expiresIn:'1h'});
    const app = express();
    app.use(express.json());
    app.use('/api/review',createReviewRouter(db,()=>secret));
    app.use('/disabled',createReviewRouter(db,()=> 'dev'));
    await new Promise((resolve,reject) => {server=app.listen(0,'127.0.0.1',resolve);server.once('error',reject);});
    const origin = 'http://127.0.0.1:'+server.address().port;
    async function request(route, auth, method='GET', payload) {
      const response = await fetch(origin+route,{method,headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(payload?{'Content-Type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined});
      assert.equal(response.headers.get('cache-control'),'no-store');
      return {status:response.status,body:await response.json()};
    }
    const root='/api/review', decisionPath=id=>root+'/items/'+id+'/decision';
    assert.equal((await request(root+'/me')).status,401);
    assert.equal((await request(root+'/me','fake')).status,401);
    assert.equal((await request(root+'/items',ordinaryToken)).status,403);
    assert.equal((await request('/disabled/me',token)).status,503);
    assert.equal((await request(root+'/me',jwt.sign({id:reviewer},secret))).status,401);
    assert.equal((await request(root+'/me',token)).body.reviewer_id,reviewer);
    await client.query('UPDATE rag_reviewers SET is_active=false WHERE user_id=$1',[reviewer]);
    assert.equal((await request(root+'/items',token)).status,403);
    await client.query('UPDATE rag_reviewers SET is_active=true WHERE user_id=$1',[reviewer]);
    console.log('Missing/invalid session, inactive or unassigned reviewer and weak-secret refusal: PASS');

    const listing = await request(root+'/items?status=pending',token);
    assert.equal(listing.status,200);
    assert.ok(ids.every(id=>listing.body.items.some(item=>item.id===id && item.status==='pending')));
    assert.equal((await request(root+'/items?status=bad',token)).status,400);
    assert.equal((await request(root+'/items/bad',token)).status,400);
    assert.equal((await request(root+'/items/'+randomUUID(),token)).status,404);
    const pending = (await request(root+'/items/'+ids[0],token)).body;
    assert.equal(pending.status,'pending');
    assert.equal(pending.reviewed_claims,null);
    assert.deepEqual(pending.original_claims,answer.claims);
    const technical = JSON.parse(readFileSync(path.join(__dirname,'../../evaluation/reports/rag-technical-v2.json'),'utf8'));
    const v1 = await request(root+'/items?status=all&dataset='+saved.dataset_sha256,token);
    const v2 = await request(root+'/items?status=all&dataset='+technical.dataset_sha256,token);
    assert.equal(v1.status,200); assert.equal(v2.status,200);
    assert.ok(v1.body.items.length>=5 && v1.body.items.every(item=>item.dataset_sha256===saved.dataset_sha256));
    assert.equal(v2.body.items.length,5);
    assert.ok(v2.body.items.every(item=>item.dataset_sha256===technical.dataset_sha256 && item.source_run_id===technical.run_id));
    assert.equal((await request(root+'/items?dataset=invalid',token)).status,400);
    assert.equal((await request(root+'/items?dataset='+saved.dataset_sha256+'&dataset='+technical.dataset_sha256,token)).status,400);
    assert.equal((await request(root+'/items?dataset='+technical.dataset_sha256,ordinaryToken)).status,403);
    console.log('Real pending queue, status filter, original answer and missing-item validation: PASS');
    console.log('Dataset hash isolation, malformed/repeated filter and unauthorized access refusal: PASS');

    assert.equal((await request(decisionPath(ids[0]),ordinaryToken,'POST',{decision:'approved',rationale:'test'})).status,403);
    assert.equal((await request(decisionPath(ids[0]),token,'POST',{decision:'approved',rationale:'test',reviewer_id:ordinary})).status,400);
    assert.equal((await request(decisionPath(ids[0]),token,'POST',{decision:'approved',rationale:' '})).status,400);
    const approved = await request(decisionPath(ids[0]),token,'POST',{decision:'approved',rationale:'Rollback-only test approval'});
    assert.equal(approved.status,201); assert.equal(approved.body.reviewer_id,reviewer);
    const editedClaims=[{...answer.claims[0],text:answer.claims[0].text+' (test edit)'}];
    const forged = [{...editedClaims[0],quote:'not within frozen evidence'}];
    assert.equal((await request(decisionPath(ids[1]),token,'POST',{decision:'edited',rationale:'test',editedClaims:forged})).status,422);
    const edited=await request(decisionPath(ids[1]),token,'POST',{decision:'edited',rationale:'Rollback-only correction',editedClaims});
    assert.equal(edited.status,201);
    assert.equal((await request(decisionPath(ids[2]),token,'POST',{decision:'rejected',rationale:'Rollback-only rejection'})).status,201);
    assert.equal((await request(decisionPath(ids[0]),token,'POST',{decision:'rejected',rationale:'duplicate'})).status,409);
    for (const [i,state] of ['approved','edited','rejected'].entries()) {
      const result=await request(root+'/items/'+ids[i],token);
      assert.equal(result.body.status,state);
      assert.equal(result.body.reviewer_id,reviewer);
      assert.deepEqual(result.body.original_claims,answer.claims);
      assert.deepEqual(result.body.reviewed_claims,i===0?answer.claims:i===1?editedClaims:null);
      assert.ok((await request(root+'/items?status='+state,token)).body.items.some(item=>item.id===ids[i]));
    }
    console.log('Approve/edit/reject, evidence refusal, actor binding, conflict and original preservation: PASS');
    await client.query('ROLLBACK');
    const count=await client.query('SELECT count(*)::int AS n FROM rag_review_items WHERE id=ANY($1::uuid[])',[ids]);
    assert.equal(count.rows[0].n,0);
    console.log('Test fixture rollback verified; no test decisions persisted: PASS');
  } finally {
    if(server) await new Promise(resolve=>server.close(resolve));
    await client.query('ROLLBACK').catch(()=>{});
    client.release();
    await pool.end();
  }
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
