import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getClient } from './db';

/** Run the additive Module Explorer schema as one atomic transaction. */
export async function initModuleExplorer(): Promise<void> {
  // The current Dockerfile includes src. Works from src/sql and dist/sql.
  const migrationPath = path.resolve(
    __dirname,
    '../../src/sql/migrations/001_module_explorer.sql'
  );
  const sql = readFileSync(migrationPath, 'utf8');
  const client = await getClient();
  let discard = false;
  try {
    await client.query('BEGIN');
    await client.query(sql);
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
