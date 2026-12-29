export class ReviewClientError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export const REVIEW_STATES = ['all', 'pending', 'approved', 'edited', 'rejected']
export const REVIEW_DATASETS = Object.freeze({
  technical: Object.freeze({label:'Technical questions · v2.0.0',hash:'fe7781b06985b6416087a3ba44df4daaf186d4fd144970c81d57fc3419810ac6'}),
  historical: Object.freeze({label:'Original benchmark · v1.0.0',hash:'daae9a8f760b776425fbadf405cd39f4ce563e182ceafb1a1d53e2fd5b2989e3'})
})
export function reviewListPath(status, dataset) {
  if (!REVIEW_STATES.includes(status) || !Object.hasOwn(REVIEW_DATASETS,dataset)) throw new Error('Invalid review filter.')
  return '/items?' + new URLSearchParams({status,dataset:REVIEW_DATASETS[dataset].hash}).toString()
}
export const stateLabel = state => ({all:'All decisions',pending:'Pending',approved:'Approved',edited:'Edited',rejected:'Rejected'}[state] || 'Unknown')
const bounded = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit

export async function reviewRequest(path, token, options = {}) {
  const {signal, method = 'GET', body} = options
  let response
  try {
    response = await fetch('/api/review' + path, {
      method, signal, cache:'no-store',
      headers: {'Authorization':'Bearer ' + token, ...(body === undefined ? {} : {'Content-Type':'application/json'})},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ReviewClientError(0, 'Review service is unavailable. Retry when the backend is running.')
  }
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    const defaults = {401:'Sign in again.',403:'An active reviewer assignment is required.',409:'Already decided. Refresh the queue.',503:'Reviewer authentication is unavailable.'}
    throw new ReviewClientError(response.status, result?.error?.message || defaults[response.status] || 'Review request failed.')
  }
  if (!result || typeof result !== 'object') throw new ReviewClientError(0,'Invalid review response.')
  return result
}

export async function authenticateReviewAccount(mode, email, password) {
  if (!['login','register'].includes(mode)) throw new Error('Invalid authentication mode.')
  let response
  try {
    response = await fetch('/api/auth/' + mode, {method:'POST',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})})
  } catch { throw new ReviewClientError(0,'Authentication service is unavailable.') }
  const result = await response.json().catch(()=>null)
  if (!response.ok || typeof result?.token !== 'string' || !result.token) {
    throw new ReviewClientError(response.status,mode === 'login' ? 'Sign-in failed. Check your credentials.' : 'Account could not be created. Use a new demo email or sign in.')
  }
  return result.token
}

export function makeReviewDecision(decision, rationale, edits, item) {
  if (!['approved','edited','rejected'].includes(decision)) throw new Error('Select a decision.')
  if (!bounded(rationale,2000)) throw new Error('Enter a review rationale (1–2000 characters).')
  if (decision !== 'edited') return {decision,rationale:rationale.trim()}
  if (!Array.isArray(edits) || edits.length < 1 || edits.length > 3) throw new Error('Provide one to three edited claims.')
  const claims = edits.map((c,i)=>{
    const source = item.original_citations.find(s=>s.id===c.citation_id)
    if (!bounded(c.text,800) || !bounded(c.quote,1000) || !source || !source.excerpt.includes(c.quote)) {
      throw new Error('Claim ' + (i+1) + ' requires text, an original citation and a quotation that exactly occurs in its source.')
    }
    return {text:c.text.trim(),citation_id:c.citation_id,quote:c.quote}
  })
  const unchanged = claims.length === item.original_claims.length && claims.every((c,i)=>
    ['text','citation_id','quote'].every(k=>c[k]===item.original_claims[i][k]))
  if (unchanged) throw new Error('Make an actual correction or choose Approve.')
  return {decision,rationale:rationale.trim(),editedClaims:claims}
}
