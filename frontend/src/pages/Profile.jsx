/*
import React, { useEffect, useState } from 'react'

export default function Profile({ api }){
  const token = localStorage.getItem('token')
  const [profile,setProfile]=useState(null)
  const [name,setName]=useState('')
  const [target_role,setTargetRole]=useState('frontend developer')
  const [interests,setInterests]=useState('')
  const [learning_time_per_week,setLTPW]=useState(5)
  const [budget_pref,setBudgetPref]=useState('any')
  const [preferred_language,setLang]=useState('English')

  useEffect(()=>{
    (async()=>{
      const resp = await fetch(`${api}/profile`, { headers:{'Authorization':`Bearer ${token}`} })
      const data = await resp.json()
      setProfile(data||{})
      setName(data?.name||'')
      setTargetRole(data?.target_role||'frontend developer')
      setInterests((data?.interests||[]).join(', '))
      setLTPW(data?.learning_time_per_week||5)
      setBudgetPref(data?.budget_pref||'any')
      setLang(data?.preferred_language||'English')
    })()
  },[])

  async function save(){
    const resp = await fetch(`${api}/profile`, {
      method:'PUT',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
      body: JSON.stringify({
        name, target_role, interests: interests.split(',').map(s=>s.trim()).filter(Boolean),
        learning_time_per_week:Number(learning_time_per_week),
        budget_pref, preferred_language
      })
    })
    const data = await resp.json()
    setProfile(data)
  }

  async function uploadPic(e){
    const fd = new FormData()
    fd.append('picture', e.target.files[0])
    const resp = await fetch(`${api}/profile/picture`, { method:'POST', headers:{'Authorization':`Bearer ${token}`}, body: fd })
    const data = await resp.json()
    setProfile(data)
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-semibold">Profile</h1>
      {profile?.picture_url && <img src={profile.picture_url} alt="profile" className="w-24 h-24 rounded-full object-cover" />}
      <div className="space-y-2">
        <label className="block">Name</label>
        <input className="border p-2 w-full" value={name} onChange={e=>setName(e.target.value)} />
      </div>
      <div className="space-y-2">
        <label className="block">Profile picture</label>
        <input type="file" onChange={uploadPic} />
      </div>
      <div className="space-y-2">
        <label className="block">Target role</label>
        <select className="border p-2 w-full" value={target_role} onChange={e=>setTargetRole(e.target.value)}>
          <option>frontend developer</option>
          <option>backend developer</option>
          <option>data analyst</option>
          <option>devops engineer</option>
        </select>
      </div>
      <div className="space-y-2">
        <label className="block">Interests (comma separated)</label>
        <input className="border p-2 w-full" value={interests} onChange={e=>setInterests(e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block">Hours/week</label>
          <input type="number" className="border p-2 w-full" value={learning_time_per_week} onChange={e=>setLTPW(e.target.value)} />
        </div>
        <div>
          <label className="block">Budget preference</label>
          <select className="border p-2 w-full" value={budget_pref} onChange={e=>setBudgetPref(e.target.value)}>
            <option value="any">Any</option>
            <option value="free">Free</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>
      <div className="space-y-2">
        <label className="block">Preferred language</label>
        <input className="border p-2 w-full" value={preferred_language} onChange={e=>setLang(e.target.value)} />
      </div>
      <button className="bg-blue-600 text-white px-4 py-2 rounded" onClick={save}>Save</button>
    </div>
  )
}
*/

import React, { useEffect, useState } from 'react'

export default function Profile({ api }) {
  const token = localStorage.getItem('token')
  const [profile, setProfile] = useState(null)
  const [name, setName] = useState('')
  const [target_role, setTargetRole] = useState('frontend developer')
  const [interests, setInterests] = useState('')
  const [learning_time_per_week, setLTPW] = useState(5)
  const [budget_pref, setBudgetPref] = useState('any')
  const [preferred_language, setLang] = useState('English')

  // NEW: success / error messages
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState('')
  const [saveError, setSaveError] = useState('')

  // Helper: get API origin (strip trailing /api)
  const apiOrigin = React.useMemo(() => {
    // e.g. "http://localhost:4000/api" -> "http://localhost:4000"
    return (api || '').replace(/\/api\/?$/, '')
  }, [api])

  // Helper: build image src even if backend stored a relative path
  const imgSrc = React.useMemo(() => {
    if (!profile?.picture_url) return ''
    try {
      const url = new URL(profile.picture_url, window.location.origin)
      if (!url.pathname.startsWith('/static/profile_pics/')) return ''
      return `${apiOrigin}${url.pathname}`
    } catch {
      return ''
    }
  }, [profile?.picture_url, apiOrigin])

  useEffect(() => {
    (async () => {
      setError('')
      try {
        const resp = await fetch(`${api}/profile`, { headers: { 'Authorization': `Bearer ${token}` } })
        if (!resp.ok) throw new Error('Failed to load profile')
        const data = await resp.json()
        setProfile(data || {})
        setName(data?.name || '')
        setTargetRole(data?.target_role || 'frontend developer')
        setInterests((data?.interests || []).join(', '))
        setLTPW(data?.learning_time_per_week || 5)
        setBudgetPref(data?.budget_pref || 'any')
        setLang(data?.preferred_language || 'English')
      } catch (e) {
        setError(e.message || 'Failed to load profile')
      }
    })()
  }, [])

  async function save() {
    if (saving) return
    setSaving(true)
    setSaveSuccess('')
    setSaveError('')
    try {
      const resp = await fetch(`${api}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          name, target_role,
          interests: interests.split(',').map(s => s.trim()).filter(Boolean),
          learning_time_per_week: Number(learning_time_per_week),
          budget_pref, preferred_language
        })
      })
      if (!resp.ok) throw new Error('Failed to save profile')
      const data = await resp.json()
      setProfile(data)
      setSaveSuccess('Profile updated successfully.')
    } catch (e) {
      setSaveError(e.message || 'Profile update failed.')
    } finally {
      setSaving(false)
    }
  }

  async function uploadPic(e) {
    setSuccess('')
    setError('')
    try {
      const file = e.target.files?.[0]
      if (!file) return
      const fd = new FormData()
      fd.append('picture', file)
      const resp = await fetch(`${api}/profile/picture`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: fd
      })
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: 'Upload failed' }))
        throw new Error(err.error || 'Upload failed')
      }
      const data = await resp.json()
      setProfile(data)
      setSuccess('Profile picture updated')
    } catch (e) {
      setError(e.message || 'Upload failed')
    } finally {
      // reset input so selecting the same file again re-triggers change
      e.target.value = ''
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-semibold">Profile</h1>

      {/* messages */}
      {success && <div role="status" className="rounded border border-green-200 bg-green-50 text-green-800 px-3 py-2 text-sm">{success}</div>}
      {error && <div role="alert" className="rounded border border-red-200 bg-red-50 text-red-800 px-3 py-2 text-sm">{error}</div>}

      {imgSrc && (
        <img
          src={imgSrc}
          alt="profile"
          className="w-24 h-24 rounded-full object-cover"
        />
      )}

      <div className="space-y-2">
        <label className="block">Name</label>
        <input className="border p-2 w-full" value={name} onChange={e => setName(e.target.value)} />
      </div>

      <div className="space-y-2">
        <label className="block">Profile picture</label>
        <input type="file" accept="image/*" onChange={uploadPic} />
        <p className="text-xs text-slate-500">Max 5MB. JPG/PNG recommended.</p>
      </div>

      <div className="space-y-2">
        <label className="block">Target role</label>
        <select className="border p-2 w-full" value={target_role} onChange={e => setTargetRole(e.target.value)}>
          <option>frontend developer</option>
          <option>backend developer</option>
          <option>data analyst</option>
          <option>devops engineer</option>
        </select>
      </div>

      <div className="space-y-2">
        <label className="block">Interests (comma separated)</label>
        <input className="border p-2 w-full" value={interests} onChange={e => setInterests(e.target.value)} />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block">Hours/week</label>
          <input type="number" className="border p-2 w-full" value={learning_time_per_week} onChange={e => setLTPW(e.target.value)} />
        </div>
        <div>
          <label className="block">Budget preference</label>
          <select className="border p-2 w-full" value={budget_pref} onChange={e => setBudgetPref(e.target.value)}>
            <option value="any">Any</option>
            <option value="free">Free</option>
            <option value="paid">Paid</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <label className="block">Preferred language</label>
        <input className="border p-2 w-full" value={preferred_language} onChange={e => setLang(e.target.value)} />
      </div>

      <button
        className="bg-blue-600 text-white px-4 py-2 rounded disabled:opacity-50"
        onClick={save}
        disabled={saving}
      >
        {saving ? 'Saving...' : 'Save Profile'}
      </button>

      <div role="status" aria-live="polite">
        {saveSuccess && (
          <div className="rounded border border-green-200 bg-green-50 text-green-800 p-3">
            {saveSuccess}
          </div>
        )}
      </div>

      {saveError && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 text-red-800 p-3">
          {saveError}
        </div>
      )}
    </div>
  )
}

