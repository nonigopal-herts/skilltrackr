/** Orchestrate retrieval, bounded context, local inference and validated release. */
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { validateEmbedding } from './moduleExplorer';
import type { QueryRunner } from './moduleExplorer';
import { RAG_POLICY, RagError, validateRagRequest, prepareRagContext, validateRagOutput } from './ragGrounding';
import type { ReadyContext } from './ragGrounding';
import { refineValidatedQuotes } from './ragQuoteSelection';
import type { requestLocalDraft } from './localRagModel';

type Dependencies = {
  db: QueryRunner;
  embed: (question: string) => Promise<number[]>;
  generate: (context: ReadyContext) => ReturnType<typeof requestLocalDraft>;
};

const EVIDENCE_SQL = 'SELECT * FROM search_module_evidence($1, $2::vector, $3, $4::uuid)' +
  ' ORDER BY hybrid_score DESC, module_code, document_id, chunk_index, chunk_id';
const elapsed = (start: number) => Math.round(performance.now() - start);

export function createRagAssistant({ db, embed, generate }: Dependencies) {
  // One request at a time, so CPU inference cannot build an unbounded local queue.
  // This guard is process-local, not a distributed rate limiter.
  let running = false;
  return async function ask(body: unknown) {
    const request = validateRagRequest(body);
    if (running) throw new RagError(429, 'RAG_BUSY', 'The local assistant is busy. Please retry shortly.');
    running = true;
    const requestId = randomUUID();
    const start = performance.now();
    try {
      const vector = JSON.stringify(validateEmbedding(await embed(request.question)));
      const { rows } = await db(EVIDENCE_SQL, [request.question, vector, RAG_POLICY.candidateLimit, request.moduleId]);
      const context = prepareRagContext(request, rows);
      const retrievalMs = elapsed(start);
      const base = { candidate_count: rows.length, selected_count: context.evidence.length, retrieval_ms: retrievalMs };
      if (context.status !== 'ready') {
        return {
          request_id: requestId, status: context.status, reason: context.reason,
          claims: [], citations: [],
          diagnostics: { ...base, model_called: false, model: null, generation_ms: null, usage: null, total_ms: elapsed(start) }
        };
      }
      const draft = await generate(context);
      // Refuse invalid model output before considering any quote refinement.
      const validated = validateRagOutput(draft.raw, context);
      const answer = refineValidatedQuotes(validated, context);
      // Whitelist metrics; never return the raw model response or prompt.
      const usage = draft.usage === null ? null : {
        prompt_tokens: draft.usage.prompt_tokens, completion_tokens: draft.usage.completion_tokens,
        total_tokens: draft.usage.total_tokens
      };
      return {
        request_id: requestId, ...answer,
        diagnostics: { ...base, model_called: true, model: draft.model, generation_ms: draft.elapsed_ms, usage, total_ms: elapsed(start) }
      };
    } finally {
      running = false;
    }
  };
}
