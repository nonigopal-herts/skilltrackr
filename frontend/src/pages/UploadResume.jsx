import React, { useEffect, useState } from 'react'

export default function UploadResume({ api }){
  const token = localStorage.getItem('token')
  const [file, setFile] = useState(null)
  const [extracted, setExtracted] = useState([])
  const [skills, setSkills] = useState([]) // master list
  const [levels, setLevels] = useState({}) // {skillName: 'beginner'}
  const [message, setMessage] = useState('')

  useEffect(()=>{
    (async()=>{
      const r = await fetch(`${api}/skills`)
      const data = await r.json()
      setSkills(data)
    })()
  }, [])

  async function upload(){
    setMessage('')
    const fd = new FormData()
    fd.append('resume', file)
    const resp = await fetch(`${api}/resume`, {
      method:'POST',
      headers:{'Authorization':`Bearer ${token}`},
      body: fd
    })
    const data = await resp.json()
    if(!resp.ok){ setMessage(data.error||'Upload failed'); return }
    setExtracted(data.extracted_skills)
  }

  async function saveSelected(){
    const nameToId = {}
    for(const s of skills){ nameToId[s.name.toLowerCase()] = s.id }
    const payload = extracted.map(e => ({
      skill_id: nameToId[e.name.toLowerCase()],
      level: levels[e.name] || 'beginner',
      source: 'cv',
      confidence: e.confidence
    })).filter(x=>x.skill_id)
    const resp = await fetch(`${api}/skills/user`, {
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
      body: JSON.stringify({ skills: payload })
    })
    const data = await resp.json()
    if(!resp.ok){ setMessage('Save failed'); return }
    setMessage('Skills saved. Go to Recommendations.')
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-semibold">Upload resume (PDF/DOCX)</h1>
      {message && <div className="text-green-700">{message}</div>}
      <input type="file" onChange={e=>setFile(e.target.files[0])}/>
      <button className="bg-blue-600 text-white px-4 py-2 rounded" onClick={upload}>Upload & Parse</button>

      {extracted.length>0 && <div>
        <h2 className="text-lg font-semibold mt-4">Extracted skills</h2>
        <div className="space-y-2">
          {extracted.map((e,i)=>(
            <div key={i} className="flex items-center gap-3 border p-2 rounded bg-white">
              <div className="font-medium">{e.name}</div>
              <div className="text-sm text-gray-500">confidence {e.confidence}</div>
              <select className="ml-auto border p-1" value={levels[e.name]||'beginner'} onChange={ev=>setLevels({...levels,[e.name]:ev.target.value})}>
                <option>beginner</option>
                <option>intermediate</option>
                <option>advanced</option>
              </select>
            </div>
          ))}
        </div>
        <button className="mt-3 bg-emerald-600 text-white px-4 py-2 rounded" onClick={saveSelected}>Save Selected</button>
      </div>}
    </div>
  )
}
