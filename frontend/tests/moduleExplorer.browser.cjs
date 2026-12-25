/** Real Chromium acceptance against the local, synthetic-data Module Explorer. */
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const toolHome = path.join(os.homedir(), '.cache', 'skilltrackr-browser-tests');
process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(toolHome, 'browsers');
const { chromium } = require(path.join(toolHome, 'node_modules/playwright'));
const base = 'http://127.0.0.1:5173/modules';
const artifacts = path.join(toolHome, 'artifacts');
const targetTitle = 'Semantic Search and Grounded AI';

async function noHorizontalOverflow(page, label) {
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)
  }));
  assert.ok(size.scrollWidth <= size.width + 2, label + ': horizontal overflow ' + JSON.stringify(size));
}

function input(page) {
  return page.getByRole('searchbox', { name: 'What would you like to learn?' });
}
function viewModule(page) {
  return page.getByRole('button', { name: 'View module: ' + targetTitle, exact: true });
}
function method(page, name) {
  return page.getByRole('radio', { name: new RegExp('^' + name) });
}
async function chooseMethod(page, name) {
  const radio = method(page, name);
  await radio.focus();
  await page.keyboard.press('Space');
  assert.ok(await radio.isChecked(), name + ' not selected');
}

async function openPage(page) {
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Module Explorer', exact: true }).waitFor();
  await viewModule(page).waitFor();
  await page.waitForFunction(() => document.title === 'Module Explorer | SkillTrackr');
}

async function search(page, name, query = 'semantic search') {
  await chooseMethod(page, name);
  await input(page).fill(query);
  await page.getByRole('button', { name: 'Search modules', exact: true }).click();
  await page.getByRole('heading', { name: name + ' results', exact: true }).waitFor();
}

async function openDetail(page, keyboard = false) {
  const button = viewModule(page);
  await button.waitFor();
  const id = await button.getAttribute('id');
  if (keyboard) {
    await button.focus();
    await page.keyboard.press('Enter');
  } else {
    await button.click();
  }
  const panel = page.locator('#module-detail');
  await panel.getByRole('heading', { name: 'Learning outcomes', exact: true }).waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'module-detail-heading');
  await panel.getByText('Ground answers in cited evidence', { exact: true }).waitFor();
  const summary = panel.locator('details summary').first();
  if (keyboard) {
    await summary.focus();
    await page.keyboard.press('Enter');
  } else {
    await summary.click();
  }
  await panel.locator('details[open] .me-document-text').first().waitFor();
  assert.ok((await panel.locator('details[open] .me-document-text').first().innerText()).trim());
  return { panel, id };
}

async function closeDetail(page, detail) {
  await detail.panel.getByRole('button', { name: 'Close', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => document.activeElement?.id === id, detail.id);
}

async function desktop(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await openPage(page);
    await noHorizontalOverflow(page, 'Desktop catalogue');

    // Real keyboard interaction: tab order, radio arrows and visible focus.
    await input(page).focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Search modules');
    assert.ok(await page.getByRole('button', { name: 'Search modules', exact: true })
      .evaluate(el => getComputedStyle(el).outlineStyle !== 'none' && parseFloat(getComputedStyle(el).outlineWidth) >= 2));
    await method(page, 'Hybrid').focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await method(page, 'Keyword').isChecked());
    await page.keyboard.press('ArrowRight');
    assert.ok(await method(page, 'Semantic').isChecked());
    console.log('Desktop keyboard tab, focus and radio selection: PASS');

    for (const name of ['Keyword', 'Semantic', 'Hybrid']) {
      await search(page, name);
      await viewModule(page).waitFor();
      await page.getByText('Retrieved evidence', { exact: true }).first().waitFor();
      if (name === 'Hybrid') {
        await page.getByText('RRF score', { exact: true }).first().waitFor();
        await page.getByText('Keyword rank', { exact: true }).first().waitFor();
        await page.getByText('Semantic rank', { exact: true }).first().waitFor();
      }
      console.log('Desktop ' + name + ' search and evidence: PASS');
    }
    const filter = page.getByLabel('Filter displayed modules', { exact: true });
    await filter.selectOption('advanced');
    assert.equal(await viewModule(page).count(), 0); // ST106 is intermediate.
    await filter.selectOption('all');
    await viewModule(page).waitFor();
    const detail = await openDetail(page, true);
    await noHorizontalOverflow(page, 'Desktop detail');
    await page.screenshot({ path: path.join(artifacts, 'desktop-details.png') });
    await closeDetail(page, detail);
    console.log('Desktop filter, document expansion and focus return: PASS');

    await input(page).fill('');
    await page.getByRole('button', { name: 'Search modules', exact: true }).click();
    await page.getByText('Enter a search query of 1–300 characters.', { exact: true }).waitFor();
    await search(page, 'Keyword', 'zzqnonexistentfixtureterm');
    await page.getByRole('heading', { name: 'No modules to display', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Browse catalogue', exact: true }).click();
    await viewModule(page).waitFor();
    assert.deepEqual(errors, []);
    console.log('Desktop invalid/empty states and browse recovery: PASS');
  } finally {
    await context.close();
  }
}

async function mobile(browser) {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await openPage(page);
    await noHorizontalOverflow(page, 'Mobile catalogue');
    await search(page, 'Hybrid');
    await viewModule(page).waitFor();
    await noHorizontalOverflow(page, 'Mobile results');
    await page.screenshot({ path: path.join(artifacts, 'mobile-results.png') });
    const detail = await openDetail(page);
    await noHorizontalOverflow(page, 'Mobile detail');
    assert.ok(await detail.panel.isVisible());
    await page.screenshot({ path: path.join(artifacts, 'mobile-details.png') });
    await closeDetail(page, detail);
    assert.deepEqual(errors, []);
    console.log('Mobile 393px search, details, focus return and reflow: PASS');
  } finally {
    await context.close();
  }
}

async function offline(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  try {
    await openPage(page);
    await input(page).fill('semantic search');
    await page.getByRole('button', { name: 'Search modules', exact: true }).click();
    await page.getByRole('alert').getByText(/Local embedding service is unavailable/).waitFor();
    const fallback = page.getByRole('button', { name: 'Search with keywords', exact: true });
    await fallback.click();
    await page.getByRole('heading', { name: 'Keyword results', exact: true }).waitFor();
    await viewModule(page).waitFor();
    assert.ok(await method(page, 'Keyword').isChecked());
    console.log('Browser model outage and explicit keyword fallback: PASS');
  } finally {
    await context.close();
  }
}

(async () => {
  const mode = process.argv[2];
  assert.ok(['online', 'offline'].includes(mode), 'Use online or offline');
  fs.mkdirSync(artifacts, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    if (mode === 'online') {
      await desktop(browser);
      await mobile(browser);
      console.log('Browser screenshots saved in ' + artifacts);
    } else {
      await offline(browser);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
