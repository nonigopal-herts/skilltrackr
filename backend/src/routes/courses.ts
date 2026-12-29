/**
 * /api/courses: list with basic filters; feedback (save/hide/completed)
 */
import { Router } from 'express';
import { query } from '../sql/db';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

router.get('/', async (req, res) => {
  const { level, price, provider } = req.query as any;
  const where: string[] = ["catalogue_active"];
  const params: any[] = [];
  if (level) { where.push(`level=$${params.length + 1}`); params.push(level); }
  if (price) { where.push(`price=$${params.length + 1}`); params.push(price); }
  if (provider) { where.push(`LOWER(provider)=LOWER($${params.length + 1})`); params.push(provider); }
  const sql = `SELECT * FROM courses ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY rating DESC NULLS LAST LIMIT 200`;
  const r = await query(sql, params);
  res.json(r.rows);
});

router.post('/feedback', requireAuth, async (req: AuthRequest, res) => {
  const { course_id, action } = req.body;
  if (typeof course_id !== 'string' || !['save','hide','completed'].includes(action)) return res.status(400).json({ error: 'Invalid course action' });
  try {
  await query(`
    INSERT INTO user_course_actions(user_id, course_id, action) VALUES ($1,$2,$3)
    ON CONFLICT (user_id, course_id, action) DO NOTHING
  `, [req.user!.id, course_id, action]);
  res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Unable to record course action' });
  }
});

export default router;
