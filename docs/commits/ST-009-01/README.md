# ST-009-01 — Document the educational software portfolio

## Purpose

Make the five-tool educational technology extension easy to understand, demonstrate and assess without adding features or rewriting historical evaluation evidence.

## Changes

- Replace the main README with an accessible overview of the educational problem, architecture, five tools, measured results, limitations and demo commands.
- Preserve the pre-extension README at the root as `README.dissertation.md`, retaining its content and relative image paths; Markdown hard breaks use backslashes instead of trailing spaces.
- Add a technical walkthrough and verification guide at `docs/PORTFOLIO_DEMO.md`.
- Explicitly separate structural citation checks, preliminary AI-assisted semantic judgment and pending independent human review. Distinguish local Canvas-shaped mock integration from a live Canvas/LTI connection.
- Document the existing prepared Codespace workflow. Do not claim a fresh-machine install, production deployment, institutional approval or educational outcomes.

## Verify

```bash
git diff --check
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance
```

The documentation does not change application code, stored data or evaluation reports. Actual latest Codespace acceptance results: pending.
