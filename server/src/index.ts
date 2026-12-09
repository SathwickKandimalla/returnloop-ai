import { createReturnLoopApp, createSandboxAuthVerifier } from './app.js';
import { loadAppConfig } from './config/env.js';
import {
  FirebaseAuthVerifier,
  FirestoreDataRepository,
  GcsPrivateObjectStorage
} from './services/gcpServices.js';
import { OfficialGeminiService } from './services/geminiService.js';
import { InMemoryDataRepository, InMemoryObjectStorage } from './services/inMemoryRepository.js';

async function bootstrap() {
  const config = await loadAppConfig();

  const useGcp = config.runtimeMode === 'gcp';
  if (useGcp && !config.gcsBucketName) {
    throw new Error('GCS_BUCKET_NAME must be configured when APP_RUNTIME_MODE=gcp');
  }

  const repo = useGcp
    ? new FirestoreDataRepository(config.gcpProjectId || undefined)
    : new InMemoryDataRepository();

  const storage = useGcp
    ? new GcsPrivateObjectStorage(config.gcsBucketName, config.gcpProjectId || undefined)
    : new InMemoryObjectStorage();

  const authVerifier = useGcp
    ? new FirebaseAuthVerifier(config.gcpProjectId || undefined)
    : createSandboxAuthVerifier();

  const gemini = new OfficialGeminiService(config.geminiApiKey, config.geminiModel);

  const { app } = await createReturnLoopApp({
    config,
    repo,
    storage,
    gemini,
    authVerifier
  });

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[ReturnLoop AI] listening on http://0.0.0.0:${config.port} (mode=${config.runtimeMode}, repo=${repo.kind}, storage=${storage.kind}, geminiLive=${gemini.isLive})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('[ReturnLoop AI] Fatal startup error:', err);
  process.exit(1);
});

