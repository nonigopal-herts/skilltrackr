export const STAGE_STATES = ['present','retired','all']
export const stageLabel = present => present?'Staged · Unpublished':'Retired · Unpublished'
export const changeFields = ['modules_created','modules_updated','modules_retired','documents_created','documents_revised','documents_retired']
export function syncChanged(run) {return changeFields.reduce((n,key)=>n+(Number(run[key])||0),0)}
export function stagePath(query, status) {
  if(typeof query!=='string'||query.length>150||query.includes('\x00')||!STAGE_STATES.includes(status))throw new Error('Invalid staging filter.')
  return '/modules?'+new URLSearchParams({q:query.trim(),status}).toString()
}
export async function canvasRequest(path,signal) {
  let response
  try{response=await fetch('/api/canvas'+path,{signal,cache:'no-store'})}
  catch(e){if(e.name==='AbortError')throw e;throw new Error('Canvas staging service is unavailable. Retry when the backend is running.')}
  const data=await response.json().catch(()=>null)
  if(!response.ok||!data||typeof data!=='object')throw new Error(data?.error?.message||'Canvas staging request failed.')
  return data
}
