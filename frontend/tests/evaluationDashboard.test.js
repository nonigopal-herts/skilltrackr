import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { percent, millis, filterCases, getRanking, getQualityCase, filterQuoteCases } from '../src/lib/evaluationDashboard.js'

const data = JSON.parse(readFileSync(new URL('../src/data/evaluationSnapshot.json', import.meta.url), 'utf8'))

test('actual snapshot preserves report distinctions', () => {
  assert.equal(data.retrieval.cases.length, 24)
  assert.equal(data.rag.cases.length, 8)
  assert.equal(data.rag.summary.structurally_verified_answers, 5)
  assert.equal(data.quality.summary.quotation_support.supported, 1)
  assert.equal(data.quality.human_review_confirmed, false)
})
test('missing values never appear as zero scores', () => {
  assert.equal(percent(null), 'Not applicable')
  assert.equal(percent(0), '0.0%')
  assert.equal(percent(1), '100.0%')
  assert.equal(millis(null), 'Not recorded')
})
test('retrieval query, category and module code filter together', () => {
  assert.deepEqual(filterCases(data.retrieval.cases, 'RET-001', 'exact').map(c => c.id), ['RET-001'])
  assert.equal(filterCases(data.retrieval.cases, 'RET-001', 'no_match').length, 0)
  assert.ok(filterCases(data.retrieval.cases, 'st101').some(c => c.id === 'RET-001'))
  assert.equal(filterCases(data.retrieval.cases, ' impossible-match ').length, 0)
})
test('rank cutoffs and method selection reflect stored results', () => {
  const c = data.retrieval.cases[0]
  assert.deepEqual(getRanking(c, 'keyword', 1), [{code: 'ST101', rank: 1, relevant: true}])
  assert.equal(getRanking(c, 'hybrid', 5).length, 5)
  assert.equal(getRanking(c, 'hybrid', 10).length, 10)
  assert.throws(() => getRanking(c, 'hybrid', 0))
})
test('no-match cases distinguish returned results from relevant results', () => {
  const c = data.retrieval.cases.find(c => c.id === 'RET-024')
  assert.equal(getRanking(c, 'keyword', 5).length, 0)
  assert.equal(getRanking(c, 'hybrid', 5).length, 5)
  assert.ok(getRanking(c, 'hybrid', 5).every(r => !r.relevant))
})
test('RAG status filter and review lookup preserve abstentions', () => {
  assert.equal(filterCases(data.rag.cases, '', 'insufficient_evidence', 'observed_status').length, 3)
  assert.equal(filterCases(data.rag.cases, 'rag-005', 'answered', 'observed_status').length, 1)
  assert.equal(getQualityCase(data.quality.cases, 'RAG-008'), null)
  assert.equal(getQualityCase(data.quality.cases, 'RAG-005').criteria_met, 0)
})

const technical = JSON.parse(readFileSync(new URL('../src/data/evaluationTechnicalSnapshot.json', import.meta.url), 'utf8'))

test('technical snapshot shows the measured v2 outcomes without changing v1', () => {
  assert.equal(technical.provenance.dataset_version, '2.0.0')
  assert.equal(data.provenance.dataset_version, '1.0.0')
  assert.notEqual(technical.provenance.dataset_sha256, data.provenance.dataset_sha256)
  assert.equal(technical.provenance.corpus.corpus_sha256, data.provenance.corpus.corpus_sha256)
  assert.equal(technical.provenance.rag.path, 'evaluation/reports/rag-technical-v2.json')
  assert.equal(technical.quality.summary.rubric_outcomes.fully_met, 4)
  assert.equal(technical.quality.summary.quotation_support.supported, 0)
  assert.equal(data.quality.summary.quotation_support.supported, 1)
  assert.equal(technical.quality.human_review_confirmed, false)
})

test('technical query filter and actual source evidence', () => {
  assert.equal(filterCases(technical.rag.cases, 'SQL').length, 2)
  assert.equal(filterCases(technical.rag.cases, 'Rust', 'insufficient_evidence', 'observed_status').length, 1)
  const sql = technical.rag.cases.find(c => c.case_id === 'RAG-002')
  assert.ok(sql.claims[0].text.includes('parameterised queries'))
  assert.equal(getQualityCase(technical.quality.cases, 'RAG-002').criteria_met, 2)
  assert.equal(getQualityCase(technical.quality.cases, 'RAG-008'), null)
})

const comparison = JSON.parse(readFileSync(new URL('../src/data/evaluationQuoteComparisonSnapshot.json', import.meta.url), 'utf8'))

test('comparison preserves actual paired run counts and limitations', () => {
  assert.equal(comparison.dataset_sha256, technical.provenance.dataset_sha256)
  assert.equal(comparison.corpus_sha256, technical.provenance.corpus.corpus_sha256)
  assert.equal(comparison.provenance.baseline_run_id, technical.provenance.rag.run_id)
  assert.notEqual(comparison.provenance.refined_run_id, comparison.provenance.baseline_run_id)
  assert.equal(comparison.before.quotation_support.supported, 0)
  assert.equal(comparison.after.quotation_support.supported, 4)
  assert.equal(comparison.after.quotation_support.partially_supported, 1)
  assert.equal(comparison.fully_supported_quote_delta_percentage_points, 80)
  assert.equal(comparison.human_review_confirmed, false)
  assert.equal(comparison.independent_academic_review, false)
  assert.ok(comparison.cases.every(c => c.source_excerpt.includes(c.before_quote) && c.source_excerpt.includes(c.after_quote)))
})

test('comparison filtering uses only refined support and real case data', () => {
  assert.equal(filterQuoteCases(comparison.cases, '', 'supported').length, 4)
  assert.deepEqual(filterQuoteCases(comparison.cases, '', 'partially_supported').map(c=>c.case_id), ['RAG-001'])
  assert.deepEqual(filterQuoteCases(comparison.cases, ' SQL ', 'supported').map(c=>c.case_id), ['RAG-002'])
  assert.equal(filterQuoteCases(comparison.cases, 'ST101', 'partially_supported').length, 0)
  assert.equal(filterQuoteCases(comparison.cases, '', 'unsupported').length, 0)
})
