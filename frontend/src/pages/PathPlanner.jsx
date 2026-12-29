import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { CareerPage, CareerNotice, SkillTags } from "../components/CareerUI.jsx";

/**
 * Path Planner
 * - Lets user review/edit target skills (prefilled from ?seed=skill_gaps via sessionStorage set in Recommendations)
 * - Calls POST /api/paths to build a plan
 * - Renders ordered steps with cumulative hours & coverage
 *
 * Props:
 *  - api: string
 */
export default function PathPlanner({ api }) {
    const token = localStorage.getItem("token");
    const { search } = useLocation();

    const [targetText, setTargetText] = useState("");
    const [coreText, setCoreText] = useState("");
    const [pricePref, setPricePref] = useState("any");
    const [maxHours, setMaxHours] = useState("");
    const [plan, setPlan] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    // Seed from sessionStorage if coming from Recommendations
    useEffect(() => {
        const seed = new URLSearchParams(search).get("seed");
        if (seed === "skill_gaps") {
            try {
                const gapsJson = sessionStorage.getItem("skill_gaps");
                if (gapsJson) {
                    const gaps = JSON.parse(gapsJson);
                    if (Array.isArray(gaps) && gaps.length) {
                        setTargetText(gaps.join(", "));
                    }
                }
            } catch { }
        }
    }, [search]);

    const targetSkills = useMemo(() =>
        targetText.split(",").map(s => s.trim()).filter(Boolean), [targetText]
    );
    const coreSkills = useMemo(() =>
        coreText.split(",").map(s => s.trim()).filter(Boolean), [coreText]
    );

    async function build() {
        setLoading(true);
        setError("");
        setPlan(null);
        try {
            const body = {
                target_skills: targetSkills,
                core_skills: coreSkills,
                price_pref: pricePref,
            };
            if (maxHours) body.max_hours = Number(maxHours);
            const resp = await fetch(`${api}/paths`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify(body),
            });
            if (!resp.ok) {
                const j = await resp.json().catch(() => ({}));
                throw new Error(j.error || `Build failed (${resp.status})`);
            }
            const j = await resp.json();
            setPlan(j);
        } catch (e) {
            setError(e.message || "Build failed");
        } finally {
            setLoading(false);
        }
    }

    if (!token) {
        return <CareerPage title="Learning Path" width="medium"><div className="career-empty">Please log in to build a personalized path.</div></CareerPage>;
    }

    return (
        <CareerPage title="Build your learning path" width="medium"
            intro="We’ll suggest a sequence using estimated hours and curated skill tags. Resources without reported duration are excluded; free/paid filters exclude unknown access terms. Estimates are not guaranteed completion times.">
            <section className="career-panel" aria-label="Learning path preferences">
                <div className="career-field-grid">
                    <div className="career-field">
                        <label htmlFor="path-target">Target skills (comma separated)</label>
                        <textarea id="path-target" rows={4} value={targetText}
                            onChange={(e) => setTargetText(e.target.value)} placeholder="e.g., SQL, Tableau, Python, Data Visualization" />
                        <p className="career-small">Tip: If you came from Recommendations, we prefilled your current skill gaps.</p>
                    </div>
                    <div className="career-field">
                        <label htmlFor="path-core">Core skills (optional)</label>
                        <textarea id="path-core" rows={4} value={coreText}
                            onChange={(e) => setCoreText(e.target.value)} placeholder="Skills to prioritize as a milestone (subset of target skills)" />
                    </div>
                    <div className="career-field">
                        <label htmlFor="path-budget">Budget preference</label>
                        <select id="path-budget" value={pricePref} onChange={(e) => setPricePref(e.target.value)}>
                            <option value="any">Any</option><option value="free">Free</option><option value="paid">Paid</option>
                        </select>
                    </div>
                    <div className="career-field">
                        <label htmlFor="path-hours">Max total hours (optional)</label>
                        <input id="path-hours" type="number" min="1" value={maxHours} onChange={(e) => setMaxHours(e.target.value)} />
                    </div>
                </div>
                <div className="career-actions">
                    <button onClick={build} disabled={loading || targetSkills.length === 0} className="career-button career-primary">
                        {loading ? "Building..." : "Build path"}
                    </button>
                </div>
                {error && <CareerNotice kind="error">{error}</CareerNotice>}
            </section>

            {plan && (
                <section aria-label="Learning path results">
                    <div className="career-results-header">
                        <h2>Your plan</h2>
                        <p role="status">{plan.plan?.length || 0} steps</p>
                    </div>
                    <div className="career-panel">
                        <dl className="career-meta">
                            <div><dt>Total hours</dt><dd>{plan.summary?.total_hours ?? 0}</dd></div>
                            {typeof plan.summary?.coverage_percent === "number" && <div><dt>Skill coverage</dt><dd>{plan.summary.coverage_percent}%</dd></div>}
                            {typeof plan.meta?.learning_time_per_week === "number" && (
                                <div><dt>Estimated weeks</dt><dd>~{plan.meta?.hint_weeks_for_all} at {plan.meta?.learning_time_per_week}h/week</dd></div>
                            )}
                            {typeof plan.summary?.milestones?.core_complete_hours === "number" && (
                                <div><dt>Core skills complete</dt><dd>~{plan.summary.milestones.core_complete_hours}h</dd></div>
                            )}
                        </dl>
                        {(!plan.plan || plan.plan.length === 0) ? (
                            <p className="career-description">Couldn’t build a path with the given constraints.</p>
                        ) : (
                            <ol className="career-path-list">
                                {plan.plan.map((step, i) => (
                                    <li key={i} className="career-card">
                                        <p className="career-eyebrow">Step {i + 1} · ≈ {step.course.duration_hours}h (cumulative ≈ {step.cumulative_hours}h)</p>
                                        <h3>{step.course.title}</h3>
                                        <p className="career-description">
                                            {step.course.provider}
                                            {typeof step.course.price !== "undefined" && <> · {step.course.price === "free" ? "Free" : step.course.price === "paid" ? "Paid" : "Price unknown"}</>}
                                            {step.course.rating != null && <> · Rating: {step.course.rating}</>}
                                        </p>
                                        {step.course.catalogue_meta?.access_note && <p className="career-small">{step.course.catalogue_meta.access_note}</p>}
                                        {step.course.catalogue_meta?.duration_note && <p className="career-small">{step.course.catalogue_meta.duration_note}</p>}
                                        {step.course.catalogue_meta?.source_checked_on && <p className="career-small">Source checked: {step.course.catalogue_meta.source_checked_on}</p>}
                                        {Array.isArray(step.new_skills) && step.new_skills.length > 0 && (
                                            <div className="career-actions"><strong>Newly covered</strong><SkillTags skills={step.new_skills} limit={step.new_skills.length} /></div>
                                        )}
                                        {step.coverage?.covered && (
                                            <div className="career-small">
                                                Coverage after step: <b>{step.coverage.percent}%</b>
                                                <div className="career-progress" aria-hidden="true"><span style={{width: `${Math.min(100,Math.max(0,Number(step.coverage.percent)||0))}%`}} /></div>
                                            </div>
                                        )}
                                        {step.course.url && <div className="career-actions"><a className="career-button career-primary" href={step.course.url} target="_blank" rel="noreferrer">View course <span aria-hidden="true">↗</span></a></div>}
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>
                </section>
            )}
        </CareerPage>
    );
}
