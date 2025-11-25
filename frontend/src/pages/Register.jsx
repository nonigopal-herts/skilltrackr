import React, { useState } from 'react'

export default function Register({ api }){
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')

  async function submit(e){
    e.preventDefault()
    setError('')
    const resp = await fetch(`${api}/auth/register`, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({email,password})
    })
    const data = await resp.json()
    if(!resp.ok){ setError(data.error||'Register failed'); return }
    localStorage.setItem('token', data.token)
    location.href='/profile'
  }

  return (
    <div className="max-w-md mx-auto p-6">
      <h1 className="text-xl font-semibold mb-4">Register</h1>
      {error && <div className="text-red-600">{error}</div>}
      <form onSubmit={submit} className="space-y-3">
        <input className="border p-2 w-full" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)}/>
        <input className="border p-2 w-full" placeholder="Password" type="password" value={password} onChange={e=>setPassword(e.target.value)}/>
        <button className="bg-blue-600 text-white px-4 py-2 rounded">Create account</button>
      </form>
    </div>
  )
}
