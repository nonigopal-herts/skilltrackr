/**
 * /api/resume: upload resume and parse skills via parsing service
 */
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs/promises';
//import fetch from 'node-fetch';
import { query } from '../sql/db';
import { requireAuth, AuthRequest } from '../middleware/auth';

const router = Router();

const uploadDir = process.env.UPLOAD_DIR || '/data/uploads';
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `resume_${Date.now()}${ext}`);
  }
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!allowed.includes(file.mimetype)) return cb(new Error('Only PDF or DOCX'));
    cb(null, true);
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

router.post('/', requireAuth, (req, res, next) => {
  upload.single('resume')(req, res, error => {
    if (error) return res.status(400).json({ error: 'Upload a PDF or DOCX of at most 10 MB' });
    next();
  });
}, async (req: AuthRequest, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'No file' });
  const filePath = path.join(uploadDir, file.filename);

  try {
    const parsingUrl = process.env.PARSING_URL || 'http://parsing:8001';
    const resp = await fetch(`${parsingUrl}/parse-resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_path: filePath }),
      signal: AbortSignal.timeout(120_000)
    });
    if (!resp.ok) {
      await fs.unlink(filePath).catch(() => {});
      return res.status(resp.status === 422 ? 422 : 503).json({
        error: resp.status === 422 ? 'Unable to read document text. Use a readable PDF or DOCX.' : 'Parsing service unavailable'
      });
    }
    const data = await resp.json();
    if (!Array.isArray(data.skills) || typeof data.text_excerpt !== 'string' ||
        !data.stats || !(Number(data.stats.chars) > 0)) {
      await fs.unlink(filePath).catch(() => {});
      return res.status(422).json({ error: 'No readable document text returned' });
    }
    const ins = await query(
      `INSERT INTO resumes(user_id, file_path, parsed_text, parsed_at)
       VALUES ($1,$2,$3,now()) RETURNING id`,
      [req.user!.id, filePath, data.text_excerpt]
    );
    res.json({ resume_id: ins.rows[0].id, extracted_skills: data.skills, stats: data.stats });
  } catch {
    await fs.unlink(filePath).catch(() => {});
    res.status(503).json({ error: 'Unable to process resume. Please retry.' });
  }
});

export default router;
