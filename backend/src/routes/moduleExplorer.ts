import { Router, Response } from 'express';
import { query } from '../sql/db';
import { listModules, moduleDetail, searchModules, ModuleApiError } from '../services/moduleExplorer';

const router = Router();
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function sendError(res: Response, error: unknown) {
  if (error instanceof ModuleApiError) {
    return res.status(error.status).json({ code: error.code, error: error.message });
  }
  console.error('Module Explorer request failed:', error instanceof Error ? error.name : 'UnknownError');
  return res.status(500).json({ code: 'MODULE_API_ERROR', error: 'Unable to retrieve modules.' });
}

router.get('/', async (req, res) => {
  try { res.json(await listModules(query, req.query.limit)); }
  catch (error) { sendError(res, error); }
});

router.post('/search', async (req, res) => {
  try { res.json(await searchModules(req.body, query)); }
  catch (error) { sendError(res, error); }
});

router.get('/:id', async (req, res) => {
  try { res.json(await moduleDetail(query, req.params.id)); }
  catch (error) { sendError(res, error); }
});

export default router;
