import { Router } from 'express';
import { AuthController } from './auth.controller.js';
import { validateRequest } from '../../shared/middleware/validateRequest.js';
import { authenticateUser } from '../../shared/middleware/auth.middleware.js';
import { requirePasswordSignIn } from './passwordSignIn.js';
import {
  authRateLimiter,
  passwordResetRateLimiter,
  tokenRefreshRateLimiter,
} from '../../shared/middleware/securityRateLimiter.js';
import {
  registerRequestSchema,
  loginRequestSchema,
  googleSignInRequestSchema,
  refreshTokenRequestSchema,
  logoutRequestSchema,
  verifyEmailRequestSchema,
  forgotPasswordRequestSchema,
  resetPasswordRequestSchema,
} from '@ai-companion/validation';

const router = Router();

// Public Authentication Endpoints
// Email + password (register, login, password reset): off outside development/test — Google only (passwordSignIn.ts).
router.post(
  '/register',
  requirePasswordSignIn,
  authRateLimiter,
  validateRequest(registerRequestSchema),
  AuthController.register,
);

router.post(
  '/login',
  requirePasswordSignIn,
  authRateLimiter,
  validateRequest(loginRequestSchema),
  AuthController.login,
);

// "Continue with Google" (sign in or sign up).
router.post('/google', authRateLimiter, validateRequest(googleSignInRequestSchema), AuthController.googleSignIn);

router.post(
  '/refresh',
  tokenRefreshRateLimiter,
  validateRequest(refreshTokenRequestSchema),
  AuthController.refresh,
);

router.post(
  '/verify-email',
  passwordResetRateLimiter,
  validateRequest(verifyEmailRequestSchema),
  AuthController.verifyEmail,
);

router.post(
  '/forgot-password',
  requirePasswordSignIn,
  passwordResetRateLimiter,
  validateRequest(forgotPasswordRequestSchema),
  AuthController.forgotPassword,
);

router.post(
  '/reset-password',
  requirePasswordSignIn,
  passwordResetRateLimiter,
  validateRequest(resetPasswordRequestSchema),
  AuthController.resetPassword,
);

// Authenticated Endpoints
router.get('/me', authenticateUser, AuthController.getMe);
router.post('/resend-verification', authenticateUser, passwordResetRateLimiter, AuthController.resendVerification);
router.post('/logout', authenticateUser, validateRequest(logoutRequestSchema), AuthController.logout);
router.post('/logout-all', authenticateUser, AuthController.logoutAll);
router.get('/sessions', authenticateUser, AuthController.getSessions);
router.delete('/sessions/:sessionId', authenticateUser, AuthController.revokeSession);

export const authRouter: Router = router;
