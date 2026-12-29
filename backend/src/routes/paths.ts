import { Router } from "express";
import { query } from "../sql/db";
import { requireAuth, AuthRequest } from "../middleware/auth";

/**
 * POST /api/paths
 * Body:
 * {
 *   target_skills: string[],            // required unless infer_from is provided
 *   core_skills?: string[],             // optional subset; used for milestone time-to-coverage
 *   max_hours?: number,                 // optional hard cap on total duration
 *   price_pref?: 'any'|'free'|'paid',   // optional override; default from profile.budget_pref if present
 *   infer_from?: 'gaps',                // OPTIONAL: if set to 'gaps', and target_skills omitted, we'll infer
 * }
 *
 * Response:
 * {
 *   plan: Array<{
 *     course: { id, title, provider, url, duration_hours, price, rating, skills },
 *     new_skills: string[],               // skills newly covered by this step (case-insensitive match)
 *     cumulative_hours: number,
 *     coverage: { covered: string[], percent: number }
 *   }>,
 *   summary: {
 *     total_hours: number,
 *     covered_skills: string[],
 *     uncovered_skills: string[],
 *     coverage_percent: number,
 *     milestones: {
 *       core_complete_hours?: number,     // when all core_skills first became covered
 *       all_complete_hours?: number       // when all target_skills first became covered
 *     }
 *   }
 * }
 */

const router = Router();

type UserCtx = {
    budget_pref?: "any" | "free" | "paid";
    learning_time_per_week?: number;
    skills: string[]; // from resume_skills (optional)
};

async function getUserCtx(userId: string): Promise<UserCtx> {
    const p = await query(
        `SELECT budget_pref, learning_time_per_week FROM profiles WHERE user_id=$1`,
        [userId]
    );
    const prof = p.rows[0] || {};
    const rs = await query(
        `SELECT s.name AS skill FROM user_skills us JOIN skills s ON s.id=us.skill_id WHERE us.user_id=$1`, [userId]
    );
    const resumeSkills = rs.rows.map((r: any) => r.skill).filter(Boolean);
    return {
        budget_pref: prof.budget_pref || "any",
        learning_time_per_week: prof.learning_time_per_week || undefined,
        skills: resumeSkills,
    };
}

function normLower(list: any[]): string[] {
    return (list || []).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
}
function pretty(s: string) {
    return s.length ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Greedy set-cover: pick the course with the best "new skills covered per hour" ratio each step. */
function buildPlan(
    candidates: any[],
    targetSkillsLower: string[],
    coreSkillsLower: string[] = [],
    maxHours?: number
) {
    const targetSet = new Set(targetSkillsLower);
    const covered = new Set<string>();
    const plan: any[] = [];
    let cumHours = 0;

    // helper: how many new target skills this course covers
    function scoreCourse(c: any) {
        const skills = normLower(c.skills || []);
        const newSkills = skills.filter((s) => targetSet.has(s) && !covered.has(s));
        const gain = newSkills.length;
        const hours = Number(c.duration_hours || 0) || 0.0001; // avoid div by zero
        return { gain, newSkills, ratio: gain / hours };
    }

    // keep selecting until no gains or we hit maxHours
    while (covered.size < targetSet.size) {
        let best: any = null;
        let bestRatio = 0;
        let bestNew: string[] = [];

        for (const c of candidates) {
            if (typeof maxHours === "number" && cumHours + Number(c.duration_hours) > maxHours) continue;
            const { gain, newSkills, ratio } = scoreCourse(c);
            if (gain <= 0) continue;
            if (ratio > bestRatio) {
                best = c;
                bestRatio = ratio;
                bestNew = newSkills;
            }
        }

        if (!best) break; // no further gains

        const addHours = Number(best.duration_hours || 0);
        if (typeof maxHours === "number" && cumHours + addHours > maxHours) break;

        cumHours += addHours;
        best._new_skills = bestNew;
        best._cumulative_hours = cumHours;
        best._coverage_after = null; // fill later
        plan.push(best);

        bestNew.forEach((s) => covered.add(s));
    }

    // compute coverage & milestones
    const coveredArr = Array.from(covered);
    const coveragePercent = targetSet.size ? Math.round((covered.size / targetSet.size) * 100) : 0;

    let coreCompleteHours: number | undefined = undefined;
    let allCompleteHours: number | undefined = undefined;

    const coreSet = new Set(coreSkillsLower);
    let coreCovered = new Set<string>();

    // annotate steps
    let cumulative = 0;
    for (const step of plan) {
        cumulative += Number(step.duration_hours || 0);
        const stepNew = step._new_skills as string[];
        stepNew.forEach((s) => {
            if (coreSet.has(s)) coreCovered.add(s);
        });

        const afterCovered = new Set<string>();
        for (const s of covered) afterCovered.add(s); // final covered after all picks
        // For a per-step coverage, recompute incrementally (lighter approximation here):
        // better: track a running "coveredDuring" set
    }

    // recompute per-step coverage properly
    const runningCovered = new Set<string>();
    for (const step of plan) {
        const stepNew = step._new_skills as string[];
        stepNew.forEach((s) => runningCovered.add(s));
        const percent = targetSet.size ? Math.round((runningCovered.size / targetSet.size) * 100) : 0;
        step._coverage_after = {
            covered: Array.from(runningCovered),
            percent,
        };
        if (coreCompleteHours === undefined && coreSet.size > 0) {
            const hasAllCore = Array.from(coreSet).every((s) => runningCovered.has(s));
            if (hasAllCore) coreCompleteHours = step._cumulative_hours;
        }
        if (allCompleteHours === undefined && runningCovered.size === targetSet.size) {
            allCompleteHours = step._cumulative_hours;
        }
    }

    return {
        plan: plan.map((c) => ({
            course: {
                id: c.id,
                title: c.title,
                provider: c.provider,
                url: c.url,
                duration_hours: c.duration_hours,
                price: c.price,
                rating: c.rating,
                skills: c.skills,
                catalogue_origin: c.catalogue_origin,
                verified_on: c.verified_on,
                catalogue_meta: c.catalogue_meta,
            },
            new_skills: c._new_skills,
            cumulative_hours: c._cumulative_hours,
            coverage: c._coverage_after,
        })),
        summary: {
            total_hours: plan.reduce((s, c) => s + Number(c.duration_hours || 0), 0),
            covered_skills: coveredArr,
            uncovered_skills: Array.from(targetSet).filter((s) => !covered.has(s)),
            coverage_percent: coveragePercent,
            milestones: {
                core_complete_hours: coreCompleteHours,
                all_complete_hours: allCompleteHours,
            },
        },
    };
}

router.post("/", requireAuth, async (req: AuthRequest, res) => {
    try {
        const userId = req.user!.id;
        const user = await getUserCtx(userId);

        let {
            target_skills,
            core_skills,
            max_hours,
            price_pref,
            infer_from,
        } = req.body || {};

        // normalize inputs
        const pricePref = (price_pref as "any" | "free" | "paid") || user.budget_pref || "any";
        const targetLower = normLower(target_skills || []);
        const coreLower = normLower(core_skills || []);

        if ((!targetLower || targetLower.length === 0) && infer_from !== "gaps") {
            return res.status(400).json({ error: "target_skills are required (or set infer_from='gaps')." });
        }

        // Candidate courses
        // Use simple filters; you can tune WHERE for performance (e.g., text search over skills)
        const r = await query(
            `SELECT id, title, provider, url, duration_hours, price, rating, skills, catalogue_origin, verified_on, catalogue_meta
       FROM courses
       WHERE skills IS NOT NULL AND catalogue_active
       LIMIT 1000`
        );
        let candidates = r.rows.filter((c: any) => Number(c.duration_hours) > 0);

        // Filter by price preference
        if (pricePref === "free") candidates = candidates.filter((c) => c.price === "free");
        if (pricePref === "paid") candidates = candidates.filter((c) => c.price === "paid");

        // If infer_from === 'gaps' and no explicit target_skills:
        // Set targets to "skills frequently present in candidate courses but NOT in user.skills".
        let finalTargets = targetLower;
        if ((!finalTargets || finalTargets.length === 0) && infer_from === "gaps") {
            const userSkills = new Set(normLower(user.skills || []));
            const counts = new Map<string, number>();
            for (const c of candidates) {
                const sArr = normLower(c.skills || []);
                for (const s of sArr) {
                    if (userSkills.has(s)) continue;
                    counts.set(s, (counts.get(s) || 0) + 1);
                }
            }
            finalTargets = Array.from(counts.entries())
                .sort((a, b) => b[1] - a[1])
                .map(([s]) => s)
                .slice(0, 30);
        }

        // Reduce candidate set to those that overlap with targets at least once (if targets exist)
        const targetSet = new Set(finalTargets);
        if (targetSet.size > 0) {
            candidates = candidates.filter((c) =>
                normLower(c.skills || []).some((s) => targetSet.has(s))
            );
        }

        const { plan, summary } = buildPlan(
            candidates,
            finalTargets,
            coreLower,
            typeof max_hours === "number" ? max_hours : undefined
        );

        res.json({
            plan,
            summary,
            inputs: {
                target_skills: finalTargets,
                core_skills: coreLower,
                price_pref: pricePref,
                max_hours: typeof max_hours === "number" ? max_hours : undefined,
            },
            meta: {
                learning_time_per_week: user.learning_time_per_week,
                hint_weeks_for_all: user.learning_time_per_week
                    ? Math.ceil((summary.all_complete_hours || summary.total_hours || 0) / user.learning_time_per_week)
                    : undefined,
            },
        });
    } catch (e: any) {
        console.error(e);
        res.status(500).json({ error: "Failed to build learning path" });
    }
});

export default router;