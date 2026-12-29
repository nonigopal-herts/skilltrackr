import React, { useEffect, useState } from 'react'
import historicalSnapshot from '../data/evaluationSnapshot.json'
import technicalSnapshot from '../data/evaluationTechnicalSnapshot.json'
import quoteComparison from '../data/evaluationQuoteComparisonSnapshot.json'
import QuoteComparisonPanel from './QuoteComparisonPanel.jsx'
import { CUTOFFS, MODES, METRICS, percent, millis, label, filterCases, getRanking, getQualityCase } from '../lib/evaluationDashboard.js'
import './evaluationDashboard.css'

const datasets = { technical: technicalSnapshot, historical: historicalSnapshot }
const modeName = mode => ({ keyword: 'Keyword', semantic: 'Semantic', hybrid: 'Hybrid' }[mode])

function Card({ label: title, value, detail, tone = '' }) {
  return <div className={'ed-stat ' + tone}><span>{title}</span><strong>{value}</strong><small>{detail}</small></div>
}

function Bar({ value, name, tone = '' }) {
  return <div className={'ed-meter ' + tone}>
    <span className="ed-meter-track" aria-hidden="true"><span style={{ width: Number.isFinite(value) ? Math.max(0, Math.min(value * 100, 100)) + '%' : '0%' }} /></span>
    <span aria-label={name + ': ' + percent(value)}>{percent(value)}</span>
  </div>
}

function RetrievalPanel({ retrieval }) {
  const [cutoff, setCutoff] = useState(5)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [mode, setMode] = useState('hybrid')
  const rows = filterCases(retrieval.cases, query, category)
  return <section aria-labelledby="ed-retrieval-heading" className="ed-section">
    <div className="ed-section-head">
      <div><h2 id="ed-retrieval-heading">Retrieval benchmark</h2>
        <p>Compare real search rankings across {retrieval.cases.length} labelled queries and {retrieval.measured_requests} measured requests.</p></div>
      <label className="ed-control">Ranking cutoff<select aria-label="Ranking cutoff" value={cutoff} onChange={e => setCutoff(Number(e.target.value))}>
        {CUTOFFS.map(k => <option key={k} value={k}>Top {k}</option>)}
      </select></label>
    </div>
    <div className="ed-comparison">
      {MODES.map(m => {
        const summary = retrieval.summary[m].cutoffs[cutoff]
        return <article key={m} className="ed-mode">
          <h3>{modeName(m)}</h3>
          {METRICS.map(([key, name]) => <div className="ed-metric" key={key}>
            <span>{name}@{cutoff}</span><Bar value={summary[key]} name={modeName(m) + ' ' + name} tone={key === 'no_match_return_rate' ? 'ed-risk' : ''} />
          </div>)}
          <p className="ed-timing">Mean latency <strong>{millis(retrieval.summary[m].latency_ms.mean)}</strong></p>
        </article>
      })}
    </div>
    <p className="ed-note">Precision, recall, MRR and hit rate use {retrieval.summary.hybrid.cutoffs[cutoff].positive_cases} positive cases. No-match return rate uses {retrieval.summary.hybrid.cutoffs[cutoff].no_match_cases} unsupported queries; returning results is undesirable. Latency is measured per full request, not per cutoff. High recall alone is not enough.</p>
    <details className="ed-disclosure"><summary>Metric definitions</summary><dl>{METRICS.map(([key, name, detail]) => <React.Fragment key={key}><dt>{name}</dt><dd>{detail}.</dd></React.Fragment>)}</dl></details>
    <h3 className="ed-subhead">Inspect ranked results</h3>
    <div className="ed-filters">
      <label className="ed-control ed-grow">Find a retrieval case<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Query, case ID or expected module" /></label>
      <label className="ed-control">Case category<select aria-label="Case category" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="all">All categories</option>{[...new Set(retrieval.cases.map(c => c.category))].map(c => <option key={c} value={c}>{label(c)}</option>)}
      </select></label>
      <label className="ed-control">Search method<select aria-label="Search method" value={mode} onChange={e => setMode(e.target.value)}>{MODES.map(m => <option key={m} value={m}>{modeName(m)}</option>)}</select></label>
    </div>
    <p className="ed-count" role="status">{rows.length} of {retrieval.cases.length} retrieval cases</p>
    {!rows.length && <p className="ed-empty">No cases match your filters.</p>}
    <div className="ed-cases">{rows.map(c => {
      const metrics = c.methods[mode].metrics[cutoff]
      const ranking = getRanking(c, mode, cutoff)
      return <details className="ed-case" key={c.id}>
        <summary><span className="ed-case-title"><small>{c.id} · {label(c.category)}</small><strong>{c.query}</strong></span>
          <span className="ed-pill">{c.relevant_module_codes.length ? metrics.relevant_found + '/' + c.relevant_module_codes.length + ' relevant found' : ranking.length + ' returned (no match)'}</span></summary>
        <div className="ed-case-body">
          <p><strong>Expected modules:</strong> {c.relevant_module_codes.join(', ') || 'None'}</p>
          <p><strong>{modeName(mode)} · top {cutoff}</strong> · {millis(c.methods[mode].latency_ms)}</p>
          <p>Precision {percent(metrics.precision)} · Recall {percent(metrics.recall)}</p>
          {!ranking.length ? <p>No results returned.</p> : <ol className="ed-ranking">{ranking.map(r => <li key={r.code}><span>{r.code}</span><span className={'ed-pill ' + (r.relevant ? 'ed-good' : '')}>{r.relevant ? 'Labelled relevant' : 'Not labelled relevant'}</span></li>)}</ol>}
        </div>
      </details>
    })}</div>
  </section>
}

function QualityPanel({ rag, quality }) {
  const rs = rag.summary, qs = quality.summary
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const rows = filterCases(rag.cases, query, status, 'observed_status')
  return <section aria-labelledby="ed-rag-heading" className="ed-section">
    <h2 id="ed-rag-heading">RAG answer evaluation</h2>
    <p>Observed answer behaviour and structural citation verification are measured separately from preliminary semantic judgments.</p>
    <div className="ed-stats">
      <Card label="Status matches" value={rs.status_matches + '/' + rs.cases} detail="Expected answer or abstention" />
      <Card label="Verified citations" value={rs.structurally_verified_answers + '/' + rs.answered_payloads} detail="Answered payloads, structural checks" />
      <Card label="Unsupported abstention" value={rs.unsupported_abstained + '/' + rs.expected_unsupported} detail="Unsupported test questions" />
      <Card label="Mean response time" value={millis(rs.mean_latency_ms)} detail={rs.total_observed_tokens + ' actual tokens across ' + rs.measured_token_usage_cases + ' responses'} />
    </div>
    <div className="ed-quality">
      <div><h3>Semantic quality review</h3><p className="ed-alert">AI-assisted preliminary assessment — human review pending. Not independent academic validation.</p></div>
      <div className="ed-quality-bars">
        {[
          ['Fully met rubrics', qs.rubric_outcomes.fully_met, qs.reviewed_answer_count],
          ['Rubric criteria met', qs.criterion_decisions.met, qs.rubric_criterion_count],
          ['Claims supported by full excerpt', qs.excerpt_support.supported, qs.reviewed_claim_count],
          ['Claims supported by selected quotation', qs.quotation_support.supported, qs.reviewed_claim_count],
        ].map(([name, n, d]) => <div className="ed-metric" key={name}><span>{name} <strong>{n}/{d}</strong></span><Bar name={name} value={d ? n / d : null} /></div>)}
      </div>
      <p className="ed-note">Only fully supported claims count. The review covers {qs.reviewed_answer_count} answers and {qs.reviewed_claim_count} claims; abstained questions are excluded. Semantic correctness and groundedness rates are not human-scored. These are not production accuracy estimates.</p>
    </div>
    <h3 className="ed-subhead">Inspect answers and source evidence</h3>
    <div className="ed-filters">
      <label className="ed-control ed-grow">Find a RAG case<input type="search" placeholder="Question or case ID" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label className="ed-control">Observed response<select aria-label="Observed response" value={status} onChange={e => setStatus(e.target.value)}><option value="all">All responses</option>{Object.keys(rs.observed).filter(k => rs.observed[k] > 0).map(k => <option key={k} value={k}>{label(k)}</option>)}</select></label>
    </div>
    <p className="ed-count" role="status">{rows.length} of {rag.cases.length} RAG cases</p>
    {!rows.length && <p className="ed-empty">No cases match your filters.</p>}
    <div className="ed-cases">{rows.map(c => {
      const review = getQualityCase(quality.cases, c.case_id)
      return <details key={c.case_id} className="ed-case">
        <summary><span className="ed-case-title"><small>{c.case_id} · {label(c.category)}</small><strong>{c.question}</strong></span><span className="ed-pill">{label(c.observed_status)}</span></summary>
        <div className="ed-case-body">
          <dl className="ed-facts"><div><dt>Expected</dt><dd>{label(c.expected_status)}</dd></div><div><dt>Observed</dt><dd>{label(c.observed_status)}</dd></div><div><dt>Module scope</dt><dd>{c.scope_module_code || 'All modules'}</dd></div><div><dt>Latency</dt><dd>{millis(c.latency_ms)}</dd></div><div><dt>Model called</dt><dd>{c.model_called === null ? 'Not recorded' : c.model_called ? 'Yes' : 'No'}</dd></div><div><dt>Structural citation check</dt><dd>{c.citation_check === null ? 'Not applicable' : c.citation_check ? 'Passed' : 'Failed'}</dd></div></dl>
          {c.reason && <p><strong>Abstention / error reason:</strong> {label(c.reason)}</p>}
          {c.reference_answer && <div className="ed-reference"><h4>Expected reference answer</h4><p>{c.reference_answer}</p></div>}
          {c.claims.map((claim, i) => {
            const citation = c.citations.find(x => x.id === claim.citation_id)
            const decision = review?.claim_reviews[i]
            return <article className="ed-claim" key={i}><h4>Generated claim {i + 1}</h4><p>{claim.text}</p>
              <p className="ed-citation-label">{citation.id} · {citation.module_code} · {citation.document_title} · revision {citation.document_revision} / chunk {citation.chunk_index}</p>
              <h5>Selected quotation</h5><blockquote>{claim.quote}</blockquote>
              <h5>Full retrieved excerpt</h5><blockquote>{citation.excerpt}</blockquote>
              {decision && <div className="ed-judgment"><strong>AI-assisted claim review</strong><p>Excerpt: {label(decision.excerpt_support)} · Quotation: {label(decision.quotation_support)} · Relevance: {label(decision.relevance)}</p><p>{decision.notes}</p></div>}
            </article>
          })}
          {review && <div className="ed-reference"><h4>Preliminary rubric review — {review.criteria_met}/{review.criteria_total} criteria met</h4>
            <ol className="ed-rubric">{c.rubric.map((criterion, i) => <li key={i}><strong>{criterion}</strong><span>{label(review.criterion_reviews[i].decision)} — {review.criterion_reviews[i].notes}</span></li>)}</ol><p>{review.notes}</p>
          </div>}
          {!review && <p>No semantic answer review applies to this response.</p>}
        </div>
      </details>
    })}</div>
  </section>
}

export default function EvaluationDashboard() {
  const [view, setView] = useState('retrieval')
  const [dataset, setDataset] = useState('technical')
  const { retrieval, rag, quality, provenance } = datasets[dataset]
  const rs = rag.summary, qs = quality.summary
  const changeDataset = next => {
    setDataset(next)
    if (next === 'historical' && view === 'comparison') setView('rag')
  }
  useEffect(() => {
    const previousTitle = document.title
    document.title = 'AI Evaluation Lab | SkillTrackr'
    return () => { document.title = previousTitle }
  }, [])
  return <main className="evaluation-dashboard">
    <header className="ed-header">
      <div><h1>AI Evaluation Lab</h1><p>Inspect real local benchmarks, evidence quality and limitations across the educational catalogue.</p></div>
      <span className="ed-pill">Saved evaluation · Synthetic data</span>
    </header>
    <section className="ed-section ed-dataset" aria-label="Dataset selection">
      <label className="ed-control">Evaluation dataset
        <select aria-label="Evaluation dataset" value={dataset} onChange={e => changeDataset(e.target.value)}>
          <option value="technical">Technical questions · v2.0.0</option>
          <option value="historical">Original benchmark · v1.0.0</option>
        </select>
      </label>
      <p className="ed-note">Original and technical datasets have different questions; their scores are not a controlled before-and-after comparison. The technical quotation improvement view compares two runs on the same dataset.</p>
    </section>
    {view !== 'comparison' && <div className="ed-stats ed-overview">
      <Card label="Catalogue" value={provenance.corpus.modules + ' modules'} detail={provenance.corpus.documents + ' documents · ' + provenance.corpus.chunks + ' embedded chunks'} />
      <Card label="Hybrid Recall@5" value={percent(retrieval.summary.hybrid.cutoffs['5'].recall)} detail={retrieval.summary.hybrid.cutoffs['5'].positive_cases + ' positive test queries'} />
      <Card label="RAG status matches" value={rs.status_matches + '/' + rs.cases} detail="Behaviour, not answer accuracy" />
      <Card label={dataset === 'technical' ? "Baseline quotation support" : "Quotation support"} value={qs.quotation_support.supported + '/' + qs.reviewed_claim_count} detail="AI-assisted · human review pending" tone="ed-attention" />
    </div>}
    <fieldset className="ed-switch"><legend className="ed-sr">Evaluation view</legend>
      <label><input type="radio" name="evaluation-view" value="retrieval" checked={view === 'retrieval'} onChange={() => setView('retrieval')} />Retrieval benchmark</label>
      <label><input type="radio" name="evaluation-view" value="rag" checked={view === 'rag'} onChange={() => setView('rag')} />RAG &amp; semantic quality</label>
      {dataset === 'technical' && <label><input type="radio" name="evaluation-view" value="comparison" checked={view === 'comparison'} onChange={() => setView('comparison')} />Quotation improvement</label>}
    </fieldset>
    {view === 'retrieval' ? <RetrievalPanel key={'retrieval-' + dataset} retrieval={retrieval} /> : view === 'comparison' ? <QuoteComparisonPanel key="quote-comparison" comparison={quoteComparison} /> : <QualityPanel key={'rag-' + dataset} rag={rag} quality={quality} />}
    {view !== 'comparison' && <details key={'provenance-' + dataset} className="ed-section ed-provenance"><summary>Report provenance and limitations</summary>
      <p>This is a read-only snapshot of executed local evaluations, not a live monitor. Results are specific to a small synthetic test dataset; no actual student data or independent academic validation.</p>
      <dl><dt>Dataset</dt><dd>{provenance.dataset_id} v{provenance.dataset_version}</dd><dt>Dataset SHA-256</dt><dd className="ed-hash">{provenance.dataset_sha256}</dd><dt>Corpus SHA-256</dt><dd className="ed-hash">{provenance.corpus.corpus_sha256}</dd>
      {['retrieval', 'rag', 'quality'].map(key => <React.Fragment key={key}><dt>{label(key)} report</dt><dd className="ed-hash">{provenance[key].path}<br />{provenance[key].generated_at_utc}<br />Run: {provenance[key].run_id || provenance[key].source_run_id}<br />SHA-256: {provenance[key].sha256}</dd></React.Fragment>)}</dl>
    </details>}
  </main>
}
