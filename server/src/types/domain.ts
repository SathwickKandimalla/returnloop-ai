export type ItemCategory =
  | 'electronics'
  | 'bags'
  | 'accessories'
  | 'keys_cards'
  | 'drinkware'
  | 'clothing'
  | 'books_stationery'
  | 'other';

export type CampusZone =
  | 'north_library'
  | 'student_union'
  | 'science_quad'
  | 'engineering_hall'
  | 'athletics_center'
  | 'transit_plaza'
  | 'residence_south'
  | 'other';

export type ItemType = 'lost' | 'found';

export type ItemStatus =
  | 'open'
  | 'matched'
  | 'verification_pending'
  | 'verified'
  | 'handover_scheduled'
  | 'recovered'
  | 'archived';

export type AnalysisSource =
  | 'gemini'
  | 'cached_gemini'
  | 'deterministic_fallback'
  | 'user_edited';

export interface VisualAttributes {
  category: ItemCategory;
  subCategory: string;
  primaryColors: string[];
  brandOrText: string;
  material: string;
  condition: string;
  distinctiveMarks: string[];
  tags: string[];
  confidence: number;
  analysisSource: AnalysisSource;
  analyzedAt: string;
}

export interface ItemLocation {
  campusZone: CampusZone;
  buildingOrSpot: string;
  locationNotes?: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
}

export interface ItemRecord {
  id: string;
  ownerUserId: string;
  ownerDisplayName: string;
  type: ItemType;
  title: string;
  description: string;
  category: ItemCategory;
  occurredAt: string;
  location: ItemLocation;
  imageHash?: string;
  imagePath?: string;
  imageMimeType?: string;
  demoThumbnailSvg?: string;
  attributes: VisualAttributes;
  status: ItemStatus;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Strictly server-only private ownership facts and answers.
 * Never serialized into ItemRecord, MatchRecord, WorkflowEventRecord, or public API payloads.
 */
export interface VerificationPromptSecret {
  id: string;
  question: string;
  expectedAnswer: string;
  acceptableKeywords: string[];
}

export interface VerificationSecretRecord {
  itemId: string;
  ownerUserId: string;
  isDemo: boolean;
  prompts: VerificationPromptSecret[];
  createdAt: string;
  updatedAt: string;
}

export interface AnalysisCacheRecord {
  imageHash: string;
  attributes: VisualAttributes;
  modelName: string;
  createdAt: string;
}

export interface MatchWeights {
  visual: number;
  description: number;
  time: number;
  location: number;
}

export interface MatchScoreBreakdown {
  visual: number;
  description: number;
  time: number;
  location: number;
  weights: MatchWeights;
  weightedTotal: number;
  isProbability: false;
  scoreLabel: string;
}

export type MatchStatus =
  | 'candidate'
  | 'rejected'
  | 'verification_started'
  | 'verified'
  | 'closed';

export interface MatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostUserId: string;
  foundUserId: string;
  status: MatchStatus;
  compatibilityScore: number;
  breakdown: MatchScoreBreakdown;
  matchingTraits: string[];
  mismatches: string[];
  rejectionReason?: string;
  explanation: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type VerificationStatus =
  | 'pending'
  | 'verified'
  | 'needs_human_review'
  | 'failed';

export interface VerificationQuestionView {
  id: string;
  question: string;
}

export interface VerificationRecord {
  id: string;
  matchId: string;
  itemId: string;
  claimantUserId: string;
  custodianUserId: string;
  status: VerificationStatus;
  questions: VerificationQuestionView[];
  deterministicScore: number;
  geminiAdvisoryNote?: string;
  reviewerNote?: string;
  reviewedByUserId?: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecoveryStatus =
  | 'awaiting_schedule'
  | 'handover_scheduled'
  | 'awaiting_confirmations'
  | 'recovered'
  | 'disputed'
  | 'cancelled';

export interface RecoveryRecord {
  id: string;
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  ownerUserId: string;
  finderUserId: string;
  status: RecoveryStatus;
  meetingLocation?: string;
  meetingTime?: string;
  ownerConfirmed: boolean;
  finderConfirmed: boolean;
  ownerConfirmedAt?: string;
  finderConfirmedAt?: string;
  handoverNotes?: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'match_found'
  | 'verification_requested'
  | 'verification_passed'
  | 'verification_needs_review'
  | 'verification_failed'
  | 'handover_scheduled'
  | 'handover_confirmed'
  | 'item_recovered';

export interface NotificationRecord {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkPath: string;
  relatedId: string;
  read: boolean;
  isDemo: boolean;
  createdAt: string;
}

export type AgentName =
  | 'IntakeAgent'
  | 'MatchingAgent'
  | 'VerificationAgent'
  | 'NotificationAgent'
  | 'RecoveryAgent';

export type WorkflowEventStatus = 'running' | 'success' | 'degraded' | 'failed';

export interface WorkflowEventRecord {
  id: string;
  correlationId: string;
  agentName: AgentName;
  action: string;
  status: WorkflowEventStatus;
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  errorMessage?: string;
  actorUserId?: string;
  isDemo: boolean;
  createdAt: string;
}

export interface AgentStatusSummary {
  agentName: AgentName;
  role: string;
  currentState: 'idle' | 'running' | 'completed' | 'degraded' | 'failed';
  totalRuns: number;
  successCount: number;
  degradedCount: number;
  failureCount: number;
  lastDurationMs: number | null;
  lastRunAt: string | null;
  lastSummary: string | null;
}

export interface DashboardSummary {
  lostItems: number;
  foundItems: number;
  potentialMatches: number;
  activeRecoveries: number;
  successfulRecoveries: number;
  scope: 'demo' | 'workspace';
  dataSource: 'firestore' | 'local_sandbox';
}

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  displayName: string;
  isDemoSession: boolean;
}

