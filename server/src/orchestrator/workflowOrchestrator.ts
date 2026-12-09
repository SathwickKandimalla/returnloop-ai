import crypto from 'node:crypto';
import type { AttributeCorrectionPayload, IntakeAgent, IntakePayload } from '../agents/intakeAgent.js';
import type { MatchingAgent } from '../agents/matchingAgent.js';
import type { NotificationAgent } from '../agents/notificationAgent.js';
import type { RecoveryAgent } from '../agents/recoveryAgent.js';
import type { VerificationAgent } from '../agents/verificationAgent.js';
import type { ValidatedUpload } from '../middleware/uploadGuard.js';
import type { DataRepository } from '../services/interfaces.js';
import type {
  AgentName,
  AgentStatusSummary,
  AuthenticatedUser,
  ItemRecord,
  MatchRecord,
  RecoveryRecord,
  VerificationRecord,
  WorkflowEventRecord,
  WorkflowEventStatus
} from '../types/domain.js';

const AGENT_ROLES: Record<AgentName, string> = {
  IntakeAgent: 'Validates reports, uploads private photos, and extracts structured attributes via Gemini Vision',
  MatchingAgent: 'Enforces category/timeline gates and scores 4-factor compatibility (35/30/15/20)',
  VerificationAgent: 'Issues private ownership challenges and grades answers deterministically with human escalation',
  NotificationAgent: 'Dispatches deduplicated in-app alerts on workflow state changes',
  RecoveryAgent: 'Coordinates safe handover scheduling and enforces dual human confirmation'
};

export class WorkflowOrchestrator {
  constructor(
    private repo: DataRepository,
    private intakeAgent: IntakeAgent,
    private matchingAgent: MatchingAgent,
    private verificationAgent: VerificationAgent,
    private notificationAgent: NotificationAgent,
    private recoveryAgent: RecoveryAgent
  ) {}

  private async runTrackedStep<T>(params: {
    correlationId: string;
    agentName: AgentName;
    action: string;
    inputSummary: string;
    actorUserId?: string;
    isDemo: boolean;
    fn: () => Promise<{ result: T; outputSummary: string; status?: WorkflowEventStatus }>;
  }): Promise<T> {
    const start = Date.now();
    try {
      const { result, outputSummary, status = 'success' } = await params.fn();
      const durationMs = Math.max(1, Date.now() - start);
      const event: WorkflowEventRecord = {
        id: `evt_${crypto.randomUUID().slice(0, 12)}`,
        correlationId: params.correlationId,
        agentName: params.agentName,
        action: params.action,
        status,
        durationMs,
        inputSummary: params.inputSummary,
        outputSummary,
        actorUserId: params.actorUserId,
        isDemo: params.isDemo,
        createdAt: new Date().toISOString()
      };
      await this.repo.appendWorkflowEvent(event);
      return result;
    } catch (error) {
      const durationMs = Math.max(1, Date.now() - start);
      const message = error instanceof Error ? error.message : 'Unknown workflow step error';
      const event: WorkflowEventRecord = {
        id: `evt_${crypto.randomUUID().slice(0, 12)}`,
        correlationId: params.correlationId,
        agentName: params.agentName,
        action: params.action,
        status: 'failed',
        durationMs,
        inputSummary: params.inputSummary,
        outputSummary: 'Step failed before completion',
        errorMessage: message,
        actorUserId: params.actorUserId,
        isDemo: params.isDemo,
        createdAt: new Date().toISOString()
      };
      await this.repo.appendWorkflowEvent(event);
      throw error;
    }
  }

  async submitItemAndMatch(params: {
    user: AuthenticatedUser;
    payload: IntakePayload;
    validatedImage?: ValidatedUpload;
    idempotencyKey?: string;
  }): Promise<{
    item: ItemRecord;
    candidates: MatchRecord[];
    rejected: MatchRecord[];
    duplicateSkipped?: boolean;
  }> {
    if (params.idempotencyKey) {
      const claimed = await this.repo.claimIdempotencyKey(`intake:${params.user.uid}:${params.idempotencyKey}`);
      if (!claimed) {
        const existingItems = await this.repo.listItems({
          isDemo: params.payload.isDemo || params.user.isDemoSession,
          ownerUserId: params.user.uid
        });
        if (existingItems[0]) {
          const matches = await this.repo.listMatchesForItem(existingItems[0].id, existingItems[0].isDemo);
          return {
            item: existingItems[0],
            candidates: matches.filter((m) => m.status !== 'rejected'),
            rejected: matches.filter((m) => m.status === 'rejected'),
            duplicateSkipped: true
          };
        }
      }
    }

    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;
    const isDemo = params.payload.isDemo || params.user.isDemoSession;

    // 1. IntakeAgent
    const intakeOut = await this.runTrackedStep({
      correlationId,
      agentName: 'IntakeAgent',
      action: 'INGEST_AND_ANALYZE_ITEM',
      inputSummary: `${params.payload.type.toUpperCase()} "${params.payload.title}" (${params.payload.category})`,
      actorUserId: params.user.uid,
      isDemo,
      fn: async () => {
        const res = await this.intakeAgent.execute({
          user: params.user,
          payload: params.payload,
          validatedImage: params.validatedImage
        });
        const sourceLabel = res.usedImageCache
          ? 'cached Gemini Vision attributes'
          : res.usedGemini
          ? 'live Gemini Vision extraction'
          : 'deterministic attribute extraction';
        return {
          result: res,
          status: res.usedGemini || res.usedImageCache || !params.validatedImage ? 'success' : 'degraded',
          outputSummary: `Saved ${res.item.id} using ${sourceLabel}; detected colors [${res.item.attributes.primaryColors.join(', ')}]`
        };
      }
    });

    // 2. MatchingAgent
    const matchOut = await this.runTrackedStep({
      correlationId,
      agentName: 'MatchingAgent',
      action: 'SCORE_COMPATIBILITY_CANDIDATES',
      inputSummary: `Item ${intakeOut.item.id} (${intakeOut.item.type}) against opposite reports`,
      actorUserId: params.user.uid,
      isDemo,
      fn: async () => {
        const res = await this.matchingAgent.findMatchesForItem(intakeOut.item);
        const topScore = res.candidates[0]?.compatibilityScore ?? 0;
        return {
          result: res,
          outputSummary: `Evaluated ${res.candidates.length + res.rejected.length} pairs: ${res.candidates.length} candidate(s) (top compatibility ${topScore}/100), ${res.rejected.length} rejected`
        };
      }
    });

    // 3. NotificationAgent for qualifying candidates (>= 45 compatibility)
    const notableMatches = matchOut.candidates.filter((m) => m.compatibilityScore >= 45).slice(0, 3);
    if (notableMatches.length > 0) {
      await this.runTrackedStep({
        correlationId,
        agentName: 'NotificationAgent',
        action: 'DISPATCH_MATCH_ALERTS',
        inputSummary: `${notableMatches.length} high/medium compatibility candidate(s) for ${intakeOut.item.id}`,
        actorUserId: params.user.uid,
        isDemo,
        fn: async () => {
          let createdCount = 0;
          for (const m of notableMatches) {
            const lostAlert = await this.notificationAgent.notify({
              userId: m.lostUserId,
              type: 'match_found',
              title: 'Potential Match Detected',
              message: `Compatibility score ${m.compatibilityScore}/100 found for "${intakeOut.item.title}". Review breakdown & start verification.`,
              linkPath: `/items/${m.lostItemId}`,
              relatedId: m.id,
              isDemo
            });
            const foundAlert = await this.notificationAgent.notify({
              userId: m.foundUserId,
              type: 'match_found',
              title: 'Potential Owner Match Found',
              message: `A lost report scored ${m.compatibilityScore}/100 compatibility against a found item.`,
              linkPath: `/items/${m.foundItemId}`,
              relatedId: m.id,
              isDemo
            });
            if (lostAlert.created) createdCount++;
            if (foundAlert.created) createdCount++;
          }
          return {
            result: createdCount,
            outputSummary: `Created ${createdCount} deduplicated in-app match alert(s)`
          };
        }
      });
    }

    return {
      item: intakeOut.item,
      candidates: matchOut.candidates,
      rejected: matchOut.rejected
    };
  }

  async updateAttributesAndRematch(params: {
    user: AuthenticatedUser;
    item: ItemRecord;
    correction: AttributeCorrectionPayload;
  }): Promise<{ item: ItemRecord; candidates: MatchRecord[]; rejected: MatchRecord[] }> {
    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;

    const updatedItem = await this.runTrackedStep({
      correlationId,
      agentName: 'IntakeAgent',
      action: 'APPLY_USER_ATTRIBUTE_CORRECTION',
      inputSummary: `Manual attribute edit on ${params.item.id}`,
      actorUserId: params.user.uid,
      isDemo: params.item.isDemo,
      fn: async () => {
        const res = await this.intakeAgent.correctAttributes(params.item, params.correction);
        return {
          result: res,
          outputSummary: `Updated attributes for ${res.id} without re-calling Gemini Vision`
        };
      }
    });

    const matchOut = await this.runTrackedStep({
      correlationId,
      agentName: 'MatchingAgent',
      action: 'RECOMPUTE_MATCHES_AFTER_EDIT',
      inputSummary: `Re-evaluating compatibility for edited item ${updatedItem.id}`,
      actorUserId: params.user.uid,
      isDemo: updatedItem.isDemo,
      fn: async () => {
        const res = await this.matchingAgent.findMatchesForItem(updatedItem);
        return {
          result: res,
          outputSummary: `Re-scored ${res.candidates.length} candidate(s) and ${res.rejected.length} rejected pair(s)`
        };
      }
    });

    return { item: updatedItem, ...matchOut };
  }

  async initiateVerification(params: {
    user: AuthenticatedUser;
    match: MatchRecord;
    lostItem: ItemRecord;
    foundItem: ItemRecord;
  }): Promise<VerificationRecord> {
    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;

    const verification = await this.runTrackedStep({
      correlationId,
      agentName: 'VerificationAgent',
      action: 'CREATE_OWNERSHIP_CHALLENGE',
      inputSummary: `Match ${params.match.id} (compatibility ${params.match.compatibilityScore}/100)`,
      actorUserId: params.user.uid,
      isDemo: params.match.isDemo,
      fn: async () => {
        const res = await this.verificationAgent.initiateChallenge({
          match: params.match,
          lostItem: params.lostItem,
          foundItem: params.foundItem,
          claimantUserId: params.user.uid
        });
        return {
          result: res,
          outputSummary: `Issued ${res.questions.length} private ownership question(s); answer keys kept server-only`
        };
      }
    });

    await this.runTrackedStep({
      correlationId,
      agentName: 'NotificationAgent',
      action: 'NOTIFY_VERIFICATION_STARTED',
      inputSummary: `Challenge ${verification.id} for match ${params.match.id}`,
      actorUserId: params.user.uid,
      isDemo: params.match.isDemo,
      fn: async () => {
        const res = await this.notificationAgent.notify({
          userId: verification.custodianUserId,
          type: 'verification_requested',
          title: 'Ownership Verification Initiated',
          message: `A claimant started ownership verification for "${params.foundItem.title}".`,
          linkPath: `/items/${params.foundItem.id}`,
          relatedId: verification.id,
          isDemo: params.match.isDemo
        });
        return {
          result: res,
          outputSummary: res.created
            ? 'Sent custodian verification-started notification'
            : 'Notification already delivered (deduplicated)'
        };
      }
    });

    return verification;
  }

  async submitVerificationAnswers(params: {
    user: AuthenticatedUser;
    verification: VerificationRecord;
    answers: Record<string, string>;
  }): Promise<{ verification: VerificationRecord; recovery?: RecoveryRecord }> {
    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;

    const evalRes = await this.runTrackedStep({
      correlationId,
      agentName: 'VerificationAgent',
      action: 'EVALUATE_OWNERSHIP_ANSWERS',
      inputSummary: `Verification ${params.verification.id} (${Object.keys(params.answers).length} response(s), answers redacted)`,
      actorUserId: params.user.uid,
      isDemo: params.verification.isDemo,
      fn: async () => {
        const res = await this.verificationAgent.evaluateSubmission({
          verification: params.verification,
          answers: params.answers
        });
        return {
          result: res,
          outputSummary: `Deterministic gate score ${res.verification.deterministicScore}/100 -> status: ${res.verification.status}${res.usedGeminiAdvisory ? ' (Gemini advisory attached)' : ''}`
        };
      }
    });

    let recovery: RecoveryRecord | undefined;

    if (evalRes.verification.status === 'verified') {
      const match = await this.repo.getMatchById(evalRes.verification.matchId);
      if (match) {
        recovery = await this.runTrackedStep({
          correlationId,
          agentName: 'RecoveryAgent',
          action: 'OPEN_RECOVERY_WORKFLOW',
          inputSummary: `Verified match ${match.id}`,
          actorUserId: params.user.uid,
          isDemo: match.isDemo,
          fn: async () => {
            const rec = await this.recoveryAgent.ensureRecoveryRecord(match);
            return {
              result: rec,
              outputSummary: `Initialized recovery ${rec.id} in state ${rec.status}`
            };
          }
        });
      }
    }

    await this.runTrackedStep({
      correlationId,
      agentName: 'NotificationAgent',
      action: 'DISPATCH_VERIFICATION_RESULT',
      inputSummary: `Verification ${evalRes.verification.id} -> ${evalRes.verification.status}`,
      actorUserId: params.user.uid,
      isDemo: evalRes.verification.isDemo,
      fn: async () => {
        const status = evalRes.verification.status;
        const type =
          status === 'verified'
            ? 'verification_passed'
            : status === 'needs_human_review'
            ? 'verification_needs_review'
            : 'verification_failed';
        const title =
          status === 'verified'
            ? 'Ownership Verified'
            : status === 'needs_human_review'
            ? 'Human Custodian Review Required'
            : 'Verification Did Not Pass';
        const message =
          status === 'verified'
            ? 'Ownership check passed. Coordinate a safe handover schedule.'
            : status === 'needs_human_review'
            ? 'Claimant response is borderline and awaits custodian human review.'
            : 'Ownership answers did not match private verification records.';

        const r1 = await this.notificationAgent.notify({
          userId: evalRes.verification.claimantUserId,
          type,
          title,
          message,
          linkPath: recovery ? `/recoveries` : `/items/${evalRes.verification.itemId}`,
          relatedId: evalRes.verification.id,
          isDemo: evalRes.verification.isDemo
        });
        const r2 = await this.notificationAgent.notify({
          userId: evalRes.verification.custodianUserId,
          type,
          title,
          message,
          linkPath: recovery ? `/recoveries` : `/items/${evalRes.verification.itemId}`,
          relatedId: evalRes.verification.id,
          isDemo: evalRes.verification.isDemo
        });
        const count = Number(r1.created) + Number(r2.created);
        return {
          result: count,
          outputSummary: `Dispatched ${count} verification result notification(s)`
        };
      }
    });

    return { verification: evalRes.verification, recovery };
  }

  async reviewVerification(params: {
    user: AuthenticatedUser;
    verification: VerificationRecord;
    approved: boolean;
    note?: string;
  }): Promise<{ verification: VerificationRecord; recovery?: RecoveryRecord }> {
    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;

    const updated = await this.runTrackedStep({
      correlationId,
      agentName: 'VerificationAgent',
      action: 'CUSTODIAN_HUMAN_REVIEW',
      inputSummary: `Verification ${params.verification.id} human decision: ${params.approved ? 'APPROVE' : 'REJECT'}`,
      actorUserId: params.user.uid,
      isDemo: params.verification.isDemo,
      fn: async () => {
        const res = await this.verificationAgent.reviewByHuman({
          verification: params.verification,
          reviewerUserId: params.user.uid,
          approved: params.approved,
          note: params.note
        });
        return {
          result: res,
          outputSummary: `Custodian marked verification as ${res.status}`
        };
      }
    });

    let recovery: RecoveryRecord | undefined;
    if (updated.status === 'verified') {
      const match = await this.repo.getMatchById(updated.matchId);
      if (match) {
        recovery = await this.runTrackedStep({
          correlationId,
          agentName: 'RecoveryAgent',
          action: 'OPEN_RECOVERY_WORKFLOW',
          inputSummary: `Human-approved match ${match.id}`,
          actorUserId: params.user.uid,
          isDemo: match.isDemo,
          fn: async () => {
            const rec = await this.recoveryAgent.ensureRecoveryRecord(match);
            return {
              result: rec,
              outputSummary: `Recovery ${rec.id} ready for handover scheduling`
            };
          }
        });
      }
    }

    await this.runTrackedStep({
      correlationId,
      agentName: 'NotificationAgent',
      action: 'NOTIFY_HUMAN_REVIEW_DECISION',
      inputSummary: `Verification ${updated.id} -> ${updated.status}`,
      actorUserId: params.user.uid,
      isDemo: updated.isDemo,
      fn: async () => {
        const res = await this.notificationAgent.notify({
          userId: updated.claimantUserId,
          type: updated.status === 'verified' ? 'verification_passed' : 'verification_failed',
          title:
            updated.status === 'verified'
              ? 'Custodian Approved Ownership'
              : 'Custodian Rejected Claim',
          message:
            updated.status === 'verified'
              ? 'Your ownership claim was approved. Proceed to schedule handover.'
              : 'The custodian did not approve this ownership claim.',
          linkPath: recovery ? '/recoveries' : `/items/${updated.itemId}`,
          relatedId: `${updated.id}_reviewed`,
          isDemo: updated.isDemo
        });
        return {
          result: res,
          outputSummary: res.created ? 'Notified claimant of review outcome' : 'Alert already sent'
        };
      }
    });

    return { verification: updated, recovery };
  }

  async scheduleRecoveryHandover(params: {
    user: AuthenticatedUser;
    recovery: RecoveryRecord;
    meetingLocation: string;
    meetingTime: string;
    handoverNotes?: string;
  }): Promise<RecoveryRecord> {
    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;

    const updated = await this.runTrackedStep({
      correlationId,
      agentName: 'RecoveryAgent',
      action: 'SCHEDULE_HANDOVER',
      inputSummary: `Recovery ${params.recovery.id} at "${params.meetingLocation}"`,
      actorUserId: params.user.uid,
      isDemo: params.recovery.isDemo,
      fn: async () => {
        const res = await this.recoveryAgent.scheduleHandover({
          recovery: params.recovery,
          meetingLocation: params.meetingLocation,
          meetingTime: params.meetingTime,
          handoverNotes: params.handoverNotes
        });
        return {
          result: res,
          outputSummary: `Scheduled handover at "${res.meetingLocation}" (${res.meetingTime})`
        };
      }
    });

    await this.runTrackedStep({
      correlationId,
      agentName: 'NotificationAgent',
      action: 'NOTIFY_HANDOVER_SCHEDULED',
      inputSummary: `Recovery ${updated.id}`,
      actorUserId: params.user.uid,
      isDemo: updated.isDemo,
      fn: async () => {
        const targetId =
          params.user.uid === updated.ownerUserId ? updated.finderUserId : updated.ownerUserId;
        const res = await this.notificationAgent.notify({
          userId: targetId,
          type: 'handover_scheduled',
          title: 'Handover Scheduled',
          message: `Pickup proposed at ${updated.meetingLocation} (${updated.meetingTime}).`,
          linkPath: '/recoveries',
          relatedId: `${updated.id}_sched`,
          isDemo: updated.isDemo
        });
        return {
          result: res,
          outputSummary: res.created ? 'Sent handover schedule notification' : 'Alert deduplicated'
        };
      }
    });

    return updated;
  }

  async confirmRecoveryHandover(params: {
    user: AuthenticatedUser;
    recovery: RecoveryRecord;
    roleOverride?: 'owner' | 'finder';
  }): Promise<{ recovery: RecoveryRecord; completed: boolean }> {
    const correlationId = `wf_${crypto.randomUUID().slice(0, 10)}`;

    const outcome = await this.runTrackedStep({
      correlationId,
      agentName: 'RecoveryAgent',
      action: 'CONFIRM_HUMAN_HANDOVER',
      inputSummary: `Recovery ${params.recovery.id} confirmation by ${params.user.uid}`,
      actorUserId: params.user.uid,
      isDemo: params.recovery.isDemo,
      fn: async () => {
        const res = await this.recoveryAgent.confirmHandover({
          recovery: params.recovery,
          actorUserId: params.user.uid,
          roleOverride: params.roleOverride
        });
        return {
          result: res,
          outputSummary: res.completed
            ? `Dual confirmation complete — item marked RECOVERED`
            : `Recorded confirmation (owner=${res.recovery.ownerConfirmed}, finder=${res.recovery.finderConfirmed}); awaiting second party`
        };
      }
    });

    await this.runTrackedStep({
      correlationId,
      agentName: 'NotificationAgent',
      action: outcome.completed ? 'NOTIFY_RECOVERY_COMPLETE' : 'NOTIFY_PARTIAL_CONFIRMATION',
      inputSummary: `Recovery ${outcome.recovery.id}`,
      actorUserId: params.user.uid,
      isDemo: outcome.recovery.isDemo,
      fn: async () => {
        const type = outcome.completed ? 'item_recovered' : 'handover_confirmed';
        const title = outcome.completed ? 'Item Successfully Recovered' : 'Handover Confirmation Recorded';
        const message = outcome.completed
          ? 'Both owner and finder confirmed handover. Case closed.'
          : 'One party confirmed handover. Waiting for the second party to confirm.';
        const suffix = outcome.completed ? 'done' : `partial_${outcome.recovery.ownerConfirmed}_${outcome.recovery.finderConfirmed}`;

        const r1 = await this.notificationAgent.notify({
          userId: outcome.recovery.ownerUserId,
          type,
          title,
          message,
          linkPath: '/recoveries',
          relatedId: `${outcome.recovery.id}_${suffix}`,
          isDemo: outcome.recovery.isDemo
        });
        const r2 = await this.notificationAgent.notify({
          userId: outcome.recovery.finderUserId,
          type,
          title,
          message,
          linkPath: '/recoveries',
          relatedId: `${outcome.recovery.id}_${suffix}`,
          isDemo: outcome.recovery.isDemo
        });
        const created = Number(r1.created) + Number(r2.created);
        return {
          result: created,
          outputSummary: `Dispatched ${created} recovery status notification(s)`
        };
      }
    });

    return outcome;
  }

  async getAgentStatusSummaries(isDemo: boolean): Promise<AgentStatusSummary[]> {
    const events = await this.repo.listWorkflowEvents({ isDemo, limit: 250 });
    const agents: AgentName[] = [
      'IntakeAgent',
      'MatchingAgent',
      'VerificationAgent',
      'NotificationAgent',
      'RecoveryAgent'
    ];

    return agents.map((agentName) => {
      const agentEvents = events.filter((e) => e.agentName === agentName);
      const latest = agentEvents[0];
      const successCount = agentEvents.filter((e) => e.status === 'success').length;
      const degradedCount = agentEvents.filter((e) => e.status === 'degraded').length;
      const failureCount = agentEvents.filter((e) => e.status === 'failed').length;

      let currentState: AgentStatusSummary['currentState'] = 'idle';
      if (latest) {
        if (latest.status === 'running') currentState = 'running';
        else if (latest.status === 'failed') currentState = 'failed';
        else if (latest.status === 'degraded') currentState = 'degraded';
        else currentState = 'completed';
      }

      return {
        agentName,
        role: AGENT_ROLES[agentName],
        currentState,
        totalRuns: agentEvents.length,
        successCount,
        degradedCount,
        failureCount,
        lastDurationMs: latest ? latest.durationMs : null,
        lastRunAt: latest ? latest.createdAt : null,
        lastSummary: latest ? latest.outputSummary : null
      };
    });
  }
}

