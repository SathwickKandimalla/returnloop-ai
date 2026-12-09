import { describe, expect, it } from 'vitest';
import { IntakeAgent } from '../agents/intakeAgent.js';
import {
  evaluateMatchPair,
  scoreLocationCompatibility,
  scoreTimeCompatibility
} from '../agents/matchingAgent.js';
import { NotificationAgent } from '../agents/notificationAgent.js';
import { RecoveryAgent } from '../agents/recoveryAgent.js';
import { scoreDeterministicAnswer, VerificationAgent } from '../agents/verificationAgent.js';
import { validateWeights } from '../config/env.js';
import { InMemoryDataRepository, InMemoryObjectStorage } from '../services/inMemoryRepository.js';
import type { GeminiService } from '../services/interfaces.js';
import type { ItemRecord, MatchWeights } from '../types/domain.js';

const DEFAULT_WEIGHTS: MatchWeights = {
  visual: 0.35,
  description: 0.30,
  time: 0.15,
  location: 0.20
};

function makeItem(overrides: Partial<ItemRecord>): ItemRecord {
  const now = new Date().toISOString();
  return {
    id: overrides.id ?? 'item_1',
    ownerUserId: overrides.ownerUserId ?? 'user_1',
    ownerDisplayName: overrides.ownerDisplayName ?? 'User One',
    type: overrides.type ?? 'lost',
    title: overrides.title ?? 'Midnight Blue Sony Headphones',
    description: overrides.description ?? 'Noise canceling wireless headphones in dark gray case',
    category: overrides.category ?? 'electronics',
    occurredAt: overrides.occurredAt ?? now,
    location: overrides.location ?? {
      campusZone: 'north_library',
      buildingOrSpot: 'North Library 3rd Floor'
    },
    attributes: overrides.attributes ?? {
      category: overrides.category ?? 'electronics',
      subCategory: 'Wireless Headphones',
      primaryColors: ['midnight blue'],
      brandOrText: 'Sony',
      material: 'Matte Plastic',
      condition: 'Good',
      distinctiveMarks: ['Yosemite sticker inside lid'],
      tags: ['sony', 'headphones', 'blue', 'case'],
      confidence: 0.92,
      analysisSource: 'gemini',
      analyzedAt: now
    },
    status: overrides.status ?? 'open',
    isDemo: overrides.isDemo ?? false,
    createdAt: now,
    updatedAt: now
  };
}

describe('Matching Engine & Weights', () => {
  it('validates that matching weights sum to 1.0', () => {
    expect(() => validateWeights(DEFAULT_WEIGHTS)).not.toThrow();
    expect(() =>
      validateWeights({ visual: 0.5, description: 0.3, time: 0.2, location: 0.2 })
    ).toThrow(/sum to 1\.0/);
  });

  it('rejects incompatible categories with explicit reason', () => {
    const lost = makeItem({ id: 'lost_1', type: 'lost', category: 'electronics' });
    const found = makeItem({
      id: 'found_1',
      type: 'found',
      ownerUserId: 'user_2',
      category: 'drinkware',
      title: 'Black Metal Bottle'
    });
    const result = evaluateMatchPair(lost, found, DEFAULT_WEIGHTS);
    expect(result.status).toBe('rejected');
    expect(result.compatibilityScore).toBe(0);
    expect(result.breakdown.isProbability).toBe(false);
    expect(result.rejectionReason).toMatch(/Incompatible item categories/i);
  });

  it('rejects chronologically impossible matches where found precedes lost by >12 hours', () => {
    const now = Date.now();
    const lost = makeItem({
      id: 'lost_t',
      type: 'lost',
      occurredAt: new Date(now).toISOString()
    });
    const found = makeItem({
      id: 'found_t',
      type: 'found',
      ownerUserId: 'user_2',
      occurredAt: new Date(now - 24 * 3600 * 1000).toISOString()
    });
    const timeCheck = scoreTimeCompatibility(lost.occurredAt, found.occurredAt);
    expect(timeCheck.compatible).toBe(false);

    const pair = evaluateMatchPair(lost, found, DEFAULT_WEIGHTS);
    expect(pair.status).toBe('rejected');
    expect(pair.rejectionReason).toMatch(/before the owner reported losing it/i);
  });

  it('scores campus zones hierarchically without GPS', () => {
    const a = makeItem({
      location: { campusZone: 'student_union', buildingOrSpot: 'West Atrium' }
    });
    const bSameSpot = makeItem({
      location: { campusZone: 'student_union', buildingOrSpot: 'West Atrium' }
    });
    const bSameZone = makeItem({
      location: { campusZone: 'student_union', buildingOrSpot: 'East Cafe' }
    });
    const bAdjacent = makeItem({
      location: { campusZone: 'science_quad', buildingOrSpot: 'Lab Hall' }
    });
    const bFar = makeItem({
      location: { campusZone: 'athletics_center', buildingOrSpot: 'Gym Desk' }
    });

    expect(scoreLocationCompatibility(a, bSameSpot).score).toBe(100);
    expect(scoreLocationCompatibility(a, bSameZone).score).toBe(78);
    expect(scoreLocationCompatibility(a, bAdjacent).score).toBe(48);
    expect(scoreLocationCompatibility(a, bFar).score).toBe(16);
  });

  it('computes weighted 4-factor compatibility score and marks isProbability=false', () => {
    const now = Date.now();
    const lost = makeItem({
      id: 'lost_ok',
      type: 'lost',
      occurredAt: new Date(now - 5 * 3600 * 1000).toISOString()
    });
    const found = makeItem({
      id: 'found_ok',
      type: 'found',
      ownerUserId: 'user_2',
      occurredAt: new Date(now - 2 * 3600 * 1000).toISOString()
    });
    const res = evaluateMatchPair(lost, found, DEFAULT_WEIGHTS);
    expect(res.status).toBe('candidate');
    expect(res.compatibilityScore).toBeGreaterThanOrEqual(80);
    expect(res.breakdown.isProbability).toBe(false);
    expect(res.matchingTraits.length).toBeGreaterThan(0);
  });
});

describe('Verification Safety, Caching, Deduplication & Dual Recovery', () => {
  it('uses deterministic verification gate and escalates borderline answers to human review even if Gemini scores high', async () => {
    const repo = new InMemoryDataRepository();
    let geminiCalled = false;
    const mockGemini: GeminiService = {
      isLive: true,
      async extractAttributes() {
        throw new Error('not used');
      },
      async generateVerificationQuestion() {
        return 'What is inside the lid?';
      },
      async evaluateBorderlineAnswer() {
        geminiCalled = true;
        return {
          usedGemini: true,
          semanticMatchScore: 95,
          advisoryRationale: 'Very similar phrasing'
        };
      }
    };

    const lost = makeItem({ id: 'l1', type: 'lost', ownerUserId: 'owner_1' });
    const found = makeItem({ id: 'f1', type: 'found', ownerUserId: 'finder_1' });
    await repo.saveItem(lost);
    await repo.saveItem(found);
    await repo.saveVerificationSecret({
      itemId: found.id,
      ownerUserId: found.ownerUserId,
      isDemo: false,
      prompts: [
        {
          id: 'q1',
          question: 'What sticker is inside the lid?',
          expectedAnswer: 'Yellow Yosemite mountain sticker',
          acceptableKeywords: ['yellow', 'yosemite', 'mountain', 'sticker']
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });

    const match = {
      ...evaluateMatchPair(lost, found, DEFAULT_WEIGHTS),
      id: 'm1',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await repo.saveMatch(match);

    const agent = new VerificationAgent(repo, mockGemini);
    const challenge = await agent.initiateChallenge({
      match,
      lostItem: lost,
      foundItem: found,
      claimantUserId: 'owner_1'
    });

    // 2 of 4 keywords => 50% (borderline 35..74) => MUST require human review, NEVER auto-approve
    const borderline = await agent.evaluateSubmission({
      verification: challenge,
      answers: { q1: 'A yellow mountain decal' }
    });
    expect(geminiCalled).toBe(true);
    expect(borderline.verification.status).toBe('needs_human_review');
    expect(scoreDeterministicAnswer('Yellow Yosemite mountain sticker', ['yellow', 'yosemite', 'mountain', 'sticker'], 'Yellow Yosemite mountain sticker')).toBe(100);
  });

  it('caches Gemini image analysis by SHA-256 hash to prevent duplicate API calls', async () => {
    const repo = new InMemoryDataRepository();
    const storage = new InMemoryObjectStorage();
    let extractCalls = 0;
    const mockGemini: GeminiService = {
      isLive: true,
      async extractAttributes() {
        extractCalls++;
        return {
          category: 'electronics',
          subCategory: 'Headphones',
          primaryColors: ['blue'],
          brandOrText: 'Sony',
          material: 'Plastic',
          condition: 'Good',
          distinctiveMarks: ['Case'],
          tags: ['sony', 'blue'],
          confidence: 0.9,
          analysisSource: 'gemini'
        };
      },
      async generateVerificationQuestion() {
        return 'Describe the case interior.';
      },
      async evaluateBorderlineAnswer() {
        return { usedGemini: false, semanticMatchScore: 50, advisoryRationale: 'n/a' };
      }
    };

    const intake = new IntakeAgent(repo, storage, mockGemini, 'gemini-2.5-flash');
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const payload = {
      type: 'found' as const,
      title: 'Blue Sony Headphones',
      description: 'Found wireless headphones near main library desk.',
      category: 'electronics' as const,
      occurredAt: new Date().toISOString(),
      campusZone: 'north_library' as const,
      buildingOrSpot: '3rd Floor Desk',
      isDemo: false
    };

    const first = await intake.execute({
      user: { uid: 'u1', displayName: 'U1', isDemoSession: false },
      payload,
      validatedImage: { buffer: fakePng, mimeType: 'image/png', imageHash: 'abc123hash', sizeBytes: fakePng.length }
    });
    const second = await intake.execute({
      user: { uid: 'u2', displayName: 'U2', isDemoSession: false },
      payload,
      validatedImage: { buffer: fakePng, mimeType: 'image/png', imageHash: 'abc123hash', sizeBytes: fakePng.length }
    });

    expect(extractCalls).toBe(1);
    expect(first.usedGemini).toBe(true);
    expect(second.usedImageCache).toBe(true);
    expect(second.item.attributes.analysisSource).toBe('cached_gemini');
  });

  it('deduplicates notifications and enforces dual confirmation before recovery completion', async () => {
    const repo = new InMemoryDataRepository();
    const notifier = new NotificationAgent(repo);
    const r1 = await notifier.notify({
      userId: 'u1',
      type: 'match_found',
      title: 'Match',
      message: 'Found a match',
      linkPath: '/items/1',
      relatedId: 'm1',
      isDemo: false
    });
    const r2 = await notifier.notify({
      userId: 'u1',
      type: 'match_found',
      title: 'Match',
      message: 'Found a match',
      linkPath: '/items/1',
      relatedId: 'm1',
      isDemo: false
    });
    expect(r1.created).toBe(true);
    expect(r2.created).toBe(false);

    const lost = makeItem({ id: 'l_rec', type: 'lost', ownerUserId: 'owner_u' });
    const found = makeItem({ id: 'f_rec', type: 'found', ownerUserId: 'finder_u' });
    await repo.saveItem(lost);
    await repo.saveItem(found);
    const match = {
      ...evaluateMatchPair(lost, found, DEFAULT_WEIGHTS),
      id: 'm_rec',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await repo.saveMatch(match);

    const recoveryAgent = new RecoveryAgent(repo);
    const rec = await recoveryAgent.ensureRecoveryRecord(match);
    const step1 = await recoveryAgent.confirmHandover({ recovery: rec, actorUserId: 'owner_u' });
    expect(step1.completed).toBe(false);
    expect(step1.recovery.status).toBe('awaiting_confirmations');

    const step2 = await recoveryAgent.confirmHandover({
      recovery: step1.recovery,
      actorUserId: 'finder_u'
    });
    expect(step2.completed).toBe(true);
    expect(step2.recovery.status).toBe('recovered');
    expect((await repo.getItemById('l_rec'))?.status).toBe('recovered');
  });
});

