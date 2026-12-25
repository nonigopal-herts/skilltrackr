# ST-001-04 — Local embedding generation and pgvector storage

## 1. Purpose

Generate actual embeddings for the 33 verified current educational chunks using the same model family as the original dissertation. This enables later semantic retrieval without a paid service or deployment. No model training or generative answering is part of this task.

## 2. Technical decisions

- Model: sentence-transformers/all-MiniLM-L6-v2, pinned to Hugging Face revision c9745ed1d9f207416be6d2e6f8de32d1f16199bf. The model produces 384 dimensions, with a 256-token input limit. See https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/c9745ed1d9f207416be6d2e6f8de32d1f16199bf.
- CPU-only PyTorch and an isolated Python virtual environment outside the repository avoid downloading CUDA packages or rebuilding the full existing parsing service. Initial package and model downloads require internet access; inference is local.
- The model loader disables remote model code and requires safetensors weights. The same pinned loader should be used for future semantic query embeddings. The DB model column records the canonical model ID; the precise revision is pinned in source, not separately persisted in the schema.
- Use the actual model tokenizer, including special tokens, to measure input sizes; reject oversize input instead of silently truncating. Batch size 8 and two CPU threads are conservative for the current 2-core Codespace.
- Normalised finite vectors must contain exactly 384 numeric values. Store embedding, model ID and token count atomically.
- The export includes only published/current synthetic or mock Canvas chunks that lack embeddings. The import validates IDs, chunk/document hashes and approval status again; it never overwrites existing embeddings. Repeating an unchanged run should process zero chunks and skip loading the model.

## 3. Files

- parsing/module_embeddings.py — pinned model loader, tokenizer counts and vector validation.
- parsing/embed_module_chunks.py — validated JSON-to-SQL ingestion.
- backend/scripts/export_module_chunks_for_embedding.sql — scoped pending-chunk export.
- backend/tests/sql/module_explorer_embeddings.sql — database assertions.
- parsing/tests/test_module_embeddings.py — offline mechanics tests with fake model.
- This README.

## 4. Commands and verification

1. Run offline tests from the repository root:

       python3 -B -m unittest discover -s parsing/tests -p 'test_module_*.py' -v

   Expected: all existing chunking and new embedding mechanics tests pass. The fake model validates plumbing, not semantic quality.
2. Check Python version (Python 3.11 or later), disk and memory:

       python3 --version
       df -h /workspaces
       free -h

3. Create the isolated CPU environment and install the packages:

       python3 -m venv "$HOME/.venvs/skilltrackr-embeddings"
       "$HOME/.venvs/skilltrackr-embeddings/bin/python" -m pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
       "$HOME/.venvs/skilltrackr-embeddings/bin/python" -m pip install --no-cache-dir "sentence-transformers>=5,<6"
       "$HOME/.venvs/skilltrackr-embeddings/bin/python" -m pip check

   No paid API credentials needed. The initial downloads use disk and Codespaces time; do not upgrade to a paid machine. Package versions are resolved at installation, not locked yet; record pip freeze results or core package versions after actual verification. Model revision is pinned independently.
4. Run the pipeline (only local database and CPU model):

       (set -o pipefail; docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/scripts/export_module_chunks_for_embedding.sql | "$HOME/.venvs/skilltrackr-embeddings/bin/python" -B -m parsing.embed_module_chunks | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"')

   Expected: UPDATE 33 and embeddings_processed 33 on the initial verified corpus. The initial model download may take time. Repeat unchanged: UPDATE 0 and embeddings_processed 0; the model is not loaded for an empty export.
5. Run the read-only database verification:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_embeddings.sql

   Expected: ST-001-04: 33 / 33 embeddings stored; dimension, tokenizer and norm checks passed.

### Verification status

Offline mechanics tests: 7/7 passed with a deterministic fake model. Patch application and shell syntax were checked in a temporary Git fixture. Actual package installation, pinned model download, real model inference and PostgreSQL persistence must be verified in the target Codespace. No retrieval relevance, hallucination or learning-outcome metrics are claimed.

## 5. Security, limitations and future work

- Source scope remains synthetic/mock, no personal or institutional data. No source text is sent to model APIs.
- Base64 transport of structured payloads is not encryption; hashes are consistency checks, not authorisation.
- The local model is loaded from a pinned revision; dependencies still need locking and a security review before external use.
- Model ID and vector dimension alone do not establish correctness or semantic relevance. Grounded retrieval needs separate evaluation with labelled queries.
- The importer limits each batch export to the current MVP scale of 300 chunks. A larger source set requires batching. It refuses incompatible existing embeddings rather than silently replacing them.
- Existing legacy parser configuration remains unchanged; new module retrieval must use this shared pinned loader.

## 6. Git and rollback

    git add parsing/module_embeddings.py parsing/embed_module_chunks.py parsing/tests/test_module_embeddings.py backend/scripts/export_module_chunks_for_embedding.sql backend/tests/sql/module_explorer_embeddings.sql docs/commits/ST-001-04/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-04): generate local module embeddings"
    git push

Never stage the installer, virtual environment or model cache. Reverting code does not remove existing embeddings; any reset needs a reviewed targeted DB transaction and consideration of later consumers. Do not delete the DB volume.

## 7. Technical learning and interview questions

**What is an embedding?** A learned numerical representation of text enabling similarity comparisons even without exact keyword matches.

**Why 384 dimensions?** The original MiniLM model outputs 384-dimensional vectors; the schema must match. A query must be encoded in the same model space.

**Why actual tokenizer counts?** A word can become several subword tokens. Counting words alone cannot guarantee a model input fits.

**Why normalise vectors?** Unit normalisation makes dot product equivalent to cosine similarity and simplifies consistency checks. It does not guarantee relevance.

**Why pin the model revision?** Consistent model weights and tokenizer configuration help preserve the embedding space, reproducibility and citations. A different encoder requires deliberate reindexing.

## 8. Actual Codespace verification — 25 December 2026

- Python: 3.14.2
- PyTorch: 2.16.0+cpu
- Sentence Transformers: 5.7.0
- Transformers: 5.27.1
- NumPy: 2.5.5
- Dependency check: Passed.
- Unit tests: 14/14 passed.
- Actual pretrained model inference: Passed.
- Embeddings generated and stored: 33/33.
- Vector dimensions: 384.
- Tokenizer and vector normalisation checks: Passed.
- Database regression tests: Passed.
- Repeated ingestion: zero new embeddings.
- Idempotency: Passed.
- Paid AI services: None.
