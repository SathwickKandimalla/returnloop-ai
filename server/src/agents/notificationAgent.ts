import type { DataRepository } from '../services/interfaces.js';
import type { NotificationRecord, NotificationType } from '../types/domain.js';

export class NotificationAgent {
  constructor(private repo: DataRepository) {}

  async notify(params: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    linkPath: string;
    relatedId: string;
    isDemo: boolean;
  }): Promise<{ created: boolean; notificationId: string }> {
    // Deterministic notification ID enforces strict deduplication on retries/re-matching
    const deterministicId = `notif_${params.userId}_${params.type}_${params.relatedId}`
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128);

    const record: NotificationRecord = {
      id: deterministicId,
      userId: params.userId,
      type: params.type,
      title: params.title,
      message: params.message,
      linkPath: params.linkPath,
      relatedId: params.relatedId,
      read: false,
      isDemo: params.isDemo,
      createdAt: new Date().toISOString()
    };

    const created = await this.repo.upsertNotification(record);
    return { created, notificationId: deterministicId };
  }
}

