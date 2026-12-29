/**
 * /api/recommendations: build query text, get embedding from parsing service,
 * vector search in Postgres, and re-rank with simple rules.
 */
/*
import { Router } from 'express';
//import fetch from 'node-fetch';
import { query } from '../sql/db';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

// Simple target role -> desired skills map for gap calculation
const ROLE_SKILLS: Record<string, string[]> = {
  "frontend developer": ["HTML", "CSS", "JavaScript", "React", "TypeScript", "Git", "REST"],
  "backend developer": ["Node.js", "Express", "PostgreSQL", "REST", "Docker", "Git"],
  "data analyst": ["Python", "Pandas", "SQL", "Data Visualization", "Statistics"],
  "devops engineer": ["Linux", "Docker", "Kubernetes", "CI/CD", "AWS", "Terraform"]
};

function overlap(a: string[], b: string[]) {
  const A = new Set(a.map(s => s.toLowerCase()));
  let c = 0;
  for (const x of b) if (A.has(x.toLowerCase())) c++;
  return c;
}

router.post('/', requireAuth, async (req: AuthRequest, res) => {
  const userId = req.user!.id;
  const { level_pref, price_pref } = req.body || {};

  // Load profile
  const profRes = await query(`SELECT * FROM profiles WHERE user_id=$1`, [userId]);
  const profile = profRes.rows[0] || {};
  const role = (profile.target_role || '').toLowerCase();
  const desiredSkills = ROLE_SKILLS[role] || [];

  // Load user skills with levels
  const us = await query(`
    SELECT s.name, us.level FROM user_skills us
    JOIN skills s ON s.id = us.skill_id WHERE us.user_id=$1`, [userId]);
  const userSkills = us.rows.map((r: any) => r.name);

  // Compute gaps
  const gaps = desiredSkills.filter(s => !userSkills.map(u => u.toLowerCase()).includes(s.toLowerCase()));

  // Build query text
  const queryText = `Target role: ${profile.target_role || 'unknown'}. Current skills: ${userSkills.join(', ') || 'none'}. Gaps: ${gaps.join(', ') || 'unspecified'}. Preferences: level ${level_pref || 'any'}, price ${price_pref || profile.budget_pref || 'any'}. Interests: ${(profile.interests || []).join(', ')}.`;

  // Get embedding from parsing service
  const parsingUrl = process.env.PARSING_URL || 'http://parsing:8001';
  const embResp = await fetch(`${parsingUrl}/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts: [queryText] })
  });
  const embData = await embResp.json();
  const vec = embData.vectors[0]; // number[] length 384

  // Vector search in Postgres (top 80)
  const vecStr = '[' + vec.join(',') + ']'; // vector literal
  // Exclude hidden courses for this user
  const top = await query(`
    WITH hidden AS (
      SELECT course_id FROM user_course_actions WHERE user_id=$1 AND action='hide'
    )
    SELECT c.*, 1 - (e.embedding <=> $2::vector) AS sim
    FROM course_embeddings e
    JOIN courses c ON c.id = e.course_id
    WHERE c.id NOT IN (SELECT course_id FROM hidden)
    ORDER BY e.embedding <-> $2::vector
    LIMIT 80
  `, [userId, vecStr]);

  // Re-rank
  const results = top.rows.map((c: any) => {
    const cSkills: string[] = c.skills || [];
    const sim = Number(c.sim) || 0;
    const ov = overlap(gaps, cSkills);
    const overlapScore = Math.min(1, ov / Math.max(1, gaps.length));
    const quality = (Number(c.rating) || 0) * Math.log(1 + (Number(c.num_ratings) || 0));
    const qualityNorm = Math.min(1, quality / 10); // crude norm
    const constraint = ((price_pref && price_pref !== 'any') ? (c.price === price_pref ? 1 : 0) : 0.5);
    const levelPenalty = (level_pref && c.level && level_pref !== 'any' && c.level !== level_pref) ? -0.2 : 0;

    const score = 0.55 * sim + 0.20 * overlapScore + 0.15 * qualityNorm + 0.10 * constraint + levelPenalty;
    const why = [
      ov > 0 ? `Targets your gaps: ${gaps.filter(g => cSkills.map(cs => cs.toLowerCase()).includes(g.toLowerCase())).join(', ')}` : null,
      c.level ? `Level: ${c.level}` : null,
      c.price ? `Price: ${c.price}` : null,
      c.rating ? `Rating: ${c.rating}★ (${c.num_ratings || 0})` : null
    ].filter(Boolean).join(' • ');

    return { ...c, score, why };
  }).sort((a: any, b: any) => b.score - a.score).slice(0, 10);

  res.json({ queryText, gaps, results });
});

export default router;
*/

/**
 * Minimal recommendation route that:
 *  - builds a lightweight user context from profile (+ optional resume_skills)
 *  - ranks courses with a simple scoring function (skills/interest/role match + rating)
 *  - attaches human-readable explanations per course
 *
 * Tables used:
 *  - profiles(user_id, target_role, interests text[], learning_time_per_week int, budget_pref text, preferred_language text)
 *  - resume_skills(user_id, skill text)    // optional; route works if missing
 *  - courses(id, title, provider, description, level, duration_hours, price, url, category, rating, language, skills text[])
 */

/*
import { Router } from "express";
import { query } from "../sql/db";
import { requireAuth, AuthRequest } from "../middleware/auth";

const router = Router();
*/
/* ---------------------------- helpers ---------------------------- */
/*
type UserCtx = {
  target_role?: string;
  interests: string[];
  learning_time_per_week?: number;
  budget_pref?: "any" | "free" | "paid";
  preferred_language?: string;
  skills: string[];
};

function toLowerArray(x: any[]): string[] {
  return (x || []).map((s) => String(s).toLowerCase());
}
function topN<T>(arr: T[], n = 4) {
  return (arr || []).filter(Boolean).slice(0, n);
}
function weeksToComplete(durationHours?: number, hoursPerWeek?: number) {
  if (!durationHours || !hoursPerWeek || hoursPerWeek <= 0) return undefined;
  const weeks = Math.ceil(durationHours / hoursPerWeek);
  return `${weeks} week${weeks > 1 ? "s" : ""}`;
}

async function getUserCtx(userId: string): Promise<UserCtx> {
  const p = await query(
    `SELECT target_role, interests, learning_time_per_week, budget_pref, preferred_language
     FROM profiles WHERE user_id=$1`,
    [userId]
  );
  const prof = p.rows[0] || {};
  let resumeSkills: string[] = [];
  try {
    const rs = await query(
      `SELECT skill FROM resume_skills WHERE user_id=$1`,
      [userId]
    );
    resumeSkills = rs.rows.map((r: any) => r.skill).filter(Boolean);
  } catch {
    // table might not exist in your setup—safe to ignore
  }
  return {
    target_role: prof.target_role || undefined,
    interests: Array.isArray(prof.interests) ? prof.interests : [],
    learning_time_per_week: prof.learning_time_per_week || undefined,
    budget_pref: prof.budget_pref || "any",
    preferred_language: prof.preferred_language || undefined,
    skills: resumeSkills,
  };
}
*/
/**
 * Build human-readable reasons for this course given the user context.
 */
/*
function buildExplanations(user: UserCtx, course: any): string[] {
  const bullets: string[] = [];

  const userSkills = toLowerArray(user.skills);
  const courseSkills = toLowerArray(course.skills || []);
  const userInterests = toLowerArray(user.interests);

  // Matched & missing skills
  if (courseSkills.length && userSkills.length) {
    const matched = courseSkills.filter((s) => userSkills.includes(s));
    const missing = courseSkills.filter((s) => !userSkills.includes(s));
    if (matched.length) bullets.push(`Matches your skills: ${topN(matched, 3).join(", ")}`);
    if (missing.length) bullets.push(`Helps you cover gaps: ${topN(missing, 3).join(", ")}`);
  }

  // Interests alignment (fallback if no resume skills)
  if ((!userSkills.length && userInterests.length) && courseSkills.length) {
    const hits = courseSkills.filter((s) =>
      userInterests.some((i) => s.includes(i))
    );
    if (hits.length) bullets.push(`Aligns with your interests: ${topN(hits, 3).join(", ")}`);
  }

  // Duration fit
  const weeks = weeksToComplete(course.duration_hours, user.learning_time_per_week);
  if (weeks && user.learning_time_per_week) {
    bullets.push(`Fits ~${user.learning_time_per_week}h/week plan (≈ ${weeks})`);
  }

  // Budget fit
  if (typeof course.price !== "undefined" && user.budget_pref) {
    if (user.budget_pref === "free" && Number(course.price) === 0) {
      bullets.push("Budget-friendly: Free course");
    } else if (user.budget_pref === "paid" && Number(course.price) > 0) {
      bullets.push("Paid option as you prefer");
    } else if (user.budget_pref === "any") {
      bullets.push("Good value for your goals");
    }
  }

  // Language/provider signal
  if (user.preferred_language && course.language === user.preferred_language) {
    bullets.push(`Offered in your preferred language (${course.language})`);
  }
  if (course.provider) {
    bullets.push(`From ${course.provider}`);
  }

  return topN(bullets, 4);
}
*/

/**
 * Lightweight scoring: overlap with skills/interests + role/category hint + rating
 * Keep it simple; you can replace with your real model later.
 */
/*
function scoreCourse(user: UserCtx, course: any): number {
  const userSkills = toLowerArray(user.skills);
  const courseSkills = toLowerArray(course.skills || []);
  const userInterests = toLowerArray(user.interests);
  const role = (user.target_role || "").toLowerCase();

  let score = 0;

  // Skill overlap
  const overlap = courseSkills.filter((s) => userSkills.includes(s)).length;
  score += overlap * 3;

  // Interest overlap (soft)
  const interestHits = courseSkills.filter((s) =>
    userInterests.some((i) => s.includes(i))
  ).length;
  score += interestHits * 1.5;

  // Role/category keyword match
  const hay = `${course.title || ""}  ${course.description || ""}`.toLowerCase();
  if (role && hay.includes(role)) score += 2;

  // Shorter duration often preferred (small bonus if <= 30h)
  if (typeof course.duration_hours === "number" && course.duration_hours > 0) {
    if (course.duration_hours <= 30) score += 1.5;
    else if (course.duration_hours <= 60) score += 0.5;
  }

  // Rating bonus
  const rating = Number(course.rating || 0);
  score += Math.min(Math.max(rating, 0), 5) * 0.6;

  return score;
}
*/

/* ----------------------------- route ----------------------------- */

/**
 * GET /api/recommendations
 * Optional query: ?limit=10
 * Returns:
 * {
 *   items: Array<{ ...course, explanations: string[] }>,
 *   explanations: { [courseId: string]: string[] }
 * }
 */
/*
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const limit = Math.min(Math.max(parseInt(String(req.query.limit || "12"), 10) || 12, 1), 50);

    // 1) Get user context
    const user = await getUserCtx(userId);

    // 2) Fetch candidate courses (you can add WHEREs to narrow by role/category)
    const r = await query(
      `SELECT id, title, provider, description, level, duration_hours, price, url,  rating, language, skills
       FROM courses
       WHERE (title IS NOT NULL)  -- trivial guard
       LIMIT 500`
    );
    const candidates = r.rows;

    // 3) Score & sort
    const scored = candidates
      .map((c) => ({ ...c, _score: scoreCourse(user, c) }))
      .sort((a, b) => b._score - a._score)
      .slice(0, limit);

    // 4) Attach explanations
    const items = scored.map((c) => {
      const explanations = buildExplanations(user, c);
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { _score, ...rest } = c;
      return { ...rest, explanations };
    });

    // 5) Convenience map
    const explanationsMap = Object.fromEntries(
      items.map((c: any) => [c.id, c.explanations])
    );

    res.json({ items, explanations: explanationsMap });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: "Failed to generate recommendations" });
  }
});

export default router;
*/




/*With MAUT & MMR*/
/*
import { Router } from "express";
import { query } from "../sql/db";
import { requireAuth, AuthRequest } from "../middleware/auth";
*/
/**
 * Recommendations with:
 *  - MAUT (Multi-Attribute Utility Theory) weighting (relevance, rating, duration, price)
 *  - MMR (Maximal Marginal Relevance) diversification (cosine via embeddings or TF-IDF fallback)
 *  - Human-readable explanations per course
 *
 * Query params (all optional):
 *   limit        number   default 12, max 50
 *   w_relevance  number   default 0.5   (0..1)
 *   w_rating     number   default 0.2
 *   w_duration   number   default 0.2   (shorter = better)
 *   w_price      number   default 0.1   (cheaper = better; free = best)
 *   mmr_lambda   number   default 0.6   (0..1: 1 = pure relevance, 0 = pure diversity)
 */

//const router = Router();

/* ---------------------------- helpers ---------------------------- */
/*
type UserCtx = {
  target_role?: string;
  interests: string[];
  learning_time_per_week?: number;
  budget_pref?: "any" | "free" | "paid";
  preferred_language?: string;
  skills: string[];
};

type Weights = {
  w_relevance: number;
  w_rating: number;
  w_duration: number;
  w_price: number;
};

function clamp(n: number, min = 0, max = 1) {
  return Math.min(Math.max(n, min), max);
}
function toLowerArray(x: any[]): string[] {
  return (x || []).map((s) => String(s).toLowerCase());
}
function topN<T>(arr: T[], n = 4) {
  return (arr || []).filter(Boolean).slice(0, n);
}
function weeksToComplete(durationHours?: number, hoursPerWeek?: number) {
  if (!durationHours || !hoursPerWeek || hoursPerWeek <= 0) return undefined;
  const weeks = Math.ceil(durationHours / hoursPerWeek);
  return `${weeks} week${weeks > 1 ? "s" : ""}`;
}

async function getUserCtx(userId: string): Promise<UserCtx> {
  const p = await query(
    `SELECT target_role, interests, learning_time_per_week, budget_pref, preferred_language
     FROM profiles WHERE user_id=$1`,
    [userId]
  );
  const prof = p.rows[0] || {};
  let resumeSkills: string[] = [];
  try {
    const rs = await query(
      `SELECT skill FROM resume_skills WHERE user_id=$1`,
      [userId]
    );
    resumeSkills = rs.rows.map((r: any) => r.skill).filter(Boolean);
  } catch {
    // optional table — ignore if missing
  }
  return {
    target_role: prof.target_role || undefined,
    interests: Array.isArray(prof.interests) ? prof.interests : [],
    learning_time_per_week: prof.learning_time_per_week || undefined,
    budget_pref: (prof.budget_pref as any) || "any",
    preferred_language: prof.preferred_language || undefined,
    skills: resumeSkills,
  };
}
*/

/* -------------------------- explanations ------------------------- */
/*
function buildExplanations(user: UserCtx, course: any): string[] {
  const bullets: string[] = [];

  const userSkills = toLowerArray(user.skills);
  const courseSkills = toLowerArray(course.skills || []);
  const userInterests = toLowerArray(user.interests);

  // Matched & missing skills
  if (courseSkills.length && userSkills.length) {
    const matched = courseSkills.filter((s) => userSkills.includes(s));
    const missing = courseSkills.filter((s) => !userSkills.includes(s));
    if (matched.length) bullets.push(`Matches your skills: ${topN(matched, 3).join(", ")}`);
    if (missing.length) bullets.push(`Helps you cover gaps: ${topN(missing, 3).join(", ")}`);
  }

  // Interests alignment
  if ((!userSkills.length && userInterests.length) && courseSkills.length) {
    const hits = courseSkills.filter((s) => userInterests.some((i) => s.includes(i)));
    if (hits.length) bullets.push(`Aligns with your interests: ${topN(hits, 3).join(", ")}`);
  }

  // Duration fit
  const weeks = weeksToComplete(course.duration_hours, user.learning_time_per_week);
  if (weeks && user.learning_time_per_week) {
    bullets.push(`Fits ~${user.learning_time_per_week}h/week plan (≈ ${weeks})`);
  }

  // Budget fit
  if (typeof course.price !== "undefined" && user.budget_pref) {
    if (user.budget_pref === "free" && Number(course.price) === 0) {
      bullets.push("Budget-friendly: Free course");
    } else if (user.budget_pref === "paid" && Number(course.price) > 0) {
      bullets.push("Paid option as you prefer");
    } else if (user.budget_pref === "any") {
      bullets.push("Good value for your goals");
    }
  }

  // Language/provider signal
  if (user.preferred_language && course.language === user.preferred_language) {
    bullets.push(`Offered in your preferred language (${course.language})`);
  }
  if (course.provider) {
    bullets.push(`From ${course.provider}`);
  }

  return topN(bullets, 4);
}
*/

/* ----------------------------- MAUT ------------------------------ */

/**
 * Compute component utilities in [0,1]
 * - relevance: from skills/interests/role signal
 * - rating: rating/5
 * - duration: shorter is better → 1 / (1 + duration/60)  (≈1 for very short, ~0.5 at 60h)
 * - price: cheaper is better; free = 1; clip at some max (e.g., 500)
 */
/*
function relevanceUtility(user: UserCtx, course: any): number {
  const userSkills = toLowerArray(user.skills);
  const courseSkills = toLowerArray(course.skills || []);
  const userInterests = toLowerArray(user.interests);
  const role = (user.target_role || "").toLowerCase();
  const hay = `${course.title || ""} ${course.description || ""}`.toLowerCase();

  // Skill overlap (cap for normalization)
  const overlap = courseSkills.filter((s) => userSkills.includes(s)).length;
  const overlapU = clamp(overlap / 5, 0, 1); // cap at 5 matches → 1.0

  // Interest overlap (softer)
  const interestHits = courseSkills.filter((s) => userInterests.some((i) => s.includes(i))).length;
  const interestU = clamp(interestHits / 5, 0, 1);

  // Role keyword presence
  const roleU = role && hay.includes(role) ? 1 : 0;

  // Combine (weighted average inside relevance bucket)
  return clamp(0.6 * overlapU + 0.25 * interestU + 0.15 * roleU, 0, 1);
}

function ratingUtility(course: any): number {
  const r = Number(course.rating || 0);
  return clamp(r / 5, 0, 1);
}

function durationUtility(course: any): number {
  const h = Number(course.duration_hours || 0);
  if (!h || h < 0) return 0.6; // neutral-ish if missing
  return clamp(1 / (1 + h / 60), 0, 1);
}

function priceUtility(course: any): number {
  const p = Number(course.price);
  if (Number.isNaN(p)) return 0.6;          // neutral if missing
  if (p <= 0) return 1;                      // free is best
  const cap = 500;                           // adjust if your price scale differs
  return clamp(1 - p / cap, 0, 1);           // cheaper = closer to 1
}

function computeMAUT(user: UserCtx, course: any, w: Weights): number {
  const uRel = relevanceUtility(user, course);
  const uRat = ratingUtility(course);
  const uDur = durationUtility(course);
  const uPri = priceUtility(course);

  const sumW = w.w_relevance + w.w_rating + w.w_duration + w.w_price || 1;
  const score =
    (w.w_relevance * uRel +
      w.w_rating * uRat +
      w.w_duration * uDur +
      w.w_price * uPri) / sumW;

  return clamp(score, 0, 1);
}
*/

/* ----------------------------- MMR ------------------------------- */

/**
 * Cosine similarity helpers.
 * If course.embedding exists (number[]), we use that.
 * Else, we build quick TF-IDF vectors from title+description+skills across candidates.
 */
/*
type Vector = number[];

function dot(a: Vector, b: Vector) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
function norm(a: Vector) {
  return Math.sqrt(dot(a, a));
}
function cosineSim(a: Vector, b: Vector) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return 0;
  return dot(a, b) / (na * nb);
}

function buildTfidfVectors(candidates: any[]): { vectors: Record<string, Vector>, vocab: string[] } {
  // Tokenize
  const docs: string[][] = candidates.map((c) => {
    const text = `${c.title || ""} ${c.description || ""} ${(c.skills || []).join(" ")}`.toLowerCase();
    return text
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  });

  // Vocabulary
  const vocabSet = new Set<string>();
  docs.forEach(tokens => tokens.forEach(t => vocabSet.add(t)));
  const vocab = Array.from(vocabSet);
  const vocabIndex = new Map<string, number>(vocab.map((t, i) => [t, i]));

  // DF
  const df = new Array(vocab.length).fill(0);
  docs.forEach((tokens) => {
    const unique = new Set(tokens);
    unique.forEach((t) => {
      const idx = vocabIndex.get(t);
      if (idx !== undefined) df[idx]++;
    });
  });

  const N = candidates.length;
  const idf = df.map((d) => Math.log((N + 1) / (d + 1)) + 1);

  // TF-IDF
  const vectors: Record<string, Vector> = {};
  candidates.forEach((c, i) => {
    const tokens = docs[i];
    const tf = new Array(vocab.length).fill(0);
    tokens.forEach((t) => {
      const idx = vocabIndex.get(t);
      if (idx !== undefined) tf[idx] += 1;
    });
    // normalize tf
    const maxTf = Math.max(...tf, 1);
    const tfidf = tf.map((t, j) => (t / maxTf) * idf[j]);
    vectors[String(c.id)] = tfidf;
  });

  return { vectors, vocab };
}

function getVectors(candidates: any[]): Record<string, Vector> {
  // Prefer precomputed embeddings if present on courses
  const firstHasEmbedding =
    candidates.length &&
    Array.isArray(candidates[0].embedding) &&
    typeof candidates[0].embedding[0] === "number";

  if (firstHasEmbedding) {
    const vectors: Record<string, Vector> = {};
    for (const c of candidates) {
      if (Array.isArray(c.embedding)) vectors[String(c.id)] = c.embedding as number[];
    }
    return vectors;
  }

  // TF-IDF fallback
  return buildTfidfVectors(candidates).vectors;
}
*/

/**
 * MMR selection: choose k items that balance utility and novelty.
 * lambda ∈ [0,1]: higher = more utility focus; lower = more diversity focus.
 */
/*
function mmrSelect(
  candidates: any[],
  k: number,
  lambda: number,
  utilityMap: Record<string, number>,
  vectors: Record<string, Vector>
): any[] {
  const chosen: any[] = [];
  const pool = new Set<string>(candidates.map((c) => String(c.id)));

  // pick best-utility first
  let firstId = candidates
    .slice()
    .sort((a, b) => (utilityMap[String(b.id)] ?? 0) - (utilityMap[String(a.id)] ?? 0))[0]?.id;
  if (firstId == null) return [];
  chosen.push(candidates.find(c => c.id === firstId));
  pool.delete(String(firstId));

  while (chosen.length < k && pool.size > 0) {
    let bestId: string | null = null;
    let bestScore = -Infinity;

    for (const id of pool) {
      const util = utilityMap[id] ?? 0;
      const v = vectors[id] || [];
      let maxSim = 0;
      for (const s of chosen) {
        const vs = vectors[String(s.id)] || [];
        maxSim = Math.max(maxSim, cosineSim(v, vs));
      }
      const mmr = lambda * util - (1 - lambda) * maxSim;
      if (mmr > bestScore) {
        bestScore = mmr;
        bestId = id;
      }
    }

    if (bestId == null) break;
    const next = candidates.find(c => String(c.id) === bestId);
    if (!next) break;
    chosen.push(next);
    pool.delete(bestId);
  }

  return chosen;
}
*/

/* ----------------------------- route ----------------------------- */

/**
 * GET /api/recommendations
 * Returns:
 * {
 *   items: Array<{ ...course, explanations: string[] }>,
 *   explanations: { [courseId: string]: string[] }
 * }
 */
/*
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;

    // params
    const limit = clamp(parseInt(String(req.query.limit ?? "12"), 10) || 12, 1, 50) as number;

    const weights: Weights = {
      w_relevance: Number.isFinite(Number(req.query.w_relevance)) ? Number(req.query.w_relevance) : 0.5,
      w_rating: Number.isFinite(Number(req.query.w_rating)) ? Number(req.query.w_rating) : 0.2,
      w_duration: Number.isFinite(Number(req.query.w_duration)) ? Number(req.query.w_duration) : 0.2,
      w_price: Number.isFinite(Number(req.query.w_price)) ? Number(req.query.w_price) : 0.1,
    };

    const mmr_lambda = clamp(Number(req.query.mmr_lambda) || 0.6, 0, 1);

    // 1) User context
    const user = await getUserCtx(userId);

    // 2) Candidate pool (adjust WHERE to narrow by role/category if desired)
    const r = await query(
      `SELECT id, title, provider, description, level, duration_hours, price, url, rating, language, skills
       FROM courses
       WHERE (title IS NOT NULL)
       LIMIT 500`
    );
    const candidates = r.rows;

    if (!candidates.length) return res.json({ items: [], explanations: {} });

    // 3) Utility (MAUT)
    const utilMap: Record<string, number> = {};
    candidates.forEach((c) => {
      utilMap[String(c.id)] = computeMAUT(user, c, weights);
    });

    // 4) Diversify (MMR) — build vectors and select K
    const vectors = getVectors(candidates);
    const mmrSelected = mmrSelect(
      // sort by utility first so the first seed is the absolute best
      candidates.slice().sort((a, b) => (utilMap[String(b.id)] ?? 0) - (utilMap[String(a.id)] ?? 0)),
      limit,
      mmr_lambda,
      utilMap,
      vectors
    );

    // 5) Attach explanations
    const items = mmrSelected.map((c) => ({
      ...c,
      explanations: buildExplanations(user, c),
      // utility (for debugging/QA; comment out in production if you prefer)
      utility: Number(utilMap[String(c.id)].toFixed(4)),
    }));

    // 6) Convenience map
    const explanationsMap = Object.fromEntries(
      items.map((c: any) => [c.id, c.explanations])
    );

    res.json({ items, explanations: explanationsMap, weights, mmr_lambda });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: "Failed to generate recommendations" });
  }
});

export default router;
*/


/**======With Skill Gaps====**/
import { Router } from "express";
import { query } from "../sql/db";
import { requireAuth, AuthRequest } from "../middleware/auth";

/**
 * Recommendations with:
 *  - MAUT weighting
 *  - MMR diversification
 *  - Explanations
 *  - Skill gaps (array of missing skills across top-N)
 */

const router = Router();

/* ------------------------- helper types -------------------------- */

type UserCtx = {
  target_role?: string;
  interests: string[];
  learning_time_per_week?: number;
  budget_pref?: "any" | "free" | "paid";
  preferred_language?: string;
  skills: string[];
};

type Weights = {
  w_relevance: number;
  w_rating: number;
  w_duration: number;
  w_price: number;
};

/* ------------------------- general utils ------------------------- */

function clamp(n: number, min = 0, max = 1) {
  return Math.min(Math.max(n, min), max);
}
function toLowerArray(x: any[]): string[] {
  return (x || []).map((s) => String(s).toLowerCase());
}
function topN<T>(arr: T[], n = 4) {
  return (arr || []).filter(Boolean).slice(0, n);
}
function weeksToComplete(durationHours?: number, hoursPerWeek?: number) {
  if (!durationHours || !hoursPerWeek || hoursPerWeek <= 0) return undefined;
  const weeks = Math.ceil(durationHours / hoursPerWeek);
  return `${weeks} week${weeks > 1 ? "s" : ""}`;
}

async function getUserCtx(userId: string): Promise<UserCtx> {
  const p = await query(
    `SELECT target_role, interests, learning_time_per_week, budget_pref, preferred_language
     FROM profiles WHERE user_id=$1`,
    [userId]
  );
  const prof = p.rows[0] || {};
  const rs = await query(
    `SELECT s.name AS skill FROM user_skills us JOIN skills s ON s.id=us.skill_id
     WHERE us.user_id=$1 ORDER BY s.name`, [userId]
  );
  const resumeSkills = rs.rows.map((r: any) => r.skill).filter(Boolean);
  return {
    target_role: prof.target_role || undefined,
    interests: Array.isArray(prof.interests) ? prof.interests : [],
    learning_time_per_week: prof.learning_time_per_week || undefined,
    budget_pref: (prof.budget_pref as any) || "any",
    preferred_language: prof.preferred_language || undefined,
    skills: resumeSkills,
  };
}

/* -------------------------- explanations ------------------------- */

function buildExplanations(user: UserCtx, course: any): string[] {
  const bullets: string[] = [];

  const userSkills = toLowerArray(user.skills);
  const courseSkills = toLowerArray(course.skills || []);
  const userInterests = toLowerArray(user.interests);

  if (courseSkills.length && userSkills.length) {
    const matched = courseSkills.filter((s) => userSkills.includes(s));
    const missing = courseSkills.filter((s) => !userSkills.includes(s));
    if (matched.length) bullets.push(`Matches your skills: ${topN(matched, 3).join(", ")}`);
    if (missing.length) bullets.push(`Helps you cover gaps: ${topN(missing, 3).join(", ")}`);
  }

  if ((!userSkills.length && userInterests.length) && courseSkills.length) {
    const hits = courseSkills.filter((s) => userInterests.some((i) => s.includes(i)));
    if (hits.length) bullets.push(`Aligns with your interests: ${topN(hits, 3).join(", ")}`);
  }

  const weeks = weeksToComplete(course.duration_hours, user.learning_time_per_week);
  if (weeks && user.learning_time_per_week) {
    bullets.push(`Fits ~${user.learning_time_per_week}h/week plan (≈ ${weeks})`);
  }

  if (typeof course.price !== "undefined" && user.budget_pref) {
    if (user.budget_pref === "free" && course.price === "free") {
      bullets.push("Budget-friendly: Free course");
    } else if (user.budget_pref === "paid" && course.price === "paid") {
      bullets.push("Paid option as you prefer");
    } else if (user.budget_pref === "any") {
      if (course.price != null) bullets.push("Access category: " + course.price);
    }
  }

  if (user.preferred_language && course.language === user.preferred_language) {
    bullets.push(`Offered in your preferred language (${course.language})`);
  }
  if (course.provider) {
    bullets.push(`From ${course.provider}`);
  }

  return topN(bullets, 4);
}

/* --------------------------- MAUT logic -------------------------- */

function relevanceUtility(user: UserCtx, course: any): number {
  const userSkills = toLowerArray(user.skills);
  const courseSkills = toLowerArray(course.skills || []);
  const userInterests = toLowerArray(user.interests);
  const role = (user.target_role || "").toLowerCase();
  const hay = `${course.title || ""} ${course.description || ""}`.toLowerCase();

  const overlap = courseSkills.filter((s) => userSkills.includes(s)).length;
  const overlapU = clamp(overlap / 5, 0, 1);
  const interestHits = courseSkills.filter((s) => userInterests.some((i) => s.includes(i))).length;
  const interestU = clamp(interestHits / 5, 0, 1);
  const roleU = role && hay.includes(role) ? 1 : 0;

  return clamp(0.6 * overlapU + 0.25 * interestU + 0.15 * roleU, 0, 1);
}
function ratingUtility(course: any): number {
  if (course.rating == null) return 0.5; // Missing ratings are not zero-star ratings.
  const r = Number(course.rating);
  return clamp(r / 5, 0, 1);
}
function durationUtility(course: any): number {
  const h = Number(course.duration_hours || 0);
  if (!h || h < 0) return 0.6;
  return clamp(1 / (1 + h / 60), 0, 1);
}
function priceUtility(course: any): number {
  return course.price === "free" ? 1 : course.price === "paid" ? 0.6 : 0.5;
}
function computeMAUT(user: UserCtx, course: any, w: Weights): number {
  const sumW = w.w_relevance + w.w_rating + w.w_duration + w.w_price || 1;
  return clamp(
    (w.w_relevance * relevanceUtility(user, course) +
      w.w_rating * ratingUtility(course) +
      w.w_duration * durationUtility(course) +
      w.w_price * (user.budget_pref === "paid" ? (course.price === "paid" ? 1 : 0.6) : priceUtility(course))) / sumW,
    0,
    1
  );
}

/* ---------------------- MMR diversification ---------------------- */
// (using TF-IDF fallback for similarity)

type Vector = number[];
function dot(a: Vector, b: Vector) { return a.reduce((s, v, i) => s + v * b[i], 0); }
function norm(a: Vector) { return Math.sqrt(dot(a, a)); }
function cosineSim(a: Vector, b: Vector) {
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return 0;
  return dot(a, b) / (na * nb);
}
function buildTfidfVectors(candidates: any[]): Record<string, Vector> {
  const docs = candidates.map((c) => {
    const text = `${c.title || ""} ${c.description || ""} ${(c.skills || []).join(" ")}`.toLowerCase();
    return text.replace(/[^a-z0-9\s]+/g, " ").split(/\s+/).filter(Boolean);
  });
  const vocab = Array.from(new Set(docs.flat()));
  const vocabIndex = new Map(vocab.map((t, i) => [t, i]));
  const df = new Array(vocab.length).fill(0);
  docs.forEach((tokens) => {
    new Set(tokens).forEach((t) => { const idx = vocabIndex.get(t)!; df[idx]++; });
  });
  const N = candidates.length;
  const idf = df.map((d) => Math.log((N + 1) / (d + 1)) + 1);

  const vectors: Record<string, Vector> = {};
  docs.forEach((tokens, i) => {
    const tf = new Array(vocab.length).fill(0);
    tokens.forEach((t) => { tf[vocabIndex.get(t)!]++; });
    const maxTf = Math.max(...tf, 1);
    const tfidf = tf.map((t, j) => (t / maxTf) * idf[j]);
    vectors[String(candidates[i].id)] = tfidf;
  });
  return vectors;
}
function mmrSelect(candidates: any[], k: number, lambda: number, utilMap: Record<string, number>, vectors: Record<string, Vector>): any[] {
  const chosen: any[] = [];
  const pool = new Set(candidates.map((c) => String(c.id)));
  let firstId = candidates.sort((a, b) => (utilMap[String(b.id)] ?? 0) - (utilMap[String(a.id)] ?? 0))[0]?.id;
  if (!firstId) return [];
  chosen.push(candidates.find((c) => c.id === firstId));
  pool.delete(String(firstId));

  while (chosen.length < k && pool.size > 0) {
    let bestId: string | null = null, bestScore = -Infinity;
    for (const id of pool) {
      const util = utilMap[id] ?? 0;
      const v = vectors[id] || [];
      let maxSim = 0;
      for (const s of chosen) {
        const vs = vectors[String(s.id)] || [];
        maxSim = Math.max(maxSim, cosineSim(v, vs));
      }
      const mmr = lambda * util - (1 - lambda) * maxSim;
      if (mmr > bestScore) { bestScore = mmr; bestId = id; }
    }
    if (!bestId) break;
    chosen.push(candidates.find((c) => String(c.id) === bestId));
    pool.delete(bestId);
  }
  return chosen;
}

/* ----------------------- skill gap utility ----------------------- */

function computeSkillGaps(user: UserCtx, courses: any[]): string[] {
  const userSkills = toLowerArray(user.skills);
  const counts = new Map<string, number>();
  for (const c of courses) {
    for (const s of (c.skills || [])) {
      const sl = String(s).toLowerCase();
      if (!sl) continue;
      if (userSkills.includes(sl)) continue;
      counts.set(sl, (counts.get(sl) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([s]) => s)
    .slice(0, 20);
}

/* ----------------------------- route ----------------------------- */

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const limit = clamp(parseInt(String(req.query.limit ?? "12"), 10) || 12, 1, 50) as number;
    const weights: Weights = {
      w_relevance: Number(req.query.w_relevance) || 0.5,
      w_rating: Number(req.query.w_rating) || 0.2,
      w_duration: Number(req.query.w_duration) || 0.2,
      w_price: Number(req.query.w_price) || 0.1,
    };
    const mmr_lambda = clamp(Number(req.query.mmr_lambda) || 0.6, 0, 1);

    const user = await getUserCtx(userId);

    const r = await query(
      `SELECT c.id, c.title, c.provider, c.description, c.level, c.duration_hours, c.price, c.url,
              c.rating, c.language, c.skills, c.catalogue_origin, c.verified_on, c.catalogue_meta, e.embedding::text AS embedding,
              EXISTS (SELECT 1 FROM user_course_actions a WHERE a.user_id=$1 AND a.course_id=c.id AND a.action='save') AS is_saved
       FROM courses c LEFT JOIN course_embeddings e ON e.course_id=c.id
       WHERE c.title IS NOT NULL AND c.catalogue_active
       AND NOT EXISTS (SELECT 1 FROM user_course_actions a WHERE a.user_id=$1 AND a.course_id=c.id AND a.action IN ('hide','completed'))
       ORDER BY c.id LIMIT 500`, [userId]
    );
    const candidates = r.rows.filter((c: any) => user.budget_pref === "free" ? c.price === "free" :
      user.budget_pref === "paid" ? c.price === "paid" : true);
    if (!candidates.length) return res.json({ items: [], explanations: {}, skill_gaps: [] });

    const utilMap: Record<string, number> = {};
    candidates.forEach((c) => { utilMap[String(c.id)] = computeMAUT(user, c, weights); });

    const stored: Record<string, Vector> = {};
    for (const c of candidates) {
      try {
        const v = JSON.parse(c.embedding || "null");
        if (Array.isArray(v) && v.length === 384 && v.every((n: any) => typeof n === "number" && Number.isFinite(n))) stored[String(c.id)] = v;
      } catch { /* historical courses may lack embeddings */ }
    }
    const vectors = Object.keys(stored).length === candidates.length ? stored : buildTfidfVectors(candidates);
    const mmrSelected = mmrSelect(candidates, limit, mmr_lambda, utilMap, vectors);

    const items = mmrSelected.map((c) => ({
      ...Object.fromEntries(Object.entries(c).filter(([key]) => key !== "embedding")),
      explanations: buildExplanations(user, c),
      utility: Number(utilMap[String(c.id)].toFixed(4)),
    }));

    const explanationsMap = Object.fromEntries(items.map((c: any) => [c.id, c.explanations]));

    const skillGaps = computeSkillGaps(user, items);

    res.json({ items, explanations: explanationsMap, skill_gaps: skillGaps, weights, mmr_lambda });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: "Failed to generate recommendations" });
  }
});

export default router;