import React, { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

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

    if (!token) {
        return (
            <div className="mx-auto max-w-3xl p-6">
                <h1 className="text-2xl font-bold">Learning Path</h1>
                <p className="text-slate-600 mt-2">Please log in to build a personalized path.</p>
            </div>
        );
    }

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

    return (
        <div className="mx-auto max-w-5xl p-6">
            <h1 className="text-2xl font-bold">Build your learning path</h1>
            <p className="text-slate-600">
                We’ll suggest a sequence using estimated hours and curated skill tags. Resources without reported duration are excluded; free/paid filters exclude unknown access terms. Estimates are not guaranteed completion times.
            </p>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700">Target skills (comma separated)</label>
                    <textarea
                        rows={4}
                        value={targetText}
                        onChange={(e) => setTargetText(e.target.value)}
                        placeholder="e.g., SQL, Tableau, Python, Data Visualization"
                        className="w-full rounded-xl border px-3 py-2"
                    />
                    <p className="text-xs text-slate-500">
                        Tip: If you came from Recommendations, we prefilled your current skill gaps.
                    </p>
                </div>

                <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700">Core skills (optional)</label>
                    <textarea
                        rows={4}
                        value={coreText}
                        onChange={(e) => setCoreText(e.target.value)}
                        placeholder="Skills to prioritize as a milestone (subset of target skills)"
                        className="w-full rounded-xl border px-3 py-2"
                    />
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-medium text-slate-700">Budget preference</label>
                            <select
                                value={pricePref}
                                onChange={(e) => setPricePref(e.target.value)}
                                className="w-full rounded-xl border px-3 py-2"
                            >
                                <option value="any">Any</option>
                                <option value="free">Free</option>
                                <option value="paid">Paid</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-slate-700">Max total hours (optional)</label>
                            <input
                                type="number"
                                min="1"
                                value={maxHours}
                                onChange={(e) => setMaxHours(e.target.value)}
                                className="w-full rounded-xl border px-3 py-2"
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div className="mt-4">
                <button
                    onClick={build}
                    disabled={loading || targetSkills.length === 0}
                    className="rounded-2xl bg-slate-900 px-5 py-2.5 text-white shadow hover:bg-slate-800 disabled:opacity-50"
                >
                    {loading ? "Building..." : "Build path"}
                </button>
                {error && (
                    <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                        {error}
                    </div>
                )}
            </div>

            {plan && (
                <div className="mt-8">
                    <h2 className="text-xl font-semibold">Your plan</h2>
                    <div className="text-slate-600 text-sm">
                        Total hours: <b>{plan.summary?.total_hours ?? 0}</b>
                        {typeof plan.meta?.learning_time_per_week === "number" && (
                            <> • ~{plan.meta?.hint_weeks_for_all} weeks at {plan.meta?.learning_time_per_week}h/week</>
                        )}
                        {typeof plan.summary?.milestones?.core_complete_hours === "number" && (
                            <> • Core skills complete at ~<b>{plan.summary.milestones.core_complete_hours}</b>h</>
                        )}
                    </div>

                    {(!plan.plan || plan.plan.length === 0) ? (
                        <div className="mt-3 text-slate-600">Couldn’t build a path with the given constraints.</div>
                    ) : (
                        <ol className="mt-4 space-y-4">
                            {plan.plan.map((step, i) => (
                                <li key={i} className="rounded-2xl border bg-white p-5 shadow-sm">
                                    <div className="text-xs uppercase tracking-wide text-slate-500">
                                        Step {i + 1} • ≈ {step.course.duration_hours}h (cumulative ≈ {step.cumulative_hours}h)
                                    </div>
                                    <div className="mt-1 text-lg font-semibold">
                                        {step.course.title}
                                    </div>
                                    <div className="text-sm text-slate-600">
                                        {step.course.provider} {step.course.url && (
                                            <>• <a href={step.course.url} target="_blank" rel="noreferrer" className="underline">View</a></>
                                        )}
                                        {typeof step.course.price !== "undefined" && <> • {step.course.price === "free" ? "Free" : step.course.price === "paid" ? "Paid" : "Price unknown"}</>}
                                        {step.course.rating != null && <> • Rating: {step.course.rating}</>}
                                    </div>

                                    {step.course.catalogue_meta?.access_note && <p className="mt-2 text-xs text-slate-600">{step.course.catalogue_meta.access_note}</p>}
                                    {step.course.catalogue_meta?.duration_note && <p className="mt-1 text-xs text-slate-600">{step.course.catalogue_meta.duration_note}</p>}
                                    {step.course.catalogue_meta?.source_checked_on && <p className="mt-1 text-xs text-slate-600">Source checked: {step.course.catalogue_meta.source_checked_on}</p>}
                                    {/* Newly covered skills */}
                                    {Array.isArray(step.new_skills) && step.new_skills.length > 0 && (
                                        <div className="mt-3">
                                            <div className="text-sm font-medium text-slate-900">Newly covered</div>
                                            <div className="mt-1 flex flex-wrap gap-2">
                                                {step.new_skills.map((s, j) => (
                                                    <span key={j} className="rounded-full border px-2 py-0.5 text-xs text-slate-700">
                                                        {s}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {/* Coverage after this step */}
                                    {step.coverage?.covered && (
                                        <div className="mt-3 text-sm text-slate-700">
                                            Coverage after step: <b>{step.coverage.percent}%</b>
                                        </div>
                                    )}
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
            )}
        </div>
    );
}