/**
 * /api/skills routes: master list and set user skills
 */
import { Router } from 'express';
import { query } from '../sql/db';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', async (_req, res) => {
  const r = await query(`SELECT id, name, synonyms FROM skills ORDER BY name`);
  res.json(r.rows);
});

router.post('/user', requireAuth, async (req: AuthRequest, res) => {
  const { skills } = req.body; // [{skill_id, level, source, confidence}]
  if (!Array.isArray(skills)) return res.status(400).json({ error: 'skills[] required' });
  const client = await (await import('../sql/db')).getClient();
  try {
    await client.query('BEGIN');
    for (const s of skills) {
      await client.query(`
        INSERT INTO user_skills(user_id, skill_id, level, source, confidence)
        VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (user_id, skill_id) DO UPDATE SET level=excluded.level, source=excluded.source, confidence=excluded.confidence
      `, [req.user!.id, s.skill_id, s.level, s.source || 'cv', s.confidence ?? 1.0]);
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'DB error', detail: String(e) });
  } finally {
    client.release();
  }
});

export default router;
