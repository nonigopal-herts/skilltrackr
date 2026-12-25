/** Read-only catalogue API; model inference and SQL are separate dependencies. */
export type SearchMode = 'keyword' | 'semantic' | 'hybrid';
type Row = Record<string, unknown>;
export type QueryRunner = (sql: string, params: unknown[]) => Promise<{ rows: Row[] }>;
type Embedder = (query: string) => Promise<number[]>;

const MODEL = 'sentence-transformers/all-MiniLM-L6-v2';
const REVISION = 'c9745ed1d9f207416be6d2e6f8de32d1f16199bf';

export class ModuleApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function validateSearch(body: unknown): { query: string; mode: SearchMode; limit: number } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ModuleApiError(400, 'INVALID_SEARCH', 'Expected a search object.');
  }
  const input = body as Record<string, unknown>;
  const q = typeof input.query === 'string' ? input.query.trim() : '';
  const mode = input.mode === undefined ? 'hybrid' : input.mode;
  const limit = input.limit === undefined ? 10 : input.limit;
  if (!q || Array.from(q).length > 300 || q.includes('\x00') ||
      (mode !== 'keyword' && mode !== 'semantic' && mode !== 'hybrid') ||
      typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ModuleApiError(400, 'INVALID_SEARCH',
      'Use a query of 1–300 characters, a supported mode and an integer limit of 1–50.');
  }
  return { query: q, mode, limit };
}

export function validateEmbedding(vector: unknown): number[] {
  if (!Array.isArray(vector) || vector.length !== 384 ||
      vector.some(n => typeof n !== 'number' || !Number.isFinite(n)) ||
      Math.abs(Math.sqrt(vector.reduce((sum, n) => sum + n * n, 0)) - 1) > 0.001) {
    throw new ModuleApiError(503, 'EMBEDDING_UNAVAILABLE', 'Local embedding service returned an invalid vector.');
  }
  return vector;
}

export async function fetchEmbedding(q: string): Promise<number[]> {
  const base = (process.env.MODULE_EMBEDDING_URL || 'http://127.0.0.1:8002').replace(/\/+$/, '');
  try {
    const response = await fetch(base + '/embed', {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q }),
      signal: AbortSignal.timeout(30000)
    });
    if (response.status === 422) {
      throw new ModuleApiError(422, 'EMBEDDING_INPUT_INVALID', 'Query exceeds the embedding model input limits.');
    }
    if (!response.ok) throw new Error('Embedding request failed');
    const data = await response.json() as { embedding?: unknown; model?: unknown; revision?: unknown };
    if (data.model !== MODEL || data.revision !== REVISION) throw new Error('Embedding model mismatch');
    return validateEmbedding(data.embedding);
  } catch (error) {
    if (error instanceof ModuleApiError) throw error;
    throw new ModuleApiError(503, 'EMBEDDING_UNAVAILABLE', 'Local embedding service is unavailable. Try keyword search.');
  }
}

// Fixed SQL statements; query text and vectors are always bound as parameters.
const searchSql = {
  keyword: 'SELECT s.*, d.title AS document_title, d.source_url FROM search_module_keywords($1, $2) s',
  semantic: 'SELECT s.*, d.title AS document_title, d.source_url FROM search_module_semantic($1::vector, $2) s',
  hybrid: 'SELECT s.*, d.title AS document_title, d.source_url FROM search_module_hybrid($1, $2::vector, $3) s'
};
const evidenceJoin = ' LEFT JOIN module_documents d ON d.id = s.document_id AND d.module_id = s.module_id AND d.revision = s.document_revision AND d.is_current';
const rankOrder = {
  keyword: ' ORDER BY s.keyword_score DESC, s.module_code, s.module_id',
  semantic: ' ORDER BY s.semantic_score DESC, s.module_code, s.module_id',
  hybrid: ' ORDER BY s.hybrid_score DESC, s.module_code, s.module_id'
};

export async function searchModules(body: unknown, db: QueryRunner, embed: Embedder = fetchEmbedding) {
  const { query, mode, limit } = validateSearch(body);
  let params: unknown[] = [query, limit];
  if (mode !== 'keyword') {
    const vector = JSON.stringify(validateEmbedding(await embed(query)));
    params = mode === 'semantic' ? [vector, limit] : [query, vector, limit];
  }
  const result = await db(searchSql[mode] + evidenceJoin + rankOrder[mode], params);
  const items = result.rows.map(row => ({
    ...row,
    keyword_score: row.keyword_score ?? null,
    semantic_score: row.semantic_score ?? null,
    hybrid_score: row.hybrid_score ?? null,
    keyword_rank: row.keyword_rank == null ? null : Number(row.keyword_rank),
    semantic_rank: row.semantic_rank == null ? null : Number(row.semantic_rank)
  }));
  return { mode, limit, count: items.length, items };
}

// These predicates deliberately match the approved synthetic/mock dataset.
const publicScope = "m.is_published AND m.source_system IN ('synthetic','canvas_mock')";
const fields = 'm.id AS module_id, m.module_code, m.title, m.description, m.difficulty, m.duration_minutes, m.skills, m.learning_outcomes, m.prerequisites, m.language, m.source_system';

export async function listModules(db: QueryRunner, rawLimit: unknown) {
  const limit = rawLimit === undefined ? 50 :
    typeof rawLimit === 'string' && /^(?:[1-9]|[1-4][0-9]|50)$/.test(rawLimit) ? Number(rawLimit) : 0;
  if (!limit) throw new ModuleApiError(400, 'INVALID_LIMIT', 'Use an integer limit of 1–50.');
  const result = await db('SELECT ' + fields + ' FROM learning_modules m WHERE ' + publicScope +
    ' ORDER BY m.module_code, m.id LIMIT $1', [limit]);
  return { limit, count: result.rows.length, items: result.rows };
}

export async function moduleDetail(db: QueryRunner, id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new ModuleApiError(400, 'INVALID_MODULE_ID', 'Use a valid module ID.');
  }
  const result = await db('SELECT ' + fields + `,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'document_id', d.id, 'revision', d.revision, 'title', d.title,
      'source_url', d.source_url, 'body_text', d.body_text
    ) ORDER BY d.source_key, d.id)
    FROM module_documents d WHERE d.module_id = m.id AND d.is_current), '[]'::jsonb) AS documents
    FROM learning_modules m WHERE ` + publicScope + ' AND m.id = $1::uuid', [id]);
  if (!result.rows.length) throw new ModuleApiError(404, 'MODULE_NOT_FOUND', 'Module not found.');
  return result.rows[0];
}
