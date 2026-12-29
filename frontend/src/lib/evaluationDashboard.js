// Pure presentation helpers; no model, backend or network dependency.
export const MODES = ['keyword', 'semantic', 'hybrid']
export const CUTOFFS = [1, 3, 5, 10]
export const METRICS = [
  ['precision', 'Precision', 'Relevant results divided by K'],
  ['recall', 'Recall', 'Relevant results found divided by all labelled relevant results'],
  ['mrr', 'MRR', 'Mean reciprocal rank of the first relevant result'],
  ['hit_rate', 'Hit rate', 'Queries with at least one relevant result'],
  ['no_match_return_rate', 'No-match return rate', 'Unsupported queries returning any result; lower is better']
]
export const percent = value => Number.isFinite(value) ? (100 * value).toFixed(1) + '%' : 'Not applicable'
export const millis = value => Number.isFinite(value) ? value.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' ms' : 'Not recorded'
export const label = value => typeof value === 'string' ? value.replace(/_/g, ' ') : 'Not applicable'
export function filterCases(cases, query, category = 'all', categoryKey = 'category') {
  const normalized = query.trim().toLowerCase()
  return cases.filter(c => (category === 'all' || c[categoryKey] === category) &&
    [c.id, c.case_id, c.query, c.question, c.scope_module_code, ...(c.relevant_module_codes || [])]
      .filter(Boolean).join(' ').toLowerCase().includes(normalized))
}
export function getRanking(caseRow, mode, cutoff) {
  if (!MODES.includes(mode) || !CUTOFFS.includes(cutoff)) throw new Error('Unsupported search selection')
  return caseRow.methods[mode].ranked_module_codes.slice(0, cutoff).map((code, index) => ({
    code, rank: index + 1, relevant: caseRow.relevant_module_codes.includes(code)
  }))
}
export function getQualityCase(cases, caseId) {
  return cases.find(c => c.case_id === caseId) || null
}

export function filterQuoteCases(cases, query, support = 'all') {
  const term = query.trim().toLowerCase()
  return cases.filter(c => (support === 'all' || c.after_support === support) &&
    [c.case_id,c.question,c.module_code,c.document_title,c.claim].join(' ').toLowerCase().includes(term))
}
