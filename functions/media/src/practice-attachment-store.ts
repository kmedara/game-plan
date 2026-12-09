/**
 * The file on a team practice plan.
 *
 * The file goes up like an album photo: a signed PUT under the uploader's own
 * prefix, then an attach call. The attach reads the stored object's real size
 * and type, writes them on the plan (`TEAM#<teamId>` / `PRACTICE#<planId>`),
 * and writes `PRACTICE_OBJECT#<key>` so teammates may download it.
 *
 * Files are never deleted here: an organization's library entry, or another
 * team's copy of it, may still point at the same object.
 */

import {
  MAX_PRACTICE_ATTACHMENT_BYTES,
  practiceAttachmentContentTypeSchema,
  type AttachPracticeFileBody,
  type PracticePlan,
} from '@gameplan/schemas';
import {
  PRACTICE_PLAN_SK_PREFIX,
  TABLE_PK,
  TABLE_SK,
  deleteItem,
  getItem,
  practiceObjectSk,
  practicePlanSk,
  putItem,
  queryBySkPrefix,
  teamPk,
} from '../../lib/dynamo/index.js';
import { isOwnedUploadKey } from '../../lib/upload-keys.js';
import { objectInfo } from './media-store.js';

/** A stored plan row. */
type PlanRow = PracticePlan & { PK?: unknown; SK?: unknown };

/**
 * Loads a plan without its table keys.
 *
 * @param teamId - The team.
 * @param planId - The plan.
 * @returns The plan.
 * @throws `practice_plan_not_found`.
 */
const requirePlan = async (teamId: string, planId: string): Promise<PracticePlan> => {
  const row = await getItem<PlanRow>(teamPk(teamId), practicePlanSk(planId));
  if (row === undefined) throw new Error('practice_plan_not_found');
  const { PK: _pk, SK: _sk, ...plan } = row;
  return plan;
};

/**
 * Drops members' access to a file once no plan on the team uses it.
 *
 * @param teamId - The team.
 * @param objectKey - The file that was just detached.
 */
const releaseObject = async (teamId: string, objectKey: string): Promise<void> => {
  const plans = await queryBySkPrefix<PlanRow>(teamPk(teamId), PRACTICE_PLAN_SK_PREFIX);
  if (plans.some((plan) => plan.attachment?.objectKey === objectKey)) return;
  await deleteItem(teamPk(teamId), practiceObjectSk(objectKey));
};

/**
 * Attaches an uploaded file to a plan, replacing any earlier one.
 *
 * @param input - The team, the plan, the coach, and the uploaded key and file name.
 * @returns The plan with its attachment.
 * @throws `invalid_object_key` for a key the caller did not upload,
 *   `upload_not_found` before the file arrives, `unsupported_type`,
 *   `payload_too_large`, or `practice_plan_not_found`.
 */
export const attachPracticeFile = async (input: {
  teamId: string;
  planId: string;
  userId: string;
  body: AttachPracticeFileBody;
  now?: Date;
}): Promise<PracticePlan> => {
  const { teamId, userId, body } = input;
  if (!isOwnedUploadKey(userId, body.objectKey)) throw new Error('invalid_object_key');
  const stored = await objectInfo(body.objectKey);
  if (stored === undefined || stored.bytes === 0) throw new Error('upload_not_found');
  const type = practiceAttachmentContentTypeSchema.safeParse(stored.contentType);
  if (!type.success) throw new Error('unsupported_type');
  if (stored.bytes > MAX_PRACTICE_ATTACHMENT_BYTES) throw new Error('payload_too_large');

  const current = await requirePlan(teamId, input.planId);
  const plan: PracticePlan = {
    ...current,
    attachment: { objectKey: body.objectKey, fileName: body.fileName, contentType: type.data, bytes: stored.bytes },
    updatedBy: userId,
    updatedAt: (input.now ?? new Date()).toISOString(),
  };
  await putItem({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: practiceObjectSk(body.objectKey), planId: plan.planId });
  await putItem({ [TABLE_PK]: teamPk(teamId), [TABLE_SK]: practicePlanSk(plan.planId), ...plan });
  const previous = current.attachment?.objectKey;
  if (previous !== undefined && previous !== body.objectKey) await releaseObject(teamId, previous);
  return plan;
};

/**
 * Removes the file from a plan.
 *
 * @param input - The team, the plan, and the coach.
 * @returns The plan without an attachment.
 * @throws `practice_plan_not_found`.
 */
export const detachPracticeFile = async (input: {
  teamId: string;
  planId: string;
  userId: string;
  now?: Date;
}): Promise<PracticePlan> => {
  const { attachment, ...rest } = await requirePlan(input.teamId, input.planId);
  const plan: PracticePlan = { ...rest, updatedBy: input.userId, updatedAt: (input.now ?? new Date()).toISOString() };
  await putItem({ [TABLE_PK]: teamPk(input.teamId), [TABLE_SK]: practicePlanSk(plan.planId), ...plan });
  if (attachment !== undefined) await releaseObject(input.teamId, attachment.objectKey);
  return plan;
};
