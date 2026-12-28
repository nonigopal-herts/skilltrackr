/** ST-005-04: real production UI and local read-only staging REST API. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const toolHome = path.join(os.homedir(), '.cache', 'skilltrackr-browser-tests')
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(toolHome, 'browsers')
const { chromium } = require(path.join(toolHome, 'node_modules/playwright'))
const origin = 'http://127.0.0.1:4173'
const artifacts = path.join(toolHome, 'artifacts', 'canvas-dashboard')
const hash = text => createHash('sha256').update(text, 'utf8').digest('hex')
const norm = text => String(text).trim().replace(/\s+/g, ' ')
const search = page => page.getByRole('searchbox', {name:'Search staged content', exact:true})
const status = page => page.getByRole('combobox', {name:'Staging status', exact:true})
const rows = page => page.locator('.cv-item')
const detail = page => page.locator('.cv-detail')
const item = (page, code) => rows(page).filter({hasText:code})

async function api(url, expected=200) {
  const response = await fetch(origin + url, {signal:AbortSignal.timeout(15000),cache:'no-store'})
  assert.equal(response.status, expected, url)
  if (expected === 200) assert.equal(response.headers.get('cache-control'), 'no-store', url)
  return expected===200 ? response.json() : null
}
async function snapshot() {
  const overview = await api('/api/canvas/overview')
  assert.equal(overview.source_system, 'canvas_mock')
  assert.equal(overview.publication_policy, 'unpublished_staging')
  assert.deepEqual(overview.summary, {courses:2,staged_modules:4,retired_modules:0,current_documents:6,total_revisions:6})
  assert.ok(overview.runs.length)
  const items = (await api('/api/canvas/modules?status=all')).items
  assert.equal(items.length, 4)
  const details = {}
  let count = 0
  for (const entry of items) {
    assert.equal(entry.is_present, true)
    assert.equal(entry.is_published, false)
    const doc = await api('/api/canvas/modules/' + entry.module_id)
    assert.equal(doc.source_external_id, entry.source_external_id)
    for (const revision of doc.documents) {
      assert.equal(revision.is_current, true)
      assert.equal(revision.revision, 1)
      assert.equal(hash(revision.body_text), revision.content_sha256)
      assert.ok(revision.source_path.startsWith('/api/v1/courses/'))
      assert.doesNotMatch(revision.body_text, /HIDDEN_|MOCK_SCRIPT_MARKER|MOCK_STYLE_MARKER/)
      count++
    }
    assert.equal(doc.documents.length, entry.current_document_count)
    details[entry.module_code] = doc
    await api('/api/modules/' + entry.module_id, 404)
  }
  assert.equal(count, 6)
  const publicItems = (await api('/api/modules?limit=50')).items
  assert.equal(publicItems.length, 15)
  assert.ok(publicItems.every(entry => entry.source_system === 'synthetic'))
  return {overview,items,details,publicItems}
}
async function contains(locator, expected) {
  await locator.waitFor({state:'visible'})
  assert.ok(norm(await locator.innerText()).includes(norm(expected)), 'Expected visible text: '+expected)
}
async function countRows(page, count) {
  await page.locator('.cv-list [role="status"]').filter({hasText:
    new RegExp('^'+count+' module'+(count===1?'':'s')+' found$')
  }).waitFor()
  assert.equal(await rows(page).count(), count)
}
async function openDetails(summary) {
  await summary.focus()
  await summary.press('Enter')
  assert.equal(await summary.evaluate(el=>el.parentElement.open), true, 'Keyboard must open disclosure')
}
async function checkDocument(page, revision) {
  const document = page.locator('.cv-document').filter({has:page.locator('summary').filter({hasText:revision.title})})
  assert.equal(await document.count(),1)
  const summary = document.locator('summary')
  await contains(summary, 'Revision '+revision.revision)
  await contains(summary, 'Current revision')
  await openDetails(summary)
  await contains(document.locator('.cv-document-body'), revision.source_path)
  await contains(document.locator('.cv-document-body'), revision.content_sha256)
  assert.equal(await document.locator('.cv-content').textContent(), revision.body_text)
  assert.equal(await document.locator('.cv-content script, .cv-content style, .cv-content iframe').count(),0)
  return document
}
async function choose(page, entry, keyboard=false) {
  const button=item(page,entry.module_code)
  await button.waitFor()
  if(await button.getAttribute('aria-pressed')!=='true'){
    if(keyboard){await button.focus();await button.press('Enter')}
    else await button.click()
  }
  await detail(page).getByRole('heading',{name:entry.title,exact:true}).waitFor()
  assert.equal(await button.getAttribute('aria-pressed'),'true')
  await contains(detail(page),'Staged · Unpublished')
  await contains(detail(page),'not published to the Module Explorer or used by RAG retrieval')
}
async function reflow(page) {
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),
    'Horizontal overflow at '+page.viewportSize().width+'px')
}
async function contextFor(browser, viewport, mobile=false) {
  const context = await browser.newContext({viewport, isMobile:mobile, hasTouch:mobile, reducedMotion:'reduce'})
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const unexpected = [], pageErrors = [], apiReads = []
  page.on('pageerror',error=>pageErrors.push(error.message))
  await context.route('**/*', async route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.origin!==origin || !['GET','HEAD'].includes(request.method()) ||
      (url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/canvas/'))) {
      unexpected.push(request.method()+' '+url.origin+url.pathname)
      return route.abort()
    }
    if(url.pathname.startsWith('/api/canvas/')) apiReads.push(url.pathname)
    return route.continue()
  })
  return {context,page,check(){
    assert.ok(apiReads.includes('/api/canvas/overview'),'No real overview request')
    assert.ok(apiReads.includes('/api/canvas/modules'),'No real listing request')
    assert.ok(apiReads.some(p=>p.startsWith('/api/canvas/modules/')),'No real detail request')
    assert.deepEqual(unexpected,[],'Unexpected network requests')
    assert.deepEqual(pageErrors,[],'Uncaught browser errors')
  }}
}
async function desktop(browser, data) {
  const {context,page,check}=await contextFor(browser,{width:1440,height:1000})
  try {
    await page.goto(origin+'/')
    await page.getByRole('link',{name:'Canvas Integration',exact:true}).click()
    await page.getByRole('heading',{name:'Canvas Integration',exact:true}).waitFor()
    assert.equal(await page.title(),'Canvas Integration | SkillTrackr')
    await countRows(page,4)
    await page.locator('.cv-stats .cv-stat').last().waitFor()
    assert.deepEqual(await page.locator('.cv-stats .cv-stat strong').allTextContents(),['2','4','6','6'])
    const latest=data.overview.runs[0]
    const s=latest.source_stats
    await page.locator('.cv-sync-grid .cv-stat').last().waitFor()
    assert.deepEqual(await page.locator('.cv-sync-grid .cv-stat strong').allTextContents(),
      [s.http_requests,s.modules_importable,s.documents_importable,s.non_page_items_skipped].map(String))
    const history=page.locator('.cv-sync details.cv-disclosure')
    await openDetails(history.locator('summary'))
    assert.equal(await history.locator('.cv-run').count(),data.overview.runs.length)
    await contains(history.locator('.cv-run').first(),latest.run_id)
    await contains(history.locator('.cv-run').first(),latest.content_sha256)
    await history.locator('summary').press('Enter')
    console.log('Desktop navigation, real inventory and synchronisation history: PASS')

    await search(page).fill('descriptive statistics')
    await search(page).press('Enter')
    await countRows(page,1)
    assert.equal(await item(page,'CM-7201').count(),1)
    await detail(page).getByRole('heading',{name:data.details['CM-7201'].title,exact:true}).waitFor()
    await status(page).selectOption('retired')
    await countRows(page,0)
    await page.getByText('No staged modules match this search.',{exact:true}).waitFor()
    assert.equal(await detail(page).count(),0)
    await status(page).selectOption('all')
    await countRows(page,1)
    await page.getByRole('button',{name:'Clear search',exact:true}).click()
    await countRows(page,4)
    assert.equal(await search(page).inputValue(),'')
    await search(page).fill('never-seen-fixture-xyz')
    await page.getByRole('button',{name:'Search',exact:true}).click()
    await countRows(page,0)
    assert.equal(await detail(page).count(),0)
    await page.getByRole('button',{name:'Clear search',exact:true}).click()
    await countRows(page,4)
    await status(page).selectOption('present')
    await countRows(page,4)
    console.log('Real page-content search, status filters, empty state and stale detail removal: PASS')
    const entry=data.details['CM-7101']
    await choose(page,entry,true)
    for(const revision of entry.documents) await checkDocument(page,revision)
    const source=detail(page).locator('.cv-disclosure')
    await openDetails(source.locator('summary'))
    await contains(source,entry.module_id)
    await contains(source,entry.source_external_id)
    await reflow(page)
    await page.screenshot({path:path.join(artifacts,'desktop.png'),fullPage:true})
    console.log('Keyboard source inspection, exact extracted text, document hashes and source identity: PASS')

    // Simulate a browser transport interruption; do not stop or mutate user's database.
    const filter=origin+'/api/canvas/**'
    const block=route=>route.abort('failed')
    await page.route(filter,block)
    await page.getByRole('button',{name:'Refresh staging',exact:true}).click()
    await page.locator('.cv-list [role="alert"]').waitFor()
    await contains(page.locator('.cv-list [role="alert"]'),'Canvas staging service is unavailable')
    await page.locator('.cv-toolbar + [role="alert"]').waitFor()
    assert.equal(await detail(page).count(),0)
    await page.unroute(filter,block)
    await page.getByRole('button',{name:'Refresh staging',exact:true}).click()
    await countRows(page,4)
    await detail(page).waitFor()
    await page.locator('.cv-stats').waitFor()
    assert.equal(await page.locator('.canvas-dashboard [role="alert"]').count(),0)
    check()
    console.log('Simulated browser transport outage and real refresh recovery; no external/model requests or writes: PASS')
  } finally {await context.close()}
}
async function mobile(browser,data) {
  const {context,page,check}=await contextFor(browser,{width:393,height:852},true)
  try {
    await page.goto(origin+'/canvas')
    await countRows(page,4)
    await page.locator('.cv-sync-grid').waitFor()
    const selected=data.details['CM-7101']
    await choose(page,selected)
    await checkDocument(page,selected.documents[0])
    const source=detail(page).locator('.cv-disclosure')
    await openDetails(source.locator('summary'))
    await reflow(page)
    await page.screenshot({path:path.join(artifacts,'mobile-393.png'),fullPage:true})
    await page.setViewportSize({width:320,height:740})
    await reflow(page)
    await contains(source,selected.source_external_id)
    await page.screenshot({path:path.join(artifacts,'mobile-320.png'),fullPage:true})
    check()
    console.log('Mobile 393px/320px reflow with real document content, expanded hashes and zero external requests: PASS')
  } finally {await context.close()}
}
;(async()=>{
  fs.mkdirSync(artifacts,{recursive:true})
  const before=await snapshot()
  const browser=await chromium.launch({headless:true})
  try {await desktop(browser,before);await mobile(browser,before)}
  finally {await browser.close()}
  const after=await snapshot()
  assert.deepEqual(after,before,'Staging or public catalogue changed during acceptance')
  console.log('Staging, sync history and independent 15-module published catalogue unchanged: PASS')
  console.log('Canvas dashboard screenshots: '+artifacts)
})().catch(error=>{console.error(error.stack||error);process.exitCode=1})
