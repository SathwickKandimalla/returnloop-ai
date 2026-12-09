import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedUser } from '../types/domain.js';

export interface AuthTokenVerifier {
  verifyBearerToken(token: string): Promise<AuthenticatedUser | null>;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Local sandbox verifier used only in 'local' runtime mode or test mode.
 * Accepts signed-style local tokens formatted as `local:<uid>:<displayName>` so local
 * development and automated tests work cleanly without live Firebase credentials.
 * NEVER enabled when runtimeMode === 'gcp'.
 */
export function parseLocalSandboxToken(token: string): AuthenticatedUser | null {
  if (!token.startsWith('local:')) return null;
  const parts = token.split(':');
  const uid = parts[1]?.trim();
  const displayName = parts.slice(2).join(':').trim() || 'Campus User';
  if (!uid || !/^[a-zA-Z0-9_-]{3,64}$/.test(uid)) {
    return null;
  }
  return {
    uid,
    email: `${uid}@sandbox.returnloop.local`,
    displayName,
    isDemoSession: uid.startsWith('demo_')
  };
}

export function createAuthMiddleware(verifier: AuthTokenVerifier) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Invalid authorization header.' });
      return;
    }

    try {
      const user = await verifier.verifyBearerToken(token);
      if (!user) {
        res.status(401).json({ error: 'Session expired or invalid authentication token.' });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Unable to verify authentication credentials.' });
    }
  };
}

