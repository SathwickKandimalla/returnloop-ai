import {
  ADJACENT_ZONES,
  CAMPUS_ZONE_LABELS,
  checkCategoryCompatibility
} from '../config/matchingConfig.js';
import type { DataRepository } from '../services/interfaces.js';
import type {
  ItemRecord,
  MatchRecord,
  MatchScoreBreakdown,
  MatchWeights
} from '../types/domain.js';

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'near',
  'around',
  'inside',
  'outside',
  'lost',
  'found',
  'item',
  'left',
  'maybe',
  'looks',
  'like',
  'very',
  'some',
  'into'
]);

export function tokenizeNormalized(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2 && !STOPWORDS.has(w))
    )
  );
}

function jaccardAndOverlap(a: string[], b: string[]): { score: number; shared: string[] } {
  const setA = new Set(a.map((x) => x.toLowerCase().trim()).filter(Boolean));
  const setB = new Set(b.map((x) => x.toLowerCase().trim()).filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return { score: 0, shared: [] };

  const shared: string[] = [];
  for (const item of setA) {
    if (setB.has(item)) shared.push(item);
  }
  const unionSize = new Set([...setA, ...setB]).size;
  const jaccard = unionSize > 0 ? shared.length / unionSize : 0;
  const containment = shared.length / Math.min(setA.size, setB.size);
  const blended = 0.45 * jaccard + 0.55 * containment;
  return { score: Math.round(blended * 100), shared };
}

export function scoreVisualCompatibility(
  lost: ItemRecord,
  found: ItemRecord,
  categoryPenaltyFactor: number
): { score: number; matchingTraits: string[]; mismatches: string[] } {
  const matchingTraits: string[] = [];
  const mismatches: string[] = [];

  const lostColors = lost.attributes.primaryColors.filter((c) => c !== 'unspecified');
  const foundColors = found.attributes.primaryColors.filter((c) => c !== 'unspecified');
  const colorOverlap = jaccardAndOverlap(lostColors, foundColors);

  let colorPoints = 50;
  if (lostColors.length > 0 && foundColors.length > 0) {
    if (colorOverlap.shared.length > 0) {
      colorPoints = Math.max(70, colorOverlap.score);
      matchingTraits.push(`Matching color(s): ${colorOverlap.shared.join(', ')}`);
    } else {
      colorPoints = 15;
      mismatches.push(
        `Color mismatch: "${lostColors.join('/')}" vs "${foundColors.join('/')}"`
      );
    }
  }

  const lostBrand = lost.attributes.brandOrText.toLowerCase().trim();
  const foundBrand = found.attributes.brandOrText.toLowerCase().trim();
  let brandPoints = 55;
  const unknownBrand = (b: string) => !b || b.includes('unknown') || b.includes('unbranded');

  if (!unknownBrand(lostBrand) && !unknownBrand(foundBrand)) {
    if (lostBrand === foundBrand || lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand)) {
      brandPoints = 100;
      matchingTraits.push(`Matching brand/label: ${found.attributes.brandOrText}`);
    } else {
      brandPoints = 10;
      mismatches.push(
        `Brand mismatch: "${lost.attributes.brandOrText}" vs "${found.attributes.brandOrText}"`
      );
    }
  }

  const lostMaterial = lost.attributes.material.toLowerCase();
  const foundMaterial = found.attributes.material.toLowerCase();
  let materialPoints = 55;
  if (!lostMaterial.includes('unspecified') && !foundMaterial.includes('unspecified')) {
    if (lostMaterial === foundMaterial || lostMaterial.includes(foundMaterial) || foundMaterial.includes(lostMaterial)) {
      materialPoints = 95;
      matchingTraits.push(`Material match: ${found.attributes.material}`);
    } else {
      materialPoints = 25;
      mismatches.push(`Material differs: "${lost.attributes.material}" vs "${found.attributes.material}"`);
    }
  }

  const tagTokensA = [
    ...lost.attributes.tags,
    ...tokenizeNormalized(lost.attributes.subCategory),
    ...tokenizeNormalized(lost.attributes.distinctiveMarks.join(' '))
  ];
  const tagTokensB = [
    ...found.attributes.tags,
    ...tokenizeNormalized(found.attributes.subCategory),
    ...tokenizeNormalized(found.attributes.distinctiveMarks.join(' '))
  ];
  const tagOverlap = jaccardAndOverlap(tagTokensA, tagTokensB);
  if (tagOverlap.shared.length > 0) {
    matchingTraits.push(`Shared visual cues: ${tagOverlap.shared.slice(0, 4).join(', ')}`);
  }

  const rawVisual =
    colorPoints * 0.35 + brandPoints * 0.3 + materialPoints * 0.15 + tagOverlap.score * 0.2;
  const score = Math.max(0, Math.min(100, Math.round(rawVisual * categoryPenaltyFactor)));

  return { score, matchingTraits, mismatches };
}

export function scoreDescriptionCompatibility(
  lost: ItemRecord,
  found: ItemRecord
): { score: number; sharedTerms: string[] } {
  const tokensA = tokenizeNormalized(`${lost.title} ${lost.description}`);
  const tokensB = tokenizeNormalized(`${found.title} ${found.description}`);
  const overlap = jaccardAndOverlap(tokensA, tokensB);
  return { score: overlap.score, sharedTerms: overlap.shared };
}

export function scoreTimeCompatibility(
  lostAtIso: string,
  foundAtIso: string
): {
  compatible: boolean;
  score: number;
  note: string;
  mismatch?: string;
  rejectionReason?: string;
} {
  const lostMs = new Date(lostAtIso).getTime();
  const foundMs = new Date(foundAtIso).getTime();
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) {
    return { compatible: true, score: 50, note: 'Incomplete timestamp metadata' };
  }

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);

  // Found BEFORE lost beyond 12 hours is chronologically impossible
  if (diffHours < -12) {
    const hoursEarlier = Math.round(Math.abs(diffHours));
    return {
      compatible: false,
      score: 0,
      note: `Found ${hoursEarlier}h before reported loss`,
      mismatch: `Chronological conflict: found ${hoursEarlier} hours before reported loss`,
      rejectionReason: `Timeline conflict: item was reported found ${hoursEarlier} hours before the owner reported losing it.`
    };
  }

  // Small clock/estimation tolerance (-12h to -2h) heavily penalized
  if (diffHours < -2) {
    const hoursEarlier = Math.round(Math.abs(diffHours));
    return {
      compatible: true,
      score: 18,
      note: `Found ${hoursEarlier}h earlier (clock-estimation margin)`,
      mismatch: `Found timestamp precedes lost timestamp by ~${hoursEarlier}h`
    };
  }

  // Within [-2h, +2h] -> immediate discovery
  if (diffHours <= 2) {
    return { compatible: true, score: 98, note: 'Found within 2 hours of loss window' };
  }
  if (diffHours <= 12) {
    return { compatible: true, score: 90, note: `Found ${Math.round(diffHours)}h after loss` };
  }
  if (diffHours <= 24) {
    return { compatible: true, score: 82, note: `Found ${Math.round(diffHours)}h after loss` };
  }
  if (diffHours <= 72) {
    const days = (diffHours / 24).toFixed(1);
    return { compatible: true, score: 68, note: `Found ~${days} days after loss` };
  }
  if (diffHours <= 168) {
    const days = Math.round(diffHours / 24);
    return { compatible: true, score: 48, note: `Found ${days} days after loss` };
  }

  const days = Math.round(diffHours / 24);
  return {
    compatible: true,
    score: 25,
    note: `Found ${days} days after loss`,
    mismatch: `Long time gap (${days} days between loss and discovery)`
  };
}

export function scoreLocationCompatibility(
  lost: ItemRecord,
  found: ItemRecord
): { score: number; trait?: string; mismatch?: string } {
  const spotA = lost.location.buildingOrSpot.toLowerCase().trim();
  const spotB = found.location.buildingOrSpot.toLowerCase().trim();
  const zoneA = lost.location.campusZone;
  const zoneB = found.location.campusZone;

  const spotTokens = jaccardAndOverlap(tokenizeNormalized(spotA), tokenizeNormalized(spotB));

  if (zoneA === zoneB && (spotA === spotB || spotTokens.score >= 65)) {
    return {
      score: 100,
      trait: `Exact zone & spot match: ${CAMPUS_ZONE_LABELS[zoneA]} (${found.location.buildingOrSpot})`
    };
  }

  if (zoneA === zoneB) {
    return {
      score: 78,
      trait: `Same campus zone: ${CAMPUS_ZONE_LABELS[zoneA]}`
    };
  }

  if (ADJACENT_ZONES[zoneA]?.includes(zoneB)) {
    return {
      score: 48,
      trait: `Adjacent campus zones (${CAMPUS_ZONE_LABELS[zoneA]} ↔ ${CAMPUS_ZONE_LABELS[zoneB]})`
    };
  }

  return {
    score: 16,
    mismatch: `Different campus zones: ${CAMPUS_ZONE_LABELS[zoneA]} vs ${CAMPUS_ZONE_LABELS[zoneB]}`
  };
}

export function evaluateMatchPair(
  lost: ItemRecord,
  found: ItemRecord,
  weights: MatchWeights
): Omit<MatchRecord, 'id' | 'createdAt' | 'updatedAt'> {
  const categoryCheck = checkCategoryCompatibility(lost.category, found.category);

  if (!categoryCheck.compatible) {
    const zeroBreakdown: MatchScoreBreakdown = {
      visual: 0,
      description: 0,
      time: 0,
      location: 0,
      weights,
      weightedTotal: 0,
      isProbability: false,
      scoreLabel: 'Compatibility Score (0-100, not a probability of ownership)'
    };
    return {
      lostItemId: lost.id,
      foundItemId: found.id,
      lostUserId: lost.ownerUserId,
      foundUserId: found.ownerUserId,
      status: 'rejected',
      compatibilityScore: 0,
      breakdown: zeroBreakdown,
      matchingTraits: [],
      mismatches: [categoryCheck.reason ?? 'Incompatible categories'],
      rejectionReason: categoryCheck.reason,
      explanation: `Rejected automatically: ${categoryCheck.reason}.`,
      isDemo: lost.isDemo || found.isDemo
    };
  }

  const timeResult = scoreTimeCompatibility(lost.occurredAt, found.occurredAt);
  const visualResult = scoreVisualCompatibility(lost, found, categoryCheck.penaltyFactor);
  const descResult = scoreDescriptionCompatibility(lost, found);
  const locResult = scoreLocationCompatibility(lost, found);

  const matchingTraits = [...visualResult.matchingTraits];
  const mismatches = [...visualResult.mismatches];

  if (categoryCheck.reason) {
    mismatches.push(categoryCheck.reason);
  }
  if (descResult.sharedTerms.length > 0) {
    matchingTraits.push(`Description terms: ${descResult.sharedTerms.slice(0, 5).join(', ')}`);
  } else {
    mismatches.push('Minimal overlap in written item descriptions');
  }

  if (timeResult.mismatch) {
    mismatches.push(timeResult.mismatch);
  } else {
    matchingTraits.push(timeResult.note);
  }

  if (locResult.trait) matchingTraits.push(locResult.trait);
  if (locResult.mismatch) mismatches.push(locResult.mismatch);

  const weightedTotal = Math.round(
    visualResult.score * weights.visual +
      descResult.score * weights.description +
      timeResult.score * weights.time +
      locResult.score * weights.location
  );

  const breakdown: MatchScoreBreakdown = {
    visual: visualResult.score,
    description: descResult.score,
    time: timeResult.score,
    location: locResult.score,
    weights,
    weightedTotal,
    isProbability: false,
    scoreLabel: 'Compatibility Score (0-100, not a probability of ownership)'
  };

  if (!timeResult.compatible) {
    return {
      lostItemId: lost.id,
      foundItemId: found.id,
      lostUserId: lost.ownerUserId,
      foundUserId: found.ownerUserId,
      status: 'rejected',
      compatibilityScore: 0,
      breakdown: { ...breakdown, weightedTotal: 0 },
      matchingTraits,
      mismatches,
      rejectionReason: timeResult.rejectionReason,
      explanation: `Rejected: ${timeResult.rejectionReason}`,
      isDemo: lost.isDemo || found.isDemo
    };
  }

  const topReasons = matchingTraits.slice(0, 2).join('; ');
  const topCaveat = mismatches.length > 0 ? ` Caveats: ${mismatches[0]}.` : '';
  const explanation = `Compatibility score ${weightedTotal}/100 (Visual ${visualResult.score}%, Description ${descResult.score}%, Time ${timeResult.score}%, Location ${locResult.score}%).${topReasons ? ` Key alignment: ${topReasons}.` : ''}${topCaveat}`;

  return {
    lostItemId: lost.id,
    foundItemId: found.id,
    lostUserId: lost.ownerUserId,
    foundUserId: found.ownerUserId,
    status: 'candidate',
    compatibilityScore: weightedTotal,
    breakdown,
    matchingTraits,
    mismatches,
    explanation,
    isDemo: lost.isDemo || found.isDemo
  };
}

export class MatchingAgent {
  constructor(private repo: DataRepository, private weights: MatchWeights) {}

  async findMatchesForItem(item: ItemRecord): Promise<{
    candidates: MatchRecord[];
    rejected: MatchRecord[];
  }> {
    const oppositeType = item.type === 'lost' ? 'found' : 'lost';
    const oppositeItems = await this.repo.listItems({
      isDemo: item.isDemo,
      type: oppositeType
    });

    const now = new Date().toISOString();
    const candidates: MatchRecord[] = [];
    const rejected: MatchRecord[] = [];

    for (const other of oppositeItems) {
      if (other.status === 'recovered' || other.status === 'archived') continue;
      // Avoid matching a user's own lost report with their own found report in production,
      // except in demo showcase where distinct demo personas may share demo scope.
      if (!item.isDemo && other.ownerUserId === item.ownerUserId) continue;

      const lost = item.type === 'lost' ? item : other;
      const found = item.type === 'found' ? item : other;

      const deterministicId = `match_${lost.id}_${found.id}`;
      const existing = await this.repo.getMatchById(deterministicId);
      if (existing && (existing.status === 'verified' || existing.status === 'closed')) {
        candidates.push(existing);
        continue;
      }

      const evaluated = evaluateMatchPair(lost, found, this.weights);
      const record: MatchRecord = {
        ...evaluated,
        id: deterministicId,
        status: existing?.status === 'verification_started' ? 'verification_started' : evaluated.status,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now
      };

      await this.repo.saveMatch(record);

      if (record.status === 'rejected') {
        rejected.push(record);
      } else {
        candidates.push(record);
      }
    }

    candidates.sort((a, b) => b.compatibilityScore - a.compatibilityScore);
    return { candidates, rejected };
  }
}

