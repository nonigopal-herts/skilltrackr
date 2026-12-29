import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { CareerPage, CareerNotice } from '../components/CareerUI.jsx'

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
    <CareerPage title="Register" width="narrow" intro="Create an account to set learning goals and build a personalized path.">
      <section className="career-panel" aria-label="Register form">
        {error && <CareerNotice kind="error">{error}</CareerNotice>}
        <form onSubmit={submit} className="career-stack">
          <div className="career-field">
            <label htmlFor="auth-email">Email</label>
            <input id="auth-email" type="email" autoComplete="email" placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)}/>
          </div>
          <div className="career-field">
            <label htmlFor="auth-password">Password</label>
            <input id="auth-password" type="password" autoComplete="new-password" placeholder="Password" value={password} onChange={e=>setPassword(e.target.value)}/>
          </div>
          <button className="career-button career-primary">Create account</button>
        </form>
        <p className="career-auth-footer">Already registered? <Link className="career-link" to="/login">Log in</Link></p>
      </section>
    </CareerPage>
  )
}
