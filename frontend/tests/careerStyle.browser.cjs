/** Real same-origin browser checks for the restyled career workflow.
 * The Python acceptance runner owns and cleans up the synthetic account/files.
 */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const toolHome = path.join(os.homedir(), '.cache', 'skilltrackr-browser-tests')
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(toolHome, 'browsers')
const { chromium } = require(path.join(toolHome, 'node_modules/playwright'))
const origin = 'http://127.0.0.1:5173'
const artifacts = path.join(toolHome, 'artifacts', 'career-style')
const email = process.env.ST_CAREER_TEST_EMAIL
const password = process.env.ST_CAREER_TEST_PASSWORD
const cv = process.env.ST_CAREER_TEST_CV

async function checkPage(page, heading, name) {
  await page.getByRole('heading', {name: heading, exact: true, level: 1}).waitFor()
  assert.equal(await page.locator('main.career-page').count(), 1, name + ': shared page shell')
  const layout = await page.evaluate(() => ({
    background: getComputedStyle(document.querySelector('.career-page')).backgroundColor,
    overflow: document.documentElement.scrollWidth > innerWidth + 2
  }))
  assert.equal(layout.background, 'rgb(242, 246, 246)', name + ': shared design surface')
  assert.equal(layout.overflow, false, name + ': page overflow')
}

async function screenshot(page, name) {
  await page.screenshot({path: path.join(artifacts, name + '.png'), fullPage: true})
}

async function widths(page, heading, name) {
  for (const width of [393, 320]) {
    await page.setViewportSize({width, height: 852})
    await checkPage(page, heading, name + '-' + width)
    if (width === 393) await screenshot(page, name + '-393')
  }
  await page.setViewportSize({width: 1440, height: 900})
}

async function run(browser) {
  assert.ok(email?.startsWith('legacy-test-') && email.endsWith('@example.invalid') && password && cv,
    'Run through the synthetic fixture acceptance wrapper')
  const context = await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'})
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  const errors=[],blocked=[]
  page.on('pageerror', error => errors.push(error.message))
  await context.route('**/*', route => {
    const request = route.request()
    if (new URL(request.url()).origin !== origin) {
      blocked.push(request.url())
      return route.abort()
    }
    return route.continue()
  })
  try {
    await page.goto(origin + '/courses')
    await page.locator('.career-course-card').first().waitFor()
    await checkPage(page,'Course Directory','courses')
    assert.match(await page.getByRole('status').innerText(), /of 150/)
    const search = page.getByRole('searchbox',{name:'Search courses'})
    await search.focus()
    assert.equal(await search.evaluate(el => getComputedStyle(el).outlineStyle), 'solid')
    const filtered = page.waitForResponse(r => {
      const url = new URL(r.url())
      return url.pathname === '/api/courseDirectory' && url.searchParams.get('q') === 'React' && url.searchParams.get('price') === 'free' && r.status() === 200
    })
    await page.getByLabel('Price',{exact:true}).selectOption('free')
    await search.fill('React')
    await filtered
    await page.locator('.career-course-card').first().waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('.career-course-card .career-access')].length > 0 &&
      [...document.querySelectorAll('.career-course-card .career-access')].every(el => el.textContent === 'Free'))
    await screenshot(page,'courses-desktop')
    await widths(page,'Course Directory','courses')
    console.log('Career directory: real search, access filter, shared cards, focus and reflow: PASS')

    await page.goto(origin + '/register')
    await checkPage(page,'Register','register')
    await page.getByLabel('Email',{exact:true}).waitFor()
    await page.getByLabel('Password',{exact:true}).waitFor()
    await screenshot(page,'register-desktop')
    await widths(page,'Register','register')
    await page.getByRole('link',{name:'Log in',exact:true}).click()
    await checkPage(page,'Login','login')
    await screenshot(page,'login-desktop')
    await widths(page,'Login','login')
    await page.getByLabel('Email',{exact:true}).fill(email)
    await page.getByLabel('Password',{exact:true}).fill(password)
    await page.getByRole('button',{name:'Login',exact:true}).click()
    await page.waitForURL(origin+'/profile')
    await page.waitForFunction(() => document.querySelector('#profile-name')?.value === 'Synthetic portfolio reviewer')
    await checkPage(page,'Profile','profile')
    await page.getByLabel('Name',{exact:true}).fill('Synthetic portfolio reviewer')
    await page.getByLabel('Hours/week',{exact:true}).fill('6')
    await page.getByRole('button',{name:'Save Profile',exact:true}).click()
    await page.getByRole('status').filter({hasText:'Profile updated successfully.'}).waitFor()
    await screenshot(page,'profile-desktop')
    await widths(page,'Profile','profile')
    console.log('Career authentication and profile: labelled forms, real login/save and reflow: PASS')

    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Upload CV',exact:true}).click()
    await checkPage(page,'Upload resume (PDF/DOCX)','upload')
    await page.getByLabel('Choose a PDF or DOCX (up to 10 MB)',{exact:true}).setInputFiles(cv)
    await page.getByRole('button',{name:'Upload & Parse',exact:true}).click()
    await page.getByRole('heading',{name:'Extracted skills',exact:true}).waitFor({timeout:150000})
    await page.getByRole('checkbox',{name:'React',exact:true}).waitFor()
    await page.getByLabel('Level for React',{exact:true}).selectOption('intermediate')
    await page.getByRole('button',{name:'Save Selected',exact:true}).click()
    await page.getByRole('status').filter({hasText:'Skills saved.'}).waitFor()
    await screenshot(page,'upload-desktop')
    await widths(page,'Upload resume (PDF/DOCX)','upload')
    console.log('Career CV: real parsing, skill level, selected skills save and populated reflow: PASS')

    await page.getByRole('link',{name:'View recommendations',exact:true}).click()
    await page.locator('.career-course-card').first().waitFor()
    await checkPage(page,'Your Recommendations','recommendations')
    const save = page.getByRole('button',{name:'Save',exact:true}).first()
    await save.click()
    await page.getByRole('status').filter({hasText:'Course saved.'}).waitFor()
    await page.getByRole('button',{name:'Hide',exact:true}).first().click()
    await page.getByRole('status').filter({hasText:'Course hidden.'}).waitFor()
    await page.getByRole('button',{name:'Completed',exact:true}).first().click()
    await page.getByRole('status').filter({hasText:'Course marked completed.'}).waitFor()
    await screenshot(page,'recommendations-desktop')
    await widths(page,'Your Recommendations','recommendations')
    console.log('Career recommendations: actual feedback actions, shared cards and reflow: PASS')

    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Course Path',exact:true}).click()
    await checkPage(page,'Build your learning path','path')
    await page.getByLabel('Target skills (comma separated)',{exact:true}).fill('React')
    await page.getByLabel('Core skills (optional)',{exact:true}).fill('React')
    await page.getByLabel('Budget preference',{exact:true}).selectOption('free')
    await page.getByLabel('Max total hours (optional)',{exact:true}).fill('1000')
    await page.getByRole('button',{name:'Build path',exact:true}).click()
    await page.getByRole('heading',{name:'Your plan',exact:true}).waitFor()
    await page.locator('.career-path-list li.career-card').first().waitFor()
    await page.locator('section[aria-label="Learning path results"] > .career-panel > .career-meta').getByText('100%',{exact:true}).waitFor()
    await screenshot(page,'path-desktop')
    await widths(page,'Build your learning path','path')
    assert.deepEqual(errors,[])
    assert.deepEqual(blocked,[])
    console.log('Career learning path: real free plan, coverage and reflow: PASS')
  } finally { await context.close() }
}

;(async()=>{
  fs.mkdirSync(artifacts,{recursive:true})
  const browser = await chromium.launch({headless:true})
  try { await run(browser) } finally { await browser.close() }
  console.log('Career style screenshots: '+artifacts)
  console.log('ST-011-01: seven career routes, real workflow and responsive style acceptance passed')
})().catch(error=>{console.error(error.stack||error);process.exitCode=1})
