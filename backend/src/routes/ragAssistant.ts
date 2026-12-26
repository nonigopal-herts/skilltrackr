import { Router } from 'express';
import { query } from '../sql/db';
import { createRagAssistant } from '../services/ragAssistant';
import { fetchEmbedding, ModuleApiError } from '../services/moduleExplorer';
import { RagError } from '../services/ragGrounding';
import { requestLocalDraft, LocalModelError } from '../services/localRagModel';

const router = Router();
const ask = createRagAssistant({ db: query, embed: fetchEmbedding, generate: requestLocalDraft });

// Demo API: only the approved synthetic/mock catalogue, not real student records.
router.post('/ask', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await ask(req.body));
  } catch (error) {
    if (error instanceof RagError || error instanceof ModuleApiError || error instanceof LocalModelError) {
      if (error.status === 429) res.set('Retry-After', '5');
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    // Do not log the question, evidence, database error details or model output.
    console.error('RAG request failed unexpectedly');
    res.status(500).json({ error: { code: 'RAG_FAILED', message: 'The assistant could not complete the request.' } });
  }
});

export default router;
