/** CPU-only llama.cpp adapter. This endpoint is deliberately loopback-only. */
import type { ReadyContext } from './ragGrounding';

export const LOCAL_LLM = Object.freeze({
  endpoint: 'http://127.0.0.1:8010/v1/chat/completions',
  alias: 'skilltrackr-qwen25-1.5b-q4km',
  model: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
  revision: 'dd26da440ef0330c47919d1ecae0966d24022222',
  sha256: '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e',
  runtime: 'llama.cpp b13712',
  maxTokens: 400,
  timeoutMs: 180000
});

export class LocalModelError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function normalize(text: string) { return text.trim().replace(/\s+/gu, ' '); }

/** Select only actual contiguous source strings for the constrained decoder. */
export function quoteChoices(excerpt: string): string[] {
  const text = normalize(excerpt);
  const parts = text.split(/(?<=[.!?])\s+/u);
  const choices = new Set<string>();
  for (const part of [...parts, text]) {
    let candidate = part;
    if (candidate.length > 320) {
      const prefix = candidate.slice(0, 320);
      const lastSpace = prefix.lastIndexOf(' ');
      candidate = lastSpace >= 12 ? prefix.slice(0, lastSpace) : prefix;
    }
    if (candidate.length >= 12 && candidate.length <= 320 && text.includes(candidate)) choices.add(candidate);
    if (choices.size >= 3) break;
  }
  return [...choices];
}

export function buildResponseSchema(context: ReadyContext) {
  if (context.status !== 'ready' || !context.evidence.length || context.evidence.length > 4) {
    throw new LocalModelError(400, 'INVALID_MODEL_CONTEXT', 'No usable evidence was provided.');
  }
  const alternatives = context.evidence.map(evidence => {
    const quotes = quoteChoices(evidence.excerpt);
    if (!quotes.length || !/^E[1-4]$/.test(evidence.id)) {
      throw new LocalModelError(400, 'INVALID_MODEL_CONTEXT', 'Evidence could not be quoted.');
    }
    return {
      type: 'object', additionalProperties: false,
      required: ['text', 'evidence_id', 'quote'],
      properties: {
        text: { type: 'string', minLength: 1, maxLength: 350 },
        evidence_id: { type: 'string', enum: [evidence.id] },
        quote: { type: 'string', enum: quotes }
      }
    };
  });
  // Pair evidence ID and permitted quotes in the same schema alternative.
  // The separate server validator still checks every returned claim.
  return {
    type: 'object', additionalProperties: false,
    required: ['status', 'claims'],
    properties: {
      status: { type: 'string', enum: ['answered', 'insufficient_evidence'] },
      claims: { type: 'array', minItems: 0, maxItems: 3, items: { oneOf: alternatives } }
    }
  };
}

type Fetcher = typeof fetch;
type Usage = { prompt_tokens: number; completion_tokens: number; total_tokens: number };
function isUsage(value: unknown): value is Usage {
  if (!value || typeof value !== 'object') return false;
  const usage = value as Record<string, unknown>;
  return ['prompt_tokens','completion_tokens','total_tokens'].every(k =>
    typeof usage[k] === 'number' && Number.isSafeInteger(usage[k]) && (usage[k] as number) >= 0);
}

export async function requestLocalDraft(context: ReadyContext, fetcher: Fetcher = fetch) {
  const schema = buildResponseSchema(context);
  if (context.messages.length !== 2 || context.messages[0].role !== 'system' ||
      context.messages[1].role !== 'user' || context.messages[0].content.length > 2500 ||
      context.messages[1].content.length > 3600) {
    throw new LocalModelError(400, 'INVALID_MODEL_CONTEXT', 'The prompt exceeded the local context policy.');
  }
  const start = Date.now();
  let result: unknown;
  try {
    const response = await fetcher(LOCAL_LLM.endpoint, {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(LOCAL_LLM.timeoutMs),
      body: JSON.stringify({
        model: LOCAL_LLM.alias,
        messages: [
          { role: 'system', content: context.messages[0].content +
            '\nFor a supported answer, prefer one or two concise claims. Choose a verbatim sentence or bounded prefix from its source excerpt as the quote.' },
          context.messages[1]
        ],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'educational_rag_answer', strict: true, schema }
        },
        temperature: 0, seed: 42, max_tokens: LOCAL_LLM.maxTokens, stream: false
      })
    });
    if (!response.ok) throw new Error('Local model request failed');
    result = await response.json();
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new LocalModelError(504, 'LOCAL_MODEL_TIMEOUT', 'The local model did not finish within the time limit.');
    }
    throw new LocalModelError(503, 'LOCAL_MODEL_UNAVAILABLE', 'The local language model is unavailable.');
  }
  const data = result as { model?: unknown; choices?: Array<{finish_reason?: unknown; message?: {content?: unknown; tool_calls?: unknown}}> ; usage?: unknown } | null;
  const choice = data?.choices?.[0];
  if (!data || data.model !== LOCAL_LLM.alias || !Array.isArray(data.choices) || data.choices.length !== 1 ||
      choice?.finish_reason !== 'stop' || typeof choice?.message?.content !== 'string' ||
      !choice.message.content.trim() || choice.message.content.length > 8000 ||
      (choice.message.tool_calls != null && (!Array.isArray(choice.message.tool_calls) || choice.message.tool_calls.length > 0))) {
    throw new LocalModelError(502, 'INVALID_MODEL_RESPONSE', 'The local model returned incomplete or unexpected output.');
  }
  return {
    raw: choice.message.content,
    model: LOCAL_LLM.alias,
    elapsed_ms: Date.now() - start,
    usage: isUsage(data.usage) ? data.usage : null
  };
}
