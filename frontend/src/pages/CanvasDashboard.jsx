import React,{useEffect,useState} from 'react'
import {canvasRequest,stagePath,stageLabel,syncChanged} from '../lib/canvasStage.js'
import './canvasDashboard.css'

const dateLabel=value=>value?new Date(value).toLocaleString('en-GB'):'Not recorded'
const changeLabels={modules_created:'Modules created',modules_updated:'Modules updated',modules_retired:'Modules retired',documents_created:'Documents created',documents_revised:'Documents revised',documents_retired:'Documents retired'}

function Stat({name,value,detail}){return <div className="cv-stat"><span>{name}</span><strong>{value}</strong><small>{detail}</small></div>}

function SyncHistory({runs}) {
  const latest=runs[0]
  if(!latest)return <section className="cv-card"><h2>Synchronisation history</h2><p>No successful sync has been recorded. Run the local sync command and refresh.</p></section>
  const s=latest.source_stats
  return <section className="cv-card cv-sync" aria-labelledby="cv-sync-title">
    <div className="cv-section-head"><div><h2 id="cv-sync-title">Latest successful synchronisation</h2><p className="cv-muted">{dateLabel(latest.completed_at)}</p></div>
      <span className="cv-pill">{syncChanged(latest)===0?'No content changes':'Content reconciled'}</span></div>
    <div className="cv-sync-grid">
      <Stat name="Mock HTTP requests" value={s.http_requests} detail="Actual local REST requests"/>
      <Stat name="Eligible modules" value={s.modules_importable} detail={s.modules_skipped+' unpublished / inactive modules excluded'}/>
      <Stat name="Eligible pages" value={s.documents_importable} detail={s.unpublished_items_skipped+s.unpublished_pages_skipped+' unpublished items / pages excluded'}/>
      <Stat name="Other item types" value={s.non_page_items_skipped} detail="Skipped, not fetched"/>
    </div>
    <dl className="cv-changes">{Object.entries(changeLabels).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{latest[key]}</dd></div>)}</dl>
    <p className="cv-small cv-hash">Snapshot SHA-256: {latest.content_sha256}</p>
    <details className="cv-disclosure"><summary>Recent successful sync runs ({runs.length})</summary>
      {runs.map(run=><article className="cv-run" key={run.run_id}><strong>{dateLabel(run.completed_at)}</strong><span>{syncChanged(run)===0?'No content changes':syncChanged(run)+' recorded changes'}</span><p className="cv-hash">Run {run.run_id}</p><p className="cv-hash">Content SHA-256: {run.content_sha256}</p><dl className="cv-changes">{Object.entries(changeLabels).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{run[key]}</dd></div>)}</dl></article>)}
    </details>
  </section>
}

function ModuleDetail({module}) {
  return <article className="cv-card cv-detail" aria-labelledby="cv-module-title">
    <div className="cv-section-head"><div><p className="cv-small">{module.module_code} · {module.course_name}</p><h2 id="cv-module-title">{module.title}</h2></div><span className="cv-pill">{stageLabel(module.is_present)}</span></div>
    <dl className="cv-facts"><div><dt>Canvas course ID</dt><dd>{module.course_id}</dd></div><div><dt>Canvas module ID</dt><dd>{module.canvas_module_id}</dd></div><div><dt>Current pages</dt><dd>{module.current_document_count}</dd></div><div><dt>All page revisions</dt><dd>{module.revision_count}</dd></div></dl>
    <p className="cv-note">Synthetic content is staged for inspection. It is not published to the Module Explorer or used by RAG retrieval.</p>
    <h3>Page documents and revisions</h3>
    {module.documents.length===0?<p>No page documents have been imported for this module.</p>:module.documents.map(doc=>
      <details key={doc.document_id} className="cv-document"><summary><span><strong>{doc.title}</strong><small>{doc.source_key} · Revision {doc.revision}</small></span><span className="cv-pill">{doc.is_current?'Current revision':'Retired revision'}</span></summary>
        <div className="cv-document-body"><h4>Extracted plain text</h4><p className="cv-content">{doc.body_text}</p>
          <p className="cv-hash">Source API path: {doc.source_path}</p><p className="cv-hash">Content SHA-256: {doc.content_sha256}</p><p className="cv-small">Imported {dateLabel(doc.created_at)}</p></div>
      </details>)}
    {module.revision_count>module.documents.length&&<p>Showing the first {module.documents.length} revision records.</p>}
    <details className="cv-disclosure"><summary>Source identity</summary><p className="cv-hash">{module.source_external_id}</p><p className="cv-hash">Archive module UUID: {module.module_id}</p></details>
  </article>
}

export default function CanvasDashboard(){
  const [overview,setOverview]=useState(null),[overviewError,setOverviewError]=useState('')
  const [query,setQuery]=useState(''),[applied,setApplied]=useState(''),[status,setStatus]=useState('present')
  const [version,setVersion]=useState(0),[items,setItems]=useState([]),[listStatus,setListStatus]=useState('loading'),[listError,setListError]=useState('')
  const [selected,setSelected]=useState(null),[detail,setDetail]=useState(null),[detailStatus,setDetailStatus]=useState('idle'),[detailError,setDetailError]=useState('')
  useEffect(()=>{const previous=document.title;document.title='Canvas Integration | SkillTrackr';return()=>{document.title=previous}},[])
  useEffect(()=>{
    const controller=new AbortController();setOverviewError('')
    canvasRequest('/overview',controller.signal).then(data=>{if(!controller.signal.aborted)setOverview(data)}).catch(e=>{
      if(!controller.signal.aborted){setOverview(null);setOverviewError(e.message)}
    })
    return()=>controller.abort()
  },[version])
  useEffect(()=>{
    const controller=new AbortController();setItems([]);setListStatus('loading');setListError('')
    canvasRequest(stagePath(applied,status),controller.signal).then(data=>{
      if(controller.signal.aborted)return
      setItems(data.items);setListStatus('ready');setSelected(old=>data.items.some(m=>m.module_id===old)?old:(data.items[0]?.module_id||null))
    }).catch(e=>{if(!controller.signal.aborted){setListError(e.message);setListStatus('error');setSelected(null);setDetail(null)}})
    return()=>controller.abort()
  },[applied,status,version])
  useEffect(()=>{
    setDetail(null);setDetailError('')
    if(!selected){setDetailStatus('idle');return}
    const controller=new AbortController();setDetailStatus('loading')
    canvasRequest('/modules/'+encodeURIComponent(selected),controller.signal).then(data=>{if(!controller.signal.aborted){setDetail(data);setDetailStatus('ready')}})
      .catch(e=>{if(!controller.signal.aborted){setDetailError(e.message);setDetailStatus('error')}})
    return()=>controller.abort()
  },[selected,version])
  function changeSearch(value,nextStatus){
    if(value===applied&&nextStatus===status)return
    setApplied(value);setStatus(nextStatus);setItems([]);setListStatus('loading');setSelected(null);setDetail(null)
  }
  return <main className="canvas-dashboard">
    <header className="cv-header"><div><h1>Canvas Integration</h1><p>Inspect the synthetic LMS import, source pages and synchronisation history.</p></div><span className="cv-pill">Local mock · Read-only staging</span></header>
    <div className="cv-toolbar"><p>Data was fetched from the local Canvas-style REST mock. No institutional connection, student data or automatic publication.</p><button type="button" onClick={()=>setVersion(n=>n+1)}>Refresh staging</button></div>
    {overviewError?<p role="alert" className="cv-error">{overviewError}</p>:overview?
      <><div className="cv-stats"><Stat name="Courses" value={overview.summary.courses} detail="With present staged modules"/><Stat name="Staged modules" value={overview.summary.staged_modules} detail={overview.summary.retired_modules+' retired modules'}/><Stat name="Current page documents" value={overview.summary.current_documents} detail="Unpublished archive content"/><Stat name="Page revisions" value={overview.summary.total_revisions} detail="Includes revision history"/></div>
      <SyncHistory runs={overview.runs}/></>:<p role="status">Loading synchronisation overview…</p>}
    <div className="cv-layout">
      <section className="cv-card cv-list" aria-labelledby="cv-list-title"><h2 id="cv-list-title">Staged content</h2>
        <form onSubmit={e=>{e.preventDefault();changeSearch(query.trim(),status)}}>
          <label>Search staged content<input aria-label="Search staged content" type="search" maxLength={150} value={query} onChange={e=>setQuery(e.target.value)} placeholder="e.g. keyboard focus"/></label>
          <div className="cv-actions"><button className="cv-primary" type="submit">Search</button><button type="button" onClick={()=>{setQuery('');changeSearch('',status)}}>Clear search</button></div>
          <div className="cv-actions" role="group" aria-label="Technical search examples"><span className="cv-small">Try:</span>{['keyboard focus','retrieval relevance','missing values'].map(example=><button key={example} type="button" onClick={()=>{setQuery(example);changeSearch(example,status)}}>{example}</button>)}</div>
        </form>
        <label>Staging status<select aria-label="Staging status" value={status} onChange={e=>changeSearch(applied,e.target.value)}><option value="present">Present</option><option value="retired">Retired</option><option value="all">All records</option></select></label>
        {listStatus==='loading'?<p role="status">Loading stage…</p>:listStatus==='error'?<p role="alert" className="cv-error">{listError}</p>:<>
          <p role="status" className="cv-small">{items.length} module{items.length!==1?'s':''} found</p>
          {items.length===0?<p>No staged modules match this search.</p>:<ul>{items.map(item=><li key={item.module_id}><button className="cv-item" aria-pressed={selected===item.module_id} onClick={()=>{if(selected!==item.module_id){setSelected(item.module_id);setDetail(null)}}}><small>{item.module_code} · {item.course_name}</small><strong>{item.title}</strong><span>{item.current_document_count} current page{item.current_document_count!==1?'s':''} · {stageLabel(item.is_present)}</span></button></li>)}</ul>}
        </>}
      </section>
      {detailStatus==='loading'?<section className="cv-card"><p role="status">Loading module documents…</p></section>:detailStatus==='error'?<section className="cv-card"><p role="alert" className="cv-error">{detailError}</p></section>:detail?<ModuleDetail key={detail.module_id} module={detail}/>:<section className="cv-card">Select a staged module to inspect its pages.</section>}
    </div>
  </main>
}
