import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { z } from 'zod';
import {
  AttributeCorrectionSchema,
  IntakeAgent,
  IntakePayloadSchema
} from './agents/intakeAgent.js';
import { MatchingAgent } from './agents/matchingAgent.js';
import { NotificationAgent } from './agents/notificationAgent.js';
import { RecoveryAgent } from './agents/recoveryAgent.js';
import { VerificationAgent } from './agents/verificationAgent.js';
import type { AppConfig } from './config/env.js';
import {
  createAuthMiddleware,
  parseLocalSandboxToken,
  type AuthenticatedRequest,
  type AuthTokenVerifier
} from './middleware/authMiddleware.js';
import { handleOptionalImageUpload, type ValidatedUpload } from './middleware/uploadGuard.js';
import { WorkflowOrchestrator } from './orchestrator/workflowOrchestrator.js';
import { ensureDemoDataSeeded } from './seed/demoData.js';
import type { DataRepository, GeminiService, ObjectStorageService } from './services/interfaces.js';
import type { AuthenticatedUser } from './types/domain.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function paramStr(val: string | string[] | undefined): string {
  return Array.isArray(val) ? (val[0] ?? '') : (val ?? '');
}

const StartVerificationSchema = z.object({
  matchId: z.string().trim().min(3).max(160)
});

const SubmitVerificationSchema = z.object({
  answers: z.record(z.string(), z.string().trim().min(1).max(400))
});

const ReviewVerificationSchema = z.object({
  approved: z.boolean(),
  note: z.string().trim().max(300).optional()
});

const ScheduleRecoverySchema = z.object({
  meetingLocation: z.string().trim().min(3).max(160),
  meetingTime: z.string().trim().min(3).max(80),
  handoverNotes: z.string().trim().max(300).optional()
});

const ConfirmRecoverySchema = z.object({
  roleOverride: z.enum(['owner', 'finder']).optional()
});

export interface AppDependencies {
  config: AppConfig;
  repo: DataRepository;
  storage: ObjectStorageService;
  gemini: GeminiService;
  authVerifier: AuthTokenVerifier;
}

function parseMultipartOrJsonIntake(req: Request) {
  const body = req.body ?? {};
  let overrideAttributes = body.overrideAttributes;
  if (typeof overrideAttributes === 'string' && overrideAttributes.trim()) {
    try {
      overrideAttributes = JSON.parse(overrideAttributes);
    } catch {
      overrideAttributes = undefined;
    }
  }
  return IntakePayloadSchema.parse({
    ...body,
    isDemo: body.isDemo === true || body.isDemo === 'true',
    overrideAttributes
  });
}

export async function createReturnLoopApp(deps: AppDependencies) {
  const app = express();

  const intakeAgent = new IntakeAgent(
    deps.repo,
    deps.storage,
    deps.gemini,
    deps.config.geminiModel
  );
  const matchingAgent = new MatchingAgent(deps.repo, deps.config.matchWeights);
  const verificationAgent = new VerificationAgent(deps.repo, deps.gemini);
  const notificationAgent = new NotificationAgent(deps.repo);
  const recoveryAgent = new RecoveryAgent(deps.repo);
  const orchestrator = new WorkflowOrchestrator(
    deps.repo,
    intakeAgent,
    matchingAgent,
    verificationAgent,
    notificationAgent,
    recoveryAgent
  );

  // Idempotently seed the 3 isolated demo scenarios at startup
  await ensureDemoDataSeeded({
    repo: deps.repo,
    matchingAgent,
    notificationAgent
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://apis.google.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: [
            "'self'",
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://www.googleapis.com'
          ],
          frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com']
        }
      }
    })
  );
  app.use(cors());
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));

  const requireAuth = createAuthMiddleware(deps.authVerifier);

  const demoActor: AuthenticatedUser = {
    uid: 'demo_owner_maya',
    email: 'demo@returnloop.local',
    displayName: 'Maya Chen (Demo Judge)',
    isDemoSession: true
  };

  // ============================================================================
  // PUBLIC HEALTH & RUNTIME CONFIG
  // ============================================================================
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'returnloop-ai',
      runtimeMode: deps.config.runtimeMode,
      dataSource: deps.repo.kind,
      storageKind: deps.storage.kind,
      geminiLive: deps.gemini.isLive,
      firebaseAuthConfigured: deps.config.firebaseClientConfigured,
      secretSource: deps.config.secretSource,
      matchWeights: deps.config.matchWeights,
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      runtimeMode: deps.config.runtimeMode,
      dataSource: deps.repo.kind,
      storageKind: deps.storage.kind,
      geminiLive: deps.gemini.isLive,
      firebaseClientConfigured: deps.config.firebaseClientConfigured,
      matchWeights: deps.config.matchWeights,
      firebaseWebConfig: deps.config.firebaseClientConfigured
        ? {
            apiKey: process.env.VITE_FIREBASE_API_KEY,
            authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
            projectId: process.env.VITE_FIREBASE_PROJECT_ID,
            appId: process.env.VITE_FIREBASE_APP_ID
          }
        : null
    });
  });

  // ============================================================================
  // ISOLATED DEMO MODE ROUTES (strictly isDemo = true; never touches real user data)
  // ============================================================================
  app.get('/api/demo/summary', async (_req, res, next) => {
    try {
      const summary = await deps.repo.getDashboardSummary(true);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/items', async (_req, res, next) => {
    try {
      const items = await deps.repo.listItems({ isDemo: true });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/items/:id', async (req, res, next) => {
    try {
      const item = await deps.repo.getItemById(paramStr(req.params.id));
      if (!item || !item.isDemo) {
        res.status(404).json({ error: 'Demo item not found.' });
        return;
      }
      const allMatches = await deps.repo.listMatchesForItem(item.id, true);
      res.json({
        item,
        candidates: allMatches.filter((m) => m.status !== 'rejected'),
        rejected: allMatches.filter((m) => m.status === 'rejected')
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/items/:id/image', async (req, res, next) => {
    try {
      const item = await deps.repo.getItemById(paramStr(req.params.id));
      if (!item || !item.isDemo || !item.imagePath) {
        res.status(404).json({ error: 'Demo image not found.' });
        return;
      }
      const file = await deps.storage.readPrivateImage(item.imagePath);
      if (!file) {
        res.status(404).json({ error: 'Image object unavailable.' });
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/items', handleOptionalImageUpload, async (req, res, next) => {
    try {
      const payload = parseMultipartOrJsonIntake(req);
      const validatedImage = (req as Request & { validatedImage?: ValidatedUpload }).validatedImage;
      const idempotencyKey = req.header('x-idempotency-key') || undefined;

      const result = await orchestrator.submitItemAndMatch({
        user: demoActor,
        payload: { ...payload, isDemo: true },
        validatedImage,
        idempotencyKey
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/demo/items/:id/attributes', async (req, res, next) => {
    try {
      const item = await deps.repo.getItemById(paramStr(req.params.id));
      if (!item || !item.isDemo) {
        res.status(404).json({ error: 'Demo item not found.' });
        return;
      }
      const correction = AttributeCorrectionSchema.parse(req.body);
      const result = await orchestrator.updateAttributesAndRematch({
        user: demoActor,
        item,
        correction
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/matches', async (_req, res, next) => {
    try {
      const matches = await deps.repo.listMatches({ isDemo: true });
      res.json({
        candidates: matches.filter((m) => m.status !== 'rejected'),
        rejected: matches.filter((m) => m.status === 'rejected')
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/verifications', async (_req, res, next) => {
    try {
      const verifications = await deps.repo.listVerifications({ isDemo: true });
      res.json({ verifications });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/verifications/start', async (req, res, next) => {
    try {
      const { matchId } = StartVerificationSchema.parse(req.body);
      const match = await deps.repo.getMatchById(matchId);
      if (!match || !match.isDemo) {
        res.status(404).json({ error: 'Demo match not found.' });
        return;
      }
      const existing = await deps.repo.listVerificationsForMatch(match.id);
      const active = existing.find((v) => v.status === 'pending' || v.status === 'needs_human_review');
      if (active) {
        res.json({ verification: active });
        return;
      }
      const [lostItem, foundItem] = await Promise.all([
        deps.repo.getItemById(match.lostItemId),
        deps.repo.getItemById(match.foundItemId)
      ]);
      if (!lostItem || !foundItem) {
        res.status(404).json({ error: 'Matched items no longer exist.' });
        return;
      }
      const verification = await orchestrator.initiateVerification({
        user: demoActor,
        match,
        lostItem,
        foundItem
      });
      res.status(201).json({ verification });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/verifications/:id/submit', async (req, res, next) => {
    try {
      const verification = await deps.repo.getVerificationById(paramStr(req.params.id));
      if (!verification || !verification.isDemo) {
        res.status(404).json({ error: 'Demo verification record not found.' });
        return;
      }
      const { answers } = SubmitVerificationSchema.parse(req.body);
      const result = await orchestrator.submitVerificationAnswers({
        user: demoActor,
        verification,
        answers
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/verifications/:id/review', async (req, res, next) => {
    try {
      const verification = await deps.repo.getVerificationById(paramStr(req.params.id));
      if (!verification || !verification.isDemo) {
        res.status(404).json({ error: 'Demo verification record not found.' });
        return;
      }
      const { approved, note } = ReviewVerificationSchema.parse(req.body);
      const result = await orchestrator.reviewVerification({
        user: { uid: verification.custodianUserId, displayName: 'Demo Custodian', isDemoSession: true },
        verification,
        approved,
        note
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/recoveries', async (_req, res, next) => {
    try {
      const recoveries = await deps.repo.listRecoveries({ isDemo: true });
      res.json({ recoveries });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/recoveries/:id/schedule', async (req, res, next) => {
    try {
      const recovery = await deps.repo.getRecoveryById(paramStr(req.params.id));
      if (!recovery || !recovery.isDemo) {
        res.status(404).json({ error: 'Demo recovery not found.' });
        return;
      }
      const body = ScheduleRecoverySchema.parse(req.body);
      const updated = await orchestrator.scheduleRecoveryHandover({
        user: demoActor,
        recovery,
        ...body
      });
      res.json({ recovery: updated });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/demo/recoveries/:id/confirm', async (req, res, next) => {
    try {
      const recovery = await deps.repo.getRecoveryById(paramStr(req.params.id));
      if (!recovery || !recovery.isDemo) {
        res.status(404).json({ error: 'Demo recovery not found.' });
        return;
      }
      const { roleOverride } = ConfirmRecoverySchema.parse(req.body ?? {});
      const result = await orchestrator.confirmRecoveryHandover({
        user: demoActor,
        recovery,
        roleOverride: roleOverride ?? (!recovery.ownerConfirmed ? 'owner' : 'finder')
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/notifications', async (_req, res, next) => {
    try {
      const [ownerAlerts, finderAlerts] = await Promise.all([
        deps.repo.listNotificationsForUser(demoActor.uid, true),
        deps.repo.listNotificationsForUser('demo_finder_liam', true)
      ]);
      const combined = [...ownerAlerts, ...finderAlerts].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      res.json({ notifications: combined });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/demo/notifications/:id/read', async (req, res, next) => {
    try {
      const ok =
        (await deps.repo.markNotificationRead(paramStr(req.params.id), demoActor.uid)) ||
        (await deps.repo.markNotificationRead(paramStr(req.params.id), 'demo_finder_liam'));
      res.json({ ok });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/demo/agents/activity', async (_req, res, next) => {
    try {
      const [summaries, events] = await Promise.all([
        orchestrator.getAgentStatusSummaries(true),
        deps.repo.listWorkflowEvents({ isDemo: true, limit: 100 })
      ]);
      res.json({ summaries, events });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // AUTHENTICATED WORKSPACE ROUTES (strictly isDemo = false)
  // ============================================================================
  app.get('/api/dashboard/summary', requireAuth, async (_req, res, next) => {
    try {
      const summary = await deps.repo.getDashboardSummary(false);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/items', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const mine = req.query.mine === 'true';
      const type =
        req.query.type === 'lost' || req.query.type === 'found' ? req.query.type : undefined;
      const items = await deps.repo.listItems({
        isDemo: false,
        type,
        ownerUserId: mine ? req.user!.uid : undefined
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/items',
    requireAuth,
    handleOptionalImageUpload,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const payload = parseMultipartOrJsonIntake(req);
        const validatedImage = (req as Request & { validatedImage?: ValidatedUpload })
          .validatedImage;
        const idempotencyKey = req.header('x-idempotency-key') || undefined;

        const result = await orchestrator.submitItemAndMatch({
          user: req.user!,
          payload: { ...payload, isDemo: false },
          validatedImage,
          idempotencyKey
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/items/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const item = await deps.repo.getItemById(paramStr(req.params.id));
      if (!item || item.isDemo) {
        res.status(404).json({ error: 'Item not found.' });
        return;
      }
      const allMatches = await deps.repo.listMatchesForItem(item.id, false);
      res.json({
        item,
        candidates: allMatches.filter((m) => m.status !== 'rejected'),
        rejected: allMatches.filter((m) => m.status === 'rejected')
      });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/items/:id/attributes',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const item = await deps.repo.getItemById(paramStr(req.params.id));
        if (!item || item.isDemo) {
          res.status(404).json({ error: 'Item not found.' });
          return;
        }
        if (item.ownerUserId !== req.user!.uid) {
          res.status(403).json({ error: 'Forbidden: only the item reporter can edit attributes.' });
          return;
        }
        const correction = AttributeCorrectionSchema.parse(req.body);
        const result = await orchestrator.updateAttributesAndRematch({
          user: req.user!,
          item,
          correction
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/items/:id/image', requireAuth, async (req, res, next) => {
    try {
      const item = await deps.repo.getItemById(paramStr(req.params.id));
      if (!item || item.isDemo || !item.imagePath) {
        res.status(404).json({ error: 'Item photo not found.' });
        return;
      }
      const file = await deps.storage.readPrivateImage(item.imagePath);
      if (!file) {
        res.status(404).json({ error: 'Stored image object unavailable.' });
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(file.buffer);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const matches = await deps.repo.listMatches({
        isDemo: false,
        userId: req.user!.uid
      });
      res.json({
        candidates: matches.filter((m) => m.status !== 'rejected'),
        rejected: matches.filter((m) => m.status === 'rejected')
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/verifications', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const verifications = await deps.repo.listVerifications({
        isDemo: false,
        userId: req.user!.uid
      });
      res.json({ verifications });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/verifications/start', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const { matchId } = StartVerificationSchema.parse(req.body);
      const match = await deps.repo.getMatchById(matchId);
      if (!match || match.isDemo) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      if (match.lostUserId !== req.user!.uid && match.foundUserId !== req.user!.uid) {
        res.status(403).json({ error: 'Forbidden: you are not a party to this match.' });
        return;
      }
      const existing = await deps.repo.listVerificationsForMatch(match.id);
      const active = existing.find((v) => v.status === 'pending' || v.status === 'needs_human_review');
      if (active) {
        res.json({ verification: active });
        return;
      }
      const [lostItem, foundItem] = await Promise.all([
        deps.repo.getItemById(match.lostItemId),
        deps.repo.getItemById(match.foundItemId)
      ]);
      if (!lostItem || !foundItem) {
        res.status(404).json({ error: 'Matched items not found.' });
        return;
      }
      const verification = await orchestrator.initiateVerification({
        user: req.user!,
        match,
        lostItem,
        foundItem
      });
      res.status(201).json({ verification });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/verifications/:id/submit',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const verification = await deps.repo.getVerificationById(paramStr(req.params.id));
        if (!verification || verification.isDemo) {
          res.status(404).json({ error: 'Verification not found.' });
          return;
        }
        if (verification.claimantUserId !== req.user!.uid) {
          res.status(403).json({
            error: 'Forbidden: only the claimant who initiated verification can submit answers.'
          });
          return;
        }
        const { answers } = SubmitVerificationSchema.parse(req.body);
        const result = await orchestrator.submitVerificationAnswers({
          user: req.user!,
          verification,
          answers
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/verifications/:id/review',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const verification = await deps.repo.getVerificationById(paramStr(req.params.id));
        if (!verification || verification.isDemo) {
          res.status(404).json({ error: 'Verification not found.' });
          return;
        }
        if (verification.custodianUserId !== req.user!.uid) {
          res.status(403).json({
            error: 'Forbidden: only the item custodian can perform human review.'
          });
          return;
        }
        const { approved, note } = ReviewVerificationSchema.parse(req.body);
        const result = await orchestrator.reviewVerification({
          user: req.user!,
          verification,
          approved,
          note
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/recoveries', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const recoveries = await deps.repo.listRecoveries({
        isDemo: false,
        userId: req.user!.uid
      });
      res.json({ recoveries });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    '/api/recoveries/:id/schedule',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const recovery = await deps.repo.getRecoveryById(paramStr(req.params.id));
        if (!recovery || recovery.isDemo) {
          res.status(404).json({ error: 'Recovery record not found.' });
          return;
        }
        if (recovery.ownerUserId !== req.user!.uid && recovery.finderUserId !== req.user!.uid) {
          res.status(403).json({ error: 'Forbidden: not authorized for this recovery.' });
          return;
        }
        const body = ScheduleRecoverySchema.parse(req.body);
        const updated = await orchestrator.scheduleRecoveryHandover({
          user: req.user!,
          recovery,
          ...body
        });
        res.json({ recovery: updated });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post(
    '/api/recoveries/:id/confirm',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const recovery = await deps.repo.getRecoveryById(paramStr(req.params.id));
        if (!recovery || recovery.isDemo) {
          res.status(404).json({ error: 'Recovery record not found.' });
          return;
        }
        if (recovery.ownerUserId !== req.user!.uid && recovery.finderUserId !== req.user!.uid) {
          res.status(403).json({ error: 'Forbidden: not authorized to confirm this handover.' });
          return;
        }
        // In production/authenticated workspace, roleOverride is NEVER accepted
        const result = await orchestrator.confirmRecoveryHandover({
          user: req.user!,
          recovery
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/notifications', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const notifications = await deps.repo.listNotificationsForUser(req.user!.uid, false);
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  app.patch(
    '/api/notifications/:id/read',
    requireAuth,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const ok = await deps.repo.markNotificationRead(paramStr(req.params.id), req.user!.uid);
        res.json({ ok });
      } catch (err) {
        next(err);
      }
    }
  );

  app.get('/api/agents/activity', requireAuth, async (_req, res, next) => {
    try {
      const [summaries, events] = await Promise.all([
        orchestrator.getAgentStatusSummaries(false),
        deps.repo.listWorkflowEvents({ isDemo: false, limit: 100 })
      ]);
      res.json({ summaries, events });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // STATIC FRONTEND SPA SERVING (Single Cloud Run Container)
  // ============================================================================
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(path.join(clientDistDir, 'index.html'))) {
    app.use(express.static(clientDistDir, { maxAge: '1h' }));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // ============================================================================
  // CENTRAL ERROR HANDLER
  // ============================================================================
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        details: err.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`)
      });
      return;
    }
    if (err instanceof Error && err.message.startsWith('Forbidden:')) {
      res.status(403).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return { app, orchestrator };
}

export function createSandboxAuthVerifier(): AuthTokenVerifier {
  return {
    async verifyBearerToken(token: string): Promise<AuthenticatedUser | null> {
      return parseLocalSandboxToken(token);
    }
  };
}
