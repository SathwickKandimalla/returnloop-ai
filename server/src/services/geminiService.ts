import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';
import type { ItemCategory } from '../types/domain.js';
import type {
  GeminiAnalysisInput,
  GeminiService,
  GeminiVerificationEvalInput,
  GeminiVerificationEvalResult
} from './interfaces.js';

const CATEGORY_VALUES = [
  'electronics',
  'bags',
  'accessories',
  'keys_cards',
  'drinkware',
  'clothing',
  'books_stationery',
  'other'
] as const;

export const GeminiAttributesSchema = z.object({
  category: z.enum(CATEGORY_VALUES),
  subCategory: z.string().trim().min(1).max(60),
  primaryColors: z.array(z.string().trim().min(1).max(30)).min(1).max(4),
  brandOrText: z.string().trim().max(80),
  material: z.string().trim().min(1).max(60),
  condition: z.string().trim().min(1).max(60),
  distinctiveMarks: z.array(z.string().trim().min(1).max(80)).max(6),
  tags: z.array(z.string().trim().min(1).max(30)).min(1).max(10),
  confidence: z.number().min(0).max(1)
});

const VerificationAdvisorySchema = z.object({
  semanticMatchScore: z.number().min(0).max(100),
  advisoryRationale: z.string().trim().min(1).max(220)
});

const COLOR_WORDS = [
  'black',
  'midnight',
  'navy',
  'blue',
  'white',
  'silver',
  'gray',
  'grey',
  'red',
  'crimson',
  'green',
  'olive',
  'brown',
  'tan',
  'gold',
  'pink',
  'purple',
  'orange',
  'yellow'
];

const MATERIAL_WORDS = [
  'leather',
  'plastic',
  'aluminum',
  'metal',
  'stainless steel',
  'canvas',
  'nylon',
  'fabric',
  'cotton',
  'silicone',
  'glass',
  'wood'
];

const BRAND_HINTS = [
  'apple',
  'sony',
  'bose',
  'samsung',
  'hydro flask',
  'yeti',
  'nalgene',
  'dell',
  'lenovo',
  'hp',
  'nike',
  'patagonia',
  'herschel',
  'fjallraven',
  'anker',
  'logitech',
  'jbl',
  'ray-ban',
  'fossil'
];

export function deterministicExtractAttributes(input: GeminiAnalysisInput): {
  category: ItemCategory;
  subCategory: string;
  primaryColors: string[];
  brandOrText: string;
  material: string;
  condition: string;
  distinctiveMarks: string[];
  tags: string[];
  confidence: number;
  analysisSource: 'deterministic_fallback';
} {
  const combined = `${input.title} ${input.description}`.toLowerCase();

  const colors = COLOR_WORDS.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(combined));
  const materials = MATERIAL_WORDS.filter((m) => combined.includes(m));
  const brand = BRAND_HINTS.find((b) => combined.includes(b)) ?? '';

  let category: ItemCategory = (CATEGORY_VALUES.includes(input.hintCategory as ItemCategory)
    ? (input.hintCategory as ItemCategory)
    : 'other');

  if (!input.hintCategory || category === 'other') {
    if (/(headphone|earbud|airpod|laptop|macbook|charger|phone|tablet|ipad|camera|watch|mouse|keyboard)/.test(combined)) {
      category = 'electronics';
    } else if (/(backpack|bag|tote|satchel|messenger|duffel|pouch)/.test(combined)) {
      category = 'bags';
    } else if (/(bottle|flask|tumbler|thermos|mug|cup)/.test(combined)) {
      category = 'drinkware';
    } else if (/(key|keychain|lanyard|card|wallet|badge|id|passport)/.test(combined)) {
      category = 'keys_cards';
    } else if (/(jacket|hoodie|coat|sweater|scarf|hat|cap|shirt|gloves)/.test(combined)) {
      category = 'clothing';
    } else if (/(glasses|sunglasses|umbrella|ring|bracelet|watch)/.test(combined)) {
      category = 'accessories';
    } else if (/(book|notebook|textbook|binder|pen|calculator|journal)/.test(combined)) {
      category = 'books_stationery';
    }
  }

  const distinctiveMarks: string[] = [];
  if (/sticker/.test(combined)) distinctiveMarks.push('Contains sticker(s)');
  if (/scratch|scuff|dent/.test(combined)) distinctiveMarks.push('Visible wear or scuff');
  if (/engraving|initial|monogram/.test(combined)) distinctiveMarks.push('Engraving or initials');
  if (/tape|tag|ribbon|charm/.test(combined)) distinctiveMarks.push('Attached tag or tape marker');

  const rawWords = combined
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'with', 'near', 'from', 'lost', 'found'].includes(w));

  const tags = Array.from(new Set([...colors, ...(brand ? [brand] : []), ...rawWords])).slice(0, 8);
  if (tags.length === 0) tags.push(category);

  return {
    category,
    subCategory: input.title.trim().slice(0, 48) || category,
    primaryColors: colors.length > 0 ? colors.slice(0, 3) : ['unspecified'],
    brandOrText: brand ? brand.replace(/\b\w/g, (ch) => ch.toUpperCase()) : 'Unbranded / Unknown',
    material: materials[0] ? materials[0].replace(/\b\w/g, (ch) => ch.toUpperCase()) : 'Mixed / Unspecified',
    condition: /new|mint/.test(combined) ? 'Good / Lightly Used' : 'Used / Standard Wear',
    distinctiveMarks,
    tags,
    confidence: 0.62,
    analysisSource: 'deterministic_fallback'
  };
}

export class OfficialGeminiService implements GeminiService {
  private ai: GoogleGenAI | null;
  private modelName: string;

  constructor(apiKey: string, modelName = 'gemini-2.5-flash') {
    this.ai = apiKey.trim() ? new GoogleGenAI({ apiKey: apiKey.trim() }) : null;
    this.modelName = modelName;
  }

  get isLive(): boolean {
    return this.ai !== null;
  }

  async extractAttributes(input: GeminiAnalysisInput) {
    if (!this.ai) {
      return deterministicExtractAttributes(input);
    }

    try {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (input.imageBuffer && input.mimeType) {
        parts.push({
          inlineData: {
            mimeType: input.mimeType,
            data: input.imageBuffer.toString('base64')
          }
        });
      }

      parts.push({
        text: [
          'You are the Intake Vision Extractor for ReturnLoop AI (Lost & Found platform).',
          'Extract factual, concise structured visual attributes for matching. Do not invent unseen details.',
          `User title: "${input.title}"`,
          `User description: "${input.description}"`,
          input.hintCategory ? `User category hint: "${input.hintCategory}"` : ''
        ]
          .filter(Boolean)
          .join('\n')
      });

      const response = await this.ai.models.generateContent({
        model: this.modelName,
        contents: parts,
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING, enum: [...CATEGORY_VALUES] },
              subCategory: { type: Type.STRING },
              primaryColors: { type: Type.ARRAY, items: { type: Type.STRING } },
              brandOrText: { type: Type.STRING },
              material: { type: Type.STRING },
              condition: { type: Type.STRING },
              distinctiveMarks: { type: Type.ARRAY, items: { type: Type.STRING } },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
              confidence: { type: Type.NUMBER }
            },
            required: [
              'category',
              'subCategory',
              'primaryColors',
              'brandOrText',
              'material',
              'condition',
              'distinctiveMarks',
              'tags',
              'confidence'
            ]
          }
        }
      });

      const rawText = response.text;
      if (!rawText) {
        return deterministicExtractAttributes(input);
      }

      const parsedJson = JSON.parse(rawText);
      const validated = GeminiAttributesSchema.parse(parsedJson);

      return {
        ...validated,
        analysisSource: 'gemini' as const
      };
    } catch (error) {
      console.warn(
        '[gemini] extractAttributes fallback triggered:',
        error instanceof Error ? error.message : 'unknown error'
      );
      return deterministicExtractAttributes(input);
    }
  }

  async generateVerificationQuestion(input: {
    title: string;
    category: string;
    distinctiveMarks: string[];
    brandOrText: string;
  }): Promise<string> {
    const fallback = `Describe one specific hidden mark, personal accessory, or inside detail of your "${input.title}" that is not visible in a quick summary.`;

    if (!this.ai) {
      return fallback;
    }

    try {
      const response = await this.ai.models.generateContent({
        model: this.modelName,
        contents: [
          {
            text: [
              'Write ONE short, non-leading ownership verification question for a Lost & Found claimant.',
              'NEVER reveal any secret marks or hints in the question.',
              `Item title: ${input.title}`,
              `Category: ${input.category}`,
              `Brand/text: ${input.brandOrText || 'unknown'}`
            ].join('\n')
          }
        ],
        config: { temperature: 0.2 }
      });

      const text = response.text?.trim();
      return text && text.length >= 12 && text.length <= 200 ? text : fallback;
    } catch {
      return fallback;
    }
  }

  async evaluateBorderlineAnswer(
    input: GeminiVerificationEvalInput
  ): Promise<GeminiVerificationEvalResult> {
    if (!this.ai) {
      return {
        usedGemini: false,
        semanticMatchScore: 50,
        advisoryRationale: 'Borderline deterministic match; queued for custodian human review.'
      };
    }

    try {
      const response = await this.ai.models.generateContent({
        model: this.modelName,
        contents: [
          {
            text: [
              'Evaluate semantic similarity (0-100) between the expected ownership fact and claimant answer.',
              'NEVER repeat the expected answer in advisoryRationale.',
              `Question: ${input.question}`,
              `Expected private fact: ${input.expectedAnswer}`,
              `Claimant answer: ${input.claimantAnswer}`
            ].join('\n')
          }
        ],
        config: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              semanticMatchScore: { type: Type.NUMBER },
              advisoryRationale: { type: Type.STRING }
            },
            required: ['semanticMatchScore', 'advisoryRationale']
          }
        }
      });

      const rawText = response.text;
      if (!rawText) {
        return {
          usedGemini: false,
          semanticMatchScore: 50,
          advisoryRationale: 'Uncertain response; escalated for custodian human review.'
        };
      }

      const validated = VerificationAdvisorySchema.parse(JSON.parse(rawText));
      return {
        usedGemini: true,
        semanticMatchScore: Math.round(validated.semanticMatchScore),
        advisoryRationale: validated.advisoryRationale
      };
    } catch {
      return {
        usedGemini: false,
        semanticMatchScore: 50,
        advisoryRationale: 'Semantic helper unavailable; escalated for custodian human review.'
      };
    }
  }
}

