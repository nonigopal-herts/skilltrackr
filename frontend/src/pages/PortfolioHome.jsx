import React, {useEffect} from 'react'
import {Link} from 'react-router-dom'
import './portfolioHome.css'

const modules = [
  {path:'/modules', name:'Module Explorer', tag:'Discovery', description:'Search a synthetic educational archive by keywords, meaning or both. Inspect the source evidence and ranking behind each match.', capabilities:'PostgreSQL full-text search · pgvector · reciprocal rank fusion'},
  {path:'/assistant', name:'Learning Assistant', tag:'Grounded AI', description:'Ask a question using the module archive. Inspect cited passages, or see an explicit refusal when evidence is insufficient.', capabilities:'Local language model · bounded context · citation validation'},
  {path:'/evaluation', name:'AI Evaluation Lab', tag:'Quality & evidence', description:'Explore recorded retrieval and answer evaluations, including no-match behavior, citation checks and preliminary semantic review.', capabilities:'Versioned evaluation dataset · measured metrics · limitations'},
  {path:'/review', name:'Human Review', tag:'Human oversight', description:'Authorised reviewers inspect preserved answers and source passages, then approve, correct or reject with a recorded rationale.', capabilities:'Reviewer access control · immutable originals · decision history'},
  {path:'/canvas', name:'Canvas Integration', tag:'LMS integration', description:'Inspect content imported from a local Canvas-style REST mock, with sync history, page revisions and a separate unpublished staging area.', capabilities:'Paginated REST client · revision-controlled staging · source hashes'},
]

export default function PortfolioHome(){
  useEffect(()=>{
    const previous=document.title
    document.title='SkillTrackr | Educational Technology Portfolio'
    return ()=>{document.title=previous}
  },[])
  return <main className="pf-home" id="portfolio-main">
    <header className="pf-hero">
      <div className="pf-hero-copy">
        <p className="pf-kicker">SkillTrackr · MSc dissertation extension</p>
        <h1>Educational technology, grounded in evidence.</h1>
        <p className="pf-intro">An applied full-stack learning technology portfolio, extending a career-switcher course recommendation project into educational search, responsible AI, evaluation, human oversight and LMS integration.</p>
        <div className="pf-actions">
          <Link className="pf-primary" to="/modules">Explore learning modules</Link>
          <Link className="pf-secondary" to="/evaluation">Inspect evaluation evidence</Link>
        </div>
      </div>
      <aside className="pf-mode" aria-label="Demo scope">
        <p className="pf-mode-label">Local research and portfolio demo</p>
        <dl><div><dt>Learning content</dt><dd>Synthetic educational archive</dd></div><div><dt>AI inference</dt><dd>Local embedding and language models</dd></div><div><dt>LMS connection</dt><dd>Canvas-style mock API only</dd></div><div><dt>Review status</dt><dd>Independent human assessment pending</dd></div></dl>
      </aside>
    </header>
    <section className="pf-section" aria-labelledby="pf-modules-title">
      <div className="pf-section-heading"><h2 id="pf-modules-title">Explore the five educational tools</h2><p>Open each tool to inspect its working interface and available evidence.</p></div>
      <div className="pf-grid">
        {modules.map((module)=><article className="pf-card" key={module.path}>
          <p className="pf-tag">{module.tag}</p>
          <h3><Link className="pf-card-link" to={module.path}>{module.name}<span aria-hidden="true"> →</span></Link></h3>
          <p>{module.description}</p>
          <p className="pf-stack">{module.capabilities}</p>
        </article>)}
        <article className="pf-card pf-original">
          <p className="pf-tag">Original dissertation</p>
          <h3><Link className="pf-card-link" to="/courses">Career course recommendations<span aria-hidden="true"> →</span></Link></h3>
          <p>The original course directory, account and CV-driven career recommendation workflow remain available. Use fictional demo information only.</p>
          <div className="pf-original-links"><Link to="/login">Sign in</Link><Link to="/register">Create demo account</Link></div>
        </article>
      </div>
    </section>
    <section className="pf-boundaries" aria-labelledby="pf-boundaries-title">
      <h2 id="pf-boundaries-title">What this prototype demonstrates — and what it does not</h2>
      <p>These tools demonstrate local software engineering and evaluated synthetic examples. Citation checks confirm source identity and quotation occurrence, not factual correctness. Evaluation is preliminary, and there is no institutional Canvas connection, LTI deployment, production security accreditation or demonstrated learning impact.</p>
      <p>Keep the demo private. Do not enter real CVs, student records or confidential information.</p>
    </section>
  </main>
}
