/** Real rendered production build; compare displayed values with the saved evaluation snapshot. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const toolHome = path.join(os.homedir(), '.cache', 'skilltrackr-browser-tests')
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(toolHome, 'browsers')
const { chromium } = require(path.join(toolHome, 'node_modules/playwright'))
const historicalSnapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/evaluationSnapshot.json'), 'utf8'))
const technicalSnapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/evaluationTechnicalSnapshot.json'), 'utf8'))
const comparisonSnapshot = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/evaluationQuoteComparisonSnapshot.json'), 'utf8'))
const comparisonView = page => page.getByRole('radio', { name:'Quotation improvement', exact:true })
const datasetPicker = page => page.getByLabel('Evaluation dataset', { exact: true })
const origin = 'http://127.0.0.1:4173'
const artifacts = path.join(toolHome, 'artifacts', 'evaluation-dashboard')
const pct = value => Number.isFinite(value) ? (value * 100).toFixed(1) + '%' : 'Not applicable'
const modes = ['keyword', 'semantic', 'hybrid']
const metrics = ['precision', 'recall', 'mrr', 'hit_rate', 'no_match_return_rate']
const retrievalView = page => page.getByRole('radio', { name: 'Retrieval benchmark', exact: true })
const ragView = page => page.getByRole('radio', { name: 'RAG & semantic quality', exact: true })
const row = (page, id) => page.locator('details.ed-case').filter({
  has: page.locator('.ed-case-title small').filter({ hasText: new RegExp('^' + id + ' ·') })
})
const normalize = value => value.trim().replace(/\s+/g, ' ')
const checkText = async (element, value) => assert.ok(normalize(await element.innerText()).includes(normalize(value)), 'Expected text: ' + value)
async function checkOverflow(page, name) {
  const size = await page.evaluate(() => ({ width: document.documentElement.clientWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) }))
  assert.ok(size.scrollWidth <= size.width + 2, name + ': ' + JSON.stringify(size))
}
async function checkMetrics(page, cutoff, snapshot) {
  for (const [index, mode] of modes.entries()) {
    const card = page.locator('.ed-mode').nth(index)
    const expected = snapshot.retrieval.summary[mode].cutoffs[String(cutoff)]
    for (const [i, metric] of metrics.entries()) {
      const value = card.locator('.ed-metric').nth(i).locator('.ed-meter > span').last()
      assert.equal(await value.innerText(), pct(expected[metric]), mode + ' ' + metric + '@' + cutoff)
    }
  }
}
async function assertFocus(page, locator) {
  assert.ok(await locator.evaluate(el => el === document.activeElement), 'Keyboard focus missing')
  assert.ok(await locator.evaluate(el => {
    const style = getComputedStyle(el)
    return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0
  }), 'Visible focus outline missing')
}

async function openDetails(page, locator) {
  const summary = locator.locator('summary')
  await summary.focus()
  await page.keyboard.press('Enter')
  assert.equal(await locator.evaluate(el => el.open), true)
}
async function checkQuality(page, snapshot) {
  await page.getByRole('heading', { name: 'RAG answer evaluation', exact: true }).waitFor()
  const stats = page.locator('.ed-section .ed-stats')
  const s = snapshot.rag.summary
  await checkText(stats, s.status_matches + '/' + s.cases)
  await checkText(stats, s.structurally_verified_answers + '/' + s.answered_payloads)
  await checkText(stats, s.unsupported_abstained + '/' + s.expected_unsupported)
  const q = snapshot.quality.summary
  const quality = page.locator('.ed-quality')
  await checkText(quality, 'human review pending')
  await checkText(quality, 'Not independent academic validation')
  for (const [index, [n, d]] of [
    [q.rubric_outcomes.fully_met, q.reviewed_answer_count],
    [q.criterion_decisions.met, q.rubric_criterion_count],
    [q.excerpt_support.supported, q.reviewed_claim_count],
    [q.quotation_support.supported, q.reviewed_claim_count]
  ].entries()) {
    const metric = quality.locator('.ed-metric').nth(index)
    assert.equal(await metric.locator('strong').innerText(), n + '/' + d)
    assert.equal(await metric.locator('.ed-meter > span').last().innerText(), pct(n / d))
  }
  assert.equal(await page.locator('details.ed-case').count(), snapshot.rag.cases.length)
}
async function checkAnswer(page, id, snapshot) {
  const expected = snapshot.rag.cases.find(c => c.case_id === id)
  const reviewed = snapshot.quality.cases.find(c => c.case_id === id)
  const details = row(page, id)
  assert.equal(await details.count(), 1)
  await openDetails(page, details)
  for (const [index, claim] of expected.claims.entries()) {
    const card = details.locator('.ed-claim').nth(index)
    const source = expected.citations.find(c => c.id === claim.citation_id)
    await checkText(card, claim.text)
    assert.equal(normalize(await card.locator('blockquote').first().innerText()), normalize(claim.quote))
    assert.equal(normalize(await card.locator('blockquote').last().innerText()), normalize(source.excerpt))
    await checkText(card, source.document_title)
    await checkText(card, 'revision ' + source.document_revision + ' / chunk ' + source.chunk_index)
    await checkText(card, reviewed.claim_reviews[index].notes)
  }
  await checkText(details, reviewed.criteria_met + '/' + reviewed.criteria_total + ' criteria met')
  await checkText(details, reviewed.notes)
  for (const decision of reviewed.criterion_reviews) await checkText(details, decision.notes)
}

async function checkComparison(page) {
  await page.getByRole('heading', { name:'RAG quotation improvement', exact:true }).waitFor()
  const panel=page.locator('.ed-quote-panel')
  await checkText(panel,'human review pending')
  await checkText(panel,'Not independent academic validation')
  const bars=panel.locator('.ed-quote-bar-row')
  const expected=[comparisonSnapshot.before,comparisonSnapshot.after]
  for(const [i,data] of expected.entries()){
    await checkText(bars.nth(i),pct(data.fully_quotation_supported_rate))
    await checkText(bars.nth(i),data.quotation_support.supported+'/'+data.reviewed_claims)
  }
  await checkText(panel,comparisonSnapshot.fully_supported_quote_delta_percentage_points+' percentage points')
  const table=panel.getByRole('table',{name:'Measured and reviewed outcomes'})
  const metric=table.getByRole('row').filter({has:page.getByRole('rowheader',{name:'Fully met answer rubrics',exact:true})})
  assert.deepEqual(await metric.getByRole('cell').allTextContents(),['4/5','4/5'])
  assert.equal(await panel.getByRole('status').innerText(),'5 of 5 paired claims')
}
async function checkPairedQuote(page,id) {
  const expected=comparisonSnapshot.cases.find(c=>c.case_id===id)
  const detail=row(page,id)
  await openDetails(page,detail)
  await checkText(detail,expected.claim)
  const columns=detail.locator('.ed-quote-column')
  assert.equal(normalize(await columns.nth(0).locator('blockquote').innerText()),normalize(expected.before_quote))
  assert.equal(normalize(await columns.nth(1).locator('blockquote').innerText()),normalize(expected.after_quote))
  await checkText(columns.nth(0),expected.before_notes)
  await checkText(columns.nth(1),expected.after_notes)
  assert.equal(normalize(await detail.locator('.ed-claim blockquote').innerText()),normalize(expected.source_excerpt))
}

async function desktop(page) {
  const snapshot = technicalSnapshot
  await page.goto(origin + '/', { waitUntil: 'domcontentloaded' })
  await page.locator('nav').getByRole('link', { name: 'AI Evaluation Lab', exact: true }).click()
  await page.waitForURL(origin + '/evaluation')
  await page.getByRole('heading', { name: 'AI Evaluation Lab', exact: true }).waitFor()
  await page.waitForFunction(() => document.title === 'AI Evaluation Lab | SkillTrackr')
  assert.equal(await datasetPicker(page).inputValue(), 'technical')
  assert.equal(await retrievalView(page).isChecked(), true)
  await checkOverflow(page, 'Desktop overview')
  await page.screenshot({ path: path.join(artifacts, 'desktop-overview.png') })
  const cutoff = page.getByLabel('Ranking cutoff', { exact: true })
  assert.equal(await cutoff.inputValue(), '5')
  for (const k of [1, 3, 5, 10]) {
    await cutoff.selectOption(String(k))
    await checkMetrics(page, k, snapshot)
  }
  console.log('Desktop navigation, page title and all four cutoffs / three methods: PASS')

  const search = page.getByRole('searchbox', { name: 'Find a retrieval case', exact: true })
  const method = page.getByLabel('Search method', { exact: true })
  const category = page.getByLabel('Case category', { exact: true })
  await cutoff.selectOption('5')
  await search.fill('RET-001')
  await category.selectOption('exact')
  assert.equal(await page.getByRole('status').innerText(), '1 of 24 retrieval cases')
  await openDetails(page, row(page, 'RET-001'))
  await method.selectOption('keyword')
  const expectedKeyword = snapshot.retrieval.cases.find(c => c.id === 'RET-001').methods.keyword.ranked_module_codes.slice(0, 5)
  assert.deepEqual(await row(page, 'RET-001').locator('.ed-ranking li > span:first-child').allTextContents(), expectedKeyword)
  await category.selectOption('no_match')
  await page.getByText('No cases match your filters.', { exact: true }).waitFor()
  assert.equal(await page.locator('details.ed-case').count(), 0)
  await search.fill('RET-024')
  await openDetails(page, row(page, 'RET-024'))
  await row(page, 'RET-024').getByText('No results returned.', { exact: true }).waitFor()
  await method.selectOption('hybrid')
  const wrongMatches = row(page, 'RET-024').locator('.ed-ranking li')
  assert.equal(await wrongMatches.count(), 5)
  for (const item of await wrongMatches.all()) await checkText(item, 'Not labelled relevant')
  await checkText(row(page, 'RET-024'), 'Precision Not applicable')
  console.log('Real retrieval filters, empty state, ranked results and no-match distinction: PASS')

  // Native radio keyboard interaction and visible focus.
  await retrievalView(page).focus()
  await page.keyboard.press('ArrowRight')
  assert.ok(await ragView(page).isChecked())
  await assertFocus(page, ragView(page))
  await checkQuality(page, snapshot)
  const ragSearch = page.getByRole('searchbox', { name: 'Find a RAG case', exact: true })
  await ragSearch.fill('RAG-005')
  await checkAnswer(page, 'RAG-005', snapshot)
  await checkOverflow(page, 'Desktop reviewed answer')
  await page.screenshot({ path: path.join(artifacts, 'desktop-quality.png') })
  await ragSearch.fill('')
  const status = page.getByLabel('Observed response', { exact: true })
  await status.selectOption('insufficient_evidence')
  assert.equal(await page.getByRole('status').innerText(), '3 of 8 RAG cases')
  await openDetails(page, row(page, 'RAG-008'))
  await checkText(row(page, 'RAG-008'), 'no relevant context')
  await checkText(row(page, 'RAG-008'), 'No semantic answer review applies')
  assert.equal(await page.locator('.ed-claim').count(), 0)
  console.log('Keyboard view switching, real RAG claims/evidence/rubrics and abstention filter: PASS')

  const provenance = page.locator('details.ed-provenance')
  await openDetails(page, provenance)
  await checkText(provenance, snapshot.provenance.dataset_sha256)
  await checkText(provenance, snapshot.provenance.corpus.corpus_sha256)
  for (const key of ['retrieval', 'rag', 'quality']) {
    await checkText(provenance, snapshot.provenance[key].sha256)
    await checkText(provenance, snapshot.provenance[key].path)
    await checkText(provenance, snapshot.provenance[key].run_id || snapshot.provenance[key].source_run_id)
  }
  console.log('Saved report identities and provenance: PASS')

  // Switching versions must replace every metric, case and provenance together,
  // and reset filters and open details instead of carrying IDs across datasets.
  await datasetPicker(page).selectOption('historical')
  assert.equal(await status.inputValue(), 'all')
  assert.equal(await ragSearch.inputValue(), '')
  assert.equal(await page.locator('details.ed-case[open]').count(), 0)
  await checkQuality(page, historicalSnapshot)
  assert.equal(await provenance.evaluate(el => el.open), false)
  await ragSearch.fill('RAG-005')
  await checkAnswer(page, 'RAG-005', historicalSnapshot)
  await openDetails(page, provenance)
  await checkText(provenance, historicalSnapshot.provenance.dataset_sha256)
  await checkText(provenance, historicalSnapshot.provenance.rag.path)
  assert.ok(!(await provenance.innerText()).includes(snapshot.provenance.dataset_sha256))
  await retrievalView(page).check()
  await checkMetrics(page, 5, historicalSnapshot)
  await search.fill('RET-001')
  await openDetails(page, row(page, 'RET-001'))
  await datasetPicker(page).selectOption('technical')
  assert.equal(await search.inputValue(), '')
  assert.equal(await page.locator('details.ed-case[open]').count(), 0)
  await checkMetrics(page, 5, snapshot)
  console.log('Dataset default, v1/v2 switching, exact metrics, source identities and state reset: PASS')
  await ragView(page).check()
  await ragView(page).focus()
  await page.keyboard.press('ArrowRight')
  assert.ok(await comparisonView(page).isChecked())
  await assertFocus(page,comparisonView(page))
  await checkComparison(page)
  const support=page.getByLabel('Refined quotation support',{exact:true})
  const comparisonSearch=page.getByRole('searchbox',{name:'Find a comparison case',exact:true})
  await support.selectOption('partially_supported')
  assert.equal(await page.getByRole('status').innerText(),'1 of 5 paired claims')
  await checkPairedQuote(page,'RAG-001')
  await comparisonSearch.fill('SQL')
  await page.getByText('No cases match your filters.',{exact:true}).waitFor()
  await support.selectOption('supported')
  await checkPairedQuote(page,'RAG-002')
  const pairedProvenance=page.locator('details.ed-quote-provenance')
  await openDetails(page,pairedProvenance)
  await checkText(pairedProvenance,comparisonSnapshot.provenance.baseline_run_id)
  await checkText(pairedProvenance,comparisonSnapshot.provenance.refined_run_id)
  await checkText(pairedProvenance,comparisonSnapshot.comparison_report_sha256)
  await checkText(pairedProvenance,comparisonSnapshot.provenance.input_sha256.refined_report)
  await checkOverflow(page,'Comparison evidence/provenance')
  await page.screenshot({path:path.join(artifacts,'desktop-quote-comparison.png')})
  await datasetPicker(page).selectOption('historical')
  await checkQuality(page,historicalSnapshot)
  assert.equal(await comparisonView(page).count(),0)
  await datasetPicker(page).selectOption('technical')
  await comparisonView(page).check()
  await checkComparison(page)
  assert.equal(await comparisonSearch.inputValue(),'')
  assert.equal(await support.inputValue(),'all')
  console.log('Paired quotation metrics, before/after evidence, filters, keyboard, provenance and dataset isolation: PASS')

}
async function mobile(page) {
  const snapshot = technicalSnapshot
  await page.goto(origin + '/evaluation', { waitUntil: 'domcontentloaded' })
  await page.getByRole('heading', { name: 'AI Evaluation Lab', exact: true }).waitFor()
  await checkOverflow(page, 'Mobile overview')
  await page.screenshot({ path: path.join(artifacts, 'mobile-overview.png') })
  await page.getByLabel('Ranking cutoff', { exact: true }).selectOption('1')
  await checkMetrics(page, 1, snapshot)
  await ragView(page).check()
  await checkQuality(page, snapshot)
  await page.getByRole('searchbox', { name: 'Find a RAG case', exact: true }).fill('RAG-001')
  await checkAnswer(page, 'RAG-001', snapshot)
  await checkOverflow(page, 'Mobile answer detail')
  await row(page, 'RAG-001').scrollIntoViewIfNeeded()
  await page.screenshot({ path: path.join(artifacts, 'mobile-answer.png') })
  await openDetails(page, page.locator('details.ed-provenance'))
  await checkOverflow(page, 'Mobile hashes and provenance')
  await page.setViewportSize({ width: 320, height: 720 })
  await checkOverflow(page, '320px reflow')
  await datasetPicker(page).selectOption('historical')
  await checkQuality(page, historicalSnapshot)
  await checkOverflow(page, '320px historical dataset reflow')
  await datasetPicker(page).selectOption('technical')
  await comparisonView(page).check()
  await checkComparison(page)
  await page.getByLabel('Refined quotation support',{exact:true}).selectOption('partially_supported')
  await checkPairedQuote(page,'RAG-001')
  await openDetails(page,page.locator('details.ed-quote-provenance'))
  await checkOverflow(page,'320px paired comparison')
  await page.setViewportSize({width:393,height:852})
  await checkOverflow(page,'393px paired comparison')
  await page.screenshot({path:path.join(artifacts,'mobile-quote-comparison.png')})
  console.log('Mobile 393px and 320px reflow with expanded evidence and hashes: PASS')
}
async function run(browser, name, options, check) {
  const context = await browser.newContext(options)
  const errors = [], blocked = []
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', err => errors.push(err.message))
  // No API or off-origin requests are allowed. Never provide mock responses.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || url.pathname.startsWith('/api/') || url.pathname === '/api') {
      blocked.push(url.href)
      await route.abort()
    } else await route.continue()
  })
  try {
    await check(page)
    assert.deepEqual(blocked, [], name + ': unexpected service or external request')
    assert.deepEqual(errors, [], name + ': uncaught JavaScript error')
    console.log(name + ' zero backend/model/external requests and zero page errors: PASS')
  } catch (err) {
    await page.screenshot({ path: path.join(artifacts, name + '-failure.png') }).catch(() => {})
    throw err
  } finally {
    await context.close()
  }
}
;(async () => {
  fs.mkdirSync(artifacts, { recursive: true })
  const browser = await chromium.launch({ headless: true })
  try {
    await run(browser, 'Desktop', { viewport: { width: 1440, height: 900 } }, desktop)
    await run(browser, 'Mobile', { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, reducedMotion: 'reduce' }, mobile)
    console.log('Evaluation dashboard screenshots: ' + artifacts)
  } finally { await browser.close() }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1 })
