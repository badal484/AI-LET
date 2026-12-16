import type { NextFunction, Request, Response } from 'express';
import { ErrorCode } from '@ai-companion/config';
import { AppError } from '../../shared/errors/AppError.js';

/**
 * Users sign in with Google only (owner's decision). Email + password sign-up, sign-in and password reset are
 * switched off in production and staging. They stay on in development and tests only — the dev build's demo
 * account and the test fixtures use them. PASSWORD_SIGN_IN=false turns them off there too.
 *
 * There is deliberately no switch to turn them back on in production. Email verification (verify-email,
 * resend-verification) keeps working: it signs nobody in, and older unverified accounts need it to lift the
 * unverified daily message cap.
 */
export function passwordSignInEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env['PASSWORD_SIGN_IN'] === 'false') return false;
  return env['NODE_ENV'] === 'development' || env['NODE_ENV'] === 'test';
}

export function requirePasswordSignIn(_req: Request, _res: Response, next: NextFunction): void {
  if (passwordSignInEnabled()) return next();
  next(new AppError('Please continue with Google to sign in.', 410, ErrorCode.AUTH_METHOD_NOT_AVAILABLE));
}
