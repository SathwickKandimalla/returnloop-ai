import dotenv from 'dotenv';
import { z } from 'zod';
import { SecretManagerServiceClient } from '@google-cloud/secret-manager';
import type { MatchWeights } from '../types/domain.js';

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  APP_RUNTIME_MODE: z.enum(['local', 'gcp']).default('local'),
  GOOGLE_CLOUD_PROJECT: z.string().optional().default(''),
  GCS_BUCKET_NAME: z.string().optional().default(''),
  SECRET_MANAGER_GEMINI_SECRET_NAME: z.string().optional().default('GEMINI_API_KEY'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default('gemini-2.5-flash'),
  MATCH_WEIGHT_VISUAL: z.coerce.number().min(0).max(1).default(0.35),
  MATCH_WEIGHT_DESCRIPTION: z.coerce.number().min(0).max(1).default(0.30),
  MATCH_WEIGHT_TIME: z.coerce.number().min(0).max(1).default(0.15),
  MATCH_WEIGHT_LOCATION: z.coerce.number().min(0).max(1).default(0.20),
  VITE_FIREBASE_API_KEY: z.string().optional().default(''),
  VITE_FIREBASE_AUTH_DOMAIN: z.string().optional().default(''),
  VITE_FIREBASE_PROJECT_ID: z.string().optional().default(''),
  VITE_FIREBASE_APP_ID: z.string().optional().default('')
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  runtimeMode: 'local' | 'gcp';
  gcpProjectId: string;
  gcsBucketName: string;
  geminiApiKey: string;
  geminiModel: string;
  matchWeights: MatchWeights;
  firebaseClientConfigured: boolean;
  geminiConfigured: boolean;
  secretSource: 'env' | 'secret_manager' | 'none';
}

export function validateWeights(weights: MatchWeights): MatchWeights {
  const sum = weights.visual + weights.description + weights.time + weights.location;
  if (Math.abs(sum - 1.0) > 0.001) {
    throw new Error(`Match weights must sum to 1.0, received ${sum.toFixed(4)}`);
  }
  return weights;
}

export async function loadAppConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): Promise<AppConfig> {
  const parsed = EnvSchema.parse({ ...process.env, ...overrides });

  const matchWeights = validateWeights({
    visual: parsed.MATCH_WEIGHT_VISUAL,
    description: parsed.MATCH_WEIGHT_DESCRIPTION,
    time: parsed.MATCH_WEIGHT_TIME,
    location: parsed.MATCH_WEIGHT_LOCATION
  });

  let geminiApiKey = parsed.GEMINI_API_KEY.trim();
  let secretSource: AppConfig['secretSource'] = geminiApiKey ? 'env' : 'none';

  // In GCP runtime, fetch Gemini key from Secret Manager if not already injected by Cloud Run secret env
  if (
    !geminiApiKey &&
    parsed.APP_RUNTIME_MODE === 'gcp' &&
    parsed.GOOGLE_CLOUD_PROJECT &&
    parsed.SECRET_MANAGER_GEMINI_SECRET_NAME
  ) {
    try {
      const client = new SecretManagerServiceClient();
      const name = `projects/${parsed.GOOGLE_CLOUD_PROJECT}/secrets/${parsed.SECRET_MANAGER_GEMINI_SECRET_NAME}/versions/latest`;
      const [version] = await client.accessSecretVersion({ name });
      const rawData = version.payload?.data;
      const payload =
        typeof rawData === 'string'
          ? rawData.trim()
          : rawData
          ? Buffer.from(rawData).toString('utf8').trim()
          : '';
      if (payload) {
        geminiApiKey = payload;
        secretSource = 'secret_manager';
      }
    } catch (error) {
      console.warn(
        '[config] Secret Manager lookup unavailable; falling back gracefully:',
        error instanceof Error ? error.message : 'unknown error'
      );
    }
  }

  const firebaseClientConfigured = Boolean(
    parsed.VITE_FIREBASE_API_KEY &&
      parsed.VITE_FIREBASE_AUTH_DOMAIN &&
      parsed.VITE_FIREBASE_PROJECT_ID
  );

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    runtimeMode: parsed.APP_RUNTIME_MODE,
    gcpProjectId: parsed.GOOGLE_CLOUD_PROJECT,
    gcsBucketName: parsed.GCS_BUCKET_NAME,
    geminiApiKey,
    geminiModel: parsed.GEMINI_MODEL || 'gemini-2.5-flash',
    matchWeights,
    firebaseClientConfigured,
    geminiConfigured: Boolean(geminiApiKey),
    secretSource
  };
}
