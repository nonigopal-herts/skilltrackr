# ST-005-01 — Canvas-style mock API and paginated client

## Purpose

Demonstrate how educational content could be collected from a learning
platform without a real Canvas instance, paid service, access token or
student data. The local HTTP server is a limited, synthetic Canvas-shaped
fixture, not Canvas itself, an official Canvas sandbox, LTI integration or
an institutional connection.

## REST subset

- GET /api/v1/courses
- GET /api/v1/courses/:course_id/modules
- GET /api/v1/courses/:course_id/modules/:module_id/items
- GET /api/v1/courses/:course_id/pages/:url

The read-only mock implements a deliberately small subset of Canvas-shaped
response fields, HTTP bearer authentication using a **public mock-only
token**, error statuses and Link-header pagination. The client follows the
next-page links without constructing new page URLs; it rejects redirects,
off-origin links, repeated links, duplicates and invalid resource scope.
It uses no browser credentials, real LMS tokens, write operations or
enrolment/student data.

Official interface references:
- https://developerdocs.instructure.com/services/canvas/resources/courses
- https://developerdocs.instructure.com/services/canvas/resources/modules
- https://developerdocs.instructure.com/services/canvas/resources/pages
- https://developerdocs.instructure.com/services/canvas/basics/file.pagination

## Content transformation

The original fixture contains three synthetic courses. The client keeps only
available courses, published active modules, published Page items and
published pages. Unsupported item types and unpublished content are skipped
and counted. HTML is extracted into plain text without fetching linked
resources or retaining script/style/template content. This is a narrow
text-extraction policy for the fixture, not a general HTML sanitizer.
Stable external course/module/page identifiers, source paths and SHA-256
content hashes support idempotent ingestion in the next step.

The snapshot is deterministic with respect to content even if pagination
settings change. It contains four eligible modules and six eligible page
documents. It stages nothing in the database yet. Subsequent ingestion will
keep imported mock items unpublished by default, preserving the frozen
15-module evaluation corpus.

## Verification

```bash
bash backend/scripts/test_canvas_mock.sh
```

Runs seven focused tests, including real localhost HTTP requests, bearer
authentication, pagination, scope, filtering, text extraction, duplicate
handling and unsafe pagination refusal. It additionally prints a real mock
retrieval summary. No database or model is needed.

Optional manual demonstration in separate terminals:

```bash
python3 -B -m parsing.canvas_mock_server
# In a second terminal:
python3 -B -m parsing.canvas_client
```

The server binds only to 127.0.0.1:8021; do not forward that port publicly.
Output is synthetic source data, not live Canvas content.

## Limitations

This is a mock integration test, not Canvas API certification. The mock
implements only the listed authenticated read routes and simplified
pagination. Real Canvas integration needs administrator-approved credentials,
permissions, endpoint validation, pagination/rate-limit handling appropriate
to the actual institution, and privacy/security review. LTI secure tool
launch is a separate integration pattern and is not implemented here.

## Actual Codespace verification

- Tests: 7/7 passed.
- Mock HTTP requests: 18.
- Eligible modules: 4.
- Eligible page documents: 6.
- Pagination and unpublished-content exclusion: Passed.
