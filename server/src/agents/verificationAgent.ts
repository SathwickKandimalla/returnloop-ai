import crypto from 'node:crypto';
import type { DataRepository, GeminiService } from '../services/interfaces.js';
import type {
  ItemRecord,
  MatchRecord,
  VerificationQuestionView,
  VerificationRecord
} from '../types/domain.js';

function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function scoreDeterministicAnswer(
  expectedAnswer: string,
  acceptableKeywords: string[],
  claimantAnswer: string
): number {
  const normExpected = normalizeAnswer(expectedAnswer);
  const normClaimant = normalizeAnswer(claimantAnswer);
  if (!normExpected || !normClaimant) return 0;

  if (normExpected === normClaimant) return 100;
  if (normClaimant.includes(normExpected) || normExpected.includes(normClaimant)) {
    return 88;
  }

  const keywords = acceptableKeywords.length > 0 ? acceptableKeywords : normExpected.split(' ');
  const claimantTokens = new Set(normClaimant.split(' '));
  let hits = 0;
  for (const kw of keywords) {
    if (claimantTokens.has(kw.toLowerCase())) hits++;
  }

  const ratio = keywords.length > 0 ? hits / keywords.length : 0;
  return Math.round(ratio * 100);
}

export class VerificationAgent {
  constructor(private repo: DataRepository, private gemini: GeminiService) {}

  async initiateChallenge(params: {
    match: MatchRecord;
    foundItem: ItemRecord;
    lostItem: ItemRecord;
    claimantUserId: string;
  }): Promise<VerificationRecord> {
    // Prefer secret stored on found item (custodian knows ground truth), fallback to lost item secret
    const foundSecret = await this.repo.getVerificationSecret(params.foundItem.id);
    const lostSecret = await this.repo.getVerificationSecret(params.lostItem.id);
    const secretSource = foundSecret ?? lostSecret;

    const now = new Date().toISOString();
    let questions: VerificationQuestionView[] = [];

    if (secretSource && secretSource.prompts.length > 0) {
      questions = secretSource.prompts.map((p) => ({
        id: p.id,
        question: p.question
      }));
    } else {
      const qText = await this.gemini.generateVerificationQuestion({
        title: params.foundItem.title,
        category: params.foundItem.category,
        distinctiveMarks: params.foundItem.attributes.distinctiveMarks,
        brandOrText: params.foundItem.attributes.brandOrText
      });
      questions = [{ id: 'q_custom_1', question: qText }];
    }

    const verification: VerificationRecord = {
      id: `ver_${crypto.randomUUID().slice(0, 12)}`,
      matchId: params.match.id,
      itemId: params.foundItem.id,
      claimantUserId: params.claimantUserId,
      custodianUserId: params.foundItem.ownerUserId,
      status: 'pending',
      questions,
      deterministicScore: 0,
      isDemo: params.match.isDemo,
      createdAt: now,
      updatedAt: now
    };

    await this.repo.saveVerification(verification);
    await this.repo.saveMatch({
      ...params.match,
      status: 'verification_started',
      updatedAt: now
    });

    return verification;
  }

  async evaluateSubmission(params: {
    verification: VerificationRecord;
    answers: Record<string, string>;
  }): Promise<{
    verification: VerificationRecord;
    usedGeminiAdvisory: boolean;
  }> {
    const match = await this.repo.getMatchById(params.verification.matchId);
    const foundSecret = await this.repo.getVerificationSecret(params.verification.itemId);
    const lostSecret = match ? await this.repo.getVerificationSecret(match.lostItemId) : null;
    const secret = foundSecret ?? lostSecret;

    const now = new Date().toISOString();
    let usedGeminiAdvisory = false;

    // If no pre-recorded ground truth exists, require custodian human review safely
    if (!secret || secret.prompts.length === 0) {
      const updated: VerificationRecord = {
        ...params.verification,
        status: 'needs_human_review',
        deterministicScore: 50,
        geminiAdvisoryNote:
          'No pre-recorded automated answer key on file; custodian human review required.',
        updatedAt: now
      };
      await this.repo.saveVerification(updated);
      return { verification: updated, usedGeminiAdvisory: false };
    }

    const perQuestionScores: number[] = [];
    let borderlinePrompt: { question: string; expectedAnswer: string; claimantAnswer: string } | null =
      null;

    for (const prompt of secret.prompts) {
      const provided = params.answers[prompt.id] ?? Object.values(params.answers)[0] ?? '';
      const score = scoreDeterministicAnswer(
        prompt.expectedAnswer,
        prompt.acceptableKeywords,
        provided
      );
      perQuestionScores.push(score);
      if (score >= 35 && score < 75 && !borderlinePrompt) {
        borderlinePrompt = {
          question: prompt.question,
          expectedAnswer: prompt.expectedAnswer,
          claimantAnswer: provided
        };
      }
    }

    const avgScore =
      perQuestionScores.length > 0
        ? Math.round(perQuestionScores.reduce((a, b) => a + b, 0) / perQuestionScores.length)
        : 0;

    let status: VerificationRecord['status'];
    let geminiAdvisoryNote: string | undefined;

    if (avgScore >= 75) {
      status = 'verified';
    } else if (avgScore < 35) {
      status = 'failed';
    } else {
      // Uncertain / paraphrased answer: Gemini provides non-authoritative advisory signal,
      // and status MUST go to needs_human_review (never auto-approved by AI alone).
      status = 'needs_human_review';
      if (borderlinePrompt) {
        const advisory = await this.gemini.evaluateBorderlineAnswer(borderlinePrompt);
        usedGeminiAdvisory = advisory.usedGemini;
        geminiAdvisoryNote = `Advisory similarity ${advisory.semanticMatchScore}/100: ${advisory.advisoryRationale} (Human custodian confirmation required.)`;
      } else {
        geminiAdvisoryNote = 'Borderline deterministic match; custodian human review required.';
      }
    }

    const updated: VerificationRecord = {
      ...params.verification,
      status,
      deterministicScore: avgScore,
      geminiAdvisoryNote,
      updatedAt: now
    };
    await this.repo.saveVerification(updated);

    if (match && status === 'verified') {
      await this.repo.saveMatch({
        ...match,
        status: 'verified',
        updatedAt: now
      });
    }

    return { verification: updated, usedGeminiAdvisory };
  }

  async reviewByHuman(params: {
    verification: VerificationRecord;
    reviewerUserId: string;
    approved: boolean;
    note?: string;
  }): Promise<VerificationRecord> {
    const now = new Date().toISOString();
    const updated: VerificationRecord = {
      ...params.verification,
      status: params.approved ? 'verified' : 'failed',
      reviewedByUserId: params.reviewerUserId,
      reviewerNote: params.note?.trim() || (params.approved ? 'Approved by custodian' : 'Rejected by custodian'),
      updatedAt: now
    };
    await this.repo.saveVerification(updated);

    if (params.approved) {
      const match = await this.repo.getMatchById(params.verification.matchId);
      if (match) {
        await this.repo.saveMatch({
          ...match,
          status: 'verified',
          updatedAt: now
        });
      }
    }

    return updated;
  }
}

