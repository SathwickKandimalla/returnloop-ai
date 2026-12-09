import type { MatchingAgent } from '../agents/matchingAgent.js';
import type { NotificationAgent } from '../agents/notificationAgent.js';
import type { DataRepository } from '../services/interfaces.js';
import type { ItemRecord, VerificationSecretRecord, WorkflowEventRecord } from '../types/domain.js';

function makeSvgThumbnail(bg: string, accent: string, label: string, sublabel: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
    <rect width="320" height="200" rx="16" fill="${bg}"/>
    <circle cx="265" cy="45" r="32" fill="${accent}" opacity="0.18"/>
    <rect x="24" y="28" width="96" height="24" rx="12" fill="${accent}" opacity="0.22"/>
    <text x="36" y="44" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${accent}">DEMO ITEM</text>
    <text x="24" y="112" font-family="system-ui, sans-serif" font-size="20" font-weight="700" fill="#0F172A">${label}</text>
    <text x="24" y="138" font-family="system-ui, sans-serif" font-size="13" fill="#475569">${sublabel}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEMO_USERS = {
  owner1: { uid: 'demo_owner_maya', displayName: 'Maya Chen (Demo Owner)' },
  finder1: { uid: 'demo_finder_liam', displayName: 'Liam Patel (Demo Finder)' },
  owner2: { uid: 'demo_owner_arjun', displayName: 'Arjun Nair (Demo Owner)' },
  finder2: { uid: 'demo_finder_sofia', displayName: 'Sofia Alvarez (Demo Finder)' }
};

export async function ensureDemoDataSeeded(params: {
  repo: DataRepository;
  matchingAgent: MatchingAgent;
  notificationAgent: NotificationAgent;
}): Promise<{ seeded: boolean; itemCount: number }> {
  const existing = await params.repo.listItems({ isDemo: true });
  if (existing.length > 0) {
    return { seeded: false, itemCount: existing.length };
  }

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const demoItems: ItemRecord[] = [
    // Scenario 1: High-Confidence Match (Headphones)
    {
      id: 'demo_item_lost_headphones',
      ownerUserId: DEMO_USERS.owner1.uid,
      ownerDisplayName: DEMO_USERS.owner1.displayName,
      type: 'lost',
      title: 'Midnight Blue Sony WH-1000XM5 Headphones',
      description:
        'Left my midnight blue Sony WH-1000XM5 wireless noise-canceling headphones inside a dark gray fabric hard case on the 3rd floor quiet study desk.',
      category: 'electronics',
      occurredAt: hoursAgo(8),
      location: {
        campusZone: 'north_library',
        buildingOrSpot: 'North Library 3rd Floor Quiet Study',
        locationNotes: 'Window row near power outlets'
      },
      demoThumbnailSvg: makeSvgThumbnail('#EFF6FF', '#2563EB', 'Sony WH-1000XM5', 'Midnight Blue · Hard Case'),
      attributes: {
        category: 'electronics',
        subCategory: 'Over-ear Wireless Headphones',
        primaryColors: ['midnight blue', 'dark gray'],
        brandOrText: 'Sony',
        material: 'Matte Plastic & Leatherette',
        condition: 'Lightly Used',
        distinctiveMarks: ['Zippered hard case', 'Small sticker inside lid'],
        tags: ['sony', 'headphones', 'wireless', 'blue', 'case'],
        confidence: 0.94,
        analysisSource: 'cached_gemini',
        analyzedAt: hoursAgo(7.9)
      },
      status: 'matched',
      isDemo: true,
      createdAt: hoursAgo(7.9),
      updatedAt: hoursAgo(7.9)
    },
    {
      id: 'demo_item_found_headphones',
      ownerUserId: DEMO_USERS.finder1.uid,
      ownerDisplayName: DEMO_USERS.finder1.displayName,
      type: 'found',
      title: 'Navy Sony Over-Ear Wireless Headphones in Case',
      description:
        'Found a dark navy/midnight blue Sony wireless headphone case left on Desk 14 in the North Library 3rd floor quiet study zone.',
      category: 'electronics',
      occurredAt: hoursAgo(4),
      location: {
        campusZone: 'north_library',
        buildingOrSpot: 'North Library 3rd Floor Quiet Study',
        locationNotes: 'Turned in at 3rd floor help desk'
      },
      demoThumbnailSvg: makeSvgThumbnail('#ECFDF5', '#059669', 'Sony Headphones', 'Found at North Library 3F'),
      attributes: {
        category: 'electronics',
        subCategory: 'Over-ear Wireless Headphones',
        primaryColors: ['midnight blue', 'navy'],
        brandOrText: 'Sony',
        material: 'Matte Plastic & Leatherette',
        condition: 'Good / Lightly Used',
        distinctiveMarks: ['Zippered hard case', 'Sticker inside pouch'],
        tags: ['sony', 'headphones', 'wireless', 'blue', 'case'],
        confidence: 0.92,
        analysisSource: 'cached_gemini',
        analyzedAt: hoursAgo(3.9)
      },
      status: 'matched',
      isDemo: true,
      createdAt: hoursAgo(3.9),
      updatedAt: hoursAgo(3.9)
    },

    // Scenario 2: Ambiguous / Borderline Match (Bottle across adjacent zones)
    {
      id: 'demo_item_lost_bottle',
      ownerUserId: DEMO_USERS.owner2.uid,
      ownerDisplayName: DEMO_USERS.owner2.displayName,
      type: 'lost',
      title: 'Matte Black 32oz Hydro Flask Bottle',
      description:
        'Matte black stainless steel Hydro Flask water bottle with national park stickers and a minor dent near the bottom rim.',
      category: 'drinkware',
      occurredAt: hoursAgo(38),
      location: {
        campusZone: 'student_union',
        buildingOrSpot: 'Student Union West Atrium',
        locationNotes: 'Near coffee kiosk seating'
      },
      demoThumbnailSvg: makeSvgThumbnail('#FFFBEB', '#D97706', 'Hydro Flask 32oz', 'Matte Black · Stickers'),
      attributes: {
        category: 'drinkware',
        subCategory: 'Insulated Water Bottle',
        primaryColors: ['black'],
        brandOrText: 'Hydro Flask',
        material: 'Stainless Steel',
        condition: 'Minor bottom dent',
        distinctiveMarks: ['National park stickers', 'Dent near base'],
        tags: ['hydro flask', 'bottle', 'black', 'steel', 'stickers'],
        confidence: 0.89,
        analysisSource: 'cached_gemini',
        analyzedAt: hoursAgo(36)
      },
      status: 'matched',
      isDemo: true,
      createdAt: hoursAgo(36),
      updatedAt: hoursAgo(36)
    },
    {
      id: 'demo_item_found_bottle',
      ownerUserId: DEMO_USERS.finder2.uid,
      ownerDisplayName: DEMO_USERS.finder2.displayName,
      type: 'found',
      title: 'Black Insulated Metal Water Bottle',
      description:
        'Found a black stainless steel water bottle with outdoor trail decals on a bench outside Science Quad.',
      category: 'drinkware',
      occurredAt: hoursAgo(18),
      location: {
        campusZone: 'science_quad',
        buildingOrSpot: 'Science Quad Courtyard Bench',
        locationNotes: 'Adjacent to Student Union walkway'
      },
      demoThumbnailSvg: makeSvgThumbnail('#F1F5F9', '#475569', 'Black Metal Bottle', 'Science Quad Bench'),
      attributes: {
        category: 'drinkware',
        subCategory: 'Insulated Water Bottle',
        primaryColors: ['black'],
        brandOrText: 'Unbranded / Worn Logo',
        material: 'Stainless Steel',
        condition: 'Used with small scuff',
        distinctiveMarks: ['Outdoor decals', 'Bottom scuff'],
        tags: ['bottle', 'black', 'steel', 'stickers'],
        confidence: 0.84,
        analysisSource: 'cached_gemini',
        analyzedAt: hoursAgo(17.5)
      },
      status: 'matched',
      isDemo: true,
      createdAt: hoursAgo(17.5),
      updatedAt: hoursAgo(17.5)
    },

    // Scenario 3: Category & Chronological Rejection Controls
    {
      id: 'demo_item_lost_wallet',
      ownerUserId: DEMO_USERS.owner1.uid,
      ownerDisplayName: DEMO_USERS.owner1.displayName,
      type: 'lost',
      title: 'Brown Leather Bi-Fold Wallet',
      description:
        'Slim brown leather wallet containing campus transit pass and library card, lost near Transit Plaza.',
      category: 'keys_cards',
      occurredAt: hoursAgo(14),
      location: {
        campusZone: 'transit_plaza',
        buildingOrSpot: 'Transit Plaza East Bus Shelter'
      },
      demoThumbnailSvg: makeSvgThumbnail('#FEF2F2', '#DC2626', 'Leather Wallet', 'Rejection Control Case'),
      attributes: {
        category: 'keys_cards',
        subCategory: 'Bi-Fold Wallet',
        primaryColors: ['brown'],
        brandOrText: 'Fossil',
        material: 'Leather',
        condition: 'Good',
        distinctiveMarks: ['Embossed initials'],
        tags: ['wallet', 'leather', 'brown', 'card'],
        confidence: 0.91,
        analysisSource: 'cached_gemini',
        analyzedAt: hoursAgo(13)
      },
      status: 'open',
      isDemo: true,
      createdAt: hoursAgo(13),
      updatedAt: hoursAgo(13)
    },
    {
      id: 'demo_item_found_charger',
      ownerUserId: DEMO_USERS.finder1.uid,
      ownerDisplayName: DEMO_USERS.finder1.displayName,
      type: 'found',
      title: 'White Apple USB-C Laptop Charger with Green Tape',
      description:
        'Found an Apple 67W USB-C power adapter wrapped with bright green tape in Engineering Hall Room 204.',
      category: 'electronics',
      occurredAt: hoursAgo(30), // Found 22h BEFORE headphones loss -> tests timeline rejection against recent electronics too!
      location: {
        campusZone: 'engineering_hall',
        buildingOrSpot: 'Engineering Hall Room 204'
      },
      demoThumbnailSvg: makeSvgThumbnail('#F8FAFC', '#0F172A', 'USB-C Charger', 'Timeline & Category Control'),
      attributes: {
        category: 'electronics',
        subCategory: 'Laptop Power Adapter',
        primaryColors: ['white', 'green'],
        brandOrText: 'Apple',
        material: 'Plastic',
        condition: 'Good',
        distinctiveMarks: ['Green tape on cable'],
        tags: ['apple', 'charger', 'usb-c', 'white'],
        confidence: 0.93,
        analysisSource: 'cached_gemini',
        analyzedAt: hoursAgo(29)
      },
      status: 'open',
      isDemo: true,
      createdAt: hoursAgo(29),
      updatedAt: hoursAgo(29)
    }
  ];

  // Server-only verification secrets (NEVER exposed in public item/match APIs)
  const demoSecrets: VerificationSecretRecord[] = [
    {
      itemId: 'demo_item_found_headphones',
      ownerUserId: DEMO_USERS.finder1.uid,
      isDemo: true,
      prompts: [
        {
          id: 'q_hp_1',
          question: 'What specific sticker or graphic is placed inside the zippered headphone case lid?',
          expectedAnswer: 'Yellow Yosemite mountain sticker',
          acceptableKeywords: ['yellow', 'yosemite', 'mountain', 'sticker']
        }
      ],
      createdAt: hoursAgo(3.9),
      updatedAt: hoursAgo(3.9)
    },
    {
      itemId: 'demo_item_found_bottle',
      ownerUserId: DEMO_USERS.finder2.uid,
      isDemo: true,
      prompts: [
        {
          id: 'q_bot_1',
          question: 'Name one specific park or trail sticker visible near the middle of the bottle.',
          expectedAnswer: 'Zion National Park badge',
          acceptableKeywords: ['zion', 'national', 'park', 'badge']
        }
      ],
      createdAt: hoursAgo(17.5),
      updatedAt: hoursAgo(17.5)
    }
  ];

  const startMs = Date.now();
  for (const item of demoItems) {
    await params.repo.saveItem(item);
  }
  for (const secret of demoSecrets) {
    await params.repo.saveVerificationSecret(secret);
  }
  const intakeDuration = Math.max(1, Date.now() - startMs);

  const intakeEvt: WorkflowEventRecord = {
    id: 'evt_demo_seed_intake',
    correlationId: 'wf_demo_seed',
    agentName: 'IntakeAgent',
    action: 'SEED_DEMO_SCENARIO_ITEMS',
    status: 'success',
    durationMs: intakeDuration,
    inputSummary: '3 fictional campus Lost & Found scenarios (6 items)',
    outputSummary: 'Persisted 6 demo items with cached Gemini attributes and isolated server-only secrets',
    isDemo: true,
    createdAt: new Date().toISOString()
  };
  await params.repo.appendWorkflowEvent(intakeEvt);

  // Run real MatchingAgent across seeded demo items
  const matchStart = Date.now();
  let totalCandidates = 0;
  let totalRejected = 0;
  for (const item of demoItems.filter((i) => i.type === 'lost')) {
    const { candidates, rejected } = await params.matchingAgent.findMatchesForItem(item);
    totalCandidates += candidates.length;
    totalRejected += rejected.length;

    for (const m of candidates.filter((c) => c.compatibilityScore >= 60)) {
      await params.notificationAgent.notify({
        userId: m.lostUserId,
        type: 'match_found',
        title: 'Demo Match Candidate Found',
        message: `Compatibility score ${m.compatibilityScore}/100 detected for "${item.title}".`,
        linkPath: `/items/${item.id}`,
        relatedId: m.id,
        isDemo: true
      });
    }
  }
  const matchDuration = Math.max(1, Date.now() - matchStart);

  await params.repo.appendWorkflowEvent({
    id: 'evt_demo_seed_match',
    correlationId: 'wf_demo_seed',
    agentName: 'MatchingAgent',
    action: 'EVALUATE_DEMO_COMPATIBILITY_MATRIX',
    status: 'success',
    durationMs: matchDuration,
    inputSummary: 'Cross-scored 3 lost demo reports against 3 found demo items',
    outputSummary: `Generated ${totalCandidates} candidate match(es) and ${totalRejected} rejected mismatch(es)`,
    isDemo: true,
    createdAt: new Date().toISOString()
  });

  await params.repo.appendWorkflowEvent({
    id: 'evt_demo_seed_notify',
    correlationId: 'wf_demo_seed',
    agentName: 'NotificationAgent',
    action: 'DISPATCH_DEMO_MATCH_ALERTS',
    status: 'success',
    durationMs: 2,
    inputSummary: 'Qualifying demo matches (>= 60 compatibility)',
    outputSummary: 'Dispatched deduplicated in-app alerts to demo personas',
    isDemo: true,
    createdAt: new Date().toISOString()
  });

  return { seeded: true, itemCount: demoItems.length };
}

