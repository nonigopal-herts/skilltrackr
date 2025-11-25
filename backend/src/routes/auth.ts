/**
 * /api/auth routes: register, login
 */
import { Router } from 'express';
import { query } from '../sql/db';
import bcrypt from 'bcryptjs';
import { signToken } from '../middleware/auth';

const router = Router();

router.post('/register', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
  const hash = await bcrypt.hash(password, 10);
  try {
    const result = await query(`INSERT INTO users (email, password_hash) VALUES ($1,$2) RETURNING id, email`, [email, hash]);
    const user = result.rows[0];
    await query(`INSERT INTO profiles (user_id) VALUES ($1)`, [user.id]);
    const token = signToken({ id: user.id, email: user.email });
    res.json({ token });
  } catch (e) {
    res.status(400).json({ error: 'User exists or DB error', detail: String(e) });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  const result = await query(`SELECT * FROM users WHERE email=$1`, [email]);
  const user = result.rows[0];
  if (!user) return res.status(401).json({ error: 'Invalid credentials' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  const token = signToken({ id: user.id, email: user.email });
  res.json({ token });
});

export default router;
