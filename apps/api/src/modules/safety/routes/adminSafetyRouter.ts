import { Router } from 'express';
import { SafetyController } from '../controllers/SafetyController.js';
import { authenticateAdmin, requirePermission } from '../../../shared/middleware/adminAuth.middleware.js';
import { ADMIN_PERMISSIONS as P } from '@ai-companion/config';

export const adminSafetyRouter: Router = Router();

adminSafetyRouter.use(authenticateAdmin);

// Policies
adminSafetyRouter.get('/policies', requirePermission(P.MODERATION_READ), SafetyController.getActivePolicy);
adminSafetyRouter.post('/policies', requirePermission(P.SETTINGS_WRITE), SafetyController.createPolicyVersion);

// Audit Evaluation Logs
adminSafetyRouter.get('/evaluations', requirePermission(P.MODERATION_READ), SafetyController.listEvaluationLogs);

// Enforcement & Account Restrictions
adminSafetyRouter.post('/restrictions', requirePermission(P.USERS_SUSPEND), SafetyController.issueRestriction);
adminSafetyRouter.delete('/restrictions/:id', requirePermission(P.USERS_SUSPEND), SafetyController.revokeRestriction);
