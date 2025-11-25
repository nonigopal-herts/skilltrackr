/**
 * JWT auth middleware and helpers
 */
import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';

export interface AuthRequest extends Request {
  user?: { id: string, email: string };
}

export function signToken(payload: { id: string, email: string }) {
  const secret = process.env.JWT_SECRET || 'dev';
  return jwt.sign(payload, secret, { expiresIn: '7d' });
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'Missing Authorization header' });
  const [type, token] = header.split(' ');
  if (type !== 'Bearer' || !token) return res.status(401).json({ error: 'Invalid auth header' });
  try {
    const secret = process.env.JWT_SECRET || 'dev';
    const decoded = jwt.verify(token, secret) as any;
    req.user = { id: decoded.id, email: decoded.email };
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
