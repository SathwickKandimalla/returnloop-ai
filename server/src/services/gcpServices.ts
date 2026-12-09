import { initializeApp, getApps, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { Storage } from '@google-cloud/storage';
import type { AuthTokenVerifier } from '../middleware/authMiddleware.js';
import type {
  AnalysisCacheRecord,
  AuthenticatedUser,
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
import type { DataRepository, ObjectStorageService } from './interfaces.js';

export function ensureFirebaseAdminInitialized(projectId?: string) {
  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      ...(projectId ? { projectId } : {})
    });
  }
}

export class FirebaseAuthVerifier implements AuthTokenVerifier {
  constructor(projectId?: string) {
    ensureFirebaseAdminInitialized(projectId);
  }

  async verifyBearerToken(token: string): Promise<AuthenticatedUser | null> {
    try {
      const decoded = await getAuth().verifyIdToken(token, true);
      return {
        uid: decoded.uid,
        email: decoded.email,
        displayName:
          (typeof decoded.name === 'string' && decoded.name.trim()) ||
          decoded.email?.split('@')[0] ||
          'Verified User',
        isDemoSession: false
      };
    } catch {
      return null;
    }
  }
}

export class FirestoreDataRepository implements DataRepository {
  readonly kind = 'firestore' as const;
  private db: FirebaseFirestore.Firestore;

  constructor(projectId?: string) {
    ensureFirebaseAdminInitialized(projectId);
    this.db = getFirestore();
    this.db.settings({ ignoreUndefinedProperties: true });
  }

  async saveItem(item: ItemRecord): Promise<void> {
    await this.db.collection('items').doc(item.id).set(item);
  }

  async getItemById(id: string): Promise<ItemRecord | null> {
    const snap = await this.db.collection('items').doc(id).get();
    return snap.exists ? (snap.data() as ItemRecord) : null;
  }

  async listItems(filter: { isDemo: boolean; type?: ItemType; ownerUserId?: string }): Promise<ItemRecord[]> {
    let query: FirebaseFirestore.Query = this.db
      .collection('items')
      .where('isDemo', '==', filter.isDemo);
    if (filter.type) query = query.where('type', '==', filter.type);
    if (filter.ownerUserId) query = query.where('ownerUserId', '==', filter.ownerUserId);
    const snap = await query.get();
    return snap.docs
      .map((d) => d.data() as ItemRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveVerificationSecret(secret: VerificationSecretRecord): Promise<void> {
    await this.db.collection('verificationSecrets').doc(secret.itemId).set(secret);
  }

  async getVerificationSecret(itemId: string): Promise<VerificationSecretRecord | null> {
    const snap = await this.db.collection('verificationSecrets').doc(itemId).get();
    return snap.exists ? (snap.data() as VerificationSecretRecord) : null;
  }

  async getAnalysisCache(imageHash: string): Promise<AnalysisCacheRecord | null> {
    const snap = await this.db.collection('analysisCache').doc(imageHash).get();
    return snap.exists ? (snap.data() as AnalysisCacheRecord) : null;
  }

  async saveAnalysisCache(record: AnalysisCacheRecord): Promise<void> {
    await this.db.collection('analysisCache').doc(record.imageHash).set(record);
  }

  async saveMatch(match: MatchRecord): Promise<void> {
    await this.db.collection('matches').doc(match.id).set(match);
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    const snap = await this.db.collection('matches').doc(id).get();
    return snap.exists ? (snap.data() as MatchRecord) : null;
  }

  async listMatchesForItem(itemId: string, isDemo: boolean): Promise<MatchRecord[]> {
    const [lostSnap, foundSnap] = await Promise.all([
      this.db
        .collection('matches')
        .where('isDemo', '==', isDemo)
        .where('lostItemId', '==', itemId)
        .get(),
      this.db
        .collection('matches')
        .where('isDemo', '==', isDemo)
        .where('foundItemId', '==', itemId)
        .get()
    ]);
    const combined = new Map<string, MatchRecord>();
    for (const doc of [...lostSnap.docs, ...foundSnap.docs]) {
      combined.set(doc.id, doc.data() as MatchRecord);
    }
    return Array.from(combined.values()).sort((a, b) => b.compatibilityScore - a.compatibilityScore);
  }

  async listMatches(filter: { isDemo: boolean; userId?: string }): Promise<MatchRecord[]> {
    const snap = await this.db
      .collection('matches')
      .where('isDemo', '==', filter.isDemo)
      .get();
    return snap.docs
      .map((d) => d.data() as MatchRecord)
      .filter((m) => !filter.userId || m.lostUserId === filter.userId || m.foundUserId === filter.userId)
      .sort((a, b) => b.compatibilityScore - a.compatibilityScore);
  }

  async saveVerification(verification: VerificationRecord): Promise<void> {
    await this.db.collection('verifications').doc(verification.id).set(verification);
  }

  async getVerificationById(id: string): Promise<VerificationRecord | null> {
    const snap = await this.db.collection('verifications').doc(id).get();
    return snap.exists ? (snap.data() as VerificationRecord) : null;
  }

  async listVerificationsForMatch(matchId: string): Promise<VerificationRecord[]> {
    const snap = await this.db
      .collection('verifications')
      .where('matchId', '==', matchId)
      .get();
    return snap.docs
      .map((d) => d.data() as VerificationRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listVerifications(filter: { isDemo: boolean; userId?: string }): Promise<VerificationRecord[]> {
    const snap = await this.db
      .collection('verifications')
      .where('isDemo', '==', filter.isDemo)
      .get();
    return snap.docs
      .map((d) => d.data() as VerificationRecord)
      .filter(
        (v) => !filter.userId || v.claimantUserId === filter.userId || v.custodianUserId === filter.userId
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveRecovery(recovery: RecoveryRecord): Promise<void> {
    await this.db.collection('recoveries').doc(recovery.id).set(recovery);
  }

  async getRecoveryById(id: string): Promise<RecoveryRecord | null> {
    const snap = await this.db.collection('recoveries').doc(id).get();
    return snap.exists ? (snap.data() as RecoveryRecord) : null;
  }

  async getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null> {
    const snap = await this.db
      .collection('recoveries')
      .where('matchId', '==', matchId)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as RecoveryRecord;
  }

  async listRecoveries(filter: { isDemo: boolean; userId?: string }): Promise<RecoveryRecord[]> {
    const snap = await this.db
      .collection('recoveries')
      .where('isDemo', '==', filter.isDemo)
      .get();
    return snap.docs
      .map((d) => d.data() as RecoveryRecord)
      .filter(
        (r) => !filter.userId || r.ownerUserId === filter.userId || r.finderUserId === filter.userId
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async upsertNotification(notification: NotificationRecord): Promise<boolean> {
    try {
      await this.db.collection('notifications').doc(notification.id).create(notification);
      return true;
    } catch {
      return false;
    }
  }

  async listNotificationsForUser(userId: string, isDemo: boolean): Promise<NotificationRecord[]> {
    const snap = await this.db
      .collection('notifications')
      .where('userId', '==', userId)
      .where('isDemo', '==', isDemo)
      .get();
    return snap.docs
      .map((d) => d.data() as NotificationRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const ref = this.db.collection('notifications').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const data = snap.data() as NotificationRecord;
    if (data.userId !== userId) return false;
    await ref.update({ read: true });
    return true;
  }

  async appendWorkflowEvent(event: WorkflowEventRecord): Promise<void> {
    await this.db.collection('workflowEvents').doc(event.id).set(event);
  }

  async listWorkflowEvents(filter: { isDemo: boolean; limit?: number }): Promise<WorkflowEventRecord[]> {
    const snap = await this.db
      .collection('workflowEvents')
      .where('isDemo', '==', filter.isDemo)
      .get();
    return snap.docs
      .map((d) => d.data() as WorkflowEventRecord)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, filter.limit ?? 100);
  }

  async claimIdempotencyKey(key: string): Promise<boolean> {
    const safeKey = key.replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 128);
    try {
      await this.db
        .collection('idempotencyKeys')
        .doc(safeKey)
        .create({ createdAt: new Date().toISOString() });
      return true;
    } catch {
      return false;
    }
  }

  async getDashboardSummary(isDemo: boolean): Promise<DashboardSummary> {
    const [itemsSnap, matchesSnap, recoveriesSnap] = await Promise.all([
      this.db.collection('items').where('isDemo', '==', isDemo).get(),
      this.db.collection('matches').where('isDemo', '==', isDemo).get(),
      this.db.collection('recoveries').where('isDemo', '==', isDemo).get()
    ]);

    const items = itemsSnap.docs.map((d) => d.data() as ItemRecord);
    const matches = matchesSnap.docs.map((d) => d.data() as MatchRecord);
    const recoveries = recoveriesSnap.docs.map((d) => d.data() as RecoveryRecord);

    return {
      lostItems: items.filter((i) => i.type === 'lost').length,
      foundItems: items.filter((i) => i.type === 'found').length,
      potentialMatches: matches.filter(
        (m) => m.status === 'candidate' || m.status === 'verification_started'
      ).length,
      activeRecoveries: recoveries.filter(
        (r) =>
          r.status === 'awaiting_schedule' ||
          r.status === 'handover_scheduled' ||
          r.status === 'awaiting_confirmations'
      ).length,
      successfulRecoveries: recoveries.filter((r) => r.status === 'recovered').length,
      scope: isDemo ? 'demo' : 'workspace',
      dataSource: 'firestore'
    };
  }
}

export class GcsPrivateObjectStorage implements ObjectStorageService {
  readonly kind = 'gcs' as const;
  private storage: Storage;
  private bucketName: string;

  constructor(bucketName: string, projectId?: string) {
    this.bucketName = bucketName;
    this.storage = new Storage(projectId ? { projectId } : undefined);
  }

  async uploadPrivateImage(objectPath: string, buffer: Buffer, mimeType: string): Promise<void> {
    const file = this.storage.bucket(this.bucketName).file(objectPath);
    await file.save(buffer, {
      resumable: false,
      contentType: mimeType,
      metadata: {
        cacheControl: 'private, max-age=3600'
      }
    });
  }

  async readPrivateImage(objectPath: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const file = this.storage.bucket(this.bucketName).file(objectPath);
    const [exists] = await file.exists();
    if (!exists) return null;
    const [metadata] = await file.getMetadata();
    const [buffer] = await file.download();
    return {
      buffer,
      mimeType: metadata.contentType || 'image/jpeg'
    };
  }
}

