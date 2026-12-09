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
  analysisSource: 'gemini' | 'cached_gemini' | 'deterministic_fallback' | 'user_edited';
  analyzedAt: string;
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
  location: {
    campusZone: CampusZone;
    buildingOrSpot: string;
    locationNotes?: string;
  };
  imageHash?: string;
  imagePath?: string;
  imageMimeType?: string;
  demoThumbnailSvg?: string;
  attributes: VisualAttributes;
  status: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MatchScoreBreakdown {
  visual: number;
  description: number;
  time: number;
  location: number;
  weights: {
    visual: number;
    description: number;
    time: number;
    location: number;
  };
  weightedTotal: number;
  isProbability: false;
  scoreLabel: string;
}

export interface MatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostUserId: string;
  foundUserId: string;
  status: 'candidate' | 'rejected' | 'verification_started' | 'verified' | 'closed';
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

export interface VerificationRecord {
  id: string;
  matchId: string;
  itemId: string;
  claimantUserId: string;
  custodianUserId: string;
  status: 'pending' | 'verified' | 'needs_human_review' | 'failed';
  questions: Array<{ id: string; question: string }>;
  deterministicScore: number;
  geminiAdvisoryNote?: string;
  reviewerNote?: string;
  reviewedByUserId?: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecoveryRecord {
  id: string;
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  ownerUserId: string;
  finderUserId: string;
  status:
    | 'awaiting_schedule'
    | 'handover_scheduled'
    | 'awaiting_confirmations'
    | 'recovered'
    | 'disputed'
    | 'cancelled';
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

export interface NotificationRecord {
  id: string;
  userId: string;
  type: string;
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

export interface WorkflowEventRecord {
  id: string;
  correlationId: string;
  agentName: AgentName;
  action: string;
  status: 'running' | 'success' | 'degraded' | 'failed';
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  errorMessage?: string;
  actorUserId?: string;
  isDemo: boolean;
  createdAt: string;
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

export interface RuntimeConfigResponse {
  runtimeMode: 'local' | 'gcp';
  dataSource: 'firestore' | 'local_sandbox';
  storageKind: 'gcs' | 'local_sandbox';
  geminiLive: boolean;
  firebaseClientConfigured: boolean;
  matchWeights: {
    visual: number;
    description: number;
    time: number;
    location: number;
  };
  firebaseWebConfig: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    appId: string;
  } | null;
}

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  electronics: 'Electronics & Audio',
  bags: 'Bags & Backpacks',
  accessories: 'Accessories & Eyewear',
  keys_cards: 'Keys, IDs & Wallets',
  drinkware: 'Bottles & Drinkware',
  clothing: 'Clothing & Outerwear',
  books_stationery: 'Books & Stationery',
  other: 'Other Personal Items'
};

export const CAMPUS_ZONE_LABELS: Record<CampusZone, string> = {
  north_library: 'North Main Library',
  student_union: 'Student Union & Dining',
  science_quad: 'Science Quad & Labs',
  engineering_hall: 'Engineering & Innovation Hall',
  athletics_center: 'Athletics & Rec Center',
  transit_plaza: 'Campus Transit Plaza',
  residence_south: 'South Residence Commons',
  other: 'Other Campus Area'
};

