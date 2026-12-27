import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getClient } from './db';

/** Run the additive Module Explorer schema as one atomic transaction. */
export async function initModuleExplorer(): Promise<void> {
  // The current Dockerfile includes src. Works from src/sql and dist/sql.
  const migrations = ['001_module_explorer.sql', '002_module_keyword_search.sql',
    '003_module_semantic_search.sql', '004_module_hybrid_search.sql',
    '005_rag_evidence_search.sql', '006_rag_human_review.sql', '007_canvas_mock_staging.sql']
    .map(name => readFileSync(path.resolve(__dirname, '../../src/sql/migrations', name), 'utf8'));
  const client = await getClient();
  let discard = false;
  try {
    await client.query('BEGIN');
    for (const sql of migrations) {
      await client.query(sql);
    }
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
