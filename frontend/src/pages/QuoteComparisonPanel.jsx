import React, { useState } from 'react'
import { filterQuoteCases, label, millis, percent } from '../lib/evaluationDashboard.js'

const ratio = (n,d) => n + '/' + d
const supportLabel = value => ({supported:'Fully supported',partially_supported:'Partially supported',unsupported:'Unsupported',uncertain:'Uncertain'}[value] || label(value))

function QuoteColumn({title,quote,support,notes}) {
  return <section className="ed-quote-column">
    <h4>{title}</h4>
    <span className={'ed-pill ' + (support==='supported'?'ed-good':'ed-quote-attention')}>{supportLabel(support)}</span>
    <blockquote>{quote}</blockquote>
    <p>{notes}</p>
  </section>
}

export default function QuoteComparisonPanel({comparison}) {
  const [query,setQuery] = useState('')
  const [support,setSupport] = useState('all')
  const {before,after,cases,provenance} = comparison
  const rows = filterQuoteCases(cases,query,support)
  const reviewedAnswers = new Set(cases.map(c=>c.case_id)).size
  const metrics = [
    ['Fully supported quotations',ratio(before.quotation_support.supported,before.reviewed_claims),ratio(after.quotation_support.supported,after.reviewed_claims)],
    ['Partially supported quotations',String(before.quotation_support.partially_supported),String(after.quotation_support.partially_supported)],
    ['Full excerpt-supported claims',ratio(before.excerpt_support.supported,before.reviewed_claims),ratio(after.excerpt_support.supported,after.reviewed_claims)],
    ['Fully met answer rubrics',ratio(before.fully_met_rubrics,reviewedAnswers),ratio(after.fully_met_rubrics,reviewedAnswers)],
    ['Expected response status',ratio(before.status_matches,before.case_count),ratio(after.status_matches,after.case_count)],
    ['Unsupported abstentions',String(before.unsupported_abstained),String(after.unsupported_abstained)],
    ['Structurally verified answers',ratio(before.structurally_verified_answers,reviewedAnswers),ratio(after.structurally_verified_answers,reviewedAnswers)],
    ['Observed model tokens',before.total_observed_tokens.toLocaleString('en-GB'),after.total_observed_tokens.toLocaleString('en-GB')],
    ['Mean request latency',millis(before.mean_latency_ms),millis(after.mean_latency_ms)],
  ]
  return <section className="ed-section ed-quote-panel" aria-labelledby="ed-quote-heading">
    <h2 id="ed-quote-heading">RAG quotation improvement</h2>
    <p>Paired measurements of the same technical v2.0.0 questions, corpus and model. The claim text and full cited source evidence stayed identical for {comparison.paired_claims_same_text_and_source} claims; {comparison.changed_quotations} quotations changed.</p>
    <p className="ed-alert">AI-assisted preliminary assessment — human review pending. Not independent academic validation.</p>
    <section className="ed-quote-summary" aria-label="Fully supported quotation comparison">
      <h3>Fully supported quotations</h3>
      <div className="ed-quote-bars">
        {[['Before',before],['After',after]].map(([title,data])=>{
          const value=data.fully_quotation_supported_rate
          return <div className="ed-quote-bar-row" key={title}>
            <strong>{title}</strong>
            <div className="ed-meter-track ed-quote-track" aria-hidden="true"><span style={{width:(100*value)+'%'}}/></div>
            <strong>{percent(value)} ({ratio(data.quotation_support.supported,data.reviewed_claims)})</strong>
          </div>
        })}
      </div>
      <p className="ed-quote-delta">{comparison.fully_supported_quote_delta_percentage_points > 0 ? '+' : ''}{comparison.fully_supported_quote_delta_percentage_points} percentage points</p>
      <p>Answer completeness remained unchanged. The server refined quotation selection within the cited passage, not the generated claim.</p>
    </section>
    <table className="ed-quote-table">
      <caption>Measured and reviewed outcomes</caption>
      <thead><tr><th scope="col">Metric</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
      <tbody>{metrics.map(([metric,b,a])=><tr key={metric}><th scope="row">{metric}</th><td>{b}</td><td>{a}</td></tr>)}</tbody>
    </table>
    <p className="ed-note">Token delta: {comparison.token_delta}. Mean latency covers all {after.case_count} requests. A single small paired run is not a stable performance or learning-outcome estimate.</p>
    <h3 className="ed-subhead">Inspect paired quotations</h3>
    <div className="ed-filters">
      <label className="ed-control ed-grow">Find a comparison case<input type="search" aria-label="Find a comparison case" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Case ID, question or module"/></label>
      <label className="ed-control">Refined quotation support<select aria-label="Refined quotation support" value={support} onChange={e=>setSupport(e.target.value)}><option value="all">All judgments</option><option value="supported">Fully supported</option><option value="partially_supported">Partially supported</option><option value="unsupported">Unsupported</option><option value="uncertain">Uncertain</option></select></label>
    </div>
    <p role="status" className="ed-count">{rows.length} of {cases.length} paired claims</p>
    {!rows.length&&<p className="ed-empty">No cases match your filters.</p>}
    <div className="ed-cases">{rows.map(c=><details className="ed-case ed-quote-case" key={c.case_id+'-'+c.claim_index}>
      <summary><span className="ed-case-title"><small>{c.case_id} · {c.module_code}</small><strong>{c.question}</strong></span><span className="ed-pill">{supportLabel(c.after_support)}</span></summary>
      <div className="ed-case-body">
        <h4>Unchanged generated claim</h4><p className="ed-quote-claim">{c.claim}</p>
        <p className="ed-citation-label">{c.citation_id} · {c.module_code} · {c.document_title}</p>
        <div className="ed-quote-grid">
          <QuoteColumn title="Before quotation" quote={c.before_quote} support={c.before_support} notes={c.before_notes}/>
          <QuoteColumn title="After quotation" quote={c.after_quote} support={c.after_support} notes={c.after_notes}/>
        </div>
        <section className="ed-claim"><h4>Unchanged full source excerpt</h4><blockquote>{c.source_excerpt}</blockquote></section>
      </div>
    </details>)}</div>
    <details className="ed-disclosure ed-quote-provenance"><summary>Comparison provenance and limitations</summary>
      <p>{comparison.limitations}</p>
      <dl><dt>Dataset SHA-256</dt><dd className="ed-hash">{comparison.dataset_sha256}</dd><dt>Corpus SHA-256</dt><dd className="ed-hash">{comparison.corpus_sha256}</dd><dt>Chunk snapshot SHA-256</dt><dd className="ed-hash">{comparison.chunk_snapshot_sha256}</dd>
        <dt>Baseline run</dt><dd className="ed-hash">{provenance.baseline_run_id}<br/>Git: {provenance.baseline_git_head}<br/>Report SHA-256: {provenance.input_sha256.base_report}</dd>
        <dt>Refined run</dt><dd className="ed-hash">{provenance.refined_run_id}<br/>Git: {provenance.refined_git_head}<br/>Report SHA-256: {provenance.input_sha256.refined_report}</dd>
        <dt>Comparison report</dt><dd className="ed-hash">{comparison.comparison_report_path}<br/>SHA-256: {comparison.comparison_report_sha256}</dd>
      </dl>
    </details>
  </section>
}
