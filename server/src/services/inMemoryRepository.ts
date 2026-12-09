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
import type { DataRepository, ObjectStorageService } from './interfaces.js';

export class InMemoryDataRepository implements DataRepository {
  readonly kind = 'local_sandbox' as const;

  private items = new Map<string, ItemRecord>();
  private verificationSecrets = new Map<string, VerificationSecretRecord>();
  private analysisCache = new Map<string, AnalysisCacheRecord>();
  private matches = new Map<string, MatchRecord>();
  private verifications = new Map<string, VerificationRecord>();
  private recoveries = new Map<string, RecoveryRecord>();
  private notifications = new Map<string, NotificationRecord>();
  private workflowEvents: WorkflowEventRecord[] = [];
  private idempotencyKeys = new Set<string>();

  async saveItem(item: ItemRecord): Promise<void> {
    this.items.set(item.id, structuredClone(item));
  }

  async getItemById(id: string): Promise<ItemRecord | null> {
    const item = this.items.get(id);
    return item ? structuredClone(item) : null;
  }

  async listItems(filter: { isDemo: boolean; type?: ItemType; ownerUserId?: string }): Promise<ItemRecord[]> {
    return Array.from(this.items.values())
      .filter((item) => {
        if (item.isDemo !== filter.isDemo) return false;
        if (filter.type && item.type !== filter.type) return false;
        if (filter.ownerUserId && item.ownerUserId !== filter.ownerUserId) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((item) => structuredClone(item));
  }

  async saveVerificationSecret(secret: VerificationSecretRecord): Promise<void> {
    this.verificationSecrets.set(secret.itemId, structuredClone(secret));
  }

  async getVerificationSecret(itemId: string): Promise<VerificationSecretRecord | null> {
    const secret = this.verificationSecrets.get(itemId);
    return secret ? structuredClone(secret) : null;
  }

  async getAnalysisCache(imageHash: string): Promise<AnalysisCacheRecord | null> {
    const cached = this.analysisCache.get(imageHash);
    return cached ? structuredClone(cached) : null;
  }

  async saveAnalysisCache(record: AnalysisCacheRecord): Promise<void> {
    this.analysisCache.set(record.imageHash, structuredClone(record));
  }

  async saveMatch(match: MatchRecord): Promise<void> {
    this.matches.set(match.id, structuredClone(match));
  }

  async getMatchById(id: string): Promise<MatchRecord | null> {
    const match = this.matches.get(id);
    return match ? structuredClone(match) : null;
  }

  async listMatchesForItem(itemId: string, isDemo: boolean): Promise<MatchRecord[]> {
    return Array.from(this.matches.values())
      .filter(
        (m) => m.isDemo === isDemo && (m.lostItemId === itemId || m.foundItemId === itemId)
      )
      .sort((a, b) => b.compatibilityScore - a.compatibilityScore)
      .map((m) => structuredClone(m));
  }

  async listMatches(filter: { isDemo: boolean; userId?: string }): Promise<MatchRecord[]> {
    return Array.from(this.matches.values())
      .filter((m) => {
        if (m.isDemo !== filter.isDemo) return false;
        if (filter.userId && m.lostUserId !== filter.userId && m.foundUserId !== filter.userId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.compatibilityScore - a.compatibilityScore)
      .map((m) => structuredClone(m));
  }

  async saveVerification(verification: VerificationRecord): Promise<void> {
    this.verifications.set(verification.id, structuredClone(verification));
  }

  async getVerificationById(id: string): Promise<VerificationRecord | null> {
    const v = this.verifications.get(id);
    return v ? structuredClone(v) : null;
  }

  async listVerificationsForMatch(matchId: string): Promise<VerificationRecord[]> {
    return Array.from(this.verifications.values())
      .filter((v) => v.matchId === matchId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((v) => structuredClone(v));
  }

  async listVerifications(filter: { isDemo: boolean; userId?: string }): Promise<VerificationRecord[]> {
    return Array.from(this.verifications.values())
      .filter((v) => {
        if (v.isDemo !== filter.isDemo) return false;
        if (
          filter.userId &&
          v.claimantUserId !== filter.userId &&
          v.custodianUserId !== filter.userId
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((v) => structuredClone(v));
  }

  async saveRecovery(recovery: RecoveryRecord): Promise<void> {
    this.recoveries.set(recovery.id, structuredClone(recovery));
  }

  async getRecoveryById(id: string): Promise<RecoveryRecord | null> {
    const r = this.recoveries.get(id);
    return r ? structuredClone(r) : null;
  }

  async getRecoveryByMatchId(matchId: string): Promise<RecoveryRecord | null> {
    for (const r of this.recoveries.values()) {
      if (r.matchId === matchId) return structuredClone(r);
    }
    return null;
  }

  async listRecoveries(filter: { isDemo: boolean; userId?: string }): Promise<RecoveryRecord[]> {
    return Array.from(this.recoveries.values())
      .filter((r) => {
        if (r.isDemo !== filter.isDemo) return false;
        if (filter.userId && r.ownerUserId !== filter.userId && r.finderUserId !== filter.userId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((r) => structuredClone(r));
  }

  async upsertNotification(notification: NotificationRecord): Promise<boolean> {
    if (this.notifications.has(notification.id)) {
      return false; // Deduplicated: already notified for this exact event/entity
    }
    this.notifications.set(notification.id, structuredClone(notification));
    return true;
  }

  async listNotificationsForUser(userId: string, isDemo: boolean): Promise<NotificationRecord[]> {
    return Array.from(this.notifications.values())
      .filter((n) => n.userId === userId && n.isDemo === isDemo)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((n) => structuredClone(n));
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const existing = this.notifications.get(id);
    if (!existing || existing.userId !== userId) return false;
    existing.read = true;
    this.notifications.set(id, existing);
    return true;
  }

  async appendWorkflowEvent(event: WorkflowEventRecord): Promise<void> {
    this.workflowEvents.unshift(structuredClone(event));
    if (this.workflowEvents.length > 500) {
      this.workflowEvents.length = 500;
    }
  }

  async listWorkflowEvents(filter: { isDemo: boolean; limit?: number }): Promise<WorkflowEventRecord[]> {
    const filtered = this.workflowEvents.filter((e) => e.isDemo === filter.isDemo);
    const limit = filter.limit ?? 100;
    return filtered.slice(0, limit).map((e) => structuredClone(e));
  }

  async claimIdempotencyKey(key: string): Promise<boolean> {
    if (this.idempotencyKeys.has(key)) {
      return false;
    }
    this.idempotencyKeys.add(key);
    return true;
  }

  async getDashboardSummary(isDemo: boolean): Promise<DashboardSummary> {
    const items = Array.from(this.items.values()).filter((i) => i.isDemo === isDemo);
    const matches = Array.from(this.matches.values()).filter((m) => m.isDemo === isDemo);
    const recoveries = Array.from(this.recoveries.values()).filter((r) => r.isDemo === isDemo);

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
      dataSource: 'local_sandbox'
    };
  }
}

export class InMemoryObjectStorage implements ObjectStorageService {
  readonly kind = 'local_sandbox' as const;
  private objects = new Map<string, { buffer: Buffer; mimeType: string }>();

  async uploadPrivateImage(objectPath: string, buffer: Buffer, mimeType: string): Promise<void> {
    this.objects.set(objectPath, { buffer: Buffer.from(buffer), mimeType });
  }

  async readPrivateImage(objectPath: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const entry = this.objects.get(objectPath);
    return entry ? { buffer: Buffer.from(entry.buffer), mimeType: entry.mimeType } : null;
  }
}

