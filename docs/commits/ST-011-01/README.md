# ST-011-01 — Consistent career workflow styling

## Scope

The old dissertation screens now share the visual language of the existing educational tools: the same soft teal background, ink/muted colors, white cards, subtle borders, typography, keyboard focus treatment, and primary/secondary controls.

- Course Directory and Recommendations share a reusable course card, resource metadata layout and skill tags.
- Learning Path uses labelled preferences, a clear plan summary and step cards with coverage indicators.
- Profile and Upload CV use grouped fields, readable status/error messages and responsive layouts.
- Login/Register use the same page shell and accessible field labels. Existing authentication routes and navigation remain unchanged.
- CSS is scoped to the career pages; the five new educational tools and their CSS are unchanged.
- No external images, dependencies, paid services, database schema changes, seeds, deployment, or API contract changes.

## Verification

```bash
set -o pipefail
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance 2>&1 | tee /tmp/ST-011-01.log
```

The existing real portfolio and original API tests remain in place. The extra seven-route browser suite verifies real catalogue filters, login/profile saving, CV parsing and skill saving, recommendation feedback, and free learning path creation. It checks the common background, keyboard focus, no horizontal overflow at desktop/393px/320px, and no external requests. A single synthetic fixture account is reused and removed by the original cleanup routine. No real user account is touched.

Screenshots are written under `$HOME/.cache/skilltrackr-browser-tests/artifacts/career-style/`. Actual Vite build, browser screenshots and API acceptance are required in the Codespace before claiming the UI changes passed.
