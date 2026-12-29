import React from 'react'
import './careerUI.css'

export function CareerPage({ title, intro, width = 'wide', children }) {
  return (
    <main className="career-page">
      <div className={`career-wrap career-wrap--${width}`}>
        <header className="career-heading">
          <h1>{title}</h1>
          {intro && <p>{intro}</p>}
        </header>
        {children}
      </div>
    </main>
  )
}

export function CareerNotice({ kind = 'status', children }) {
  return <div className={`career-notice career-notice--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}

export function SkillTags({ skills, limit = 8 }) {
  if (!Array.isArray(skills) || !skills.length) return null
  return <ul className="career-tags" aria-label="Skills">{skills.slice(0, limit).map((skill, i) => <li key={i}>{skill}</li>)}</ul>
}

export function CourseCard({ course, children }) {
  const c = course
  const access = c.price === 'free' ? 'Free' : c.price === 'paid' ? 'Paid' : 'Check provider'
  const type = c.catalogue_meta?.resource_type?.replaceAll('_', ' ')
  return (
    <li className="career-card career-course-card">
      <div className="career-course-top">
        <p className="career-eyebrow">{c.provider || c.platform || 'Provider'}{type && ` · ${type}`}</p>
        {c.price !== undefined && <span className={`career-access ${c.price === 'free' ? 'career-access--free' : ''}`}>{access}</span>}
      </div>
      <h3>{c.title || 'Untitled course'}</h3>
      <p className="career-description">{c.description || 'No description provided.'}</p>
      <dl className="career-meta">
        {c.level && <div><dt>Level</dt><dd>{c.level}</dd></div>}
        <div><dt>Duration</dt><dd>{c.duration_hours != null ? `≈ ${c.duration_hours}h` : 'Not reported'}</dd></div>
        {c.rating != null && <div><dt>Rating</dt><dd>{c.rating}/5{c.num_ratings != null && ` (${Number(c.num_ratings).toLocaleString()} ratings)`}</dd></div>}
        {c.category && <div><dt>Category</dt><dd>{c.category}</dd></div>}
      </dl>
      {c.catalogue_meta?.access_note && <p className="career-small">{c.catalogue_meta.access_note}</p>}
      {c.catalogue_meta?.duration_note && <p className="career-small">{c.catalogue_meta.duration_note}</p>}
      {c.catalogue_meta?.source_checked_on && <p className="career-small">Source checked: {c.catalogue_meta.source_checked_on}</p>}
      <SkillTags skills={c.skills} />
      {children}
      {c.url && (
        <div className="career-card-footer">
          <a className="career-button career-primary" href={c.url} target="_blank" rel="noreferrer">View course <span aria-hidden="true">↗</span></a>
        </div>
      )}
    </li>
  )
}
