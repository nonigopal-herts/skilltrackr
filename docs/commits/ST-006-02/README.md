# ST-006-02 — Responsible AI safety boundaries

## Why

Grounded RAG is not a security guarantee. A matching source quotation does
not establish that the free-text claim is true, or that a model ignored
an instruction embedded in an imported document. Strengthen the existing
structural citation checks with narrow deterministic guards.

## Controls

- Strict request allowlist: only question and optional module ID.
  No client-supplied model prompt, tools, evidence or model configuration.
- Detect explicit model control delimiters, selected instruction-override
  and secret-disclosure directives, and disallowed control characters.
  Use normalized detection copies while preserving original evidence.
  Reject matching user requests before embedding, SQL or inference.
- Inspect prompt-bound source metadata and excerpts; quarantine matches.
  Build context only from remaining eligible evidence. If all potentially
  usable evidence is quarantined, fail explicitly before generation.
- Refuse suspicious free-text claims, model-supplied URLs or active-markup
  patterns even if their source quotation is a genuine substring.
- Friendly, non-reflective frontend safety error states.
- Real API checks prove that unpublished Canvas staging cannot enter the
  public catalogue or become selected RAG evidence, even when its UUID
  is supplied directly.

No new dependency, paid service, database migration or dataset changes.

## Verification

```bash
bash backend/scripts/test_rag_security.sh
```

This runs the existing RAG and frontend tests plus new deterministic
adversarial regression cases. It starts the real embedding and backend
services sequentially, deliberately without the LLM. Real HTTP guards,
all four staged UUIDs, normal-question offline behavior and the fifteen
published modules are checked. It does not create accounts, mutate content,
send secrets or start a cloud service.

The frozen evaluation reports predate these additional controls and
remain historical baseline evidence; this commit does not fabricate new
quality measurements. The final integrated portfolio acceptance should be
rerun with real generation before release.

## Limitations

These English-oriented pattern checks are defense in depth, not a
general-purpose prompt-injection detector, DLP scanner, moderation
system, semantic entailment test or GDPR guarantee. Paraphrases, encoded
payloads, other languages and source poisoning can evade them. Benign
discussion quoting an explicit control directive may also be blocked.
Do not rely on them for authorization. Database publication scope and
human review remain independent controls. The mock integration does not
authorize institutional data processing.

Actual Codespace verification: pending.

## Actual Codespace verification

- Direct injection and invalid request rejection: Passed.
- Unpublished Canvas source isolation: Passed.
- Normal question and model-offline handling: Passed.
- Published catalogue integrity: Passed.
