import crypto from 'node:crypto';
import type { DataRepository } from '../services/interfaces.js';
import type { MatchRecord, RecoveryRecord } from '../types/domain.js';

export class RecoveryAgent {
  constructor(private repo: DataRepository) {}

  async ensureRecoveryRecord(match: MatchRecord): Promise<RecoveryRecord> {
    const existing = await this.repo.getRecoveryByMatchId(match.id);
    if (existing) return existing;

    const now = new Date().toISOString();
    const recovery: RecoveryRecord = {
      id: `rec_${crypto.randomUUID().slice(0, 12)}`,
      matchId: match.id,
      lostItemId: match.lostItemId,
      foundItemId: match.foundItemId,
      ownerUserId: match.lostUserId,
      finderUserId: match.foundUserId,
      status: 'awaiting_schedule',
      ownerConfirmed: false,
      finderConfirmed: false,
      isDemo: match.isDemo,
      createdAt: now,
      updatedAt: now
    };
    await this.repo.saveRecovery(recovery);
    return recovery;
  }

  async scheduleHandover(params: {
    recovery: RecoveryRecord;
    meetingLocation: string;
    meetingTime: string;
    handoverNotes?: string;
  }): Promise<RecoveryRecord> {
    if (params.recovery.status === 'recovered' || params.recovery.status === 'cancelled') {
      throw new Error(`Cannot schedule handover when recovery is ${params.recovery.status}`);
    }

    const now = new Date().toISOString();
    const updated: RecoveryRecord = {
      ...params.recovery,
      status: 'handover_scheduled',
      meetingLocation: params.meetingLocation.trim(),
      meetingTime: params.meetingTime.trim(),
      handoverNotes: params.handoverNotes?.trim(),
      updatedAt: now
    };
    await this.repo.saveRecovery(updated);

    const [lostItem, foundItem] = await Promise.all([
      this.repo.getItemById(updated.lostItemId),
      this.repo.getItemById(updated.foundItemId)
    ]);
    if (lostItem) {
      await this.repo.saveItem({ ...lostItem, status: 'handover_scheduled', updatedAt: now });
    }
    if (foundItem) {
      await this.repo.saveItem({ ...foundItem, status: 'handover_scheduled', updatedAt: now });
    }

    return updated;
  }

  async confirmHandover(params: {
    recovery: RecoveryRecord;
    actorUserId: string;
    roleOverride?: 'owner' | 'finder';
  }): Promise<{ recovery: RecoveryRecord; completed: boolean }> {
    const isOwner =
      params.recovery.ownerUserId === params.actorUserId ||
      (params.recovery.isDemo && params.roleOverride === 'owner');
    const isFinder =
      params.recovery.finderUserId === params.actorUserId ||
      (params.recovery.isDemo && params.roleOverride === 'finder');

    if (!isOwner && !isFinder) {
      throw new Error('Forbidden: only the verified owner or finder can confirm handover.');
    }

    if (params.recovery.status === 'cancelled' || params.recovery.status === 'disputed') {
      throw new Error(`Cannot confirm handover in state ${params.recovery.status}`);
    }

    const now = new Date().toISOString();
    const ownerConfirmed = isOwner ? true : params.recovery.ownerConfirmed;
    const finderConfirmed = isFinder ? true : params.recovery.finderConfirmed;
    const bothConfirmed = ownerConfirmed && finderConfirmed;

    const updated: RecoveryRecord = {
      ...params.recovery,
      ownerConfirmed,
      finderConfirmed,
      ownerConfirmedAt: isOwner && !params.recovery.ownerConfirmedAt ? now : params.recovery.ownerConfirmedAt,
      finderConfirmedAt: isFinder && !params.recovery.finderConfirmedAt ? now : params.recovery.finderConfirmedAt,
      status: bothConfirmed ? 'recovered' : 'awaiting_confirmations',
      updatedAt: now
    };
    await this.repo.saveRecovery(updated);

    if (bothConfirmed) {
      const [lostItem, foundItem] = await Promise.all([
        this.repo.getItemById(updated.lostItemId),
        this.repo.getItemById(updated.foundItemId)
      ]);
      if (lostItem) {
        await this.repo.saveItem({ ...lostItem, status: 'recovered', updatedAt: now });
      }
      if (foundItem) {
        await this.repo.saveItem({ ...foundItem, status: 'recovered', updatedAt: now });
      }

      // Close competing candidate matches for both items
      const competing = [
        ...(await this.repo.listMatchesForItem(updated.lostItemId, updated.isDemo)),
        ...(await this.repo.listMatchesForItem(updated.foundItemId, updated.isDemo))
      ];
      for (const m of competing) {
        if (m.id !== updated.matchId && m.status !== 'rejected' && m.status !== 'closed') {
          await this.repo.saveMatch({ ...m, status: 'closed', updatedAt: now });
        }
      }
    }

    return { recovery: updated, completed: bothConfirmed };
  }
}

