-- Additive Module Explorer schema. Run inside a transaction.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
SELECT pg_advisory_xact_lock(72810001);

CREATE TABLE IF NOT EXISTS learning_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_system TEXT NOT NULL CHECK (source_system IN ('synthetic','canvas_mock')),
  source_external_id TEXT NOT NULL CHECK (btrim(source_external_id) <> ''),
  module_code TEXT NOT NULL CHECK (btrim(module_code) <> ''),
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  description TEXT NOT NULL DEFAULT '',
  difficulty TEXT CHECK (difficulty IN ('beginner','intermediate','advanced')),
  learning_outcomes TEXT[] NOT NULL DEFAULT '{}',
  skills TEXT[] NOT NULL DEFAULT '{}',
  prerequisites TEXT[] NOT NULL DEFAULT '{}',
  duration_minutes INTEGER CHECK (duration_minutes >= 0),
  language TEXT NOT NULL DEFAULT 'en',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  source_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  search_vector TSVECTOR GENERATED ALWAYS AS (
    setweight(to_tsvector('english'::regconfig, module_code), 'A') ||
    setweight(to_tsvector('english'::regconfig, title), 'A') ||
    setweight(to_tsvector('english'::regconfig, description), 'B')
  ) STORED,
  UNIQUE (source_system, source_external_id)
);
CREATE INDEX IF NOT EXISTS learning_modules_search_idx
  ON learning_modules USING gin (search_vector);

CREATE TABLE IF NOT EXISTS module_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID NOT NULL REFERENCES learning_modules(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL CHECK (btrim(source_key) <> ''),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
  title TEXT NOT NULL CHECK (btrim(title) <> ''),
  body_text TEXT NOT NULL CHECK (btrim(body_text) <> ''),
  source_url TEXT,
  content_sha256 TEXT GENERATED ALWAYS AS (encode(digest(body_text, 'sha256'), 'hex')) STORED,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (module_id, source_key, revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS module_documents_current_idx
  ON module_documents (module_id, source_key) WHERE is_current;

CREATE TABLE IF NOT EXISTS module_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES module_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  content TEXT NOT NULL CHECK (btrim(content) <> ''),
  token_count INTEGER CHECK (token_count > 0),
  embedding vector(384),
  embedding_model TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english'::regconfig, content)
  ) STORED,
  CONSTRAINT module_chunks_embedding_pair CHECK (
    (embedding IS NULL AND embedding_model IS NULL) OR
    (embedding IS NOT NULL AND embedding_model IS NOT NULL
      AND embedding_model = 'sentence-transformers/all-MiniLM-L6-v2')
  ),
  UNIQUE (document_id, chunk_index)
);
CREATE INDEX IF NOT EXISTS module_chunks_search_idx
  ON module_chunks USING gin (search_vector);

-- Use exact vector search for the small MVP corpus. Benchmark before
-- introducing an approximate vector index.
