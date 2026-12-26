/** Real Chromium acceptance against the private local RAG demo. No mocked API. */
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const toolHome = path.join(os.homedir(), '.cache', 'skilltrackr-browser-tests');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(toolHome, 'browsers');
const { chromium } = require(path.join(toolHome, 'node_modules/playwright'));
const origin = 'http://127.0.0.1:5173';
const artifacts = path.join(toolHome, 'artifacts', 'rag-assistant');
const question = 'How can I find relevant passages and ground answers in cited evidence?';
const outside = 'What is the orbital period of Neptune around the Sun?';
const targetTitle = 'Semantic Search and Grounded AI';

const input = page => page.getByRole('textbox', { name: 'Your question', exact: true });
const scope = page => page.getByRole('combobox', { name: 'Evidence scope', exact: true });
const submit = page => page.getByRole('button', { name: 'Ask assistant', exact: true });
const status = page => page.locator('.rag-status');
const normalized = value => value.trim().replace(/\s+/g, ' ');

async function noOverflow(page, label) {
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
  }));
  assert.ok(size.scrollWidth <= size.width + 2, label + ': horizontal overflow ' + JSON.stringify(size));
}

async function catalogueReady(page) {
  await scope(page).locator('option').filter({ hasText: /^ST106 — Semantic Search and Grounded AI$/ }).waitFor({ state: 'attached' });
}

async function openAssistant(page, suffix = '') {
  await page.goto(origin + '/assistant' + suffix, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'RAG Learning Assistant', exact: true }).waitFor();
  await page.waitForFunction(() => document.title === 'RAG Learning Assistant | SkillTrackr');
  await catalogueReady(page);
}

async function ask(page, text, moduleId = null, inspectPending = false) {
  await input(page).fill(text);
  const responsePromise = page.waitForResponse(
    response => response.url() === origin + '/api/rag/ask' && response.request().method() === 'POST',
    { timeout: 240000 }
  );
  // Keyboard submission exercises the native form/button instead of calling the API directly.
  try {
    await submit(page).focus();
    await page.keyboard.press('Enter');
    if (inspectPending) {
      await page.getByRole('button', { name: 'Generating…', exact: true }).waitFor();
      assert.ok(await input(page).isDisabled());
      assert.ok(await scope(page).isDisabled());
      assert.ok(await page.getByRole('button', { name: 'Generating…', exact: true }).isDisabled());
      assert.match(await status(page).innerText(), /Retrieving evidence/);
      assert.equal(await page.locator('.rag-claims li').count(), 0);
      if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        assert.equal(await page.locator('.rag-progress span').evaluate(node => getComputedStyle(node).animationName), 'none');
      }
    }
    const response = await responsePromise;
    assert.deepEqual(response.request().postDataJSON(), { question: text, moduleId });
    return { httpStatus: response.status(), body: await response.json() };
  } catch (error) {
    // Consume a pending listener rejection if an earlier assertion failed.
    responsePromise.catch(() => {});
    throw error;
  }
}

async function focusAnswer(page) {
  await page.waitForFunction(() => document.activeElement?.id === 'rag-answer-heading');
}

async function verifyAnswer(page, body) {
  assert.equal(body.status, 'answered');
  assert.equal(body.human_review_required, true);
  assert.equal(body.validation, 'citation_identity_and_quote_only');
  assert.ok(body.claims.length > 0);
  assert.ok(body.citations.length > 0);
  await page.getByText('Human review required', { exact: true }).waitFor();
  await page.getByText('Citation checked', { exact: true }).waitFor();
  await focusAnswer(page);
  assert.equal(await page.locator('.rag-claims li').count(), body.claims.length);
  assert.equal(await page.locator('.rag-source').count(), body.citations.length);
  for (const [index, claim] of body.claims.entries()) {
    const citation = body.citations.find(item => item.id === claim.citation_id);
    assert.ok(citation, 'Missing API citation');
    assert.ok(normalized(citation.excerpt).includes(normalized(claim.quote)));
    const claimRow = page.locator('.rag-claims li').nth(index);
    await claimRow.getByText(claim.quote, { exact: true }).waitFor();
    assert.ok((await claimRow.innerText()).includes(claim.text));
    const block = page.locator('#rag-source-' + citation.id);
    assert.ok((await block.innerText()).includes(citation.document_title));
    assert.ok((await block.innerText()).includes('Revision ' + citation.document_revision));
    await block.getByText(citation.excerpt, { exact: true }).waitFor();
  }

  const first = body.claims[0];
  const citation = body.citations.find(item => item.id === first.citation_id);
  const link = page.getByRole('link', { name: 'Read citation ' + citation.id, exact: true }).first();
  await link.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => location.hash === '#rag-source-' + id, citation.id);
  const target = page.locator('#rag-source-' + citation.id);
  await target.waitFor();
  const summary = target.locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  await target.getByText(citation.document_id, { exact: true }).waitFor();
  await target.getByText(citation.document_sha256, { exact: true }).waitFor();
}

async function diagnostics(page, body) {
  const details = page.locator('.rag-diagnostics');
  await details.waitFor();
  if (!(await details.evaluate(el => el.open))) {
    await details.locator('summary').focus();
    await page.keyboard.press('Enter');
  }
  await details.getByText(body.request_id, { exact: true }).waitFor();
  const modelCalled = details.locator('dl > div').filter({ hasText: 'Model called' });
  assert.equal(await modelCalled.locator('dd').innerText(), body.diagnostics.model_called ? 'Yes' : 'No');
  const timing = details.locator('dl > div').filter({ hasText: 'Total response time' });
  assert.equal(await timing.locator('dd').innerText(), (body.diagnostics.total_ms / 1000).toFixed(2) + ' s');
  if (body.diagnostics.usage) {
    const usage = details.locator('dl > div').filter({ hasText: 'Token usage' });
    assert.match(await usage.locator('dd').innerText(), new RegExp('^' + body.diagnostics.usage.total_tokens + ' total'));
  }
}

async function verifyAbstention(page, body, expectedModelCalled = false) {
  assert.equal(body.status, 'insufficient_evidence');
  assert.deepEqual(body.claims, []);
  assert.deepEqual(body.citations, []);
  assert.equal(body.diagnostics.model_called, expectedModelCalled);
  await page.getByRole('heading', { name: 'No supported answer', exact: true }).waitFor();
  await page.getByText('Insufficient evidence', { exact: true }).waitFor();
  await focusAnswer(page);
  assert.equal(await page.locator('.rag-claims li').count(), 0);
  assert.equal(await page.locator('.rag-source').count(), 0);
  await diagnostics(page, body);
}

async function desktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  let posts = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.url() === origin + '/api/rag/ask' && request.method() === 'POST') posts++;
  });
  try {
    await openAssistant(page);
    await noOverflow(page, 'Desktop initial assistant');
    await page.screenshot({ path: path.join(artifacts, 'desktop-initial.png'), fullPage: true });
    assert.equal(await scope(page).inputValue(), '');
    // Empty and over-limit questions must never reach the backend.
    await submit(page).focus();
    await page.keyboard.press('Enter');
    await page.locator('#rag-input-error').waitFor();
    assert.equal(await input(page).getAttribute('aria-invalid'), 'true');
    await page.waitForFunction(() => document.activeElement?.id === 'rag-question');
    await input(page).fill('x'.repeat(301));
    await submit(page).click();
    await page.locator('#rag-input-error').waitFor();
    assert.equal(posts, 0);
    console.log('Desktop keyboard validation and zero invalid API calls: PASS');

    await page.getByRole('button', { name: question, exact: true }).click();
    assert.equal(await input(page).inputValue(), question);
    const answered = await ask(page, question, null, true);
    assert.equal(answered.httpStatus, 200);
    await verifyAnswer(page, answered.body);
    await diagnostics(page, answered.body);
    await noOverflow(page, 'Desktop answer');
    await page.screenshot({ path: path.join(artifacts, 'desktop-answer.png'), fullPage: true });
    console.log('Real browser answer, citation navigation, source identity, focus and diagnostics: PASS (' + answered.body.diagnostics.total_ms + ' ms)');

    await page.getByRole('button', { name: outside, exact: true }).click();
    assert.equal(await input(page).inputValue(), outside);
    const abstained = await ask(page, outside);
    assert.equal(abstained.httpStatus, 200);
    await verifyAbstention(page, abstained.body);
    assert.equal(posts, 2);
    await page.screenshot({ path: path.join(artifacts, 'desktop-abstention.png'), fullPage: true });
    console.log('Real browser insufficient-evidence state and stale-answer removal: PASS');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function mobile(browser) {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(origin + '/modules', { waitUntil: 'domcontentloaded' });
    const view = page.getByRole('button', { name: 'View module: ' + targetTitle, exact: true });
    await view.waitFor();
    await view.click();
    const link = page.getByRole('link', { name: 'Ask about this module', exact: true });
    await link.waitFor();
    const href = await link.getAttribute('href');
    const moduleId = new URL(href, origin).searchParams.get('module');
    assert.match(moduleId, /^[0-9a-f-]{36}$/i);
    await link.click();
    await page.getByRole('heading', { name: 'RAG Learning Assistant', exact: true }).waitFor();
    await catalogueReady(page);
    assert.equal(await scope(page).inputValue(), moduleId);
    await noOverflow(page, 'Mobile scoped form');
    await page.screenshot({ path: path.join(artifacts, 'mobile-scoped-form.png'), fullPage: true });

    const scoped = await ask(page, question, moduleId, true);
    assert.equal(scoped.httpStatus, 200);
    assert.equal(scoped.body.diagnostics.model_called, true);
    assert.match(await page.locator('.rag-attempt').innerText(), /Scope: ST106/);
    if (scoped.body.status === 'answered') {
      assert.ok(scoped.body.citations.every(citation => citation.module_id === moduleId && citation.module_code === 'ST106'));
      await verifyAnswer(page, scoped.body);
      await diagnostics(page, scoped.body);
    } else {
      // An honest model abstention is valid; do not fabricate an answer to pass.
      assert.equal(scoped.body.reason, 'model_abstained');
      await verifyAbstention(page, scoped.body, true);
    }
    await noOverflow(page, 'Mobile scoped result');
    await page.screenshot({ path: path.join(artifacts, 'mobile-scoped-result.png'), fullPage: true });
    console.log('Mobile 393px module navigation, real scoped request, reduced motion and reflow: PASS (' + scoped.body.status + ')');

    await openAssistant(page, '?module=00000000-0000-0000-0000-000000000000');
    assert.ok(await submit(page).isDisabled());
    await page.getByText('Choose another module or the full catalogue before asking.', { exact: true }).waitFor();
    await scope(page).selectOption('');
    assert.ok(await submit(page).isEnabled());
    assert.equal(await scope(page).inputValue(), '');
    console.log('Unavailable scope requires explicit recovery: PASS');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function outage(browser, mode) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await openAssistant(page);
    const result = await ask(page, question);
    assert.equal(result.httpStatus, 503);
    const code = mode === 'llm-offline' ? 'LOCAL_MODEL_UNAVAILABLE' : 'EMBEDDING_UNAVAILABLE';
    assert.equal(result.body.error.code, code);
    const alert = page.locator('.rag-error[role="alert"]');
    await alert.waitFor();
    assert.match(await alert.innerText(), mode === 'llm-offline' ? /language model is offline/ : /embedding service is unavailable/);
    await focusAnswer(page);
    assert.equal(await page.locator('.rag-claims li').count(), 0);
    assert.equal(await page.locator('.rag-source').count(), 0);
    await page.screenshot({ path: path.join(artifacts, mode + '.png'), fullPage: true });
    await alert.getByRole('button', { name: 'Return to question', exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.id === 'rag-question');

    if (mode === 'llm-offline') {
      const abstained = await ask(page, outside);
      assert.equal(abstained.httpStatus, 200);
      await verifyAbstention(page, abstained.body);
      console.log('Real browser LLM outage, explicit 503 and no-model abstention: PASS');
    } else {
      await page.getByRole('link', { name: 'Browse Module Explorer', exact: false }).click();
      const search = page.getByRole('searchbox', { name: 'What would you like to learn?' });
      await search.waitFor();
      const keyword = page.getByRole('radio', { name: /^Keyword/ });
      await keyword.focus();
      await page.keyboard.press('Space');
      assert.ok(await keyword.isChecked());
      await search.fill('semantic search');
      await page.getByRole('button', { name: 'Search modules', exact: true }).click();
      await page.getByRole('heading', { name: 'Keyword results', exact: true }).waitFor();
      await page.getByRole('button', { name: 'View module: ' + targetTitle, exact: true }).waitFor();
      console.log('Real browser embedding outage, explicit 503 and independent keyword search: PASS');
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

(async () => {
  const mode = process.argv[2];
  assert.ok(['online', 'llm-offline', 'embedding-offline'].includes(mode), 'Use online, llm-offline or embedding-offline');
  fs.mkdirSync(artifacts, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    if (mode === 'online') {
      await desktop(browser);
      await mobile(browser);
    } else {
      await outage(browser, mode);
    }
    console.log('RAG browser screenshots: ' + artifacts);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
