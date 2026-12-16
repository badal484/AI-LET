import { Router } from 'express';
import { AnalyticsController } from '../controllers/AnalyticsController.js';
import { authenticateAdmin, requirePermission } from '../../../shared/middleware/adminAuth.middleware.js';
import { ADMIN_PERMISSIONS as P } from '@ai-companion/config';

export const adminAnalyticsRouter: Router = Router();

adminAnalyticsRouter.use(authenticateAdmin);
// Reading needs analytics.read; the few writes need their own permission below.

// Overview & Executive Metrics
adminAnalyticsRouter.get('/overview', requirePermission(P.ANALYTICS_READ), AnalyticsController.getOverview);

// Growth, Funnels & Retention
adminAnalyticsRouter.get('/growth', requirePermission(P.ANALYTICS_READ), AnalyticsController.getGrowth);
adminAnalyticsRouter.get('/retention', requirePermission(P.ANALYTICS_READ), AnalyticsController.getRetention);

// AI Economics & Pricing
adminAnalyticsRouter.get('/ai-economics', requirePermission(P.ANALYTICS_READ), AnalyticsController.getAIEconomics);
adminAnalyticsRouter.get('/pricing', requirePermission(P.ANALYTICS_READ), AnalyticsController.listPricing);
adminAnalyticsRouter.post('/pricing', requirePermission(P.AI_MODELS_WRITE), AnalyticsController.createPricing);

// Character & Creator Performance
adminAnalyticsRouter.get('/characters', requirePermission(P.ANALYTICS_READ), AnalyticsController.getCharacterAnalytics);
adminAnalyticsRouter.get('/creators', requirePermission(P.ANALYTICS_READ), AnalyticsController.getCreatorAnalytics);

// Experiments
adminAnalyticsRouter.get('/experiments', requirePermission(P.ANALYTICS_READ), AnalyticsController.getExperiments);
adminAnalyticsRouter.post('/experiments', requirePermission(P.FEATURE_FLAGS_WRITE), AnalyticsController.createExperiment);
adminAnalyticsRouter.patch('/experiments/:id', requirePermission(P.FEATURE_FLAGS_WRITE), AnalyticsController.updateExperiment);
adminAnalyticsRouter.get('/experiments/:id/analysis', requirePermission(P.ANALYTICS_READ), AnalyticsController.getExperimentAnalysis);

// Alerts & Anomalies
adminAnalyticsRouter.get('/alerts', requirePermission(P.ANALYTICS_READ), AnalyticsController.getAlerts);
adminAnalyticsRouter.patch('/alerts/:id/acknowledge', requirePermission(P.INCIDENTS_WRITE), AnalyticsController.acknowledgeAlert);

// Manual Aggregation Trigger
adminAnalyticsRouter.post('/aggregate/trigger', requirePermission(P.ANALYTICS_READ), AnalyticsController.triggerAggregation);
