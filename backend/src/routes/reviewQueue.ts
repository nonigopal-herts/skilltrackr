import { Router, Response } from 'express';
import jwt from 'jsonwebtoken';
import { query } from '../sql/db';
import { createReviewQueue, ReviewDb, ReviewError, validReviewId } from '../services/reviewQueue';

function fail(res: Response, err: unknown) {
  if (err instanceof ReviewError) {
    res.status(err.status).json({error: {code: err.code, message: err.message}});
    return;
  }
  console.error('Human review request failed unexpectedly');
  res.status(500).json({error: {code: 'REVIEW_FAILED', message: 'Review request could not be completed.'}});
}

export function createReviewRouter(db: ReviewDb, getSecret: () => string | undefined) {
  const router = Router();
  const service = createReviewQueue(db);
  router.use(async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const secret = getSecret();
    // This sensitive workflow deliberately does not use the legacy dev fallback.
    if (!secret || Buffer.byteLength(secret) < 32) {
      fail(res, new ReviewError(503, 'REVIEW_AUTH_UNAVAILABLE', 'Reviewer authentication is not configured.'));
      return;
    }
    try {
      const token = /^Bearer ([^\s]+)$/.exec(req.headers.authorization || '')?.[1];
      if (!token) throw new ReviewError(401, 'REVIEW_AUTH_REQUIRED', 'Sign in to access the review queue.');
      let decoded;
      try { decoded = jwt.verify(token, secret, {algorithms: ['HS256']}); }
      catch { throw new ReviewError(401, 'REVIEW_AUTH_INVALID', 'Invalid or expired session. Sign in again.'); }
      if (typeof decoded !== 'object' || !validReviewId(decoded.id) || typeof decoded.exp !== 'number') {
        throw new ReviewError(401, 'REVIEW_AUTH_INVALID', 'Invalid session.');
      }
      if (!await service.reviewer(decoded.id)) {
        throw new ReviewError(403, 'REVIEW_FORBIDDEN', 'An active reviewer assignment is required.');
      }
      res.locals.reviewerId = decoded.id;
      next();
    } catch (err) { fail(res, err); }
  });
  router.get('/me', (_req, res) => {
    res.json({reviewer_id: res.locals.reviewerId, role: 'reviewer'});
  });
  router.get('/items', async (req, res) => {
    try { res.json(await service.list(req.query.status, req.query.dataset)); } catch (err) { fail(res, err); }
  });
  router.get('/items/:id', async (req, res) => {
    try { res.json(await service.detail(req.params.id)); } catch (err) { fail(res, err); }
  });
  router.post('/items/:id/decision', async (req, res) => {
    try { res.status(201).json(await service.decide(req.params.id, res.locals.reviewerId, req.body)); }
    catch (err) { fail(res, err); }
  });
  return router;
}
export default createReviewRouter(query, () => process.env.JWT_SECRET);
