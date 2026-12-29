import React, { useEffect, useState } from 'react'

export default function UploadResume({ api }) {
  const token = localStorage.getItem('token')
  const [file, setFile] = useState(null)
  const [extracted, setExtracted] = useState([])
  const [skills, setSkills] = useState([])
  const [levels, setLevels] = useState({})
  const [selected, setSelected] = useState({})
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const r = await fetch(`${api}/skills`)
        if (!r.ok) throw new Error('Unable to load skills')
        const data = await r.json()
        if (!Array.isArray(data)) throw new Error('Invalid skill catalogue')
        if (active) setSkills(data)
      } catch (e) {
        if (active) setError(e.message || 'Unable to load skills')
      }
    })()
    return () => { active = false }
  }, [api])

  async function upload() {
    if (busy || !file) return
    setBusy('upload'); setMessage(''); setError(''); setExtracted([]); setLevels({}); setSelected({})
    try {
      const fd = new FormData()
      fd.append('resume', file)
      const resp = await fetch(`${api}/resume`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd
      })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok || !Array.isArray(data.extracted_skills)) throw new Error(data.error || 'Upload failed')
      setExtracted(data.extracted_skills)
      setSelected(Object.fromEntries(data.extracted_skills.map(e => [e.name, true])))
      setMessage(data.extracted_skills.length ? 'CV parsed. Review and save your skills below.' : 'CV parsed, but no catalogue skills were recognized.')
    } catch (e) {
      setError(e.message || 'Upload failed')
    } finally {
      setBusy('')
    }
  }

  async function saveSelected() {
    if (busy) return
    setMessage(''); setError('')
    const nameToId = Object.fromEntries(skills.map(s => [s.name.toLowerCase(), s.id]))
    const payload = extracted.filter(e => selected[e.name]).map(e => ({
      skill_id: nameToId[e.name.toLowerCase()], level: levels[e.name] || 'beginner',
      source: 'cv', confidence: e.confidence
    })).filter(x => x.skill_id)
    if (!payload.length) { setError('Select at least one recognized skill.'); return }
    setBusy('save')
    try {
      const resp = await fetch(`${api}/skills/user`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ skills: payload })
      })
      if (!resp.ok) throw new Error('Unable to save skills')
      setMessage('Skills saved. Go to Recommendations.')
    } catch (e) {
      setError(e.message || 'Save failed')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-semibold">Upload resume (PDF/DOCX)</h1>
      <label className="block" htmlFor="resume-file">Choose a PDF or DOCX (up to 10 MB)</label>
      <input id="resume-file" type="file" accept=".pdf,.docx" disabled={Boolean(busy)}
        onChange={e => { setFile(e.target.files?.[0] || null); setExtracted([]); setMessage(''); setError('') }} />
      <button className="bg-blue-600 text-white px-4 py-2 rounded disabled:opacity-50" onClick={upload} disabled={!file || Boolean(busy)}>
        {busy === 'upload' ? 'Parsing…' : 'Upload & Parse'}
      </button>
      {message && <div role="status" className="rounded border border-green-200 bg-green-50 text-green-800 p-3">{message}</div>}
      {error && <div role="alert" className="rounded border border-red-200 bg-red-50 text-red-800 p-3">{error}</div>}
      {extracted.length > 0 && <div>
        <h2 className="text-lg font-semibold mt-4">Extracted skills</h2>
        <div className="space-y-2">
          {extracted.map(e => (
            <div key={e.name} className="flex flex-wrap items-center gap-3 border p-2 rounded bg-white">
              <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(selected[e.name])} disabled={Boolean(busy)}
                onChange={ev => setSelected(old => ({ ...old, [e.name]: ev.target.checked }))} /><span className="font-medium">{e.name}</span></label>
              <div className="text-sm text-gray-500">Match score (heuristic) {e.confidence}</div>
              <select aria-label={`Level for ${e.name}`} className="ml-auto border p-1" value={levels[e.name] || 'beginner'}
                disabled={Boolean(busy)} onChange={ev => setLevels(old => ({ ...old, [e.name]: ev.target.value }))}>
                <option>beginner</option><option>intermediate</option><option>advanced</option>
              </select>
            </div>
          ))}
        </div>
        <button className="mt-3 bg-emerald-600 text-white px-4 py-2 rounded disabled:opacity-50" onClick={saveSelected}
          disabled={Boolean(busy) || !extracted.some(e => selected[e.name]) || skills.length === 0}>
          {busy === 'save' ? 'Saving…' : 'Save Selected'}
        </button>
      </div>}
    </div>
  )
}
