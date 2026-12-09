import type { CampusZone, ItemCategory } from '../types/domain.js';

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

/**
 * Category compatibility matrix.
 * 'exact' = full compatibility
 * 'related' = plausible crossover (e.g., leather wallet classified under accessories vs keys_cards), penalized
 * Anything absent is strictly incompatible and rejected by MatchingAgent.
 */
export const RELATED_CATEGORIES: Partial<Record<ItemCategory, ItemCategory[]>> = {
  accessories: ['keys_cards', 'bags', 'electronics'],
  keys_cards: ['accessories', 'bags'],
  bags: ['accessories', 'keys_cards'],
  electronics: ['accessories']
};

/**
 * Campus zone adjacency graph for non-GPS spatial compatibility scoring.
 */
export const ADJACENT_ZONES: Record<CampusZone, CampusZone[]> = {
  north_library: ['science_quad', 'student_union', 'engineering_hall'],
  student_union: ['north_library', 'transit_plaza', 'residence_south', 'science_quad'],
  science_quad: ['north_library', 'engineering_hall', 'student_union'],
  engineering_hall: ['science_quad', 'north_library', 'transit_plaza'],
  athletics_center: ['residence_south', 'transit_plaza'],
  transit_plaza: ['student_union', 'engineering_hall', 'athletics_center'],
  residence_south: ['student_union', 'athletics_center'],
  other: []
};

export function checkCategoryCompatibility(
  a: ItemCategory,
  b: ItemCategory
): { compatible: boolean; relation: 'exact' | 'related' | 'incompatible'; penaltyFactor: number; reason?: string } {
  if (a === b) {
    return { compatible: true, relation: 'exact', penaltyFactor: 1.0 };
  }
  if (a === 'other' || b === 'other') {
    return {
      compatible: true,
      relation: 'related',
      penaltyFactor: 0.75,
      reason: `Broad category match (${CATEGORY_LABELS[a]} vs ${CATEGORY_LABELS[b]})`
    };
  }
  const related = RELATED_CATEGORIES[a] ?? [];
  if (related.includes(b)) {
    return {
      compatible: true,
      relation: 'related',
      penaltyFactor: 0.7,
      reason: `Adjacent category crossover (${CATEGORY_LABELS[a]} vs ${CATEGORY_LABELS[b]})`
    };
  }
  return {
    compatible: false,
    relation: 'incompatible',
    penaltyFactor: 0,
    reason: `Incompatible item categories: "${CATEGORY_LABELS[a]}" cannot match "${CATEGORY_LABELS[b]}"`
  };
}

