import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  SEARCH_MODES, fetchCatalogue, fetchSearch, fetchDetail, filterRankedItems,
  formatDuration, formatScore, safeSourceUrl, sourceLabel, validateSearch
} from '../lib/moduleExplorer.js';
import './moduleExplorer.css';

const suggestions = ['parameterised SQL', 'REST API pagination', 'keyboard navigation', 'API access control', 'semantic search'];
const browseRequest = { kind: 'catalogue' };

function SourceLink({ url }) {
  const valid = safeSourceUrl(url);
  return valid ? <a className="me-link" href={valid} target="_blank" rel="noopener noreferrer">Open source (new tab)</a> : null;
}

function Skills({ items }) {
  if (!Array.isArray(items) || !items.length) return null;
  return <ul className="me-skills" aria-label="Skills">{items.map((skill, index) => <li key={index}>{skill}</li>)}</ul>;
}

function Scores({ item, mode }) {
  if (!mode) return null;
  return (
    <dl className="me-scores" aria-label="Retrieval scores">
      {mode === 'hybrid' && <>
        <div><dt>RRF score</dt><dd>{formatScore(item.hybrid_score, 6)}</dd></div>
        <div><dt>Keyword rank</dt><dd>{item.keyword_rank ?? 'Not matched'}</dd></div>
        <div><dt>Semantic rank</dt><dd>{item.semantic_rank ?? 'Not matched'}</dd></div>
      </>}
      {mode === 'keyword' && <div><dt>Keyword score</dt><dd>{formatScore(item.keyword_score)}</dd></div>}
      {mode === 'semantic' && <div><dt>Cosine similarity</dt><dd>{formatScore(item.semantic_score)}</dd></div>}
    </dl>
  );
}

function ModuleCard({ item, rank, mode, selected, onSelect }) {
  return (
    <li className={'me-card' + (selected ? ' me-card-selected' : '')}>
      <div className="me-card-top">
        <span className="me-code">{item.module_code}</span>
        {mode && <span className="me-rank">Rank {rank}</span>}
      </div>
      <h3>{item.title}</h3>
      <div className="me-meta">
        {item.difficulty && <span className="me-level">{item.difficulty}</span>}
        <span>{formatDuration(item.duration_minutes)}</span>
        <span>{sourceLabel(item.source_system)}</span>
      </div>
      <p className="me-description">{item.description || 'No description provided.'}</p>
      <Skills items={item.skills} />
      <Scores item={item} mode={mode} />
      {mode && (item.excerpt && item.document_id ? (
        <div className="me-evidence">
          <p className="me-evidence-label">Retrieved evidence</p>
          <blockquote>{item.excerpt}</blockquote>
          <p className="me-source">{item.document_title || 'Source document'} · Revision {item.document_revision}</p>
          <SourceLink url={item.source_url} />
        </div>
      ) : <p className="me-no-evidence">No source excerpt returned for this match.</p>)}
      <button type="button" id={'module-button-' + item.module_id} className="me-outline"
        aria-controls="module-detail" aria-expanded={selected} aria-label={'View module: ' + item.title}
        onClick={() => onSelect(item)}>
        {selected ? 'Module selected' : 'View module'} <span aria-hidden="true">→</span>
      </button>
    </li>
  );
}

function TextList({ title, items, empty }) {
  return (
    <section className="me-detail-section">
      <h3>{title}</h3>
      {Array.isArray(items) && items.length ? (
        <ul className="me-bullets">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
      ) : <p className="me-muted">{empty}</p>}
    </section>
  );
}

function DetailPanel({ detail, headingRef, onClose, onRetry }) {
  return (
    <aside id="module-detail" className="me-detail" aria-labelledby="module-detail-heading"
      aria-busy={detail?.loading || false}>
      <div className="me-detail-header">
        <h2 id="module-detail-heading" tabIndex={-1} ref={headingRef}>
          {detail ? 'Module details' : 'Explore a module'}
        </h2>
        {detail && <button type="button" className="me-outline me-close" onClick={onClose}>Close</button>}
      </div>
      {!detail ? <p className="me-muted">Select a module to see its learning outcomes, prerequisites and current source documents.</p> : <>
        <p className="me-code">{detail.item.module_code}</p>
        <h3 className="me-detail-title">{detail.item.title}</h3>
        {detail.loading && <p role="status" className="me-muted">Loading module details…</p>}
        {detail.error && <div role="alert" className="me-alert">
          <p>{detail.error}</p>
          <button type="button" className="me-outline" onClick={onRetry}>Retry details</button>
        </div>}
        {detail.data && <>
          <div className="me-meta">
            {detail.data.difficulty && <span className="me-level">{detail.data.difficulty}</span>}
            <span>{formatDuration(detail.data.duration_minutes)}</span>
            <span>{sourceLabel(detail.data.source_system)}</span>
          </div>
          <p className="me-description">{detail.data.description}</p>
          <Link className="me-outline" to={'/assistant?module=' + encodeURIComponent(detail.data.module_id)}>Ask about this module</Link>
          <Skills items={detail.data.skills} />
          <TextList title="Learning outcomes" items={detail.data.learning_outcomes} empty="No outcomes listed." />
          <TextList title="Prerequisites" items={detail.data.prerequisites} empty="No prerequisites listed." />
          <section className="me-detail-section">
            <h3>Source documents ({detail.data.documents.length})</h3>
            {detail.data.documents.length === 0 && <p className="me-muted">No current source documents.</p>}
            {detail.data.documents.map(doc => (
              <details key={doc.document_id} className="me-document">
                <summary>{doc.title}<span className="me-source">Revision {doc.revision}</span></summary>
                <p className="me-document-text">{doc.body_text}</p>
                <SourceLink url={doc.source_url} />
              </details>
            ))}
          </section>
        </>}
      </>}
    </aside>
  );
}

export default function ModuleExplorer({ api }) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('hybrid');
  const [limit, setLimit] = useState(10);
  const [difficulty, setDifficulty] = useState('all');
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(browseRequest);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [inputError, setInputError] = useState('');
  const [detail, setDetail] = useState(null);
  const requestRef = useRef(null);
  const detailRef = useRef(null);
  const headingRef = useRef(null);
  const queryRef = useRef(null);
  const pageHeadingRef = useRef(null);

  const load = useCallback(async (request) => {
    requestRef.current?.abort();
    detailRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setAttempt(request); setLoading(true); setError(null); setResult(null); setDetail(null);
    try {
      const data = request.kind === 'catalogue'
        ? await fetchCatalogue(api, controller.signal)
        : await fetchSearch(api, request.query, request.mode, request.limit, controller.signal);
      if (!controller.signal.aborted) setResult({ ...data, ...request });
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Module Explorer | SkillTrackr';
    pageHeadingRef.current?.focus({ preventScroll: true });
    return () => { document.title = previousTitle; };
  }, []);

  useEffect(() => {
    load(browseRequest);
    return () => { requestRef.current?.abort(); detailRef.current?.abort(); };
  }, [load]);

  async function selectModule(item, moveFocus = true) {
    detailRef.current?.abort();
    const controller = new AbortController();
    detailRef.current = controller;
    setDetail({ item, loading: true, data: null, error: null });
    if (moveFocus) requestAnimationFrame(() => {
      if (!controller.signal.aborted) headingRef.current?.focus();
    });
    try {
      const data = await fetchDetail(api, item.module_id, controller.signal);
      if (!controller.signal.aborted) setDetail({ item, data, loading: false, error: null });
    } catch (err) {
      if (!controller.signal.aborted) setDetail({ item, data: null, loading: false, error: err.message });
    }
  }

  function closeDetail() {
    const id = detail?.item.module_id;
    detailRef.current?.abort();
    setDetail(null);
    requestAnimationFrame(() => {
      const button = document.getElementById('module-button-' + id);
      if (button) button.focus(); else queryRef.current?.focus();
    });
  }

  function submitSearch(value = query, selectedMode = mode, selectedLimit = limit) {
    try {
      const input = validateSearch(value, selectedMode, selectedLimit);
      setInputError(''); setQuery(input.query); setMode(input.mode); setLimit(input.limit);
      load({ kind: 'search', ...input });
    } catch (err) {
      setInputError(err.message);
      queryRef.current?.focus();
    }
  }

  function browse() {
    setQuery(''); setInputError(''); setDifficulty('all');
    load(browseRequest);
  }

  const ranked = filterRankedItems(result?.items || [], difficulty);
  const resultMode = result?.kind === 'search' ? result.mode : null;
  const resultModeLabel = SEARCH_MODES.find(option => option.value === resultMode)?.label;
  const loadingMessage = attempt.kind === 'catalogue' ? 'Loading catalogue…' : 'Searching modules…';
  const status = loading ? loadingMessage : error ? 'Search unavailable.' :
    result ? ranked.length + ' of ' + result.count + ' modules displayed.' : '';

  return (
    <main className="me-page">
      <div className="me-wrap">
        <header className="me-page-header">
          <div>
            <h1 ref={pageHeadingRef} tabIndex={-1}>Module Explorer</h1>
            <p>Find learning modules by topic, skill or meaning, and review the evidence behind the results.</p>
          </div>
          <span className="me-demo">Demo catalogue · Synthetic data</span>
        </header>

        <form className="me-search" onSubmit={event => { event.preventDefault(); submitSearch(); }} aria-label="Search educational modules" noValidate>
          <label htmlFor="module-query" className="me-label">What would you like to learn?</label>
          <div className="me-input-row">
            <input id="module-query" ref={queryRef} type="search" value={query}
              onChange={event => { setQuery(event.target.value); setInputError(''); }}
              placeholder="e.g. REST API pagination" maxLength={300}
              aria-invalid={Boolean(inputError)} aria-describedby={inputError ? 'module-input-error' : undefined} />
            <button className="me-primary" type="submit" disabled={loading}>Search modules</button>
          </div>
          {inputError && <p id="module-input-error" role="alert" className="me-input-error">{inputError}</p>}
          <div className="me-suggestions">
            <span>Try:</span>
            {suggestions.map(text => <button key={text} type="button" className="me-suggestion"
              onClick={() => submitSearch(text)} disabled={loading}>{text}</button>)}
          </div>

          <div className="me-options">
            <fieldset className="me-mode">
              <legend className="me-label">Search method</legend>
              <div className="me-mode-options">
                {SEARCH_MODES.map(option => (
                  <label key={option.value} className="me-mode-option">
                    <input type="radio" name="module-search-mode" value={option.value}
                      checked={mode === option.value} onChange={() => setMode(option.value)} />
                    <span className="me-mode-copy"><strong>{option.label}</strong><small>{option.description}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="me-limit">
              <label htmlFor="module-limit" className="me-label">Result limit</label>
              <select id="module-limit" value={limit} onChange={event => setLimit(Number(event.target.value))}>
                {[5, 10, 15, 25, 50].map(n => <option key={n} value={n}>{n} modules</option>)}
              </select>
            </div>
            <button type="button" className="me-outline me-browse" onClick={browse}>Browse all modules</button>
          </div>
        </form>

        <div className="me-content">
          <section className="me-results" aria-labelledby="module-results-heading">
            <div className="me-result-header">
              <div>
                <h2 id="module-results-heading">{resultMode ? resultModeLabel + ' results' : 'Module catalogue'}</h2>
                {resultMode && <p className="me-result-query">Search: “{result.query}”</p>}
              </div>
              <div className="me-filter">
                <label htmlFor="module-difficulty">Filter displayed modules</label>
                <select id="module-difficulty" value={difficulty} onChange={event => setDifficulty(event.target.value)}>
                  <option value="all">All difficulties</option>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
            </div>
            <p className="me-status" role="status" aria-live="polite">{status}</p>
            {error && <div className="me-alert" role="alert">
              <p>{error.message || 'Unable to load modules.'}</p>
              <div className="me-actions">
                <button type="button" className="me-outline" onClick={() => load(attempt)}>Retry</button>
                {attempt.kind === 'search' && attempt.mode !== 'keyword' && error.code === 'EMBEDDING_UNAVAILABLE' &&
                  <button type="button" className="me-primary" onClick={() => submitSearch(attempt.query, 'keyword', attempt.limit)}>Search with keywords</button>}
              </div>
            </div>}
            {!loading && !error && result && <>
              {resultMode && <p className="me-ranking-note">Scores indicate retrieval relevance, not certainty or learning quality. Review source evidence before using a result.</p>}
              {ranked.length === 0 ? <div className="me-empty">
                <h3>No modules to display</h3>
                <p>{result.count ? 'Try another difficulty filter.' : 'Try different search terms or browse the catalogue.'}</p>
                {result.count ? <button type="button" className="me-outline" onClick={() => setDifficulty('all')}>Clear filter</button>
                  : <button type="button" className="me-outline" onClick={browse}>Browse catalogue</button>}
              </div> : <ul className="me-results-list">
                {ranked.map(({ item, rank }) => <ModuleCard key={item.module_id} item={item} rank={rank} mode={resultMode}
                  selected={detail?.item.module_id === item.module_id} onSelect={selectModule} />)}
              </ul>}
            </>}
          </section>
          <DetailPanel detail={detail} headingRef={headingRef} onClose={closeDetail}
            onRetry={() => detail && selectModule(detail.item, false)} />
        </div>
      </div>
    </main>
  );
}
