/**
 * Creates required tables if they don't exist.
 * Ensures pgvector and pgcrypto extensions.
 */
import { query } from './db';
import { initModuleExplorer } from './moduleExplorer';

export async function initDb() {
  await query(`CREATE EXTENSION IF NOT EXISTS vector;`);
  await query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);

  await query(`
  CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  );`);

  await query(`
  CREATE TABLE IF NOT EXISTS profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    name TEXT,
    picture_url TEXT,
    target_role TEXT,
    interests TEXT[],
    learning_time_per_week INT,
    budget_pref TEXT,
    preferred_language TEXT
  );`);

  await query(`
  CREATE TABLE IF NOT EXISTS resumes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    file_path TEXT NOT NULL,
    parsed_text TEXT,
    parsed_at TIMESTAMPTZ
  );`);

  await query(`
  CREATE TABLE IF NOT EXISTS skills (
    id SERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    synonyms TEXT[] DEFAULT '{}'
  );`);

  await query(`
  CREATE TABLE IF NOT EXISTS user_skills (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    skill_id INT REFERENCES skills(id) ON DELETE CASCADE,
    level TEXT CHECK (level IN ('beginner','intermediate','advanced')),
    source TEXT,
    confidence NUMERIC,
    PRIMARY KEY (user_id, skill_id)
  );`);

  await query(`
  CREATE TABLE IF NOT EXISTS courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    price TEXT CHECK (price IN ('free','paid')),
    level TEXT CHECK (level IN ('beginner','intermediate','advanced')),
    rating NUMERIC,
    num_ratings INT,
    duration_hours INT,
    language TEXT,
    description TEXT,
    skills TEXT[],
    last_synced_at TIMESTAMPTZ DEFAULT now()
  );`);

  await query(`
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS catalogue_origin TEXT NOT NULL DEFAULT 'legacy';
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS catalogue_active BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS verified_on DATE;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS catalogue_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS catalogue_fingerprint TEXT;
    CREATE UNIQUE INDEX IF NOT EXISTS verified_courses_url_key
      ON courses(url) WHERE catalogue_origin='verified';
  `);

  await query(`
  CREATE TABLE IF NOT EXISTS course_embeddings (
    course_id UUID PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
    embedding vector(384)
  );`);

  await query(`
  CREATE INDEX IF NOT EXISTS course_embeddings_embedding_idx
  ON course_embeddings USING ivfflat (embedding vector_l2_ops) WITH (lists = 100);
  `);

  await query(`
  CREATE TABLE IF NOT EXISTS user_course_actions (
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
    action TEXT CHECK (action IN ('save','hide','completed')),
    created_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (user_id, course_id, action)
  );`);

  await initModuleExplorer();
}
