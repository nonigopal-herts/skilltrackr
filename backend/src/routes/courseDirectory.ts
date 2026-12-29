/**
 * Public course directory with search + pagination + sorting + basic filters
 * GET /api/courses/directory
 *
 * Query params:
 *  - q?: string                         (search in title/provider/category/description/skills)
 *  - page?: number                      (1-based; default 1)
 *  - limit?: number                     (default 24; max 100)
 *  - sort?: "new" | "rating" | "price_asc" | "price_desc" | "popular"
 *  - level?: string                     (optional exact filter)
 *  - price?: number                     (optional exact filter)
 *  - provider?: string                  (optional exact filter)
 *  - skill?: string                     (filter courses whose skills include this term)
 */
import { Router } from "express";
import { query } from "../sql/db";

const router = Router();

router.get("/", async (req, res) => {
    try {
        const q = (req.query.q as string || "").trim();
        const page = Math.max(parseInt(String(req.query.page || "1"), 10) || 1, 1);
        const rawLimit = Math.max(parseInt(String(req.query.limit || "24"), 10) || 24, 1);
        const limit = Math.min(rawLimit, 100);
        const sort = (req.query.sort as string) || "new";
        const level = (req.query.level as string) || "";
        const provider = (req.query.provider as string) || "";
        const skill = (req.query.skill as string) || "";
        const price = String(req.query.price || "").toLowerCase();
        if (price && price !== "free" && price !== "paid") {
            return res.status(400).json({ error: "Price must be free or paid" });
        }

        const offset = (page - 1) * limit;

        // WHERE builder
        const whereParts: string[] = ["catalogue_active"];
        const params: any[] = [];

        if (q) {
            // search across text columns + skills
            // skills assumed to be text[]; we unnest and ILIKE any element
            params.push(`%${q}%`);
            const i = params.length;
            whereParts.push(
                `(title ILIKE $${i} OR provider ILIKE $${i} OR description ILIKE $${i} OR EXISTS (SELECT 1 FROM unnest(skills) s WHERE s ILIKE $${i}))`
            );
        }
        if (level) {
            params.push(level);
            whereParts.push(`level = $${params.length}`);
        }
        if (provider) {
            params.push(provider);
            whereParts.push(`LOWER(provider) = LOWER($${params.length})`);
        }
        if (price) {
            params.push(price);
            whereParts.push(`price = $${params.length}`);
        }
        if (skill) {
            params.push(`%${skill}%`);
            // match any array element ILIKE skill
            whereParts.push(`EXISTS (SELECT 1 FROM unnest(skills) s WHERE s ILIKE $${params.length})`);
        }

        const whereSQL = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

        // Sorting
        const sortSQL = (() => {
            switch (sort) {
                case "rating":
                    return "ORDER BY rating DESC NULLS LAST, last_synced_at DESC NULLS LAST, id DESC";
                case "price_asc":
                    return "ORDER BY CASE price WHEN 'free' THEN 0 WHEN 'paid' THEN 1 ELSE 2 END, last_synced_at DESC NULLS LAST, id DESC";
                case "price_desc":
                    return "ORDER BY CASE price WHEN 'paid' THEN 0 WHEN 'free' THEN 1 ELSE 2 END, last_synced_at DESC NULLS LAST, id DESC";
                case "popular":
                    return "ORDER BY num_ratings DESC NULLS LAST, last_synced_at DESC NULLS LAST, id DESC";
                case "new":
                default:
                    return "ORDER BY last_synced_at DESC NULLS LAST, id DESC";
            }
        })();

        // Count
        const countSql = `SELECT COUNT(*)::int AS count FROM courses ${whereSQL}`;
        const countRes = await query(countSql, params);
        const total: number = countRes.rows[0]?.count || 0;

        // Page
        const itemsSql = `
      SELECT
        id, title, provider, description, level, duration_hours, price, url, rating, num_ratings, skills, last_synced_at, catalogue_origin, verified_on, catalogue_meta
      FROM courses
      ${whereSQL}
      ${sortSQL}
      LIMIT ${limit} OFFSET ${offset}
    `;
        const itemsRes = await query(itemsSql, params);

        res.json({
            items: itemsRes.rows,
            page,
            limit,
            total,
            totalPages: Math.max(Math.ceil(total / limit), 1),
            sort,
            q,
            filters: { level: level || undefined, provider: provider || undefined, price, skill: skill || undefined }
        });
    } catch (err: any) {
        console.error(err);
        res.status(500).json({ error: "Failed to fetch course directory" });
    }
});

export default router;