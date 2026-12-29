import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CareerPage, CareerNotice, CourseCard } from "../components/CareerUI.jsx";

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
        <CareerPage title="Course Directory" intro="Browse source-checked learning resources. Verify current access and prices on the provider website.">
            <section className="career-panel" aria-label="Search and filter courses">
                <div className="career-search-row">
                    <div className="career-field">
                        <label htmlFor="course-search">Search courses</label>
                        <input id="course-search" type="search" value={q} onChange={(e) => setParam("q", e.target.value)}
                            placeholder="Search title, provider, skills…" />
                    </div>
                    <div className="career-field">
                        <label htmlFor="course-sort">Sort results</label>
                        <select id="course-sort" value={sort} onChange={(e) => setParam("sort", e.target.value)}>
                            <option value="new">Recently added</option>
                            <option value="rating">Top rated (where reported)</option>
                            <option value="popular">Most reviewed (where reported)</option>
                            <option value="price_asc">Free first</option>
                            <option value="price_desc">Paid first</option>
                        </select>
                    </div>
                    <div className="career-field">
                        <label htmlFor="course-limit">Results per page</label>
                        <select id="course-limit" value={String(limit)} onChange={(e) => setParam("limit", Number(e.target.value))}>
                            {[12, 24, 36, 48, 60, 100].map(n => <option key={n} value={n}>{n} / Page</option>)}
                        </select>
                    </div>
                </div>
                <div className="career-field-grid career-field-grid--filters">
                    <div className="career-field">
                        <label htmlFor="course-level">Level</label>
                        <input id="course-level" value={level} onChange={(e) => setParam("level", e.target.value)} placeholder="e.g. beginner" />
                    </div>
                    <div className="career-field">
                        <label htmlFor="course-provider">Provider</label>
                        <input id="course-provider" value={provider} onChange={(e) => setParam("provider", e.target.value)} placeholder="e.g. Coursera" />
                    </div>
                    <div className="career-field">
                        <label htmlFor="course-price">Price</label>
                        <select id="course-price" value={price} onChange={(e) => setParam("price", e.target.value)}>
                            <option value="">All prices</option><option value="free">Free</option><option value="paid">Paid</option>
                        </select>
                    </div>
                    <div className="career-field">
                        <label htmlFor="course-skill">Skill</label>
                        <input id="course-skill" value={skill} onChange={(e) => setParam("skill", e.target.value)} placeholder="e.g. React" />
                    </div>
                </div>
            </section>
            {loading && <CareerNotice>Loading courses…</CareerNotice>}
            {error && <CareerNotice kind="error">{error}</CareerNotice>}
            {!loading && !error && (
                <section aria-label="Course results">
                    <div className="career-results-header">
                        <h2>Learning resources</h2>
                        <p role="status">Showing <b>{pageInfo.from}</b>–<b>{pageInfo.to}</b> of <b>{data.total}</b></p>
                    </div>
                    {data.items.length === 0 ? <div className="career-empty">No courses found.</div> : (
                        <ul className="career-course-grid">
                            {data.items.map(c => <CourseCard key={c.id} course={c} />)}
                        </ul>
                    )}
                    <div className="career-pagination" aria-label="Course pagination">
                        <button disabled={!canPrev} onClick={() => setParam("page", Math.max(page - 1, 1))} className="career-button career-outline">← Prev</button>
                        <span>Page <b>{data.page}</b> of <b>{data.totalPages}</b></span>
                        <button disabled={!canNext} onClick={() => setParam("page", Math.min(page + 1, data.totalPages))} className="career-button career-outline">Next →</button>
                    </div>
                </section>
            )}
        </CareerPage>
    );
}
