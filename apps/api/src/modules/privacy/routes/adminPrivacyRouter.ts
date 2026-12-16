import { Router } from 'express';
import { PrivacyController } from '../controllers/PrivacyController.js';
import { authenticateAdmin, requirePermission } from '../../../shared/middleware/adminAuth.middleware.js';
import { ADMIN_PERMISSIONS as P } from '@ai-companion/config';

export const adminPrivacyRouter: Router = Router();

adminPrivacyRouter.use(authenticateAdmin);

adminPrivacyRouter.get('/exports', requirePermission(P.USERS_READ), PrivacyController.listAdminExports);
adminPrivacyRouter.get('/deletions', requirePermission(P.USERS_READ), PrivacyController.listAdminDeletions);
