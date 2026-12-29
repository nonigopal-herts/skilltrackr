import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";

function useDebounced(value, delay = 400) {
    const [v, setV] = useState(value);
    useEffect(() => {
        const t = setTimeout(() => setV(value), delay);
        return () => clearTimeout(t);
    }, [value, delay]);
    return v;
}

export default function Courses({ api }) {
    const [params, setParams] = useSearchParams();
    const [data, setData] = useState({ items: [], page: 1, limit: 24, total: 0, totalPages: 1 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const q = params.get("q") || "";
    const level = params.get("level") || "";
    const provider = params.get("provider") || "";
    const price = params.get("price") || "";
    const skill = params.get("skill") || "";   // NEW
    const page = parseInt(params.get("page") || "1", 10);
    const limit = parseInt(params.get("limit") || "24", 10);
    const sort = params.get("sort") || "new";

    const debouncedQ = useDebounced(q, 400);

    const setParam = (key, val) => {
        const next = new URLSearchParams(params);
        if (val === "" || val == null) next.delete(key);
        else next.set(key, String(val));
        if (["q", "sort", "limit", "level", "provider", "price", "skill"].includes(key)) next.set("page", "1");
        setParams(next, { replace: true });
    };

    useEffect(() => {
        (async () => {
            try {
                setLoading(true);
                setError("");
                const qs = new URLSearchParams({
                    q: debouncedQ,
                    page: String(page),
                    limit: String(limit),
                    sort,
                });
                if (level) qs.set("level", level);
                if (provider) qs.set("provider", provider);
                if (price) qs.set("price", price);
                if (skill) qs.set("skill", skill);

                const resp = await fetch(`${api}/courseDirectory?${qs.toString()}`);
                if (!resp.ok) throw new Error(`Failed to load courses (${resp.status})`);
                const json = await resp.json();
                setData(json);
            } catch (e) {
                setError(e.message || "Failed to load courses");
            } finally {
                setLoading(false);
            }
        })();
    }, [api, debouncedQ, page, limit, sort, level, provider, price, skill]);

    const canPrev = data.page > 1;
    const canNext = data.page < data.totalPages;

    const pageInfo = useMemo(() => {
        const from = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
        const to = Math.min(data.page * data.limit, data.total);
        return { from, to };
    }, [data.page, data.limit, data.total]);

    return (
        <div className="mx-auto max-w-6xl p-6">
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold">Course Directory</h1>
                    <p className="text-slate-600">Browse source-checked learning resources. Verify current access and prices on the provider website.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    <input
                        aria-label="Search courses"
                        value={q}
                        onChange={(e) => setParam("q", e.target.value)}
                        placeholder="Search title, provider, skills…"
                        className="w-64 rounded-xl border px-3 py-2"
                    />
                    <select value={sort} onChange={(e) => setParam("sort", e.target.value)} className="rounded-xl border px-3 py-2">
                        <option value="new">Recently added</option>
                        <option value="rating">Top rated (where reported)</option>
                        <option value="popular">Most reviewed (where reported)</option>
                        <option value="price_asc">Free first</option>
                        <option value="price_desc">Paid first</option>
                    </select>
                    <select value={String(limit)} onChange={(e) => setParam("limit", Number(e.target.value))} className="rounded-xl border px-3 py-2">
                        {[12, 24, 36, 48, 60, 100].map(n => <option key={n} value={n}>{n} / Page</option>)}
                    </select>
                </div>
            </div>

            {/* Filters row */}
            <div className="mb-6 flex flex-wrap items-center gap-3">
                <input
                    value={level}
                    onChange={(e) => setParam("level", e.target.value)}
                    placeholder="Level (e.g., beginner)"
                    className="w-48 rounded-xl border px-3 py-2"
                />
                <input
                    value={provider}
                    onChange={(e) => setParam("provider", e.target.value)}
                    placeholder="Provider (e.g., Coursera)"
                    className="w-56 rounded-xl border px-3 py-2"
                />
                <select aria-label="Price" value={price} onChange={(e) => setParam("price", e.target.value)} className="w-36 rounded-xl border px-3 py-2">
                    <option value="">All prices</option>
                    <option value="free">Free</option>
                    <option value="paid">Paid</option>
                </select>
                <input
                    value={skill}
                    onChange={(e) => setParam("skill", e.target.value)}
                    placeholder="Skill (e.g., React)"
                    className="w-48 rounded-xl border px-3 py-2"
                />
            </div>

            {loading && <div className="text-slate-600">Loading courses…</div>}
            {error && <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">{error}</div>}

            {!loading && !error && (
                <>
                    <div className="mb-3 text-sm text-slate-600">
                        Showing <b>{pageInfo.from}</b>–<b>{pageInfo.to}</b> of <b>{data.total}</b>
                    </div>

                    {data.items.length === 0 ? (
                        <div className="text-slate-600">No courses found.</div>
                    ) : (
                        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {data.items.map((c) => (
                                <li key={c.id} className="rounded-2xl border bg-white p-5 shadow-sm">
                                    <div className="text-xs uppercase tracking-wide text-slate-500">
                                        {c.provider || c.platform || "Provider"}{c.catalogue_meta?.resource_type && <> · {c.catalogue_meta.resource_type.replaceAll("_", " ")}</>}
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
                                        {c.rating != null && <span>Rating: <b>{c.rating}/5</b>{c.num_ratings != null && ` (${c.num_ratings.toLocaleString()} reviews)`}</span>}

                                    </div>

                                    {c.catalogue_meta?.access_note && <p className="mt-2 text-xs text-slate-600">{c.catalogue_meta.access_note}</p>}
                                    {c.catalogue_meta?.duration_note && <p className="mt-1 text-xs text-slate-600">{c.catalogue_meta.duration_note}</p>}
                                    {c.catalogue_meta?.source_checked_on && <p className="mt-1 text-xs text-slate-600">Source checked: {c.catalogue_meta.source_checked_on}</p>}
                                    {/* skills */}
                                    {Array.isArray(c.skills) && c.skills.length > 0 && (
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            {c.skills.slice(0, 8).map((s, i) => (
                                                <span key={i} className="rounded-full border px-2 py-0.5 text-xs text-slate-700">{s}</span>
                                            ))}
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
                            ))}
                        </ul>
                    )}

                    {/* Pagination */}
                    <div className="mt-8 flex items-center justify-between">
                        <button
                            disabled={!canPrev}
                            onClick={() => setParam("page", Math.max(page - 1, 1))}
                            className={`rounded-xl border px-3 py-2 ${!canPrev ? "opacity-50 cursor-not-allowed" : "hover:bg-white"}`}
                        >
                            ← Prev
                        </button>
                        <div className="text-sm text-slate-600">
                            Page <b>{data.page}</b> of <b>{data.totalPages}</b>
                        </div>
                        <button
                            disabled={!canNext}
                            onClick={() => setParam("page", Math.min(page + 1, data.totalPages))}
                            className={`rounded-xl border px-3 py-2 ${!canNext ? "opacity-50 cursor-not-allowed" : "hover:bg-white"}`}
                        >
                            Next →
                        </button>
                    </div>
                </>
            )}
        </div>
    );
}
