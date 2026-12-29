import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchCatalogue, sourceLabel } from '../lib/moduleExplorer.js';
import { askRag, describeAbstention, MAX_QUESTION, validateQuestion } from '../lib/ragAssistant.js';
import './ragAssistant.css';

const examples = [
  'How can I find relevant passages and ground answers in cited evidence?',
  'Which two approaches to constructing SQL queries are compared in the database exercise?',
  'Which two API failure cases should a developer test in the REST API exercise?',
  'How does Rust ownership and borrowing prevent dangling references?'
];

function Diagnostics({ result }) {
  const d = result.diagnostics;
  const seconds = ms => (ms / 1000).toFixed(2) + ' s';
  return (
    <details className="rag-diagnostics">
      <summary>Request diagnostics</summary>
      <dl>
        <div><dt>Candidate passages</dt><dd>{d.candidate_count}</dd></div>
        <div><dt>Selected passages</dt><dd>{d.selected_count}</dd></div>
        <div><dt>Retrieval &amp; context</dt><dd>{seconds(d.retrieval_ms)}</dd></div>
        <div><dt>Model called</dt><dd>{d.model_called ? 'Yes' : 'No'}</dd></div>
        <div><dt>Generation</dt><dd>{d.generation_ms === null ? 'Not called' : seconds(d.generation_ms)}</dd></div>
        <div><dt>Total response time</dt><dd>{seconds(d.total_ms)}</dd></div>
        <div><dt>Token usage</dt><dd>{d.usage ? d.usage.total_tokens + ' total (' + d.usage.prompt_tokens + ' prompt / ' + d.usage.completion_tokens + ' completion)' : 'Not available'}</dd></div>
        <div><dt>Model</dt><dd>{d.model || 'Not called'}</dd></div>
        <div><dt>Request ID</dt><dd>{result.request_id}</dd></div>
      </dl>
    </details>
  );
}

function Answer({ response }) {
  return <>
    <div className="rag-review">
      <strong>Human review required</strong>
      <p>Source identity and quoted text were checked. The server may select a more lexically relevant quotation from the same cited passage. This does not prove factual correctness or semantic support.</p>
    </div>
    <ol className="rag-claims">
      {response.claims.map((claim, index) => <li key={index}>
        <p>{claim.text} <a className="rag-cite" href={'#rag-source-' + claim.citation_id} aria-label={'Read citation ' + claim.citation_id}>{claim.citation_id}</a></p>
        <blockquote>{claim.quote}</blockquote>
      </li>)}
    </ol>
    <h3 className="rag-section-heading">Cited sources ({response.citations.length})</h3>
    <div className="rag-sources">
      {response.citations.map(source => <article key={source.id} id={'rag-source-' + source.id} tabIndex={-1} className="rag-source">
        <div className="rag-source-top"><span>{source.id} · {source.module_code}</span><span>{sourceLabel(source.source_system)}</span></div>
        <h4>{source.module_title}</h4>
        <p>{source.document_title} · Revision {source.document_revision} · Chunk {source.chunk_index + 1}</p>
        <blockquote>{source.excerpt}</blockquote>
        <details>
          <summary>Source identity</summary>
          <dl>
            <div><dt>Document</dt><dd>{source.document_id}</dd></div>
            <div><dt>Chunk</dt><dd>{source.chunk_id}</dd></div>
            <div><dt>Content SHA-256</dt><dd>{source.document_sha256}</dd></div>
          </dl>
        </details>
      </article>)}
    </div>
  </>;
}

export default function RagAssistant({ api }) {
  const [params] = useSearchParams();
  const [scope, setScope] = useState(() => params.get('module') || '');
  const [catalogue, setCatalogue] = useState(null);
  const [catalogueError, setCatalogueError] = useState(false);
  const [retryCatalogue, setRetryCatalogue] = useState(0);
  const [question, setQuestion] = useState('');
  const [inputError, setInputError] = useState('');
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(null);
  const [response, setResponse] = useState(null);
  const [error, setError] = useState(null);
  const active = useRef(null);
  const pageHeading = useRef(null);
  const resultHeading = useRef(null);
  const questionInput = useRef(null);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'RAG Learning Assistant | SkillTrackr';
    pageHeading.current?.focus({ preventScroll: true });
    return () => { document.title = previousTitle; active.current?.abort(); active.current = null; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogueError(false);
    fetchCatalogue(api, controller.signal).then(data => {
      if (!controller.signal.aborted) setCatalogue(data.items);
    }).catch(() => {
      if (!controller.signal.aborted) setCatalogueError(true);
    });
    return () => controller.abort();
  }, [api, retryCatalogue]);

  const scopeItem = catalogue?.find(item => item.module_id === scope);
  const blockedScope = Boolean(scope && !scopeItem);

  async function submit(event) {
    event.preventDefault();
    if (active.current) return;
    let input;
    try {
      if (blockedScope) throw new Error('Choose an available module or the full catalogue.');
      input = validateQuestion(question, scope || null);
    } catch (err) {
      setInputError(err.message);
      if (!blockedScope) questionInput.current?.focus();
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 240000);
    setInputError(''); setPending(true); setResponse(null); setError(null);
    setAttempt({ question: input.question, scope: scopeItem ? scopeItem.module_code + ' — ' + scopeItem.title : 'Full catalogue' });
    try {
      const result = await askRag(api, input.question, input.moduleId, controller.signal);
      if (active.current === controller && !controller.signal.aborted) setResponse(result);
    } catch (err) {
      if (active.current === controller && (!controller.signal.aborted || timedOut)) {
        setError(timedOut ? 'The request timed out. The server may still be completing it; wait before retrying.' : err.message);
      }
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) { active.current = null; setPending(false); }
    }
  }

  useEffect(() => {
    if (!pending && (response || error)) resultHeading.current?.focus();
  }, [pending, response, error]);

  const count = Array.from(question).length;
  const status = pending ? 'Retrieving evidence and generating an answer locally. This can take a minute or more.' :
    error ? 'Request failed. No answer was released.' :
    response?.status === 'answered' ? 'Answer available. Human review is required.' :
    response ? 'Insufficient evidence. No answer was released.' : '';

  return (
    <main className="rag-page">
      <div className="rag-wrap">
        <header className="rag-header">
          <div>
            <h1 ref={pageHeading} tabIndex={-1}>RAG Learning Assistant</h1>
            <p>Ask questions about learning modules and inspect the evidence behind each generated answer.</p>
          </div>
          <Link className="rag-link" to="/modules">Browse Module Explorer →</Link>
        </header>
        <aside className="rag-notice">
          <strong>Private local demo · Synthetic catalogue</strong>
          <p>Only use sample educational questions. Do not enter personal information, confidential materials or assessed coursework.</p>
        </aside>
        <div className="rag-layout">
          <section className="rag-panel" aria-labelledby="rag-form-heading">
            <h2 id="rag-form-heading">Ask a question</h2>
            <form onSubmit={submit} noValidate>
              <label htmlFor="rag-scope">Evidence scope</label>
              <select id="rag-scope" value={scope} onChange={event => { setScope(event.target.value); setInputError(''); }} disabled={pending}>
                <option value="">Full catalogue</option>
                {blockedScope && <option value={scope} disabled>{catalogue || catalogueError ? 'Selected module is unavailable' : 'Loading selected module…'}</option>}
                {(catalogue || []).map(item => <option key={item.module_id} value={item.module_id}>{item.module_code} — {item.title}</option>)}
              </select>
              {!catalogue && !catalogueError && <p className="rag-help" role="status">Loading module options…</p>}
              {catalogueError && <div className="rag-help"><p role="alert">Module options could not be loaded. Full catalogue questions remain available.</p><button className="rag-secondary" type="button" disabled={pending} onClick={() => setRetryCatalogue(n => n + 1)}>Retry catalogue</button></div>}
              {blockedScope && catalogue && <p className="rag-help" role="alert">Choose another module or the full catalogue before asking.</p>}
              <label htmlFor="rag-question">Your question</label>
              <textarea id="rag-question" ref={questionInput} value={question} rows={5}
                placeholder="e.g. Which two ways of constructing SQL queries are compared?"
                disabled={pending} onChange={event => { setQuestion(event.target.value); setInputError(''); }}
                aria-invalid={Boolean(inputError)} aria-describedby={'rag-question-help' + (inputError ? ' rag-input-error' : '')} />
              <p id="rag-question-help" className={'rag-help' + (count > MAX_QUESTION ? ' rag-invalid' : '')}>{count}/{MAX_QUESTION} characters</p>
              {inputError && <p id="rag-input-error" className="rag-invalid" role="alert">{inputError}</p>}
              <button type="submit" className="rag-primary" disabled={pending || blockedScope}>{pending ? 'Generating…' : 'Ask assistant'}</button>
              <div className="rag-examples">
                <h3>Try a sample question</h3>
                {examples.map(example => <button type="button" key={example} className="rag-secondary"
                  disabled={pending} onClick={() => { setQuestion(example); setInputError(''); questionInput.current?.focus(); }}>{example}</button>)}
              </div>
            </form>
          </section>
          <section className="rag-panel rag-answer" aria-labelledby="rag-answer-heading">
            <div className="rag-answer-header">
              <h2 id="rag-answer-heading" ref={resultHeading} tabIndex={-1}>Answer &amp; evidence</h2>
              {response && <span className={'rag-state ' + (response.status === 'answered' ? 'rag-state-answer' : 'rag-state-abstain')}>{response.status === 'answered' ? 'Citation checked' : 'Insufficient evidence'}</span>}
            </div>
            <p role="status" aria-live="polite" className="rag-status">{status}</p>
            {attempt && <div className="rag-attempt"><strong>{attempt.question}</strong><p>Scope: {attempt.scope}</p></div>}
            {pending && <div className="rag-progress" aria-hidden="true"><span /></div>}
            {error && <div className="rag-error" role="alert"><strong>Unable to answer</strong><p>{error}</p><button type="button" className="rag-secondary" onClick={() => questionInput.current?.focus()}>Return to question</button></div>}
            {!attempt && <div className="rag-empty"><h3>Ready for your question</h3><p>The assistant retrieves relevant source passages and generates a draft locally. You can inspect quotations and source details before relying on an answer.</p></div>}
            {response?.status === 'answered' && <Answer response={response} />}
            {response?.status === 'insufficient_evidence' && <div className="rag-abstention"><h3>No supported answer</h3><p>{describeAbstention(response.reason)}</p><Link className="rag-link" to="/modules">Explore learning modules</Link></div>}
            {response && <Diagnostics result={response} />}
          </section>
        </div>
      </div>
    </main>
  );
}
