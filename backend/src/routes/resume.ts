/**
 * /api/resume: upload resume and parse skills via parsing service
 */
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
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
    const allowed = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (!allowed.includes(file.mimetype)) return cb(new Error('Only PDF or DOC/DOCX'));
    cb(null, true);
  },
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB
});

router.post('/', requireAuth, upload.single('resume'), async (req: AuthRequest, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'No file' });
  const filePath = path.join(uploadDir, file.filename);

  // Save resume record
  const ins = await query(`INSERT INTO resumes(user_id, file_path) VALUES ($1,$2) RETURNING id`, [req.user!.id, filePath]);
  const resumeId = ins.rows[0].id;

  // Call parsing service
  try {
    const parsingUrl = process.env.PARSING_URL || 'http://parsing:8001';
    const resp = await fetch(`${parsingUrl}/parse-resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file_path: filePath })
    });
    const data = await resp.json();
    // Store parsed text excerpt
    await query(`UPDATE resumes SET parsed_text=$2, parsed_at=now() WHERE id=$1`, [resumeId, data.text_excerpt || null]);
    res.json({ resume_id: resumeId, extracted_skills: data.skills, stats: data.stats });
  } catch (e) {
    res.status(500).json({ error: 'Parsing service error', detail: String(e) });
  }
});

export default router;
