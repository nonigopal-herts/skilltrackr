/**
 * /api/profile routes: get, update, picture upload
 */

/*
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { query } from '../sql/db';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

// Configure multer for profile pictures
const picDir = process.env.PROFILE_PIC_DIR || '/data/profile_pics';
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, picDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `pic_${Date.now()}${ext}`);
  }
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only images allowed'));
    cb(null, true);
  },
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  const r = await query(`SELECT * FROM profiles WHERE user_id=$1`, [req.user!.id]);
  res.json(r.rows[0]);
});

router.put('/', requireAuth, async (req: AuthRequest, res) => {
  const { name, target_role, interests, learning_time_per_week, budget_pref, preferred_language } = req.body;
  const result = await query(`UPDATE profiles SET
    name = COALESCE($2, name),
    target_role = COALESCE($3, target_role),
    interests = COALESCE($4, interests),
    learning_time_per_week = COALESCE($5, learning_time_per_week),
    budget_pref = COALESCE($6, budget_pref),
    preferred_language = COALESCE($7, preferred_language)
    WHERE user_id=$1 RETURNING *`,
    [req.user!.id, name, target_role, interests, learning_time_per_week, budget_pref, preferred_language]);
  res.json(result.rows[0]);
});

router.post('/picture', requireAuth, upload.single('picture'), async (req: AuthRequest, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'No file' });
  const url = `/static/profile_pics/${file.filename}`;
  const result = await query(`UPDATE profiles SET picture_url=$2 WHERE user_id=$1 RETURNING *`, [req.user!.id, url]);
  res.json(result.rows[0]);
});

export default router;

*/

/**
 * /api/profile routes: get, update, picture upload
 */
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { query } from '../sql/db';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

// Configure multer for profile pictures
const picDir = process.env.PROFILE_PIC_DIR || '/data/profile_pics';

// Ensure directory exists
fs.mkdirSync(picDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, picDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `pic_${Date.now()}${ext}`);
  }
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Only images allowed'));
    cb(null, true);
  },
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB
});

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  const r = await query(`SELECT * FROM profiles WHERE user_id=$1`, [req.user!.id]);
  res.json(r.rows[0]);
});

router.put('/', requireAuth, async (req: AuthRequest, res) => {
  const { name, target_role, interests, learning_time_per_week, budget_pref, preferred_language } = req.body;
  const result = await query(`UPDATE profiles SET
    name = COALESCE($2, name),
    target_role = COALESCE($3, target_role),
    interests = COALESCE($4, interests),
    learning_time_per_week = COALESCE($5, learning_time_per_week),
    budget_pref = COALESCE($6, budget_pref),
    preferred_language = COALESCE($7, preferred_language)
    WHERE user_id=$1 RETURNING *`,
    [req.user!.id, name, target_role, interests, learning_time_per_week, budget_pref, preferred_language]);
  res.json(result.rows[0]);
});

router.post('/picture', requireAuth, upload.single('picture'), async (req: AuthRequest, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'No file' });

    // Build absolute URL to the static file
    const base = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
    const url = `${base}/static/profile_pics/${file.filename}`;

    const result = await query(
      `UPDATE profiles SET picture_url=$2 WHERE user_id=$1 RETURNING *`,
      [req.user!.id, url]
    );
    res.json(result.rows[0]);
  } catch (e: any) {
    res.status(400).json({ error: e.message || 'Upload failed' });
  }
});

export default router;