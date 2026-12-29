export type ReviewDb = (sql: string, values?: any[]) => Promise<{rows: any[]}>;
export class ReviewError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}

const statuses = ['pending', 'approved', 'edited', 'rejected'];
const decisions = ['approved', 'edited', 'rejected'];
export const validReviewId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function bounded(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}
function invalid(message: string): never {
  throw new ReviewError(400, 'INVALID_REVIEW_REQUEST', message);
}

export function validateDecision(body: unknown) {
  if (!object(body) || Object.keys(body).some(k => !['decision', 'rationale', 'editedClaims'].includes(k))) {
    return invalid('Only decision, rationale and optional editedClaims are accepted.');
  }
  const {decision, rationale, editedClaims} = body;
  if (typeof decision !== 'string' || !decisions.includes(decision) || !bounded(rationale, 2000)) {
    return invalid('Choose approved, edited or rejected and provide a rationale.');
  }
  if (decision !== 'edited') {
    if (editedClaims !== undefined && editedClaims !== null) return invalid('Edited claims require an edited decision.');
    return {decision, rationale: rationale.trim(), editedClaims: null};
  }
  if (!Array.isArray(editedClaims) || editedClaims.length < 1 || editedClaims.length > 3) {
    return invalid('An edited answer needs one to three claims.');
  }
  const claims = editedClaims.map((claim: unknown) => {
    if (!object(claim) || Object.keys(claim).length !== 3 ||
      !bounded(claim.text, 800) || !bounded(claim.quote, 1000) ||
      typeof claim.citation_id !== 'string' || !/^E[1-4]$/.test(claim.citation_id)) {
      return invalid('Each edited claim needs text, a citation ID and an exact source quotation.');
    }
    return {text: claim.text.trim(), citation_id: claim.citation_id, quote: claim.quote};
  });
  return {decision, rationale: rationale.trim(), editedClaims: claims};
}

const COLUMNS = 'id, source_run_id, source_case_id, source_report_sha256, dataset_sha256, question, reference_answer, rubric, original_claims, original_citations, created_at, status, reviewer_id, rationale, decided_at, reviewed_claims';

export function createReviewQueue(db: ReviewDb) {
  async function reviewer(userId: string) {
    const {rows} = await db('SELECT r.user_id FROM rag_reviewers r JOIN users u ON u.id=r.user_id WHERE r.user_id=$1::uuid AND r.is_active', [userId]);
    return rows.length === 1;
  }
  async function list(rawStatus: unknown, rawDataset?: unknown) {
    const status = rawStatus === undefined ? 'all' : rawStatus;
    if (typeof status !== 'string' || (status !== 'all' && !statuses.includes(status))) return invalid('Unknown review status.');
    const dataset = rawDataset === undefined ? null : rawDataset;
    if (dataset !== null && (typeof dataset !== 'string' || !/^[a-f0-9]{64}$/.test(dataset))) {
      return invalid('Invalid dataset SHA-256 filter.');
    }
    // A bounded local synthetic queue, not an unbounded production listing.
    const {rows} = await db('SELECT id, source_case_id, source_run_id, dataset_sha256, question, status, created_at, decided_at FROM rag_review_queue WHERE ($1::text = \'all\' OR status=$1) AND ($2::text IS NULL OR dataset_sha256=$2) ORDER BY source_case_id, created_at DESC, id LIMIT 100', [status, dataset]);
    return {items: rows, limit: 100};
  }
  async function detail(id: unknown) {
    if (!validReviewId(id)) return invalid('Invalid review item identifier.');
    const {rows} = await db('SELECT ' + COLUMNS + ' FROM rag_review_queue WHERE id=$1::uuid', [id]);
    if (!rows.length) throw new ReviewError(404, 'REVIEW_NOT_FOUND', 'Review item not found.');
    return rows[0];
  }
  async function decide(id: unknown, actor: string, body: unknown) {
    if (!validReviewId(id)) return invalid('Invalid review item identifier.');
    const input = validateDecision(body);
    try {
      const {rows} = await db('INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale,edited_claims) VALUES ($1::uuid,$2::uuid,$3,$4,$5::jsonb) RETURNING item_id,reviewer_id,decision,rationale,edited_claims,decided_at',
        [id, actor, input.decision, input.rationale, input.editedClaims === null ? null : JSON.stringify(input.editedClaims)]);
      return rows[0];
    } catch (err) {
      const code = (err as {code?: string})?.code;
      if (code === '23505') throw new ReviewError(409, 'REVIEW_ALREADY_DECIDED', 'This item already has a final decision. Refresh the queue.');
      if (code === '23503') throw new ReviewError(404, 'REVIEW_NOT_FOUND', 'Review item not found.');
      if (code === '23514') throw new ReviewError(422, 'REVIEW_DECISION_REFUSED', 'Decision refused. Check reviewer permission, changed claims and exact source evidence.');
      throw err;
    }
  }
  return {reviewer, list, detail, decide};
}
