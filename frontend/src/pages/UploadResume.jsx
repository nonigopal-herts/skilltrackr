import React, { useEffect, useState } from 'react'
import { CareerPage, CareerNotice } from '../components/CareerUI.jsx'
import { Link } from 'react-router-dom'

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
    <CareerPage title="Upload resume (PDF/DOCX)" width="medium" intro="Extract recognized skills from your CV, then review and select the skills to save.">
      <section className="career-panel" aria-label="Upload CV">
        <div className="career-field">
          <label htmlFor="resume-file">Choose a PDF or DOCX (up to 10 MB)</label>
          <input id="resume-file" type="file" accept=".pdf,.docx" disabled={Boolean(busy)}
            onChange={e => { setFile(e.target.files?.[0] || null); setExtracted([]); setMessage(''); setError('') }} />
        </div>
        <div className="career-actions">
          <button className="career-button career-primary" onClick={upload} disabled={!file || Boolean(busy)}>
            {busy === 'upload' ? 'Parsing…' : 'Upload & Parse'}
          </button>
        </div>
        {message && <CareerNotice>{message}</CareerNotice>}
        {error && <CareerNotice kind="error">{error}</CareerNotice>}
      </section>
      {extracted.length > 0 && (
        <section className="career-panel" aria-label="Extracted skills">
          <h2>Extracted skills</h2>
          <ul className="career-skill-list">
            {extracted.map(e => (
              <li key={e.name} className="career-skill-row">
                <label className="career-check"><input type="checkbox" checked={Boolean(selected[e.name])} disabled={Boolean(busy)}
                  onChange={ev => setSelected(old => ({ ...old, [e.name]: ev.target.checked }))} /><span>{e.name}</span></label>
                <p className="career-small">Match score (heuristic) {e.confidence}</p>
                <select aria-label={`Level for ${e.name}`} value={levels[e.name] || 'beginner'}
                  disabled={Boolean(busy)} onChange={ev => setLevels(old => ({ ...old, [e.name]: ev.target.value }))}>
                  <option>beginner</option><option>intermediate</option><option>advanced</option>
                </select>
              </li>
            ))}
          </ul>
          <div className="career-actions">
            <button className="career-button career-primary" onClick={saveSelected}
              disabled={Boolean(busy) || !extracted.some(e => selected[e.name]) || skills.length === 0}>
              {busy === 'save' ? 'Saving…' : 'Save Selected'}
            </button>
            {message.startsWith('Skills saved.') && <Link to="/recommendations" className="career-button career-outline">View recommendations</Link>}
          </div>
        </section>
      )}
    </CareerPage>
  )
}
