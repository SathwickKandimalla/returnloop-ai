import type { Express, Request, Response } from 'express';
import { createReturnLoopApp, createSandboxAuthVerifier } from '../server/src/app.js';
import { loadAppConfig } from '../server/src/config/env.js';
import { OfficialGeminiService } from '../server/src/services/geminiService.js';
import {
  InMemoryDataRepository,
  InMemoryObjectStorage
} from '../server/src/services/inMemoryRepository.js';

let cachedAppPromise: Promise<Express> | null = null;

async function getApp(): Promise<Express> {
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const config = await loadAppConfig();
      const useGcp = config.runtimeMode === 'gcp' && Boolean(config.gcsBucketName);

      let repo;
      let storage;
      let authVerifier;

      if (useGcp) {
        const gcp = await import('../server/src/services/gcpServices.js');
        repo = new gcp.FirestoreDataRepository(config.gcpProjectId || undefined);
        storage = new gcp.GcsPrivateObjectStorage(
          config.gcsBucketName,
          config.gcpProjectId || undefined
        );
        authVerifier = new gcp.FirebaseAuthVerifier(config.gcpProjectId || undefined);
      } else {
        repo = new InMemoryDataRepository();
        storage = new InMemoryObjectStorage();
        authVerifier = createSandboxAuthVerifier();
      }

      const gemini = new OfficialGeminiService(config.geminiApiKey, config.geminiModel);

      const { app } = await createReturnLoopApp({
        config,
        repo,
        storage,
        gemini,
        authVerifier
      });

      return app;
    })();
  }
  return cachedAppPromise;
}

export default async function handler(req: Request, res: Response) {
  const app = await getApp();
  return app(req, res);
}
