/*
import React, { useEffect, useState } from 'react'

export default function Recommendations({ api }) {
  const token = localStorage.getItem('token')
  const [level, setLevel] = useState('any')
  const [price, setPrice] = useState('any')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [debug, setDebug] = useState(null)
  const [provider, setProvider] = useState('any')

  async function load() {
    setLoading(true)
    const resp = await fetch(`${api}/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ level_pref: level, price_pref: price })
    })
    const data = await resp.json()
    setItems(data.results || [])
    setDebug({ gaps: data.gaps, queryText: data.queryText })
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function doAction(course_id, action) {
    await fetch(`${api}/courses/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ course_id, action })
    })
    if (action === 'hide') setItems(items.filter(i => i.id !== course_id))
  }

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-xl font-semibold mb-3">Recommendations</h1>
      <div className="flex gap-3 mb-4">
        <label>Level</label>
        <select className="border p-1" value={level} onChange={e => setLevel(e.target.value)}>
          <option value="any">Any</option>
          <option>beginner</option>
          <option>intermediate</option>
          <option>advanced</option>
        </select>
        <label className="ml-4">Price</label>
        <select className="border p-1" value={price} onChange={e => setPrice(e.target.value)}>
          <option value="any">Any</option>
          <option>free</option>
          <option>paid</option>
        </select>
        <button className="ml-4 bg-blue-600 text-white px-3 rounded" onClick={load}>Refresh</button>
      </div>

      {loading && <div>Loading...</div>}
      {!loading && items.length === 0 && <div>No items yet.</div>}

      <div className="space-y-3">
        {items.map(c => (
          <div key={c.id} className="bg-white shadow p-4 rounded">
            <div className="flex justify-between items-start">
              <div>
                <a href={c.url} target="_blank" className="text-lg font-semibold">{c.title}</a>
                <div className="text-sm text-gray-600">{c.provider} • {c.level} • {c.price}</div>
              </div>
              <div className="text-right">
                {c.rating && <div className="text-sm">⭐ {c.rating} ({c.num_ratings})</div>}
                {c.duration_hours && <div className="text-sm">{c.duration_hours} hrs</div>}
              </div>
            </div>
            <p className="mt-2 text-gray-800">{c.description}</p>

            <div className="mt-3 flex gap-3">
              <button className="px-3 py-1 rounded bg-emerald-600 text-white" onClick={() => doAction(c.id, 'save')}>Save</button>
              <button className="px-3 py-1 rounded bg-gray-200" onClick={() => doAction(c.id, 'completed')}>Completed</button>
              <button className="px-3 py-1 rounded bg-red-600 text-white" onClick={() => doAction(c.id, 'hide')}>Hide</button>
            </div>
            <div className="mt-2 text-sm text-emerald-700">Why this course? {c.why}</div>
          </div>
        ))}
      </div>

      {debug && <details className="mt-6">
        <summary className="cursor-pointer text-sm text-gray-600">Debug info</summary>
        <pre className="text-xs bg-gray-100 p-2 rounded overflow-x-auto">{JSON.stringify(debug, null, 2)}</pre>
      </details>}
    </div>
  )
}
*/


//import React, { useEffect, useState } from "react";

/**
 * Drop-in page that:
 *  - calls GET /api/recommendations with Authorization header
 *  - renders cards and a compact "Why this" section using course.explanations
 *
 * Props:
 *  - api: string (e.g., http://localhost:4000/api)
 */
/*
export default function Recommendations({ api }) {
  const token = localStorage.getItem("token");
  const [data, setData] = useState({ items: [], explanations: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      setLoading(true);
      setError("");
      try {
        const resp = await fetch(`${api}/recommendations?limit=12`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) throw new Error(`Failed to load recommendations (${resp.status})`);
        const json = await resp.json();
        setData(json);
      } catch (e) {
        setError(e.message || "Failed to load recommendations");
      } finally {
        setLoading(false);
      }
    })();
  }, [api, token]);

  if (!token) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <h1 className="text-2xl font-bold">Recommendations</h1>
        <p className="mt-2 text-slate-600">Please log in to view your recommendations.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Your Recommendations</h1>
        <p className="text-slate-600">Personalized picks based on your profile and skills.</p>
      </div>

      {loading && <div className="text-slate-600">Loading…</div>}
      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
          {error}
        </div>
      )}

      {!loading && !error && data.items.length === 0 && (
        <div className="text-slate-600">No recommendations yet. Try uploading a CV or adding interests on your profile.</div>
      )}

      {!loading && !error && data.items.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((c) => {
            const explanations = Array.isArray(c.explanations)
              ? c.explanations
              : (data.explanations?.[c.id] || []);
            return (
              <li key={c.id} className="rounded-2xl border bg-white p-5 shadow-sm">
                <div className="text-xs uppercase tracking-wide text-slate-500">
                  {c.provider || "Provider"}
                </div>
                <h3 className="mt-1 text-lg font-semibold">{c.title || "Untitled course"}</h3>
                <p className="mt-2 text-sm text-slate-600 line-clamp-3">
                  {c.description || "No description provided."}
                </p>

                <div className="mt-3 text-sm text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  {c.level && <span>Level: <b>{c.level}</b></span>}
                  {typeof c.duration_hours !== "undefined" && (
                    <span>Duration: <b>{c.duration_hours}h</b></span>
                  )}
                  {typeof c.price !== "undefined" && (
                    <span>Price: <b>{c.price === 0 ? "Free" : c.price}</b></span>
                  )}
                  {typeof c.rating !== "undefined" && (
                    <span>Rating: <b>{c.rating}</b></span>
                  )}
                  {c.category && <span>Category: <b>{c.category}</b></span>}
                </div>


                {Array.isArray(c.skills) && c.skills.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.skills.slice(0, 8).map((s, i) => (
                      <span key={i} className="rounded-full border px-2 py-0.5 text-xs text-slate-700">
                        {s}
                      </span>
                    ))}
                  </div>
                )}


                {explanations.length > 0 && (
                  <div className="mt-4 rounded-lg border bg-white p-3">
                    <div className="text-sm font-semibold text-slate-900">Why this course?</div>
                    <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
                      {explanations.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                  </div>
                )}

                <div className="mt-4 flex gap-2">
                  {c.url && (
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-800"
                    >
                      View course
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
*/

import React, { useEffect, useState } from "react";

/**
 * Recommendations page
 * - Calls GET /api/recommendations (expects: items, explanations, skill_gaps)
 * - Renders "Skill gap" chips directly from data.skill_gaps
 * - Shows "Why this" explanations per course
 *
 * Props:
 *  - api: string (e.g., http://localhost:4000/api)
 */
export default function Recommendations({ api }) {
  const token = localStorage.getItem("token");
  const [data, setData] = useState({
    items: [],
    explanations: {},
    skill_gaps: [],
    weights: null,
    mmr_lambda: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  async function doAction(courseId, action) {
    if (actionBusy) return;
    setActionBusy(true); setActionMessage(""); setActionError("");
    try {
      const resp = await fetch(`${api}/courses/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ course_id: courseId, action })
      });
      if (!resp.ok) throw new Error("Unable to save course action");
      setData(old => ({...old, items: action === "save"
        ? old.items.map(item => item.id === courseId ? {...item, is_saved: true} : item)
        : old.items.filter(item => item.id !== courseId)}));
      setActionMessage(action === "save" ? "Course saved." : action === "hide" ? "Course hidden." : "Course marked completed.");
    } catch (e) {
      setActionError(e.message || "Course action failed");
    } finally {
      setActionBusy(false);
    }
  }

  useEffect(() => {
    if (!token) return;
    (async () => {
      setLoading(true);
      setError("");
      try {
        // You can tweak weights/MMR from the UI later by adding query params here.
        const resp = await fetch(`${api}/recommendations?limit=12`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) throw new Error(`Failed to load recommendations (${resp.status})`);
        const json = await resp.json();
        setData(json);
      } catch (e) {
        setError(e.message || "Failed to load recommendations");
      } finally {
        setLoading(false);
      }
    })();
  }, [api, token]);

  if (!token) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <h1 className="text-2xl font-bold">Recommendations</h1>
        <p className="mt-2 text-slate-600">Please log in to view your recommendations.</p>
      </div>
    );
  }

  const skillGaps = Array.isArray(data.skill_gaps) ? data.skill_gaps : [];
  const showGap = skillGaps.length > 0;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-3">
        <h1 className="text-2xl font-bold">Your Recommendations</h1>
        <p className="text-slate-600">
          Personalized picks based on your profile and skills.
        </p>

        {/* Skill gap line (from backend) */}
        <div className="mt-2">
          {showGap ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-700 font-medium">Skill gap:</span>
              {skillGaps.slice(0, 8).map((s, i) => (
                <span
                  key={i}
                  className="rounded-full border px-2 py-0.5 text-xs text-slate-700 bg-white"
                  title="Missing skills inferred from recommended courses"
                >
                  {String(s).charAt(0).toUpperCase() + String(s).slice(1)}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-sm text-slate-500">
              We couldn’t infer major gaps from your current profile. Upload a CV for finer results.
            </div>
          )}
        </div>

        {/* (Optional) Debug line to verify weighting/diversity */}
        {/* <div className="mt-2 text-xs text-slate-500">
          Weights: {JSON.stringify(data.weights)} • MMR λ: {data.mmr_lambda}
        </div> */}
      </div>

      {actionMessage && <div role="status" className="p-3 rounded bg-green-50 text-green-800">{actionMessage}</div>}
      {actionError && <div role="alert" className="p-3 rounded bg-red-50 text-red-800">{actionError}</div>}
      {loading && <div className="text-slate-600">Loading…</div>}
      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
          {error}
        </div>
      )}

      {!loading && !error && data.items.length === 0 && (
        <div className="text-slate-600">
          No recommendations yet. Try uploading a CV or adding interests on your profile.
        </div>
      )}

      {!loading && !error && data.items.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((c) => {
            const explanations = Array.isArray(c.explanations)
              ? c.explanations
              : (data.explanations?.[c.id] || []);
            return (
              <li key={c.id} className="rounded-2xl border bg-white p-5 shadow-sm">
                <div className="text-xs uppercase tracking-wide text-slate-500">
                  {c.provider || "Provider"}{c.catalogue_meta?.resource_type && <> · {c.catalogue_meta.resource_type.replaceAll("_", " ")}</>}
                </div>
                <h3 className="mt-1 text-lg font-semibold">{c.title || "Untitled course"}</h3>
                <p className="mt-2 text-sm text-slate-600 line-clamp-3">
                  {c.description || "No description provided."}
                </p>

                <div className="mt-3 text-sm text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  {c.level && <span>Level: <b>{c.level}</b></span>}
                  <span>Duration: <b>{c.duration_hours != null ? `≈ ${c.duration_hours}h` : "Not reported"}</b></span>
                  {typeof c.price !== "undefined" && (
                    <span>Price: <b>{c.price === "free" ? "Free" : c.price === "paid" ? "Paid" : "Check provider"}</b></span>
                  )}
                  {c.rating != null && (
                    <span>Rating: <b>{c.rating}</b></span>
                  )}
                  {c.category && <span>Category: <b>{c.category}</b></span>}
                </div>

                {c.catalogue_meta?.access_note && <p className="mt-2 text-xs text-slate-600">{c.catalogue_meta.access_note}</p>}
                {c.catalogue_meta?.duration_note && <p className="mt-1 text-xs text-slate-600">{c.catalogue_meta.duration_note}</p>}
                {c.catalogue_meta?.source_checked_on && <p className="mt-1 text-xs text-slate-600">Source checked: {c.catalogue_meta.source_checked_on}</p>}
                {/* skills chips */}
                {Array.isArray(c.skills) && c.skills.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.skills.slice(0, 8).map((s, i) => (
                      <span key={i} className="rounded-full border px-2 py-0.5 text-xs text-slate-700">
                        {s}
                      </span>
                    ))}
                  </div>
                )}

                {/* WHY THIS */}
                {explanations.length > 0 && (
                  <div className="mt-4 rounded-lg border bg-white p-3">
                    <div className="text-sm font-semibold text-slate-900">Why this</div>
                    <ul className="mt-1 list-disc pl-5 text-sm text-slate-700">
                      {explanations.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {c.url && (
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-white hover:bg-slate-800"
                    >
                      View course
                    </a>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button disabled={actionBusy || c.is_saved} className="rounded border px-3 py-1.5 disabled:opacity-50" onClick={() => doAction(c.id, "save")}>{c.is_saved ? "Saved" : "Save"}</button>
                  <button disabled={actionBusy} className="rounded border px-3 py-1.5" onClick={() => doAction(c.id, "hide")}>Hide</button>
                  <button disabled={actionBusy} className="rounded border px-3 py-1.5" onClick={() => doAction(c.id, "completed")}>Completed</button>
                </div>

                {/* (Optional) utility score for QA */}
                {/* {typeof c.utility !== "undefined" && (
                  <div className="mt-2 text-xs text-slate-500">Utility: {c.utility}</div>
                )} */}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
