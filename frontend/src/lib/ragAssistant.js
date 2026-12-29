// Client contract for the synthetic-data RAG assistant.
export const MAX_QUESTION = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const isText = value => typeof value === 'string' && value.trim().length > 0;
const isCount = value => Number.isSafeInteger(value) && value >= 0;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const normalize = text => text.trim().replace(/\s+/gu, ' ');
const abstentionMessages = {
  no_candidates: 'No published source passages were found within the selected scope. Try another module or the full catalogue.',
  no_relevant_context: 'The retrieved passages do not meet the initial relevance threshold. Try rephrasing your question or browse the module catalogue.',
  model_abstained: 'The model did not find enough support in the selected passages to answer. No answer was released.'
};

export class RagRequestError extends Error {
  constructor(message, code, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function validateQuestion(question, moduleId = null) {
  const q = typeof question === 'string' ? question.trim() : '';
  if (!q || Array.from(q).length > MAX_QUESTION || q.includes('\x00')) {
    throw new RagRequestError('Enter a question of 1–300 characters.', 'INVALID_RAG_REQUEST', 400);
  }
  if (moduleId !== null && (typeof moduleId !== 'string' || !UUID.test(moduleId))) {
    throw new RagRequestError('Choose a valid module or the full catalogue.', 'INVALID_MODULE_ID', 400);
  }
  return { question: q, moduleId: moduleId === null ? null : moduleId.toLowerCase() };
}

function invalidResponse() {
  throw new RagRequestError('The assistant returned an incomplete or inconsistent response. No answer was displayed.', 'INVALID_RESPONSE', 200);
}

export function describeAbstention(reason) {
  return Object.hasOwn(abstentionMessages, reason) ? abstentionMessages[reason] : 'No supported answer was released.';
}

export function validateRagResponse(data, moduleId = null) {
  if (!isObject(data) || typeof data.request_id !== 'string' || !UUID.test(data.request_id) ||
      !Array.isArray(data.claims) || !Array.isArray(data.citations) || !isObject(data.diagnostics)) invalidResponse();
  const d = data.diagnostics;
  if (![d.candidate_count, d.selected_count, d.retrieval_ms, d.total_ms].every(isCount) ||
      d.candidate_count > 6 || d.selected_count > 4 || d.selected_count > d.candidate_count ||
      d.total_ms < d.retrieval_ms || typeof d.model_called !== 'boolean') invalidResponse();
  if (d.model_called) {
    if (!isText(d.model) || !isCount(d.generation_ms) || d.selected_count < 1 ||
        (d.usage !== null && (!isObject(d.usage) ||
         ![d.usage.prompt_tokens, d.usage.completion_tokens, d.usage.total_tokens].every(isCount)))) invalidResponse();
  } else if (d.model !== null || d.usage !== null || d.generation_ms !== null || d.selected_count !== 0) invalidResponse();

  if (data.status === 'insufficient_evidence') {
    if (!Object.hasOwn(abstentionMessages, data.reason) || data.claims.length || data.citations.length ||
        (data.reason === 'model_abstained') !== d.model_called) invalidResponse();
    return data;
  }
  if (data.status !== 'answered' || data.human_review_required !== true ||
      data.validation !== 'citation_identity_and_quote_only' || !d.model_called ||
      data.claims.length < 1 || data.claims.length > 3 ||
      data.citations.length < 1 || data.citations.length > d.selected_count) invalidResponse();
  const citations = new Map();
  for (const e of data.citations) {
    if (!isObject(e) || typeof e.id !== 'string' || !/^E[1-4]$/.test(e.id) || citations.has(e.id) ||
        !['synthetic', 'canvas_mock'].includes(e.source_system) ||
        ![e.module_id, e.document_id, e.chunk_id].every(id => typeof id === 'string' && UUID.test(id)) ||
        (moduleId && e.module_id.toLowerCase() !== moduleId.toLowerCase()) ||
        ![e.module_code, e.module_title, e.document_title, e.source_key, e.excerpt].every(isText) ||
        typeof e.document_sha256 !== 'string' || !SHA256.test(e.document_sha256) ||
        !Number.isSafeInteger(e.document_revision) || e.document_revision < 1 ||
        !isCount(e.chunk_index) || e.excerpt.length > 1300) invalidResponse();
    citations.set(e.id, e);
  }
  const used = new Set();
  for (const claim of data.claims) {
    if (!isObject(claim) || !isText(claim.text) || claim.text.length > 350 ||
        !isText(claim.quote) || typeof claim.citation_id !== 'string') invalidResponse();
    const citation = citations.get(claim.citation_id);
    const quote = normalize(claim.quote);
    if (!citation || quote.length < 12 || quote.length > 320 || !normalize(citation.excerpt).includes(quote)) invalidResponse();
    used.add(claim.citation_id);
  }
  if (used.size !== citations.size) invalidResponse();
  return data;
}

function requestError(status, code) {
  const messages = {
    INVALID_RAG_REQUEST: 'Enter a valid question and optional module.',
    EMBEDDING_INPUT_INVALID: 'The embedding model refused this input. Try a shorter question.',
    EMBEDDING_UNAVAILABLE: 'The local embedding service is unavailable. Try the Module Explorer keyword search.',
    UNSAFE_RAG_REQUEST: 'This request matched a local safety guard. Rephrase it as a learning-focused question.',
    UNSAFE_EVIDENCE: 'Retrieved content matched a safety guard. No answer was generated. Try another module.',
    RAG_BUSY: 'The assistant is busy with another request. Wait a moment and try again.',
    LOCAL_MODEL_UNAVAILABLE: 'The local language model is offline. No AI answer was generated.',
    LOCAL_MODEL_TIMEOUT: 'The language model did not finish in time. Try again later.',
    INVALID_EVIDENCE: 'Retrieved evidence could not be verified. No answer was released.',
    INVALID_MODEL_OUTPUT: 'The draft failed citation or format validation. No answer was released.',
    INVALID_MODEL_RESPONSE: 'The model returned incomplete output. No answer was released.'
  };
  return new RagRequestError(Object.hasOwn(messages, code) ? messages[code] :
    'The assistant could not complete this request. Please try again.', code || 'REQUEST_FAILED', status);
}

export async function askRag(api, question, moduleId, signal, fetcher = fetch) {
  const body = validateQuestion(question, moduleId);
  let response;
  try {
    response = await fetcher(api.replace(/\/+$/, '') + '/rag/ask', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal, cache: 'no-store'
    });
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    throw new RagRequestError('Unable to connect to the assistant. Check that the local backend is running.', 'NETWORK_ERROR');
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') throw error;
    if (!response.ok) throw requestError(response.status, '');
    throw new RagRequestError('The server did not return a valid JSON response.', 'INVALID_RESPONSE', response.status);
  }
  if (!response.ok) throw requestError(response.status, typeof data?.error?.code === 'string' ? data.error.code : '');
  return validateRagResponse(data, body.moduleId);
}
