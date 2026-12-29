/** Real browser, real API, dedicated disposable database. Never use the live review queue. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {randomUUID,randomBytes} = require('node:crypto')
const toolHome = path.join(os.homedir(),'.cache','skilltrackr-browser-tests')
process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(toolHome,'browsers')
const {chromium}=require(path.join(toolHome,'node_modules/playwright'))
const {Pool}=require(path.join(__dirname,'../../backend/node_modules/pg'))
const origin='http://127.0.0.1:4173'
const artifacts=path.join(toolHome,'artifacts','human-review')
const report=JSON.parse(fs.readFileSync(path.join(__dirname,'../../evaluation/reports/rag-technical-v2.json'),'utf8'))
const historical=JSON.parse(fs.readFileSync(path.join(__dirname,'../../evaluation/reports/rag-v1.json'),'utf8'))
const email='review-fixture-'+randomUUID()+'@example.invalid'
const password=randomBytes(24).toString('hex')
const norm=value=>value.trim().replace(/\s+/g,' ')
const itemButton=(page,id)=>page.locator('.hr-item').filter({hasText:id})
const rationale=page=>page.getByLabel('Review rationale',{exact:true})
const confirm=page=>page.getByRole('checkbox',{name:/I personally inspected/})
const submit=page=>page.getByRole('button',{name:'Record final decision',exact:true})
const radio=(page,label)=>page.getByRole('radio',{name:new RegExp('^'+label)})
const filtered=page=>page.getByLabel('Review status',{exact:true})
const datasetPicker=page=>page.getByLabel('Evaluation dataset',{exact:true})
const sourceCase=(id,sourceReport=report)=>sourceReport.cases.find(c=>c.case_id===id)

async function textContains(loc,text) {
  assert.ok(norm(await loc.innerText()).includes(norm(text)), 'Expected: '+text)
}
async function noOverflow(page,label) {
  const size=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)}))
  assert.ok(size.scroll<=size.width+2,label+': '+JSON.stringify(size))
}
async function chooseItem(page,id,sourceReport=report) {
  await itemButton(page,id).filter({hasText:sourceCase(id,sourceReport).question}).click()
  await page.getByRole('heading',{name:sourceCase(id,sourceReport).question,exact:true}).waitFor()
}
async function authForm(page,register=false) {
  if(register)await page.getByRole('button',{name:'Create a demo account',exact:true}).click()
  await page.getByLabel('Email',{exact:true}).fill(email)
  await page.getByLabel('Password',{exact:true}).fill(password)
  await page.getByRole('button',{name:register?'Create demo account':'Sign in',exact:true}).click()
}
async function inspectOriginal(page,id,sourceReport=report) {
  const source=sourceCase(id,sourceReport)
  const detail=page.locator('.hr-detail')
  await textContains(detail,source.reference_answer)
  for(const criterion of source.rubric) await textContains(detail,criterion)
  const original=detail.locator('.hr-claims').filter({has:page.getByRole('heading',{name:'Original AI answer',exact:true})})
  assert.equal(await original.locator('.hr-claim').count(),source.claims.length)
  for(const [i,claim] of source.claims.entries()) {
    const card=original.locator('.hr-claim').nth(i)
    await textContains(card,claim.text)
    assert.equal(norm(await card.locator('blockquote').innerText()),norm(claim.quote))
  }
  for(const cite of source.citations) {
    const evidence=detail.locator('details.hr-cite').filter({has:page.locator('summary').filter({hasText:cite.document_title})})
    assert.ok(await evidence.count()>0)
    const exact=evidence.filter({has:page.locator('summary').filter({hasText:new RegExp('^'+cite.id+' ·')})}).first()
    const summary=exact.locator('summary')
    if(!await exact.evaluate(el=>el.open)){await summary.focus();await page.keyboard.press('Enter')}
    await textContains(exact,cite.excerpt)
    await textContains(exact,cite.document_sha256)
  }
}
async function selectDecision(page,label,reason) {
  await radio(page,label).focus()
  await page.keyboard.press('Space')
  assert.ok(await radio(page,label).isChecked())
  await rationale(page).fill(reason)
}
async function record(page,expectedStatus,expectedHeading) {
  const responsePromise=page.waitForResponse(r=>r.url().startsWith(origin+'/api/review/items/')&&r.url().endsWith('/decision')&&r.request().method()==='POST')
  await confirm(page).check()
  await submit(page).click()
  const response=await responsePromise
  assert.equal(response.status(),expectedStatus)
  await page.getByRole('heading',{name:expectedHeading,exact:true}).waitFor()
  return response.json()
}
async function pageErrors(context) {
  const problems=[]
  await context.route('**/*',async route=>{
    if(new URL(route.request().url()).origin!==origin){problems.push('Off-origin request');await route.abort()}
    else await route.continue()
  })
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>problems.push(e.message))
  return {page,problems}
}

async function desktop(browser,pool) {
  const context=await browser.newContext({viewport:{width:1440,height:900}})
  const {page,problems}=await pageErrors(context)
  let posts=0
  page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/api/review/items/')&&r.url().endsWith('/decision'))posts++})
  try {
    await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
    await page.locator('nav').getByRole('link',{name:'Human Review',exact:true}).click()
    await page.getByRole('heading',{name:'Reviewer sign in',exact:true}).waitFor()
    await page.waitForFunction(()=>document.title==='Human Review | SkillTrackr')
    await noOverflow(page,'Desktop sign-in')
    await authForm(page,true)
    await page.getByRole('heading',{name:'Reviewer permission required',exact:true}).waitFor()
    assert.equal(await page.locator('.hr-item').count(),0)
    const user=(await pool.query('SELECT id FROM users WHERE email=$1',[email])).rows[0]
    assert.ok(user?.id)
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM rag_reviewers WHERE user_id=$1',[user.id])).rows[0].n,0)
    // Explicit test operator grant in the disposable DB, not a UI self-grant.
    await pool.query('INSERT INTO rag_reviewers(user_id) VALUES($1)',[user.id])
    await page.getByRole('button',{name:'Retry access',exact:true}).click()
    await page.getByRole('heading',{name:'Review queue',exact:true}).waitFor()
    await chooseItem(page,'RAG-002')
    await inspectOriginal(page,'RAG-002')
    assert.equal(await datasetPicker(page).inputValue(),'technical')
    assert.equal(await page.locator('.hr-item').count(),5)
    await rationale(page).fill('Unsaved technical review draft')
    const provenance=page.locator('details.hr-cite').filter({has:page.getByText('Evaluation provenance',{exact:true})})
    await provenance.locator('summary').click()
    await textContains(provenance,report.dataset_sha256)
    await textContains(provenance,report.run_id)
    await datasetPicker(page).selectOption('historical')
    await chooseItem(page,'RAG-002',historical)
    await inspectOriginal(page,'RAG-002',historical)
    assert.equal(await rationale(page).inputValue(),'')
    assert.equal(await page.locator('.hr-item').count(),5)
    await provenance.locator('summary').click()
    await textContains(provenance,historical.dataset_sha256)
    await textContains(provenance,historical.run_id)
    await datasetPicker(page).selectOption('technical')
    await chooseItem(page,'RAG-002')
    await inspectOriginal(page,'RAG-002')
    assert.equal(await rationale(page).inputValue(),'')
    assert.equal(await filtered(page).inputValue(),'pending')
    console.log('Default technical queue, version-specific evidence, distinct provenance and unsaved-draft reset: PASS')
    await noOverflow(page,'Desktop evidence')
    await page.screenshot({path:path.join(artifacts,'desktop-pending.png')})
    console.log('Real account registration, access denied, explicit grant, queue and source inspection: PASS')

    // Each test decision is deliberately made only in the disposable database.
    await submit(page).focus();await page.keyboard.press('Enter')
    await page.getByRole('alert').filter({hasText:'personally inspected'}).waitFor()
    assert.equal(posts,0)
    await selectDecision(page,'Approve','TEST ONLY: exercise approval persistence.')
    assert.equal(await confirm(page).isChecked(),false)
    const approve=await record(page,201,'Final decision: Approved')
    assert.equal(approve.reviewer_id,user.id)
    await textContains(page.locator('.hr-completed'),'TEST ONLY')
    await textContains(page.locator('.hr-success'),'Original AI answer preserved')
    assert.equal(posts,1)

    await filtered(page).selectOption('pending')
    await chooseItem(page,'RAG-005')
    await inspectOriginal(page,'RAG-005')
    await selectDecision(page,'Edit','TEST ONLY: supply the three review decisions from evidence.')
    const source=sourceCase('RAG-005').citations[0]
    await page.getByLabel('Claim 1 text',{exact:true}).fill('Reviewers can approve, edit or reject learning guidance.')
    await page.getByLabel('Claim 1 quotation',{exact:true}).fill('A quotation not found in the source.')
    await confirm(page).check();await submit(page).click()
    await page.getByRole('alert').filter({hasText:'exactly occurs'}).waitFor()
    assert.equal(posts,1)
    await page.getByRole('button',{name:'Use full excerpt',exact:true}).click()
    assert.equal(await confirm(page).isChecked(),false)
    assert.equal(await page.getByLabel('Claim 1 quotation',{exact:true}).inputValue(),source.excerpt)
    const edit=await record(page,201,'Final decision: Edited')
    assert.equal(edit.edited_claims[0].quote,source.excerpt)
    await textContains(page.locator('.hr-completed'),'Reviewers can approve, edit or reject')
    await page.screenshot({path:path.join(artifacts,'desktop-edited.png')})

    await filtered(page).selectOption('pending')
    await chooseItem(page,'RAG-001')
    await selectDecision(page,'Reject','TEST ONLY: incomplete answer.')
    await record(page,201,'Final decision: Rejected')
    await textContains(page.locator('.hr-completed'),'No reviewed answer was released')
    assert.equal(posts,3)
    await filtered(page).selectOption('rejected')
    await itemButton(page,'RAG-001').waitFor()
    assert.equal(await page.locator('.hr-item').count(),1)
    console.log('Keyboard decision controls, confirmation, quote rejection and three real terminal decisions: PASS')

    // Same authenticated account in a second tab, holding a stale pending item.
    await filtered(page).selectOption('pending')
    await chooseItem(page,'RAG-003')
    const stale=await context.newPage()
    stale.setDefaultTimeout(20000)
    stale.on('pageerror',e=>problems.push(e.message))
    await stale.goto(origin+'/review',{waitUntil:'domcontentloaded'})
    await chooseItem(stale,'RAG-003')
    await selectDecision(page,'Reject','TEST ONLY: concurrent decision winner.')
    await record(page,201,'Final decision: Rejected')
    await selectDecision(stale,'Approve','TEST ONLY: stale conflicting decision.')
    await record(stale,409,'Final decision: Rejected')
    await textContains(stale.locator('.hr-success'),'already decided')
    await stale.close()
    console.log('Real stale-tab conflict refused and existing final record displayed: PASS')
    await datasetPicker(page).selectOption('historical')
    await chooseItem(page,'RAG-002',historical)
    assert.equal(await page.locator('.hr-item').count(),5)
    await radio(page,'Approve').waitFor()
    await datasetPicker(page).selectOption('technical')
    await chooseItem(page,'RAG-004')
    assert.equal(await page.locator('.hr-item').count(),1)
    console.log('Technical decisions do not alter historical queue states: PASS')

    await pool.query('UPDATE rag_reviewers SET is_active=false WHERE user_id=$1',[user.id])
    await page.getByRole('button',{name:'Refresh queue',exact:true}).click()
    await page.getByRole('heading',{name:'Reviewer permission required',exact:true}).waitFor()
    assert.equal(await page.locator('.hr-item').count(),0)
    await pool.query('UPDATE rag_reviewers SET is_active=true WHERE user_id=$1',[user.id])
    await page.getByRole('button',{name:'Retry access',exact:true}).click()
    await page.getByRole('heading',{name:'Review queue',exact:true}).waitFor()
    console.log('Reviewer revocation and explicit access recovery: PASS')
    assert.deepEqual(problems,[])
    return user.id
  }finally{await context.close()}
}
async function mobile(browser) {
  const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'})
  const {page,problems}=await pageErrors(context)
  try {
    await page.goto(origin+'/review',{waitUntil:'domcontentloaded'})
    await page.getByRole('heading',{name:'Reviewer sign in',exact:true}).waitFor()
    await authForm(page)
    await chooseItem(page,'RAG-004')
    await inspectOriginal(page,'RAG-004')
    await radio(page,'Edit').check()
    await noOverflow(page,'393px review editor')
    const provenance=page.locator('details.hr-cite').filter({has:page.getByText('Evaluation provenance',{exact:true})})
    await provenance.locator('summary').click()
    await noOverflow(page,'393px provenance')
    await page.screenshot({path:path.join(artifacts,'mobile-editor.png')})
    await page.setViewportSize({width:320,height:720})
    await noOverflow(page,'320px editor and provenance')
    await datasetPicker(page).selectOption('historical')
    await chooseItem(page,'RAG-004',historical)
    await inspectOriginal(page,'RAG-004',historical)
    await noOverflow(page,'320px historical dataset')
    console.log('Mobile login, real evidence, edit controls and 393px/320px reflow: PASS')
    assert.deepEqual(problems,[])
  }finally{await context.close()}
}
;(async()=>{
  const name=process.env.REVIEW_ACCEPTANCE_DB
  assert.match(name||'',/^skilltrackr_review_test_[a-f0-9]{16}$/)
  assert.equal(new URL(process.env.DATABASE_URL).pathname,'/'+name)
  const pool=new Pool({connectionString:process.env.DATABASE_URL})
  let browser
  try {
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,name)
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM rag_review_queue WHERE status='pending'")).rows[0].n,10)
    for(const saved of [report,historical]){
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rag_review_queue WHERE status='pending' AND source_run_id=$1 AND dataset_sha256=$2",[saved.run_id,saved.dataset_sha256])).rows[0].n,5)
    }
    fs.mkdirSync(artifacts,{recursive:true})
    browser=await chromium.launch({headless:true})
    const reviewer=await desktop(browser,pool)
    await mobile(browser)
    const {rows}=await pool.query('SELECT source_run_id,source_case_id,dataset_sha256,status,original_claims,original_citations,reviewed_claims,reviewer_id FROM rag_review_queue ORDER BY source_run_id,source_case_id')
    assert.equal(rows.length,10)
    const expected={ 'RAG-001':'rejected','RAG-002':'approved','RAG-003':'rejected','RAG-004':'pending','RAG-005':'edited' }
    for(const row of rows){
      const saved=row.source_run_id===report.run_id?report:historical
      assert.equal(row.source_run_id,saved.run_id)
      assert.equal(row.dataset_sha256,saved.dataset_sha256)
      assert.equal(row.status,saved===report?expected[row.source_case_id]:'pending')
      assert.deepEqual(row.original_claims,sourceCase(row.source_case_id,saved).claims)
      assert.deepEqual(row.original_citations,sourceCase(row.source_case_id,saved).citations)
      if(row.status!=='pending')assert.equal(row.reviewer_id,reviewer)
      if(row.status==='rejected'||row.status==='pending')assert.equal(row.reviewed_claims,null)
      if(row.status==='approved')assert.deepEqual(row.reviewed_claims,row.original_claims)
      if(row.status==='edited')assert.notDeepEqual(row.reviewed_claims,row.original_claims)
    }
    console.log('Disposable database persisted decisions and preserved all frozen originals: PASS')
    console.log('Human review screenshots: '+artifacts)
  }finally{if(browser)await browser.close();await pool.end()}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1})
