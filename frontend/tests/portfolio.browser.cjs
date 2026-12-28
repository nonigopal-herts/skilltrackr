/** One running stack, five actual tools. Does not create accounts or review decisions. */
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const toolHome=path.join(os.homedir(),'.cache','skilltrackr-browser-tests')
process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(toolHome,'browsers')
const {chromium}=require(path.join(toolHome,'node_modules/playwright'))
const origin='http://127.0.0.1:5173'
const artifacts=path.join(toolHome,'artifacts','portfolio')
const title='Semantic Search and Grounded AI'
const question='How can I find relevant passages and ground answers in cited evidence?'
const norm=text=>String(text).trim().replace(/\s+/g,' ')
const homeLinks=['Module Explorer','Learning Assistant','AI Evaluation Lab','Human Review','Canvas Integration']
const nav=page=>page.getByRole('navigation',{name:'Main navigation'})
async function heading(page,name){await page.getByRole('heading',{name,level:1,exact:true}).waitFor()}
async function reflow(page,label){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),label+' has horizontal overflow')
}
async function openHome(page){
  await page.goto(origin+'/')
  await heading(page,'Educational technology, grounded in evidence.')
  await page.waitForFunction(()=>document.title==='SkillTrackr | Educational Technology Portfolio')
  for(const label of homeLinks)await page.locator('.pf-grid').getByRole('link',{name:label,exact:true}).waitFor()
  await page.locator('.pf-grid').getByRole('link',{name:'Career course recommendations',exact:true}).waitFor()
  assert.match(await page.locator('.pf-boundaries').innerText(),/no institutional Canvas connection, LTI deployment/)
  assert.match(await page.locator('.pf-mode').innerText(),/Independent human assessment pending/)
}
async function makeContext(browser,viewport){
  const context=await browser.newContext({viewport,reducedMotion:'reduce'})
  const page=await context.newPage()
  page.setDefaultTimeout(25000)
  const errors=[],blocked=[]
  page.on('pageerror',e=>errors.push(e.message))
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    const read=['GET','HEAD'].includes(req.method())
    const permitted=url.origin===origin&&(read||req.method()==='POST'&&['/api/rag/ask','/api/modules/search'].includes(url.pathname))
    if(!permitted){blocked.push(req.method()+' '+url.origin+url.pathname);return route.abort()}
    return route.continue()
  })
  return {context,page,check(){assert.deepEqual(errors,[]);assert.deepEqual(blocked,[])}}
}
async function desktop(browser){
  const {context,page,check}=await makeContext(browser,{width:1440,height:900})
  try{
    await openHome(page)
    await reflow(page,'Desktop portfolio')
    await page.screenshot({path:path.join(artifacts,'desktop.png'),fullPage:true})
    const moduleLink=page.locator('.pf-grid').getByRole('link',{name:'Module Explorer',exact:true})
    await moduleLink.focus()
    await page.keyboard.press('Enter')
    await heading(page,'Module Explorer')
    const radio=page.getByRole('radio',{name:/^Hybrid/})
    await radio.focus()
    await page.keyboard.press('Space')
    assert.equal(await radio.isChecked(),true)
    await page.getByRole('searchbox',{name:'What would you like to learn?'}).fill('semantic search')
    await page.getByRole('button',{name:'Search modules',exact:true}).click()
    await page.getByRole('heading',{name:'Hybrid results',exact:true}).waitFor()
    await page.getByRole('button',{name:'View module: '+title,exact:true}).click()
    const link=page.getByRole('link',{name:'Ask about this module',exact:true})
    await link.waitFor()
    const id=new URL(await link.getAttribute('href'),origin).searchParams.get('module')
    assert.match(id,/^[0-9a-f-]{36}$/i)
    await link.click()
    await heading(page,'RAG Learning Assistant')
    const scope=page.getByRole('combobox',{name:'Evidence scope',exact:true})
    await scope.locator('option').filter({hasText:/^ST106 — Semantic Search and Grounded AI$/}).waitFor({state:'attached'})
    assert.equal(await scope.inputValue(),id)
    console.log('Portfolio keyboard entry, real hybrid retrieval and scoped module-to-assistant navigation: PASS')
    await page.getByRole('textbox',{name:'Your question',exact:true}).fill(question)
    const response=page.waitForResponse(r=>r.url()===origin+'/api/rag/ask'&&r.request().method()==='POST',{timeout:240000})
    await page.getByRole('button',{name:'Ask assistant',exact:true}).click()
    const result=await response
    assert.equal(result.status(),200)
    assert.deepEqual(result.request().postDataJSON(),{question,moduleId:id})
    const answer=await result.json()
    assert.equal(answer.diagnostics.model_called,true)
    if(answer.status==='answered'){
      assert.equal(answer.human_review_required,true)
      assert.equal(answer.validation,'citation_identity_and_quote_only')
      assert.ok(answer.claims.length>0&&answer.citations.length>0)
      assert.ok(answer.citations.every(c=>c.module_id===id))
      for(const claim of answer.claims){
        const source=answer.citations.find(c=>c.id===claim.citation_id)
        assert.ok(source&&norm(source.excerpt).includes(norm(claim.quote)))
      }
      await page.getByText('Human review required',{exact:true}).waitFor()
      assert.equal(await page.locator('.rag-claims li').count(),answer.claims.length)
    }else{
      assert.equal(answer.status,'insufficient_evidence')
      assert.equal(answer.reason,'model_abstained')
      assert.deepEqual(answer.claims,[])
      await page.getByRole('heading',{name:'No supported answer',exact:true}).waitFor()
    }
    console.log('Real local model response, scoped citations or explicit model abstention: PASS ('+answer.status+')')
    await nav(page).getByRole('link',{name:'AI Evaluation Lab',exact:true}).click()
    await heading(page,'AI Evaluation Lab')
    await page.getByRole('heading',{name:'Retrieval benchmark',exact:true}).waitFor()
    await page.getByText('24 of 24 retrieval cases',{exact:true}).waitFor()
    const ragView=page.getByRole('radio',{name:'RAG & semantic quality',exact:true})
    await ragView.focus()
    await page.keyboard.press('Space')
    assert.equal(await ragView.isChecked(),true)
    await page.getByText('8 of 8 RAG cases',{exact:true}).waitFor()
    console.log('Frozen evaluation report and both evaluation views: PASS')
    await nav(page).getByRole('link',{name:'Human Review',exact:true}).click()
    await heading(page,'Human Review')
    await page.getByRole('heading',{name:'Reviewer sign in',exact:true}).waitFor()
    const review=await context.request.get(origin+'/api/review/items')
    assert.equal(review.status(),401)
    assert.equal((await review.json()).error.code,'REVIEW_AUTH_REQUIRED')
    console.log('Reviewer sign-in and real unauthenticated review API refusal: PASS')
    await nav(page).getByRole('link',{name:'Canvas Integration',exact:true}).click()
    await heading(page,'Canvas Integration')
    await page.locator('.cv-list [role="status"]').filter({hasText:/^4 modules found$/}).waitFor()
    await page.locator('.cv-stats .cv-stat').last().waitFor()
    assert.deepEqual(await page.locator('.cv-stats .cv-stat strong').allTextContents(),['2','4','6','6'])
    const stage=await context.request.get(origin+'/api/canvas/modules')
    assert.equal(stage.status(),200)
    const staged=(await stage.json()).items
    assert.equal(staged.length,4)
    assert.ok(staged.every(m=>m.is_published===false))
    for(const item of staged){
      const response=await context.request.get(origin+'/api/modules/'+item.module_id)
      assert.equal(response.status(),404)
    }
    const publicList=await context.request.get(origin+'/api/modules?limit=50')
    assert.equal(publicList.status(),200)
    const publicItems=(await publicList.json()).items
    assert.equal(publicItems.length,15)
    assert.ok(publicItems.every(m=>m.source_system==='synthetic'))
    await nav(page).getByRole('link',{name:'SkillTrackr',exact:true}).click()
    await heading(page,'Educational technology, grounded in evidence.')
    check()
    console.log('Canvas live staging, public catalogue isolation and return to portfolio: PASS')
  } finally {await context.close()}
}
async function mobile(browser){
  const {context,page,check}=await makeContext(browser,{width:393,height:852})
  try{
    await openHome(page)
    await reflow(page,'393px')
    await page.screenshot({path:path.join(artifacts,'mobile-393.png'),fullPage:true})
    await page.setViewportSize({width:320,height:740})
    await reflow(page,'320px')
    await page.screenshot({path:path.join(artifacts,'mobile-320.png'),fullPage:true})
    // Each home-card route must resolve from the same built SPA.
    for(const [link,name] of [['Module Explorer','Module Explorer'],['Learning Assistant','RAG Learning Assistant'],['AI Evaluation Lab','AI Evaluation Lab'],['Human Review','Human Review'],['Canvas Integration','Canvas Integration']]){
      await page.locator('.pf-grid').getByRole('link',{name:link,exact:true}).click()
      await heading(page,name)
      await nav(page).getByRole('link',{name:'SkillTrackr',exact:true}).click()
      await heading(page,'Educational technology, grounded in evidence.')
    }
    check()
    console.log('Mobile 393px/320px portfolio reflow, five working routes and no external requests: PASS')
  }finally{await context.close()}
}
;(async()=>{
  fs.mkdirSync(artifacts,{recursive:true})
  const browser=await chromium.launch({headless:true})
  try{await desktop(browser);await mobile(browser)}finally{await browser.close()}
  console.log('Portfolio screenshots: '+artifacts)
})().catch(error=>{console.error(error.stack||error);process.exitCode=1})
