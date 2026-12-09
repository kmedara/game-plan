/**
 * Practice plan wire contracts: team plans, their file attachment, the link
 * from one event occurrence to a plan, and an organization's shared library.
 *
 * A practice plan is a team document: any member can read it, and anyone with
 * `manage_practice_plans` writes it. The count limit is per team and comes from
 * `PLAN_LIMITS.practicePlans`; reading and editing an existing plan never needs
 * a paid plan, so a lapsed card cannot lock a coach out of their own notes.
 *
 * The library is the organization's: a coach publishes a copy of a team plan,
 * and any member team copies it back as its own plan. Neither copy follows
 * later edits to the other.
 */

import { httpsUrlSchema } from './links.js';
import { z } from './zod.js';

/** Longest plan title. */
export const MAX_PRACTICE_PLAN_TITLE_CHARS = 120;

/** Longest drills-and-notes body. */
export const MAX_PRACTICE_PLAN_NOTES_CHARS = 10_000;

/** Longest practice a plan can describe, in minutes (ten hours). */
export const MAX_PRACTICE_PLAN_MINUTES = 600;

/** Largest file one plan can carry. A scanned drill book fits; a video does not. */
export const MAX_PRACTICE_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** Longest attachment file name kept for display. */
export const MAX_PRACTICE_ATTACHMENT_NAME_CHARS = 200;

/** Most plans one organization's library may hold. */
export const MAX_ORG_PRACTICE_LIBRARY = 200;

/** File types a plan may carry: a PDF, or a photo of a whiteboard or diagram. */
export const PRACTICE_ATTACHMENT_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;

/** Schema for {@link PRACTICE_ATTACHMENT_CONTENT_TYPES}. */
export const practiceAttachmentContentTypeSchema = z.enum(PRACTICE_ATTACHMENT_CONTENT_TYPES);

/** Inferred type for {@link practiceAttachmentContentTypeSchema}. */
export type PracticeAttachmentContentType = z.infer<typeof practiceAttachmentContentTypeSchema>;

/** The one file on a plan. Size and type are read from the stored object, not the request. */
export const practicePlanAttachmentSchema = z.object({
  objectKey: z.string(),
  fileName: z.string(),
  contentType: practiceAttachmentContentTypeSchema,
  bytes: z.number().int().min(1),
});

/** Inferred type for {@link practicePlanAttachmentSchema}. */
export type PracticePlanAttachment = z.infer<typeof practicePlanAttachmentSchema>;

/** One practice plan as the API returns it. */
export const practicePlanSchema = z.object({
  teamId: z.string(),
  planId: z.string(),
  title: z.string(),
  /** Planned length in minutes. */
  durationMinutes: z.number().int().min(1).max(MAX_PRACTICE_PLAN_MINUTES).optional(),
  /** Drills, sets, and coaching points. Plain text. */
  notes: z.string().optional(),
  /** An `https://` link to a shared document or video. */
  link: z.string().optional(),
  attachment: practicePlanAttachmentSchema.optional(),
  /** The library entry this plan was copied from, if any. The copy is the team's own. */
  source: z.object({ orgId: z.string(), entryId: z.string() }).optional(),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedBy: z.string(),
  updatedAt: z.string(),
});

/** Inferred type for {@link practicePlanSchema}. */
export type PracticePlan = z.infer<typeof practicePlanSchema>;

/** Response for `GET /teams/:teamId/practice-plans`. Newest edit first. */
export const practicePlanListSchema = z.object({
  teamId: z.string(),
  plans: z.array(practicePlanSchema),
});

/** Inferred type for {@link practicePlanListSchema}. */
export type PracticePlanList = z.infer<typeof practicePlanListSchema>;

const planTitle = z.string().trim().min(1).max(MAX_PRACTICE_PLAN_TITLE_CHARS);

const planNotes = z.string().trim().max(MAX_PRACTICE_PLAN_NOTES_CHARS);

const planMinutes = z.number().int().min(1).max(MAX_PRACTICE_PLAN_MINUTES);

/** Body for `POST /teams/:teamId/practice-plans`. */
export const createPracticePlanBodySchema = z
  .object({
    title: planTitle,
    durationMinutes: planMinutes.optional(),
    notes: planNotes.optional(),
    link: httpsUrlSchema.optional(),
  })
  .strict();

/** Inferred type for {@link createPracticePlanBodySchema}. */
export type CreatePracticePlanBody = z.infer<typeof createPracticePlanBodySchema>;

/**
 * Body for `PATCH /teams/:teamId/practice-plans/:planId`.
 *
 * `null` clears an optional field. The attachment changes through the media
 * routes, which read the uploaded file.
 */
export const updatePracticePlanBodySchema = z
  .object({
    title: planTitle.optional(),
    durationMinutes: planMinutes.nullable().optional(),
    notes: planNotes.nullable().optional(),
    link: httpsUrlSchema.nullable().optional(),
  })
  .strict()
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'empty_update' });

/** Inferred type for {@link updatePracticePlanBodySchema}. */
export type UpdatePracticePlanBody = z.infer<typeof updatePracticePlanBodySchema>;

/** Body for `POST /media/teams/:teamId/practice-plans/uploads`: sign a PUT for one attachment. */
export const practiceAttachmentUploadBodySchema = z
  .object({
    contentType: practiceAttachmentContentTypeSchema,
    contentLength: z.number().int().min(1).max(MAX_PRACTICE_ATTACHMENT_BYTES),
  })
  .strict();

/** Inferred type for {@link practiceAttachmentUploadBodySchema}. */
export type PracticeAttachmentUploadBody = z.infer<typeof practiceAttachmentUploadBodySchema>;

/** Body for `PUT /media/teams/:teamId/practice-plans/:planId/attachment`, after the file is uploaded. */
export const attachPracticeFileBodySchema = z
  .object({
    objectKey: z.string().min(1).max(512),
    fileName: z.string().trim().min(1).max(MAX_PRACTICE_ATTACHMENT_NAME_CHARS),
  })
  .strict();

/** Inferred type for {@link attachPracticeFileBodySchema}. */
export type AttachPracticeFileBody = z.infer<typeof attachPracticeFileBodySchema>;

/** Query for `GET /schedule/teams/:teamId/practice-plan`: one occurrence. */
export const practicePlanLinkQuerySchema = z
  .object({
    eventId: z.string().min(1),
    occurrenceStartsAt: z.string().datetime(),
  })
  .strict();

/** Inferred type for {@link practicePlanLinkQuerySchema}. */
export type PracticePlanLinkQuery = z.infer<typeof practicePlanLinkQuerySchema>;

/** Body for `PUT /schedule/teams/:teamId/practice-plan`. `planId: null` unlinks. */
export const putPracticePlanLinkBodySchema = z
  .object({
    eventId: z.string().min(1),
    occurrenceStartsAt: z.string().datetime(),
    planId: z.string().min(1).max(64).nullable(),
  })
  .strict();

/** Inferred type for {@link putPracticePlanLinkBodySchema}. */
export type PutPracticePlanLinkBody = z.infer<typeof putPracticePlanLinkBodySchema>;

/** The plan linked to one occurrence, if any. */
export const practicePlanLinkSchema = z.object({
  eventId: z.string(),
  occurrenceStartsAt: z.string(),
  plan: practicePlanSchema.optional(),
});

/** Inferred type for {@link practicePlanLinkSchema}. */
export type PracticePlanLink = z.infer<typeof practicePlanLinkSchema>;

/** One plan in an organization's shared library. */
export const practiceLibraryEntrySchema = z.object({
  orgId: z.string(),
  entryId: z.string(),
  title: z.string(),
  durationMinutes: z.number().int().optional(),
  notes: z.string().optional(),
  link: z.string().optional(),
  attachment: practicePlanAttachmentSchema.optional(),
  /** The team and plan it was published from. */
  teamId: z.string(),
  planId: z.string(),
  teamName: z.string().optional(),
  publishedBy: z.string(),
  publishedAt: z.string(),
});

/** Inferred type for {@link practiceLibraryEntrySchema}. */
export type PracticeLibraryEntry = z.infer<typeof practiceLibraryEntrySchema>;

/** An organization's library, by title. `orgId` is absent for a team in no organization. */
export const practiceLibraryListSchema = z.object({
  orgId: z.string().optional(),
  entries: z.array(practiceLibraryEntrySchema),
});

/** Inferred type for {@link practiceLibraryListSchema}. */
export type PracticeLibraryList = z.infer<typeof practiceLibraryListSchema>;

/** Body for `POST /orgs/:orgId/practice-library`: publish a copy of one team plan. */
export const publishPracticePlanBodySchema = z
  .object({
    teamId: z.string().min(1).max(64),
    planId: z.string().min(1).max(64),
  })
  .strict();

/** Inferred type for {@link publishPracticePlanBodySchema}. */
export type PublishPracticePlanBody = z.infer<typeof publishPracticePlanBodySchema>;

/** Body for `POST /teams/:teamId/practice-plans/from-library`. */
export const copyPracticePlanBodySchema = z
  .object({
    entryId: z.string().min(1).max(64),
  })
  .strict();

/** Inferred type for {@link copyPracticePlanBodySchema}. */
export type CopyPracticePlanBody = z.infer<typeof copyPracticePlanBodySchema>;
