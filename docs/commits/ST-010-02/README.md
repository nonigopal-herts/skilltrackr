# ST-010-02 — Source-checked career learning catalogue

## Scope

150 real learning resources selected from official provider pages indexed and consulted on 29 December 2026. The manifest stores the exact course/resource URL, resource type, checked date, topic tags and available metadata. This is a curated snapshot, not a live provider API, an enrollment verification, or a claim of provider endorsement.

| Provider | Resources |
| --- | ---: |
| Udemy | 35 |
| Coursera | 35 |
| YouTube | 30 |
| freeCodeCamp | 10 |
| Microsoft Learn | 15 |
| AWS official documentation | 15 |
| edX | 10 |
| Total | 150 |

AWS tutorials are documentation, not Skill Builder courses. They may require a paid AWS account or incur resource costs. Public YouTube videos can change or disappear. Free training content does not necessarily include certification, assessment, subscriptions or cloud usage. Price/access is unknown where not clearly established. Ratings and duration are nullable; durations are provider-reported or estimates, rounded up to whole hours for the existing planner. A video runtime is not a guaranteed study duration. The planner excludes unknown durations; free/paid filters exclude unknown access. Topic tags are curated, not verified mastery or course accreditation. No scraping or paid API is required at application runtime.

## Implementation

- Additive schema columns and a partial unique index for source-checked URLs.
- Validate manifest count, provider distribution, URL structure, metadata and durations.
- Use the existing local 384-dimensional embedding service; generate vectors for new or changed entries or missing vectors.
- Hold a transaction and advisory lock for import, then switch the active catalogue after all vectors exist. Roll back on failure.
- Preserve historical course UUIDs, historical vectors and user actions, including saves, hides and completions. Historical courses are deliberately excluded from new browsing and recommendation results; their actions are not transferred to different resource UUIDs. This avoids falsely treating two distinct course entries as identical.
- Directory/search/filters, recommendation candidates, and paths all use active rows.
- The educational module catalogue, RAG evaluation, review workflow and Canvas staging are separate and unchanged.

## Verify

From the repository root in the existing Codespace, stop the running launcher and run:

```bash
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance
```

The launcher checks the manifest, imports and re-imports, verifies live directory pagination and all seven provider filters, compares historical database digests, checks vector coverage, then runs the existing five-module browser and original dissertation workflow acceptance. No external course URL is opened during acceptance. Actual Codespace output is still required before claiming those tests passed.

Normal launch:

```bash
bash frontend/scripts/run_module_explorer_demo.sh --portfolio
```

Use the privately forwarded 5173 port. No additional dependency, paid service or cloud deployment is needed.
