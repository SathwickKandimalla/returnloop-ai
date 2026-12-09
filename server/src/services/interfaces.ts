import type {
  AnalysisCacheRecord,
  DashboardSummary,
  ItemRecord,
  ItemType,
  MatchRecord,
  NotificationRecord,
  RecoveryRecord,
  VerificationRecord,
  VerificationSecretRecord,
  WorkflowEventRecord
} from '../types/domain.js';

export interface DataRepository {
  readonly kind: 'firestore' | 'local_sandbox';

  // Items
  saveItem(item: ItemRecord): Promise<void>;
  getItemById(id: string): Promise<ItemRecord | null>;
  listItems(filter: { isDemo: boolean; type?: ItemType; ownerUserId?: string }): Promise<ItemRecord[]>;

  // Strictly Server-Only Verification Secrets (never exposed to public/client serializers)
  saveVerificationSecret(secret: VerificationSecretRecord): Promise<void>;
  getVerificationSecret(itemId: string): Promise<VerificationSecretRecord | null>;

  // Gemini Image Analysis Cache (keyed by SHA-256 imageHash)
  getAnalysisCache(imageHash: string): Promise<AnalysisCacheRecord | null>;
  saveAnalysisCache(record: AnalysisCacheRecord): Promise<void>;

  // Matches
  saveMatch(match: MatchRecord): Promise<void>;
  getMatchById(id: string): Promise<MatchRecord | null>;
  listMatchesForItem(itemId: string, isDemo: boolean): Promise<MatchRecord[]>;
  listMatches(filter: { isDemo: boolean; userId?: string }): Promise<MatchRecord[]>;

  // Verifications
  saveVerification(verification: VerificationRecord): Promise<void>;
  getVerificationById(id: string): Promise<VerificationRecord | null>;
  listVerificationsForMatch(matchId: string): Promise<VerificationRecord[]>;
  listVerifications(filter: { isDemo: boolean; userId?: string }): Promise<VerificationRecord[]>;

  // Recoveries
  saveRecovery(recovery: RecoveryRecord): Promise<void>;
  getRecoveryById(id: string): Promise<RecoveryRecord | null>;
  getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null>;
  listRecoveries(filter: { isDemo: boolean; userId?: string }): Promise<RecoveryRecord[]>;

  // Notifications (idempotent deterministic IDs)
  upsertNotification(notification: NotificationRecord): Promise<boolean>;
  listNotificationsForUser(userId: string, isDemo: boolean): Promise<NotificationRecord[]>;
  markNotificationRead(id: string, userId: string): Promise<boolean>;

  // Workflow Events (real agent execution logs)
  appendWorkflowEvent(event: WorkflowEventRecord): Promise<void>;
  listWorkflowEvents(filter: { isDemo: boolean; limit?: number }): Promise<WorkflowEventRecord[]>;

  // Idempotency Keys
  claimIdempotencyKey(key: string): Promise<boolean>;

  // Real Aggregated Dashboard Summary
  getDashboardSummary(isDemo: boolean): Promise<DashboardSummary>;
}

export interface ObjectStorageService {
  readonly kind: 'gcs' | 'local_sandbox';
  uploadPrivateImage(objectPath: string, buffer: Buffer, mimeType: string): Promise<void>;
  readPrivateImage(objectPath: string): Promise<{ buffer: Buffer; mimeType: string } | null>;
}

export interface GeminiAnalysisInput {
  imageBuffer?: Buffer;
  mimeType?: string;
  title: string;
  description: string;
  hintCategory?: string;
}

export interface GeminiVerificationEvalInput {
  question: string;
  expectedAnswer: string;
  claimantAnswer: string;
}

export interface GeminiVerificationEvalResult {
  usedGemini: boolean;
  semanticMatchScore: number; // 0..100 advisory only
  advisoryRationale: string;
}

export interface GeminiService {
  readonly isLive: boolean;
  extractAttributes(input: GeminiAnalysisInput): Promise<{
    category: ItemRecord['category'];
    subCategory: string;
    primaryColors: string[];
    brandOrText: string;
    material: string;
    condition: string;
    distinctiveMarks: string[];
    tags: string[];
    confidence: number;
    analysisSource: 'gemini' | 'deterministic_fallback';
  }>;
  generateVerificationQuestion(input: {
    title: string;
    category: string;
    distinctiveMarks: string[];
    brandOrText: string;
  }): Promise<string>;
  evaluateBorderlineAnswer(input: GeminiVerificationEvalInput): Promise<GeminiVerificationEvalResult>;
}

