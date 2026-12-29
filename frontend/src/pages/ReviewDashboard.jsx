import React, { useEffect, useRef, useState } from 'react'
import { REVIEW_STATES, REVIEW_DATASETS, reviewListPath, stateLabel, reviewRequest, authenticateReviewAccount, makeReviewDecision } from '../lib/reviewQueue.js'
import './reviewDashboard.css'

const dateLabel = value => value ? new Date(value).toLocaleString('en-GB') : 'Not recorded'
const signOut = () => { localStorage.removeItem('token'); window.location.reload() }

function AccountForm() {
  const [mode,setMode] = useState('login'), [email,setEmail] = useState(''), [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false), [error,setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true);setError('')
    try {
      const token = await authenticateReviewAccount(mode,email.trim(),password)
      localStorage.setItem('token',token)
      // Reuse the existing application session and refresh its navigation.
      window.location.reload()
    } catch(e) {setError(e.message);setBusy(false)}
  }
  return <section className="hr-auth hr-card" aria-labelledby="hr-auth-title">
    <h2 id="hr-auth-title">{mode==='login'?'Reviewer sign in':'Create a local demo account'}</h2>
    <p>Only accounts explicitly authorised by the local operator can access the queue. Creating an account does not grant reviewer rights.</p>
    <form onSubmit={submit} className="hr-form">
      <label>Email<input aria-label="Email" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>
      <label>Password<input aria-label="Password" type="password" autoComplete={mode==='login'?'current-password':'new-password'} required minLength={mode==='register'?8:undefined} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
      {error&&<p role="alert" className="hr-error">{error}</p>}
      <button className="hr-primary" disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in':'Create demo account'}</button>
    </form>
    <button type="button" className="hr-link" disabled={busy} onClick={()=>{setMode(mode==='login'?'register':'login');setPassword('');setError('')}}>
      {mode==='login'?'Create a demo account':'Already registered? Sign in'}
    </button>
  </section>
}

function ClaimList({claims,citations,title}) {
  return <section className="hr-claims"><h3>{title}</h3>
    {claims.map((claim,i)=>{
      const cite=citations.find(c=>c.id===claim.citation_id)
      return <article key={i} className="hr-claim"><strong>Claim {i+1} · {claim.citation_id}</strong><p>{claim.text}</p>
        <span className="hr-small">Selected quotation{cite?' · '+cite.module_code:''}</span><blockquote>{claim.quote}</blockquote>
      </article>
    })}
  </section>
}
function Evidence({citations}) {
  return <section><h3>Frozen source evidence</h3><p className="hr-muted">Check whether the passages actually support each claim. An exact quotation alone does not establish semantic correctness.</p>
    {citations.map(c=><details key={c.id} className="hr-cite">
      <summary>{c.id} · {c.module_code} · {c.document_title}</summary>
      <div><p className="hr-small">Revision {c.document_revision} · Chunk {c.chunk_index}</p><blockquote>{c.excerpt}</blockquote>
        <p className="hr-hash">Document SHA-256: {c.document_sha256}</p></div>
    </details>)}
  </section>
}

function DecisionForm({item,onDecision}) {
  const [decision,setDecision]=useState(''), [rationale,setRationale]=useState('')
  const [edits,setEdits]=useState(()=>item.original_claims.map(c=>({...c})))
  const [confirmed,setConfirmed]=useState(false), [busy,setBusy]=useState(false), [error,setError]=useState('')
  const submitting=useRef(false)
  const changeClaim=(i,patch)=>{setConfirmed(false);setEdits(old=>old.map((c,n)=>n===i?{...c,...patch}:c))}
  async function submit(event) {
    event.preventDefault()
    if(submitting.current)return
    setError('')
    let payload
    try {
      if (!confirmed) throw new Error('Confirm that you personally inspected the answer and evidence.')
      payload=makeReviewDecision(decision,rationale,edits,item)
    } catch(e) {setError(e.message);return}
    submitting.current=true;setBusy(true)
    try {await onDecision(payload)}
    catch(e) {setError(e.message)}
    finally {submitting.current=false;setBusy(false)}
  }
  return <form className="hr-decision" onSubmit={submit} aria-label="Human review decision">
    <h3>Record a human decision</h3>
    <fieldset disabled={busy} className="hr-options"><legend>Decision</legend>
      {[['approved','Approve','Original answer is suitable'],['edited','Edit','Correct the answer using frozen sources'],['rejected','Reject','Do not release a reviewed answer']].map(([v,label,hint])=>
        <label key={v}><input type="radio" name="review-decision" value={v} checked={decision===v} onChange={()=>{setDecision(v);setConfirmed(false)}}/><span><strong>{label}</strong><small>{hint}</small></span></label>
      )}
    </fieldset>
    {decision==='edited'&&<div className="hr-editor">
      <h4>Corrected claims</h4><p className="hr-muted">Use one to three claims. Select original evidence and quote the passage exactly.</p>
      {edits.map((claim,i)=>{
        const citation=item.original_citations.find(c=>c.id===claim.citation_id)
        return <fieldset className="hr-edit" key={i} disabled={busy}><legend>Edited claim {i+1}</legend>
          <label>Claim {i+1} text<textarea aria-label={'Claim '+(i+1)+' text'} rows={3} maxLength={800} value={claim.text} onChange={e=>changeClaim(i,{text:e.target.value})}/></label>
          <label>Claim {i+1} citation<select aria-label={'Claim '+(i+1)+' citation'} value={claim.citation_id} onChange={e=>changeClaim(i,{citation_id:e.target.value,quote:''})}>
            {item.original_citations.map(c=><option key={c.id} value={c.id}>{c.id} · {c.module_code}</option>)}
          </select></label>
          {citation&&<blockquote>{citation.excerpt}</blockquote>}
          <label>Claim {i+1} quotation<textarea aria-label={'Claim '+(i+1)+' quotation'} rows={3} maxLength={1000} value={claim.quote} onChange={e=>changeClaim(i,{quote:e.target.value})}/></label>
          <div className="hr-actions">
            <button type="button" disabled={!citation||citation.excerpt.length>1000} onClick={()=>changeClaim(i,{quote:citation.excerpt})}>Use full excerpt</button>
            <button type="button" disabled={edits.length===1} onClick={()=>{setConfirmed(false);setEdits(old=>old.filter((_,n)=>n!==i))}}>Remove claim {i+1}</button>
          </div>
        </fieldset>
      })}
      <button type="button" disabled={edits.length>=3||busy} onClick={()=>{setConfirmed(false);setEdits(old=>[...old,{text:'',citation_id:item.original_citations[0].id,quote:''}])}}>Add claim</button>
    </div>}
    <label className="hr-field">Review rationale<textarea aria-label="Review rationale" rows={4} maxLength={2000} value={rationale} onChange={e=>{setRationale(e.target.value);setConfirmed(false)}} disabled={busy} placeholder="Explain why the answer is suitable, corrected or rejected."/></label>
    <label className="hr-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/>I personally inspected the answer and evidence and understand this decision is final.</label>
    {error&&<p role="alert" className="hr-error">{error}</p>}
    <button className="hr-primary" disabled={busy}>{busy?'Recording decision…':'Record final decision'}</button>
  </form>
}

function ReviewDetail({item,onDecision}) {
  return <article className="hr-card hr-detail" aria-labelledby="hr-item-title">
    <div className="hr-section-head"><div><p className="hr-small">{item.source_case_id}</p><h2 id="hr-item-title">{item.question}</h2></div><span className={'hr-state hr-'+item.status}>{stateLabel(item.status)}</span></div>
    <ClaimList claims={item.original_claims} citations={item.original_citations} title="Original AI answer"/>
    <Evidence citations={item.original_citations}/>
    <section className="hr-reference"><h3>Reference answer and rubric</h3><p>{item.reference_answer}</p><ul>{item.rubric.map((r,i)=><li key={i}>{r}</li>)}</ul></section>
    {item.status==='pending'?<DecisionForm key={item.id} item={item} onDecision={onDecision}/>:<section className="hr-completed"><h3>Final decision: {stateLabel(item.status)}</h3><p><strong>Reason:</strong> {item.rationale}</p>
      <p className="hr-small">Recorded {dateLabel(item.decided_at)}</p><p className="hr-hash">Reviewer: {item.reviewer_id}</p>
      {item.reviewed_claims?<ClaimList claims={item.reviewed_claims} citations={item.original_citations} title="Reviewed answer"/>:<p>No reviewed answer was released.</p>}
      <p className="hr-muted">This is a local review record, not publication or independent academic approval.</p>
    </section>}
    <details className="hr-cite"><summary>Evaluation provenance</summary><div><p className="hr-hash">Source run: {item.source_run_id}</p><p className="hr-hash">Report SHA-256: {item.source_report_sha256}</p><p className="hr-hash">Dataset SHA-256: {item.dataset_sha256}</p></div></details>
  </article>
}
export default function ReviewDashboard() {
  const [token]=useState(()=>localStorage.getItem('token'))
  const [access,setAccess]=useState(token?'checking':'signed-out'), [accessError,setAccessError]=useState('')
  const [retry,setRetry]=useState(0),[revision,setRevision]=useState(0)
  const [dataset,setDataset]=useState('technical'), datasetEpoch=useRef(0)
  const [filter,setFilter]=useState('pending'),[items,setItems]=useState([]),[selected,setSelected]=useState(null),[detail,setDetail]=useState(null)
  const [listStatus,setListStatus]=useState('loading'),[detailStatus,setDetailStatus]=useState('idle'),[notice,setNotice]=useState('')
  const [listError,setListError]=useState(''),[detailError,setDetailError]=useState('')
  function changeDataset(next) {
    if(next===dataset)return
    datasetEpoch.current++
    setDataset(next);setFilter('pending');setItems([]);setSelected(null);setDetail(null)
    setListStatus('loading');setDetailStatus('idle');setNotice('');setListError('');setDetailError('')
  }
  function deny(error) {
    if (error.status===401||error.status===403) {
      setAccess(error.status===401?'expired':'forbidden');setAccessError(error.message);setItems([]);setDetail(null);setSelected(null)
      return true
    }
    return false
  }
  useEffect(()=>{
    const previous=document.title;document.title='Human Review | SkillTrackr'
    return ()=>{document.title=previous}
  },[])
  useEffect(()=>{
    if(!token)return
    const controller=new AbortController();setAccess('checking');setAccessError('')
    reviewRequest('/me',token,{signal:controller.signal}).then(()=>{if(!controller.signal.aborted)setAccess('granted')}).catch(e=>{
      if(controller.signal.aborted)return
      if(!deny(e)){setAccess('unavailable');setAccessError(e.message)}
    })
    return ()=>controller.abort()
  },[token,retry])
  useEffect(()=>{
    if(access!=='granted')return
    const controller=new AbortController(), epoch=datasetEpoch.current;setListStatus('loading');setItems([]);setListError('')
    reviewRequest(reviewListPath(filter,dataset),token,{signal:controller.signal}).then(data=>{
      if(controller.signal.aborted||epoch!==datasetEpoch.current)return
      if(!Array.isArray(data.items)||data.items.some(i=>i.dataset_sha256!==REVIEW_DATASETS[dataset].hash))throw new Error('Review queue dataset mismatch.')
      setItems(data.items);setListStatus('ready')
      setSelected(old=>data.items.some(i=>i.id===old)?old:(data.items[0]?.id||null))
    }).catch(e=>{
      if(controller.signal.aborted||epoch!==datasetEpoch.current)return
      if(!deny(e)){setListStatus('error');setListError(e.message);setSelected(null);setDetail(null)}
    })
    return ()=>controller.abort()
  },[access,filter,dataset,revision,token])
  useEffect(()=>{
    setDetail(null);setDetailError('')
    if(access!=='granted'||!selected){setDetailStatus('idle');return}
    const controller=new AbortController(), epoch=datasetEpoch.current;setDetailStatus('loading')
    reviewRequest('/items/'+encodeURIComponent(selected),token,{signal:controller.signal}).then(data=>{
      if(controller.signal.aborted||epoch!==datasetEpoch.current)return
      if(data.id!==selected||data.dataset_sha256!==REVIEW_DATASETS[dataset].hash)throw new Error('Review item dataset mismatch.')
      setDetail(data);setDetailStatus('ready')
    }).catch(e=>{
      if(controller.signal.aborted||epoch!==datasetEpoch.current)return
      if(!deny(e)){setDetailStatus('error');setDetailError(e.message)}
    })
    return ()=>controller.abort()
  },[access,selected,dataset,revision,token])
  async function record(payload) {
    const epoch=datasetEpoch.current
    try {
      const result=await reviewRequest('/items/'+encodeURIComponent(detail.id)+'/decision',token,{method:'POST',body:payload})
      if(epoch!==datasetEpoch.current)return
      setNotice(detail.source_case_id+' decision recorded: '+stateLabel(result.decision)+'. Original AI answer preserved.')
      setFilter('all');setSelected(detail.id);setRevision(n=>n+1)
    }catch(e){
      if(deny(e))return
      if(epoch!==datasetEpoch.current)return
      if(e.status===409){setNotice('This item was already decided. Latest record loaded.');setFilter('all');setSelected(detail.id);setRevision(n=>n+1);return}
      throw e
    }
  }
  return <main className="human-review">
    <header className="hr-header"><div><h1>Human Review</h1><p>Inspect real synthetic evaluation answers. Decide whether to approve, correct or reject them.</p></div><span className="hr-state hr-pending">Synthetic demo · Human-led</span></header>
    {access==='signed-out'?<AccountForm/>:access==='checking'?<p role="status">Checking reviewer access…</p>:
      access!=='granted'?<section className="hr-card hr-auth"><h2>{access==='forbidden'?'Reviewer permission required':access==='expired'?'Session expired':'Review service unavailable'}</h2><p role="alert" className="hr-error">{accessError}</p>
        {access==='forbidden'&&<p>Ask the local database operator to grant reviewer permission to your registered demo account. Creating an account does not grant access.</p>}
        <div className="hr-actions">{access!=='expired'&&<button onClick={()=>setRetry(n=>n+1)}>Retry access</button>}<button onClick={signOut}>{access==='expired'?'Sign in again':'Sign out'}</button></div>
      </section>:
      <>
        <div className="hr-toolbar"><p>Access: authorised reviewer. No answer is automatically approved or published.</p><button onClick={()=>setRevision(n=>n+1)}>Refresh queue</button><button onClick={signOut}>Sign out</button></div>
        {notice&&<p role="status" className="hr-success">{notice}</p>}
        <div className="hr-layout">
          <section className="hr-card hr-list" aria-labelledby="hr-queue-title">
            <h2 id="hr-queue-title">Review queue</h2>
            <label className="hr-field">Evaluation dataset<select aria-label="Evaluation dataset" value={dataset} onChange={e=>changeDataset(e.target.value)}>{Object.entries(REVIEW_DATASETS).map(([key,value])=><option key={key} value={key}>{value.label}</option>)}</select></label>
            <p className="hr-small">Each dataset has its own frozen answers and independent review decisions. No decision is carried across versions.</p>
            <label className="hr-field">Review status<select aria-label="Review status" value={filter} onChange={e=>{setFilter(e.target.value);setItems([]);setListStatus('loading');setSelected(null);setDetail(null);setNotice('')}}>{REVIEW_STATES.map(s=><option key={s} value={s}>{stateLabel(s)}</option>)}</select></label>
            {listStatus==='loading'?<p role="status">Loading review items…</p>:listStatus==='error'?<p role="alert" className="hr-error">{listError}</p>:
              <><p className="hr-small" role="status">{items.length} review item{items.length!==1?'s':''}</p>
                {items.length===0?<p>No review items match this dataset and status.</p>:<ul>{items.map(item=><li key={item.id}><button className="hr-item" aria-pressed={selected===item.id} onClick={()=>{if(selected!==item.id){setSelected(item.id);setDetail(null);setNotice('')}}}><span className="hr-small">{item.source_case_id} · {stateLabel(item.status)}</span><strong>{item.question}</strong></button></li>)}</ul>}
              </>}
          </section>
          {detailStatus==='loading'?<section className="hr-card"><p role="status">Loading answer and evidence…</p></section>:
            detailStatus==='error'?<section className="hr-card"><p role="alert" className="hr-error">{detailError}</p></section>:
              detail?<ReviewDetail key={detail.id} item={detail} onDecision={record}/>:<section className="hr-card"><p>Select a review item to inspect its evidence.</p></section>}
        </div>
      </>}
  </main>
}
