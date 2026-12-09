import crypto from 'node:crypto';
import { z } from 'zod';
import { buildSafeObjectPath, type ValidatedUpload } from '../middleware/uploadGuard.js';
import type { DataRepository, GeminiService, ObjectStorageService } from '../services/interfaces.js';
import type {
  AuthenticatedUser,
  CampusZone,
  ItemCategory,
  ItemRecord,
  ItemType,
  VerificationPromptSecret,
  VisualAttributes
} from '../types/domain.js';

export const IntakePayloadSchema = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(120),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(1500),
  category: z.enum([
    'electronics',
    'bags',
    'accessories',
    'keys_cards',
    'drinkware',
    'clothing',
    'books_stationery',
    'other'
  ]),
  occurredAt: z.string().datetime({ offset: true }).or(z.string().min(10).max(40)),
  campusZone: z.enum([
    'north_library',
    'student_union',
    'science_quad',
    'engineering_hall',
    'athletics_center',
    'transit_plaza',
    'residence_south',
    'other'
  ]),
  buildingOrSpot: z.string().trim().min(2, 'Building or spot is required').max(120),
  locationNotes: z.string().trim().max(240).optional(),
  privateQuestion: z.string().trim().max(200).optional(),
  privateAnswer: z.string().trim().max(200).optional(),
  overrideAttributes: z
    .object({
      primaryColors: z.array(z.string().trim().min(1).max(30)).max(4).optional(),
      brandOrText: z.string().trim().max(80).optional(),
      material: z.string().trim().max(60).optional(),
      condition: z.string().trim().max(60).optional(),
      distinctiveMarks: z.array(z.string().trim().min(1).max(80)).max(6).optional()
    })
    .optional(),
  isDemo: z.boolean().optional().default(false)
});

export type IntakePayload = z.infer<typeof IntakePayloadSchema>;

export const AttributeCorrectionSchema = z.object({
  category: z
    .enum([
      'electronics',
      'bags',
      'accessories',
      'keys_cards',
      'drinkware',
      'clothing',
      'books_stationery',
      'other'
    ])
    .optional(),
  subCategory: z.string().trim().min(1).max(60).optional(),
  primaryColors: z.array(z.string().trim().min(1).max(30)).min(1).max(4).optional(),
  brandOrText: z.string().trim().max(80).optional(),
  material: z.string().trim().min(1).max(60).optional(),
  condition: z.string().trim().min(1).max(60).optional(),
  distinctiveMarks: z.array(z.string().trim().min(1).max(80)).max(6).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional()
});

export type AttributeCorrectionPayload = z.infer<typeof AttributeCorrectionSchema>;

function extractKeywords(answer: string): string[] {
  return Array.from(
    new Set(
      answer
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2)
    )
  ).slice(0, 10);
}

export class IntakeAgent {
  constructor(
    private repo: DataRepository,
    private storage: ObjectStorageService,
    private gemini: GeminiService,
    private geminiModel: string
  ) {}

  async execute(params: {
    user: AuthenticatedUser;
    payload: IntakePayload;
    validatedImage?: ValidatedUpload;
  }): Promise<{ item: ItemRecord; usedImageCache: boolean; usedGemini: boolean }> {
    const now = new Date().toISOString();
    const parsedTime = new Date(params.payload.occurredAt);
    const normalizedOccurredAt = Number.isNaN(parsedTime.getTime())
      ? now
      : parsedTime.toISOString();

    let imagePath: string | undefined;
    let imageHash: string | undefined;
    let imageMimeType: string | undefined;
    let usedImageCache = false;
    let usedGemini = false;

    if (params.validatedImage) {
      imageHash = params.validatedImage.imageHash;
      imageMimeType = params.validatedImage.mimeType;
      imagePath = buildSafeObjectPath(params.user.uid, imageHash, params.validatedImage.mimeType);
      await this.storage.uploadPrivateImage(
        imagePath,
        params.validatedImage.buffer,
        params.validatedImage.mimeType
      );
    }

    let extracted: VisualAttributes;

    // Cost control & retry safety: check analysisCache by SHA-256 imageHash before calling Gemini
    const cached = imageHash ? await this.repo.getAnalysisCache(imageHash) : null;
    if (cached) {
      usedImageCache = true;
      extracted = {
        ...cached.attributes,
        analysisSource: 'cached_gemini'
      };
    } else {
      const fresh = await this.gemini.extractAttributes({
        imageBuffer: params.validatedImage?.buffer,
        mimeType: params.validatedImage?.mimeType,
        title: params.payload.title,
        description: params.payload.description,
        hintCategory: params.payload.category
      });
      usedGemini = fresh.analysisSource === 'gemini';
      extracted = {
        ...fresh,
        analyzedAt: now
      };

      if (imageHash && fresh.analysisSource === 'gemini') {
        await this.repo.saveAnalysisCache({
          imageHash,
          attributes: extracted,
          modelName: this.geminiModel,
          createdAt: now
        });
      }
    }

    // Apply any explicit user corrections submitted during intake
    const overrides = params.payload.overrideAttributes;
    const finalAttributes: VisualAttributes = {
      ...extracted,
      category: params.payload.category,
      primaryColors: overrides?.primaryColors?.length
        ? overrides.primaryColors
        : extracted.primaryColors,
      brandOrText:
        overrides?.brandOrText !== undefined ? overrides.brandOrText : extracted.brandOrText,
      material: overrides?.material || extracted.material,
      condition: overrides?.condition || extracted.condition,
      distinctiveMarks:
        overrides?.distinctiveMarks !== undefined
          ? overrides.distinctiveMarks
          : extracted.distinctiveMarks,
      analysisSource: overrides ? 'user_edited' : extracted.analysisSource
    };

    const itemId = `item_${crypto.randomUUID().slice(0, 12)}`;
    const item: ItemRecord = {
      id: itemId,
      ownerUserId: params.user.uid,
      ownerDisplayName: params.user.displayName,
      type: params.payload.type as ItemType,
      title: params.payload.title,
      description: params.payload.description,
      category: params.payload.category as ItemCategory,
      occurredAt: normalizedOccurredAt,
      location: {
        campusZone: params.payload.campusZone as CampusZone,
        buildingOrSpot: params.payload.buildingOrSpot,
        locationNotes: params.payload.locationNotes
      },
      imageHash,
      imagePath,
      imageMimeType,
      attributes: finalAttributes,
      status: 'open',
      isDemo: params.payload.isDemo || params.user.isDemoSession,
      createdAt: now,
      updatedAt: now
    };

    await this.repo.saveItem(item);

    // Store private ownership clues strictly server-side in verificationSecrets
    const prompts: VerificationPromptSecret[] = [];
    if (params.payload.privateAnswer && params.payload.privateAnswer.trim().length > 0) {
      prompts.push({
        id: `q_${crypto.randomUUID().slice(0, 8)}`,
        question:
          params.payload.privateQuestion?.trim() ||
          `Specify a unique identifying detail or hidden mark for this ${item.title}.`,
        expectedAnswer: params.payload.privateAnswer.trim(),
        acceptableKeywords: extractKeywords(params.payload.privateAnswer)
      });
    } else if (finalAttributes.distinctiveMarks.length > 0) {
      const generatedQuestion = await this.gemini.generateVerificationQuestion({
        title: item.title,
        category: item.category,
        distinctiveMarks: finalAttributes.distinctiveMarks,
        brandOrText: finalAttributes.brandOrText
      });
      const fallbackFact = finalAttributes.distinctiveMarks[0];
      prompts.push({
        id: `q_${crypto.randomUUID().slice(0, 8)}`,
        question: generatedQuestion,
        expectedAnswer: fallbackFact,
        acceptableKeywords: extractKeywords(fallbackFact)
      });
    }

    if (prompts.length > 0) {
      await this.repo.saveVerificationSecret({
        itemId: item.id,
        ownerUserId: item.ownerUserId,
        isDemo: item.isDemo,
        prompts,
        createdAt: now,
        updatedAt: now
      });
    }

    return { item, usedImageCache, usedGemini };
  }

  async correctAttributes(
    item: ItemRecord,
    correction: AttributeCorrectionPayload
  ): Promise<ItemRecord> {
    const updated: ItemRecord = {
      ...item,
      category: correction.category ?? item.category,
      attributes: {
        ...item.attributes,
        category: correction.category ?? item.attributes.category,
        subCategory: correction.subCategory ?? item.attributes.subCategory,
        primaryColors: correction.primaryColors ?? item.attributes.primaryColors,
        brandOrText:
          correction.brandOrText !== undefined
            ? correction.brandOrText
            : item.attributes.brandOrText,
        material: correction.material ?? item.attributes.material,
        condition: correction.condition ?? item.attributes.condition,
        distinctiveMarks: correction.distinctiveMarks ?? item.attributes.distinctiveMarks,
        tags: correction.tags ?? item.attributes.tags,
        analysisSource: 'user_edited',
        analyzedAt: new Date().toISOString()
      },
      updatedAt: new Date().toISOString()
    };

    await this.repo.saveItem(updated);
    return updated;
  }
}

