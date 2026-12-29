# ST-010-01 — Restore full local project workflow

The prepared portfolio launcher now includes the original résumé, skills, course directory, recommendation and learning path workflow. Both original and educational features use the existing local MiniLM worker and database; no 8001 process or second model is needed. No paid APIs or cloud deployment.

- Same-origin Vite proxy for original and new APIs and profile images.
- Relative picture URLs and persistent profile save feedback; previously stored local absolute picture URLs are interpreted via the current API origin.
- Shared worker supports original batched embedding and PDF/DOCX parsing. Install only the original document-reading libraries into the current embedding virtual environment with installed versions constrained. The integrated skill matcher is deterministic boundary/alias matching using the original CSV, not spaCy PhraseMatcher. The historical standalone parser is preserved. Scanned PDFs and legacy .doc documents are not supported.
- Initialize legacy skills, courses if empty, and missing vectors in bounded batches without overwriting existing rows/vectors. Failed parsing no longer creates a new resume record.
- Correct parameterized directory search, categorical price logic and popularity sorting, use saved CV skills for recommendations/paths, and use stored vectors for MMR when available (TF-IDF fallback otherwise). Restore feedback controls and durable upload status.
- Existing educational evidence, model revisions, reports and review workflow are unchanged.

## Verify

```bash
bash parsing/install_legacy_dependencies.sh
"$HOME/.venvs/skilltrackr-embeddings/bin/python" -B -m unittest discover -s parsing/tests -p 'test_legacy_resume.py' -v
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance
```

The acceptance runner checks the five educational modules in a real browser as before, then the original workflow via actual same-origin REST requests (synthetic account, PDF/DOCX, profile picture, skills, directory filters, recommendations, feedback and path). The test removes only its uniquely generated account and associated files. Manual UI inspection is still needed for the original pages. Existing uploaded CVs and failed legacy records are not deleted. Sign in again after a launcher restart if the local session secret changed. Keep all forwarded services private; use synthetic demonstration content.

Local checks: original embedding server tests and new document/shared HTTP tests passed using actual local PDF/DOCX libraries and a fake encoder. Real model, database, browser and end-to-end Codespace acceptance pending.

## Actual Codespace verification

- Original catalogue: 255 courses embedded.
- Authentication and profile: Passed.
- PDF/DOCX parsing: Passed.
- Recommendations and learning paths: Passed.
- Five educational modules: Passed.
- Synthetic test cleanup: Passed.
