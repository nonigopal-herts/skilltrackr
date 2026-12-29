import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { CareerPage, CareerNotice } from '../components/CareerUI.jsx'

export default function Login({ api }){
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [error,setError]=useState('')

  async function submit(e){
    e.preventDefault()
    setError('')
    const resp = await fetch(`${api}/auth/login`, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({email,password})
    })
    const data = await resp.json()
    if(!resp.ok){ setError(data.error||'Login failed'); return }
    localStorage.setItem('token', data.token)
    location.href='/profile'
  }

  return (
    <CareerPage title="Login" width="narrow" intro="Sign in to your profile, saved skills and personalized learning resources.">
      <section className="career-panel" aria-label="Login form">
        {error && <CareerNotice kind="error">{error}</CareerNotice>}
        <form onSubmit={submit} className="career-stack">
          <div className="career-field">
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" autoComplete="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)}/>
          </div>
          <div className="career-field">
            <label htmlFor="auth-password">Password</label>
            <input id="auth-password" type="password" autoComplete="current-password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)}/>
          </div>
          <button className="career-button career-primary">Login</button>
        </form>
        <p className="career-auth-footer">New to SkillTrackr? <Link className="career-link" to="/register">Create an account</Link></p>
      </section>
    </CareerPage>
  )
}
